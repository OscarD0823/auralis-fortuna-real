import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { OrthographicCamera, Vector3 } from "three";
import { circuitGroups, seasonYears } from "../src/shared/racing/circuitGroups.ts";
import { circuitCenterline, circuitIds, circuitOverpass, raceCircuits, type CircuitId } from "../src/shared/racing/circuits.ts";
import { nextCircuitInTour } from "../src/shared/racing/circuitTour.ts";
import { broadcastShot, slipstreamStrength } from "../src/shared/racing/raceView.ts";
import { projectRaceBounds, raceOverviewFrame } from "../src/shared/rendering/raceFraming.ts";
import { createDuckRiverCourse, duckDistanceRange } from "../src/games/duck-race/duckRiverCourse.ts";
import { createDuckRaceSeed, duckSwimmerPosition, prepareDuckRace, resizeDuckRaceSeed } from "../src/games/duck-race/duckRaceEngine.ts";
import { createKartTrack } from "../src/games/karts/kartTrack.ts";
import { createKartRaceSeed, createKartWorld, idleKartControls, kartRaceOptions, prepareKartRace, readKartReplay, stepKartWorld, type KartPose } from "../src/games/karts/kartEngine.ts";
import { generateMarbleTrack, getMarbleMotion, prepareMarbleRace, validateMarbleTrack } from "../src/games/marbles/marbleRaceEngine.ts";
import { createMarbleStandings } from "../src/games/marbles/marbleStandings.ts";

const roster = Array.from({ length: 16 }, (_, index) => ({ id: `p-${index}`, name: `Piloto ${index}`, color: "#cc7839" }));
const seasonCounts = {
  f1: [21, 22, 22, 24, 24, 23],
  wec: [5, 6, 7, 8, 8, 8],
  indy: [13, 15, 15, 16, 16, 17],
  fe: [9, 11, 11, 10, 10, 11],
  motogp: [14, 20, 20, 18, 22, 22],
  dakar: [13, 13, 15, 13, 13, 14],
};
for (const [id, counts] of Object.entries(seasonCounts)) {
  const group = circuitGroups.find(item => item.id === id);
  const seasons = group?.seasons;
  assert.ok(seasons, id);
  assert.deepEqual(seasonYears.map(year => seasons[year].length), counts, id);
  for (const year of seasonYears) {
    assert.equal(new Set(seasons[year]).size, seasons[year].length, `${id} ${year}`);
  }
  assert.deepEqual(new Set(seasonYears.flatMap(year => seasons[year])), new Set(group.ids), id);
}
const f1 = circuitGroups.find(group => group.id === "f1")!.seasons!;
assert.ok(f1[2022].includes("singapore22") && f1[2023].includes("singapore"));
assert.ok(f1[2026].includes("sepang") && f1[2025].includes("sakhir"));
assert.ok(circuitCenterline("singapore22").getLength() > circuitCenterline("singapore").getLength());
const indy = circuitGroups.find(group => group.id === "indy")!.seasons!;
assert.ok(indy[2022].includes("belleisle") && indy[2023].includes("detroit"));
assert.ok(indy[2023].includes("nashvillestreet") && indy[2024].includes("nashville"));
const formulaE = circuitGroups.find(group => group.id === "fe")!.seasons!;
assert.ok(formulaE[2021].includes("london21") && formulaE[2022].includes("london22") && formulaE[2023].includes("london23"));
assert.ok(formulaE[2021].includes("berlinreverse") && !formulaE[2023].includes("berlinreverse"));
assert.ok(circuitOverpass("suzuka", circuitCenterline("suzuka")) !== undefined);
assert.deepEqual(new Set(circuitGroups.flatMap(group => group.ids)), new Set(circuitIds));
assert.equal(new Set(circuitIds.map(id => JSON.stringify(raceCircuits[id].points))).size, circuitIds.length);
assert.equal(circuitGroups.find(group => group.id === "dakar")?.ids.length, 81);
assert.ok(circuitCenterline("nur24h").getLength() > circuitCenterline("nurnls").getLength());
assert.ok(circuitCenterline("nurnls").getLength() > circuitCenterline("nurtrack").getLength());
assert.ok(circuitCenterline("nurgp").getLength() > circuitCenterline("nursprint").getLength());

const visited = new Set<CircuitId>(["monaco", "lemans"]);
let last: CircuitId = "lemans";
while (visited.size < circuitIds.length) {
  const next: { id: CircuitId; variant: boolean } | undefined = nextCircuitInTour(circuitIds, visited, last, () => .63);
  assert.ok(next);
  assert.equal(next.variant, false);
  assert.ok(!visited.has(next.id));
  visited.add(next.id);
  last = next.id;
}
const firstGenerated = nextCircuitInTour(circuitIds, visited, last, () => .63)!;
assert.equal(firstGenerated.variant, true);
assert.notEqual(firstGenerated.id, last);

