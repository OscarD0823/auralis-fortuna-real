import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { taperCircuitEdges } from "../../shared/racing/circuitGeometry.ts";
import { circuitCenterline, circuitOverpass, overpassHeight } from "../../shared/racing/circuits.ts";
import type { DuckRacePlan, DuckRiverLayout } from "./duckRaceEngine.ts";

export interface RiverPoint {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  width: number;
  ground?: number;
}

interface RiverChannel {
  start: number;
  end: number;
  arm?: string;
}

export const legacyDuckDistanceRange = { min: 120, max: 480, initial: 240 } as const;
export const duckDistanceRange = { min: 120, max: 1500, initial: 600 } as const;
export const isDuckDistance = (meters: number, expanded = true) => {
  const range = expanded ? duckDistanceRange : legacyDuckDistanceRange;
  return Number.isInteger(meters) && meters >= range.min && meters <= range.max;
};

function measureChannel(start: number, end: number, sample: (progress: number) => RiverPoint, stepsPerLap = 880) {
  const steps = Math.ceil((end - start) * stepsPerLap);
  const distances = new Float64Array(steps + 1);
  let previous = sample(start);
  for (let index = 1; index <= steps; index += 1) {
    const point = sample(MathUtils.lerp(start, end, index / steps));
    distances[index] = distances[index - 1] + Math.hypot(point.x - previous.x, point.y - previous.y, point.z - previous.z);
    previous = point;
  }
  return {
    length: distances[steps],
    at(progress: number) {
      const index = MathUtils.clamp((progress - start) / (end - start), 0, 1) * steps;
      const lower = Math.floor(index);
      return MathUtils.lerp(distances[lower], distances[Math.min(steps, lower + 1)], index - lower);
    },
  };
}

const riverGuides = {
  backwater: [[-41, 4], [-32, -8], [-17, -16], [-2, -12], [11, 5], [25, 12], [42, 3]],
  meanders: [[-42, 14], [-32, 5], [-25, -10], [-12, -17], [1, -13], [6, -2], [2, 10], [13, 16], [29, 11], [42, -7]],
  narrows: [[-43, -16], [-27, -20], [-8, -21], [13, -20], [33, -17], [42, -10], [31, 0], [12, 0], [-9, -1],
    [-30, 0], [-42, 8], [-37, 16], [-20, 22], [0, 23], [24, 22], [44, 17]],
} as const;

const expandedGuides: Record<DuckRiverLayout, readonly (readonly [number, number])[]> = {
  backwater: [[-83, 10], [-65, -6], [-38, -16], [-10, -8], [15, 9], [44, 19], [69, 9], [86, -9]],
  meanders: [[-94, 35], [-73, 24], [-49, -10], [-22, -26], [4, -18], [25, 8], [53, 21], [92, 1]],
  narrows: [[-92, -32], [-66, -45], [-38, -43], [-10, -29], [13, -1], [44, 18], [72, 18], [92, 4], [98, -24]],
  delta: [[-98, 16], [-75, 5], [-44, -6], [-7, -9], [29, 4], [61, 15], [98, -3]],
  gorge: [[-94, 23], [-68, 39], [-25, 38], [2, 18], [16, -7], [43, -33], [75, -41], [99, -22]],
};

const riverProfiles = {
  backwater: { width: 5.6, slope: 0.8, drop: 1.65, legacy: [52, -17, 92, 9] },
  meanders: { width: 4.4, slope: 1.2, drop: 2.35, legacy: [97, 33, 76, 7] },
  narrows: { width: 3.55, slope: 1.75, drop: 2.8, legacy: [-110, 21, 65, 11] },
  delta: { width: 5.6, slope: .9, drop: 1.8, legacy: [52, -17, 92, 9] },
  gorge: { width: 3.55, slope: 2.2, drop: 3.1, legacy: [-110, 21, 65, 11] },
};

const expandedWidths: Record<DuckRiverLayout, number> = { backwater: 7.7, meanders: 8.2, narrows: 6.7, delta: 9.7, gorge: 7.1 };

const tau = Math.PI * 2;

