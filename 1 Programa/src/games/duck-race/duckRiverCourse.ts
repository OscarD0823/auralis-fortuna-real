import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { usesTerrainRiver, type DuckRacePlan, type DuckRiverLayout } from "./duckRaceEngine.ts";

export interface RiverPoint {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  width: number;
}

const riverGuides: Record<DuckRiverLayout, readonly (readonly [number, number])[]> = {
  backwater: [[-41, 4], [-32, -8], [-17, -16], [-2, -12], [11, 5], [25, 12], [42, 3]],
  meanders: [[-42, 14], [-32, 5], [-25, -10], [-12, -17], [1, -13], [6, -2], [2, 10], [13, 16], [29, 11], [42, -7]],
  narrows: [[-43, -16], [-27, -20], [-8, -21], [13, -20], [33, -17], [42, -10], [31, 0], [12, 0], [-9, -1],
    [-30, 0], [-42, 8], [-37, 16], [-20, 22], [0, 23], [24, 22], [44, 17]],
};

const riverProfiles = {
  backwater: { width: 5.6, slope: 0.8, drop: 1.65, legacy: [52, -17, 92, 9] },
  meanders: { width: 4.4, slope: 1.2, drop: 2.35, legacy: [97, 33, 76, 7] },
  narrows: { width: 3.55, slope: 1.75, drop: 2.8, legacy: [-110, 21, 65, 11] },
};

const tau = Math.PI * 2;

export function createDuckRiverCourse(race: Pick<DuckRacePlan, "layout" | "bend" | "seed" | "features">) {
  const profile = riverProfiles[race.layout];
  const modern = usesTerrainRiver(race.seed);
  const rapids = race.features.filter(feature => feature.kind === "rapid");
  const reflection = race.bend < 0 ? -1 : 1;
  const guide = new CatmullRomCurve3(riverGuides[race.layout].map(([x, z], index) => new Vector3(
    x + Math.sin(index * 2.18) * race.bend * 8.5,
    0,
    (z + Math.cos(index * 1.47) * race.bend * 9.5) * reflection,
  )));
  guide.arcLengthDivisions = 550;
  const totalSteps = 280;
  const points = Array.from({ length: totalSteps + 1 }, (_, index) => {
    const progress = index / totalSteps;
    if (modern) {
      const center = guide.getPointAt(progress);
      const height = rapids.reduce((sum, feature) => sum + profile.drop * (1 - MathUtils.smoothstep(progress, feature.start, feature.end)), 0);
      const width = profile.width * (0.95 + Math.sin(progress * tau * 2 + race.bend) * 0.11 + Math.cos(progress * tau * 3.1) * 0.09);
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
  const samples: RiverPoint[] = points.map((point, index) => {
    const before = points[Math.max(0, index - 1)];
    const after = points[Math.min(totalSteps, index + 1)];
    const distance = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    const tx = (after.x - before.x) / distance;
    const tz = (after.z - before.z) / distance;
    return { ...point, tx, tz, nx: -tz, nz: tx };
  });
  const length = samples.slice(1).reduce((distance, point, index) => {
    const previous = samples[index];
    return distance + Math.hypot(point.x - previous.x, point.y - previous.y, point.z - previous.z);
  }, 0);

  const at = (progress: number, lane = 0): RiverPoint => {
    const parameter = MathUtils.clamp(progress, 0, 1) * totalSteps;
    const whole = Math.floor(parameter);
    const first = samples[whole];
    const second = samples[Math.min(totalSteps, whole + 1)];
    const mix = parameter - whole;
    const tx = MathUtils.lerp(first.tx, second.tx, mix);
    const tz = MathUtils.lerp(first.tz, second.tz, mix);
    const outside = progress < 0 ? -progress / .041 : progress > 1 ? (progress - 1) / .029 : 0;
    const width = MathUtils.lerp(first.width, second.width, mix) * Math.sqrt(Math.max(.006, 1 - outside ** 2));
    const continuation = (progress - MathUtils.clamp(progress, 0, 1)) * length;
    return {
      x: MathUtils.lerp(first.x, second.x, mix) + continuation * tx - lane * tz * width,
      y: MathUtils.lerp(first.y, second.y, mix),
      z: MathUtils.lerp(first.z, second.z, mix) + continuation * tz + lane * tx * width,
      tx, tz, nx: -tz, nz: tx, width,
    };
  };

  return { at, samples, length, drop: samples[0].y - samples[totalSteps].y };
}

export type DuckRiverCourse = ReturnType<typeof createDuckRiverCourse>;
