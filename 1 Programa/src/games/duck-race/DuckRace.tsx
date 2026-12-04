import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bird, Flag, Map as MapIcon, Play, RefreshCw, RotateCcw, Waves, ZoomIn, ZoomOut } from "lucide-react";
import type { DrawMode, GameStanding, Participant } from "../../core/types";
import { fortunaAudio } from "../../shared/audio/audioEngine";
import { createDuckRiverPainter, DUCK_RIVER_HEIGHT, DUCK_RIVER_WIDTH } from "./duckRaceCanvas";
import {
  createDuckRaceSeed, duckIncidentLabels, duckRiverNames, duckSwimmerPosition, duckSwimmerStatus, getDuckRiverFeatures, prepareDuckRace,
  type DuckRiverLayout, type DuckSwimmer,
} from "./duckRaceEngine";
import { createDuckRiverCourse } from "./duckRiverCourse";
import { createDuckRiverScene } from "./duckRiverScene";
import "./duckRace.css";

interface DuckRaceProps {
  participants: Participant[];
  mode: DrawMode;
  initialSeed?: string;
  onCommit: (seed: string) => void;
  onFinish: (swimmer: DuckSwimmer, label: string, standings: readonly GameStanding[]) => void;
  onRestart: () => void;
  restartDisabled: boolean;
}

const statusLabels = { swimming: "Nadando", injured: "Herido", finished: "En meta", out: "Fuera" };

function leadingDuck(swimmers: readonly DuckSwimmer[], elapsed: number) {
  let leader = swimmers[0];
  let distance = -1;
  for (const swimmer of swimmers) {
    if (swimmer.caught && swimmer.endMs <= elapsed) continue;
    const { progress } = duckSwimmerPosition(swimmer, elapsed);
    if (progress > distance || (progress === 1 && distance === 1 && swimmer.endMs < leader.endMs)) {
      leader = swimmer;
      distance = progress;
    }
  }
  return leader.participant.id;
}

