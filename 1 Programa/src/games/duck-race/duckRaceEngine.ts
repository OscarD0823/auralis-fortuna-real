import type { DrawMode, GameStanding, Participant } from "../../core/types.ts";
import { sha256Hex } from "../../shared/crypto/sha256.ts";
import { defaultCircuit, isCircuitId, raceCircuits, type CircuitId } from "../../shared/racing/circuits.ts";
import type { RaceLaps } from "../../shared/racing/raceView.ts";
import { simulateDuckField } from "./duckRaceDynamics.ts";
import { createDuckRiverCourse, duckDistanceRange, isDuckDistance, legacyDuckDistanceRange, type DuckRiverCourse } from "./duckRiverCourse.ts";

interface RiverSection {
  id: string;
  start: number;
  end: number;
  arm?: string;
}

export interface DuckCurrent extends RiverSection {
  kind: "current" | "rapid";
  fastSide: -1 | 1;
}

export interface DuckHazard extends RiverSection {
  kind: "log" | "rock" | "turtle" | "crocodile" | "eddy";
  lane: number;
  reach: number;
}

export type DuckRiverFeature = DuckCurrent | DuckHazard;
export type DuckIncidentKind = "fast" | "slow" | "rapid" | "eddy" | "log" | "rock" | "turtle" | "injured" | "caught" | "bump" | "bank" | "draft" | "missedLine" | "badStroke";
export type DuckSwimmerStatus = "swimming" | "injured" | "finished" | "out";
const legacyRiverLayouts = ["meanders", "narrows", "backwater"] as const;
type LegacyRiverLayout = typeof legacyRiverLayouts[number];
const riverLayouts = [...legacyRiverLayouts, "delta", "gorge"] as const;
export type DuckRiverLayout = typeof riverLayouts[number];
export interface DuckRaceSettings {
  layout: DuckRiverLayout;
  distanceMeters: number;
  circuit?: CircuitId;
  procedural?: boolean;
  variant?: string;
  laps?: RaceLaps;
}
export const defaultDuckRaceSettings: DuckRaceSettings = { layout: "delta", distanceMeters: duckDistanceRange.initial, circuit: defaultCircuit, laps: 1 };
export const duckRiverNames: Record<DuckRiverLayout, string> = {
  delta: "Delta de los islotes", gorge: "Garganta del azud", backwater: "Remanso de los juncos",
  meanders: "Meandros del molino", narrows: "Cañón de las cascadas",
};

export interface DuckRiverArm {
  id: string;
  name: string;
  center: number;
  pace: number;
  features: DuckRiverFeature[];
}

export interface DuckRiverFork {
  start: number;
  end: number;
  spread: number;
  arms: DuckRiverArm[];
}

export interface DuckIncident {
  kind: DuckIncidentKind;
  featureId: string;
  at: number;
  progress: number;
  lane: number;
  arm?: string;
}

interface SwimSegment {
  startMs: number;
  endMs: number;
  start: number;
  end: number;
  entryLane: number;
  exitLane: number;
  arm?: string;
  draft?: number;
  lap?: number;
}

export interface DuckSwimmer {
  participant: Participant;
  number: number;
  moves: SwimSegment[];
  incidents: DuckIncident[];
  endMs: number;
  caught: boolean;
  injured: boolean;
}

export interface DuckRacePlan {
  seed: string;
  features: DuckRiverFeature[];
  forks?: DuckRiverFork[];
  distanceMeters?: number;
  circuit?: CircuitId;
  variant?: string;
  laps?: RaceLaps;
  swimmers: DuckSwimmer[];
  ranked: DuckSwimmer[];
  selected: DuckSwimmer;
  standings: GameStanding[];
  durationMs: number;
  layout: DuckRiverLayout;
  bend: number;
  commitmentId: string;
}

