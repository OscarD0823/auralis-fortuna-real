import type { DrawMode, GameStanding, Participant } from "../../core/types.ts";
import { sha256Hex } from "../../shared/crypto/sha256.ts";
import { defaultCircuit } from "../../shared/racing/circuits.ts";
import { slipstreamStrength } from "../../shared/racing/raceView.ts";
import { createKartTrack, isKartCourse, kartStartingGrid, wrapKartDistance, type KartCourseId, type KartLaps, type KartRaceSettings, type KartTrack, type KartTrackVersion } from "./kartTrack.ts";

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const KART_STEP = 1 / 30;
const poseSize = 12;
const rampFlight = 1.18;
const items = ["nitro", "escudo", "charco", "pulso"] as const;
export type KartItem = typeof items[number];
export const kartItemLabels: Record<KartItem, string> = { nitro: "Nitro", escudo: "Escudo", charco: "Charco", pulso: "Pulso" };
export const kartMistakeLabels = ["", "Se pasó de frenada", "Patinó al acelerar", "Corrigió tarde la trayectoria"] as const;
type KartMistake = 0 | 1 | 2 | 3;

export interface KartControls { throttle: boolean; brake: boolean; steer: number; drift: boolean; useItem: boolean }
export const idleKartControls: KartControls = { throttle: false, brake: false, steer: 0, drift: false, useItem: false };
export interface KartPose {
  distance: number; lane: number; sideSpeed: number; speed: number; yaw: number;
  air: number; roll: number; boost: number; driftCharge: number; shield: number; draft: number; mistake: KartMistake;
}
export interface KartDriver extends KartPose {
  participant: Participant;
  number: number;
  endedAt: number;
  item?: KartItem;
  drafted: boolean;
  laps: number;
  message: string;
  messageUntil: number;
  spin: number;
  jump: number;
  stuntAt: number;
  heldDrift: boolean;
  contactAt: number;
  mistakeUntil: number;
  mistakeSection: number;
  mistakeRandom: () => number;
  style: number;
  nextItemAt: number;
  random: () => number;
  features: Int16Array;
}
interface KartTrap { distance: number; lane: number; owner: number; expires: number }
type KartTrackMarks = { traps: readonly Pick<KartTrap, "distance" | "lane">[]; pickupMask: number };
interface KartFrame extends KartTrackMarks { poses: Float32Array }

const generator = (seed: string) => {
  let value = Number.parseInt(sha256Hex(seed).slice(0, 8), 16);
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), value | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
  };
};

export const createKartRaceSeed = (course: KartCourseId, laps: KartLaps, variant?: string | true) => {
  const draw = crypto.randomUUID();
  const route = variant === true ? crypto.randomUUID() : variant;
  return `kr4-${course}.${route ? "p" : "r"}-${laps}-${route ? `${route}~` : ""}${draw}`;
};
export const kartTrackVersion = (seed: string): KartTrackVersion => Number(/^kr([1-4])-/.exec(seed)?.[1] ?? 3) as KartTrackVersion;
export const kartRaceOptions = (seed: string): KartRaceSettings => {
  const previous = /^kr1-(quarry|forest)-([234])-/.exec(seed);
  if (previous && isKartCourse(previous[1])) return { course: previous[1], laps: Number(previous[2]) as KartLaps };
  const match = /^kr[234]-([a-z0-9]+)\.([pr])-([1-4])-(.+)$/.exec(seed);
  if (!match || !isKartCourse(match[1])) return { course: defaultCircuit, laps: 2 };
  return { course: match[1], laps: Number(match[3]) as KartLaps, ...(match[2] === "p" ? { variant: match[4].split("~", 1)[0] } : {}) };
};

