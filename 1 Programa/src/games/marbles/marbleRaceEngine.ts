import type { DrawMode, MarbleDifficulty, MarbleFinishRule, Participant } from "../../core/types";
import { CatmullRomCurve3, Vector3 } from "three";
import { circuitCenterline, circuitOverpass, defaultCircuit, deformCircuit, isCircuitId, overpassHeight, raceCircuits, type CircuitId } from "../../shared/racing/circuits.ts";
import type { RaceLaps } from "../../shared/racing/raceView.ts";
import { buildMarbleGuide, marbleLayoutIds, type MarbleLayout } from "./marbleTrackLayouts.ts";
import { activeMarbleWeather, marbleWeatherAtProgress, marbleWeatherEnvelope, marbleWeatherTime, scheduleMarbleWeather } from "./marbleWeather.ts";

export type MarblePower = "boost" | "shield" | "freeze" | "reverse" | "giant" | "tiny" | "restart";
export type TrackObstacleType = "spinner" | "bumpers" | "gate" | "boost" | "ice" | "portal" | "hammer" | "funnel";
export type TrackSectionType =
  | "start"
  | "straight"
  | "curve"
  | "s-curve"
  | "tunnel"
  | "funnel"
  | "split"
  | "speed-zone"
  | "ice-zone"
  | "finish";
export type TrackZoneType = "launch" | "turbo" | "turbine" | "ice" | "portal" | "forge" | "gravity" | "royal";
export type MarbleTrackEventType = "freeze" | "river" | "tornado" | "quake";

export interface TrackPoint {
  x: number;
  y: number;
  /** Altura del centro de la pieza en unidades del escenario 3D. */
  elevation?: number;
  /** Peralte en radianes. Positivo inclina la pieza hacia su lado izquierdo. */
  bank?: number;
}

export type TrackSurface = "steel" | "grip" | "turbo" | "ice" | "mesh";

export interface TrackModuleDefinition {
  id: string;
  type: TrackSectionType;
  surface: TrackSurface;
  speedMultiplier: number;
  surfaceGrip: number;
  elevationBias: number;
  bankStrength: number;
}

export interface TrackObstacle {
  id: string;
  type: TrackObstacleType;
  progress: number;
  sectionId: string;
  zoneId: string;
  scale: number;
}

export interface TrackPowerZone {
  id: string;
  progress: number;
  color: string;
  power: MarblePower;
  zoneId: string;
  scale: number;
}

export interface MarbleTrackEvent {
  id: string;
  type: MarbleTrackEventType;
  title: string;
  detail: string;
  color: string;
  progress: number;
  startProgress: number;
  endProgress: number;
  intensity: number;
  flowDirection?: -1 | 1;
  /** Race clock for older tracks whose weather affected the entire field. */
  startsAtMs?: number;
  durationMs?: number;
}

export interface TrackSection {
  id: string;
  type: TrackSectionType;
  zoneId: string;
  startPointIndex: number;
  endPointIndex: number;
  startProgress: number;
  endProgress: number;
  difficulty: number;
  moduleId: string;
  surface: TrackSurface;
  length: number;
  turn: number;
  entryHeading: number;
  exitHeading: number;
  connectorGap: number;
  clearance: number;
  bridgeLift: number;
  bank: number;
  grade: number;
  elevationDelta: number;
  speedMultiplier: number;
  surfaceGrip: number;
}

export interface TrackZone {
  id: string;
  type: TrackZoneType;
  label: string;
  color: string;
  startProgress: number;
  endProgress: number;
  centerProgress: number;
  sectionCount: number;
  scale: number;
}

export interface MarbleTrack {
  seed: string;
  signature: string;
  name: string;
  layout: MarbleLayout;
  lengthMeters: number;
  difficulty: MarbleDifficulty;
  points: TrackPoint[];
  sections: TrackSection[];
  zones: TrackZone[];
  obstacles: TrackObstacle[];
  powerZones: TrackPowerZone[];
  events: MarbleTrackEvent[];
  checkpoints: number[];
  risk: number;
  trackWidth: number;
  mapScale: number;
  lengthRating: "Corta" | "Larga" | "Extrema";
  circuit?: CircuitId;
  closed?: boolean;
  laps?: RaceLaps;
}

export interface MarbleRacer {
  id: string;
  number: number;
  participant: Participant;
  color: string;
  accent: string;
  durationMs: number;
  power: MarblePower | null;
  powerAt: number;
  /** Rival al que se dirige un poder ofensivo; null para poderes propios. */
  powerTargetId: string | null;
  /** Poder ofensivo recibido desde una canica que venía detrás. */
  incomingPower: MarblePower | null;
  incomingPowerAt: number;
  incomingPowerSourceId: string | null;
  /** Probabilidad determinista de obtener poder según su posición provisional. */
  comebackChance: number;
  /** Punto de una eventual salida de pista; 2 significa que no habrá rescate. */
  recoveryAt: number;
  recoveryDirection: -1 | 1;
  lane: number;
  previousWinner: boolean;
}

export interface PreparedMarbleRace {
  track: MarbleTrack;
  racers: MarbleRacer[];
  selected: MarbleRacer;
  mode: DrawMode;
  difficulty: MarbleDifficulty;
  finishRule: MarbleFinishRule;
}

export interface TrackValidationResult {
  valid: boolean;
  connected: boolean;
  inBounds: boolean;
  sectionCount: number;
  zoneCount: number;
  completionRate: number;
}

export interface MarbleMotionState {
  raw: number;
  progress: number;
  raceProgress: number;
  lap: number;
  velocity: number;
  lateralImpulse: number;
  verticalOffset: number;
  spinAngle: number;
  section: TrackSection;
  powerActive: boolean;
  incomingPowerActive: boolean;
  activePower: MarblePower | null;
  activeTrackEvent: MarbleTrackEventType | null;
  trackEventIntensity: number;
  recovering: boolean;
  recoveryPhase: number;
  recoveryLift: number;
  recoveryDirection: -1 | 1;
  radiusScale: number;
  finished: boolean;
}

interface DifficultyConfig {
  rows: number;
  sectionCount: number;
  zoneTypes: TrackZoneType[];
  obstacleMin: number;
  obstacleMax: number;
  powerZones: number;
  powerChance: number;
  durationBaseMs: number;
  risk: number;
  trackWidth: number;
  featureScale: number;
  mapScale: number;
  maximumElevation: number;
  maximumBridgeLift: number;
  eventCount: number;
  lengthRating: MarbleTrack["lengthRating"];
}

export const marbleDifficultyConfig: Record<MarbleDifficulty, DifficultyConfig> = {
  easy: {
    rows: 3,
    sectionCount: 22,
    zoneTypes: ["launch", "turbo", "turbine", "royal"],
    obstacleMin: 2,
    obstacleMax: 3,
    powerZones: 1,
    powerChance: 0.2,
    durationBaseMs: 16000,
    risk: 1,
    trackWidth: 68,
    featureScale: 0.82,
    mapScale: 2,
    maximumElevation: 5.6,
    maximumBridgeLift: 1.6,
    eventCount: 2,
    lengthRating: "Corta",
  },
  medium: {
    rows: 4,
    sectionCount: 38,
    zoneTypes: ["launch", "turbo", "turbine", "ice", "forge", "royal"],
    obstacleMin: 7,
    obstacleMax: 10,
    powerZones: 5,
    powerChance: 0.58,
    durationBaseMs: 29000,
    risk: 3,
    trackWidth: 76,
    featureScale: 1,
    mapScale: 2.7,
    maximumElevation: 11.2,
    maximumBridgeLift: 3.1,
    eventCount: 4,
    lengthRating: "Larga",
  },
  hard: {
    rows: 5,
    sectionCount: 56,
    zoneTypes: ["launch", "turbo", "turbine", "ice", "portal", "forge", "gravity", "royal"],
    obstacleMin: 16,
    obstacleMax: 22,
    powerZones: 9,
    powerChance: 0.9,
    durationBaseMs: 46000,
    risk: 5,
    trackWidth: 84,
    featureScale: 1.2,
    mapScale: 3.5,
    maximumElevation: 18.5,
    maximumBridgeLift: 5.3,
    eventCount: 6,
    lengthRating: "Extrema",
  },
};

// The seed also identifies the geometry so a saved commitment reconstructs
// the same map, including rounds created with the older UUID-only seeds.
export const MARBLE_GEOMETRY_V3_PREFIX = "m3-";
export const MARBLE_LOCAL_WEATHER_PREFIX = "m4-";
export const MARBLE_COURSE_V5_PREFIX = "m5-";
const marbleCircuitPrefix = "m6-";
const expandedMarbleCircuitPrefix = "m7-";

