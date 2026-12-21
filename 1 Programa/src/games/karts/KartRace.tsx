import { ArrowLeft, ArrowRight, ArrowUp, CircleStop, Flag, Gauge, Gift, Grip, Play, RefreshCw, RotateCcw, Tv, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DrawMode, GameStanding, Participant } from "../../core/types";
import { fortunaAudio } from "../../shared/audio/audioEngine";
import { CircuitPicker } from "../../shared/racing/CircuitPicker";
import { ResponsiveRaceSettings } from "../../shared/racing/ResponsiveRaceSettings";
import { RaceLapIndicator, RaceLapSelect } from "../../shared/racing/RaceLaps";
import { broadcastShot, type RaceView } from "../../shared/racing/raceView";
import { createKartCanvas, createKartMinimap, createKartScene } from "./kartScene";
import { createKartTrack, kartCourses, type KartCourseId, type KartLaps, type KartRaceSettings } from "./kartTrack";
import { kartCarType, kartCarTypes, type KartCarType } from "./kartCarTypes";
import {
  createKartRaceSeed, createKartWorld, idleKartControls, KART_STEP, kartItemLabels, kartMistakeLabels, kartRaceOptions, kartTrackVersion,
  kartTrackMarks, launchKart, prepareKartRace, rankKarts, readKartReplay, stepKartWorld,
  type KartControls, type KartDriver, type KartPose, type PreparedKartRace,
} from "./kartEngine";
import "./kartRace.css";

interface KartRaceProps {
  participants: Participant[];
  mode: DrawMode;
  initialSeed?: string;
  practiceRequested: boolean;
  settings: KartRaceSettings;
  onSettingsChange: (settings: KartRaceSettings) => void;
  onPracticeChange: (practice: boolean) => void;
  onCommit: (plan: PreparedKartRace) => void;
  onFinish: (driver: KartDriver, label: string, standings: GameStanding[]) => void;
  onRestart: () => void;
  restartDisabled: boolean;
}

const practiceRoster: Participant[] = [
  ["Tú", "#c55935"], ["Lina", "#278c87"], ["Mateo", "#edae43"], ["Inés", "#8568b0"],
  ["Bruno", "#4675b7"], ["Camila", "#bf5467"], ["Álex", "#779440"], ["Sofía", "#b8b3a2"],
].map(([name, color], index) => ({ id: `practice-${index}`, name, color }));

const actions = {
  left: { name: "Girar a la izquierda", icon: ArrowLeft }, right: { name: "Girar a la derecha", icon: ArrowRight },
  throttle: { name: "Acelerar", icon: ArrowUp }, brake: { name: "Frenar", icon: CircleStop },
  drift: { name: "Derrapar o hacer una acrobacia", icon: Grip }, item: { name: "Usar objeto", icon: Gift },
};
type DrivingAction = keyof typeof actions;
const keyActions: Record<string, DrivingAction> = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "throttle", KeyW: "throttle",
  ArrowDown: "brake", KeyS: "brake", ShiftLeft: "drift", ShiftRight: "drift", Space: "item",
};
const raceTime = (milliseconds: number) => `${(milliseconds / 1000).toFixed(1)} s`;