export function createKartWorld(track: KartTrack, laps: KartLaps, roster: readonly Participant[], seed: string) {
  const order = roster.map(person => ({ id: person.id, grid: sha256Hex(`${seed}:grid:${person.id}`) }))
    .sort((first, second) => first.grid.localeCompare(second.grid));
  const positions = new Map(order.map((entry, index) => [entry.id, index]));
  const startingGrid = kartStartingGrid(track, roster.length);
  const drivers = roster.map((participant, index): KartDriver => {
    const grid = positions.get(participant.id) ?? index;
    const random = generator(`${seed}:driver:${participant.id}`);
    const { distance, lane } = startingGrid(grid);
    return {
      participant, number: index + 1, distance,
      lane,
      sideSpeed: 0, speed: 0, yaw: 0, air: 0, roll: 0, boost: 0, driftCharge: 0, draft: 0, mistake: 0,
      shield: 0, endedAt: 0, drafted: false, laps: 0, message: "", messageUntil: 0, spin: 0, jump: 0, stuntAt: 0, heldDrift: false,
      contactAt: -Infinity, mistakeUntil: 0, mistakeSection: -1, mistakeRandom: generator(`${seed}:mistakes:${participant.id}`),
      style: random(), nextItemAt: 2000 + random() * 1500, random,
      features: new Int16Array(track.features.length).fill(-2),
    };
  });
  const version = kartTrackVersion(seed);
  return { track, laps, drivers, timeMs: 0, legacy: version === 1, mistakes: version === 4 || seed.startsWith("kr3-"), traps: [] as KartTrap[],
    obstacles: track.features.filter(feature => feature.kind === "tires"), pickupReadyAt: new Float64Array(track.features.length), order: [...drivers] };
}

export type KartWorld = ReturnType<typeof createKartWorld>;

export function launchKart(driver: KartDriver) {
  driver.speed = 4.2;
  driver.boost = .85;
  driver.message = "Salida con turbo";
  driver.messageUntil = 2200;
}

function note(driver: KartDriver, message: string, timeMs: number) {
  driver.message = message;
  driver.messageUntil = timeMs + 1900;
}

function rivalControls(world: KartWorld, driver: KartDriver): KartControls {
  const { track } = world;
  const lookAhead = driver.distance + 4 + Math.max(0, driver.speed) * .28;
  const bend = track.curvature(lookAhead);
  const width = track.at(lookAhead).width;
  let aim = clamp(bend * 86, -width * .48, width * .48)
    + Math.sin(driver.distance / 37 + driver.style * 11) * (1 + driver.style);
  const loop = wrapKartDistance(driver.distance, track.length);
  const feature = track.features.find((point, index) => point.distance > loop && point.distance - loop < 15
    && (point.kind === "boost" || (point.kind === "box" && !driver.item && world.pickupReadyAt[index] <= world.timeMs))
    && Math.abs(point.lane - aim) < 1.5 + driver.style * 4);
  if (feature) aim = feature.lane;
  let steer = clamp((aim - driver.lane) * .60 - driver.sideSpeed * .16, -1, 1);
  const pace = 24.5 + driver.style * 4.2 - Math.min(10, Math.abs(bend) * 185);
  let throttle = driver.speed < pace + .75, brake = driver.speed > pace + 3.7 && driver.boost === 0;
  if (world.mistakes && driver.distance >= 0) {
    if (driver.mistakeUntil <= world.timeMs) driver.mistake = 0;
    const sector = Math.floor(driver.distance / 47);
    if (sector > driver.mistakeSection && driver.speed > 10) {
      driver.mistakeSection = sector;
      if (!driver.mistake && driver.mistakeRandom() < .15 - driver.style * .06 + Math.min(.10, Math.abs(bend) * 1.25)) {
        driver.mistake = Math.abs(bend) > .021 ? 1 : driver.mistakeRandom() > .52 ? 2 : 3;
        driver.mistakeUntil = world.timeMs + 660 + driver.mistakeRandom() * 620;
        driver.speed *= driver.mistake === 2 ? .82 : .92;
        note(driver, kartMistakeLabels[driver.mistake], world.timeMs);
      }
    }
    if (driver.mistake === 1) { brake = false; steer *= .63; }
    if (driver.mistake === 2) throttle = false;
    if (driver.mistake === 3) steer = clamp(steer - Math.sign(steer || bend) * .37, -1, 1);
  }
  return { throttle, brake,
    steer, drift: driver.jump > 0 ? driver.jump < .69 && driver.jump > .48 && driver.style > .36
      : Math.abs(bend) > .023 && Math.abs(steer) > .16 && driver.speed > 11,
    useItem: driver.item !== undefined && world.timeMs >= driver.nextItemAt };
}

