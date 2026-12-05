import assert from "node:assert/strict";
import type { Participant } from "../src/core/types.ts";
import { createKartWorld, idleKartControls, kartTrackMarks, launchKart, prepareKartRace, readKartReplay, stepKartWorld, type KartControls, type KartPose } from "../src/games/karts/kartEngine.ts";
import { createKartTrack } from "../src/games/karts/kartTrack.ts";

const people: Participant[] = Array.from({ length: 200 }, (_, index) => ({ id: `p-${index}`, name: `Piloto ${index}`, color: "#e8916f" }));
const track = createKartTrack("quarry");
const press = (world: ReturnType<typeof createKartWorld>, input: Partial<KartControls> = {}) =>
  stepKartWorld(world, { id: people[0].id, input: { ...idleKartControls, ...input } });
const practice = () => createKartWorld(track, 2, people.slice(0, 2), "karts-practice-check");

const drive = practice();
const driver = drive.drivers[0];
launchKart(driver);
assert.ok(driver.speed > 0 && driver.boost > 0);
driver.distance = 18;
driver.speed = 15;
driver.lane = 0;
for (let step = 0; step < 39; step++) press(drive, { throttle: true, steer: .64, drift: true });
assert.ok(driver.distance > 30 && driver.lane > .3 && driver.driftCharge > .49);
press(drive, { throttle: true });
assert.match(driver.message, /Turbo de derrape/);
assert.ok(driver.boost >= .8);

for (const kind of ["box", "boost", "ramp"] as const) {
  const world = practice();
  const player = world.drivers[0];
  const feature = track.features.find(feature => feature.kind === kind)!;
  player.distance = feature.distance - .2;
  player.lane = feature.lane;
  player.speed = 16;
  press(world, { throttle: true });
  if (kind === "box") {
    assert.ok(player.item && kartTrackMarks(world).pickupMask !== 0);
  } else if (kind === "ramp") {
    assert.ok(player.jump > 0);
    press(world, { throttle: true });
    assert.ok(player.air > 0 && player.boost > 0);
    while (player.jump > .74) press(world, { throttle: true });
    press(world, { throttle: true, drift: true });
    press(world, { throttle: true });
    assert.ok(player.roll < 0 && player.message === "Acrobacia");
    while (player.jump > 0) press(world, { throttle: true });
    assert.equal(player.message, "Turbo de aterrizaje");
    assert.ok(player.boost >= 1.6);
  } else assert.ok(player.boost > 0);
}

const itemWorld = practice();
const [caster, rival] = itemWorld.drivers;
caster.lane = rival.lane = 0;
caster.distance = 45;
rival.distance = 58;
caster.speed = rival.speed = 17;
caster.item = "pulso";
press(itemWorld, { useItem: true });
assert.ok(caster.drafted && rival.spin > 0 && rival.speed < 15);
rival.shield = 3;
rival.spin = 0;
caster.item = "pulso";
press(itemWorld, { useItem: true });
assert.equal(rival.spin, 0);
caster.item = "charco";
press(itemWorld, { useItem: true });
assert.ok(kartTrackMarks(itemWorld).traps.length === 1);
const trap = itemWorld.traps[0];
rival.shield = 0;
rival.distance = trap.distance - .2;
rival.lane = trap.lane;
rival.speed = 18;
press(itemWorld);
assert.ok(rival.spin > 0 && itemWorld.traps.length === 0);

let scenarios = 0;
for (const course of ["quarry", "forest"]) for (const count of [2, 16, 200]) {
  const seed = `kr1-${course}-${count > 16 ? 4 : 2}-stable-karts`;
  const roster = people.slice(0, count);
  const direct = prepareKartRace(roster, "direct", seed);
  const eliminated = prepareKartRace(roster, "elimination", seed);
  const restored = prepareKartRace(roster, "direct", seed);
  assert.equal(direct.track.id, course);
  assert.ok(direct.drivers.every(driver => driver.endedAt > 0 && driver.laps === direct.laps));
  assert.equal(direct.selected, direct.ranked[0]);
  assert.equal(eliminated.selected, eliminated.ranked[count - 1]);
  assert.deepEqual(eliminated.standings, direct.standings);
  assert.equal(restored.commitmentId, direct.commitmentId);
  const poses: KartPose[] = [];
  readKartReplay(direct, direct.durationMs, poses);
  assert.equal(poses.length, count);
  assert.ok(poses.every(pose => Math.abs(pose.distance - direct.track.length * direct.laps) < .001));
  scenarios++;
}

const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
} });
const { useDrawStore, mergePersistedDrawState } = await import("../src/modules/participants/drawStore.ts");
const seed = "kr1-forest-3-saved-karts";
useDrawStore.setState({ participants: people.slice(0, 12) });
useDrawStore.getState().setGame("karts");
useDrawStore.getState().setMode("direct");
useDrawStore.getState().beginSession();
const expected = prepareKartRace(useDrawStore.getState().participants, "direct", seed);
useDrawStore.getState().commitRound({ seed, commitmentId: expected.commitmentId,
  expectedParticipantId: expected.selected.participant.id, expectedLandedNumber: expected.selected.number });
const saved = mergePersistedDrawState(JSON.parse(storage.get("fortuna-real-draw-v2")!).state, useDrawStore.getInitialState());
assert.equal(saved.activeSession?.game, "karts");
const recovered = prepareKartRace(saved.participants, saved.mode, saved.activeSession!.roundCommitment!.seed!);
assert.equal(recovered.commitmentId, expected.commitmentId);
useDrawStore.setState(saved);
const result = useDrawStore.getState().recordSelection(recovered.selected.participant.id, recovered.selected.number, "Kart en meta", recovered.standings);
assert.equal(result.game, "karts");
assert.equal(result.standings?.length, 12);
console.log(JSON.stringify({ tracks: 2, scenarios, drift: true, stuntBoost: true, items: true, slipstream: true, committedRoundRecovered: true }));