const usesSteeperCourse = (seed: string) => seed.startsWith(MARBLE_COURSE_V5_PREFIX)
  || seed.startsWith(marbleCircuitPrefix) || seed.startsWith(expandedMarbleCircuitPrefix);
const hasLocalWeather = (seed: string) => usesSteeperCourse(seed) || seed.startsWith(MARBLE_LOCAL_WEATHER_PREFIX);
const hasRevisedGeometry = (seed: string) => hasLocalWeather(seed) || seed.startsWith(MARBLE_GEOMETRY_V3_PREFIX);
const marbleGeometryV3 = {
  easy: { width: 92, height: 5.6, gradeVariation: 0.12 },
  medium: { width: 76, height: 12.5, gradeVariation: 0.5 },
  hard: { width: 62, height: 23, gradeVariation: 0.84 },
};
const marbleGeometryV5 = {
  easy: marbleGeometryV3.easy,
  medium: { width: 72, height: 14.8, gradeVariation: 0.62 },
  hard: { width: 56, height: 27, gradeVariation: 1.02 },
};

const marbleCourseSettings = {
  easy: marbleDifficultyConfig.easy,
  medium: { ...marbleDifficultyConfig.medium, obstacleMin: 10, obstacleMax: 13, eventCount: 5, durationBaseMs: 31_000 },
  hard: { ...marbleDifficultyConfig.hard, obstacleMin: 24, obstacleMax: 28, eventCount: 8, durationBaseMs: 52_000 },
};

const marbleSettingsFor = (seed: string, difficulty: MarbleDifficulty) =>
  (usesSteeperCourse(seed) ? marbleCourseSettings : marbleDifficultyConfig)[difficulty];

export const marbleTrackWidthMeters = (track: MarbleTrack) =>
  track.trackWidth / 33 * (track.seed.startsWith(expandedMarbleCircuitPrefix) ? 1.32 : 1);

const POWER_SEQUENCE: MarblePower[] = ["boost", "shield", "freeze", "reverse", "giant", "tiny", "restart"];
const TRACK_NAMES = ["Fábrica Fortuna", "Circuito Imperial", "Corona Mecánica", "Fundición Real", "Taller de Neón"];
const ZONE_SEQUENCE: Record<TrackZoneType, { label: string; color: string }> = {
  launch: { label: "Compuerta Real", color: "#f6bd35" },
  turbo: { label: "Recta Turbo", color: "#09e0df" },
  turbine: { label: "Núcleo Turbina", color: "#f6bd35" },
  ice: { label: "Cámara Glacial", color: "#8fe9ff" },
  portal: { label: "Enlace Cuántico", color: "#d679ff" },
  forge: { label: "Forja de Martillos", color: "#ef6b45" },
  gravity: { label: "Pozo Gravitatorio", color: "#9c62ff" },
  royal: { label: "Meta Imperial", color: "#f6bd35" },
};
const POWER_COLORS: Record<MarblePower, string> = {
  boost: "#00dff3",
  shield: "#74e46e",
  freeze: "#8fe9ff",
  reverse: "#e45e54",
  giant: "#f6bd35",
  tiny: "#c779ff",
  restart: "#9c62ff",
};

const TRACK_EVENT_LIBRARY: Record<MarbleTrackEventType, Omit<MarbleTrackEvent, "id" | "progress" | "startProgress" | "endProgress" | "intensity">> = {
  freeze: {
    type: "freeze",
    title: "La pista se congeló",
    detail: "El canal pierde agarre y las canicas derrapan",
    color: "#8fe9ff",
  },
  river: {
    type: "river",
    title: "Un río cruzó la pista",
    detail: "La corriente empuja las canicas de lado",
    color: "#32a9ff",
  },
  tornado: {
    type: "tornado",
    title: "Tornado en el circuito",
    detail: "El viento cambia la trayectoria y levanta las canicas",
    color: "#d679ff",
  },
  quake: {
    type: "quake",
    title: "Temblor en la fábrica",
    detail: "La pista vibra y desestabiliza la carrera",
    color: "#ff7a45",
  },
};

export const powersByDifficulty: Record<MarbleDifficulty, MarblePower[]> = {
  easy: ["boost", "shield"],
  medium: ["boost", "shield", "freeze", "giant", "tiny"],
  hard: POWER_SEQUENCE,
};

const zoneObstacleLibrary: Record<TrackZoneType, TrackObstacleType[]> = {
  launch: ["gate", "bumpers"],
  turbo: ["gate", "bumpers", "boost"],
  turbine: ["spinner", "bumpers", "funnel"],
  ice: ["ice", "gate", "bumpers"],
  portal: ["portal", "gate", "funnel"],
  forge: ["hammer", "spinner", "gate"],
  gravity: ["funnel", "portal", "spinner"],
  royal: ["gate", "bumpers"],
};

/**
 * Piezas reutilizables de la pista. El generador escoge una variante compatible
 * con la zona y después conecta sus extremos sobre el trazado procedural.
 */
export const marbleSectionModuleLibrary: Record<TrackSectionType, readonly TrackModuleDefinition[]> = {
  start: [
    { id: "launch-gate-a", type: "start", surface: "grip", speedMultiplier: 0.86, surfaceGrip: 1.18, elevationBias: -0.015, bankStrength: 0.25 },
  ],
  straight: [
    { id: "steel-straight-a", type: "straight", surface: "steel", speedMultiplier: 1, surfaceGrip: 1, elevationBias: 0.012, bankStrength: 0.72 },
    { id: "steel-straight-b", type: "straight", surface: "mesh", speedMultiplier: 0.97, surfaceGrip: 1.08, elevationBias: -0.008, bankStrength: 0.78 },
  ],
  curve: [
    { id: "banked-curve-a", type: "curve", surface: "grip", speedMultiplier: 0.96, surfaceGrip: 1.16, elevationBias: 0.02, bankStrength: 1.45 },
    { id: "banked-curve-b", type: "curve", surface: "steel", speedMultiplier: 0.93, surfaceGrip: 0.96, elevationBias: -0.012, bankStrength: 1.7 },
  ],
  "s-curve": [
    { id: "serpent-a", type: "s-curve", surface: "grip", speedMultiplier: 0.91, surfaceGrip: 1.2, elevationBias: 0.01, bankStrength: 1.85 },
    { id: "serpent-b", type: "s-curve", surface: "mesh", speedMultiplier: 0.89, surfaceGrip: 1.1, elevationBias: -0.018, bankStrength: 1.7 },
  ],
  tunnel: [
    { id: "tunnel-ribbed-a", type: "tunnel", surface: "grip", speedMultiplier: 0.92, surfaceGrip: 1.15, elevationBias: 0.055, bankStrength: 0.9 },
    { id: "tunnel-drop-b", type: "tunnel", surface: "steel", speedMultiplier: 1.02, surfaceGrip: 0.94, elevationBias: -0.045, bankStrength: 0.82 },
  ],
  funnel: [
    { id: "gravity-funnel-a", type: "funnel", surface: "steel", speedMultiplier: 0.78, surfaceGrip: 0.82, elevationBias: -0.07, bankStrength: 1.35 },
    { id: "gravity-funnel-b", type: "funnel", surface: "mesh", speedMultiplier: 0.82, surfaceGrip: 0.88, elevationBias: -0.045, bankStrength: 1.2 },
  ],
  split: [
    { id: "split-bridge-a", type: "split", surface: "grip", speedMultiplier: 0.86, surfaceGrip: 1.12, elevationBias: 0.075, bankStrength: 1.05 },
    { id: "split-bridge-b", type: "split", surface: "steel", speedMultiplier: 0.9, surfaceGrip: 0.98, elevationBias: 0.05, bankStrength: 1.15 },
  ],
  "speed-zone": [
    { id: "turbo-three-a", type: "speed-zone", surface: "turbo", speedMultiplier: 1.34, surfaceGrip: 1.24, elevationBias: -0.025, bankStrength: 0.75 },
    { id: "turbo-three-b", type: "speed-zone", surface: "turbo", speedMultiplier: 1.27, surfaceGrip: 1.16, elevationBias: 0.018, bankStrength: 0.82 },
  ],
  "ice-zone": [
    { id: "ice-glass-a", type: "ice-zone", surface: "ice", speedMultiplier: 1.09, surfaceGrip: 0.44, elevationBias: -0.025, bankStrength: 0.48 },
    { id: "ice-glass-b", type: "ice-zone", surface: "ice", speedMultiplier: 1.14, surfaceGrip: 0.38, elevationBias: 0.012, bankStrength: 0.42 },
  ],
  finish: [
    { id: "royal-finish-a", type: "finish", surface: "grip", speedMultiplier: 1.03, surfaceGrip: 1.22, elevationBias: -0.02, bankStrength: 0.2 },
  ],
};

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

