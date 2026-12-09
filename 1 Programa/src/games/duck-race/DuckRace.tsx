import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bird, ChevronDown, Clock3, Flag, Play, RefreshCw, RotateCcw, Tv, Waves } from "lucide-react";
import type { DrawMode, GameStanding, Participant } from "../../core/types";
import { fortunaAudio } from "../../shared/audio/audioEngine";
import { CircuitPicker } from "../../shared/racing/CircuitPicker";
import { ResponsiveRaceSettings } from "../../shared/racing/ResponsiveRaceSettings";
import { RaceLapIndicator, RaceLapSelect } from "../../shared/racing/RaceLaps";
import { raceCircuits, isCircuitId } from "../../shared/racing/circuits";
import { broadcastShot, type RaceView } from "../../shared/racing/raceView";
import { createDuckRiverPainter, DUCK_RIVER_HEIGHT, DUCK_RIVER_WIDTH } from "./duckRaceCanvas";
import {
  createDuckRaceSeed, duckIncidentLabels, duckRiverNames, duckSwimmerPosition, duckSwimmerStatus, getDuckRiverFeatures,
  prepareDuckRace, resizeDuckRaceSeed, type DuckRacePlan, type DuckRaceSettings, type DuckRiverLayout, type DuckSwimmer,
} from "./duckRaceEngine";
import { createDuckRiverCourse, duckDistanceRange, isDuckDistance } from "./duckRiverCourse";
import { createDuckRiverScene } from "./duckRiverScene";
import "./duckRace.css";

interface DuckRaceProps {
  participants: Participant[];
  mode: DrawMode;
  initialSeed?: string;
  settings: DuckRaceSettings;
  onSettingsChange: (settings: DuckRaceSettings) => void;
  onCommit: (plan: DuckRacePlan) => void;
  onFinish: (swimmer: DuckSwimmer, label: string, standings: readonly GameStanding[]) => void;
  onRestart: () => void;
  restartDisabled: boolean;
}

const statusLabels = { swimming: "Nadando", injured: "Herido", finished: "En meta", out: "Fuera" };
const elapsedSeconds = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

function formatRaceTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds - minutes * 60;
  if (!minutes) return `${elapsedSeconds.format(remaining)} s`;
  return remaining ? `${minutes} min ${elapsedSeconds.format(remaining)} s` : `${minutes} min`;
}

function leadingDuck(swimmers: readonly DuckSwimmer[], elapsed: number) {
  let leader = swimmers[0];
  let distance = -1;
  for (const swimmer of swimmers) {
    if (swimmer.caught && swimmer.endMs <= elapsed) continue;
    const { raceProgress: progress } = duckSwimmerPosition(swimmer, elapsed);
    if (progress > distance || (progress === distance && swimmer.endMs <= elapsed && swimmer.endMs < leader.endMs)) {
      leader = swimmer;
      distance = progress;
    }
  }
  return leader.participant.id;
}

