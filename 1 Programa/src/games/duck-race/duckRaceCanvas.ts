import {
  duckHazardProgress, duckSwimmerPosition, duckSwimmerStatus, getDuckRiverFeatures, isDuckWaterway, usesTerrainRiver,
  type DuckCurrent, type DuckHazard, type DuckIncident, type DuckRacePlan, type DuckSwimmer,
} from "./duckRaceEngine";
import { createDuckRiverCourse, type DuckRiverCourse } from "./duckRiverCourse";
import { riverPalettes } from "./duckRiverScenery";
import { duckLook } from "./duckLooks";
import { broadcastShot, type RaceView } from "../../shared/racing/raceView";

export const DUCK_RIVER_WIDTH = 1120;
export const DUCK_RIVER_HEIGHT = 560;

const tau = Math.PI * 2;
const fraction = (value: number) => value - Math.floor(value);
const noise = (index: number, salt = 0) => fraction(Math.sin(index * 79.71 + salt * 24.59) * 34781.141);

const riverCurves = {
  meanders: { main: 97, side: 33, width: 76, variation: 7 },
  narrows: { main: -110, side: 21, width: 65, variation: 11 },
  backwater: { main: 52, side: -17, width: 92, variation: 9 },
};

const projectedCourses = new WeakMap<DuckRacePlan, { course: DuckRiverCourse; x: number; z: number; scale: number; width: number; height: number }>();

const projectedCourse = (race: DuckRacePlan) => {
  const cached = projectedCourses.get(race);
  if (cached) return cached;
  const course = createDuckRiverCourse(race);
  const west = Math.min(...course.waterSamples.map(sample => sample.x - sample.width));
  const east = Math.max(...course.waterSamples.map(sample => sample.x + sample.width));
  const north = Math.min(...course.waterSamples.map(sample => sample.z - sample.width));
  const south = Math.max(...course.waterSamples.map(sample => sample.z + sample.width));
  const scale = Math.min(964 / (east - west), 435 / (south - north));
  const map = { course, x: (west + east) / 2, z: (north + south) / 2, scale,
    width: (east - west) * scale, height: (south - north) * scale };
  projectedCourses.set(race, map);
  return map;
};

const riverPoint = (race: DuckRacePlan, progress: number, lane = 0, arm?: string) => {
  if (usesTerrainRiver(race.seed)) {
    const map = projectedCourse(race);
    const point = map.course.at(progress, lane, arm);
    return { x: 560 + (point.x - map.x) * map.scale, y: 280 + (point.z - map.z) * map.scale,
      angle: Math.atan2(point.tz, point.tx), halfWidth: point.width * map.scale };
  }
  const shape = race.layout === "delta" || race.layout === "gorge" ? riverCurves.meanders : riverCurves[race.layout];
  const phase = tau * (progress - 0.07);
  const bend = tau * (progress * 2 + 0.12 + race.bend);
  const slope = Math.atan2(tau * (shape.main * Math.cos(phase) + 2 * shape.side * Math.cos(bend)), 922);
  const halfWidth = shape.width + shape.variation * Math.cos(progress * tau * 2 + race.bend) + 4 * Math.sin(progress * tau * 3);
  return {
    x: 96 + progress * 922 - Math.sin(slope) * lane * halfWidth,
    y: 275 + shape.main * Math.sin(phase) + shape.side * Math.sin(bend) + Math.cos(slope) * lane * halfWidth,
    angle: slope,
    halfWidth,
  };
};