function spillKart(world: KartWorld, driver: KartDriver, message: string) {
  if (driver.shield > 0) { note(driver, "El escudo absorbió el impacto", world.timeMs); return; }
  driver.speed *= .55;
  driver.spin = .8;
  driver.driftCharge = 0;
  note(driver, message, world.timeMs);
}

function useKartItem(world: KartWorld, driver: KartDriver) {
  const item = driver.item;
  driver.item = undefined;
  if (item === "nitro") driver.boost = Math.max(driver.boost, 2.1);
  if (item === "escudo") driver.shield = 4.5;
  if (item === "charco") world.traps.push({ distance: driver.distance - 4.5, lane: driver.lane, owner: driver.number, expires: world.timeMs + 11_000 });
  if (item === "pulso") {
    const target = world.order.find(other => !other.endedAt && other.distance > driver.distance
      && other.distance - driver.distance < 26 && Math.abs(other.lane - driver.lane) < 3.3);
    if (target) spillKart(world, target, "Un pulso te frenó");
    note(driver, target ? "Pulso acertado" : "Pulso fuera de alcance", world.timeMs);
  } else if (item) note(driver, kartItemLabels[item], world.timeMs);
}

function kartPackInteractions(world: KartWorld, contact: boolean) {
  const ordered = world.drivers.filter(driver => !driver.endedAt).map(driver => ({ driver, at: wrapKartDistance(driver.distance, world.track.length) }))
    .sort((a, b) => a.at - b.at || a.driver.number - b.driver.number);
  for (let index = 0; index < ordered.length; index++) {
    const { driver, at } = ordered[index];
    if (!contact) driver.draft = 0;
    for (let offset = 1; offset < ordered.length; offset++) {
      const aheadIndex = (index + offset) % ordered.length;
      const ahead = ordered[aheadIndex];
      const gap = ahead.at - at + (aheadIndex < index ? world.track.length : 0);
      if (gap > (contact ? 2.18 : 19)) break;
      const lateral = driver.lane - ahead.driver.lane;
      if (driver.air > .6 || ahead.driver.air > .6) continue;
      if (!contact) {
        if (driver.speed > 9 && ahead.driver.speed > 6 && Math.abs(world.track.curvature(driver.distance)) * gap < .30) {
          driver.draft = Math.max(driver.draft, slipstreamStrength(gap, lateral, 2.85, 19, 2.0));
        }
        continue;
      }
      if (Math.abs(lateral) > 1.86) continue;
      const side = lateral >= 0 ? 1 : -1;
      const push = (1 - Math.abs(lateral) / 1.86) * (1 - gap / 2.18);
      driver.sideSpeed += side * push * 23 * KART_STEP;
      ahead.driver.sideSpeed -= side * push * 19 * KART_STEP;
      const difference = Math.max(0, driver.speed - ahead.driver.speed);
      driver.speed -= Math.min(5.5, difference * .28 + push * .23);
      if (difference > 2.3 && world.timeMs - driver.contactAt > 900) {
        driver.contactAt = world.timeMs;
        note(driver, "Contacto con otro kart", world.timeMs);
      }
    }
    if (!contact) driver.drafted = driver.draft > .10;
  }
}