export function DuckRace({ participants, mode, initialSeed, settings, onSettingsChange, onCommit, onFinish, onRestart, restartDisabled }: DuckRaceProps) {
  const [startingRoster] = useState(participants);
  const [resumedRace] = useState(Boolean(initialSeed));
  const [seed, setSeed] = useState(() => initialSeed ?? createDuckRaceSeed(settings));
  const race = useMemo(() => prepareDuckRace(startingRoster, mode, seed), [startingRoster, mode, seed]);
  const course = useMemo(() => createDuckRiverCourse(race), [race]);
  const appliedDistance = race.distanceMeters ?? Math.round(course.shortestDistance);
  const [distanceInput, setDistanceInput] = useState(() => String(appliedDistance));
  const features = useMemo(() => getDuckRiverFeatures(race), [race]);
  const armNames = useMemo(() => new Map(race.forks?.flatMap(fork => fork.arms.map(arm => [arm.id, arm.name]))), [race]);
  const [phase, setPhase] = useState<"ready" | "racing" | "finished">("ready");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [followedId, setFollowedId] = useState("");
  const [view, setView] = useState<RaceView>("overview");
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
  const viewRef = useRef<RaceView>("overview");
  const signScaleRef = useRef(1);
  const mapLocked = phase !== "ready" || resumedRace;
  const requestedDistance = Number(distanceInput);
  const validDistance = isDuckDistance(requestedDistance);
  const pendingDistance = !mapLocked && requestedDistance !== appliedDistance;

  useEffect(() => {
    if (race.distanceMeters !== undefined) onSettingsChange({ layout: race.layout, circuit: race.circuit,
      distanceMeters: race.distanceMeters, procedural: Boolean(race.variant), variant: race.variant, laps: race.laps ?? 1 });
  }, [onSettingsChange, race.circuit, race.distanceMeters, race.laps, race.layout, race.variant]);

  const paint = useCallback((time: number) => {
    const currentView = viewRef.current;
    const highlight = time >= race.durationMs ? race.selected.participant.id
      : followedRef.current || (currentView !== "overview" ? leadingDuck(race.swimmers, time) : "");
    if (sceneRef.current) {
      sceneRef.current.render(time, highlight, reducedMotionRef.current, currentView);
      return;
    }
    const canvas = fallbackRef.current;
    const painter = painterRef.current;
    if (!canvas || !painter) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(canvas.width / DUCK_RIVER_WIDTH, 0, 0, canvas.height / DUCK_RIVER_HEIGHT, 0, 0);
    painter(context, time, reducedMotionRef.current, highlight, signScaleRef.current, currentView);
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
    const placement = mode === "direct" ? "Primero en meta" : race.selected.caught ? "Fuera de carrera" : "Último en meta";
    const label = `Pato ${race.selected.number} · ${placement} · ${formatRaceTime(Math.round(race.durationMs / 100) / 10)}${race.laps ? ` · ${race.laps} V` : ""}`;
    try {
      onFinish(race.selected, label, race.standings);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el resultado.");
    }
  };

  const startRace = () => {
    if (runningRef.current || phase !== "ready" || pendingDistance) return;
    try {
      onCommit(race);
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
      return b.raceProgress - a.raceProgress || a.swimmer.number - b.swimmer.number;
    });
  }, [elapsed, race]);
  const swimmingCount = standings.filter(row => row.status === "swimming" || row.status === "injured").length;
  const outCount = standings.filter(row => row.status === "out").length;
  const status = phase === "ready" ? `${participants.length} patos en la salida`
    : phase === "finished" ? "Han terminado de nadar" : `${swimmingCount} nadando · ${outCount} fuera`;
  const rapids = features.filter(feature => feature.kind === "rapid").length;
  const estimatedTime = formatRaceTime(Math.round(race.durationMs / 5000) * 5);
  const longerRoute = Math.round(course.longestDistance);

  const mapName = race.circuit ? raceCircuits[race.circuit].name : duckRiverNames[race.layout];
  const laps = race.laps ?? 1;
  const leadLap = (standings.find(row => row.swimmer.participant.id === followedId) ?? standings[0])?.lap ?? 1;
  const selection = { layout: race.layout, circuit: race.circuit, procedural: Boolean(race.variant), variant: race.variant, laps };
  const changeRiver = (map: Omit<DuckRaceSettings, "distanceMeters">, regenerate: boolean) => {
    if (mapLocked || runningRef.current) return;
    const distanceMeters = validDistance ? requestedDistance : appliedDistance;
    const next = { ...map, distanceMeters };
    setDistanceInput(String(distanceMeters));
    setError("");
    setSeed(regenerate ? createDuckRaceSeed(next) : resizeDuckRaceSeed(seed, next));
  };

  return (
    <div className="duck-race__layout" data-river-layout={race.layout} data-river-circuit={race.circuit} data-river-meters={appliedDistance}
      data-render-mode={renderMode} data-camera-view={view} data-race-laps={laps}>
      <section className="duck-race__main" aria-label="Río de la carrera">
        <header className="duck-race__status">
          <span><Waves size={18} /> <strong>{mapName}{race.variant ? " · Variante" : ""}</strong><span className="duck-race__water-status">{status}</span></span>
          <span className="duck-race__timing"><RaceLapIndicator lap={leadLap} laps={laps} finished={phase === "finished"} />
            <span className="duck-race__clock" aria-label="Tiempo transcurrido">{(elapsed / 1000).toFixed(1)} s</span></span>
        </header>
        <div className="duck-race__actions">
          <button type="button" className="start-button duck-race__start" disabled={phase !== "ready" || pendingDistance} onClick={startRace}>
            <Play size={17} fill="currentColor" /> {phase === "ready" ? (resumedRace ? "Reanudar carrera" : "Iniciar carrera")
              : phase === "racing" ? "Carrera en curso" : "Carrera finalizada"}
          </button>
          <select className="duck-race__follow" aria-label="Cámara de Patos" value={view} onChange={event => {
            viewRef.current = event.target.value as RaceView;
            setView(viewRef.current);
            paint(elapsedRef.current);
          }}>
            <option value="overview">Mapa completo</option><option value="follow">Seguir de cerca</option><option value="broadcast">Transmisión TV</option>
          </select>
          <select className="duck-race__follow" aria-label="Seguir un pato" value={followedId} onChange={(event) => {
            followedRef.current = event.target.value;
            setFollowedId(followedRef.current);
            paint(elapsedRef.current);
          }}>
            <option value="">Todos los patos</option>
            {race.swimmers.map(swimmer => <option key={swimmer.participant.id} value={swimmer.participant.id}>#{swimmer.number} {swimmer.participant.name}</option>)}
          </select>
        </div>
        <ResponsiveRaceSettings label="Recorrido y vueltas">
          <form className="duck-race__map-options" aria-label="Configurar recorrido" onSubmit={event => {
            event.preventDefault();
            if (validDistance && pendingDistance) changeRiver(selection, false);
          }}>
            <CircuitPicker<DuckRiverLayout> game="patos" value={race.circuit ?? race.layout} variant={race.variant}
              label="Mapa del río" accessibleLabel="Elegir mapa del río" disabled={mapLocked} originalMaps={duckRiverNames}
              onSelect={(value, generate) => changeRiver(isCircuitId(value)
                ? { layout: race.layout, circuit: value, laps, procedural: generate } : { layout: value, laps }, true)} />
            <RaceLapSelect value={laps} disabled={mapLocked} onChange={value => changeRiver({ ...selection, laps: value }, false)} />
            <div className="duck-race__distance-controls">
              <label className="duck-race__map-field">
                <span>Longitud del recorrido</span>
                <span className="duck-race__distance-entry">
                  <input type="number" min={duckDistanceRange.min} max={duckDistanceRange.max} step={1} required
                    value={distanceInput} disabled={mapLocked} aria-invalid={!mapLocked && !validDistance || undefined}
                    aria-describedby="duck-race-distance-hint" onChange={event => setDistanceInput(event.target.value)} />
                  <small aria-hidden="true">m</small>
                </span>
              </label>
              <button type="submit" className="text-button duck-race__apply-distance" disabled={!pendingDistance || !validDistance}>Aplicar</button>
            </div>
            <div className="duck-race__estimate">
              <span>{phase === "finished" ? "Duración de la carrera" : "Duración estimada"}</span>
              <output><Clock3 size={16} aria-hidden="true" />{phase === "finished" ? formatRaceTime(Math.round(elapsed / 100) / 10) : `≈ ${estimatedTime}`}</output>
            </div>
            <small id="duck-race-distance-hint" className="duck-race__map-note">
              {resumedRace ? "Ronda recuperada con el recorrido fijado al iniciar."
                : mapLocked ? "Recorrido fijado para esta carrera."
                : !validDistance ? `Introduce un número entero entre ${duckDistanceRange.min} y ${duckDistanceRange.max} m.`
                  : pendingDistance ? "Aplica la longitud para ver el río adaptado y comenzar."
                    : `De ${duckDistanceRange.min} a ${duckDistanceRange.max} m por la ruta más corta.`}
            </small>
          </form>
        </ResponsiveRaceSettings>
        <div className="duck-race__arena" ref={arenaRef} role="img" aria-label={`${mapName}, con salida, meta, corrientes y obstáculos${race.forks ? " en distintos brazos del río" : ""}. Vista ${renderMode === "3d" ? "3D" : "2D"}.`}>
          <canvas ref={webglRef} className={renderMode === "3d" ? "is-active" : ""} aria-hidden="true" />
          <canvas ref={fallbackRef} width={DUCK_RIVER_WIDTH} height={DUCK_RIVER_HEIGHT} className={renderMode === "2d" ? "is-active" : ""} aria-hidden="true" />
        </div>
        <details className="content-disclosure duck-race__course-legend">
          <summary><Waves size={16} /> Elementos del río <ChevronDown size={16} /></summary>
          <ul className="duck-race__legend" aria-label="Elementos del río">
          <li><i className="duck-race__key--fast" /> Corriente rápida</li>
          <li><i className="duck-race__key--slow" /> Agua lenta</li>
          <li><i className="duck-race__key--obstacle" /> Troncos y piedras</li>
          <li><i className="duck-race__key--turtle" /> Tortugas</li>
          <li><i className="duck-race__key--crocodile" /> Cocodrilos</li>
          {rapids > 0 && <li><i className="duck-race__key--rapid" /> Saltos de agua</li>}
          {features.some(feature => feature.kind === "eddy") && <li><i className="duck-race__key--eddy" /> Remolinos</li>}
          </ul>
        </details>
        <div className="duck-race__map-tools">
          <button type="button" className="text-button duck-race__new-map" disabled={mapLocked} onClick={() => changeRiver({ ...selection, procedural: true, variant: undefined }, true)}>
            <RefreshCw size={16} /> Generar variante
          </button>
          {race.variant && <button type="button" className="text-button" disabled={mapLocked}
            onClick={() => changeRiver({ ...selection, procedural: false }, true)}>Restaurar trazado</button>}
          {view === "broadcast" && <span className="duck-race__shot"><Tv size={15} /> {broadcastShot(elapsed, reducedMotionRef.current).label}</span>}
          <span className="duck-race__map-metrics">{longerRoute > appliedDistance ? `${appliedDistance}–${longerRoute}` : appliedDistance} m{laps > 1 ? ` por vuelta · ${appliedDistance * laps} m mínimo total` : ""} · {race.forks ? `${race.forks.length} bifurcaciones` : `${rapids} ${rapids === 1 ? "salto" : "saltos"}`} · {renderMode === "3d" ? "3D" : "2D"}</span>
          <span className="duck-race__finish-rule"><Flag size={16} /> {mode === "direct" ? "Gana el primero en llegar" : "Sale el último de la clasificación"}</span>
        </div>
        {error && <div className="duck-race__error" role="alert">{error}{phase === "finished" && <button type="button" className="text-button" onClick={finishRace}>Guardar resultado</button>}</div>}
      </section>

      <section className="duck-race__results" aria-label="Estado de los participantes">
        <div className="duck-race__ranking">
          <h2><Bird size={18} /> Clasificación</h2>
          <ol className="duck-race__swimmers" tabIndex={0} aria-label="Clasificación de los patos">
            {standings.map(({ swimmer, status: swimmerStatus, arm, lap }, rank) => (
              <li key={swimmer.participant.id} data-status={phase === "ready" ? "ready" : swimmerStatus} data-followed={followedId === swimmer.participant.id || undefined}>
                <span className="duck-race__rank">{phase === "ready" ? "—" : rank + 1}</span>
                <i style={{ background: swimmer.participant.color }} aria-hidden="true" />
                <strong title={swimmer.participant.name}><small>#{swimmer.number}</small> {swimmer.participant.name}
                  {arm && swimmerStatus !== "out" && <small className="duck-race__arm">{armNames.get(arm)}</small>}
                </strong>
                <em>{phase === "ready" ? "En salida" : swimmerStatus === "swimming" && laps > 1 ? `V. ${lap}` : statusLabels[swimmerStatus]}</em>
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
