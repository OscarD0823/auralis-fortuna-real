import type { MarbleDifficulty } from "../src/core/types.ts";
import {
  generateMarbleTrack,
  getMarbleMotion,
  marbleDifficultyConfig,
  prepareMarbleRace,
  type MarbleTrack,
  type MarblePower,
  type MarbleRacer,
  validateMarbleTrack,
  MARBLE_MIN_LEVEL_CLEARANCE_M,
  MARBLE_DECK_THICKNESS_M,
  MARBLE_LOCAL_WEATHER_PREFIX,
} from "../src/games/marbles/marbleRaceEngine.ts";
import { MARBLE_TRACK_PIECE_SPECS } from "../src/games/marbles/marbleTrackPieceKit.ts";
import { measureMarbleTrackSpace } from "./marble-layout-metrics.ts";
import { marbleLayoutIds } from "../src/games/marbles/marbleTrackLayouts.ts";

const difficulties: MarbleDifficulty[] = ["easy", "medium", "hard"];
const seedsPerDifficulty = 120;
const allSignatures = new Set<string>();
const previousDifficultyTracks = new Map<string, MarbleTrack>();
const motionPowers: readonly MarblePower[] = ["boost", "shield", "freeze", "reverse", "giant", "tiny", "restart"];
const reversingPowers = new Set<MarblePower>(["reverse", "restart"]);
const motionPowerPositions = [0.12, 0.48, 0.89] as const;
const motionSamples = 5_000;
const monotonicTolerance = 0.000001;
const maximumContinuousStep = 0.015;
const pieceSpecifications = Object.entries(MARBLE_TRACK_PIECE_SPECS);
if (
  pieceSpecifications.length !== 10
  || pieceSpecifications.some(([, spec]) => (
    spec.nominalLength < 1.8
    || spec.maximumHeight <= 0
    || spec.shoulder < 0.25
    || spec.description.length < 12
  ))
) {
  throw new Error("El kit visual de pista no contiene diez piezas modulares con dimensiones válidas.");
}

const round = (value: number, decimals = 3) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const average = (values: readonly number[]) => values.reduce((total, value) => total + value, 0) / Math.max(1, values.length);

const edgeForPoint = (x: number, y: number) => {
  if (Math.abs(y - 0.14) < 0.00001 && x < 0.21) return "left";
  if (Math.abs(y - 0.14) < 0.00001 && x > 0.79) return "right";
  return "invalid";
};