const hashSeed = (value: string) => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const seededRandom = (seed: string) => {
  let state = hashSeed(seed) || 1;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const roundPoint = (value: number) => Math.round(value * 10000) / 10000;

export const createMarbleSeed = () => {
  if (typeof crypto === "undefined" || !("randomUUID" in crypto)) {
    throw new Error("Este equipo no ofrece una fuente criptográfica segura para Canicas.");
  }
  return MARBLE_COURSE_V5_PREFIX + crypto.randomUUID();
};

export interface MarbleRaceSettings { course: CircuitId | "foundry"; laps: RaceLaps; variant?: string }
export const defaultMarbleRaceSettings: MarbleRaceSettings = { course: defaultCircuit, laps: 1 };

export const createMarbleCircuitSeed = ({ course, laps, variant }: MarbleRaceSettings, generate = false) => {
  const token = createMarbleSeed().slice(MARBLE_COURSE_V5_PREFIX.length);
  const route = generate ? token : variant;
  return `${expandedMarbleCircuitPrefix}${course}.${route ? "p" : "r"}-${laps}-${route ? `${route}~` : ""}${token}`;
};

export const marbleRaceOptions = (seed: string): MarbleRaceSettings | undefined => {
  const parsed = /^m[67]-([a-z0-9]+)\.([pr])-([1-4])-(.+)$/.exec(seed);
  if (!parsed || !(parsed[1] === "foundry" || isCircuitId(parsed[1]))) return undefined;
  return { course: parsed[1], laps: Number(parsed[3]) as RaceLaps,
    ...(parsed[2] === "p" ? { variant: parsed[4].split("~", 1)[0] } : {}) };
};

interface ModuleGeometryDefinition {
  lengthScale: number;
  turnAmplitude: number;
  sampleCount: number;
  wave: number;
}

const moduleGeometryLibrary: Record<TrackSectionType, ModuleGeometryDefinition> = {
  start: { lengthScale: 1.08, turnAmplitude: 0.06, sampleCount: 5, wave: 0 },
  straight: { lengthScale: 1, turnAmplitude: 0.14, sampleCount: 5, wave: 0 },
  curve: { lengthScale: 0.94, turnAmplitude: 0.62, sampleCount: 7, wave: 0 },
  "s-curve": { lengthScale: 1.08, turnAmplitude: 0.7, sampleCount: 8, wave: 1 },
  tunnel: { lengthScale: 0.96, turnAmplitude: 0.28, sampleCount: 6, wave: 0 },
  funnel: { lengthScale: 0.88, turnAmplitude: 0.5, sampleCount: 7, wave: 0 },
  split: { lengthScale: 1.04, turnAmplitude: 0.38, sampleCount: 7, wave: 0.35 },
  "speed-zone": { lengthScale: 1.2, turnAmplitude: 0.1, sampleCount: 6, wave: 0 },
  "ice-zone": { lengthScale: 1.08, turnAmplitude: 0.34, sampleCount: 7, wave: 0.28 },
  finish: { lengthScale: 1.14, turnAmplitude: 0.05, sampleCount: 5, wave: 0 },
};

const distanceCache = new WeakMap<readonly TrackPoint[], number[]>();

const pointDistances = (points: readonly TrackPoint[]) => {
  const cached = distanceCache.get(points);
  if (cached) return cached;
  const distances = [0];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    distances.push(distances[index - 1] + Math.hypot(current.x - previous.x, current.y - previous.y));
  }
  distanceCache.set(points, distances);
  return distances;
};

const pickSpreadIndexes = (count: number, maximum: number, random: () => number) => {
  const candidates = Array.from({ length: Math.max(0, maximum - 4) }, (_, index) => index + 2);
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const selected = Math.floor(random() * (index + 1));
    [candidates[index], candidates[selected]] = [candidates[selected], candidates[index]];
  }
  return candidates.slice(0, count).sort((first, second) => first - second);
};

const sectionTypeForZone = (
  zoneType: TrackZoneType,
  index: number,
  random: () => number,
): TrackSectionType => {
  const libraries: Record<TrackZoneType, TrackSectionType[]> = {
    launch: ["straight", "curve"],
    turbo: ["speed-zone", "straight", "s-curve"],
    turbine: ["curve", "funnel", "s-curve"],
    ice: ["ice-zone", "tunnel", "curve"],
    portal: ["split", "tunnel", "curve"],
    forge: ["s-curve", "funnel", "straight"],
    gravity: ["split", "curve", "funnel"],
    royal: ["curve", "straight"],
  };
  const library = libraries[zoneType];
  return library[(index + Math.floor(random() * library.length)) % library.length];
};

const zoneForProgress = (zones: readonly TrackZone[], progress: number) =>
  zones.find((zone) => progress >= zone.startProgress && progress <= zone.endProgress) ?? zones[zones.length - 1];

const normalizeAngle = (angle: number) => {
  let normalized = angle;
  while (normalized > Math.PI) normalized -= Math.PI * 2;
  while (normalized < -Math.PI) normalized += Math.PI * 2;
  return normalized;
};

const pickSectionModule = (
  type: TrackSectionType,
  index: number,
  random: () => number,
) => {
  const modules = marbleSectionModuleLibrary[type];
  return modules[(index + Math.floor(random() * modules.length)) % modules.length];
};

interface SectionPlan {
  type: TrackSectionType;
  zoneIndex: number;
  definition: TrackModuleDefinition;
}

interface ModuleRange {
  startPointIndex: number;
  endPointIndex: number;
  entryHeading: number;
  exitHeading: number;
  connectorGap: number;
  clearance: number;
}

/** Resample a complete guide into connected industrial modules. */
const assembleModuleRoute = (
  plans: readonly SectionPlan[], random: () => number, rows: number, difficulty: MarbleDifficulty, seed: string,
  revisedGeometry: boolean,
) => {
  // Geometry must not consume the stream used to assign powers and results.
  // 1.0.9 consumed four guide draws before the module weights; preserve that
  // contract so an already committed race keeps its winner after updating.
  for (let draw = 0; draw < 4; draw += 1) random();
  const geometryRandom = seededRandom(revisedGeometry ? `geometry-v3-${seed}` : `geometry-v2-${difficulty}-${seed}`);
  const layout = marbleLayoutIds[Math.floor(geometryRandom() * marbleLayoutIds.length)];
  const guide = buildMarbleGuide(layout, difficulty, geometryRandom, rows, revisedGeometry);
  const gap = 0.72 / (rows - 1);
  const weights = plans.map(() => 0.86 + random() * 0.28);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const points: TrackPoint[] = [];
  const ranges: ModuleRange[] = [];
  let cursor = 0;
  plans.forEach((plan, index) => {
    const startProgress = cursor / totalWeight;
    cursor += weights[index];
    const endProgress = cursor / totalWeight;
    const start = getTrackPosition(guide, startProgress);
    const end = getTrackPosition(guide, endProgress);
    const startPointIndex = Math.max(0, points.length - 1);
    if (index === 0) points.push({ x: roundPoint(start.x), y: roundPoint(start.y) });
    const samples = Math.max(8, moduleGeometryLibrary[plan.type].sampleCount);
    for (let sample = 1; sample <= samples; sample += 1) {
      const p = getTrackPosition(guide, startProgress + (endProgress - startProgress) * sample / samples);
      points.push({ x: roundPoint(p.x), y: roundPoint(p.y) });
    }
    ranges.push({
      startPointIndex, endPointIndex: points.length - 1,
      entryHeading: Math.atan2(start.tangentY, start.tangentX),
      exitHeading: Math.atan2(end.tangentY, end.tangentX),
      connectorGap: 0,
      clearance: gap,
    });
  });
  return { points, ranges, layout };
};

interface SectionDraft {
  id: string;
  type: TrackSectionType;
  zoneId: string;
  startPointIndex: number;
  endPointIndex: number;
  startProgress: number;
  endProgress: number;
  difficulty: number;
  definition: TrackModuleDefinition;
  length: number;
  turn: number;
  entryHeading: number;
  exitHeading: number;
  connectorGap: number;
  clearance: number;
}

export const MARBLE_MIN_LEVEL_CLEARANCE_M = 0.3;
export const MARBLE_DECK_THICKNESS_M = 0.64;

