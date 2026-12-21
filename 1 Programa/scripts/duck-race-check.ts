import assert from "node:assert/strict";
import type { Participant } from "../src/core/types.ts";
import {
  DUCK_INJURY_SPEED, createDuckRaceSeed, duckHazardProgress, duckSwimmerPosition, duckSwimmerStatus, getDuckRiverFeatures,
  isDuckWaterway, prepareDuckRace, resizeDuckRaceSeed,
  type DuckIncidentKind,
} from "../src/games/duck-race/duckRaceEngine.ts";
import { createDuckRiverCourse, legacyDuckDistanceRange } from "../src/games/duck-race/duckRiverCourse.ts";

const roster = (count: number): Participant[] => Array.from({ length: count }, (_, index) => ({
  id: `p-${index}`, name: `Pato ${index}`, color: "#9ab993",
}));
const observed = new Set<DuckIncidentKind>();
const layouts = new Set<string>();
const hazardOrders = new Set<string>();
assert.match(createDuckRaceSeed(), /^dr8-monaco\.r-600-1-/);
assert.equal(prepareDuckRace(roster(4), "direct", "dr1-resume-river").commitmentId,
  "RDP-0C6E57C7C2344CDFE12607E38E1E7431FFA4B239CBC34F69B8C832590EEAF655");
assert.equal(prepareDuckRace(roster(4), "direct", "dr2-resume-river").commitmentId,
  "RDP-5118C0F86202166E4D65105F540E128B6C1E0D516B263C244B0198023152CBA6");
assert.equal(prepareDuckRace(roster(3).map((person, index) => ({ ...person, id: "abc"[index] })),
  "direct", "dr3-narrows-resume-river").commitmentId, "RDP-F8748A15BC881372E828DE2E32ADFC7504E4AA5FECA72C5AA93106F48654A20D");
assert.equal(prepareDuckRace(roster(4), "direct", "dr4-delta-resume-river").commitmentId,
  "RDP-F708D91402511F64E02C0A756D13A779EEF6E7D06A04D0BBFE1148A2DF9F57F7");