const verifyMotionContracts = () => {
  const failures: string[] = [];
  let checkedSamples = 0;
  let checkedScenarios = 0;
  let recoverySamples = 0;
  let maximumTurboInstability = 0;

  difficulties.forEach((difficulty) => {
    const track = generateMarbleTrack(`${MARBLE_LOCAL_WEATHER_PREFIX}fortuna-motion-${difficulty}`, difficulty);

    motionPowers.forEach((power, powerIndex) => {
      motionPowerPositions.forEach((powerAt, positionIndex) => {
        const durationMs = 20_000;
        const racer: MarbleRacer = {
          id: `motion-${difficulty}-${power}-${positionIndex}`,
          number: powerIndex + 1,
          participant: {
            id: `participant-${powerIndex + 1}`,
            name: `Prueba ${power}`,
            color: "#ffffff",
          },
          color: "#ffffff",
          accent: "#000000",
          durationMs,
          power,
          powerAt,
          powerTargetId: null,
          incomingPower: null,
          incomingPowerAt: 2,
          incomingPowerSourceId: null,
          comebackChance: 0.5,
          recoveryAt: 2,
          recoveryDirection: 1,
          lane: 0,
          previousWinner: false,
        };
        let previous = getMarbleMotion(racer, track, 0);
        let activeSamples = previous.powerActive ? 1 : 0;
        let scenarioFailed = false;

        for (let sample = 1; sample <= motionSamples; sample += 1) {
          const elapsedMs = durationMs * sample / motionSamples;
          const motion = getMarbleMotion(racer, track, elapsedMs);
          checkedSamples += 1;
          if (motion.powerActive) activeSamples += 1;
          if (power === "boost" && motion.powerActive) {
            maximumTurboInstability = Math.max(maximumTurboInstability, Math.abs(motion.lateralImpulse));
          }

          const numericValues = [
            motion.raw,
            motion.progress,
            motion.velocity,
            motion.lateralImpulse,
            motion.verticalOffset,
            motion.spinAngle,
            motion.radiusScale,
          ];
          const progressDelta = motion.progress - previous.progress;
          const reversalAllowed = reversingPowers.has(power);

          let reason = "";
          if (!numericValues.every(Number.isFinite)) {
            reason = "produjo un valor no finito";
          } else if (motion.raw < 0 || motion.raw > 1 || motion.progress < 0 || motion.progress > 1) {
            reason = `sali\u00f3 del rango [0,1] (raw=${motion.raw}, progress=${motion.progress})`;
          } else if (motion.raw + monotonicTolerance < previous.raw) {
            reason = `retrocedi\u00f3 el tiempo normalizado (${previous.raw} -> ${motion.raw})`;
          } else if (!reversalAllowed && progressDelta < -monotonicTolerance) {
            reason = `retrocedi\u00f3 fuera del contrato (${previous.progress} -> ${motion.progress})`;
          } else if (
            reversalAllowed
            && progressDelta < -monotonicTolerance
            && !previous.powerActive
            && !motion.powerActive
          ) {
            reason = `retrocedi\u00f3 fuera de la ventana del poder (${previous.progress} -> ${motion.progress})`;
          } else if (Math.abs(progressDelta) > maximumContinuousStep) {
            reason = `tuvo un salto discontinuo de ${progressDelta}`;
          } else if (sample < motionSamples && motion.finished) {
            reason = `termin\u00f3 antes de durationMs (${elapsedMs}ms)`;
          } else if (motion.verticalOffset < 0 || motion.radiusScale <= 0) {
            reason = `produjo geometr\u00eda inv\u00e1lida (vertical=${motion.verticalOffset}, radius=${motion.radiusScale})`;
          }

          if (reason && !scenarioFailed) {
            failures.push(`${difficulty}/${power}@${powerAt}, muestra ${sample}/${motionSamples}: ${reason}.`);
            scenarioFailed = true;
          }
          previous = motion;
        }

        const beforeFinish = getMarbleMotion(racer, track, durationMs - durationMs / motionSamples);
        const atFinish = getMarbleMotion(racer, track, durationMs);
        if (!scenarioFailed && activeSamples === 0) {
          failures.push(`${difficulty}/${power}@${powerAt}: el poder nunca estuvo activo.`);
        } else if (!scenarioFailed && beforeFinish.progress < 1 - maximumContinuousStep) {
          failures.push(`${difficulty}/${power}@${powerAt}: lleg\u00f3 al \u00faltimo frame en ${beforeFinish.progress}, demasiado lejos de meta.`);
        } else if (!scenarioFailed && (!atFinish.finished || atFinish.progress !== 1 || atFinish.raw !== 1)) {
          failures.push(`${difficulty}/${power}@${powerAt}: no lleg\u00f3 exactamente al 100% en durationMs.`);
        }
        checkedScenarios += 1;
      });
    });

    const recoveryDurationMs = 22_000;
    const recoveryRacer: MarbleRacer = {
      id: `recovery-${difficulty}`,
      number: 99,
      participant: { id: `recovery-participant-${difficulty}`, name: "Prueba rescate", color: "#ff793d" },
      color: "#ff793d",
      accent: "#ffb04c",
      durationMs: recoveryDurationMs,
      power: "boost",
      powerAt: 0.2,
      powerTargetId: null,
      incomingPower: null,
      incomingPowerAt: 2,
      incomingPowerSourceId: null,
      comebackChance: 0.9,
      recoveryAt: 0.48,
      recoveryDirection: -1,
      lane: 0,
      previousWinner: false,
    };
    let previousRecovery = getMarbleMotion(recoveryRacer, track, 0);
    let sawRecovery = false;
    let sawVisibleLift = false;
    let sawReturnNearStart = false;
    for (let sample = 1; sample <= motionSamples; sample += 1) {
      const motion = getMarbleMotion(recoveryRacer, track, recoveryDurationMs * sample / motionSamples);
      const delta = motion.progress - previousRecovery.progress;
      if (motion.recovering) {
        sawRecovery = true;
        recoverySamples += 1;
        if (motion.recoveryLift > 0.25 && Math.abs(motion.lateralImpulse) > 1) sawVisibleLift = true;
      }
      if (sawRecovery && motion.progress < 0.035) sawReturnNearStart = true;
      if (Math.abs(delta) > maximumContinuousStep) {
        failures.push(`${difficulty}/rescate, muestra ${sample}/${motionSamples}: salto discontinuo de ${delta}.`);
        break;
      }
      previousRecovery = motion;
    }
    const recoveryFinish = getMarbleMotion(recoveryRacer, track, recoveryDurationMs);
    if (!sawRecovery || !sawVisibleLift || !sawReturnNearStart || !recoveryFinish.finished || recoveryFinish.progress !== 1) {
      failures.push(`${difficulty}/rescate: faltó el arco de rescate visible, el retorno al inicio o la llegada final.`);
    }
    checkedScenarios += 1;
  });

  if (failures.length > 0) {
    throw new Error(`Contrato de movimiento de canicas incumplido:\n- ${failures.slice(0, 24).join("\n- ")}`);
  }
  if (maximumTurboInstability < 1.8) {
    throw new Error(`Turbo no produce suficiente descontrol lateral (${maximumTurboInstability}).`);
  }

  return {
    scenarios: checkedScenarios,
    samples: checkedSamples,
    powers: motionPowers,
    recoverySamples,
    maximumTurboInstability: round(maximumTurboInstability),
    maximumContinuousStep,
    finishAtDurationMs: true,
  };
};