function buildMarbleCircuit(base: MarbleTrack, settings: MarbleRaceSettings): MarbleTrack {
  const circuit = settings.course === "foundry" ? undefined : settings.course;
  const expanded = base.seed.startsWith(expandedMarbleCircuitPrefix);
  const outline: [number, number][] = [[-70,-30],[-34,-43],[12,-35],[57,-42],[76,-14],[58,20],[23,25],
    [2,14],[-18,18],[-39,41],[-65,36],[-86,3]];
  const guide = circuit ? circuitCenterline(circuit, settings.variant, expanded) : new CatmullRomCurve3(
    deformCircuit(outline, settings.variant).map(([x, z]) => new Vector3(x, 0, z)), true,
  );
  const bridge = circuit ? circuitOverpass(circuit, guide) : undefined;
  const length = guide.getLength();
  const worldScale = expanded ? circuit ? clamp(length * .205, 635, 1800) / length : 1.5
    : circuit ? clamp(length * .092, 270, 465) / length : 1;
  const sampleCount = expanded ? Math.max(640, Math.ceil(length * worldScale / 1.35)) : 580;
  const path = guide.getSpacedPoints(sampleCount);
  const minX = Math.min(...path.map(point => point.x)), maxX = Math.max(...path.map(point => point.x));
  const minZ = Math.min(...path.map(point => point.z)), maxZ = Math.max(...path.map(point => point.z));
  const mapScale = Math.max(base.mapScale, (maxX - minX) * worldScale / 23.8, (maxZ - minZ) * worldScale / 17.8);
  const crest = marbleGeometryV5[base.difficulty].height;
  const points: TrackPoint[] = path.map((point, index) => {
    const progress = index / sampleCount;
    const before = path[(index + sampleCount - 2) % sampleCount];
    const after = path[(index + 2) % sampleCount];
    const heading = Math.atan2(point.z - before.z, point.x - before.x);
    const exitHeading = Math.atan2(after.z - point.z, after.x - point.x);
    // A rising conveyor on the last sector connects the bottom of the lap to the start gantry.
    const descent = progress < .78 ? progress / .78 : (1 - progress) / .22;
    const elevation = 1.1 + crest * (1 - descent * descent * (3 - 2 * descent)) + overpassHeight(progress, bridge, 7.2);
    return { x: .5 + (point.x - (minX + maxX) / 2) * worldScale / (28 * mapScale),
      y: .5 + (point.z - (minZ + maxZ) / 2) * worldScale / (21 * mapScale), elevation,
      bank: clamp(normalizeAngle(exitHeading - heading) * .28, -.24, .24) };
  });
  points[sampleCount] = { ...points[0] };
  const distances = pointDistances(points), total = distances[sampleCount];
  const remap = (progress: number) => {
    const sample = clamp(progress, 0, 1) * sampleCount;
    const lower = Math.floor(sample);
    return (distances[lower] + ((distances[Math.min(sampleCount, lower + 1)] - distances[lower]) * (sample - lower))) / total;
  };
  let startPointIndex = 0;
  const sections = base.sections.map((section, index) => {
    const endPointIndex = index === base.sections.length - 1 ? sampleCount
      : Math.min(sampleCount - base.sections.length + index + 1, Math.max(startPointIndex + 1, Math.round(section.endProgress * sampleCount)));
    const start = points[startPointIndex], end = points[endPointIndex];
    const length = distances[endPointIndex] - distances[startPointIndex];
    const mapped = { ...section, startPointIndex, endPointIndex, length, startProgress: distances[startPointIndex] / total,
      endProgress: distances[endPointIndex] / total, elevationDelta: (end.elevation ?? 0) - (start.elevation ?? 0),
      bank: ((start.bank ?? 0) + (end.bank ?? 0)) / 2, bridgeLift: 0, connectorGap: 0 };
    startPointIndex = endPointIndex;
    return mapped;
  });
  const location = circuit ? raceCircuits[circuit].name : "Circuito de la Fundición";
  return { ...base, name: location, ...(circuit ? { circuit } : {}), closed: true, laps: settings.laps, mapScale, points, sections,
    lengthMeters: Math.round(length * worldScale), signature: `${base.signature}-${settings.course}-${settings.laps}`,
    zones: base.zones.map(zone => ({ ...zone, startProgress: remap(zone.startProgress), endProgress: remap(zone.endProgress), centerProgress: remap(zone.centerProgress) })),
    checkpoints: base.checkpoints.map(remap), obstacles: base.obstacles.map(obstacle => ({ ...obstacle, progress: remap(obstacle.progress) })),
    powerZones: base.powerZones.map(zone => ({ ...zone, progress: remap(zone.progress) })),
    events: base.events.map(event => ({ ...event, progress: remap(event.progress), startProgress: remap(event.startProgress), endProgress: remap(event.endProgress) })),
  };
}