let checked = 0;
for (const count of [2, 12, 200]) {
  const participants = roster(count);
  for (let number = 0; number < 18; number += 1) {
    const layout = (["backwater", "meanders", "narrows"] as const)[number % 3];
    const seed = `dr3-${layout}-test-${number}`;
    const direct = prepareDuckRace(participants, "direct", seed);
    const elimination = prepareDuckRace(participants, "elimination", seed);
    assert.deepEqual(prepareDuckRace(participants, "direct", seed), direct);
    assert.equal(prepareDuckRace([...participants].reverse(), "direct", seed).selected.participant.id, direct.selected.participant.id);
    assert.notEqual(elimination.commitmentId, direct.commitmentId);
    assert.deepEqual(elimination.standings, direct.standings);
    assert.equal(direct.selected, direct.ranked[0]);
    assert.equal(elimination.selected, elimination.ranked[count - 1]);
    assert.equal(direct.selected.caught, false);
    layouts.add(direct.layout);
    hazardOrders.add(direct.features.map(feature => feature.kind).join("|"));
    assert.equal(direct.layout, layout);
    const course = createDuckRiverCourse(direct);
    const expectedRapids = { backwater: 1, meanders: 2, narrows: 3 }[layout];
    assert.equal(direct.features.filter(feature => feature.kind === "rapid").length, expectedRapids);
    assert.ok(course.drop > expectedRapids * 1.5 && course.length > 95);
    assert.ok(course.samples.every((point, index) => point.width > 2.4 && (index === 0 || point.y <= course.samples[index - 1].y)));
    const separateBy = Math.ceil(course.samples.length * 21 / course.length);
    for (let index = 0; index < course.samples.length - separateBy; index += 7) {
      const first = course.samples[index];
      for (let next = index + separateBy; next < course.samples.length; next += 7) {
        const second = course.samples[next];
        assert.ok(Math.hypot(first.x - second.x, first.z - second.z) > first.width + second.width, "Los brazos independientes del río deben quedar separados.");
      }
    }
    assert.ok(direct.durationMs > 15_000 && direct.durationMs < 53_000);
    assert.ok(direct.features.every((feature, index) => feature.end < (direct.features[index + 1]?.start ?? 1)));
    for (const swimmer of direct.swimmers) {
      assert.equal(duckSwimmerStatus(swimmer, direct.durationMs), swimmer.caught ? "out" : "finished");
      const end = duckSwimmerPosition(swimmer, direct.durationMs);
      assert.equal(end.speed, 0);
      if (!swimmer.caught) assert.equal(end.progress, 1);
      const base = duckSwimmerPosition(swimmer, 800).speed;
      for (const incident of swimmer.incidents) {
        observed.add(incident.kind);
        const feature = direct.features.find(candidate => candidate.id === incident.featureId)!;
        const before = duckSwimmerPosition(swimmer, incident.at - 1);
        const after = duckSwimmerPosition(swimmer, incident.at + 1);
        if (isDuckWaterway(feature)) {
          if (feature.kind === "rapid") {
            assert.equal(incident.kind, "rapid");
            assert.ok(course.at(feature.start).y > course.at(feature.end).y + 1);
            assert.ok(after.speed > before.speed);
            continue;
          }
          const fast = incident.kind === "fast";
          assert.equal(incident.lane * feature.fastSide >= 0, fast);
          assert.ok(fast ? after.speed > before.speed : after.speed < before.speed);
          continue;
        }
        assert.equal(incident.progress, duckHazardProgress(feature));
        assert.ok(Math.abs(incident.lane - feature.lane) <= feature.reach);
        if (incident.kind === "caught") {
          assert.equal(duckSwimmerStatus(swimmer, incident.at), "out");
          assert.deepEqual(duckSwimmerPosition(swimmer, incident.at), end);
        } else if (incident.kind === "injured") {
          assert.equal(duckSwimmerStatus(swimmer, incident.at), "injured");
          assert.ok(Math.abs(after.speed / base - DUCK_INJURY_SPEED) < 1e-10);
        } else {
          assert.ok(after.speed < before.speed);
        }
      }
    }
    checked += 1;
  }
}
assert.deepEqual([...observed].sort(), ["caught", "eddy", "fast", "injured", "log", "rapid", "rock", "slow", "turtle"]);
assert.equal(layouts.size, 3);
assert.ok(hazardOrders.size > 5);