const reports = difficulties.map((difficulty) => {
  const config = marbleDifficultyConfig[difficulty];
  const coverages: number[] = [];
  const bridgeCounts: number[] = [];
  const pointCounts: number[] = [];
  const generationTimes: number[] = [];
  const signatures = new Set<string>();
  const modules = new Set<string>();
  const eventTypes = new Set<string>();
  const elevationPeaks: number[] = [];
  const starts = { left: 0, right: 0, invalid: 0 };
  const layouts = { canyon: 0, spiral: 0, clover: 0 };
  let minimumCorridorGap = Infinity;
  let minimumLevelClearance = Infinity;
  const sampleSeeds: Array<{ seed: string; signature: string; coverage: number; bridges: number }> = [];

  for (let index = 0; index < seedsPerDifficulty; index += 1) {
    const seed = `${MARBLE_LOCAL_WEATHER_PREFIX}fortuna-${String(index + 1).padStart(3, "0")}`;
    const startedAt = performance.now();
    const track = generateMarbleTrack(seed, difficulty);
    generationTimes.push(performance.now() - startedAt);
    const validation = validateMarbleTrack(track);
    const xs = track.points.map((point) => point.x);
    const ys = track.points.map((point) => point.y);
    const coverage = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    const bridges = track.sections.filter((section) => section.bridgeLift > 0).length;
    const elevationPeak = Math.max(...track.points.map((point) => point.elevation ?? 0));
    const previousTrack = previousDifficultyTracks.get(seed);
    if (previousTrack && (
      track.layout !== previousTrack.layout
      || track.trackWidth >= previousTrack.trackWidth
      || track.lengthMeters <= previousTrack.lengthMeters
      || track.obstacles.length <= previousTrack.obstacles.length
      || elevationPeak <= (previousTrack.points[0].elevation ?? 0)
    )) {
      throw new Error(`${seed}/${difficulty}: el mapa debe conservar su familia y ser más largo, alto, estrecho y concurrido.`);
    }
    previousDifficultyTracks.set(seed, track);
    const edge = edgeForPoint(track.points[0].x, track.points[0].y);
    layouts[track.layout] += 1;
    if (track.layout === "canyon") starts[edge] += 1;
    const space = measureMarbleTrackSpace(track);
    minimumCorridorGap = Math.min(minimumCorridorGap, space.minimumGap);
    if (space.comparisons === 0 || space.minimumGap < 3 || space.minimumCrossingClearance < MARBLE_MIN_LEVEL_CLEARANCE_M) {
      throw new Error(`${seed}/${track.layout}: separación insuficiente; ${JSON.stringify(space)}.`);
    }
    if (track.lengthMeters < 80) throw new Error(`${seed}: recorrido demasiado corto.`);
    // Compare actual elevations halfway across each terrace, away from its joining bend.
    const terraceCenters = Array.from({ length: track.layout === "canyon" ? config.rows : 0 }, (_, row) => {
      const y = 0.14 + row * 0.72 / (config.rows - 1);
      return track.points.reduce((best, point) =>
        Math.hypot(point.x - 0.5, (point.y - y) * 3) < Math.hypot(best.x - 0.5, (best.y - y) * 3) ? point : best);
    });
    terraceCenters.slice(1).forEach((point, row) => {
      const clearance = (terraceCenters[row].elevation ?? 0) - (point.elevation ?? 0) - MARBLE_DECK_THICKNESS_M;
      minimumLevelClearance = Math.min(minimumLevelClearance, clearance);
      if (clearance < MARBLE_MIN_LEVEL_CLEARANCE_M) throw new Error(`${seed}: solo ${clearance} m entre niveles; se exigen 30 cm libres.`);
    });
    if (track.points.some((point, i) => i > 0 && (point.elevation ?? 0) > (track.points[i - 1].elevation ?? 0))) {
      throw new Error(`${seed}: el descenso tiene un salto hacia arriba.`);
    }
    const horizontalRowClearance = 0.72 / (config.rows - 1) * 21 * config.mapScale - track.trackWidth / 33;
    if (horizontalRowClearance < 3) throw new Error(`${seed}: falta espacio lateral para pasar la cámara.`);

    const connectorsValid = track.sections.every((section, sectionIndex) => {
      const previous = sectionIndex > 0 ? track.sections[sectionIndex - 1] : null;
      return section.connectorGap <= 0.0001
        && (previous === null || previous.endPointIndex === section.startPointIndex)
        && (previous === null || Math.abs(previous.exitHeading - section.entryHeading) <= 0.0002)
        && (section.bridgeLift > 0 ? section.clearance <= 0.071 : section.clearance >= 0.069);
    });

    if (
      !validation.valid
      || !connectorsValid
      || coverage < 0.18
      || (track.layout === "canyon" && edge === "invalid")
      || track.sections.length !== config.sectionCount
      || track.points.length <= track.sections.length * 4
      || track.obstacles.length < config.obstacleMin
      || track.obstacles.length > config.obstacleMax
      || track.powerZones.length !== config.powerZones
      || track.events.length !== config.eventCount
      || track.mapScale !== config.mapScale
      || track.events.some((event) => event.startProgress >= event.endProgress || event.intensity <= 0)
      || signatures.has(track.signature)
      || allSignatures.has(track.signature)
    ) {
      throw new Error(`Semilla inválida: ${seed} (${track.signature}).`);
    }

    if (index < 6) {
      const repeated = generateMarbleTrack(seed, difficulty);
      if (repeated.signature !== track.signature || JSON.stringify(repeated.points) !== JSON.stringify(track.points)) {
        throw new Error(`La semilla ${seed} no se reprodujo exactamente.`);
      }
    }

    track.sections.forEach((section) => modules.add(section.moduleId));
    track.events.forEach((event) => eventTypes.add(event.type));
    signatures.add(track.signature);
    allSignatures.add(track.signature);
    coverages.push(coverage);
    bridgeCounts.push(bridges);
    elevationPeaks.push(elevationPeak);
    pointCounts.push(track.points.length);
    if (sampleSeeds.length < 4 && index % 29 === 0) {
      sampleSeeds.push({ seed, signature: track.signature, coverage: round(coverage), bridges });
    }
  }

  if (starts.left === 0 || starts.right === 0) {
    throw new Error(`La dificultad ${difficulty} no generó ambas orientaciones de descenso.`);
  }
  for (const layout of marbleLayoutIds) {
    if (layouts[layout] < 12) throw new Error(`${difficulty}: falta variedad real de geometría (${layout}).`);
  }
  const expectedEventTypes = difficulty === "easy" ? 2 : 3;
  if (eventTypes.size < expectedEventTypes) {
    throw new Error(`La dificultad ${difficulty} no generó suficiente variedad de eventos (${eventTypes.size}/${expectedEventTypes}).`);
  }

  return {
    difficulty,
    seeds: signatures.size,
    modulesUsed: modules.size,
    mapScale: config.mapScale,
    eventCount: config.eventCount,
    eventTypes: [...eventTypes].sort(),
    maximumElevation: round(Math.max(...elevationPeaks)),
    minimumLevelClearanceM: round(minimumLevelClearance),
    startEdges: starts,
    layouts,
    minimumCorridorGapM: round(minimumCorridorGap),
    coverage: {
      minimum: round(Math.min(...coverages)),
      average: round(average(coverages)),
      maximum: round(Math.max(...coverages)),
    },
    bridges: {
      minimum: Math.min(...bridgeCounts),
      average: round(average(bridgeCounts), 1),
      maximum: Math.max(...bridgeCounts),
    },
    points: {
      minimum: Math.min(...pointCounts),
      average: round(average(pointCounts), 1),
      maximum: Math.max(...pointCounts),
    },
    generationMs: {
      average: round(average(generationTimes), 2),
      maximum: round(Math.max(...generationTimes), 2),
    },
    sampleSeeds,
  };
});

