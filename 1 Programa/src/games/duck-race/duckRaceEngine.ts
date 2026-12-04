import type { DrawMode, GameStanding, Participant } from "../../core/types.ts";
import { sha256Hex } from "../../shared/crypto/sha256.ts";

interface RiverSection {
  id: string;
  start: number;
  end: number;
}

export interface DuckCurrent extends RiverSection {
  kind: "current";
  fastSide: -1 | 1;
}

export interface DuckHazard extends RiverSection {
  kind: "log" | "rock" | "turtle" | "crocodile";
  lane: number;
  reach: number;
}

export type DuckRiverFeature = DuckCurrent | DuckHazard;
export type DuckIncidentKind = "fast" | "slow" | "log" | "rock" | "turtle" | "injured" | "caught";
export type DuckSwimmerStatus = "swimming" | "injured" | "finished" | "out";
const riverLayouts = ["meanders", "narrows", "backwater"] as const;
export type DuckRiverLayout = typeof riverLayouts[number];
export const duckRiverNames: Record<DuckRiverLayout, string> = { meanders: "Meandros", narrows: "Canal angosto", backwater: "Remanso" };

export interface DuckIncident {
  kind: DuckIncidentKind;
  featureId: string;
  at: number;
  progress: number;
  lane: number;
}

interface SwimSegment {
  startMs: number;
  endMs: number;
  start: number;
  end: number;
  entryLane: number;
  exitLane: number;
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
  log: "Chocó con un tronco",
  rock: "Chocó con una roca",
  turtle: "Una tortuga lo desvió",
  injured: "Escapó del cocodrilo y nada más lento",
  caught: "Lo atrapó un cocodrilo · Fuera de carrera",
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

export const createDuckRaceSeed = () => `dr2-${crypto.randomUUID()}`;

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

export const duckHazardProgress = (hazard: DuckHazard) => hazard.start + (hazard.end - hazard.start) * 0.35;

function simulateSwimmer(
  participant: Participant,
  number: number,
  features: readonly DuckRiverFeature[],
  seed: string,
  mustEscape = false,
): DuckSwimmer {
  const random = raceRandom(JSON.stringify([seed, participant.id]));
  const baseSpeed = 0.039 + random() * 0.01;
  const moves: SwimSegment[] = [];
  const incidents: DuckIncident[] = [];
  let progress = 0;
  let lane = random() * 1.44 - 0.72;
  let elapsed = random() * 360;
  let injured = false;
  let caught = false;

  const swimTo = (end: number, exitLane: number, waterSpeed = 1) => {
    const duration = 1000 * (end - progress) / (baseSpeed * waterSpeed * (injured ? DUCK_INJURY_SPEED : 1));
    moves.push({ startMs: elapsed, endMs: elapsed + duration, start: progress, end, entryLane: lane, exitLane });
    elapsed += duration;
    progress = end;
    lane = exitLane;
  };
  const incident = (feature: DuckRiverFeature, kind: DuckIncidentKind) => {
    incidents.push({ kind, featureId: feature.id, at: elapsed, progress, lane });
  };

  for (const feature of features) {
    const approach = clamp(lane * 0.36 + (random() - 0.5) * 1.52, -0.82, 0.82);
    swimTo(feature.start, approach);
    if (feature.kind === "current") {
      const fast = lane * feature.fastSide >= 0;
      incident(feature, fast ? "fast" : "slow");
      swimTo(feature.end, (fast ? feature.fastSide : -feature.fastSide) * (0.49 + random() * 0.23), fast ? 1.66 : 0.56);
      continue;
    }

    swimTo(duckHazardProgress(feature), lane);
    if (Math.abs(lane - feature.lane) > feature.reach) {
      swimTo(feature.end, lane);
      continue;
    }

    const detourSide = lane < feature.lane ? -1 : 1;
    const detour = clamp(feature.lane + detourSide * (feature.reach + 0.15), -0.85, 0.85);
    if (feature.kind === "crocodile") {
      caught = random() < 0.37 && !mustEscape;
      incident(feature, caught ? "caught" : "injured");
      if (caught) break;
      injured = true;
    } else {
      incident(feature, feature.kind);
    }
    swimTo(feature.end, detour, feature.kind === "log" ? 0.59 : feature.kind === "rock" ? 0.73 : feature.kind === "turtle" ? 0.79 : 1);
  }

  if (!caught) swimTo(1, lane * 0.73);
  return { participant, number, moves, incidents, endMs: elapsed, caught, injured };
}

export const duckSwimmerStatus = (swimmer: DuckSwimmer, elapsed: number): DuckSwimmerStatus => {
  if (elapsed >= swimmer.endMs) return swimmer.caught ? "out" : "finished";
  return swimmer.incidents.some(event => event.kind === "injured" && event.at <= elapsed) ? "injured" : "swimming";
};

export const duckSwimmerPosition = (swimmer: DuckSwimmer, elapsed: number) => {
  const move = swimmer.moves.find(segment => elapsed <= segment.endMs) ?? swimmer.moves[swimmer.moves.length - 1];
  const ratio = clamp((elapsed - move.startMs) / (move.endMs - move.startMs), 0, 1);
  return {
    progress: move.start + (move.end - move.start) * ratio,
    lane: move.entryLane + (move.exitLane - move.entryLane) * ratio * ratio * (3 - 2 * ratio),
    speed: elapsed < move.startMs || elapsed >= swimmer.endMs ? 0 : (move.end - move.start) * 1000 / (move.endMs - move.startMs),
  };
};

const classifySwimmers = (swimmers: readonly DuckSwimmer[]) => [...swimmers].sort((a, b) => {
  if (a.caught !== b.caught) return a.caught ? 1 : -1;
  if (a.caught) {
    const distance = duckSwimmerPosition(b, b.endMs).progress - duckSwimmerPosition(a, a.endMs).progress;
    if (distance !== 0) return distance;
  }
  return a.endMs - b.endMs || a.number - b.number;
});

export const prepareDuckRace = (participants: readonly Participant[], mode: DrawMode, seed: string): DuckRacePlan => {
  if (participants.length < 2 || new Set(participants.map(person => person.id)).size !== participants.length) {
    throw new Error("Carrera de Patos requiere al menos dos participantes distintos.");
  }
  const varied = seed.startsWith("dr2-");
  const layoutRandom = raceRandom(`${seed}:river`);
  const features = generateRiver(layoutRandom, varied);
  const bend = (layoutRandom() - 0.5) * 0.44;
  const layout = varied ? riverLayouts[Math.floor(layoutRandom() * riverLayouts.length)] : "meanders";
  const swimmers = participants.map((participant, index) => simulateSwimmer(participant, index + 1, features, seed));
  if (swimmers.every(swimmer => swimmer.caught)) {
    // A race must crown a finisher. Draw the escape independently of roster order.
    const escapeKey = (swimmer: DuckSwimmer) => sha256Hex(JSON.stringify([seed, "escape", swimmer.participant.id]));
    const escape = swimmers.map(swimmer => ({ swimmer, key: escapeKey(swimmer) }))
      .reduce((left, right) => left.key < right.key ? left : right).swimmer;
    swimmers[escape.number - 1] = simulateSwimmer(escape.participant, escape.number, features, seed, true);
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
    version: varied ? 2 : 1, seed, mode, result: selected.participant.id, standings,
    ...(varied ? { layout, bend, features } : {}),
  })).toUpperCase()}`;
  return { seed, features, swimmers, ranked, selected, standings, durationMs, layout, bend, commitmentId };
};