let branchedRivers = 0;
let racesWithOvertakes = 0;
let racesWithLateOvertakes = 0;
for (const layout of ["backwater", "meanders", "narrows", "delta", "gorge"] as const) {
  for (let trial = 0; trial < 6; trial += 1) {
    const participants = roster(trial === 0 ? 2 : trial === 5 ? 200 : 12);
    const seed = `dr4-${layout}-branches-${trial}`;
    const race = prepareDuckRace(participants, "direct", seed);
    const course = createDuckRiverCourse(race);
    assert.equal(race.layout, layout);
    assert.ok(course.length > 185 && race.durationMs > 30_000 && race.durationMs < 75_000);
    assert.ok(race.forks && race.forks.length === 2);
    assert.equal(race.selected.caught, false);
    assert.deepEqual(prepareDuckRace(participants, "direct", seed), race);
    assert.equal(prepareDuckRace([...participants].reverse(), "direct", seed).selected.participant.id, race.selected.participant.id);
    const elimination = prepareDuckRace(participants, "elimination", seed);
    assert.deepEqual(elimination.standings, race.standings);
    assert.equal(elimination.selected, elimination.ranked[participants.length - 1]);

    const features = new Map(getDuckRiverFeatures(race).map(feature => [feature.id, feature]));
    assert.ok(features.size >= 12);
    for (const fork of race.forks) {
      for (const [index, arm] of fork.arms.entries()) {
        for (const progress of [fork.start, fork.end]) for (const lane of [-1, 0, 1]) {
          const main = course.at(progress, arm.center + lane / fork.arms.length);
          const branch = course.at(progress, lane, arm.id);
          assert.ok(Math.hypot(main.x - branch.x, main.y - branch.y, main.z - branch.z) < 1e-8, "La entrada y la salida del brazo deben conectar con el cauce principal.");
        }
        for (let step = 1; step < 20; step += 1) for (const lane of [-1, 1]) {
          const progress = fork.start + (fork.end - fork.start) * step / 20;
          const main = course.at(progress);
          const from = course.at(progress - .0003, lane, arm.id);
          const to = course.at(progress + .0003, lane, arm.id);
          assert.ok(main.tx * (to.x - from.x) + main.tz * (to.z - from.z) > 0, "Las orillas deben seguir río abajo en las curvas.");
        }
        const next = fork.arms[index + 1];
        if (next) {
          const middle = (fork.start + fork.end) / 2;
          const left = course.at(middle, 1, arm.id);
          const right = course.at(middle, -1, next.id);
          assert.ok(Math.hypot(left.x - right.x, left.z - right.z) > 5, "Debe quedar tierra entre los brazos.");
        }
      }
    }

    for (const swimmer of race.swimmers) {
      assert.ok(swimmer.moves.every(move => move.end > move.start && move.endMs > move.startMs));
      for (const [index, move] of swimmer.moves.entries()) {
        const next = swimmer.moves[index + 1];
        if (!next || move.arm === next.arm) continue;
        const from = course.at(move.end, move.exitLane, move.arm);
        const to = course.at(next.start, next.entryLane, next.arm);
        assert.ok(Math.hypot(from.x - to.x, from.y - to.y, from.z - to.z) < 1e-8, "Un pato no debe saltar al cambiar de cauce.");
      }
      for (const event of swimmer.incidents) {
        const feature = features.get(event.featureId)!;
        assert.equal(feature.arm, event.arm);
        if (event.arm) assert.equal(duckSwimmerPosition(swimmer, event.at).arm, event.arm);
        if (event.kind === "caught") assert.equal(duckSwimmerStatus(swimmer, race.durationMs), "out");
        if (event.kind === "injured" && duckSwimmerStatus(swimmer, event.at - 1) === "swimming") {
          const before = duckSwimmerPosition(swimmer, event.at - 1).speed;
          const after = duckSwimmerPosition(swimmer, event.at + 1).speed;
          assert.ok(Math.abs(after / before - DUCK_INJURY_SPEED) < 1e-10);
        }
      }
    }

    const leaders = new Set<string>();
    const lateLeaders = new Set<string>();
    for (let time = 500; time < race.selected.endMs; time += 350) {
      const leading = race.swimmers.filter(swimmer => duckSwimmerStatus(swimmer, time) !== "out")
        .map(swimmer => ({ id: swimmer.participant.id, progress: duckSwimmerPosition(swimmer, time).progress }))
        .sort((first, second) => second.progress - first.progress)[0];
      leaders.add(leading.id);
      if (leading.progress > race.forks[1].start) lateLeaders.add(leading.id);
    }
    if (leaders.size > 1) racesWithOvertakes += 1;
    if (lateLeaders.size > 1) racesWithLateOvertakes += 1;
    branchedRivers += 1;
  }
}
assert.ok(racesWithOvertakes >= 18 && racesWithLateOvertakes >= 8);