export const generateMarbleTrack = (
  seed: string,
  difficulty: MarbleDifficulty = "medium",
): MarbleTrack => {
  const config = marbleSettingsFor(seed, difficulty);
  const localWeather = hasLocalWeather(seed);
  const courseV5 = usesSteeperCourse(seed);
  const geometry = courseV5 ? marbleGeometryV5[difficulty] : hasRevisedGeometry(seed) ? marbleGeometryV3[difficulty] : undefined;
  const trackWidth = geometry?.width ?? config.trackWidth;
  const random = seededRandom(`track-${difficulty}-${seed}`);
  const plans: SectionPlan[] = Array.from({ length: config.sectionCount }, (_, index) => {
    const zoneIndex = Math.min(
      config.zoneTypes.length - 1,
      Math.floor((index * config.zoneTypes.length) / config.sectionCount),
    );
    const type: TrackSectionType = index === 0
      ? "start"
      : index === config.sectionCount - 1
        ? "finish"
        : sectionTypeForZone(config.zoneTypes[zoneIndex], index, random);
    return { type, zoneIndex, definition: pickSectionModule(type, index, random) };
  });
  const assembly = assembleModuleRoute(plans, random, config.rows, difficulty, seed, Boolean(geometry));
  const flatPoints = assembly.points;
  const distances = pointDistances(flatPoints);
  const totalDistance = distances[distances.length - 1] || 1;

  const zones: TrackZone[] = config.zoneTypes.map((type, zoneIndex) => {
    const startSection = Math.floor((zoneIndex * config.sectionCount) / config.zoneTypes.length);
    const endSection = Math.max(startSection, Math.floor(((zoneIndex + 1) * config.sectionCount) / config.zoneTypes.length) - 1);
    const startPointIndex = assembly.ranges[startSection].startPointIndex;
    const endPointIndex = assembly.ranges[endSection].endPointIndex;
    const metadata = ZONE_SEQUENCE[type];
    const startProgress = distances[startPointIndex] / totalDistance;
    const endProgress = distances[endPointIndex] / totalDistance;
    return {
      id: `zone-${zoneIndex}-${hashSeed(`${seed}-${type}-${zoneIndex}`).toString(16)}`,
      type,
      label: metadata.label,
      color: metadata.color,
      startProgress,
      endProgress,
      centerProgress: (startProgress + endProgress) / 2,
      sectionCount: endSection - startSection + 1,
      scale: config.featureScale * (0.9 + random() * 0.18),
    };
  });

  const sectionDrafts: SectionDraft[] = plans.map((plan, index) => {
    const range = assembly.ranges[index];
    const zone = zones[plan.zoneIndex];
    return {
      id: `section-${index}-${hashSeed(`${seed}-${index}`).toString(16)}`,
      type: plan.type,
      zoneId: zone.id,
      startPointIndex: range.startPointIndex,
      endPointIndex: range.endPointIndex,
      startProgress: distances[range.startPointIndex] / totalDistance,
      endProgress: distances[range.endPointIndex] / totalDistance,
      difficulty: plan.type === "split" || plan.type === "funnel" || plan.type === "ice-zone" ? 3 : plan.type === "tunnel" || plan.type === "speed-zone" ? 2 : 1,
      definition: plan.definition,
      length: distances[range.endPointIndex] - distances[range.startPointIndex],
      turn: normalizeAngle(range.exitHeading - range.entryHeading) / Math.PI,
      entryHeading: range.entryHeading,
      exitHeading: range.exitHeading,
      connectorGap: range.connectorGap,
      clearance: range.clearance,
    };
  });
  const height = Math.max(geometry?.height ?? config.maximumElevation, config.rows * (MARBLE_DECK_THICKNESS_M + MARBLE_MIN_LEVEL_CLEARANCE_M));
  const gradeVariation = geometry?.gradeVariation ?? 0;
  const gradeWave = 4 * Math.PI;
  // Two long descents with level approaches. The continuous slope keeps
  // the deck smooth through module joins and always descending.
  const elevationAt = (progress: number) =>
    roundPoint(height * (1 - progress + gradeVariation * Math.sin(progress * gradeWave) / gradeWave));
  const elevations = [...sectionDrafts.map((draft) => elevationAt(draft.startProgress)), 0];
  const maximumBank = difficulty === "easy" ? 0.16 : difficulty === "medium" ? 0.24 : 0.31;
  const maximumBridgeLift = config.maximumBridgeLift;
  const bridgeLifts = sectionDrafts.map((draft) => draft.clearance < 0.07
    ? roundPoint(maximumBridgeLift * clamp(1 - draft.clearance / 0.07, 0.24, 1))
    : 0,
  );
  const sectionBanks = sectionDrafts.map((draft) => roundPoint(clamp(
    draft.turn * draft.definition.bankStrength,
    -maximumBank,
    maximumBank,
  )));
  const connectorBanks = Array.from({ length: sectionDrafts.length + 1 }, (_, index) =>
    index === 0 || index === sectionDrafts.length
      ? 0
      : (sectionBanks[index - 1] + sectionBanks[index]) / 2,
  );
  const points: TrackPoint[] = flatPoints.map((point) => ({ ...point, elevation: 0, bank: 0 }));
  sectionDrafts.forEach((draft, sectionIndex) => {
    const pointSpan = Math.max(1, draft.endPointIndex - draft.startPointIndex);
    for (let pointIndex = draft.startPointIndex; pointIndex <= draft.endPointIndex; pointIndex += 1) {
      const local = (pointIndex - draft.startPointIndex) / pointSpan;
      const smoothLocal = local * local * (3 - 2 * local);
      const connectorBank = connectorBanks[sectionIndex] * (1 - local) + connectorBanks[sectionIndex + 1] * local;
      const bankBulge = (sectionBanks[sectionIndex] - (connectorBanks[sectionIndex] + connectorBanks[sectionIndex + 1]) / 2) * Math.sin(local * Math.PI);
      const bridgeArch = Math.sin(local * Math.PI) * bridgeLifts[sectionIndex];
      points[pointIndex].elevation = geometry
        ? elevationAt(distances[pointIndex] / totalDistance)
        : roundPoint(elevations[sectionIndex] * (1 - smoothLocal) + elevations[sectionIndex + 1] * smoothLocal + bridgeArch);
      points[pointIndex].bank = roundPoint(clamp(connectorBank + bankBulge, -maximumBank, maximumBank));
    }
  });
  const sections: TrackSection[] = sectionDrafts.map((draft, index) => {
    const elevationDelta = elevations[index + 1] - elevations[index];
    let worldLength = 0;
    for (let pointIndex = draft.startPointIndex + 1; pointIndex <= draft.endPointIndex; pointIndex += 1) {
      const a = flatPoints[pointIndex - 1];
      const b = flatPoints[pointIndex];
      worldLength += Math.hypot((b.x - a.x) * 28 * config.mapScale, (b.y - a.y) * 21 * config.mapScale);
    }
    return {
      id: draft.id,
      type: draft.type,
      zoneId: draft.zoneId,
      startPointIndex: draft.startPointIndex,
      endPointIndex: draft.endPointIndex,
      startProgress: draft.startProgress,
      endProgress: draft.endProgress,
      difficulty: draft.difficulty,
      moduleId: draft.definition.id,
      surface: draft.definition.surface,
      length: draft.length,
      turn: roundPoint(draft.turn),
      entryHeading: roundPoint(draft.entryHeading),
      exitHeading: roundPoint(draft.exitHeading),
      connectorGap: roundPoint(draft.connectorGap),
      clearance: roundPoint(draft.clearance),
      bridgeLift: bridgeLifts[index],
      bank: sectionBanks[index],
      grade: roundPoint(elevationDelta / Math.max(0.01, worldLength)),
      elevationDelta: roundPoint(elevationDelta),
      speedMultiplier: draft.definition.speedMultiplier,
      surfaceGrip: draft.definition.surfaceGrip,
    };
  });

  const obstacleCount = config.obstacleMin + Math.floor(random() * (config.obstacleMax - config.obstacleMin + 1));
  const obstacleIndexes = pickSpreadIndexes(obstacleCount, sections.length, random);
  const obstacles = obstacleIndexes.map((sectionIndex, index) => {
    const section = sections[sectionIndex];
    const progress = section.startProgress + (section.endProgress - section.startProgress) * (0.35 + random() * 0.3);
    const zone = zoneForProgress(zones, progress);
    const library = zoneObstacleLibrary[zone.type];
    return {
      id: `obstacle-${index}-${hashSeed(`${seed}-o-${index}`).toString(16)}`,
      type: library[Math.floor(random() * library.length)],
      progress,
      sectionId: section.id,
      zoneId: zone.id,
      scale: config.featureScale * (0.86 + random() * 0.23),
    } satisfies TrackObstacle;
  });

  const zoneIndexes = pickSpreadIndexes(config.powerZones, sections.length, random);
  const availablePowers = powersByDifficulty[difficulty];
  const powerZones = zoneIndexes.map((sectionIndex, index) => {
    const section = sections[sectionIndex];
    const progress = section.startProgress + (section.endProgress - section.startProgress) * 0.72;
    const zone = zoneForProgress(zones, progress);
    const power = availablePowers[(index + Math.floor(random() * availablePowers.length)) % availablePowers.length];
    return {
      id: `power-${index}-${hashSeed(`${seed}-p-${index}`).toString(16)}`,
      progress,
      color: POWER_COLORS[power],
      power,
      zoneId: zone.id,
      scale: config.featureScale * (0.9 + random() * 0.2),
    };
  });
  const eventTypes: MarbleTrackEventType[] = difficulty === "easy"
    ? ["freeze", "river"]
    : localWeather
      ? ["freeze", "river", "tornado"]
      : difficulty === "medium"
      ? ["freeze", "river", "tornado", "quake"]
      : ["quake", "tornado", "freeze", "river"];
  const eventIndexes = pickSpreadIndexes(config.eventCount, sections.length, random);
  const firstWeather = localWeather ? Math.floor(random() * eventTypes.length) : 0;
  const events = eventIndexes.map((sectionIndex, index) => {
    const section = sections[sectionIndex];
    const span = section.endProgress - section.startProgress;
    const progress = section.startProgress + span * (0.42 + random() * 0.18);
    const type = eventTypes[(index + (localWeather ? firstWeather : Math.floor(random() * eventTypes.length))) % eventTypes.length];
    const metadata = TRACK_EVENT_LIBRARY[type];
    const halfWindow = localWeather ? Math.min(0.034, span * (courseV5 && difficulty !== "easy" ? 0.39 : 0.31))
      : difficulty === "easy" ? 0.027 : difficulty === "medium" ? 0.024 : 0.021;
    return {
      ...metadata,
      id: `event-${index}-${hashSeed(`${seed}-event-${type}-${index}`).toString(16)}`,
      progress,
      startProgress: localWeather ? progress - halfWindow : clamp(progress - halfWindow, 0.05, 0.92),
      endProgress: localWeather ? progress + halfWindow : clamp(progress + halfWindow, 0.08, 0.95),
      intensity: roundPoint((difficulty === "easy" ? 0.66 : difficulty === "medium" ? 0.84 : 1.04) + random() * 0.18),
      ...(localWeather && type === "river" ? { flowDirection: random() < 0.5 ? -1 : 1 } : {}),
    } satisfies MarbleTrackEvent;
  });
  const checkpoints = zones.slice(0, -1).map((zone) => zone.endProgress);
  const signature = `${difficulty}-${hashSeed(`${seed}${geometry ? `-width-${trackWidth}` : ""}-${points.map((point) => `${point.x},${point.y},${point.elevation}`).join("|")}-${sections.map((section) => section.moduleId).join("|")}-${events.map((event) => `${event.type}:${event.progress}`).join("|")}`).toString(36)}`;

  const track: MarbleTrack = {
    seed,
    signature,
    name: TRACK_NAMES[Math.floor(random() * TRACK_NAMES.length)],
    layout: assembly.layout,
    lengthMeters: Math.round(points.slice(1).reduce((total, point, index) => total + Math.hypot(
      (point.x - points[index].x) * 28 * config.mapScale,
      (point.y - points[index].y) * 21 * config.mapScale,
      (point.elevation ?? 0) - (points[index].elevation ?? 0),
    ), 0)),
    difficulty,
    points,
    sections,
    zones,
    obstacles,
    powerZones,
    events,
    checkpoints,
    risk: config.risk,
    trackWidth,
    mapScale: config.mapScale,
    lengthRating: config.lengthRating,
  };
  const circuit = marbleRaceOptions(seed);
  return circuit ? buildMarbleCircuit(track, circuit) : track;
};

const powerDurationModifier: Record<MarblePower, number> = {
  boost: -720,
  shield: -220,
  freeze: 820,
  reverse: 680,
  giant: 260,
  tiny: -190,
  restart: 1150,
};

const OFFENSIVE_POWERS = new Set<MarblePower>(["freeze", "reverse", "tiny", "restart"]);
const recoveryChanceByDifficulty: Record<MarbleDifficulty, number> = {
  easy: 0.018,
  medium: 0.058,
  hard: 0.1,
};
const recoveryPenaltyByDifficulty: Record<MarbleDifficulty, number> = {
  easy: 760,
  medium: 1_080,
  hard: 1_360,
};

