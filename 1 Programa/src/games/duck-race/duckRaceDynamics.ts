import type { Participant } from "../../core/types.ts";
import { raceSeedRandom } from "../../shared/racing/circuits.ts";
import { slipstreamStrength, type RaceLaps } from "../../shared/racing/raceView.ts";
import { duckHazardProgress, DUCK_INJURY_SPEED, isDuckWaterway, type DuckIncidentKind, type DuckRiverArm,
  type DuckRiverFeature, type DuckRiverFork, type DuckSwimmer } from "./duckRaceEngine.ts";
import type { DuckRiverCourse } from "./duckRiverCourse.ts";

const stepMs = 90;
const step = stepMs / 1000;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

interface Racer extends DuckSwimmer {
  progress: number;
  lane: number;
  sideSpeed: number;
  base: number;
  speed: number;
  phase: number;
  startAt: number;
  forksPassed: number;
  route: DuckRiverArm[];
  slot: number;
  lap: number;
  arm?: DuckRiverArm;
  draft: number;
  shove: number;
  pressure: number;
  bankAt: number;
  bumpAt: number;
  draftAt: number;
  slowedUntil: number;
  flowId?: string;
  random: () => number;
}

function event(racer: Racer, kind: DuckIncidentKind, at: number, featureId: string = kind) {
  racer.incidents.push({ kind, featureId, at, progress: racer.progress, lane: racer.lane,
    ...(racer.arm ? { arm: racer.arm.id } : {}) });
}