const finishRuleParticipants = [
  { id: "finish-a", name: "Ana", color: "#09e0df" },
  { id: "finish-b", name: "Bruno", color: "#f6bd35" },
  { id: "finish-c", name: "Carla", color: "#ef6b45" },
];
const firstRuleRace = prepareMarbleRace(finishRuleParticipants, "direct", "finish-rule-proof", "medium", new Set(), "first");
const lastRuleRace = prepareMarbleRace(finishRuleParticipants, "direct", "finish-rule-proof", "medium", new Set(), "last");
if (
  firstRuleRace.selected.durationMs !== Math.min(...firstRuleRace.racers.map((racer) => racer.durationMs))
  || lastRuleRace.selected.durationMs !== Math.max(...lastRuleRace.racers.map((racer) => racer.durationMs))
  || firstRuleRace.selected.id === lastRuleRace.selected.id
) {
  throw new Error("La regla Primero/Último no selecciona los extremos reales de la carrera.");
}

const motionContracts = verifyMotionContracts();

for (let index = 1; index < difficulties.length; index += 1) {
  const previous = marbleDifficultyConfig[difficulties[index - 1]];
  const current = marbleDifficultyConfig[difficulties[index]];
  if (
    current.sectionCount <= previous.sectionCount
    || current.obstacleMin <= previous.obstacleMin
    || current.eventCount <= previous.eventCount
    || current.mapScale <= previous.mapScale
    || current.maximumElevation <= previous.maximumElevation
    || current.maximumBridgeLift <= previous.maximumBridgeLift
    || current.durationBaseMs <= previous.durationBaseMs
  ) {
    throw new Error(`La dificultad ${difficulties[index]} no aumenta todas las dimensiones de la carrera.`);
  }
}

console.log(JSON.stringify({
  totalSeeds: allSignatures.size,
  deterministicRepetitions: difficulties.length * 6,
  modularPieceKit: pieceSpecifications.map(([type, spec]) => ({ type, ...spec })),
  motionContracts,
  finishRules: { first: firstRuleRace.selected.number, last: lastRuleRace.selected.number },
  reports,
}, null, 2));