export function stepKartWorld(world: KartWorld, player?: { id: string; input: KartControls }) {
  const { track, drivers } = world;
  const dt = KART_STEP;
  world.timeMs += dt * 1000;
  world.order.sort((a, b) => b.distance - a.distance || a.number - b.number);
  if (!world.legacy) kartPackInteractions(world, false);
  else for (let index = 0; index < world.order.length; index++) {
    const driver = world.order[index];
    const ahead = world.order[index - 1];
    driver.drafted = Boolean(ahead && !ahead.endedAt && driver.speed > 10 && ahead.distance - driver.distance >= 2.8
      && ahead.distance - driver.distance < 15 && Math.abs(ahead.lane - driver.lane) < 1.7);
  }
  for (let index = world.traps.length - 1; index >= 0; index--) if (world.traps[index].expires <= world.timeMs) world.traps.splice(index, 1);
  for (const driver of drivers) {
    if (driver.endedAt) continue;
    const control = player?.id === driver.participant.id ? player.input : rivalControls(world, driver);
    const previous = driver.distance;
    const localWidth = track.at(previous).width;
    driver.boost = Math.max(0, driver.boost - dt);
    driver.shield = Math.max(0, driver.shield - dt);
    driver.spin = Math.max(0, driver.spin - dt);
    const tappedDrift = control.drift && !driver.heldDrift;
    driver.heldDrift = control.drift;
    driver.jump = Math.max(0, driver.jump - dt);
    driver.air = Math.sin(Math.PI * driver.jump / rampFlight) * 2.35;
    if (tappedDrift && driver.jump > .28 && driver.jump < .94 && !driver.stuntAt && !driver.spin) {
      driver.stuntAt = driver.jump;
      note(driver, "Acrobacia", world.timeMs);
    }
    driver.roll = driver.stuntAt ? Math.sin(Math.PI * (1 - driver.jump / driver.stuntAt)) * -.94 : 0;
    if (driver.jump === 0 && driver.stuntAt) {
      if (Math.abs(driver.lane) < localWidth - .75 && !driver.spin) {
        driver.boost = Math.max(driver.boost, 1.62);
        note(driver, "Turbo de aterrizaje", world.timeMs);
      }
      driver.stuntAt = 0;
    }
    if (control.useItem && driver.item) useKartItem(world, driver);

    const drifting = control.drift && Math.abs(control.steer) > .16 && driver.speed > 9 && driver.spin === 0 && driver.air < .25;
    if (drifting) driver.driftCharge = Math.min(2.45, driver.driftCharge + dt * (.7 + Math.abs(control.steer) * .5));
    else if (driver.driftCharge > 0) {
      if (driver.driftCharge >= .49) {
        driver.boost = Math.max(driver.boost, driver.driftCharge >= 1.72 ? 2.15 : driver.driftCharge >= 1.02 ? 1.48 : .84);
        note(driver, "Turbo de derrape", world.timeMs);
      }
      driver.driftCharge = 0;
    }

    const gripLost = Math.abs(driver.lane) > localWidth - .75;
    const steerForce = control.steer * (driver.spin ? 7 : drifting ? 29 : 23) * Math.min(1, .18 + Math.abs(driver.speed) / 13);
    const cornerForce = clamp(track.curvature(previous) * driver.speed ** 2 * .21, -10, 10);
    const sideDrag = drifting ? 2.3 : 4.4;
    driver.sideSpeed += (steerForce - cornerForce - driver.sideSpeed * sideDrag) * dt * (driver.air > .25 ? .43 : 1);
    driver.lane += driver.sideSpeed * dt;
    const limit = localWidth + (track.real ? 1.04 : 1.9);
    if (Math.abs(driver.lane) > limit) {
      driver.lane = Math.sign(driver.lane) * limit;
      driver.sideSpeed *= -.45;
      driver.speed *= .84;
      note(driver, "Tocaste la barrera", world.timeMs);
    }
    const traction = driver.air > .25 ? .47 : 1;
    const drive = control.throttle ? 12.2 : control.brake ? driver.speed > .1 ? -22 : -5.5 : 0;
    const lift = driver.boost > 0 ? 12 : world.legacy && driver.drafted ? 3.5 : 0;
    const drag = driver.speed * (gripLost ? .74 : drifting ? .27 : control.throttle ? .22 : .35) * (gripLost ? 1 : 1 - .40 * driver.draft);
    const slipstreamLimit = world.legacy ? Number(driver.drafted) * 2.5 : 4.2 * driver.draft;
    const top = driver.spin ? 12 : gripLost ? 15 : driver.boost > 0 ? 39 : 29.5 + slipstreamLimit;
    driver.speed = clamp(driver.speed + (drive + lift - drag) * dt * traction, -4.2, top);
    // Conserve forward progress on the inside of a bend without letting track-relative offsets cut the lap.
    driver.distance += driver.speed * dt;
    driver.yaw = driver.spin ? Math.sin(world.timeMs * .021) * 1.25 : Math.atan2(driver.sideSpeed, Math.max(5, Math.abs(driver.speed))) * 1.6;
    if (driver.air < .72 && world.timeMs - driver.contactAt > 750) {
      const hit = world.obstacles.find(obstacle => {
        const delta = wrapKartDistance(driver.distance - obstacle.distance + track.length / 2, track.length) - track.length / 2;
        return Math.abs(delta) < 1.42 && Math.abs(driver.lane - obstacle.lane) < obstacle.width + .65;
      });
      if (hit) {
        driver.contactAt = world.timeMs;
        driver.sideSpeed -= Math.sign(hit.lane) * 3.5;
        spillKart(world, driver, "Golpe contra los neumáticos");
      }
    }

    if (driver.distance > previous && driver.distance >= 0) {
      const lap = Math.floor(driver.distance / track.length);
      driver.laps = Math.max(driver.laps, Math.min(world.laps, lap));
      for (const [featureIndex, feature] of track.features.entries()) {
        if (feature.kind === "tires") continue;
        const crossing = lap * track.length + feature.distance;
        if (driver.features[featureIndex] === lap || previous >= crossing || driver.distance < crossing || Math.abs(driver.lane - feature.lane) > feature.width) continue;
        driver.features[featureIndex] = lap;
        if (feature.kind === "boost") { driver.boost = Math.max(driver.boost, 1.05); note(driver, "Franja de turbo", world.timeMs); }
        if (feature.kind === "ramp" && driver.speed > 8) { driver.jump = rampFlight; driver.boost = Math.max(driver.boost, 1.38); note(driver, "Salto con impulso", world.timeMs); }
        if (feature.kind === "box" && !driver.item && world.pickupReadyAt[featureIndex] <= world.timeMs) {
          const roll = driver.random();
          const leading = world.order[0] === driver;
          driver.item = leading ? items[1 + Math.floor(roll * 3)] : items[Math.floor(roll * items.length)];
          driver.nextItemAt = world.timeMs + 500 + driver.random() * 2300;
          world.pickupReadyAt[featureIndex] = world.timeMs + 1150;
          note(driver, `Recogiste ${kartItemLabels[driver.item].toLowerCase()}`, world.timeMs);
        }
      }
      for (let index = world.traps.length - 1; index >= 0; index--) {
        const trap = world.traps[index];
        const crossing = lap * track.length + wrapKartDistance(trap.distance, track.length);
        if (driver.number !== trap.owner && previous < crossing && driver.distance >= crossing && Math.abs(driver.lane - trap.lane) < 1.45 && driver.air < .42) {
          spillKart(world, driver, "Derrapaste en un charco");
          world.traps.splice(index, 1);
        }
      }
      const finish = track.length * world.laps;
      if (driver.distance >= finish) {
        driver.endedAt = world.timeMs - dt * 1000 * (driver.distance - finish) / (driver.distance - previous);
        driver.distance = finish;
        driver.speed = 0;
      }
    }
  }

  // Check nearby cars along the course when they occupy the same road space.
  if (!world.legacy) kartPackInteractions(world, true);
  else for (let index = 1; index < world.order.length; index++) {
    const front = world.order[index - 1];
    const back = world.order[index];
    if (front.endedAt || back.endedAt || Math.abs(front.distance - back.distance) > 2.12 || Math.abs(front.lane - back.lane) > 1.92
      || front.air > .6 || back.air > .6) continue;
    const side = back.lane >= front.lane ? 1 : -1;
    front.sideSpeed -= side * dt * 15;
    back.sideSpeed += side * dt * 18;
    if (back.speed > front.speed + .5) back.speed -= (back.speed - front.speed) * dt * 5.3;
  }
}