export const DUCK_INJURY_SPEED = 0.67;
export const duckIncidentLabels: Record<DuckIncidentKind, string> = {
  fast: "Entró en la corriente rápida",
  slow: "Entró en aguas lentas",
  rapid: "Bajó por un salto de agua",
  eddy: "Un remolino lo frenó y desvió",
  log: "Chocó con un tronco",
  rock: "Chocó con una roca",
  turtle: "Una tortuga lo desvió",
  injured: "Escapó del cocodrilo y nada más lento",
  caught: "Lo atrapó un cocodrilo · Fuera de carrera",
  bump: "Contacto con otro pato",
  bank: "Se desvió al tocar la orilla",
  draft: "Aprovechó la estela de otro pato",
  missedLine: "Tomó mal la curva y corrigió la trayectoria",
  badStroke: "Perdió el ritmo de nado",
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const raceRandom = (seed: string) => {
  let block = "";
  let counter = 0;
  let offset = 64;
  return () => {
    if (offset === 64) {
      block = sha256Hex(JSON.stringify([seed, counter++]));
      offset = 0;
    }
    const value = Number.parseInt(block.slice(offset, offset + 8), 16);
    offset += 8;
    return value / 0x100000000;
  };
};

const readSizedSeed = (seed: string) => {
  const match = /^dr5-([a-z]+)-(\d+)-(.+)$/.exec(seed);
  if (!match) return undefined;
  const layout = riverLayouts.find(item => item === match[1]);
  const distanceMeters = Number(match[2]);
  return layout && isDuckDistance(distanceMeters, false) ? { layout, distanceMeters, variant: match[3] } : undefined;
};

const sizedSeed = ({ layout, distanceMeters }: DuckRaceSettings, variant: string) => {
  if (!isDuckDistance(distanceMeters, false)) throw new RangeError("La longitud del recorrido está fuera del intervalo permitido.");
  return `dr5-${layout}-${distanceMeters}-${variant}`;
};

const parseCircuitSeed = (seed: string) => {
  const current = /^dr[78]-([a-z0-9]+)\.([pr])-(\d+)-([1-4])-(.+)$/.exec(seed);
  const match = current ?? /^dr6-([a-z0-9]+)\.([pr])-(\d+)-(.+)$/.exec(seed);
  const version = current ? seed.startsWith("dr8-") ? 8 : 7 : 6;
  if (!match || !isDuckDistance(Number(match[3]), version === 8)) return undefined;
  const circuit = isCircuitId(match[1]) ? match[1] : undefined;
  const layout = circuit ? raceCircuits[circuit].terrain === "dry" ? "gorge" : "delta" : riverLayouts.find(item => item === match[1]);
  if (!layout) return undefined;
  return { layout, distanceMeters: Number(match[3]), token: current ? current[5] : match[4], procedural: match[2] === "p",
    circuit, laps: (current ? Number(current[4]) : 1) as RaceLaps, version } as const;
};

const circuitSeed = (settings: DuckRaceSettings, token: string) => {
  if (!isDuckDistance(settings.distanceMeters)) throw new RangeError("La longitud del recorrido está fuera del intervalo permitido.");
  return `dr8-${settings.circuit ?? settings.layout}.${settings.procedural ? "p" : "r"}-${settings.distanceMeters}-${settings.laps ?? 1}-${token}`;
};

export const createDuckRaceSeed = (settings: DuckRaceSettings = defaultDuckRaceSettings) => {
  const route = settings.procedural ? settings.variant ?? crypto.randomUUID() : undefined;
  return circuitSeed(settings, `${route ? `${route}~` : ""}${crypto.randomUUID()}`);
};
export const resizeDuckRaceSeed = (seed: string, settings: DuckRaceSettings) => {
  const old = readSizedSeed(seed);
  if (old && !settings.circuit && !settings.procedural && (settings.laps ?? 1) === 1 && isDuckDistance(settings.distanceMeters, false)) {
    return sizedSeed(settings, old.variant);
  }
  return circuitSeed(settings, parseCircuitSeed(seed)?.token ?? old?.variant ?? crypto.randomUUID());
};
const usesRiverForks = (seed: string) => /^dr[45678]-/.test(seed);
export const usesTerrainRiver = (seed: string) => usesRiverForks(seed) || seed.startsWith("dr3-");

const generateRiver = (random: () => number, varied: boolean): DuckRiverFeature[] => {
  const hazards: DuckHazard["kind"][] = ["log", "crocodile", "rock", "turtle", "crocodile"];
  if (varied) {
    for (let index = hazards.length - 1; index > 0; index -= 1) {
      const other = Math.floor(random() * (index + 1));
      [hazards[index], hazards[other]] = [hazards[other], hazards[index]];
    }
  }
  const sections = [
    ["current", 0.085], [hazards[0], 0.235], [hazards[1], 0.35], ["current", 0.455],
    [hazards[2], 0.6], [hazards[3], 0.709], [hazards[4], 0.82],
  ] as const;
  let fastSide: -1 | 1 = random() < 0.5 ? -1 : 1;
  return sections.map(([kind, position], index) => {
    const start = position + random() * 0.018;
    const id = `river-${index}`;
    if (kind === "current") {
      const current: DuckCurrent = { id, kind, start, end: start + 0.118, fastSide };
      fastSide = fastSide === 1 ? -1 : 1;
      return current;
    }
    const side = random() < 0.5 ? -1 : 1;
    return {
      id, kind, start, end: start + 0.072,
      lane: side * (kind === "crocodile" ? 0.33 + random() * 0.28 : 0.12 + random() * 0.42),
      reach: kind === "crocodile" ? 0.48 : kind === "log" || kind === "turtle" ? 0.32 : 0.24,
    };
  });
};

const riverSchedules = {
  backwater: [["current", .065, .103], ["log", .193, .06], ["turtle", .286, .063], ["rapid", .377, .075],
    ["crocodile", .48, .062], ["rock", .566, .057], ["current", .652, .099], ["eddy", .781, .071], ["crocodile", .881, .062]],
  meanders: [["current", .075, .092], ["log", .187, .061], ["crocodile", .271, .055], ["rapid", .349, .075],
    ["rock", .449, .052], ["eddy", .524, .052], ["current", .604, .091], ["rapid", .726, .061],
    ["turtle", .81, .061], ["crocodile", .902, .056]],
  narrows: [["current", .065, .093], ["crocodile", .178, .054], ["rapid", .25, .058], ["log", .327, .05],
    ["eddy", .399, .054], ["current", .476, .095], ["rock", .59, .046], ["rapid", .659, .051],
    ["turtle", .732, .049], ["crocodile", .803, .045], ["rapid", .866, .045], ["eddy", .936, .041]],
} as const satisfies Record<LegacyRiverLayout, readonly (readonly [DuckRiverFeature["kind"], number, number])[]>;

const generateTerrainRiver = (layout: LegacyRiverLayout, random: () => number): DuckRiverFeature[] => {
  const obstacles = ["log", "rock", "turtle"] as const;
  const order = [...obstacles];
  for (let index = order.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  let obstacle = 0;
  let fastSide: -1 | 1 = random() < 0.5 ? -1 : 1;
  return riverSchedules[layout].map(([slot, position, length], index) => {
    const kind = slot === "log" || slot === "rock" || slot === "turtle" ? order[obstacle++] : slot;
    const start = position + random() * .008;
    const bounds = { id: `river-${index}`, start, end: start + length };
    if (kind === "rapid") return { ...bounds, kind, fastSide: random() < .5 ? -1 : 1 };
    if (kind === "current") {
      const feature: DuckCurrent = { ...bounds, kind, fastSide };
      fastSide = fastSide === 1 ? -1 : 1;
      return feature;
    }
    const side = random() < .5 ? -1 : 1;
    const reach = kind === "crocodile" ? .46 : kind === "eddy" ? .39 : kind === "rock" ? .26 : .32;
    return { ...bounds, kind, lane: side * (.19 + random() * .49), reach };
  });
};

const riverForks = {
  backwater: [[.16, .40, 14, 2], [.62, .90, 17, 2]],
  meanders: [[.18, .44, 22, 2], [.61, .91, 28, 3]],
  narrows: [[.17, .49, 19, 2], [.68, .92, 20, 2]],
  delta: [[.14, .46, 34, 3], [.56, .91, 38, 3]],
  gorge: [[.19, .47, 20, 2], [.61, .92, 26, 3]],
} as const satisfies Record<DuckRiverLayout, readonly (readonly [number, number, number, number])[]>;

const armNames = ["Brazo de los rápidos", "Brazo de los juncos", "Canal de las piedras"];

function generateBranchedRiver(layout: DuckRiverLayout, random: () => number) {
  const feature = (id: string, kind: DuckRiverFeature["kind"], start: number, end: number, arm?: string): DuckRiverFeature => {
    const side: -1 | 1 = random() < .5 ? -1 : 1;
    const section = { id, start, end, ...(arm ? { arm } : {}) };
    if (kind === "current" || kind === "rapid") return { ...section, kind, fastSide: side };
    const reach = kind === "crocodile" ? .52 : kind === "rock" ? .30 : kind === "eddy" ? .43 : .37;
    return { ...section, kind, lane: side * (.14 + random() * .43), reach };
  };
  const forks: DuckRiverFork[] = riverForks[layout].map(([from, to, spread, count], index) => {
    const start = from + (random() - .5) * .026;
    const end = to + (random() - .5) * .023;
    const span = end - start;
    const shortcut = Math.floor(random() * count);
    const arms = Array.from({ length: count }, (_, armIndex): DuckRiverArm => {
      const id = `arm-${index + 1}-${armIndex + 1}`;
      const route = (armIndex - shortcut + count) % count;
      const hazards: readonly DuckHazard["kind"][] = route === 0 ? ["crocodile", "eddy"]
        : route === 1 ? (random() < .5 ? ["log", "turtle"] : ["turtle", "log"])
          : ["rock", layout === "delta" ? "turtle" : "eddy"];
      const currentStart = .15 + random() * .10;
      const current = feature(`${id}-current`, "current", start + span * currentStart, start + span * (currentStart + .27), id);
      return {
        id,
        name: armNames[route],
        center: (2 * armIndex + 1) / count - 1,
        pace: route === 0 ? 1.23 : route === 1 ? .93 : 1.01,
        features: [current, ...hazards.map((kind, hazardIndex) => {
          const at = .53 + hazardIndex * .19 + random() * .035;
          return feature(`${id}-${kind}`, kind, start + span * at, start + span * (at + .14), id);
        })],
      };
    });
    return { start, end, spread: spread * (.86 + random() * .28), arms };
  });
  const [first, second] = forks;
  const gap = second.start - first.end;
  const canyon = layout === "narrows" || layout === "gorge";
  const features = [
    feature("river-opening", "current", .035, first.start - .031),
    feature("river-falls", "rapid", first.end + gap * .11, first.end + gap * (canyon ? .31 : .45)),
    ...(canyon ? [feature("river-lower-falls", "rapid", first.end + gap * .39, first.end + gap * .61)] : []),
    feature("river-crossing", layout === "delta" || layout === "backwater" ? "log" : "rock", first.end + gap * (canyon ? .69 : .55), first.end + gap * .90),
    feature("river-finish", "current", second.end + .012, .986),
  ];
  return { features, forks };
}

export const getDuckRiverFeatures = (race: Pick<DuckRacePlan, "features" | "forks">) => [
  ...race.features, ...(race.forks?.flatMap(fork => fork.arms.flatMap(arm => arm.features)) ?? []),
];

export const isDuckWaterway = (feature: DuckRiverFeature): feature is DuckCurrent => feature.kind === "current" || feature.kind === "rapid";
export const duckHazardProgress = (hazard: DuckHazard) => hazard.start + (hazard.end - hazard.start) * 0.35;

function simulateSwimmer(
  participant: Participant,
  number: number,
  features: readonly DuckRiverFeature[],
  seed: string,
  mustEscape = false,
  forks: readonly DuckRiverFork[] = [],
  distanceBetween?: DuckRiverCourse["distanceBetween"],
): DuckSwimmer {
  const random = raceRandom(JSON.stringify([seed, participant.id]));
  const baseSpeed = distanceBetween ? 5.8 + random() * .8 : forks.length ? .025 + random() * .0034 : .039 + random() * .01;
  const moves: SwimSegment[] = [];
  const incidents: DuckIncident[] = [];
  let progress = 0;
  let lane = random() * 1.44 - 0.72;
  let elapsed = random() * 360;
  let injured = false;
  let caught = false;
  let activeArm: DuckRiverArm | undefined;

  const swimTo = (end: number, exitLane: number, waterSpeed = 1) => {
    const distance = distanceBetween ? distanceBetween(progress, end, activeArm?.id) : end - progress;
    const duration = 1000 * distance / (baseSpeed * waterSpeed * (activeArm?.pace ?? 1) * (injured ? DUCK_INJURY_SPEED : 1));
    moves.push({ startMs: elapsed, endMs: elapsed + duration, start: progress, end, entryLane: lane, exitLane,
      ...(activeArm ? { arm: activeArm.id } : {}),
    });
    elapsed += duration;
    progress = end;
    lane = exitLane;
  };
  const incident = (feature: DuckRiverFeature, kind: DuckIncidentKind) => {
    incidents.push({ kind, featureId: feature.id, at: elapsed, progress, lane, ...(feature.arm ? { arm: feature.arm } : {}) });
  };

  const passFeature = (feature: DuckRiverFeature) => {
    const approach = clamp(lane * 0.36 + (random() - 0.5) * 1.52, -0.82, 0.82);
    swimTo(feature.start, approach);
    if (isDuckWaterway(feature)) {
      const fast = lane * feature.fastSide >= 0;
      const rapid = feature.kind === "rapid";
      incident(feature, rapid ? "rapid" : fast ? "fast" : "slow");
      const speed = rapid ? (fast ? 1.87 : 1.33) : (fast ? 1.66 : 0.56);
      swimTo(feature.end, (fast ? feature.fastSide : -feature.fastSide) * (0.49 + random() * 0.23), speed);
      return;
    }

    swimTo(duckHazardProgress(feature), lane);
    if (Math.abs(lane - feature.lane) > feature.reach) {
      swimTo(feature.end, lane);
      return;
    }

    const detourSide = lane < feature.lane ? -1 : 1;
    const detour = clamp(feature.lane + detourSide * (feature.reach + 0.15), -0.85, 0.85);
    if (feature.kind === "crocodile") {
      caught = random() < 0.37 && !mustEscape;
      incident(feature, caught ? "caught" : "injured");
      if (caught) return;
      injured = true;
    } else {
      incident(feature, feature.kind);
    }
    swimTo(feature.end, detour, feature.kind === "log" ? 0.59 : feature.kind === "rock" ? 0.73
      : feature.kind === "turtle" ? 0.79 : feature.kind === "eddy" ? 0.48 : 1);
  };

  let featureIndex = 0;
  for (const fork of forks) {
    while (featureIndex < features.length && features[featureIndex].end < fork.start && !caught) {
      passFeature(features[featureIndex++]);
    }
    if (caught) break;
    const arm = fork.arms[Math.floor(random() * fork.arms.length)];
    const inletLane = (random() - .5) * 1.16;
    swimTo(fork.start, arm.center + inletLane / fork.arms.length);
    lane = inletLane;
    activeArm = arm;
    for (const feature of arm.features) {
      passFeature(feature);
      if (caught) break;
    }
    if (caught) break;
    swimTo(fork.end, lane * .68);
    lane = arm.center + lane / fork.arms.length;
    activeArm = undefined;
  }
  while (featureIndex < features.length && !caught) passFeature(features[featureIndex++]);

  if (!caught) swimTo(1, lane * 0.73);
  return { participant, number, moves, incidents, endMs: elapsed, caught, injured };
}

export const duckSwimmerStatus = (swimmer: DuckSwimmer, elapsed: number): DuckSwimmerStatus => {
  if (elapsed >= swimmer.endMs) return swimmer.caught ? "out" : "finished";
  return swimmer.incidents.some(event => event.kind === "injured" && event.at <= elapsed) ? "injured" : "swimming";
};

export const duckSwimmerPosition = (swimmer: DuckSwimmer, elapsed: number) => {
  let first = 0, last = swimmer.moves.length - 1;
  while (first < last) {
    const middle = Math.floor((first + last) / 2);
    if (elapsed <= swimmer.moves[middle].endMs) last = middle;
    else first = middle + 1;
  }
  const move = swimmer.moves[first];
  const ratio = clamp((elapsed - move.startMs) / (move.endMs - move.startMs || 1), 0, 1);
  return {
    progress: move.start + (move.end - move.start) * ratio,
    lap: (move.lap ?? 0) + 1,
    raceProgress: (move.lap ?? 0) + move.start + (move.end - move.start) * ratio,
    lane: move.entryLane + (move.exitLane - move.entryLane) * ratio * ratio * (3 - 2 * ratio),
    speed: elapsed < move.startMs || elapsed >= swimmer.endMs ? 0 : (move.end - move.start) * 1000 / (move.endMs - move.startMs),
    ...(move.arm ? { arm: move.arm } : {}),
    ...(move.draft ? { draft: move.draft } : {}),
  };
};

const classifySwimmers = (swimmers: readonly DuckSwimmer[]) => [...swimmers].sort((a, b) => {
  if (a.caught !== b.caught) return a.caught ? 1 : -1;
  if (a.caught) {
    const distance = duckSwimmerPosition(b, b.endMs).raceProgress - duckSwimmerPosition(a, a.endMs).raceProgress;
    if (distance !== 0) return distance;
  }
  return a.endMs - b.endMs || a.number - b.number;
});

export const prepareDuckRace = (participants: readonly Participant[], mode: DrawMode, seed: string): DuckRacePlan => {
  if (participants.length < 2 || new Set(participants.map(person => person.id)).size !== participants.length) {
    throw new Error("Carrera de Patos requiere al menos dos participantes distintos.");
  }
  const varied = seed.startsWith("dr2-");
  const terrain = usesTerrainRiver(seed);
  const newRace = parseCircuitSeed(seed);
  const circuit = newRace?.circuit;
  const variant = newRace?.procedural ? newRace.token.split("~", 1)[0] : undefined;
  const branched = usesRiverForks(seed) && !circuit;
  const sized = seed.startsWith("dr5-") ? readSizedSeed(seed) ?? { layout: defaultDuckRaceSettings.layout, distanceMeters: legacyDuckDistanceRange.initial, variant: seed } : undefined;
  // Resizing keeps the same river and incidents while allowing travel times to follow the new distances.
  const drawSeed = newRace ? `dr${newRace.version}-${circuit ?? newRace.layout}-${newRace.token}` : sized ? `dr5-${sized.layout}-${sized.variant}` : seed;
  const layoutRandom = raceRandom(`${drawSeed}:river`);
  const pickLayout = <T extends DuckRiverLayout>(layouts: readonly T[], prefix: string) =>
    layouts.find(value => seed.startsWith(`${prefix}-${value}-`)) ?? layouts[Math.floor(layoutRandom() * layouts.length)];
  const expandedLayout = circuit ? undefined : newRace?.layout ?? sized?.layout ?? (branched ? pickLayout(riverLayouts, "dr4") : undefined);
  const terrainLayout = circuit ? "meanders" : terrain && !branched ? pickLayout(legacyRiverLayouts, "dr3") : undefined;
  const expandedRiver = expandedLayout && generateBranchedRiver(expandedLayout, layoutRandom);
  const features = expandedRiver ? expandedRiver.features : terrainLayout ? generateTerrainRiver(terrainLayout, layoutRandom) : generateRiver(layoutRandom, varied);
  const forks = expandedRiver?.forks;
  const bend = (layoutRandom() - 0.5) * 0.44;
  const layout = newRace?.layout ?? expandedLayout ?? terrainLayout ?? (varied ? legacyRiverLayouts[Math.floor(layoutRandom() * legacyRiverLayouts.length)] : "meanders");
  const distanceMeters = newRace?.distanceMeters ?? sized?.distanceMeters;
  const laps = newRace?.laps ?? 1;
  const course = distanceMeters ? createDuckRiverCourse({ seed, features, layout, bend, forks, distanceMeters, circuit, variant, laps }) : undefined;
  let swimmers = newRace && course ? simulateDuckField(participants, features, forks ?? [], course, drawSeed, undefined, laps, newRace.version >= 7)
    : participants.map((participant, index) => simulateSwimmer(participant, index + 1, features, drawSeed, false, forks, course?.distanceBetween));
  if (swimmers.every(swimmer => swimmer.caught)) {
    // A race must crown a finisher. Draw the escape independently of roster order.
    const escapeKey = (swimmer: DuckSwimmer) => sha256Hex(JSON.stringify([drawSeed, "escape", swimmer.participant.id]));
    const escape = swimmers.map(swimmer => ({ swimmer, key: escapeKey(swimmer) }))
      .reduce((left, right) => left.key < right.key ? left : right).swimmer;
    if (newRace && course) swimmers = simulateDuckField(participants, features, forks ?? [], course, drawSeed, escape.participant.id, laps, newRace.version >= 7);
    else swimmers[escape.number - 1] = simulateSwimmer(escape.participant, escape.number, features, drawSeed, true, forks, course?.distanceBetween);
  }

  const ranked = classifySwimmers(swimmers);
  const selected = mode === "direct" ? ranked[0] : ranked[ranked.length - 1];
  const standings = ranked.map((swimmer, index) => ({
    participantId: swimmer.participant.id,
    position: index + 1,
    detail: swimmer.caught ? "Fuera · Cocodrilo" : `${(swimmer.endMs / 1000).toFixed(2)} s${swimmer.injured ? " · Herido" : ""}`,
  }));
  const durationMs = Math.max(...swimmers.map(swimmer => swimmer.endMs));
  const commitmentId = `RDP-${sha256Hex(JSON.stringify({
    version: newRace?.version ?? (sized ? 5 : branched ? 4 : terrain ? 3 : varied ? 2 : 1), seed, mode, result: selected.participant.id, standings,
    ...(varied || terrain ? { layout, bend, features } : {}),
    ...(forks ? { forks } : {}),
    ...(distanceMeters !== undefined ? { distanceMeters } : {}),
  })).toUpperCase()}`;
  return { seed, features, swimmers, ranked, selected, standings, durationMs, layout, bend, commitmentId,
    ...(forks ? { forks } : {}),
    ...(distanceMeters !== undefined ? { distanceMeters } : {}),
    ...(circuit ? { circuit } : {}), ...(variant ? { variant } : {}),
    ...(newRace?.version === 7 ? { laps } : {}),
  };
};