const isOffensivePower = (power: MarblePower | null): power is MarblePower =>
  power !== null && OFFENSIVE_POWERS.has(power);

export const prepareMarbleRace = (
  participants: readonly Participant[],
  mode: DrawMode,
  seed: string,
  difficulty: MarbleDifficulty = "medium",
  previousWinnerIds: ReadonlySet<string> = new Set(),
  finishRule: MarbleFinishRule = mode === "direct" ? "first" : "last",
): PreparedMarbleRace => {
  if (participants.length < 2) throw new Error("La carrera necesita al menos dos participantes.");
  const track = generateMarbleTrack(seed, difficulty);
  const config = marbleSettingsFor(seed, difficulty);
  const random = seededRandom(`racers-${difficulty}-${seed}-${participants.map((person) => person.id).join("|")}`);
  const drafts = participants.map((participant, index) => {
    const powerRoll = random();
    const powerZoneRoll = random();
    const hueRoll = random();
    const durationRoll = random();
    const trapRoll = random();
    const powerTimingRoll = random();
    const laneRoll = random();
    const targetRoll = random();
    const recoveryRoll = random();
    const recoveryPositionRoll = random();
    const recoveryDirectionRoll = random();
    const baseDurationMs = config.durationBaseMs
      + durationRoll * 2_700
      + track.obstacles.length * (40 + trapRoll * 42)
      + index / 1_000;
    return {
      participant,
      index,
      baseDurationMs,
      powerRoll,
      powerZoneRoll,
      powerTimingRoll,
      targetRoll,
      recoveryRoll,
      recoveryPositionRoll,
      recoveryDirection: (recoveryDirectionRoll < 0.5 ? -1 : 1) as -1 | 1,
      hue: (index * 137.508 + hueRoll * 38) % 360,
      lane: laneRoll * 2 - 1,
    };
  });
  const provisionalOrder = [...drafts].sort((first, second) => first.baseDurationMs - second.baseDurationMs);
  const provisionalRank = new Map(provisionalOrder.map((draft, index) => [draft.participant.id, index]));

  const racers = drafts.map((draft): MarbleRacer => {
    const rank = provisionalRank.get(draft.participant.id) ?? 0;
    const trailingRatio = participants.length <= 1 ? 0 : rank / (participants.length - 1);
    const comebackChance = clamp(config.powerChance * (0.55 + trailingRatio * 0.68), 0.04, 0.98);
    const hasPower = draft.powerRoll < comebackChance;
    const powerZone = hasPower
      ? track.powerZones[Math.min(track.powerZones.length - 1, Math.floor(draft.powerZoneRoll * track.powerZones.length))]
      : null;
    let power = powerZone?.power ?? null;
    if (rank === 0 && isOffensivePower(power)) power = difficulty === "easy" ? "shield" : "boost";
    const recoveryAt = draft.recoveryRoll < recoveryChanceByDifficulty[difficulty]
      ? clamp(0.24 + draft.recoveryPositionRoll * 0.48, 0.2, 0.76)
      : 2;
    const ownPowerModifier = power && !isOffensivePower(power) ? powerDurationModifier[power] : 0;
    return {
      id: `marble-${draft.participant.id}`,
      number: draft.index + 1,
      participant: draft.participant,
      color: draft.participant.color,
      accent: `hsl(${draft.hue}, 86%, 67%)`,
      durationMs: draft.baseDurationMs
        + ownPowerModifier
        + (recoveryAt < 1 ? recoveryPenaltyByDifficulty[difficulty] : 0),
      power,
      powerAt: powerZone ? clamp(powerZone.progress + (draft.powerTimingRoll - 0.5) * 0.025, 0.08, 0.92) : 2,
      powerTargetId: null,
      incomingPower: null,
      incomingPowerAt: 2,
      incomingPowerSourceId: null,
      comebackChance,
      recoveryAt,
      recoveryDirection: draft.recoveryDirection,
      lane: draft.lane,
      previousWinner: previousWinnerIds.has(draft.participant.id),
    } satisfies MarbleRacer;
  });

  racers.forEach((attacker) => {
    if (!isOffensivePower(attacker.power)) return;
    const attackerRank = provisionalRank.get(attacker.participant.id) ?? 0;
    if (attackerRank <= 0) return;
    const ahead = provisionalOrder.slice(0, attackerRank);
    const leaderPoolSize = Math.max(1, Math.ceil(ahead.length * 0.42));
    const leaderPool = ahead.slice(0, leaderPoolSize);
    const draft = drafts[attacker.number - 1];
    const startIndex = Math.min(leaderPool.length - 1, Math.floor(draft.targetRoll * leaderPool.length));
    const orderedTargets = [
      ...leaderPool.slice(startIndex),
      ...leaderPool.slice(0, startIndex),
    ];
    const targetDraft = orderedTargets.find((candidate) => {
      const racer = racers[candidate.index];
      const shieldWouldBlock = racer.power === "shield" && Math.abs(racer.powerAt - attacker.powerAt) < 0.16;
      return racer.incomingPower === null && !shieldWouldBlock;
    });
    if (!targetDraft) return;
    const target = racers[targetDraft.index];
    attacker.powerTargetId = target.id;
    target.incomingPower = attacker.power;
    target.incomingPowerAt = attacker.powerAt;
    target.incomingPowerSourceId = attacker.id;
    target.durationMs += powerDurationModifier[attacker.power];
  });
  const laps = track.laps ?? 1;
  const lapPace = seed.startsWith(expandedMarbleCircuitPrefix) ? clamp(Math.sqrt(track.lengthMeters / 340), 1.15, 1.85) : 1;
  if (laps > 1 || lapPace !== 1) racers.forEach(racer => { racer.durationMs *= laps * lapPace; });
  const selected = finishRule === "first"
    ? racers.reduce((best, racer) => racer.durationMs < best.durationMs ? racer : best)
    : racers.reduce((last, racer) => racer.durationMs > last.durationMs ? racer : last);

  if (!hasLocalWeather(seed)) {
    track.events = scheduleMarbleWeather(track.events, Math.min(...racers.map(racer => racer.durationMs)), seededRandom(`weather-v1-${difficulty}-${seed}`));
  }

  return { track, racers, selected, mode, difficulty, finishRule };
};

interface TrackMotionProfile {
  progress: number[];
  normalizedTime: number[];
}

const motionProfileCache = new WeakMap<MarbleTrack, TrackMotionProfile>();

const sectionAtProgress = (track: MarbleTrack, progress: number) => {
  let low = 0;
  let high = track.sections.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (track.sections[middle].endProgress < progress) low = middle + 1;
    else high = middle;
  }
  return track.sections[low];
};

const createTrackMotionProfile = (track: MarbleTrack): TrackMotionProfile => {
  const sampleCount = Math.max(240, track.sections.length * 10);
  const progress = Array.from({ length: sampleCount }, (_, index) => index / (sampleCount - 1));
  const normalizedTime = [0];
  const revisedGeometry = hasRevisedGeometry(track.seed);
  const steeperCourse = usesSteeperCourse(track.seed) && track.difficulty !== "easy";
  const curveBraking = steeperCourse ? 0.16 + track.risk * 0.076 : revisedGeometry ? 0.14 + track.risk * 0.055 : 0.3;
  const obstacleSpeed = steeperCourse ? 0.95 - track.risk * 0.075 : revisedGeometry ? 0.96 - track.risk * 0.06 : 0.78;
  let accumulatedTime = 0;
  for (let index = 1; index < progress.length; index += 1) {
    const currentProgress = (progress[index - 1] + progress[index]) / 2;
    const section = sectionAtProgress(track, currentProgress);
    const uphillDrag = clamp(1 - section.grade * 5.2, 0.68, 1.28);
    const curveDrag = clamp(1 - Math.abs(section.turn) * curveBraking / Math.max(0.42, section.surfaceGrip), 0.7, 1.05);
    const sectionLocal = clamp(
      (currentProgress - section.startProgress) / Math.max(0.0001, section.endProgress - section.startProgress),
      0,
      1,
    );
    const bridgeFlow = clamp(1 - Math.cos(sectionLocal * Math.PI) * section.bridgeLift * 0.32, 0.78, 1.22);
    const obstacleDrag = track.obstacles.some((obstacle) => Math.abs(obstacle.progress - currentProgress) < 0.012)
      ? obstacleSpeed
      : 1;
    const event = marbleWeatherAtProgress(track.events, currentProgress);
    const eventEnvelope = event ? Math.sin(Math.PI * (currentProgress - event.startProgress) / Math.max(0.0001, event.endProgress - event.startProgress)) * event.intensity : 0;
    const eventDrag = event?.type === "freeze" ? 0.62 : event?.type === "river" ? 0.5 : event?.type === "tornado" ? 0.38 : 0.25;
    const eventSpeed = Math.max(0.28, 1 - eventEnvelope * eventDrag);
    const localSpeed = Math.max(0.2, section.speedMultiplier * uphillDrag * curveDrag * bridgeFlow * obstacleDrag * eventSpeed);
    accumulatedTime += (progress[index] - progress[index - 1]) / localSpeed;
    normalizedTime.push(accumulatedTime);
  }
  const total = normalizedTime[normalizedTime.length - 1] || 1;
  for (let index = 1; index < normalizedTime.length; index += 1) normalizedTime[index] /= total;
  return { progress, normalizedTime };
};

