import assert from "node:assert/strict";
import { circuitCenterline, circuitIds, circuitOverpass, f1Circuits } from "../src/shared/racing/f1Circuits.ts";
import { broadcastShot, slipstreamStrength } from "../src/shared/racing/raceView.ts";
import { createDuckRiverCourse } from "../src/games/duck-race/duckRiverCourse.ts";
import { createDuckRaceSeed, duckSwimmerPosition, prepareDuckRace, resizeDuckRaceSeed } from "../src/games/duck-race/duckRaceEngine.ts";
import { createKartTrack } from "../src/games/karts/kartTrack.ts";
import { createKartRaceSeed, createKartWorld, idleKartControls, kartRaceOptions, prepareKartRace, readKartReplay, stepKartWorld, type KartPose } from "../src/games/karts/kartEngine.ts";
import { generateMarbleTrack, getMarbleMotion, prepareMarbleRace, validateMarbleTrack } from "../src/games/marbles/marbleRaceEngine.ts";
import { createMarbleStandings } from "../src/games/marbles/marbleStandings.ts";

const roster = Array.from({ length: 16 }, (_, index) => ({ id: `p-${index}`, name: `Piloto ${index}`, color: "#cc7839" }));
const countSeason = (year: number) => circuitIds.filter(id => (f1Circuits[id].years as readonly number[]).includes(year)).length;
assert.equal(countSeason(2021), 21);
assert.equal(countSeason(2026), 23);
assert.deepEqual(f1Circuits.sepang.years, [2026]);
assert.deepEqual(f1Circuits.sakhir.years, [2021]);
assert.ok(circuitOverpass("suzuka", circuitCenterline("suzuka")) !== undefined);

for (const id of circuitIds) {
  const track = createKartTrack(id);
  assert.ok(track.length >= 700 && track.samples.every(point => [point.x, point.y, point.z, point.width, point.curve].every(Number.isFinite)), id);
  assert.deepEqual(track.at(0), track.at(track.length), id);
  const course = createDuckRiverCourse({ seed: `dr6-${id}.r-240-test`, layout: "delta", features: [], bend: 0, circuit: id, distanceMeters: 240 });
  assert.ok(Math.abs(course.shortestDistance - 240) < .01, id);
  assert.ok(course.waterSamples.every(point => point.width > 0 && [point.x, point.y, point.z, point.width].every(Number.isFinite)), id);
  const start = course.at(0), finish = course.at(1);
  assert.ok(Math.hypot(start.x - finish.x, start.z - finish.z) > 3, id);
  const marble = generateMarbleTrack(`m6-${id}.r-4-line-check`, "hard");
  assert.ok(validateMarbleTrack(marble).valid, id);
  assert.deepEqual(marble.points[0], marble.points[marble.points.length - 1], id);
  assert.equal(marble.laps, 4);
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

assert.ok(slipstreamStrength(6, 0, 3, 18, 2) > 0);
assert.equal(slipstreamStrength(2.5, 0, 3, 18, 2), 0);
assert.equal(slipstreamStrength(6, 2.1, 3, 18, 2), 0);
assert.notEqual(broadcastShot(200).label, broadcastShot(5_500).label);
assert.equal(broadcastShot(5_500, true).label, broadcastShot(0, true).label);
console.log(JSON.stringify({ circuits: circuitIds.length, season2021: 21, season2026: 23, variants: true, seededResults: true,
  vehicleContact: true, bankContact: true, environmentalContact: true, slipstream: true, broadcastCuts: true,
  multiLapCanicas: true, multiLapPatos: true, kartMistakes: observedMistake }));