export function DuckRace({ participants, mode, initialSeed, onCommit, onFinish, onRestart, restartDisabled }: DuckRaceProps) {
  const [startingRoster] = useState(participants);
  const [seed, setSeed] = useState(() => initialSeed ?? createDuckRaceSeed());
  const race = useMemo(() => prepareDuckRace(startingRoster, mode, seed), [startingRoster, mode, seed]);
  const course = useMemo(() => createDuckRiverCourse(race), [race]);
  const features = useMemo(() => getDuckRiverFeatures(race), [race]);
  const armNames = useMemo(() => new Map(race.forks?.flatMap(fork => fork.arms.map(arm => [arm.id, arm.name]))), [race]);
  const [phase, setPhase] = useState<"ready" | "racing" | "finished">("ready");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [followedId, setFollowedId] = useState("");
  const [closeView, setCloseView] = useState(false);
  const [renderMode, setRenderMode] = useState<"3d" | "2d">("3d");
  const arenaRef = useRef<HTMLDivElement>(null);
  const webglRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ReturnType<typeof createDuckRiverScene> | null>(null);
  const painterRef = useRef<ReturnType<typeof createDuckRiverPainter> | null>(null);
  const elapsedRef = useRef(0);
  const frameRef = useRef(0);
  const runningRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const followedRef = useRef("");
  const closeViewRef = useRef(false);
  const signScaleRef = useRef(1);

  const paint = useCallback((time: number) => {
    const close = closeViewRef.current;
    const highlight = time >= race.durationMs ? race.selected.participant.id
      : followedRef.current || (close ? leadingDuck(race.swimmers, time) : "");
    if (sceneRef.current) {
      sceneRef.current.render(time, highlight, reducedMotionRef.current, close);
      return;
    }
    const canvas = fallbackRef.current;
    const painter = painterRef.current;
    if (!canvas || !painter) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(canvas.width / DUCK_RIVER_WIDTH, 0, 0, canvas.height / DUCK_RIVER_HEIGHT, 0, 0);
    painter(context, time, reducedMotionRef.current, highlight, signScaleRef.current, close);
  }, [race]);

  useEffect(() => {
    const arena = arenaRef.current;
    const webgl = webglRef.current;
    const fallback = fallbackRef.current;
    if (!arena || !webgl || !fallback) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => { reducedMotionRef.current = preference.matches; };
    syncMotion();
    preference.addEventListener("change", syncMotion);
    const showFallback = () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
      painterRef.current ??= createDuckRiverPainter(race);
      setRenderMode("2d");
    };
    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const displayWidth = Math.max(1, arena.clientWidth);
      const displayHeight = Math.max(1, arena.clientHeight);
      if (sceneRef.current) sceneRef.current.resize(displayWidth, displayHeight);
      else {
        fallback.width = Math.round(displayWidth * scale);
        fallback.height = Math.round(displayHeight * scale);
      }
      signScaleRef.current = Math.max(1, Math.min(2.6, 970 / displayWidth));
      paint(elapsedRef.current);
    };
    const contextLost = (event: Event) => {
      event.preventDefault();
      showFallback();
      resize();
    };
    try {
      sceneRef.current = createDuckRiverScene(webgl, race, course);
      setRenderMode("3d");
      resize();
    } catch {
      showFallback();
      resize();
    }
    webgl.addEventListener("webglcontextlost", contextLost);
    const observer = new ResizeObserver(resize);
    observer.observe(arena);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", syncMotion);
      webgl.removeEventListener("webglcontextlost", contextLost);
      window.cancelAnimationFrame(frameRef.current);
      sceneRef.current?.dispose();
      sceneRef.current = null;
      painterRef.current = null;
    };
  }, [course, paint, race]);

  const finishRace = () => {
    const number = race.selected.number;
    const label = mode === "direct" ? `Pato ${number} · Primero en meta`
      : `Pato ${number} · ${race.selected.caught ? "Fuera de carrera" : "Último en meta"}`;
    try {
      onFinish(race.selected, label, race.standings);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el resultado.");
    }
  };

  const startRace = () => {
    if (runningRef.current || phase !== "ready") return;
    try {
      onCommit(race.seed);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo registrar la salida.");
      return;
    }
    runningRef.current = true;
    setPhase("racing");
    setError("");
    fortunaAudio.playEnterGame();
    const startedAt = performance.now();
    let lastUpdate = 0;
    const tick = (now: number) => {
      const time = Math.min(race.durationMs, now - startedAt);
      elapsedRef.current = time;
      paint(time);
      if (time - lastUpdate >= 200 || time >= race.durationMs) {
        setElapsed(time);
        lastUpdate = time;
      }
      if (time < race.durationMs) {
        frameRef.current = window.requestAnimationFrame(tick);
        return;
      }
      setPhase("finished");
      finishRace();
    };
    frameRef.current = window.requestAnimationFrame(tick);
  };

  const incidentHistory = useMemo(() => race.swimmers.flatMap(swimmer => swimmer.incidents.map((incident, index) => ({
    ...incident, id: `${swimmer.number}-${index}`, name: swimmer.participant.name, participantId: swimmer.participant.id,
  }))).sort((first, second) => second.at - first.at), [race]);
  const latestIncidents = incidentHistory.filter(incident => incident.at <= elapsed && (!followedId || incident.participantId === followedId)).slice(0, 4);
  const standings = useMemo(() => {
    const order = new Map(race.ranked.map((swimmer, index) => [swimmer.participant.id, index]));
    return race.swimmers.map(swimmer => ({
      swimmer,
      ...duckSwimmerPosition(swimmer, elapsed),
      status: duckSwimmerStatus(swimmer, elapsed),
    })).sort((a, b) => {
      if (a.status !== b.status && (a.status === "out" || b.status === "out")) return a.status === "out" ? 1 : -1;
      if (a.status === "finished" && b.status === "finished") return a.swimmer.endMs - b.swimmer.endMs;
      if (a.status === "out" && b.status === "out") {
        return (order.get(a.swimmer.participant.id) ?? 0) - (order.get(b.swimmer.participant.id) ?? 0);
      }
      return b.progress - a.progress || a.swimmer.number - b.swimmer.number;
    });
  }, [elapsed, race]);
  const swimmingCount = standings.filter(row => row.status === "swimming" || row.status === "injured").length;
  const outCount = standings.filter(row => row.status === "out").length;
  const status = phase === "ready" ? `${participants.length} patos en la salida`
    : phase === "finished" ? "Han terminado de nadar" : `${swimmingCount} nadando · ${outCount} fuera`;
  const mapLocked = phase !== "ready" || Boolean(initialSeed);
  const rapids = features.filter(feature => feature.kind === "rapid").length;

  const changeRiver = (layout: DuckRiverLayout) => {
    if (mapLocked || runningRef.current) return;
    setError("");
    setSeed(createDuckRaceSeed(layout));
  };

  return (
    <div className="duck-race__layout" data-river-layout={race.layout} data-render-mode={renderMode}>
      <section className="duck-race__main" aria-label="Río de la carrera">
        <header className="duck-race__status">
          <span><Waves size={18} /> <strong>{duckRiverNames[race.layout]}</strong><span className="duck-race__water-status">{status}</span></span>
          <span className="duck-race__clock" aria-label="Tiempo transcurrido">{(elapsed / 1000).toFixed(1)} s</span>
        </header>
        <div className="duck-race__arena" ref={arenaRef} role="img" aria-label={`${duckRiverNames[race.layout]}, con salida, meta, corrientes y obstáculos${race.forks ? " en distintos brazos del río" : ""}. Vista ${renderMode === "3d" ? "3D" : "2D"}.`}>
          <canvas ref={webglRef} className={renderMode === "3d" ? "is-active" : ""} aria-hidden="true" />
          <canvas ref={fallbackRef} width={DUCK_RIVER_WIDTH} height={DUCK_RIVER_HEIGHT} className={renderMode === "2d" ? "is-active" : ""} aria-hidden="true" />
        </div>
        <ul className="duck-race__legend" aria-label="Elementos del río">
          <li><i className="duck-race__key--fast" /> Corriente rápida</li>
          <li><i className="duck-race__key--slow" /> Agua lenta</li>
          <li><i className="duck-race__key--obstacle" /> Troncos y piedras</li>
          <li><i className="duck-race__key--turtle" /> Tortugas</li>
          <li><i className="duck-race__key--crocodile" /> Cocodrilos</li>
          {rapids > 0 && <li><i className="duck-race__key--rapid" /> Saltos de agua</li>}
          {features.some(feature => feature.kind === "eddy") && <li><i className="duck-race__key--eddy" /> Remolinos</li>}
        </ul>
        <div className="duck-race__map-options">
          <label><MapIcon size={17} aria-hidden="true" />
            <select value={race.layout} aria-label="Elegir mapa del río" disabled={mapLocked} onChange={event => changeRiver(event.target.value as DuckRiverLayout)}>
              {Object.entries(duckRiverNames).map(([layout, name]) => <option key={layout} value={layout}>{name}</option>)}
            </select>
          </label>
          <button type="button" className="text-button duck-race__new-map" disabled={mapLocked} onClick={() => changeRiver(race.layout)}>
            <RefreshCw size={16} /> Generar otro río
          </button>
          <button type="button" className="text-button duck-race__view" onClick={() => {
            closeViewRef.current = !closeViewRef.current;
            setCloseView(closeViewRef.current);
            paint(elapsedRef.current);
          }}>
            {closeView ? <><ZoomOut size={17} /> Ver mapa completo</> : <><ZoomIn size={17} /> Seguir de cerca</>}
          </button>
          <span className="duck-race__map-metrics">{Math.round(course.length)} m · {race.forks ? `${race.forks.length} bifurcaciones` : `${rapids} ${rapids === 1 ? "salto" : "saltos"}`} · {renderMode === "3d" ? "3D" : "2D"}</span>
        </div>
        <div className="duck-race__actions">
          <button type="button" className="start-button duck-race__start" disabled={phase !== "ready"} onClick={startRace}>
            <Play size={17} fill="currentColor" /> {phase === "ready" ? (initialSeed ? "Reanudar carrera" : "Iniciar carrera")
              : phase === "racing" ? "Carrera en curso" : "Carrera finalizada"}
          </button>
          <span><Flag size={16} /> {mode === "direct" ? "Gana el primero en llegar" : "Sale el último de la clasificación"}</span>
          <select className="duck-race__follow" aria-label="Seguir un pato" value={followedId} onChange={(event) => {
            followedRef.current = event.target.value;
            setFollowedId(followedRef.current);
            paint(elapsedRef.current);
          }}>
            <option value="">Todos los patos</option>
            {race.swimmers.map(swimmer => <option key={swimmer.participant.id} value={swimmer.participant.id}>#{swimmer.number} {swimmer.participant.name}</option>)}
          </select>
        </div>
        {error && <div className="duck-race__error" role="alert">{error}{phase === "finished" && <button type="button" className="text-button" onClick={finishRace}>Guardar resultado</button>}</div>}
      </section>

      <section className="duck-race__results" aria-label="Estado de los participantes">
        <div className="duck-race__ranking">
          <h2><Bird size={18} /> Clasificación</h2>
          <ol className="duck-race__swimmers" tabIndex={0} aria-label="Clasificación de los patos">
            {standings.map(({ swimmer, status: swimmerStatus, arm }, rank) => (
              <li key={swimmer.participant.id} data-status={phase === "ready" ? "ready" : swimmerStatus} data-followed={followedId === swimmer.participant.id || undefined}>
                <span className="duck-race__rank">{phase === "ready" ? "—" : rank + 1}</span>
                <i style={{ background: swimmer.participant.color }} aria-hidden="true" />
                <strong title={swimmer.participant.name}><small>#{swimmer.number}</small> {swimmer.participant.name}
                  {arm && swimmerStatus !== "out" && <small className="duck-race__arm">{armNames.get(arm)}</small>}
                </strong>
                <em>{phase === "ready" ? "En salida" : statusLabels[swimmerStatus]}</em>
              </li>
            ))}
          </ol>
          <button className="text-button duck-race__restart" type="button" disabled={restartDisabled} onClick={onRestart}>
            <RotateCcw size={14} /> Reiniciar con los habilitados
          </button>
        </div>
        <div className="duck-race__events">
          <h2>En el río</h2>
          {latestIncidents.length > 0 ? (
            <ul>
              {latestIncidents.map(event => <li key={event.id} data-incident={event.kind}><strong>{event.name}</strong><span>{duckIncidentLabels[event.kind]}</span></li>)}
            </ul>
          ) : <p>{phase === "ready" ? "Troncos, piedras y tortugas desvían a los patos. Un cocodrilo puede atraparlos o herirlos." : followedId ? "Sin incidentes para este pato." : "El grupo acaba de salir."}</p>}
          <span className="duck-race__sr" role="status">{latestIncidents[0] ? `${latestIncidents[0].name}. ${duckIncidentLabels[latestIncidents[0].kind]}` : ""}</span>
        </div>
      </section>
    </div>
  );
}