function assertContinuousEdges(id: CircuitId, points: ReadonlyArray<{
  x: number; z: number; tx: number; tz: number; nx: number; nz: number; width: number;
}>, outerEdge: number) {
  for (const [index, point] of points.entries()) {
    const next = points[(index + 1) % points.length];
    const tx = point.tx + next.tx, tz = point.tz + next.tz;
    const forward = (next.x - point.x) * tx + (next.z - point.z) * tz;
    const offset = (next.nx * next.width - point.nx * point.width) * tx + (next.nz * next.width - point.nz * point.width) * tz;
    assert.ok(forward - Math.abs(offset * outerEdge) >= -.0001, `${id} · curva ${index}`);
  }
}

for (const id of circuitIds) {
  const track = createKartTrack(id);
  assert.ok(track.length >= 1320 && track.samples.every(point => [point.x, point.y, point.z, point.width, point.curve].every(Number.isFinite)), id);
  assert.deepEqual(track.at(0), track.at(track.length), id);
  assertContinuousEdges(id, track.samples, 1.42);
  const distanceMeters = duckDistanceRange.initial;
  const course = createDuckRiverCourse({ seed: `dr8-${id}.r-${distanceMeters}-4-test`, layout: "delta", features: [], bend: 0, circuit: id, distanceMeters });
  assert.ok(course.closed, id);
  assert.ok(Math.abs(course.shortestDistance - distanceMeters) < .01 && Math.abs(course.length - distanceMeters) < .01, id);
  assert.ok(course.waterSamples.every(point => point.width > 0 && [point.x, point.y, point.z, point.width].every(Number.isFinite)), id);
  assertContinuousEdges(id, course.samples.slice(0, -1), 1.24);
  const start = course.at(0), finish = course.at(1);
  assert.deepEqual(start, finish, id);
  const marble = generateMarbleTrack(`m7-${id}.r-4-line-check`, "hard");
  assert.ok(marble.lengthMeters >= 635, id);
  assert.ok(validateMarbleTrack(marble).valid, id);
  assert.deepEqual(marble.points[0], marble.points[marble.points.length - 1], id);
  assert.equal(marble.laps, 4);
}

for (const id of ["monaco", "buddh", "puebla", "misanoe", "nur24h", "suzuka"] as const) {
  assertContinuousEdges(id, createKartTrack(id, "curvas").samples, 1.42);
  for (const distanceMeters of [duckDistanceRange.min, duckDistanceRange.max]) {
    const course = createDuckRiverCourse({ seed: `dr8-${id}.p-${distanceMeters}-2-curvas`, layout: "delta",
      features: [], bend: .12, circuit: id, variant: "curvas", distanceMeters, laps: 2 });
    assertContinuousEdges(id, course.samples.slice(0, -1), 1.24);
    assert.ok(Math.abs(course.length - distanceMeters) < .01, id);
  }
}

const legacyRoster = Array.from({ length: 6 }, (_, index) => ({
  id: `runner-${index}`, name: `Piloto ${index}`, color: "#b47a33",
}));
const legacyMarble = generateMarbleTrack("m6-monaco.r-1-fixed", "medium");
assert.equal(createHash("sha256").update(JSON.stringify([legacyMarble.points, legacyMarble.sections, legacyMarble.lengthMeters])).digest("hex"),
  "20c1434190a3d4bdbb455e62119d60fc35c88ecc06880fe61dccce92b846edd3");
assert.equal(prepareDuckRace(legacyRoster, "direct", "dr7-monaco.r-240-1-fixed").commitmentId,
  "RDP-D9D4A11223F2871E517584BEDBCC3392E1E4509EF7EEC00B228C9F78CA6CEF37");
assert.equal(prepareKartRace(legacyRoster, "direct", "kr3-monaco.r-1-fixed").commitmentId,
  "KRT-9EBB7CC7E46197B044C1A26FE60AAF9207A56372B9D0E5A0893C97F17A746C7B");

const overview = new OrthographicCamera(-1, 1, 1, -1, .1, 400);
const skyline = [-20, 20].flatMap(x => [-170, 170].map(z => new Vector3(x, 0, z)));
overview.position.set(-12, 280, 75);
overview.lookAt(new Vector3());
const fixedBounds = projectRaceBounds(overview, skyline).getSize(new Vector3());
const fitOverview = raceOverviewFrame(overview, new Vector3(), skyline, .08);
for (const aspect of [.62, 2.2]) {
  fitOverview(aspect);
  overview.updateMatrixWorld();
  const projected = skyline.map(point => point.clone().project(overview));
  assert.ok(projected.every(point => Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) <= 1));
  if (aspect > 1) assert.ok(overview.top - overview.bottom < fixedBounds.y * .8);
}