export function KartRace({ participants, mode, initialSeed, practiceRequested, settings, onSettingsChange, onPracticeChange, onCommit, onFinish, onRestart, restartDisabled }: KartRaceProps) {
  const [startingRoster] = useState(participants);
  const [resumed] = useState(Boolean(initialSeed));
  const [seed, setSeed] = useState(() => initialSeed ?? createKartRaceSeed(settings.course, settings.laps, settings.variant));
  const practice = practiceRequested && !resumed;
  const [practiceCar, setPracticeCar] = useState<KartCarType>("formula");
  const [phase, setPhase] = useState<"ready" | "countdown" | "racing" | "finished">("ready");
  const [countdown, setCountdown] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [rendererName, setRendererName] = useState("3D");
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<RaceView>(practice ? "follow" : "overview");
  const options = useMemo(() => kartRaceOptions(seed), [seed]);
  const version = kartTrackVersion(seed);
  const track = useMemo(() => createKartTrack(options.course, options.variant, version), [options.course, options.variant, version]);
  const roster = practice ? practiceRoster : startingRoster;
  const cars = useMemo(() => roster.map((_, index) => practice && index === 0 ? practiceCar : kartCarType(index).id), [roster, practice, practiceCar]);
  const world = useMemo(() => createKartWorld(track, options.laps, roster, seed), [track, options.laps, roster, seed]);
  const arenaRef = useRef<HTMLDivElement>(null);
  const webglRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLCanvasElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const drawMinimap = useRef<ReturnType<typeof createKartMinimap>>(null);
  const sceneRef = useRef<ReturnType<typeof createKartScene> | ReturnType<typeof createKartCanvas> | null>(null);
  const replay = useRef<PreparedKartRace | null>(null);
  const poses = useRef<KartPose[]>([]);
  const clock = useRef(0);
  const frame = useRef(0);
  const running = useRef(false);
  const reduced = useRef(false);
  const viewRef = useRef<RaceView>(view);
  const following = useRef("");
  const held = useRef(new Map<string, DrivingAction>());
  const useItem = useRef(false);
  const launchAt = useRef(Infinity);
  const startingLights = useRef<number | undefined>(undefined);
  const player = world.drivers[0];

  useEffect(() => { if (resumed) onSettingsChange(options); }, [onSettingsChange, options, resumed]);

  const paint = useCallback((time: number) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const plan = replay.current;
    const marks = plan ? readKartReplay(plan, time, poses.current) : kartTrackMarks(world);
    const positions = plan ? poses.current : world.drivers;
    let focus = practice ? 0 : roster.findIndex(person => person.id === following.current);
    if (focus < 0) {
      const winner = plan?.ranked[0];
      focus = winner && winner.endedAt > 0 && winner.endedAt <= time ? winner.number - 1
        : positions.reduce((lead, pose, index) => pose.distance > positions[lead].distance ? index : lead, 0);
    }
    scene.render(positions, marks, time, focus, viewRef.current, reduced.current, startingLights.current);
    if (viewRef.current !== "overview") drawMinimap.current?.(positions, focus);
  }, [world, practice, roster]);

  useEffect(() => {
    const arena = arenaRef.current, webgl = webglRef.current, fallback = fallbackRef.current;
    if (!arena || !webgl || !fallback) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => { reduced.current = preference.matches; };
    updateMotion();
    preference.addEventListener("change", updateMotion);
    drawMinimap.current = minimapRef.current ? createKartMinimap(minimapRef.current, track, roster) : null;
    const resize = () => {
      sceneRef.current?.resize(Math.max(1, arena.clientWidth), Math.max(1, arena.clientHeight));
      paint(clock.current);
    };
    const useFallback = () => {
      sceneRef.current?.dispose();
      sceneRef.current = createKartCanvas(fallback, track, roster, cars);
      setRendererName("2D");
    };
    const contextLost = (event: Event) => { event.preventDefault(); useFallback(); resize(); };
    try { sceneRef.current = createKartScene(webgl, track, roster, cars); setRendererName("3D"); }
    catch { useFallback(); }
    const observer = new ResizeObserver(resize);
    observer.observe(arena);
    webgl.addEventListener("webglcontextlost", contextLost);
    resize();
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", updateMotion);
      webgl.removeEventListener("webglcontextlost", contextLost);
      window.cancelAnimationFrame(frame.current);
      sceneRef.current?.dispose();
      sceneRef.current = null;
      drawMinimap.current = null;
    };
  }, [paint, track, roster, cars]);

  const press = useCallback((id: string, action: DrivingAction) => {
    if (held.current.has(id)) return;
    held.current.set(id, action);
    if (action === "item") useItem.current = true;
    if (action === "throttle") launchAt.current = performance.now();
  }, []);

  useEffect(() => {
    if (!practice || (phase !== "racing" && phase !== "countdown")) return;
    const down = (event: KeyboardEvent) => {
      const action = keyActions[event.code];
      if (!action || (event.target instanceof HTMLElement && event.target.closest("input, select, textarea"))) return;
      event.preventDefault(); press(event.code, action);
    };
    const up = (event: KeyboardEvent) => { held.current.delete(event.code); };
    const clear = () => { held.current.clear(); useItem.current = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", clear); };
  }, [phase, practice, press]);

  const saveRace = (plan: PreparedKartRace) => {
    try {
      const place = plan.standings.find(row => row.participantId === plan.selected.participant.id)?.position;
      onFinish(plan.selected, `Kart ${plan.selected.number} · Puesto ${place} · ${plan.laps} vueltas`, plan.standings);
      setError("");
    } catch (error) { setError(error instanceof Error ? error.message : "No se pudo guardar la carrera."); }
  };

  const changeView = (next: RaceView) => {
    viewRef.current = next;
    setView(next);
    paint(clock.current);
  };

  const reset = (course: KartCourseId, laps: KartLaps, drive = practice, variant: string | true | false | undefined = options.variant) => {
    running.current = false;
    replay.current = null;
    clock.current = 0;
    held.current.clear();
    useItem.current = false;
    launchAt.current = Infinity;
    startingLights.current = undefined;
    following.current = "";
    if (drive !== practice) {
      viewRef.current = drive ? "follow" : "overview";
      setView(viewRef.current);
    }
    if (drive !== practice) onPracticeChange(drive);
    setSelected("");
    setElapsed(0);
    setError("");
    setPhase("ready");
    const nextSeed = createKartRaceSeed(course, laps, variant || undefined);
    onSettingsChange(kartRaceOptions(nextSeed));
    setSeed(nextSeed);
  };

  const start = () => {
    if (running.current || phase !== "ready") return;
    let plan: PreparedKartRace | null = null;
    if (!practice) {
      try { plan = prepareKartRace(roster, mode, seed); onCommit(plan); }
      catch (error) { setError(error instanceof Error ? error.message : "No se pudo confirmar la salida."); return; }
    }
    replay.current = plan;
    running.current = true;
    setError("");
    setPhase("countdown");
    setCountdown(3);
    fortunaAudio.playEnterGame();
    const goAt = performance.now() + 3000;
    let last = goAt;
    let shown = 0;
    let lag = 0;
    let launched = false;
    const tick = (now: number) => {
      if (now < goAt) {
        const seconds = Math.ceil((goAt - now) / 1000);
        if (seconds !== startingLights.current) {
          startingLights.current = seconds;
          setCountdown(seconds);
          paint(0);
        }
        frame.current = window.requestAnimationFrame(tick);
        return;
      }
      if (!launched) {
        launched = true;
        startingLights.current = undefined;
        if (practice && launchAt.current >= goAt - 810 && launchAt.current <= goAt + 100
          && [...held.current.values()].includes("throttle")) launchKart(player);
        setPhase("racing");
      }
      if (plan) clock.current = Math.min(plan.durationMs, now - goAt);
      else {
        lag += Math.min(.15, (now - last) / 1000);
        const inputs = new Set(held.current.values());
        const control: KartControls = { ...idleKartControls, throttle: inputs.has("throttle"), brake: inputs.has("brake"),
          steer: Number(inputs.has("right")) - Number(inputs.has("left")), drift: inputs.has("drift"), useItem: useItem.current };
        for (; lag >= KART_STEP && !player.endedAt; lag -= KART_STEP) {
          stepKartWorld(world, { id: player.participant.id, input: control });
          useItem.current = false;
          control.useItem = false;
        }
        clock.current = world.timeMs;
      }
      last = now;
      paint(clock.current);
      const finished = plan ? clock.current >= plan.durationMs : Boolean(player.endedAt);
      if (clock.current - shown >= 110 || finished) { shown = clock.current; setElapsed(shown); }
      if (!finished) { frame.current = window.requestAnimationFrame(tick); return; }
      running.current = false;
      held.current.clear();
      setPhase("finished");
      if (plan) saveRace(plan);
    };
    frame.current = window.requestAnimationFrame(tick);
  };

  const locked = resumed || phase !== "ready" && !(practice && phase === "finished");
  const current = replay.current;
  const positions = current && phase !== "ready" ? poses.current : world.drivers;
  const finishTime = (index: number) => {
    const finish = current?.drivers[index].endedAt ?? 0;
    return finish > 0 && finish <= elapsed ? finish : Infinity;
  };
  const ranking = phase === "finished" && current ? current.ranked.map(driver => driver.number - 1)
    : !current ? rankKarts(world.drivers).map(driver => driver.number - 1)
      : roster.map((_, index) => index).sort((a, b) => finishTime(a) - finishTime(b) || (positions[b]?.distance ?? 0) - (positions[a]?.distance ?? 0));
  const practicePlace = ranking.indexOf(0) + 1;
  const watched = practice ? 0 : selected ? roster.findIndex(driver => driver.id === selected) : ranking[0];
  const currentMistake = phase === "racing" ? positions[watched]?.mistake ?? 0 : 0;
  const message = practice && player.messageUntil > elapsed ? player.message
    : currentMistake ? `${roster[watched].name} · ${kartMistakeLabels[currentMistake]}`
      : phase === "racing" && (positions[watched]?.draft ?? 0) > .13 ? "Rebufo" : "";
  const runningLap = practice ? player.laps + 1 : 1 + Math.max(0, Math.floor((positions[ranking[0]]?.distance ?? 0) / track.length));
  const close = view !== "overview";

  return <div className="kart-layout" data-kart-mode={practice ? "practice" : "draw"} data-kart-renderer={rendererName}
    data-kart-phase={phase} data-kart-circuit={options.course} data-camera-view={view} data-race-laps={options.laps}>
    <section className="kart-main" aria-label="Circuito de karts">
      <div className="kart-actions">
        <button type="button" className="kart-start" disabled={phase === "countdown" || phase === "racing" || (!practice && phase === "finished")} onClick={() => {
          if (practice && phase === "finished") reset(options.course, options.laps);
          else start();
        }}><Play size={17} fill="currentColor" />{phase === "finished" ? practice ? "Volver a practicar" : "Carrera finalizada"
          : phase === "countdown" || phase === "racing" ? "Carrera en curso" : resumed ? "Reanudar carrera" : practice ? "Conducir" : "Iniciar carrera"}</button>
        <select aria-label="Cámara de karts" value={view} onChange={event => changeView(event.target.value as RaceView)}>
          <option value="overview">Mapa completo</option><option value="follow">Cámara de seguimiento</option><option value="broadcast">Transmisión TV</option>
        </select>
        {!practice && <select aria-label="Seguir un piloto" value={selected} onChange={event => {
          following.current = event.target.value; setSelected(event.target.value); changeView(view === "overview" ? "follow" : view);
        }}><option value="">Líder de la carrera</option>{roster.map((person, index) => <option value={person.id} key={person.id}>{person.name} · {kartCarType(index).label}</option>)}</select>}
      </div>
      <ResponsiveRaceSettings label="Circuito y vueltas" detail={track.name}>
        <div className="kart-configuration">
          <CircuitPicker game="karts" value={options.course} variant={options.variant} label="Circuito" accessibleLabel="Circuito de la carrera"
            disabled={locked} originalMaps={kartCourses} onSelect={(course, generate) => reset(course, options.laps, practice, generate)} />
          <RaceLapSelect value={options.laps} disabled={locked} onChange={value => reset(options.course, value)} />
          <div className="kart-mode" aria-label="Tipo de carrera">
            <button type="button" aria-pressed={!practice} disabled={locked || startingRoster.length < 2} onClick={() => practice && reset(options.course, options.laps, false)}>Sorteo</button>
            <button type="button" aria-pressed={practice} disabled={locked} onClick={() => !practice && reset(options.course, options.laps, true)}>Práctica</button>
          </div>
          {practice && <label className="kart-car-choice">
            <span>Tu auto</span>
            <select value={practiceCar} disabled={locked} onChange={event => setPracticeCar(event.target.value as KartCarType)}>
              {kartCarTypes.map(car => <option key={car.id} value={car.id}>{car.label}</option>)}
            </select>
          </label>}
          <button type="button" className="kart-camera" disabled={locked} onClick={() => reset(options.course, options.laps, practice, true)}><RefreshCw size={16} /> Generar variante</button>
          {options.variant && <button type="button" className="kart-camera" disabled={locked} onClick={() => reset(options.course, options.laps, practice, false)}>Restaurar trazado</button>}
          <span className="kart-distance">{options.variant ? "Variante · " : ""}{Math.round(track.length)} m por vuelta · {rendererName}</span>
        </div>
      </ResponsiveRaceSettings>
      <div className="kart-arena" ref={arenaRef} data-chase={close || undefined}>
        <canvas ref={webglRef} className={rendererName === "3D" ? "is-active" : ""} aria-hidden="true" />
        <canvas ref={fallbackRef} className={rendererName === "2D" ? "is-active" : ""} aria-hidden="true" />
        <canvas ref={minimapRef} width={300} height={155} className={`kart-minimap${close ? " is-active" : ""}`} aria-hidden="true" />
        <div className="kart-telemetry">
          {practice && <span><Gauge size={17} /> <b>{Math.round(Math.abs(player.speed) * 3.6)}</b> km/h</span>}
          <RaceLapIndicator lap={Math.min(options.laps, runningLap)} laps={options.laps} finished={phase === "finished"} />
          {practice && <span><Gift size={17} /> {player.item ? kartItemLabels[player.item] : "Sin objeto"}</span>}
          <span aria-label="Tiempo de carrera">{raceTime(elapsed)}</span>
          {view === "broadcast" && <span><Tv size={16} /> {broadcastShot(elapsed, reduced.current).label}</span>}
        </div>
        {phase === "countdown" && <div className="kart-countdown" role="status"><strong>{countdown}</strong>{practice && <small>Acelera al final de la cuenta para salir con turbo</small>}</div>}
        {message && <div className="kart-feedback" role="status"><Zap size={16} />{message}</div>}
        {practice && player.driftCharge > .1 && <div className="kart-drift"><span>Turbo de derrape</span><progress max={2.45} value={player.driftCharge} /></div>}
        {practice && phase === "finished" && <div className="kart-countdown" role="status"><strong>Meta</strong><small>{practicePlace}.º · {raceTime(player.endedAt)}</small></div>}
      </div>
      {practice && <div className="kart-driving">
        <p>Flechas o WASD para conducir · Mayús para derrapar o hacer una acrobacia en el aire · Espacio para usar un objeto</p>
        <div className="kart-pedals" aria-label="Controles de conducción táctiles">
          {(Object.entries(actions) as [DrivingAction, typeof actions[DrivingAction]][]).map(([key, { name, icon: Icon }]) => <button type="button" key={key} aria-label={name}
            disabled={phase !== "racing" && phase !== "countdown"}
            onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); press(`touch-${event.pointerId}`, key); }}
            onPointerUp={event => held.current.delete(`touch-${event.pointerId}`)} onPointerCancel={event => held.current.delete(`touch-${event.pointerId}`)}
            onLostPointerCapture={event => held.current.delete(`touch-${event.pointerId}`)}><Icon size={18} /> <span>{name.split(" ")[0]}</span></button>)}
        </div>
      </div>}
      {error && <p className="kart-error" role="alert">{error} {phase === "finished" && current && <button type="button" onClick={() => saveRace(current)}>Guardar resultado</button>}</p>}
    </section>
    <aside className="kart-ranking" aria-label="Clasificación de karts">
      <h2><Flag size={16} /> {phase === "ready" ? "Parrilla de salida" : "Clasificación"}</h2>
      <ol tabIndex={0} aria-label="Pilotos ordenados por posición">{ranking.map((index, place) => (
        <li key={roster[index].id} data-followed={selected === roster[index].id || practice && index === 0 || undefined}>
          <span>{place + 1}</span><i style={{ background: roster[index].color }} aria-hidden="true" />
          <strong title={roster[index].name}>{roster[index].name}</strong>
          <small>{phase === "ready" || phase === "countdown" ? "Salida" : positions[index]?.distance >= track.length * options.laps - .05 ? "Meta" : `V. ${Math.max(1, 1 + Math.floor((positions[index]?.distance ?? 0) / track.length))}`}</small>
        </li>
      ))}</ol>
      {!practice && <button type="button" className="text-button kart-restart" disabled={restartDisabled} onClick={onRestart}><RotateCcw size={15} /> Reiniciar con los habilitados</button>}
      {practice && <p>Frena antes de la curva. Mantén el derrape y suéltalo para activar el turbo.</p>}
    </aside>
  </div>;
}
