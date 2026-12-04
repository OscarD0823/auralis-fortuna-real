import assert from "node:assert/strict";
import { prepareMarbleRace, getMarbleMotion, createMarbleSeed, MARBLE_COURSE_V5_PREFIX, MARBLE_LOCAL_WEATHER_PREFIX, validateMarbleTrack } from "../src/games/marbles/marbleRaceEngine.ts";
import { activeMarbleWeather, marbleWeatherAtProgress, marbleWeatherEnvelope, marbleWeatherTime } from "../src/games/marbles/marbleWeather.ts";

let schedules = 0, samples = 0;
for (const difficulty of ["easy", "medium", "hard"] as const) for (const count of [2, 8, 90, 200]) for (let seed = 0; seed < 12; seed++) {
  const people = Array.from({ length: count }, (_, i) => ({ id: `weather-${i}`, name: `Prueba ${i}`, color: "#fff" }));
  const previousSeed = `${seed % 2 ? "m3-" : ""}weather-${seed}`;
  const race = prepareMarbleRace(people, "direct", previousSeed, difficulty);
  const repeated = prepareMarbleRace(people, "direct", previousSeed, difficulty);
  assert.deepEqual(race.track.events, repeated.track.events);
  const end = Math.min(...race.racers.map(racer => racer.durationMs));
  let previousEnd = 0;
  for (const event of race.track.events) {
    assert.ok(event.startsAtMs! > previousEnd, "Los fenómenos no se superponen.");
    assert.ok(event.durationMs! > 1_400 && event.startsAtMs! + event.durationMs! < end * 0.9);
    assert.equal(marbleWeatherEnvelope(event, event.startsAtMs! - 1), 0);
    assert.equal(marbleWeatherEnvelope(event, event.startsAtMs! + event.durationMs!), 0);
    const peak = event.startsAtMs! + event.durationMs! / 2;
    assert.ok(marbleWeatherEnvelope(event, peak) > 0.99);
    assert.equal(activeMarbleWeather(race.track.events, peak)?.id, event.id);
    for (const racer of [race.racers[0], race.racers[count - 1]]) {
      const motion = getMarbleMotion(racer, race.track, peak);
      assert.equal(motion.activeTrackEvent, event.type, "El fenómeno afecta a canicas en diferentes posiciones al mismo tiempo.");
      assert.ok(motion.trackEventIntensity > 0.5);
    }
    const speedAtPeak = marbleWeatherTime(race.track.events, (peak + 1) / end, end) - marbleWeatherTime(race.track.events, (peak - 1) / end, end);
    const baselineSpeed = marbleWeatherTime(race.track.events, 1 / end, end) - marbleWeatherTime(race.track.events, 0, end);
    assert.ok(speedAtPeak / 2 < baselineSpeed * 0.85, "Debe cambiar el avance, no solo el decorado.");
    previousEnd = event.startsAtMs! + event.durationMs!;
  }
  assert.equal(activeMarbleWeather(race.track.events, 0), null);
  assert.equal(activeMarbleWeather(race.track.events, end), null);
  let previous = 0;
  for (let i = 0; i <= 400; i++) {
    const time = marbleWeatherTime(race.track.events, i / 400, end);
    assert.ok(Number.isFinite(time) && time >= previous && time <= 1);
    previous = time; samples++;
  }
  for (const racer of race.racers) {
    assert.equal(getMarbleMotion(racer, race.track, racer.durationMs).progress, 1);
    assert.equal(getMarbleMotion(racer, race.track, racer.durationMs - 1).finished, false);
  }
  const other = prepareMarbleRace(people, "direct", `different-${seed}`, difficulty);
  assert.notDeepEqual(race.track.events.map(e => e.startsAtMs), other.track.events.map(e => e.startsAtMs));
  schedules++;
}

assert.ok(createMarbleSeed().startsWith(MARBLE_COURSE_V5_PREFIX));
let independentZones = 0;
for (const prefix of [MARBLE_LOCAL_WEATHER_PREFIX, MARBLE_COURSE_V5_PREFIX]) for (const difficulty of ["easy", "medium", "hard"] as const) {
  for (let seed = 0; seed < 8; seed += 1) {
    const people = Array.from({ length: 9 }, (_, index) => ({ id: `local-${index}`, name: `Canica ${index}`, color: "#eee" }));
    const race = prepareMarbleRace(people, "direct", `${prefix}weather-${seed}`, difficulty);
    const events = race.track.events;
    assert.ok(events.every(event => event.type !== "quake" && event.startsAtMs === undefined));
    assert.ok(events.every(event => event.type !== "river" || event.flowDirection === -1 || event.flowDirection === 1));
    assert.equal(activeMarbleWeather(events, 4000), null);
    const crossed = new Set<string>();
    const finishTime = Math.max(...race.racers.map(racer => racer.durationMs));
    for (let frame = 0; frame < 500; frame += 1) {
      const motions = race.racers.map(racer => getMarbleMotion(racer, race.track, finishTime * frame / 500));
      for (const motion of motions) {
        const event = marbleWeatherAtProgress(events, motion.progress);
        assert.equal(motion.activeTrackEvent, event?.type ?? null);
        if (event && motions.some(other => marbleWeatherAtProgress(events, other.progress)?.id !== event.id)) crossed.add(event.id);
      }
    }
    assert.equal(crossed.size, events.length, "Cada tramo debe afectar de forma independiente a las canicas que lo cruzan.");
    independentZones += crossed.size;
  }
}
const people = [{ id: "a", name: "Ana", color: "#fff" }, { id: "b", name: "Bruno", color: "#eee" }];
for (let index = 0; index < 24; index += 1) {
  const [easy, medium, hard] = (["easy", "medium", "hard"] as const)
    .map(difficulty => prepareMarbleRace(people, "direct", `${MARBLE_COURSE_V5_PREFIX}grade-${index}`, difficulty));
  for (const [from, to] of [[easy, medium], [medium, hard]]) {
    assert.ok(validateMarbleTrack(to.track).valid);
    assert.ok(to.track.trackWidth + 12 < from.track.trackWidth);
    assert.ok(to.track.points[0].elevation! > from.track.points[0].elevation! + 8);
    assert.ok(to.track.obstacles.length >= from.track.obstacles.length + 7);
    assert.ok(to.track.events.length > from.track.events.length);
    assert.ok(to.selected.durationMs > from.selected.durationMs + 9_000);
  }
}
console.log(JSON.stringify({ legacyWeatherSchedules: schedules, continuousTimeSamples: samples, independentZones, newQuakes: false, frameIndependent: true }));