let measuredCourses = 0;
for (const layout of ["backwater", "meanders", "narrows", "delta", "gorge"] as const) {
  const originalSeed = `dr5-${layout}-240-length-test`;
  const participants = roster(layout === "delta" ? 200 : 12);
  const original = prepareDuckRace(participants, "direct", originalSeed);
  let previousDuration = 0;
  let previousExtent = 0;
  for (const distanceMeters of [legacyDuckDistanceRange.min, 317, legacyDuckDistanceRange.max]) {
    const seed = resizeDuckRaceSeed(originalSeed, { layout, distanceMeters });
    const race = prepareDuckRace(participants, "direct", seed);
    const course = createDuckRiverCourse(race);
    assert.equal(seed, `dr5-${layout}-${distanceMeters}-length-test`);
    assert.equal(race.distanceMeters, distanceMeters);
    assert.ok(Math.abs(course.shortestDistance - distanceMeters) < .001);
    assert.ok(course.longestDistance > course.shortestDistance);
    const extent = course.at(1).x - course.at(0).x;
    assert.ok(extent > previousExtent && race.durationMs > previousDuration, "Al aumentar los metros, deben crecer el cauce y el tiempo de nado.");
    assert.deepEqual(race.forks, original.forks);
    assert.deepEqual(race.features, original.features);
    for (const [index, swimmer] of race.swimmers.entries()) {
      assert.deepEqual(swimmer.incidents.map(event => event.featureId), original.swimmers[index].incidents.map(event => event.featureId));
      assert.ok(swimmer.moves.every(move => move.endMs > move.startMs));
      const first = swimmer.moves[0];
      const speed = course.distanceBetween(first.start, first.end) * 1000 / (first.endMs - first.startMs);
      assert.ok(speed >= 5.8 - .001 && speed <= 6.6 + .001);
    }
    assert.notEqual(race.commitmentId, original.commitmentId);
    assert.deepEqual(prepareDuckRace(participants, "direct", seed), race);
    previousDuration = race.durationMs;
    previousExtent = extent;
    measuredCourses += 1;
  }
}
assert.throws(() => resizeDuckRaceSeed("dr5-delta-240-test", { layout: "delta", distanceMeters: 119 }), RangeError);

const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
} });
const { useDrawStore, mergePersistedDrawState } = await import("../src/modules/participants/drawStore.ts");
const initial = useDrawStore.getInitialState();

for (const [mode, seed] of [["direct", "dr4-delta-resume-river"], ["elimination", "dr3-narrows-resume-river"],
  ["direct", "dr5-gorge-317-resume-river"]] as const) {
  useDrawStore.setState({ ...initial, participants: roster(4) });
  useDrawStore.getState().setGame("duck-race");
  useDrawStore.getState().setMode(mode);
  useDrawStore.getState().beginSession();
  const planned = prepareDuckRace(useDrawStore.getState().participants, mode, seed);
  useDrawStore.getState().commitRound({
    seed, commitmentId: planned.commitmentId,
    expectedParticipantId: planned.selected.participant.id, expectedLandedNumber: planned.selected.number,
  });
  const readSavedDraw = () => mergePersistedDrawState(JSON.parse(storage.get("fortuna-real-draw-v2")!).state, initial);
  const saved = readSavedDraw();
  assert.equal(saved.activeSession?.game, "duck-race");
  const resumed = prepareDuckRace(saved.participants, saved.mode, saved.activeSession!.roundCommitment!.seed!);
  assert.equal(resumed.commitmentId, planned.commitmentId);
  assert.equal(resumed.distanceMeters, planned.distanceMeters);
  useDrawStore.setState(saved);
  const result = useDrawStore.getState().recordSelection(resumed.selected.participant.id, resumed.selected.number, "Carrera de Patos", resumed.standings);
  assert.equal(result.game, "duck-race");
  assert.equal(result.commitmentId, planned.commitmentId);
  assert.ok(result.auditHash);
  if (mode === "direct") {
    assert.equal(result.kind, "winner");
    assert.deepEqual(readSavedDraw().resultArchive[0].standings?.map(row => [row.participantId, row.detail]),
      planned.standings.map(row => [row.participantId, row.detail]));
  } else {
    assert.equal(result.kind, "eliminated");
    assert.deepEqual(readSavedDraw().eliminatedIds, [planned.selected.participant.id]);
  }
}
console.log(JSON.stringify({ legacyRivers: checked, branchedRivers, measuredCourses, racesWithOvertakes, racesWithLateOvertakes,
  hazardOrders: hazardOrders.size, counts: [2, 12, 200], observed: [...observed], replayAndResults: true }));