const trackMotionProfile = (track: MarbleTrack) => {
  const cached = motionProfileCache.get(track);
  if (cached) return cached;
  const created = createTrackMotionProfile(track);
  motionProfileCache.set(track, created);
  return created;
};

const profileProgressAtTime = (track: MarbleTrack, normalizedTime: number) => {
  const profile = trackMotionProfile(track);
  let low = 0;
  let high = profile.normalizedTime.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (profile.normalizedTime[middle] < normalizedTime) low = middle + 1;
    else high = middle;
  }
  const endIndex = Math.max(1, low);
  const startIndex = endIndex - 1;
  const startTime = profile.normalizedTime[startIndex];
  const endTime = profile.normalizedTime[endIndex];
  const local = clamp((normalizedTime - startTime) / Math.max(0.000001, endTime - startTime), 0, 1);
  return profile.progress[startIndex] + (profile.progress[endIndex] - profile.progress[startIndex]) * local;
};

const powerWindowFor = (power: MarblePower | null) =>
  power === "boost" ? 0.14 : power === "restart" ? 0.11 : 0.09;

const applyPowerProgress = (
  sourceProgress: number,
  power: MarblePower | null,
  powerAt: number,
) => {
  if (!power) return sourceProgress;
  let progress = sourceProgress;
  const at = clamp(powerAt, 0, 0.9);
  const powerWindow = powerWindowFor(power);
  const powerEnd = Math.min(0.965, at + powerWindow);
  const span = Math.max(0.001, powerEnd - at);
  const local = clamp((progress - at) / span, 0, 1);
  if (power === "boost" && progress >= at) {
    const gain = Math.min(0.052, (1 - powerEnd) * 0.72);
    const boostedEnd = powerEnd + gain;
    progress = progress <= powerEnd
      ? at + (boostedEnd - at) * local
      : boostedEnd + (1 - boostedEnd) * ((progress - powerEnd) / Math.max(0.001, 1 - powerEnd));
  } else if (power === "freeze" && progress >= at) {
    const frozenEnd = at + span * 0.46;
    progress = progress <= powerEnd
      ? at + (frozenEnd - at) * local
      : frozenEnd + (1 - frozenEnd) * ((progress - powerEnd) / Math.max(0.001, 1 - powerEnd));
  } else if (power === "reverse" && progress >= at && progress <= powerEnd) {
    progress -= Math.sin(local * Math.PI) * 0.075;
  } else if (power === "tiny" && progress >= at) {
    const reducedEnd = at + span * 0.7;
    progress = progress <= powerEnd
      ? at + (reducedEnd - at) * local
      : reducedEnd + (1 - reducedEnd) * ((progress - powerEnd) / Math.max(0.001, 1 - powerEnd));
  } else if (power === "restart" && progress >= at) {
    const restartFloor = 0.025;
    if (progress <= powerEnd) {
      const smoothReturn = local * local * (3 - 2 * local);
      progress = at + (restartFloor - at) * smoothReturn;
    } else {
      const replay = clamp((progress - powerEnd) / Math.max(0.001, 1 - powerEnd), 0, 1);
      const replayKinetic = replay * replay * (2 - replay);
      progress = restartFloor + (1 - restartFloor) * replayKinetic;
    }
  }
  return clamp(progress, 0, 1);
};

const powerOnlyProgress = (racer: MarbleRacer, track: MarbleTrack, raw: number) => {
  // Arranque desde reposo y aceleración sostenida: no hay frenada artificial antes de meta.
  const weatherTime = marbleWeatherTime(track.events, raw, racer.durationMs);
  const kineticTime = weatherTime * weatherTime * (2 - weatherTime);
  let progress = profileProgressAtTime(track, kineticTime);
  if (racer.power && !isOffensivePower(racer.power)) {
    progress = applyPowerProgress(progress, racer.power, racer.powerAt);
  }
  if (racer.incomingPower) {
    progress = applyPowerProgress(progress, racer.incomingPower, racer.incomingPowerAt);
  }
  return progress;
};

const applyRecoveryProgress = (racer: MarbleRacer, sourceProgress: number) => {
  if (racer.recoveryAt >= 1 || sourceProgress < racer.recoveryAt) return sourceProgress;
  const recoveryEnd = Math.min(0.92, racer.recoveryAt + 0.13);
  if (sourceProgress <= recoveryEnd) {
    const local = clamp((sourceProgress - racer.recoveryAt) / Math.max(0.001, recoveryEnd - racer.recoveryAt), 0, 1);
    const smoothReturn = local * local * (3 - 2 * local);
    return racer.recoveryAt + (0.012 - racer.recoveryAt) * smoothReturn;
  }
  const replay = clamp((sourceProgress - recoveryEnd) / Math.max(0.001, 1 - recoveryEnd), 0, 1);
  const replayKinetic = replay * replay * (2 - replay);
  return 0.012 + 0.988 * replayKinetic;
};

const powerAdjustedProgress = (racer: MarbleRacer, track: MarbleTrack, raw: number) =>
  clamp(applyRecoveryProgress(racer, powerOnlyProgress(racer, track, raw)), 0, 1);

