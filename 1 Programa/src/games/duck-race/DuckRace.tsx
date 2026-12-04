import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bird, Flag, Play, RotateCcw, Waves } from "lucide-react";
import type { DrawMode, GameStanding, Participant } from "../../core/types";
import { fortunaAudio } from "../../shared/audio/audioEngine";
import { createDuckRiverPainter, DUCK_RIVER_HEIGHT, DUCK_RIVER_WIDTH } from "./duckRaceCanvas";
import {
  createDuckRaceSeed, duckIncidentLabels, duckRiverNames, duckSwimmerPosition, duckSwimmerStatus, prepareDuckRace,
  type DuckSwimmer,
} from "./duckRaceEngine";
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

export function DuckRace({ participants, mode, initialSeed, onCommit, onFinish, onRestart, restartDisabled }: DuckRaceProps) {
  const [race] = useState(() => prepareDuckRace(participants, mode, initialSeed ?? createDuckRaceSeed()));
  const [phase, setPhase] = useState<"ready" | "racing" | "finished">("ready");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [followedId, setFollowedId] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const painterRef = useRef<ReturnType<typeof createDuckRiverPainter> | null>(null);
  const elapsedRef = useRef(0);
  const frameRef = useRef(0);
  const runningRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const followedRef = useRef("");
  const signScaleRef = useRef(1);

  const paint = useCallback((time: number) => {
    const canvas = canvasRef.current;
    const painter = painterRef.current;
    if (!canvas || !painter) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(canvas.width / DUCK_RIVER_WIDTH, 0, 0, canvas.height / DUCK_RIVER_HEIGHT, 0, 0);
    const highlight = time >= race.durationMs ? race.selected.participant.id : followedRef.current;
    painter(context, time, reducedMotionRef.current, highlight, signScaleRef.current);
  }, [race]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => { reducedMotionRef.current = preference.matches; };
    syncMotion();
    preference.addEventListener("change", syncMotion);
    painterRef.current ??= createDuckRiverPainter(race);
    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const displayWidth = Math.max(1, canvas.clientWidth);
      canvas.width = Math.round(displayWidth * scale);
      canvas.height = Math.round(canvas.width * DUCK_RIVER_HEIGHT / DUCK_RIVER_WIDTH);
      signScaleRef.current = Math.max(1, Math.min(2.6, 970 / displayWidth));
      paint(elapsedRef.current);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", syncMotion);
      window.cancelAnimationFrame(frameRef.current);
    };
  }, [paint, race]);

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
      progress: duckSwimmerPosition(swimmer, elapsed).progress,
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

  return (
    <div className="duck-race__layout">
      <section className="duck-race__main" aria-label="Río de la carrera">
        <header className="duck-race__status">
          <span><Waves size={18} /> <strong>{duckRiverNames[race.layout]}</strong><span className="duck-race__water-status">{status}</span></span>
          <span className="duck-race__clock" aria-label="Tiempo transcurrido">{(elapsed / 1000).toFixed(1)} s</span>
        </header>
        <div className="duck-race__arena">
          <canvas ref={canvasRef} width={DUCK_RIVER_WIDTH} height={DUCK_RIVER_HEIGHT} role="img"
            aria-label="Río visto desde arriba, con salida, meta, corrientes, obstáculos y animales" />
        </div>
        <ul className="duck-race__legend" aria-label="Elementos del río">
          <li><i className="duck-race__key--fast" /> Corriente rápida</li>
          <li><i className="duck-race__key--slow" /> Agua lenta</li>
          <li><i className="duck-race__key--obstacle" /> Troncos y piedras</li>
          <li><i className="duck-race__key--turtle" /> Tortugas</li>
          <li><i className="duck-race__key--crocodile" /> Cocodrilos</li>
        </ul>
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
            {standings.map(({ swimmer, status: swimmerStatus }, rank) => (
              <li key={swimmer.participant.id} data-status={phase === "ready" ? "ready" : swimmerStatus} data-followed={followedId === swimmer.participant.id || undefined}>
                <span className="duck-race__rank">{phase === "ready" ? "—" : rank + 1}</span>
                <i style={{ background: swimmer.participant.color }} aria-hidden="true" />
                <strong title={swimmer.participant.name}><small>#{swimmer.number}</small> {swimmer.participant.name}</strong>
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