export const rankKarts = (drivers: readonly KartDriver[]) => [...drivers].sort((a, b) =>
  (a.endedAt || Infinity) - (b.endedAt || Infinity) || b.distance - a.distance || a.number - b.number);

export function kartTrackMarks(world: KartWorld): KartTrackMarks {
  let pickupMask = 0;
  for (const [index, feature] of world.track.features.entries()) {
    if (feature.kind === "box" && world.pickupReadyAt[index] > world.timeMs) pickupMask |= 1 << index;
  }
  return { pickupMask, traps: world.traps };
}

export function prepareKartRace(roster: readonly Participant[], mode: DrawMode, seed: string) {
  if (roster.length < 2) throw new Error("Carrera de Karts necesita al menos dos pilotos.");
  const options = kartRaceOptions(seed);
  const track = createKartTrack(options.course, options.variant, kartTrackVersion(seed));
  const world = createKartWorld(track, options.laps, roster, seed);
  for (const driver of world.drivers) if (driver.random() > .80) launchKart(driver);
  const sampleTicks = track.expanded && options.laps * track.length > 4500 ? 5 : 3;
  const frameMs = KART_STEP * 1000 * sampleTicks;
  const frames: KartFrame[] = [];
  function capture() {
    const values = new Float32Array(roster.length * poseSize);
    for (const [index, driver] of world.drivers.entries()) {
      const { distance, lane, sideSpeed, speed, yaw, air, roll, boost, driftCharge, shield, draft, mistake } = driver;
      values.set([distance, lane, sideSpeed, speed, yaw, air, roll, boost, driftCharge, shield, draft, mistake], index * poseSize);
    }
    const marks = kartTrackMarks(world);
    frames.push({ poses: values, pickupMask: marks.pickupMask, traps: marks.traps.map(({ distance, lane }) => ({ distance, lane })) });
  }
  capture();
  const limit = Math.ceil((options.laps * track.length / 8 + 30) / KART_STEP);
  for (let tick = 1; tick <= limit; tick++) {
    stepKartWorld(world);
    const finished = world.drivers.every(driver => driver.endedAt > 0);
    if (tick % sampleTicks === 0 || finished || tick === limit) capture();
    if (finished) break;
  }
  const ranked = rankKarts(world.drivers);
  const selected = mode === "direct" ? ranked[0] : ranked[ranked.length - 1];
  const standings: GameStanding[] = ranked.map((driver, index) => ({ participantId: driver.participant.id,
    position: index + 1, detail: driver.endedAt ? `${(driver.endedAt / 1000).toFixed(2)} s` : `${Math.ceil(track.length * options.laps - driver.distance)} m para meta`,
  }));
  const commitmentId = `KRT-${sha256Hex(JSON.stringify([seed, mode, selected.participant.id, standings])).toUpperCase()}`;
  return { seed, track, laps: options.laps, drivers: world.drivers, ranked, selected, standings, frames, frameMs,
    durationMs: world.timeMs, commitmentId,
  };
}