export function createDuckRiverCourse(race: Pick<DuckRacePlan, "layout" | "bend" | "seed" | "features" | "forks" | "distanceMeters" | "circuit" | "variant" | "laps">) {
  const profile = riverProfiles[race.layout];
  const forks = race.forks ?? [];
  const expanded = forks.length > 0;
  const real = Boolean(race.circuit);
  const expandedCircuit = real && race.seed.startsWith("dr8-");
  const closed = /^dr[78]-/.test(race.seed) && (real || (race.laps ?? 1) > 1);
  const modern = expanded || real || race.seed.startsWith("dr3-");
  const widthFactor = race.distanceMeters ? (legacyDuckDistanceRange.initial / race.distanceMeters) ** .35 : 1;
  const channelWidth = expanded ? expandedWidths[race.layout] * widthFactor : profile.width;
  const rapids = race.features.filter(feature => feature.kind === "rapid");
  const reflection = race.bend < 0 ? -1 : 1;
  const controls = !expanded && race.layout in riverGuides ? riverGuides[race.layout as keyof typeof riverGuides] : expandedGuides[race.layout];
  const lowerBank = Math.max(...controls.map(([, z]) => z)) + 43;
  const first = controls[0], last = controls[controls.length - 1];
  const loop = !real && closed ? [...controls, [last[0] + 24, last[1] + 21], [last[0] * .83, lowerBank],
    [2, lowerBank + 14], [first[0] * .86, lowerBank], [first[0] - 24, first[1] + 24]] : controls;
  const guide = race.circuit ? circuitCenterline(race.circuit, race.variant, expandedCircuit) : new CatmullRomCurve3(loop.map(([x, z], index) => new Vector3(
    x + Math.sin(index * 2.18) * race.bend * 8.5,
    0,
    (z + Math.cos(index * 1.47) * race.bend * 9.5) * reflection,
  )), closed);
  if (!real) guide.arcLengthDivisions = 550;
  const bridge = race.circuit ? circuitOverpass(race.circuit, guide) : undefined;
  const size = race.distanceMeters ?? duckDistanceRange.initial;
  const outlineScale = real ? (expandedCircuit ? size : 244) / guide.getLength() : 1;
  const totalSteps = expandedCircuit ? Math.max(700, Math.ceil(size / .90))
    : real || closed ? 540 : expanded ? 440 : 280;
  const circuitWidth = expandedCircuit ? MathUtils.clamp(2.65 + size * .0019, 2.85, 5.2) : 3.1;
  const points = Array.from({ length: totalSteps + 1 }, (_, index) => {
    const progress = index / totalSteps;
    if (modern) {
      const fraction = real && !closed ? .026 + progress * .942 : progress;
      const center = guide.getPointAt(fraction).multiplyScalar(outlineScale);
      const height = rapids.reduce((sum, feature) => sum + profile.drop * (1 - MathUtils.smoothstep(progress, feature.start, feature.end)), 0);
      const width = channelWidth * (0.95 + Math.sin(progress * tau * 2 + race.bend) * 0.11 + Math.cos(progress * tau * 3.1) * 0.09);
      if (real || closed) {
        const ground = closed ? 1.8 + (1 + Math.sin(progress * tau + .65)) * .58
          : 1.15 + ((1 - progress) * profile.slope + height) * .52;
        return { x: center.x, y: ground + overpassHeight(fraction, bridge, 4.6), ground, z: center.z,
          width: real ? circuitWidth + Math.sin(progress * tau * 3) * .26 : width };
      }
      return { x: center.x, y: 1.15 + (1 - progress) * profile.slope + height, z: center.z, width };
    }
    const [main, side, halfWidth, variation] = profile.legacy;
    const phase = tau * (progress - 0.07);
    const bend = tau * (progress * 2 + 0.12 + race.bend);
    return {
      x: progress * 92.2 - 46.1, y: 1.15 + (1 - progress) * 0.75,
      z: (main * Math.sin(phase) + side * Math.sin(bend)) / 10,
      width: (halfWidth + variation * Math.cos(progress * tau * 2 + race.bend) + 4 * Math.sin(progress * tau * 3)) / 10,
    };
  });
  if (expandedCircuit) points[totalSteps] = { ...points[0] };
  const samples: RiverPoint[] = points.map((point, index) => {
    const before = points[closed ? (index + totalSteps - 1) % totalSteps : Math.max(0, index - 1)];
    const after = points[closed ? (index + 1) % totalSteps : Math.min(totalSteps, index + 1)];
    const distance = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    const tx = (after.x - before.x) / distance;
    const tz = (after.z - before.z) / distance;
    return { ...point, tx, tz, nx: -tz, nz: tx };
  });
  if (expandedCircuit) {
    const widths = taperCircuitEdges(samples.slice(0, -1), 1.24, 2.1);
    samples.forEach((point, index) => { point.width = widths[index % totalSteps]; });
  } else if (real) {
    for (const [index, point] of samples.entries()) {
      for (const [other, sample] of samples.entries()) {
        const gap = Math.abs(other - index);
        if ((closed ? Math.min(gap, totalSteps - gap) : gap) < 19 || Math.abs(point.y - sample.y) > 2.1) continue;
        point.width = Math.min(point.width, Math.max(.85, Math.hypot(sample.x - point.x, sample.z - point.z) * .43));
      }
    }
  }
  const length = samples.slice(1).reduce((distance, point, index) => {
    const previous = samples[index];
    return distance + Math.hypot(point.x - previous.x, point.y - previous.y, point.z - previous.z);
  }, 0);

  const mainAt = (progress: number): RiverPoint => {
    if (closed && (progress < 0 || progress > 1)) progress = (progress % 1 + 1) % 1;
    const parameter = MathUtils.clamp(progress, 0, 1) * totalSteps;
    const whole = Math.floor(parameter);
    const first = samples[whole];
    const second = samples[Math.min(totalSteps, whole + 1)];
    const mix = parameter - whole;
    const tx = MathUtils.lerp(first.tx, second.tx, mix);
    const tz = MathUtils.lerp(first.tz, second.tz, mix);
    const outside = progress < 0 ? -progress / (real ? .018 : .041) : progress > 1 ? (progress - 1) / (real ? .016 : .029) : 0;
    const width = MathUtils.lerp(first.width, second.width, mix) * Math.sqrt(Math.max(.006, 1 - outside ** 2));
    const continuation = (progress - MathUtils.clamp(progress, 0, 1)) * length;
    return {
      x: MathUtils.lerp(first.x, second.x, mix) + continuation * tx,
      y: MathUtils.lerp(first.y, second.y, mix),
      ...(first.ground !== undefined && second.ground !== undefined ? { ground: MathUtils.lerp(first.ground, second.ground, mix) } : {}),
      z: MathUtils.lerp(first.z, second.z, mix) + continuation * tz,
      tx, tz, nx: -tz, nz: tx, width,
    };
  };

  const armsById = new Map(forks.flatMap(fork => {
    const inlet = mainAt(fork.start);
    const outlet = mainAt(fork.end);
    const length = Math.hypot(outlet.x - inlet.x, outlet.z - inlet.z) || 1;
    const axisX = (inlet.z - outlet.z) / length;
    const axisZ = (outlet.x - inlet.x) / length;
    return fork.arms.map(arm => [arm.id, { fork, arm, axisX, axisZ }] as const);
  }));
  const branchCenter = (progress: number, point: RiverPoint, { fork, arm, axisX, axisZ }: NonNullable<ReturnType<typeof armsById.get>>) => {
    const local = MathUtils.clamp((progress - fork.start) / (fork.end - fork.start), 0, 1);
    const opening = Math.sin(Math.PI * local) ** 2;
    // At each join the arms tile the main channel's width, with the same lane coordinates and shore height.
    const wander = Math.sin(tau * local) * opening * fork.spread * (.10 + arm.center * .08);
    const inletOffset = arm.center * point.width;
    // Offset along the fork's own axis to keep the outside arms from folding around tight bends.
    const separation = arm.center * fork.spread * opening + wander;
    return { x: point.x + point.nx * inletOffset + axisX * separation, z: point.z + point.nz * inletOffset + axisZ * separation,
      width: point.width / fork.arms.length * (1 + opening * .08),
    };
  };
  const unscaledAt = (progress: number, lane = 0, armId?: string): RiverPoint => {
    const main = mainAt(progress);
    const branch = armId ? armsById.get(armId) : undefined;
    if (branch) {
      const center = branchCenter(progress, main, branch);
      const before = branchCenter(progress - .0004, mainAt(progress - .0004), branch);
      const after = branchCenter(progress + .0004, mainAt(progress + .0004), branch);
      const distance = Math.hypot(after.x - before.x, after.z - before.z) || 1;
      return { ...main, ...center, tx: (after.x - before.x) / distance, tz: (after.z - before.z) / distance,
        x: center.x + lane * main.nx * center.width, z: center.z + lane * main.nz * center.width,
      };
    }
    return { ...main, x: main.x + lane * main.nx * main.width, z: main.z + lane * main.nz * main.width };
  };

  const mainDistance = measureChannel(0, 1, mainAt, expandedCircuit ? totalSteps : 880);
  const armDistances = new Map<string, ReturnType<typeof measureChannel>>();
  let shortest = mainDistance.length;
  let longest = shortest;
  for (const fork of forks) {
    const before = fork.start - .022;
    const after = fork.end + .022;
    const mainLength = mainDistance.at(after) - mainDistance.at(before);
    const lengths = fork.arms.map(arm => {
      const distance = measureChannel(fork.start, fork.end, progress => unscaledAt(progress, 0, arm.id));
      armDistances.set(arm.id, distance);
      // Count the diagonal approaches so the measured route stays continuous at both junctions.
      const inlet = measureChannel(before, fork.start, progress => unscaledAt(progress, arm.center * MathUtils.smoothstep(progress, before, fork.start)));
      const outlet = measureChannel(fork.end, after, progress => unscaledAt(progress, arm.center * (1 - MathUtils.smoothstep(progress, fork.end, after))));
      return inlet.length + distance.length + outlet.length;
    });
    shortest += Math.min(...lengths) - mainLength;
    longest += Math.max(...lengths) - mainLength;
  }
  // Scale the river and its branches to the shortest continuous route, not the guide passing through the islands.
  const scale = race.distanceMeters ? race.distanceMeters / shortest : 1;
  const scalePoint = (point: RiverPoint): RiverPoint => scale === 1 ? point : {
    ...point, x: point.x * scale, y: point.y * scale, z: point.z * scale, width: point.width * scale,
    ...(point.ground === undefined ? {} : { ground: point.ground * scale }),
  };
  const at = (progress: number, lane = 0, armId?: string) => scalePoint(unscaledAt(progress, lane, armId));
  const distanceBetween = (start: number, end: number, armId?: string) => {
    const distance = (armId ? armDistances.get(armId) : undefined) ?? mainDistance;
    return (distance.at(end) - distance.at(start)) * scale;
  };

  const channels: RiverChannel[] = [];
  let from = closed ? 0 : real ? -.018 : modern ? -.041 : -.14;
  for (const fork of forks) {
    channels.push({ start: from, end: fork.start });
    channels.push(...fork.arms.map(arm => ({ start: fork.start, end: fork.end, arm: arm.id })));
    from = fork.end;
  }
  channels.push({ start: from, end: closed ? 1 : real ? 1.016 : modern ? 1.029 : 1.14 });
  const waterSamples = expanded || real || closed ? channels.flatMap(({ start, end, arm }) => {
    const steps = Math.ceil((end - start) * (expandedCircuit ? totalSteps : real ? 480 : 230));
    return Array.from({ length: steps + 1 }, (_, index) => at(MathUtils.lerp(start, end, index / steps), 0, arm));
  }) : samples;
  const armAt = (progress: number, fraction: number) => {
    const fork = forks.find(item => progress > item.start && progress < item.end);
    return fork?.arms[Math.min(fork.arms.length - 1, Math.floor(fraction * fork.arms.length))].id;
  };
  return {
    at, samples: samples.map(scalePoint), channels, waterSamples, armAt, distanceBetween, closed,
    length: length * scale, shortestDistance: shortest * scale, longestDistance: longest * scale,
    drop: (samples[0].y - samples[totalSteps].y) * scale,
  };
}

export type DuckRiverCourse = ReturnType<typeof createDuckRiverCourse>;