for (const id of ["nurtrack", "lemans", "singapore22", "romeeur", "belleisle", "dakar2308"] as const) {
  const duckSettings = { layout: "delta", circuit: id, laps: 2, distanceMeters: 240 } as const;
  const first = prepareDuckRace(roster, "direct", createDuckRaceSeed(duckSettings));
  const second = prepareDuckRace(roster, "direct", createDuckRaceSeed(duckSettings));
  assert.equal(first.circuit, id);
  const a = createDuckRiverCourse(first), b = createDuckRiverCourse(second);
  for (const progress of [0, .1, .36, .74, 1]) assert.deepEqual(a.at(progress), b.at(progress), id);
  assert.deepEqual(generateMarbleTrack(`m6-${id}.r-2-one`).points, generateMarbleTrack(`m6-${id}.r-2-two`).points, id);
  assert.equal(kartRaceOptions(createKartRaceSeed(id, 2)).course, id);
}

const fixed = createKartTrack("monaco");
const variant = createKartTrack("monaco", "alternativa");
assert.notDeepEqual(fixed.samples, variant.samples);
assert.deepEqual(variant.samples, createKartTrack("monaco", "alternativa").samples);
const newKartRound = createKartRaceSeed("monaco", 2, "alternativa");
assert.notEqual(newKartRound, createKartRaceSeed("monaco", 2, "alternativa"));
assert.equal(kartRaceOptions(newKartRound).variant, "alternativa");
const shape21 = createKartTrack("barcelona21");
const shape26 = createKartTrack("barcelona26");
assert.notDeepEqual(shape21.samples, shape26.samples);

const kartRace = prepareKartRace(roster, "direct", "kr2-monaco.p-2-alternativa");
assert.ok(kartRace.drivers.every(driver => driver.endedAt > 0));
assert.equal(kartRace.commitmentId, prepareKartRace(roster, "direct", kartRace.seed).commitmentId);
assert.deepEqual(kartRace.standings, prepareKartRace(roster, "elimination", kartRace.seed).standings);

const go = (world: ReturnType<typeof createKartWorld>) => stepKartWorld(world, { id: roster[0].id, input: { ...idleKartControls, throttle: true } });
const straight = fixed.samples.findIndex((point, index) => index > 40 && point.width > 4 && Math.abs(point.curve) < .006) * fixed.length / fixed.samples.length;
const wakeRace = (offset: number) => {
  const world = createKartWorld(fixed, 2, roster.slice(0, 2), "wake-alignment");
  const [behind, ahead] = world.drivers;
  Object.assign(behind, { speed: 24, distance: straight, lane: 0 });
  Object.assign(ahead, { speed: 24, distance: straight + 8, lane: offset });
  go(world);
  return behind;
};
const tucked = wakeRace(0), outside = wakeRace(3.1);
assert.ok(tucked.draft > .25 && tucked.speed > outside.speed && outside.draft === 0);

const contact = createKartWorld(fixed, 2, roster.slice(0, 2), "kart-contact");
const [trailing, leading] = contact.drivers;
Object.assign(trailing, { speed: 23, distance: straight, lane: 0 });
Object.assign(leading, { speed: 15, distance: straight + 1.6, lane: .3 });
go(contact);
assert.equal(trailing.message, "Contacto con otro kart");
const obstacle = fixed.features.find(feature => feature.kind === "tires")!;
Object.assign(trailing, { speed: 16, distance: obstacle.distance - .3, lane: obstacle.lane, contactAt: -Infinity });
go(contact);
assert.equal(trailing.message, "Golpe contra los neumáticos");

