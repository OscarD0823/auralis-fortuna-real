import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import osmCircuitPoints from "./data/circuitos-osm.json" with { type: "json" };
import historicalCircuitPoints from "./data/circuitos-historicos.json" with { type: "json" };
import { dakarCircuits } from "./dakarCircuits.ts";
import { historicalDakarCircuits } from "./dakarHistory.ts";
import { f1CircuitData } from "./f1CircuitData.ts";
import { motorsportCircuits, referenceCircuits } from "./motorsportCircuits.ts";

type CircuitDefinition = {
  name: string;
  terrain: "city" | "forest" | "dry";
  points: readonly (readonly number[])[];
  note?: string;
  source?: "osm" | "historical";
};
type GeographicCircuitId = keyof typeof osmCircuitPoints | keyof typeof historicalCircuitPoints;
export type CircuitId = keyof typeof f1CircuitData | GeographicCircuitId | keyof typeof referenceCircuits |
  keyof typeof dakarCircuits | keyof typeof historicalDakarCircuits;
export const defaultCircuit: CircuitId = "monaco";
export const f1Circuits = f1CircuitData;

const geographicPoints = { ...osmCircuitPoints, ...historicalCircuitPoints };
const geographicCircuits = {} as Record<GeographicCircuitId, CircuitDefinition>;
for (const id of Object.keys(geographicPoints) as GeographicCircuitId[]) {
  geographicCircuits[id] = {
    ...motorsportCircuits[id],
    points: geographicPoints[id],
    source: Object.prototype.hasOwnProperty.call(osmCircuitPoints, id) ? "osm" : "historical",
  };
}

export const raceCircuits: Record<CircuitId, CircuitDefinition> = {
  ...f1CircuitData, ...geographicCircuits, ...referenceCircuits, ...historicalDakarCircuits, ...dakarCircuits,
};
export const circuitIds = Object.keys(raceCircuits) as CircuitId[];
export const isCircuitId = (value: string): value is CircuitId => Object.prototype.hasOwnProperty.call(raceCircuits, value);

export function raceSeedRandom(seed: string) {
  let value = 2166136261;
  for (const char of seed) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return () => {
    value = (value + 0x6D2B79F5) | 0;
    let bits = Math.imul(value ^ (value >>> 15), value | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

export function deformCircuit(points: readonly [number, number][], seed?: string) {
  if (!seed) return points;
  const random = raceSeedRandom(seed);
  const width = Math.max(...points.map(([x, z]) => Math.hypot(x, z)), 1);
  const stretchX = .84 + random() * .32;
  const stretchZ = .84 + random() * .32;
  const shapeX = .07 + random() * .065;
  const shapeZ = .06 + random() * .085;
  const phaseX = random() * Math.PI * 2;
  const phaseZ = random() * Math.PI * 2;
  // Stretch and bend the entire layout. Nearby sections keep their order through narrow corners.
  return points.map(([x, z]): [number, number] => [
    x * stretchX + Math.sin(z / width * 1.65 + phaseX) * shapeX * width,
    z * stretchZ + Math.sin(x / width * 1.65 + phaseZ) * shapeZ * width,
  ]);
}

function roundTightTurns(outline: readonly [number, number][]): [number, number][] {
  return outline.flatMap((point, index) => {
    const previous = outline[(index + outline.length - 1) % outline.length];
    const next = outline[(index + 1) % outline.length];
    const x = point[0] - previous[0], z = point[1] - previous[1];
    const dx = next[0] - point[0], dz = next[1] - point[1];
    const before = Math.hypot(x, z), after = Math.hypot(dx, dz);
    const heading = (x * dx + z * dz) / (before * after);
    if (heading > -.78 || before < 2.5 || after < 2.5) return [point];

    const retreat = Math.min(before, after) * .35;
    const separation = Math.min(9, retreat * .52);
    const side = x * dz - z * dx < 0 ? -1 : 1;
    const nx = -z / before * side, nz = x / before * side;
    return [
      [point[0] - x / before * retreat - nx * separation, point[1] - z / before * retreat - nz * separation],
      point,
      [point[0] + dx / after * retreat + nx * separation, point[1] + dz / after * retreat + nz * separation],
    ];
  });
}

export function circuitCenterline(id: CircuitId, variant?: string, expanded = false) {
  const source = raceCircuits[id].points.map(([x, z]): [number, number] => [x, z]);
  let controls = source;
  if (expanded) {
    const cleaned: [number, number][] = [];
    for (const point of source) {
      const previous = cleaned[cleaned.length - 1];
      if (!previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) >= 2.5) cleaned.push(point);
    }
    const first = cleaned[0], last = cleaned[cleaned.length - 1];
    if (last && cleaned.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 2.5) cleaned.pop();
    if (cleaned.length >= 3) controls = roundTightTurns(cleaned);
  }
  const outline = deformCircuit(controls, variant);
  const curve = new CatmullRomCurve3(outline.map(([x, z]) => new Vector3(x, 0, z)), true);
  curve.arcLengthDivisions = expanded ? Math.max(2800, outline.length * 14)
    : Object.prototype.hasOwnProperty.call(f1Circuits, id) ? 1600 : Math.max(1600, outline.length * 5);
  return curve;
}

export function circuitOverpass(id: CircuitId, curve: CatmullRomCurve3) {
  if (id !== "suzuka") return undefined;
  const steps = 260;
  const points = curve.getSpacedPoints(steps);
  for (let a = 0; a < steps; a++) {
    const from = points[a], end = points[a + 1];
    const ax = end.x - from.x, az = end.z - from.z;
    for (let b = a + 10; b < steps - (10 - Math.min(a, 10)); b++) {
      const start = points[b], to = points[b + 1];
      const bx = to.x - start.x, bz = to.z - start.z;
      const cross = ax * bz - az * bx;
      if (Math.abs(cross) < .001) continue;
      const dx = start.x - from.x, dz = start.z - from.z;
      const u = (dx * bz - dz * bx) / cross, v = (dx * az - dz * ax) / cross;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return (b + v) / steps;
    }
  }
  return undefined;
}

export function overpassHeight(progress: number, crossing: number | undefined, rise: number) {
  if (crossing === undefined) return 0;
  const distance = Math.abs(progress - crossing);
  return rise * (1 - MathUtils.smoothstep(Math.min(distance, 1 - distance), .009, .034));
}