export type PreparedKartRace = ReturnType<typeof prepareKartRace>;

export function readKartReplay(plan: PreparedKartRace, elapsed: number, poses: KartPose[]): KartTrackMarks {
  // The final sample can fall between regular replay frames.
  const last = plan.frames.length - 1;
  const index = elapsed >= plan.durationMs ? last : clamp(Math.floor(elapsed / plan.frameMs), 0, last);
  const first = plan.frames[index];
  const nextIndex = Math.min(index + 1, last);
  const next = plan.frames[nextIndex];
  const start = index * plan.frameMs;
  const end = nextIndex === last ? plan.durationMs : nextIndex * plan.frameMs;
  const mix = end > start ? clamp((elapsed - start) / (end - start), 0, 1) : 0;
  const sample = (index: number) => first.poses[index] + (next.poses[index] - first.poses[index]) * mix;
  for (let index = 0; index < plan.drivers.length; index++) {
    const offset = index * poseSize;
    const pose = poses[index] ??= {} as KartPose;
    pose.distance = sample(offset);
    pose.lane = sample(offset + 1);
    pose.sideSpeed = sample(offset + 2);
    pose.speed = sample(offset + 3);
    pose.yaw = sample(offset + 4);
    pose.air = sample(offset + 5);
    pose.roll = sample(offset + 6);
    pose.boost = sample(offset + 7);
    pose.driftCharge = sample(offset + 8);
    pose.shield = sample(offset + 9);
    pose.draft = sample(offset + 10);
    pose.mistake = first.poses[offset + 11] as KartMistake;
  }
  poses.length = plan.drivers.length;
  return first;
}