const ducks = prepareDuckRace(roster, "direct", "dr6-monaco.p-240-collision-check");
assert.equal(ducks.circuit, "monaco");
assert.equal(ducks.variant, "collision-check");
assert.ok(ducks.swimmers.filter(swimmer => !swimmer.caught).every(swimmer => duckSwimmerPosition(swimmer, swimmer.endMs).progress === 1));
const incidents = new Set(ducks.swimmers.flatMap(swimmer => swimmer.incidents.map(incident => incident.kind)));
for (const kind of ["bump", "draft", "bank"] as const) assert.ok(incidents.has(kind), kind);
const hazards = ["log", "rock", "eddy", "injured", "caught"] as const;
assert.ok(hazards.some(kind => incidents.has(kind)));
assert.equal(ducks.commitmentId, prepareDuckRace(roster, "direct", ducks.seed).commitmentId);
assert.deepEqual(ducks.standings, prepareDuckRace(roster, "elimination", ducks.seed).standings);
const resized = prepareDuckRace(roster, "direct", resizeDuckRaceSeed(ducks.seed, { layout: ducks.layout, circuit: "monaco", procedural: true, distanceMeters: 480 }));
assert.equal(resized.variant, ducks.variant);
assert.equal(resized.distanceMeters, 480);
const anotherDuckSeed = createDuckRaceSeed({ layout: ducks.layout, circuit: "monaco", procedural: true, distanceMeters: 240, variant: ducks.variant });
assert.notEqual(anotherDuckSeed, ducks.seed);
assert.equal(prepareDuckRace(roster, "direct", anotherDuckSeed).variant, ducks.variant);

for (const id of ["monaco", "delta", "suzuka"]) {
  const multiple = prepareDuckRace(roster, "direct", `dr7-${id}.r-150-3-laps-and-mistakes`);
  const water = createDuckRiverCourse(multiple);
  assert.equal(multiple.laps, 3);
  assert.ok(water.closed && Math.abs(water.shortestDistance - 150) < .01);
  const start = water.at(0), finish = water.at(1);
  assert.ok(Math.hypot(start.x - finish.x, start.y - finish.y, start.z - finish.z) < .00001);
  assert.equal(duckSwimmerPosition(multiple.selected, multiple.selected.endMs).raceProgress, 3);
  assert.ok(multiple.swimmers.some(swimmer => swimmer.incidents.some(event => event.kind === "badStroke" || event.kind === "missedLine")));
  assert.equal(prepareDuckRace(roster, "direct", multiple.seed).commitmentId, multiple.commitmentId);
}
const marbleRace = prepareMarbleRace(roster, "direct", "m6-suzuka.p-4-closed-race", "medium");
const marble = marbleRace.selected;
const lapDuration = marble.durationMs / 4;
const before = getMarbleMotion(marble, marbleRace.track, lapDuration - 1);
const after = getMarbleMotion(marble, marbleRace.track, lapDuration + 1);
assert.equal(before.lap, 1);
assert.equal(after.lap, 2);
assert.ok(before.progress > .99 && after.progress < .01 && after.raceProgress > before.raceProgress);
assert.equal(getMarbleMotion(marble, marbleRace.track, marble.durationMs).finished, true);
assert.equal(createMarbleStandings(marbleRace, marble.durationMs)[0].racer.id, marble.id);

const singleKartLap = prepareKartRace(roster, "direct", "kr3-monaco.r-1-mistakes");
assert.ok(singleKartLap.drivers.every(driver => driver.laps === 1 && driver.endedAt > 0));
const replayPoses: KartPose[] = [];
let observedMistake = false;
for (let at = 0; at < singleKartLap.durationMs; at += 300) {
  readKartReplay(singleKartLap, at, replayPoses);
  observedMistake ||= replayPoses.some(pose => pose.mistake > 0);
}
assert.ok(observedMistake);

const longDuckRace = prepareDuckRace(roster.slice(0, 6), "direct", "dr8-monaco.r-1500-2-long-race");
const swimmer = longDuckRace.selected;
assert.ok(swimmer.moves.some(move => move.endMs - move.startMs > 90));
assert.equal(duckSwimmerPosition(swimmer, swimmer.endMs).raceProgress, 2);

const longKartRace = prepareKartRace(roster.slice(0, 6), "direct", "kr4-nur24h.r-2-long-race");
assert.ok(longKartRace.drivers.every(driver => driver.laps === 2 && driver.endedAt > 0));
assert.ok(longKartRace.frameMs > 100);
readKartReplay(longKartRace, longKartRace.durationMs, replayPoses);
assert.ok(replayPoses.every(pose => Math.abs(pose.distance - 2 * longKartRace.track.length) < .01));

assert.ok(slipstreamStrength(6, 0, 3, 18, 2) > 0);
assert.equal(slipstreamStrength(2.5, 0, 3, 18, 2), 0);
assert.equal(slipstreamStrength(6, 2.1, 3, 18, 2), 0);
assert.notEqual(broadcastShot(200).label, broadcastShot(5_500).label);
assert.equal(broadcastShot(5_500, true).label, broadcastShot(0, true).label);
console.log(JSON.stringify({ circuits: circuitIds.length, seasons: seasonYears, seasonCounts, variants: true, seededResults: true,
  vehicleContact: true, bankContact: true, environmentalContact: true, slipstream: true, broadcastCuts: true,
  multiLapCanicas: true, multiLapPatos: true, kartMistakes: observedMistake }));