const channel = (race: DuckRacePlan, start: number, end: number, low: number, high: number, steps: number, arm?: string) => {
  const path = new Path2D();
  for (let index = 0; index <= steps; index += 1) {
    const { x, y } = riverPoint(race, start + (end - start) * index / steps, low, arm);
    if (index === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  for (let index = steps; index >= 0; index -= 1) {
    const { x, y } = riverPoint(race, start + (end - start) * index / steps, high, arm);
    path.lineTo(x, y);
  }
  path.closePath();
  return path;
};

const network = (race: DuckRacePlan, low: number, high: number) => {
  if (!race.forks && !race.circuit) return channel(race, -.14, 1.14, low, high, 112);
  const path = new Path2D();
  const { course } = projectedCourse(race);
  const steps = race.circuit ? course.samples.length - 1 : 156;
  for (const { start, end, arm } of course.channels) {
    path.addPath(channel(race, start, end, low, high, Math.ceil((end - start) * steps), arm));
  }
  return path;
};

const ellipse = (context: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, angle = 0) => {
  context.fillStyle = color;
  context.beginPath();
  context.ellipse(x, y, rx, ry, angle, 0, tau);
  context.fill();
};

const stroke = (context: CanvasRenderingContext2D, points: readonly [number, number][], color: string, width = 1) => {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.stroke();
};

const drawReeds = (context: CanvasRenderingContext2D, x: number, y: number, index: number) => {
  const height = 8 + noise(index, 18) * 14;
  ellipse(context, x + 2, y + 2, height * 0.48, 4, "#26372c39", 0.3);
  for (let blade = -2; blade <= 2; blade += 1) {
    const lean = blade * (3 + noise(index, blade) * 2);
    const length = height - Math.abs(blade) * 2;
    context.fillStyle = blade % 2 ? "#7d8960" : "#4e684d";
    context.beginPath();
    context.moveTo(x - 2, y);
    context.quadraticCurveTo(x + lean * 0.18, y - length * 0.66, x + lean + 2, y - length);
    context.quadraticCurveTo(x + lean * 0.56, y - length * 0.32, x + 2, y);
    context.fill();
  }
};

const drawTree = (context: CanvasRenderingContext2D, x: number, y: number, size: number, index: number) => {
  ellipse(context, x + size * 0.42, y + size * 0.35, size * 1.15, size * 0.64, "#1c312c50", 0.3);
  const leaves = ["#435d49", "#556d4b", "#5c7655", "#778458", "#657b52", "#435c4b"];
  for (let crown = 0; crown < leaves.length; crown += 1) {
    const angle = crown * tau / leaves.length + index;
    const ring = size * (0.25 + noise(index, crown) * 0.38);
    ellipse(context, x + Math.cos(angle) * ring, y + Math.sin(angle) * ring, size * 0.55, size * 0.48, leaves[crown], angle);
  }
  for (let fleck = 0; fleck < 22; fleck += 1) {
    const angle = noise(index, fleck + 32) * tau;
    const spread = noise(index, fleck) * size * 0.78;
    ellipse(context, x + Math.cos(angle) * spread, y + Math.sin(angle) * spread, size * 0.07, size * 0.044, fleck % 2 ? "#d3ce7f36" : "#182c243b", angle);
  }
};

const drawBuoy = (context: CanvasRenderingContext2D, race: DuckRacePlan, progress: number, finish: boolean) => {
  const point = riverPoint(race, progress);
  context.save();
  context.translate(point.x, point.y);
  context.rotate(point.angle);
  const width = point.halfWidth * 1.74;
  if (finish) {
    const tile = width / 12;
    for (let row = 0; row < 2; row += 1) {
      for (let column = 0; column < 12; column += 1) {
        context.fillStyle = (row + column) % 2 ? "#173639" : "#fff0c9";
        context.fillRect(row * 7 - 7, column * tile - width / 2, 7.25, tile + 0.25);
      }
    }
  } else {
    stroke(context, [[0, -width / 2], [0, width / 2]], "#f1e4b2ae", 1.7);
    for (let index = 0; index < 7; index += 1) ellipse(context, 0, width * (index / 6 - 0.5), 3.4, 3.4, "#eee0ad");
  }
  context.restore();
};

const drawRaceSign = (context: CanvasRenderingContext2D, race: DuckRacePlan, progress: 0 | 1, scale: number, closed = false) => {
  const sign = riverPoint(race, progress, -1.21);
  const width = (closed ? 91 : 62) * scale;
  const x = Math.max(width / 2 + 8, Math.min(DUCK_RIVER_WIDTH - width / 2 - 8, sign.x));
  const y = Math.max(12 * scale, Math.min(DUCK_RIVER_HEIGHT - 12 * scale, sign.y));
  context.fillStyle = "#233d34";
  context.beginPath();
  context.roundRect(x - width / 2, y - 11 * scale, width, 22 * scale, 6 * scale);
  context.fill();
  context.fillStyle = "#fff0c9";
  context.font = `700 ${11 * scale}px Montserrat, system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(closed ? "SALIDA / META" : progress === 1 ? "META" : "SALIDA", x, y);
};

const drawCurrent = (context: CanvasRenderingContext2D, race: DuckRacePlan, feature: DuckCurrent) => {
  const first = riverPoint(race, feature.start, 0, feature.arm);
  const last = riverPoint(race, feature.end, 0, feature.arm);
  if (feature.kind === "rapid") {
    const wash = context.createLinearGradient(first.x, first.y, last.x, last.y);
    wash.addColorStop(0, "#e1f0dd00");
    wash.addColorStop(.56, "#c8e0d781");
    wash.addColorStop(1, "#d2f7e500");
    context.fillStyle = wash;
    context.fill(channel(race, feature.start, feature.end, -.98, .98, 22, feature.arm));
    for (let eddy = 2; eddy <= 5; eddy += 1) {
      const p = feature.start + (feature.end - feature.start) * eddy / 7;
      const shore = riverPoint(race, p, -.83);
      const middle = riverPoint(race, p + .004, 0);
      const other = riverPoint(race, p, .83);
      stroke(context, [[shore.x, shore.y], [middle.x, middle.y], [other.x, other.y]], "#dbf1deb8", 2);
    }
    return;
  }
  const side = feature.fastSide;
  const color = context.createLinearGradient(first.x, first.y, last.x, last.y);
  color.addColorStop(0, "#8ce0cb00");
  color.addColorStop(0.19, "#8ce0cb61");
  color.addColorStop(0.8, "#75cabb57");
  color.addColorStop(1, "#75cabb00");
  context.fillStyle = color;
  context.fill(channel(race, feature.start, feature.end, side * 0.03, side * 0.98, 26, feature.arm));
  const eddy = context.createLinearGradient(first.x, first.y, last.x, last.y);
  eddy.addColorStop(0, "#183d4b00");
  eddy.addColorStop(0.22, "#183d4b43");
  eddy.addColorStop(0.78, "#183d4b43");
  eddy.addColorStop(1, "#183d4b00");
  context.fillStyle = eddy;
  const taper = Math.min(.006, (feature.end - feature.start) * .18);
  context.fill(channel(race, feature.start + taper, feature.end - taper, side * -0.07, side * -0.98, 26, feature.arm));
};

const drawStillRiver = (context: CanvasRenderingContext2D, race: DuckRacePlan, waterPath: Path2D) => {
  const { width, height } = context.canvas;
  const palette = riverPalettes[race.layout];
  const colorValue = (color: number) => `#${color.toString(16).padStart(6, "0")}`;
  const terrain = context.createLinearGradient(0, 0, width * 0.72, height);
  terrain.addColorStop(0, race.forks ? colorValue(palette.field) : "#646d4c");
  terrain.addColorStop(0.47, race.forks ? colorValue(palette.earth) : "#a3a47a");
  terrain.addColorStop(1, race.forks ? colorValue(palette.leaves) : "#596e52");
  context.fillStyle = terrain;
  context.fillRect(0, 0, width, height);
  const bankColors = ["#645a44", "#9e9671", "#bfb38a", "#c6ae82", "#7d9a7c"];
  bankColors.forEach((color, index) => {
    const margin = 1.29 - index * 0.063;
    context.fillStyle = color;
    context.fill(network(race, -margin, margin));
  });
  for (let index = 0; index < 1700; index += 1) {
    const x = noise(index, 7) * width;
    const y = noise(index, 8) * height;
    const size = 0.45 + noise(index, 9) * 2.9;
    ellipse(context, x, y, size, size * 0.37, index % 2 ? "#d7d4a329" : "#324c3936", noise(index, 10) * tau);
  }

  const water = context.createLinearGradient(0, 120, width, height * 0.84);
  water.addColorStop(0, "#295f61");
  water.addColorStop(0.42, race.forks ? colorValue(palette.water) : "#377c75");
  water.addColorStop(0.73, race.forks ? colorValue(palette.water) : "#306c6e");
  water.addColorStop(1, "#225c61");
  context.fillStyle = water;
  context.fill(waterPath);
  context.fillStyle = "#91b59345";
  context.fill(network(race, -1, -0.78));
  context.fillStyle = "#adc79539";
  context.fill(network(race, 0.78, 1));
  context.fillStyle = "#183f4729";
  context.fill(network(race, -0.34, 0.37));

  context.save();
  context.clip(waterPath);
  for (const feature of getDuckRiverFeatures(race)) if (isDuckWaterway(feature)) drawCurrent(context, race, feature);
  context.restore();
  const course = race.forks || race.circuit ? projectedCourse(race).course : undefined;
  for (let index = 0; index < (course ? 245 : 137); index += 1) {
    const progress = noise(index, 11) * 1.24 - 0.12;
    const side = index % 2 ? -1 : 1;
    const border = 0.9 + noise(index, 12) * 0.32;
    const { x, y, angle } = riverPoint(race, progress, side * border, course?.armAt(progress, noise(index, 16)));
    if (course && context.isPointInPath(waterPath, x, y)) continue;
    ellipse(context, x, y, 1.9 + noise(index, 13) * 5.1, 1.1 + noise(index, 14) * 1.9, index % 3 ? "#8a8a70" : "#c4b38e", angle);
    if (index % 3 === 0 && progress > 0.035 && progress < 0.96) drawReeds(context, x, y, index);
  }
  const trees = course ? 105 : 33;
  for (let index = 0; index < trees; index += 1) {
    const progress = (index + 0.2) / trees + noise(index, 15) * 0.023;
    const side = index % 2 ? 1 : -1;
    const arm = course?.armAt(progress, noise(index, 26));
    const size = (arm ? 9 : 14) + noise(index, 17) * (arm ? 13 : 24);
    const center = riverPoint(race, progress, 0, arm);
    const offset = side * (center.halfWidth * (1.6 + noise(index, 16) * .76) + (course ? size * 1.24 : 0));
    const x = center.x - Math.sin(center.angle) * offset;
    const y = center.y + Math.cos(center.angle) * offset;
    if (course) {
      context.lineWidth = size * 2.4;
      if (context.isPointInPath(waterPath, x, y) || context.isPointInStroke(waterPath, x, y)) continue;
    }
    drawTree(context, x, y, size, index);
  }
  drawBuoy(context, race, 0, false);
  drawBuoy(context, race, 1, true);
  if (usesTerrainRiver(race.seed)) {
    const bridge = riverPoint(race, race.forks ? race.forks[0].end * .52 + race.forks[1].start * .48 : race.layout === "narrows" ? .593 : .704);
    context.save();
    context.translate(bridge.x, bridge.y);
    context.rotate(bridge.angle);
    const span = bridge.halfWidth * 1.19;
    context.fillStyle = "#192e2b60";
    context.fillRect(-7, -span + 4, 21, span * 2);
    context.fillStyle = "#73563c";
    context.fillRect(-8, -span, 16, span * 2);
    for (let offset = -span; offset < span; offset += 4) stroke(context, [[-7, offset], [7, offset]], "#ba946994", 1.3);
    for (const side of [-1, 1]) stroke(context, [[side * 8, -span], [side * 8, span]], "#d0aa79", 2.1);
    context.restore();
  }
};

const drawLog = (context: CanvasRenderingContext2D, span: number) => {
  context.rotate(-0.34);
  ellipse(context, 4, 3, 14, span, "#142e2e73", 0.06);
  const bark = context.createLinearGradient(-10, 0, 10, 0);
  bark.addColorStop(0, "#4d3729"); bark.addColorStop(0.44, "#97724e"); bark.addColorStop(1, "#574331");
  context.fillStyle = bark;
  context.beginPath();
  context.roundRect(-10, -span, 20, span * 2, 5);
  context.fill();
  for (let stripe = -3; stripe <= 3; stripe += 1) {
    stroke(context, [[stripe * 2.3, -span + 5], [stripe * 2.3 - 2, -span * 0.25], [stripe * 2.3 + 1, span * 0.4], [stripe * 2.3, span - 2]], stripe % 2 ? "#c09a695f" : "#443427a3");
  }
  ellipse(context, 0, span - 1, 9.4, 4.2, "#c4a371");
  ellipse(context, 0, span - 1, 5.4, 2.6, "#8e6640");
  ellipse(context, 0, span - 1, 3.9, 1.5, "#c9a579");
};

const drawRock = (context: CanvasRenderingContext2D, span: number) => {
  const rock = new Path2D("M -16,-8 L -8,-18 L 7,-17 L 17,-7 L 14,11 L 2,18 L -13,12 Z");
  context.scale(1.05, span / 17);
  ellipse(context, 4, 4, 17, 19, "#142e2e73", 0.1);
  const slate = context.createLinearGradient(-16, -16, 15, 15);
  slate.addColorStop(0, "#b7b7a0"); slate.addColorStop(0.5, "#848d86"); slate.addColorStop(1, "#525e5b");
  context.fillStyle = slate;
  context.fill(rock);
  stroke(context, [[-15, -7], [-5, -10], [3, -5], [14, -6]], "#e0dac0b3", 1.2);
  stroke(context, [[-13, 11], [-5, 5], [4, 7], [10, 3]], "#4b5553b3", 1.25);
};

const drawCrocodile = (context: CanvasRenderingContext2D, time: number, attack: number) => {
  context.rotate(Math.PI + Math.sin(time / 500) * 0.038);
  ellipse(context, -2, 3, 38, 12, "#1b3c36a3");
  context.fillStyle = "#334d40";
  context.beginPath();
  context.moveTo(-8, -8);
  context.quadraticCurveTo(-31, -9, -46, -16 + Math.sin(time / 280) * 4);
  context.quadraticCurveTo(-35, 3, -8, 8);
  context.fill();
  for (const side of [-1, 1]) {
    stroke(context, [[-12, side * 4], [-19, side * 12], [-15, side * 15]], "#507052", 4);
    stroke(context, [[8, side * 4], [2, side * 13], [7, side * 15]], "#507052", 4);
  }
  const scales = context.createLinearGradient(0, -10, 0, 11);
  scales.addColorStop(0, "#86915b"); scales.addColorStop(0.49, "#536b45"); scales.addColorStop(1, "#2f513f");
  ellipse(context, -1, 0, 23, 10, "#365649");
  context.fillStyle = scales;
  context.beginPath(); context.ellipse(-2, 0, 23, 8.5, 0, 0, tau); context.fill();
  for (let scute = -4; scute < 4; scute += 1) {
    ellipse(context, scute * 4.6, 0, 2.5, 1.9, scute % 2 ? "#788859" : "#435b3c");
  }
  const gap = 2 + attack * 13;
  context.fillStyle = "#272d2c";
  context.beginPath(); context.moveTo(14, -4); context.lineTo(37, -gap); context.lineTo(37, gap); context.lineTo(14, 4); context.fill();
  for (const side of [-1, 1]) {
    stroke(context, [[14, side * 3], [29, side * (gap * 0.8)], [37, side * gap]], "#718959", 5.3);
    if (attack > 0.2) stroke(context, [[23, side * gap * 0.56], [26, side * gap * 0.39], [31, side * gap * 0.68]], "#ecdbae", 1.2);
    ellipse(context, 13, side * 6, 2.7, 1.9, "#dce1a2");
    ellipse(context, 14, side * 6, 0.8, 1.25, "#17261d");
  }
};

const drawTurtle = (context: CanvasRenderingContext2D, attack: number) => {
  context.rotate(Math.PI - attack * 0.26);
  ellipse(context, 0, 3, 22, 16, "#183a3569");
  for (const side of [-1, 1]) {
    ellipse(context, 5, side * 11, 7, 3.4, "#72845b", side * -0.59);
    ellipse(context, -7, side * 10, 5, 2.5, "#5e785a", side * 0.72);
  }
  ellipse(context, 14 + attack * 3, 0, 7, 4.7, "#8d9768");
  ellipse(context, 17 + attack * 3, -2, 0.95, 1.05, "#243832");
  ellipse(context, 17 + attack * 3, 2, 0.95, 1.05, "#243832");
  ellipse(context, -1, 0, 15.4, 11.8, "#443e2d");
  ellipse(context, -1.5, -0.8, 13.7, 10.1, "#88764b");
  ellipse(context, -2, -0.8, 6.3, 4.8, "#ab925b");
  stroke(context, [[-13, -5], [-7, -2], [-6, 3], [-10, 7]], "#534c37b8", 1.1);
  stroke(context, [[1, -10], [2, -5], [6, -1], [3, 5], [4, 9]], "#534c37b8", 1.1);
  stroke(context, [[6, -1], [12, -2]], "#534c37b8", 1.1);
};

const drawHazard = (context: CanvasRenderingContext2D, race: DuckRacePlan, feature: DuckHazard, elapsed: number, incident?: DuckIncident) => {
  const relativeTime = incident ? elapsed - incident.at : -250;
  const lunge = Math.max(0, relativeTime < 0 ? 1 + relativeTime / 250 : 1 - relativeTime / 550) ** 1.4;
  const offset = feature.kind === "crocodile" ? (race.forks ? .015 - .007 * lunge : .045 - .012 * lunge)
    : feature.kind === "turtle" ? (race.forks ? .006 : .018) : 0;
  const animalOffset = race.distanceMeters ? offset * 220 / projectedCourse(race).course.length : offset;
  const center = riverPoint(race, duckHazardProgress(feature) + animalOffset,
    feature.lane + ((incident?.lane ?? feature.lane) - feature.lane) * lunge, feature.arm);
  context.save();
  context.translate(center.x, center.y);
  context.rotate(center.angle);
  if (feature.kind === "log") drawLog(context, center.halfWidth * feature.reach);
  else if (feature.kind === "rock") drawRock(context, center.halfWidth * feature.reach);
  else if (feature.kind === "turtle") {
    if (race.forks) context.scale(.67, .67);
    drawTurtle(context, lunge);
  }
  else if (feature.kind === "eddy") {
    context.rotate(-elapsed / 240);
    const span = center.halfWidth * feature.reach;
    ellipse(context, 0, 0, span, span, "#194c6177");
    for (let turn = 0; turn < 3; turn += 1) {
      const spiral: [number, number][] = Array.from({ length: 42 }, (_, index) => {
        const angle = turn * tau / 3 + index * .148;
        const radius = span * (.14 + index / 48);
        return [Math.cos(angle) * radius, Math.sin(angle) * radius];
      });
      stroke(context, spiral, "#c7ece1b0", 1.6);
    }
  }
  else {
    if (race.forks) context.scale(.72, .72);
    drawCrocodile(context, elapsed, lunge);
  }
  context.restore();
};

const drawDuck = (
  context: CanvasRenderingContext2D, race: DuckRacePlan, swimmer: DuckSwimmer, elapsed: number,
  staging: { progress: number; lane: number }, scale: number, labelScale: number, highlighted: boolean, reducedMotion: boolean,
) => {
  const status = duckSwimmerStatus(swimmer, elapsed);
  if (status === "out") return;
  const { progress, lane, speed, arm } = duckSwimmerPosition(swimmer, elapsed);
  const launch = Math.min(1, elapsed / 1_080);
  const blend = launch * launch * (3 - 2 * launch);
  const point = riverPoint(race, staging.progress * (1 - blend) + progress * blend, staging.lane * (1 - blend) + lane * blend, arm);
  const look = duckLook(swimmer.number);
  context.save();
  context.translate(point.x, point.y);
  context.rotate(point.angle + (speed > 0 && !reducedMotion ? Math.sin(elapsed / 95 + swimmer.number) * 0.055 : 0));
  context.scale(scale, scale);
  if (speed > 0) {
    const wake = status === "injured" ? 14 : 11 + speed * 190;
    for (const side of [-1, 1]) stroke(context, [[-9, side * 3], [-wake * 0.67, side * 7], [-wake, side * 10]], "#dfefe5a0", 1.1);
  }
  context.scale(look.length, look.bulk);
  ellipse(context, -2.5, 2.4, 12.4, 8, "#1c454773", 0.03);
  if (highlighted) ellipse(context, 0, 0, 15.8, 12, "#e4c46eac");
  ellipse(context, -10.4, 0, 5.1, 3.3, look.tail);
  const feathers = context.createLinearGradient(0, -8, 0, 8);
  feathers.addColorStop(0, look.wing); feathers.addColorStop(0.48, look.body); feathers.addColorStop(1, look.tail);
  context.fillStyle = feathers;
  context.beginPath(); context.ellipse(-2.5, 0, 11.3, 7.7, 0, 0, tau); context.fill();
  for (const side of [-1, 1]) {
    ellipse(context, -5.4, side * 3.7, 6.7, 2.7, look.wing, -side * .21);
    ellipse(context, -6.0, side * 4.9, 3.3, 1.29, look.feather, -side * .24);
    if (look.id === "mandarin") ellipse(context, -6.0, side * 4.0, 3.25, 1.91, look.feather, -side * .49);
  }
  ellipse(context, 3.4, 0, 4.1, 4.95, look.breast);
  if (look.id === "mallard") ellipse(context, 4.15, 0, 3.05, 4.8, look.trim);
  ellipse(context, 13.3, 0, 3.2, 2.25, look.bill);
  ellipse(context, 7.7, 0, 5.6, 5.0, look.head);
  if (look.id === "tufted") ellipse(context, 3.2, 0, 3.6, 1.65, look.head);
  for (const side of [-1, 1]) {
    if (look.id === "mandarin") ellipse(context, 6.6, side * 2.68, 3.56, 1.2, look.trim, side * .18);
    ellipse(context, 9.0, side * 2.8, 1.05, .99, look.id === "tufted" ? look.trim : "#192422");
  }
  ellipse(context, -1.6, 0, 2.55, 1.89, "#332e27");
  ellipse(context, -1.6, 0, 1.83, 1.28, swimmer.participant.color);
  if (status === "injured") {
    stroke(context, [[-3, -2.5], [-3, 2.5]], "#f4eee1", 2);
    stroke(context, [[-5.5, 0], [-0.5, 0]], "#f4eee1", 2);
  }
  context.restore();
  if (race.swimmers.length <= (labelScale > 1.8 ? 8 : 16) || highlighted) {
    context.font = `700 ${10 * labelScale}px Montserrat, system-ui, sans-serif`;
    context.textBaseline = "middle";
    context.textAlign = "center";
    const labelY = point.y - 8 * scale - 7 * labelScale;
    ellipse(context, point.x, labelY, 8.2 * labelScale, 7.6 * labelScale, "#193a38e6");
    context.fillStyle = "#fff2cd";
    context.fillText(`${swimmer.number}`, point.x, labelY);
  }
};

export function createDuckRiverPainter(race: DuckRacePlan) {
  const waterPath = network(race, -1, 1);
  const map = race.forks || race.circuit ? projectedCourse(race) : undefined;
  const course = map?.course;
  const background = document.createElement("canvas");
  background.width = DUCK_RIVER_WIDTH;
  background.height = DUCK_RIVER_HEIGHT;
  const context = background.getContext("2d");
  if (!context) throw new Error("No se pudo dibujar el río.");
  drawStillRiver(context, race, waterPath);
  const incidents = race.swimmers.flatMap(swimmer => swimmer.incidents)
    .filter(event => event.kind !== "fast" && event.kind !== "slow").sort((a, b) => a.at - b.at);
  const features = getDuckRiverFeatures(race);
  const currents = features.filter(isDuckWaterway);
  const hazards = features.filter((feature): feature is DuckHazard => !isDuckWaterway(feature));
  const columns = Math.min(race.swimmers.length, Math.max(6, Math.ceil(Math.sqrt(race.swimmers.length))));
  const rowSpacing = Math.min(0.025, (race.circuit ? .012 : race.distanceMeters ? .028 : .072) / Math.ceil(race.swimmers.length / columns));
  const swimmers = race.swimmers.map((swimmer, index) => ({ swimmer, staging: {
    progress: (race.distanceMeters ? -.006 : -.014) - Math.floor(index / columns) * rowSpacing,
    lane: (index % columns / (columns - 1) - 0.5) * 1.28,
  } }));

  let focusX = DUCK_RIVER_WIDTH / 2;
  let focusY = DUCK_RIVER_HEIGHT / 2;
  let wasClose = false;
  let lastElapsed = 0;
  return (frame: CanvasRenderingContext2D, elapsed: number, reducedMotion: boolean, highlight?: string, signScale = 1, view: RaceView = "overview") => {
    frame.save();
    const canvasWidth = frame.canvas.width, canvasHeight = frame.canvas.height;
    const viewportScale = Math.min(canvasWidth / (map ? map.width + 94 : DUCK_RIVER_WIDTH),
      canvasHeight / (map ? map.height + 80 : DUCK_RIVER_HEIGHT));
    const visibleWidth = Math.min(DUCK_RIVER_WIDTH, canvasWidth / viewportScale);
    const visibleHeight = Math.min(DUCK_RIVER_HEIGHT, canvasHeight / viewportScale);
    frame.setTransform(1, 0, 0, 1, 0, 0);
    frame.fillStyle = "#465a45";
    frame.fillRect(0, 0, canvasWidth, canvasHeight);
    frame.setTransform(viewportScale, 0, 0, viewportScale,
      (canvasWidth - DUCK_RIVER_WIDTH * viewportScale) / 2, (canvasHeight - DUCK_RIVER_HEIGHT * viewportScale) / 2);
    const shot = view === "broadcast" ? broadcastShot(elapsed, reducedMotion) : undefined;
    const viewScale = shot ? 1.4 * shot.zoom : 2.05;
    const focused = view !== "overview" ? swimmers.find(entry => entry.swimmer.participant.id === highlight) : undefined;
    if (focused) {
      const { progress, lane, arm } = duckSwimmerPosition(focused.swimmer, elapsed);
      const point = riverPoint(race, progress, lane, arm);
      const blend = wasClose && !reducedMotion && elapsed > lastElapsed ? 1 - Math.exp(-(elapsed - lastElapsed) / 145) : 1;
      focusX += (point.x - focusX) * blend;
      focusY += (point.y - focusY) * blend;
      const left = Math.max(0, Math.min(DUCK_RIVER_WIDTH - visibleWidth / viewScale, focusX - visibleWidth / (viewScale * 2)));
      const top = Math.max(0, Math.min(DUCK_RIVER_HEIGHT - visibleHeight / viewScale, focusY - visibleHeight / (viewScale * 2)));
      frame.translate((DUCK_RIVER_WIDTH - visibleWidth) / 2, (DUCK_RIVER_HEIGHT - visibleHeight) / 2);
      frame.scale(viewScale, viewScale);
      frame.translate(-left, -top);
      signScale = Math.max(1, signScale / viewScale);
    }
    wasClose = Boolean(focused);
    lastElapsed = elapsed;
    frame.drawImage(background, 0, 0);
    frame.lineCap = "round";
    frame.save();
    frame.clip(waterPath);
    const time = reducedMotion ? 0 : elapsed;
    for (let index = 0; index < 93; index += 1) {
      const progress = fraction(noise(index, 21) + time / 1000 * (0.012 + noise(index, 22) * 0.013)) * 1.15 - 0.075;
      const lane = (noise(index, 23) - 0.5) * 1.94;
      const { x, y, angle } = riverPoint(race, progress, lane, course?.armAt(progress, noise(index, 31)));
      const length = 3 + noise(index, 24) * 9;
      stroke(frame, [[x, y], [x + Math.cos(angle) * length, y + Math.sin(angle) * length]], index % 3 ? "#c0e4cf4e" : "#243f456e");
    }
    currents.forEach((current, currentIndex) => {
      for (let index = 0; index < 22; index += 1) {
        const fast = index < 13;
        const position = fraction(noise(index, 25 + currentIndex) + time / (fast ? 1150 : 3700));
        const lane = (fast ? current.fastSide : -current.fastSide) * (0.11 + noise(index, 27) * 0.67 + position * 0.12);
        const progress = current.start + (current.end - current.start) * position;
        const { x, y, angle } = riverPoint(race, progress, lane, current.arm);
        const length = fast ? 12 + noise(index, 28) * 9 : 3 + noise(index, 28) * 6;
        frame.globalAlpha = Math.sin(position * Math.PI);
        stroke(frame, [[x, y], [x + Math.cos(angle) * length, y + Math.sin(angle) * length]], fast ? "#edffe2cb" : "#cbe7cb71", fast ? 1.65 : 0.95);
      }
    });
    frame.restore();

    const nearby = incidents.filter(incident => elapsed - incident.at < 790 && incident.at - elapsed < 250);
    hazards.forEach(hazard => drawHazard(frame, race, hazard, time,
      reducedMotion ? undefined : nearby.find(incident => incident.featureId === hazard.id)));
    const scale = race.swimmers.length > 90 ? 0.43 : race.swimmers.length > 35 ? 0.62 : race.swimmers.length > 16 ? 0.78 : Math.min(1.38, 0.85 + signScale * 0.15);
    const labelScale = Math.min(1.95, signScale);
    let followed: typeof swimmers[number] | undefined;
    for (const entry of swimmers) {
      if (entry.swimmer.participant.id === highlight) followed = entry;
      else drawDuck(frame, race, entry.swimmer, elapsed, entry.staging, scale, labelScale, false, reducedMotion);
    }
    if (followed) {
      const { swimmer, staging } = followed;
      if (duckSwimmerStatus(swimmer, elapsed) === "out") {
        const { progress, lane, arm } = duckSwimmerPosition(swimmer, elapsed);
        const point = riverPoint(race, progress, lane, arm);
        ellipse(frame, point.x, point.y, 8.5 * signScale, 8.5 * signScale, "#1f342f");
        frame.font = `700 ${12 * signScale}px system-ui, sans-serif`;
        frame.textAlign = "center";
        frame.textBaseline = "middle";
        frame.fillStyle = "#ffd89a";
        frame.fillText("×", point.x, point.y);
      } else {
        drawDuck(frame, race, swimmer, elapsed, staging, Math.max(scale, 0.79), labelScale, true, reducedMotion);
      }
    }
    drawRaceSign(frame, race, 0, course?.closed ? Math.min(signScale, 1.65) : signScale, course?.closed);
    if (!course?.closed) drawRaceSign(frame, race, 1, signScale);
    for (const incident of reducedMotion ? [] : nearby) {
      const life = (elapsed - incident.at) / 790;
      if (life < 0 || life >= 1) continue;
      const point = riverPoint(race, incident.progress, incident.lane, incident.arm);
      frame.save();
      frame.globalAlpha = (1 - life) * 0.8;
      frame.strokeStyle = incident.kind === "caught" ? "#f5f5dc" : "#d4ede0";
      frame.lineWidth = 1.55;
      frame.beginPath();
      frame.ellipse(point.x, point.y, 7 + life * 20, 3 + life * 12, point.angle, 0, tau);
      frame.stroke();
      frame.restore();
    }
    frame.restore();
  };
}