export function simulateDuckField(participants: readonly Participant[], features: readonly DuckRiverFeature[],
  forks: readonly DuckRiverFork[], course: DuckRiverCourse, seed: string, escapeId?: string, laps: RaceLaps = 1, mistakes = false): DuckSwimmer[] {
  const grid = participants.map(person => ({ person, draw: raceSeedRandom(`${seed}:lineup:${person.id}`)() }))
    .sort((a, b) => a.draw - b.draw).map(entry => entry.person.id);
  const lanes = Math.min(14, participants.length, Math.max(4, Math.floor(course.at(0).width * 1.42)));
  const swimmers = participants.map((participant, index): Racer => {
    const random = raceSeedRandom(`${seed}:pace:${participant.id}`);
    const slot = grid.indexOf(participant.id);
    return { participant, number: index + 1, moves: [], incidents: [], endMs: 0, caught: false, injured: false,
      progress: 0, lane: ((slot % lanes + .5) / lanes - .5) * 1.48, sideSpeed: 0,
      base: 5.15 + random() * 1.23, speed: 2.9, phase: random() * 6.28,
      startAt: random() * 270 + Math.floor(slot / lanes) * 176, forksPassed: 0,
      route: forks.map(fork => fork.arms[Math.floor(random() * fork.arms.length)]),
      slot, lap: 0, draft: 0, shove: 0, pressure: 0, bankAt: -Infinity, bumpAt: -Infinity, draftAt: -Infinity, slowedUntil: 0, random };
  });
  const limit = Math.ceil((laps * course.longestDistance / 1.35 + 24) / step);
  const compactReplay = seed.startsWith("dr8-") && laps * course.longestDistance >= 1400;
  const errorPoints = [.12, .30, .49, .68, .86];
  for (let tick = 0; tick < limit; tick++) {
    const time = tick * stepMs;
    if (swimmers.every(swimmer => swimmer.endMs > 0)) break;
    const active = swimmers.filter(swimmer => !swimmer.endMs && time >= swimmer.startAt);
    for (const racer of active) {
      racer.draft = racer.shove = racer.pressure = 0;
      let fork = forks[racer.forksPassed];
      if (fork && racer.arm && racer.progress >= fork.end - 1e-7) {
        racer.lane = racer.arm.center + racer.lane / fork.arms.length;
        racer.arm = undefined;
        racer.forksPassed++;
        fork = forks[racer.forksPassed];
      }
      if (fork && !racer.arm && racer.progress >= fork.start - 1e-7) {
        racer.arm = racer.route[racer.forksPassed];
        racer.lane = clamp((racer.lane - racer.arm.center) * fork.arms.length, -.84, .84);
      }
    }
    active.sort((a, b) => a.progress - b.progress || a.slot - b.slot);
    const positions = active.map(racer => course.at(racer.progress, racer.lane, racer.arm?.id));
    for (let index = 0; index < active.length; index++) {
      const racer = active[index];
      const point = positions[index];
      for (let otherIndex = index + 1; otherIndex < active.length; otherIndex++) {
        const other = active[otherIndex];
        if ((other.progress - racer.progress) * course.length > 6.5) break;
        if (other.arm !== racer.arm) continue;
        const next = positions[otherIndex];
        const x = next.x - point.x, z = next.z - point.z;
        const gap = x * point.tx + z * point.tz;
        const side = x * point.nx + z * point.nz;
        const size = clamp(course.shortestDistance / 220, .57, 1);
        if (point.tx * next.tx + point.tz * next.tz > .82) {
          racer.draft = Math.max(racer.draft, slipstreamStrength(gap, side, 1.08 * size, 4.5 * size, .93 * size));
        }
        const separation = Math.hypot(gap / (1.16 * size), side / (.70 * size));
        if (separation >= 1) continue;
        const impact = 1 - separation;
        const direction = side < 0 ? -1 : 1;
        racer.shove -= direction * impact;
        other.shove += direction * impact;
        racer.pressure = Math.max(racer.pressure, impact);
        other.pressure = Math.max(other.pressure, impact * .46);
      }
    }
    for (const [index, racer] of active.entries()) {
      const point = positions[index];
      const list = racer.arm?.features ?? features;
      const current = list.find(feature => isDuckWaterway(feature) && racer.progress >= feature.start && racer.progress < feature.end);
      const flow = current && isDuckWaterway(current) ? current : undefined;
      const inFastLane = flow ? racer.lane * flow.fastSide >= 0 : false;
      const currentPace = !flow ? 1 : flow.kind === "rapid" ? inFastLane ? 1.65 : 1.28 : inFastLane ? 1.45 : .62;
      if (flow && flow.id !== racer.flowId) event(racer, flow.kind === "rapid" ? "rapid" : inFastLane ? "fast" : "slow", time, flow.id);
      racer.flowId = flow?.id;
      if (racer.draft > .24 && time - racer.draftAt > 1_750) {
        racer.draftAt = time;
        event(racer, "draft", time);
      }
      if (racer.pressure > .17 && time - racer.bumpAt > 1_050) {
        racer.bumpAt = time;
        event(racer, "bump", time);
      }
      let goal = Math.sin(racer.progress * 29 + racer.phase) * .76;
      if (flow) goal = goal * .57 + flow.fastSide * (inFastLane ? .67 : .18);
      const fork = forks[racer.forksPassed];
      if (fork && !racer.arm && fork.start - racer.progress < .055) {
        goal = racer.route[racer.forksPassed].center + goal / fork.arms.length;
      }
      const start = racer.progress, entryLane = racer.lane;
      racer.sideSpeed += ((goal - racer.lane) * 3.9 - racer.sideSpeed * 2.7 + racer.shove * 7.5) * step;
      racer.lane += racer.sideSpeed * step;
      const bank = clamp(1 - .35 / point.width, .48, .91);
      if (Math.abs(racer.lane) > bank) {
        racer.lane = Math.sign(racer.lane) * bank;
        const hit = Math.abs(racer.sideSpeed);
        racer.sideSpeed *= -.40;
        if (hit > .17 && time - racer.bankAt > 950) {
          racer.bankAt = time;
          racer.slowedUntil = Math.max(racer.slowedUntil, time + 650);
          event(racer, "bank", time);
        }
      }
      const traction = (racer.injured ? DUCK_INJURY_SPEED : 1) * (time < racer.slowedUntil ? .65 : 1) * (1 - racer.pressure * .36);
      const thrust = racer.base * currentPace * (racer.arm?.pace ?? 1) * traction;
      racer.speed = clamp(racer.speed + (thrust - racer.speed * (1 - .16 * racer.draft)) * step * 2.2, 1.35, 11.6);
      const edge = fork ? racer.arm ? fork.end : fork.start : 1;
      const previous = Math.max(racer.arm && fork ? fork.start : 0, start - .0015);
      const ahead = Math.min(edge, start + .0028);
      const metric = course.distanceBetween(previous, ahead, racer.arm?.id) / Math.max(.00001, ahead - previous);
      racer.progress = Math.min(edge, start + racer.speed * step / Math.max(1, metric));
      if (mistakes && errorPoints.some(marker => start < marker && racer.progress >= marker)
        && racer.random() < .13 + racer.pressure * .12) {
        const next = course.at(Math.min(edge, racer.progress + .013), racer.lane, racer.arm?.id);
        const turn = point.tx * next.tz - point.tz * next.tx;
        if (Math.abs(turn) > .12 || flow) {
          racer.sideSpeed -= (Math.sign(turn) || flow?.fastSide || 1) * .93;
          racer.slowedUntil = Math.max(racer.slowedUntil, time + 950);
          event(racer, "missedLine", time + stepMs);
        } else {
          racer.speed *= .69;
          racer.slowedUntil = Math.max(racer.slowedUntil, time + 540);
          event(racer, "badStroke", time + stepMs);
        }
      }
      for (const feature of list) {
        if (isDuckWaterway(feature)) continue;
        const crossing = duckHazardProgress(feature);
        if (start >= crossing || racer.progress < crossing || Math.abs(racer.lane - feature.lane) > feature.reach + .13) continue;
        if (feature.kind === "crocodile") {
          const caught = racer.random() < .32 && racer.participant.id !== escapeId;
          if (caught) {
            racer.caught = true;
            racer.progress = crossing;
            racer.endMs = time + stepMs;
            event(racer, "caught", racer.endMs, feature.id);
            break;
          }
          racer.injured = true;
          event(racer, "injured", time + stepMs, feature.id);
        } else event(racer, feature.kind, time + stepMs, feature.id);
        racer.speed *= feature.kind === "log" ? .53 : feature.kind === "eddy" ? .47 : .70;
        racer.slowedUntil = time + (feature.kind === "eddy" ? 1_360 : 890);
        racer.sideSpeed += (racer.lane < feature.lane ? -1 : 1) * .87;
      }
      const crossed = racer.progress >= 1;
      const endMs = crossed ? time + stepMs * clamp((1 - start) * metric / (racer.speed * step), .05, 1) : time + stepMs;
      if (crossed && racer.lap + 1 >= laps) racer.endMs = endMs;
      const previousMove = compactReplay ? racer.moves[racer.moves.length - 1] : undefined;
      const arm = racer.arm?.id;
      const lap = laps > 1 ? racer.lap : undefined;
      if (previousMove && !crossed && previousMove.endMs === time && time - previousMove.startMs < stepMs * 3
        && previousMove.lap === lap && previousMove.arm === arm && (racer.incidents[racer.incidents.length - 1]?.at ?? -1) < time) {
        previousMove.endMs = endMs;
        previousMove.end = racer.progress;
        previousMove.exitLane = racer.lane;
        previousMove.draft = racer.draft;
      } else {
        racer.moves.push({ startMs: time, endMs, start, end: racer.progress, entryLane, exitLane: racer.lane,
          draft: racer.draft, ...(lap === undefined ? {} : { lap }), ...(arm ? { arm } : {}) });
      }
      if (crossed && !racer.endMs) {
        racer.lap++;
        racer.progress = 0;
        racer.forksPassed = 0;
        racer.arm = undefined;
        racer.flowId = undefined;
      }
    }
  }
  return swimmers.map(({ participant, number, moves, incidents, endMs, caught, injured }) => ({
    participant, number, moves, incidents, endMs: endMs || limit * stepMs, caught, injured,
  }));
}
