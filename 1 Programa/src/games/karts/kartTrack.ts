import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { taperCircuitEdges } from "../../shared/racing/circuitGeometry.ts";
import { circuitCenterline, circuitOverpass, deformCircuit, isCircuitId, overpassHeight, raceCircuits, type CircuitId } from "../../shared/racing/circuits.ts";
import type { RaceLaps } from "../../shared/racing/raceView.ts";

export const kartCourses = {
  quarry: "Cantera del Cobre",
  forest: "Puerto del Pinar",
} as const;

export type KartCourseId = CircuitId | keyof typeof kartCourses;
export type KartLaps = RaceLaps;
export interface KartRaceSettings { course: KartCourseId; laps: KartLaps; variant?: string }
export type KartTrackFeature = { kind: "box" | "boost" | "ramp" | "tires"; distance: number; lane: number; width: number };
export interface KartTrackPoint {
  x: number;
  y: number;
  ground: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  curve: number;
  width: number;
}

const guides: Record<keyof typeof kartCourses, readonly (readonly [number, number, number])[]> = {
  quarry: [[-62, 2, -28], [-23, 2, -34], [32, 3, -31], [67, 5, -13], [65, 7, 21], [31, 8, 36],
    [3, 6, 25], [-29, 3, 43], [-62, 2, 36], [-79, 2, 4]],
  forest: [[-65, 4, -32], [-22, 3, -41], [30, 3, -33], [67, 1, -43], [86, 2, -19], [67, 4, 15],
    [23, 8, 19], [1, 11, 42], [-51, 10, 44], [-83, 6, 20]],
};

export const wrapKartDistance = (distance: number, length: number) => ((distance % length) + length) % length;
export const kartCourseName = (id: KartCourseId) => isCircuitId(id) ? raceCircuits[id].name : kartCourses[id];
export const isKartCourse = (value: string): value is KartCourseId => isCircuitId(value) || Object.prototype.hasOwnProperty.call(kartCourses, value);