export const getMarbleMotion = (
  racer: MarbleRacer,
  track: MarbleTrack,
  elapsedMs: number,
): MarbleMotionState => {
  const laps = track.laps ?? 1;
  const raceRaw = clamp(elapsedMs / racer.durationMs, 0, 1);
  const runningLap = Math.min(laps - 1, Math.floor(raceRaw * laps));
  const raw = raceRaw * laps - runningLap;
  const progress = powerAdjustedProgress(racer, track, raw);
  const weatherTime = marbleWeatherTime(track.events, raw, racer.durationMs);
  const unadjustedProgress = profileProgressAtTime(track, weatherTime * weatherTime * (2 - weatherTime));
  const beforeRecoveryProgress = powerOnlyProgress(racer, track, raw);
  const section = sectionAtProgress(track, progress);
  const activeTrackEvent = raw >= 1 ? null : activeMarbleWeather(track.events, elapsedMs) ?? marbleWeatherAtProgress(track.events, progress);
  const eventLocal = activeTrackEvent
    ? clamp((progress - activeTrackEvent.startProgress) / Math.max(0.0001, activeTrackEvent.endProgress - activeTrackEvent.startProgress), 0, 1)
    : 0;
  const eventEnvelope = activeTrackEvent ? (activeTrackEvent.startsAtMs === undefined
    ? Math.sin(eventLocal * Math.PI) : marbleWeatherEnvelope(activeTrackEvent, elapsedMs)) * activeTrackEvent.intensity : 0;
  const localWeather = activeTrackEvent?.startsAtMs === undefined;
  const deltaRaw = 0.0015;
  const before = powerAdjustedProgress(racer, track, Math.max(0, raw - deltaRaw));
  const after = powerAdjustedProgress(racer, track, Math.min(1, raw + deltaRaw));
  const elapsedWindowSeconds = Math.max(0.0001, (Math.min(1, raw + deltaRaw) - Math.max(0, raw - deltaRaw)) * (racer.durationMs / laps) / 1000);
  const velocity = (after - before) / elapsedWindowSeconds;
  const powerActive = racer.power !== null
    && unadjustedProgress >= racer.powerAt
    && unadjustedProgress <= racer.powerAt + powerWindowFor(racer.power);
  const incomingPowerActive = racer.incomingPower !== null
    && unadjustedProgress >= racer.incomingPowerAt
    && unadjustedProgress <= racer.incomingPowerAt + powerWindowFor(racer.incomingPower);
  const recoveryEnd = racer.recoveryAt + 0.13;
  const recovering = racer.recoveryAt < 1
    && beforeRecoveryProgress >= racer.recoveryAt
    && beforeRecoveryProgress <= recoveryEnd;
  const recoveryPhase = recovering
    ? clamp((beforeRecoveryProgress - racer.recoveryAt) / 0.13, 0, 1)
    : 0;
  const recoveryArc = recovering ? Math.sin(recoveryPhase * Math.PI) : 0;
  const radiusScale = racer.power === "giant" && powerActive
    ? 1.72
    : racer.incomingPower === "tiny" && incomingPowerActive
      ? 0.54
      : 1;
  let nearestObstacleDistance = Number.POSITIVE_INFINITY;
  let nearestObstacleScale = 0;
  track.obstacles.forEach((obstacle) => {
    const distance = Math.abs(obstacle.progress - progress);
    if (distance < nearestObstacleDistance) {
      nearestObstacleDistance = distance;
      nearestObstacleScale = obstacle.scale;
    }
  });
  const collisionStrength = nearestObstacleDistance < 0.018
    ? (1 - nearestObstacleDistance / 0.018) * nearestObstacleScale
    : 0;
  const gripDrift = (1 - Math.min(1, section.surfaceGrip)) * Math.sin(progress * 93 + racer.number * 1.77);
  const boostInstability = racer.power === "boost" && powerActive
    ? Math.sin(elapsedMs / 34 + racer.number * 2.17) * (1.8 + track.risk * 0.3)
    : 0;
  const trackEventDrift = activeTrackEvent?.type === "freeze"
    ? (localWeather ? racer.recoveryDirection * (0.95 + 0.5 * eventLocal) : Math.sin(elapsedMs / 76 + racer.number * 0.91) * 1.55) * eventEnvelope
    : activeTrackEvent?.type === "river"
      ? (localWeather ? 1.52 : 0.9 + Math.sin(elapsedMs / 125 + racer.number) * 0.55) * (activeTrackEvent.flowDirection ?? racer.recoveryDirection) * eventEnvelope
      : activeTrackEvent?.type === "tornado"
        ? Math.sin((localWeather ? eventLocal * Math.PI * 2 : elapsedMs / 42) + racer.number * 1.31) * 2.75 * eventEnvelope
        : activeTrackEvent?.type === "quake"
          ? Math.sin(elapsedMs / 23 + racer.number * 2.7) * 1.9 * eventEnvelope
          : 0;
  const lateralImpulse = clamp(
    gripDrift * 0.72
      + Math.sin(elapsedMs / 48 + racer.number * 1.71) * collisionStrength
      + boostInstability
      + trackEventDrift
      + racer.recoveryDirection * recoveryArc * 5.2,
    -7.8,
    7.8,
  );
  const sectionSpan = Math.max(0.0001, section.endProgress - section.startProgress);
  const sectionLocal = clamp((progress - section.startProgress) / sectionSpan, 0, 1);
  const connectorBounce = Math.sin(sectionLocal * Math.PI * 2) * 0.012 * Math.min(1, velocity * 9);
  const eventLift = activeTrackEvent?.type === "tornado"
    ? eventEnvelope * (localWeather ? 0.46 + Math.sin(eventLocal * Math.PI) * 0.18 : 0.18 + Math.abs(Math.sin(elapsedMs / 58 + racer.number)) * 0.28)
    : activeTrackEvent?.type === "quake"
      ? Math.abs(Math.sin(elapsedMs / 25 + racer.number)) * eventEnvelope * 0.12
      : activeTrackEvent?.type === "river"
        ? Math.abs(Math.sin(elapsedMs / 95 + racer.number)) * eventEnvelope * 0.055
        : 0;
  const turboBounce = racer.power === "boost" && powerActive
    ? Math.abs(Math.sin(elapsedMs / 31 + racer.number)) * 0.16
    : 0;
  const verticalOffset = Math.max(0, Math.sin(collisionStrength * Math.PI) * 0.11 + connectorBounce + eventLift + turboBounce);

  return {
    raw,
    progress,
    raceProgress: (runningLap + progress) / laps,
    lap: runningLap + 1,
    velocity,
    lateralImpulse,
    verticalOffset,
    spinAngle: (runningLap + progress) * 116 + racer.number * 0.31,
    section,
    powerActive,
    incomingPowerActive,
    activePower: incomingPowerActive ? racer.incomingPower : powerActive ? racer.power : null,
    activeTrackEvent: activeTrackEvent?.type ?? null,
    trackEventIntensity: eventEnvelope,
    recovering,
    recoveryPhase,
    recoveryLift: recoveryArc * (0.42 + track.risk * 0.045),
    recoveryDirection: racer.recoveryDirection,
    radiusScale,
    finished: raceRaw >= 1,
  };
};

/** Compatibilidad para el dibujado antiguo; el trazado habilita el movimiento por piezas. */
export const getMarbleProgress = (racer: MarbleRacer, elapsedMs: number, track?: MarbleTrack) => {
  if (track) return getMarbleMotion(racer, track, elapsedMs);
  const raw = clamp(elapsedMs / racer.durationMs, 0, 1);
  return {
    raw,
    progress: raw >= 1 ? 1 : raw * raw * (2 - raw),
    raceProgress: raw >= 1 ? 1 : raw * raw * (2 - raw),
    lap: 1,
    powerActive: racer.power !== null && raw >= racer.powerAt && raw <= racer.powerAt + 0.115,
    incomingPowerActive: false,
    activePower: racer.power !== null && raw >= racer.powerAt && raw <= racer.powerAt + 0.115 ? racer.power : null,
    activeTrackEvent: null,
    trackEventIntensity: 0,
    recovering: false,
    recoveryPhase: 0,
    recoveryLift: 0,
    recoveryDirection: racer.recoveryDirection,
    radiusScale: 1,
    finished: raw >= 1,
  };
};

export const getTrackPosition = (points: readonly TrackPoint[], progress: number) => {
  const distances = pointDistances(points);
  const target = clamp(progress, 0, 1) * distances[distances.length - 1];
  let low = 0;
  let high = distances.length - 2;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (distances[middle + 1] < target) low = middle + 1;
    else high = middle;
  }
  const index = low;
  const start = points[index];
  const end = points[index + 1];
  const sectionLength = distances[index + 1] - distances[index] || 1;
  const local = clamp((target - distances[index]) / sectionLength, 0, 1);
  const x = start.x + (end.x - start.x) * local;
  const y = start.y + (end.y - start.y) * local;
  const elevation = (start.elevation ?? 0) + ((end.elevation ?? 0) - (start.elevation ?? 0)) * local;
  const bank = (start.bank ?? 0) + ((end.bank ?? 0) - (start.bank ?? 0)) * local;
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  return { x, y, elevation, bank, tangentX: (end.x - start.x) / length, tangentY: (end.y - start.y) / length };
};

export const validateMarbleTrack = (track: MarbleTrack): TrackValidationResult => {
  const config = marbleSettingsFor(track.seed, track.difficulty);
  const inBounds = track.points.every((point) =>
    point.x >= 0.045 && point.x <= 0.955 && point.y >= 0.05 && point.y <= 0.95
    && Number.isFinite(point.elevation) && Number.isFinite(point.bank),
  );
  const connected = track.sections.every((section, index) => {
    const previous = index > 0 ? track.sections[index - 1] : null;
    return section.startPointIndex === (previous?.endPointIndex ?? 0)
      && section.endPointIndex > section.startPointIndex
      && section.endProgress > section.startProgress
      && (previous === null || Math.abs(previous.endProgress - section.startProgress) < 0.000001)
      && section.connectorGap <= 0.0001
      && marbleSectionModuleLibrary[section.type].some((module) => module.id === section.moduleId)
      && [
        section.length,
        section.turn,
        section.entryHeading,
        section.exitHeading,
        section.connectorGap,
        section.clearance,
        section.bridgeLift,
        section.bank,
        section.grade,
        section.elevationDelta,
        section.speedMultiplier,
        section.surfaceGrip,
      ].every(Number.isFinite);
  }) && track.sections[track.sections.length - 1]?.endPointIndex === track.points.length - 1;
  const correctStructure =
    track.sections.length === config.sectionCount &&
    track.zones.length === config.zoneTypes.length &&
    track.powerZones.length === config.powerZones &&
    track.obstacles.length >= config.obstacleMin &&
    track.obstacles.length <= config.obstacleMax;
  return {
    valid: inBounds && connected && correctStructure,
    connected,
    inBounds,
    sectionCount: track.sections.length,
    zoneCount: track.zones.length,
    completionRate: inBounds && connected ? 1 : 0,
  };
};

export const powerLabels: Record<MarblePower, string> = {
  boost: "Turbo",
  shield: "Escudo",
  freeze: "Congelada",
  reverse: "Sentido contrario",
  giant: "Canica gigante",
  tiny: "Canica mini",
  restart: "Regresa al inicio",
};

export const difficultyLabels: Record<MarbleDifficulty, string> = {
  easy: "Fácil",
  medium: "Media",
  hard: "Difícil",
};

export const zoneLabels: Record<TrackZoneType, string> = Object.fromEntries(
  Object.entries(ZONE_SEQUENCE).map(([key, value]) => [key, value.label]),
) as Record<TrackZoneType, string>;
