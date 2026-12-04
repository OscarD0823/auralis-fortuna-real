import assert from "node:assert/strict";
import type { Participant } from "../src/core/types.ts";
import {
  DUCK_INJURY_SPEED, createDuckRaceSeed, duckHazardProgress, duckSwimmerPosition, duckSwimmerStatus, isDuckWaterway, prepareDuckRace,
  type DuckIncidentKind,
} from "../src/games/duck-race/duckRaceEngine.ts";
import { createDuckRiverCourse } from "../src/games/duck-race/duckRiverCourse.ts";

const roster = (count: number): Participant[] => Array.from({ length: count }, (_, index) => ({
  id: `p-${index}`, name: `Pato ${index}`, color: "#9ab993",
}));
const observed = new Set<DuckIncidentKind>();
const layouts = new Set<string>();
const hazardOrders = new Set<string>();
assert.match(createDuckRaceSeed(), /^dr3-/);
assert.equal(prepareDuckRace(roster(4), "direct", "dr1-resume-river").commitmentId,
  "RDP-0C6E57C7C2344CDFE12607E38E1E7431FFA4B239CBC34F69B8C832590EEAF655");
assert.equal(prepareDuckRace(roster(4), "direct", "dr2-resume-river").commitmentId,
  "RDP-5118C0F86202166E4D65105F540E128B6C1E0D516B263C244B0198023152CBA6");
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

const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
} });
const { useDrawStore, mergePersistedDrawState } = await import("../src/modules/participants/drawStore.ts");
const initial = useDrawStore.getInitialState();

for (const mode of ["direct", "elimination"] as const) {
  useDrawStore.setState({ ...initial, participants: roster(4) });
  useDrawStore.getState().setGame("duck-race");
  useDrawStore.getState().setMode(mode);
  useDrawStore.getState().beginSession();
  const seed = "dr3-narrows-resume-river";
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
console.log(JSON.stringify({ riversChecked: checked, layouts: [...layouts], hazardOrders: hazardOrders.size, counts: [2, 12, 200], observed: [...observed], replayAndResults: true }));