export type KartTrackVersion = 1 | 2 | 3 | 4;
export function createKartTrack(id: KartCourseId, variant?: string, version: KartTrackVersion = 4) {
  const real = isCircuitId(id);
  const expanded = real && version === 4;
  const terrain = real ? raceCircuits[id].terrain : id === "forest" ? "forest" : "dry";
  const original = real ? [] : guides[id];
  const adjusted = deformCircuit(original.map(([x, , z]) => [x, z]), variant);
  const center = real ? circuitCenterline(id, variant, expanded)
    : new CatmullRomCurve3(adjusted.map(([x, z], index) => new Vector3(x, original[index][1], z)), true);
  if (!real) center.arcLengthDivisions = 800;
  const rawLength = center.getLength();
  const length = expanded ? MathUtils.clamp(Math.round(rawLength * .41), 1320, 3900)
    : real ? MathUtils.clamp(Math.round(rawLength * .21), 720, 2600) : rawLength;
  const halfWidth = expanded ? 6.7 : real ? 6.35 : id === "quarry" ? 9.2 : 8.4;
  const resolution = real ? Math.max(480, Math.ceil(length / (expanded ? 1.35 : 1.6))) : 480;
  const bridge = real ? circuitOverpass(id, center) : undefined;
  const points = Array.from({ length: resolution }, (_, index) => {
    const progress = index / resolution;
    const point = center.getPointAt(progress).multiplyScalar(length / rawLength);
    const elevation = terrain === "forest" ? 5 : terrain === "city" ? 1.6 : 3;
    if (real) point.y = 5 + Math.sin(progress * Math.PI * 4) * elevation;
    return point;
  });
  const tangents = points.map((_, index) => {
    const before = points[(index + resolution - 1) % resolution];
    const after = points[(index + 1) % resolution];
    const length = Math.hypot(after.x - before.x, after.z - before.z);
    return { tx: (after.x - before.x) / Math.max(.001, length), tz: (after.z - before.z) / Math.max(.001, length) };
  });
  const samples: KartTrackPoint[] = points.map((point, index) => {
    const { tx, tz } = tangents[index];
    const next = tangents[(index + 3) % resolution];
    const previous = tangents[(index + resolution - 3) % resolution];
    const curve = Math.atan2(next.tx * previous.tz - next.tz * previous.tx, next.tx * previous.tx + next.tz * previous.tz) / (6 * length / resolution);
    return { x: point.x, y: point.y + overpassHeight(index / resolution, bridge, 7.8), ground: point.y, z: point.z,
      tx, tz, nx: tz, nz: -tx, curve, width: halfWidth };
  });
  if (expanded) {
    const widths = taperCircuitEdges(samples, 1.42, 4.9);
    samples.forEach((point, index) => { point.width = widths[index]; });
  } else if (real) {
    const nonAdjacent = Math.ceil(27 * resolution / length);
    for (const [index, point] of samples.entries()) {
      const turn = Math.abs(point.curve);
      let clearance = turn > .001 ? Math.min(halfWidth, .83 / turn) : halfWidth;
      for (let other = (index + nonAdjacent) % resolution; other !== (index + resolution - nonAdjacent) % resolution; other = (other + 1) % resolution) {
        const sample = samples[other];
        if (Math.abs(sample.y - point.y) > 4.9) continue;
        clearance = Math.min(clearance, Math.hypot(sample.x - point.x, sample.z - point.z) * .43);
      }
      point.width = MathUtils.clamp(clearance, 2.25, halfWidth);
    }
  }
  const widthAt = (progress: number) => samples[Math.floor(progress * resolution)].width;
  const features: KartTrackFeature[] = [
    ...[.14, .42, .75].flatMap(progress => [-.62, 0, .62].map(lane => ({ kind: "box" as const, distance: length * progress, lane: widthAt(progress) * lane, width: 1.9 }))),
    ...[.22, .58, .87].map((progress, index) => ({ kind: "boost" as const, distance: length * progress, lane: widthAt(progress) * (index === 1 ? -.56 : .53), width: 1.6 })),
    ...[.33, .67].map((progress, index) => ({ kind: "ramp" as const, distance: length * progress, lane: widthAt(progress) * (index ? .60 : -.62), width: 1.5 })),
    ...(version === 1 ? [] : [.28, .51, .81].map((progress, index) => ({ kind: "tires" as const, distance: length * progress,
      lane: (widthAt(progress) - .25) * (index % 2 ? -1 : 1), width: .94 }))),
  ];
  function at(distance: number, lane = 0): KartTrackPoint {
    const index = wrapKartDistance(distance, length) / length * resolution;
    const whole = Math.floor(index);
    const mix = index - whole;
    const first = samples[whole % resolution];
    const second = samples[(whole + 1) % resolution];
    const tx = MathUtils.lerp(first.tx, second.tx, mix);
    const tz = MathUtils.lerp(first.tz, second.tz, mix);
    return { x: MathUtils.lerp(first.x, second.x, mix) + tz * lane,
      y: MathUtils.lerp(first.y, second.y, mix), ground: MathUtils.lerp(first.ground, second.ground, mix), z: MathUtils.lerp(first.z, second.z, mix) - tx * lane,
      tx, tz, nx: tz, nz: -tx, curve: MathUtils.lerp(first.curve, second.curve, mix), width: MathUtils.lerp(first.width, second.width, mix) };
  }
  const curvature = (distance: number) => samples[Math.floor(wrapKartDistance(distance, length) * resolution / length) % resolution].curve;
  const bounds = {
    left: Math.min(...samples.map(point => point.x)), right: Math.max(...samples.map(point => point.x)),
    top: Math.min(...samples.map(point => point.z)), bottom: Math.max(...samples.map(point => point.z)),
  };
  return { id, name: kartCourseName(id), real, expanded, terrain, length, halfWidth, samples, features, at, curvature, bounds };
}

export type KartTrack = ReturnType<typeof createKartTrack>;

export function kartStartingGrid(track: KartTrack, racers: number) {
  const gridSpacing = 2.24;
  const columns = Math.min(1 + Math.floor(track.halfWidth * 1.54 / gridSpacing), Math.max(2, Math.ceil(Math.sqrt(racers) / 2)));
  return (slot: number) => {
    const distance = -2 - Math.floor(slot / columns) * 2.92;
    const spacing = Math.min(gridSpacing, track.at(distance).width * 1.54 / (columns - 1));
    return { distance, lane: (slot % columns - (columns - 1) / 2) * spacing };
  };
}
