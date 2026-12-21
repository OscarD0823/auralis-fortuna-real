import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  AudioLines,
  Bird,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Crosshair,
  Crown,
  Dices,
  Expand,
  Gamepad2,
  Gem,
  Gift,
  Hash,
  HelpCircle,
  History,
  Layers3,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import "./App.css";
import "./interface.css";
import "./responsive.css";
import type {
  DrawMode,
  GameId,
  GameStanding,
  MarbleDifficulty,
  MarbleFinishRule,
  Participant,
  Parity,
  RouletteEntry,
  RoundResult,
} from "./core/types";
import { CardGame } from "./games/cards/CardGame";
import { prepareCardRound, type CardAssignment } from "./games/cards/cardDeck";
import { defaultDuckRaceSettings, type DuckRacePlan } from "./games/duck-race/duckRaceEngine";
import type { PreparedKartRace } from "./games/karts/kartEngine";
import type { KartRaceSettings } from "./games/karts/kartTrack";
import { defaultCircuit } from "./shared/racing/circuits";
import { DuckHunt } from "./games/ducks/DuckHunt";
import { duckStartingLivesFromSeed } from "./games/ducks/duckCommitment";
import type { DuckContestant } from "./games/ducks/duckHuntEngine";
import {
  defaultMarbleRaceSettings,
  prepareMarbleRace,
  powerLabels,
  powersByDifficulty,
  type MarbleRacer,
  type MarbleRaceSettings,
  type MarbleTrack,
} from "./games/marbles/marbleRaceEngine";
import { RouletteWheel } from "./games/roulette/RouletteWheel";
import { createRouletteCommitment } from "./games/roulette/rouletteCommitment";
import { arrangeEliminationEntries } from "./games/roulette/rouletteEntries";
import { DrawSetup } from "./modules/draw/DrawSetup";
import { ParticipantPanel } from "./modules/participants/ParticipantPanel";
import { useDrawStore } from "./modules/participants/drawStore";
import { getDrawStorageFailure, subscribeDrawStorage } from "./modules/participants/drawStorage";
import { ResultReveal } from "./modules/results/ResultReveal";
import { resolveFinalWinner } from "./modules/results/finalWinner";
import { WinnerHistory } from "./modules/winners/WinnerHistory";
import { ResultsArchive, WinnersRibbon } from "./modules/results/ResultsArchive";
import { isGamePlayable } from "./core/gameAvailability";
import { NeutralAppearanceContext, useNeutralAppearance } from "./shared/appearance";
import { fortunaAudio } from "./shared/audio/audioEngine";
import { isTauri } from "@tauri-apps/api/core";
import { getNarrationDetail, getNarrationStatus, subscribeNarrationStatus } from "./shared/audio/narrationStatus";
import { parseAudioVolume } from "./shared/audio/audioPreferences";
import { sha256Hex } from "./shared/crypto/sha256";
import { SplashScreen } from "./shared/components/SplashScreen";
import { AppUpdater } from "./shared/components/AppUpdater";
import { AuthorCard } from "./shared/components/AuthorCard";
import { WebAppPanel } from "./shared/web/WebAppPanel";
import { currentVersion, ReleaseHistory } from "./shared/releases/ReleaseHistory";
import { GuidedTour } from "./shared/tutorial/GuidedTour";
import { gameGuides, type TutorialId } from "./shared/tutorial/tutorialContent";

const KartRace = lazy(() => import("./games/karts/KartRace").then(module => ({ default: module.KartRace })));
const DuckRace = lazy(() => import("./games/duck-race/DuckRace").then(module => ({ default: module.DuckRace })));
const MarbleRace = lazy(() => import("./games/marbles/MarbleRace").then(module => ({ default: module.MarbleRace })));
const GameDemoModal = lazy(() => import("./shared/tutorial/GameDemoModal").then(module => ({ default: module.GameDemoModal })));

const secureRandomDegrees = () => {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return (values[0] / 2 ** 32) * 360;
};

const modeLabels: Record<DrawMode, string> = {
  direct: "Ganador directo",
  elimination: "Eliminación",
};

const estimatedEliminationSeconds: Record<GameId, number> = {
  roulette: 7,
  cards: 5,
  pinball: 12,
  marbles: 17,
  ducks: 8,
  "duck-race": 30,
  karts: 42,
};

const formatEstimatedDuration = (
  game: GameId,
  participantCount: number,
  marbleDifficulty: MarbleDifficulty,
) => {
  if (participantCount < 2) return "Agrega al menos dos participantes";
  const marbleSeconds = marbleDifficulty === "easy" ? 16 : marbleDifficulty === "hard" ? 46 : 29;
  const duckSeconds = participantCount > 100
    ? 0.78
    : participantCount > 50
      ? 1.56
      : participantCount > 20
        ? 2.94
        : 6.24;
  const secondsPerElimination = game === "marbles"
    ? marbleSeconds
    : game === "ducks"
      ? duckSeconds
      : estimatedEliminationSeconds[game];
  const totalMinutes = Math.max(1, Math.ceil(((participantCount - 1) * secondsPerElimination) / 60));
  return totalMinutes === 1 ? "≈ 1 minuto" : `≈ ${totalMinutes} minutos`;
};

const numberParity = (number: number): Parity =>
  number % 2 === 0 ? "even" : "odd";

const tutorialSeenKey = (tutorialId: TutorialId) => `fortuna-real-tutorial-v2-${tutorialId}`;

type ActiveScreen = "setup" | GameId;

function App() {
  const [neutralMode, setNeutralMode] = useState(() => localStorage.getItem("fortuna-real-appearance") === "play");
  const [showResults, setShowResults] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.appearance = neutralMode ? "play" : "original";
    document.title = neutralMode ? "Zona de Juegos" : "Auralis Fortuna Real";
    localStorage.setItem("fortuna-real-appearance", neutralMode ? "play" : "original");
  }, [neutralMode]);
  const [showSplash, setShowSplash] = useState(true);
  const [screen, setScreen] = useState<ActiveScreen>("setup");
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [screen]);
  const [cardRoundKey, setCardRoundKey] = useState(0);
  const [raceRoundKey, setRaceRoundKey] = useState(0);
  const [duckRaceSettings, setDuckRaceSettings] = useState(defaultDuckRaceSettings);
  const [kartRaceSettings, setKartRaceSettings] = useState<KartRaceSettings>({ course: defaultCircuit, laps: 2 });
  const [marbleCircuitSettings, setMarbleCircuitSettings] = useState(defaultMarbleRaceSettings);
  const [kartPractice, setKartPractice] = useState(false);
  const [duckRoundKey, setDuckRoundKey] = useState(0);
  const [activeTutorial, setActiveTutorial] = useState<TutorialId | null>(null);
  const [demoGame, setDemoGame] = useState<GameId | null>(null);
  const [startupUpdateCheckComplete, setStartupUpdateCheckComplete] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [roundAnimating, setRoundAnimating] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(
    () => localStorage.getItem("fortuna-real-sound") !== "off",
  );
  const [voiceEnabled, setVoiceEnabled] = useState(
    () => localStorage.getItem("fortuna-real-voice") !== "off",
  );
  const [audioVolume, setAudioVolume] = useState(() => parseAudioVolume(localStorage.getItem("fortuna-real-volume")));
  const [spinRequest, setSpinRequest] = useState<{
    entryId: string;
    nonce: number;
    ballLandingAngle: number;
  } | null>(null);
  const [currentResult, setCurrentResult] = useState<RoundResult | null>(null);
  const pendingSelection = useRef<RouletteEntry | null>(null);
  const stopSpinSound = useRef<(() => void) | null>(null);
  const completeStartupUpdateCheck = useCallback(() => setStartupUpdateCheckComplete(true), []);

  const participants = useDrawStore((state) => state.participants);
  const eliminatedIds = useDrawStore((state) => state.eliminatedIds);
  const blockedWinnerIds = useDrawStore((state) => state.blockedWinnerIds);
  const eliminationParity = useDrawStore((state) => state.eliminationParity);
  const history = useDrawStore((state) => state.history);
  const winnerRecords = useDrawStore((state) => state.winnerRecords);
  const game = useDrawStore((state) => state.game);
  const mode = useDrawStore((state) => state.mode);
  const prize = useDrawStore((state) => state.prize);
  const marbleDifficulty = useDrawStore((state) => state.marbleDifficulty);
  const marbleFinishRule = useDrawStore((state) => state.marbleFinishRule);
  const roundNumber = useDrawStore((state) => state.roundNumber);
  const activeSession = useDrawStore((state) => state.activeSession);
  const beginSession = useDrawStore((state) => state.beginSession);
  const commitRound = useDrawStore((state) => state.commitRound);
  const cancelSession = useDrawStore((state) => state.cancelSession);
  const startDraw = useDrawStore((state) => state.startDraw);
  const recordSelection = useDrawStore((state) => state.recordSelection);
  const recordDuckSurvival = useDrawStore((state) => state.recordDuckSurvival);
  const reenableWinner = useDrawStore((state) => state.reenableWinner);
  const setMarbleDifficulty = useDrawStore((state) => state.setMarbleDifficulty);
  const setMarbleFinishRule = useDrawStore((state) => state.setMarbleFinishRule);

  const activeParticipants = useMemo(
    () => {
      const committedIds = activeSession?.status === "committed"
        ? new Set(activeSession.participantIds)
        : null;
      return participants.filter(
        (person) =>
          (!committedIds || committedIds.has(person.id))
          && !eliminatedIds.includes(person.id)
          && (committedIds ? true : !blockedWinnerIds.includes(person.id)),
      );
    },
    [activeSession, blockedWinnerIds, eliminatedIds, participants],
  );
  const previousWinnerIds = useMemo(
    () => new Set(winnerRecords.map((record) => record.participantId)),
    [winnerRecords],
  );

  const wheelEntries = useMemo<RouletteEntry[]>(() => {
    const participantEntries = activeParticipants.map((person, index) => {
      const number = index + 1;
      const parity = numberParity(number);
      return {
        id: `participant-${person.id}`,
        kind: "participant" as const,
        label: person.name,
        color: person.color,
        number,
        participantId: person.id,
        parity,
        disabled: false,
      };
    });

    if (mode !== "elimination") return participantEntries;
    return arrangeEliminationEntries(participantEntries).map((entry) =>
      entry.kind === "parity" ? { ...entry, disabled: true } : entry,
    );
  }, [activeParticipants, mode]);

  const selectableEntries = useMemo(
    () => wheelEntries.filter((entry) => !entry.disabled),
    [wheelEntries],
  );
  const latestResult = currentResult ?? history[0] ?? null;
  const sessionWinner =
    mode === "direct" ? null : history.find((result) => result.kind === "winner") ?? null;
  const duckRaceWinner = screen === "duck-race" ? resolveFinalWinner(sessionWinner, latestResult, activeParticipants.length) : null;
  const kartRaceWinner = screen === "karts" && !kartPractice ? resolveFinalWinner(sessionWinner, latestResult, activeParticipants.length) : null;
  const sessionCommitted = activeSession?.status === "committed";
  const roundLocked = roundAnimating || sessionCommitted;

  useEffect(() => {
    fortunaAudio.setEffectsEnabled(soundEnabled);
    localStorage.setItem("fortuna-real-sound", soundEnabled ? "on" : "off");
  }, [soundEnabled]);

  useEffect(() => {
    fortunaAudio.setVoiceEnabled(voiceEnabled);
    localStorage.setItem("fortuna-real-voice", voiceEnabled ? "on" : "off");
  }, [voiceEnabled]);

  useEffect(() => {
    fortunaAudio.setVolume(audioVolume);
    localStorage.setItem("fortuna-real-volume", audioVolume.toFixed(2));
  }, [audioVolume]);

  useEffect(
    () => () => {
      stopSpinSound.current?.();
      fortunaAudio.stopNarration();
    },
    [],
  );

  useEffect(() => {
    if (activeSession?.status === "committed" && screen === "setup") {
      setScreen(activeSession.game);
    }
  }, [activeSession, screen]);

  const ensureSession = useCallback((options?: { seed?: string; commitmentId?: string }) => {
    const existing = useDrawStore.getState().activeSession;
    if (existing?.status === "committed") return existing;
    return beginSession(options);
  }, [beginSession]);

  const requestCommittedCancellation = useCallback((destination: string) => {
    const current = useDrawStore.getState().activeSession;
    if (current?.status !== "committed") return true;
    const confirmed = window.confirm(
      `La sesión ${current.sessionId.slice(-8).toUpperCase()} ya está comprometida. `
      + `Si continúas, se anulará el resultado pendiente y se registrará la cancelación. ¿Quieres ${destination}?`,
    );
    if (!confirmed) return false;
    const reason = window.prompt(
      "Indica el motivo de cancelación para el registro de auditoría:",
      `Operador solicitó ${destination}`,
    )?.trim();
    if (!reason) {
      window.alert("La sesión sigue activa: el motivo de cancelación es obligatorio.");
      return false;
    }
    cancelSession(reason);
    return true;
  }, [cancelSession]);

  const enterSelectedGame = () => {
    if (activeParticipants.length < 2 || !isGamePlayable(game)) return;
    setRoundAnimating(false);
    setIsSpinning(false);
    setCurrentResult(null);
    setSpinRequest(null);
    setCardRoundKey((key) => key + 1);
    setRaceRoundKey((key) => key + 1);
    setDuckRoundKey((key) => key + 1);
    setKartPractice(false);
    setScreen(activeSession?.status === "committed" ? activeSession.game : game);
    fortunaAudio.playEnterGame();
  };

  const openKartPractice = () => {
    if (!requestCommittedCancellation("abrir la práctica de karts")) return;
    setKartPractice(true);
    setRaceRoundKey((key) => key + 1);
    setCurrentResult(null);
    setScreen("karts");
    fortunaAudio.playEnterGame();
  };

  const returnToSetup = () => {
    if (!requestCommittedCancellation("volver a la configuración")) return;
    fortunaAudio.playClick();
    stopSpinSound.current?.();
    stopSpinSound.current = null;
    pendingSelection.current = null;
    setRoundAnimating(false);
    setScreen("setup");
    setCurrentResult(null);
    setSpinRequest(null);
    setIsSpinning(false);
    if (useDrawStore.getState().activeSession?.status !== "committed") startDraw();
  };

  const startSpin = () => {
    if (
      isSpinning ||
      selectableEntries.length === 0 ||
      !!sessionWinner ||
      (mode === "elimination" && activeParticipants.length < 2)
    ) return;

    const pendingCommitment = useDrawStore.getState().activeSession?.roundCommitment;
    const freshCommitment = pendingCommitment ? null : createRouletteCommitment(selectableEntries);
    const selected = pendingCommitment
      ? selectableEntries.find((entry) => entry.participantId === pendingCommitment.expectedParticipantId)
      : freshCommitment?.selected;
    if (!selected) {
      window.alert("El compromiso pendiente no coincide con los participantes elegibles. Cancela la sesión para continuar.");
      return;
    }
    ensureSession();
    if (!pendingCommitment && freshCommitment) {
      commitRound({
        commitmentId: freshCommitment.commitmentId,
        seed: freshCommitment.seed,
        expectedParticipantId: selected.participantId ?? undefined,
        expectedLandedNumber: selected.number,
      });
    }
    setRoundAnimating(true);
    pendingSelection.current = selected;
    setCurrentResult(null);
    setIsSpinning(true);
    setSpinRequest({
      entryId: selected.id,
      nonce: Date.now(),
      ballLandingAngle: secureRandomDegrees(),
    });
    stopSpinSound.current?.();
    stopSpinSound.current = fortunaAudio.startRoulette();
  };

  const finishSpin = useCallback(() => {
    const selection = pendingSelection.current;
    if (!selection) return;

    stopSpinSound.current?.();
    stopSpinSound.current = null;
    fortunaAudio.playBallDrop();
    if (selection.kind !== "participant" || !selection.participantId) return;
    const result = recordSelection(selection.participantId, selection.number, `Número ${selection.number}`);
    setIsSpinning(false);
    setRoundAnimating(false);
    setCurrentResult(result);
    pendingSelection.current = null;

    window.setTimeout(() => {
      fortunaAudio.playResult(result.kind === "winner", result.parity);
      fortunaAudio.announceResult(result);
    }, 170);
  }, [recordSelection]);

  const finishCardSelection = useCallback((assignment: CardAssignment, position: number) => {
    const result = recordSelection(assignment.participant.id, position, assignment.label);
    setRoundAnimating(false);
    setCurrentResult(result);

    window.setTimeout(() => {
      fortunaAudio.playResult(result.kind === "winner", result.parity);
      fortunaAudio.announceResult(result);
    }, 170);
  }, [recordSelection]);

  const finishRaceSelection = useCallback((racer: { participant: Participant; number: number }, label: string, standings?: readonly GameStanding[]) => {
    const result = recordSelection(racer.participant.id, racer.number, label, standings);
    setRoundAnimating(false);
    setCurrentResult(result);
    window.setTimeout(() => {
      fortunaAudio.playResult(result.kind === "winner", result.parity);
      fortunaAudio.announceResult(result);
    }, 170);
  }, [recordSelection]);

  const finishDuckSurvival = useCallback((survivor: DuckContestant, knockoutOrder: DuckContestant[]) => {
    const winnerResult = recordDuckSurvival(
      survivor.participant.id,
      knockoutOrder.map((contestant) => ({
        participantId: contestant.participant.id,
        number: contestant.number,
      })),
    );
    setRoundAnimating(false);
    setCurrentResult(winnerResult);
    window.setTimeout(() => {
      fortunaAudio.playResult(true, winnerResult.parity);
      fortunaAudio.announceResult(winnerResult);
    }, 220);
  }, [recordDuckSurvival]);

  const closeCurrentResult = () => {
    setCurrentResult(null);
    if (screen === "cards") setCardRoundKey((key) => key + 1);
    if (screen === "marbles" || screen === "duck-race" || screen === "karts") setRaceRoundKey((key) => key + 1);
    if (screen === "ducks") setDuckRoundKey((key) => key + 1);
  };

  const allowCurrentWinnerToReturn = () => {
    if (currentResult?.kind !== "winner" || !currentResult.participantId) return;
    reenableWinner(currentResult.participantId);
    if (useDrawStore.getState().activeSession?.status !== "committed") startDraw();
    fortunaAudio.playClick();
    setCurrentResult(null);
    setCardRoundKey((key) => key + 1);
    setRaceRoundKey((key) => key + 1);
    setDuckRoundKey((key) => key + 1);
  };

  const restartSession = () => {
    if (roundLocked || (screen === "roulette" && isSpinning)) return;
    fortunaAudio.playClick();
    startDraw();
    setCurrentResult(null);
    setSpinRequest(null);
    setCardRoundKey((key) => key + 1);
    setRaceRoundKey((key) => key + 1);
    setDuckRoundKey((key) => key + 1);
  };

  const commitSeededSession = useCallback((
    seed: string,
    commitmentId: string,
    expectedParticipantId: string,
    expectedLandedNumber?: number,
  ) => {
    ensureSession();
    const currentRound = useDrawStore.getState().activeSession?.roundCommitment;
    if (currentRound) {
      if (
        currentRound.seed !== seed
        || currentRound.commitmentId !== commitmentId
        || currentRound.expectedParticipantId !== expectedParticipantId
        || currentRound.expectedLandedNumber !== expectedLandedNumber
      ) {
        throw new Error("La semilla no coincide con el compromiso persistido.");
      }
    } else {
      commitRound({ seed, commitmentId, expectedParticipantId, expectedLandedNumber });
    }
    setRoundAnimating(true);
  }, [commitRound, ensureSession]);

  const commitCardSession = useCallback((seed: string) => {
    const prepared = prepareCardRound(activeParticipants, seed);
    commitSeededSession(seed, prepared.commitmentId, prepared.selected.participant.id);
  }, [activeParticipants, commitSeededSession]);

  const commitMarbleSession = useCallback((seed: string) => {
    const prepared = prepareMarbleRace(
      activeParticipants,
      mode,
      seed,
      marbleDifficulty,
      previousWinnerIds,
      marbleFinishRule,
    );
    const proof = JSON.stringify({
      version: 3,
      track: prepared.track.signature,
      participants: activeParticipants.map((participant) => participant.id),
      selectedParticipantId: prepared.selected.participant.id,
      selectedNumber: prepared.selected.number,
      selectedDurationMs: prepared.selected.durationMs,
      mode,
      difficulty: marbleDifficulty,
      finishRule: marbleFinishRule,
    });
    commitSeededSession(
      seed,
      `MAR-${sha256Hex(proof).toUpperCase()}`,
      prepared.selected.participant.id,
      prepared.selected.number,
    );
  }, [activeParticipants, commitSeededSession, marbleDifficulty, marbleFinishRule, mode, previousWinnerIds]);

  const commitDuckRaceSession = useCallback(({ seed, commitmentId, selected }: DuckRacePlan) => {
    commitSeededSession(seed, commitmentId, selected.participant.id, selected.number);
  }, [commitSeededSession]);

  const commitKartSession = useCallback((plan: PreparedKartRace) => {
    commitSeededSession(plan.seed, plan.commitmentId, plan.selected.participant.id, plan.selected.number);
  }, [commitSeededSession]);

  const commitDuckSession = useCallback((commitmentId: string, seed: string, survivorId: string) => {
    ensureSession();
    const currentRound = useDrawStore.getState().activeSession?.roundCommitment;
    if (currentRound) {
      if (
        currentRound.commitmentId !== commitmentId
        || currentRound.seed !== seed
        || currentRound.expectedParticipantId !== survivorId
      ) {
        throw new Error("El compromiso de Patos no coincide con la ronda persistida.");
      }
    } else {
      commitRound({ commitmentId, seed, expectedParticipantId: survivorId });
    }
    setRoundAnimating(true);
  }, [commitRound, ensureSession]);

  const toggleSound = () => {
    setSoundEnabled((enabled) => {
      const nextValue = !enabled;
      fortunaAudio.setEffectsEnabled(nextValue);
      if (nextValue) fortunaAudio.playClick();
      return nextValue;
    });
  };

  const toggleFullscreen = async () => {
    try {
      fortunaAudio.playClick();
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Algunos WebView administran pantalla completa desde la ventana nativa.
    }
  };

  useEffect(() => {
    if (!startupUpdateCheckComplete || showSplash || showResults || showVersions || activeTutorial || demoGame || roundAnimating || currentResult || screen === "pinball") return;
    if (localStorage.getItem(tutorialSeenKey(screen)) === "seen") return;
    const timer = window.setTimeout(() => setActiveTutorial(screen), screen === "setup" ? 420 : 620);
    return () => window.clearTimeout(timer);
  }, [activeTutorial, currentResult, demoGame, roundAnimating, screen, showSplash, showResults, showVersions, startupUpdateCheckComplete]);

  const closeTutorial = useCallback(() => {
    if (activeTutorial) localStorage.setItem(tutorialSeenKey(activeTutorial), "seen");
    setActiveTutorial(null);
    if (activeTutorial === "setup") {
      window.setTimeout(() => document.querySelector<HTMLInputElement>('input[aria-label="Nombre del participante"]')?.focus(), 80);
    }
  }, [activeTutorial]);

  const openDemo = useCallback((selectedGame: GameId) => {
    if (!isGamePlayable(selectedGame)) return;
    setActiveTutorial(null);
    setDemoGame(selectedGame);
  }, []);

  const closeDemo = useCallback(() => {
    setDemoGame(null);
    if (screen === "setup") {
      window.setTimeout(() => document.querySelector<HTMLInputElement>('input[aria-label="Nombre del participante"]')?.focus(), 80);
    }
  }, [screen]);

  return (
    <NeutralAppearanceContext.Provider value={neutralMode}><div className="app-root">
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}

      <main className={`app-shell ${showSplash ? "app-shell--waiting" : ""}`} inert={Boolean((activeTutorial || demoGame) && !currentResult)}>
        <Topbar
          screen={screen}
          soundEnabled={soundEnabled}
          onToggleSound={toggleSound}
          voiceEnabled={voiceEnabled}
          onToggleVoice={() => setVoiceEnabled((enabled) => !enabled)}
          audioVolume={audioVolume}
          onVolumeChange={setAudioVolume}
          onToggleFullscreen={toggleFullscreen}
          tutorialDisabled={roundAnimating}
          onOpenTutorial={() => {
            setDemoGame(null);
            if (screen !== "pinball") setActiveTutorial(screen);
          }}
          onBack={returnToSetup}
          roundCommitted={roundLocked}
          onOpenResults={() => setShowResults(true)}
          onOpenVersions={() => setShowVersions(true)}
          versionsDisabled={roundAnimating || !!activeTutorial || !!demoGame || !!currentResult || showResults}
          neutralMode={neutralMode}
          onToggleAppearance={() => setNeutralMode((value) => !value)}
        />

        {screen === "setup" ? (
          <SetupScreen
            onStart={enterSelectedGame}
            game={game}
            participantCount={participants.length}
            eligibleCount={activeParticipants.length}
            mode={mode}
            marbleDifficulty={marbleDifficulty}
            onOpenDemo={openDemo}
            onKartPractice={openKartPractice}
          />
        ) : screen === "roulette" ? (
          <RouletteScreen
            participants={participants}
            activeParticipants={activeParticipants}
            blockedWinnerIds={blockedWinnerIds}
            eliminatedIds={eliminatedIds}
            eliminationParity={eliminationParity}
            entries={wheelEntries}
            selectableCount={selectableEntries.length}
            history={history}
            latestResult={latestResult}
            mode={mode}
            prize={prize}
            roundNumber={roundNumber}
            sessionWinner={sessionWinner}
            isSpinning={isSpinning}
            spinRequest={spinRequest}
            onSpin={startSpin}
            onSpinEnd={finishSpin}
            onRestart={restartSession}
            restartDisabled={roundLocked}
          />
        ) : screen === "cards" ? (
          <CardsScreen
            key={cardRoundKey}
            participants={participants}
            activeParticipants={activeParticipants}
            blockedWinnerIds={blockedWinnerIds}
            eliminatedIds={eliminatedIds}
            history={history}
            latestResult={latestResult}
            mode={mode}
            prize={prize}
            roundNumber={roundNumber}
            sessionWinner={sessionWinner}
            onCommit={commitCardSession}
            initialSeed={activeSession?.game === "cards" ? activeSession.roundCommitment?.seed : undefined}
            onSelect={finishCardSelection}
            onRestart={restartSession}
            restartDisabled={roundLocked}
          />
        ) : screen === "pinball" ? (
          <section className="panel game-maintenance"><h1>Pinball ha sido retirado</h1><p>Los resultados antiguos se conservan. Cancela la sesión pendiente para elegir otro juego.</p><button className="start-button" type="button" onClick={returnToSetup}>Volver al inicio</button></section>
        ) : screen === "marbles" ? (
          <MarblesScreen
            key={raceRoundKey}
            participants={participants}
            activeParticipants={activeParticipants}
            blockedWinnerIds={blockedWinnerIds}
            eliminatedIds={eliminatedIds}
            history={history}
            latestResult={latestResult}
            mode={mode}
            difficulty={marbleDifficulty}
            circuitSettings={marbleCircuitSettings}
            onCircuitSettingsChange={setMarbleCircuitSettings}
            finishRule={marbleFinishRule}
            prize={prize}
            roundNumber={roundNumber}
            sessionWinner={sessionWinner}
            previousWinnerIds={previousWinnerIds}
            onCommit={commitMarbleSession}
            initialSeed={activeSession?.game === "marbles" ? activeSession.roundCommitment?.seed : undefined}
            onFinish={finishRaceSelection}
            onDifficultyChange={(difficulty) => {
              if (!roundLocked) setMarbleDifficulty(difficulty);
            }}
            onFinishRuleChange={(finishRule) => {
              if (!roundLocked) setMarbleFinishRule(finishRule);
            }}
            onRestart={restartSession}
            restartDisabled={roundLocked}
          />
        ) : screen === "duck-race" ? (
          <section className="duck-race">
            <div className="stage-heading casino-stage-heading duck-race__heading">
              <div>
                <span className="eyebrow">{modeLabels[mode]} · RONDA {roundNumber}</span>
                <h1>Carrera de Patos</h1>
              </div>
              {prize && <div className="compact-prize"><Trophy size={19} /><strong>{prize}</strong></div>}
            </div>
            {duckRaceWinner || activeParticipants.length < 2 ? (
              <div className="panel duck-race__final">
                {duckRaceWinner ? <><p>Ganador final</p><h2>{duckRaceWinner.participantName}</h2></> : <p>Se necesitan al menos dos participantes habilitados.</p>}
                <button className="text-button" type="button" onClick={restartSession} disabled={roundLocked}>
                  <RotateCcw size={15} /> Reiniciar con los habilitados
                </button>
              </div>
            ) : (
              <Suspense fallback={<p className="panel" role="status">Cargando el río…</p>}>
                <DuckRace key={raceRoundKey} participants={activeParticipants} mode={mode}
                  initialSeed={activeSession?.game === "duck-race" ? activeSession.roundCommitment?.seed : undefined}
                  settings={duckRaceSettings} onSettingsChange={setDuckRaceSettings}
                  onCommit={commitDuckRaceSession} onFinish={finishRaceSelection} onRestart={restartSession} restartDisabled={roundLocked} />
              </Suspense>
            )}
          </section>
        ) : screen === "karts" ? (
          <section className="kart-screen">
            <div className="stage-heading casino-stage-heading kart-heading">
              <div><span className="eyebrow">{kartPractice ? "PRÁCTICA" : `${modeLabels[mode]} · RONDA ${roundNumber}`}</span><h1>Carrera de Karts</h1></div>
              {!kartPractice && prize && <div className="compact-prize"><Trophy size={19} /><strong>{prize}</strong></div>}
            </div>
            {kartRaceWinner || (!kartPractice && activeParticipants.length < 2) ? (
              <div className="panel duck-race__final">
                {kartRaceWinner ? <><p>Ganador final</p><h2>{kartRaceWinner.participantName}</h2></> : <p>Se necesitan al menos dos participantes habilitados.</p>}
                <button className="text-button" type="button" onClick={restartSession} disabled={roundLocked}>Reiniciar con los habilitados</button>
              </div>
            ) : <Suspense fallback={<p className="panel" role="status">Cargando circuito…</p>}>
              <KartRace key={raceRoundKey} participants={activeParticipants} mode={mode} practiceRequested={kartPractice}
                settings={kartRaceSettings} onSettingsChange={setKartRaceSettings}
                onPracticeChange={setKartPractice} initialSeed={activeSession?.game === "karts" ? activeSession.roundCommitment?.seed : undefined}
                onCommit={commitKartSession} onFinish={finishRaceSelection} onRestart={restartSession} restartDisabled={roundLocked} />
            </Suspense>}
          </section>
        ) : (
          <DucksScreen
            key={duckRoundKey}
            participants={participants}
            activeParticipants={activeParticipants}
            blockedWinnerIds={blockedWinnerIds}
            eliminatedIds={eliminatedIds}
            history={history}
            latestResult={latestResult}
            prize={prize}
            sessionWinner={sessionWinner}
            previousWinnerIds={previousWinnerIds}
            onFinish={finishDuckSurvival}
            onCommit={commitDuckSession}
            resumedCommitment={activeSession?.game === "ducks" && activeSession.roundCommitment?.seed
              ? {
                  commitmentId: activeSession.roundCommitment.commitmentId,
                  seed: activeSession.roundCommitment.seed,
                }
              : null}
            onRestart={restartSession}
            restartDisabled={roundLocked}
          />
        )}
      </main>

      {currentResult && (
        <ResultReveal
          result={currentResult}
          onClose={closeCurrentResult}
          onReenableWinner={allowCurrentWinnerToReturn}
          soundEnabled={soundEnabled || voiceEnabled}
        />
      )}
      {activeTutorial && !currentResult && <GuidedTour key={activeTutorial} tutorialId={activeTutorial} onDone={closeTutorial} canNarrate={voiceEnabled && audioVolume > 0} />}
      {demoGame && !currentResult && <Suspense fallback={null}>
        <GameDemoModal initialGame={demoGame} onDone={closeDemo} canNarrate={voiceEnabled && audioVolume > 0} />
      </Suspense>}
      {showResults && <ResultsArchive onClose={() => setShowResults(false)} />}
      {showVersions && <ReleaseHistory onClose={() => setShowVersions(false)} />}
      <AppUpdater
        blocked={showSplash || showResults || showVersions || screen !== "setup" || roundAnimating || !!activeTutorial || !!demoGame || !!currentResult}
        onStartupCheckComplete={completeStartupUpdateCheck}
      />
    </div></NeutralAppearanceContext.Provider>
  );
}

function Topbar({
  screen,
  soundEnabled,
  onToggleSound,
  voiceEnabled,
  onToggleVoice,
  audioVolume,
  onVolumeChange,
  onToggleFullscreen,
  onOpenTutorial,
  tutorialDisabled,
  onBack,
  roundCommitted,
  onOpenResults,
  onOpenVersions,
  versionsDisabled,
  neutralMode,
  onToggleAppearance,
}: {
  screen: ActiveScreen;
  soundEnabled: boolean;
  onToggleSound: () => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  audioVolume: number;
  onVolumeChange: (volume: number) => void;
  onToggleFullscreen: () => void;
  onOpenTutorial: () => void;
  tutorialDisabled: boolean;
  onBack: () => void;
  roundCommitted: boolean;
  onOpenResults: () => void;
  onOpenVersions: () => void;
  versionsDisabled: boolean;
  neutralMode: boolean;
  onToggleAppearance: () => void;
}) {
  const narrationStatus = useSyncExternalStore(subscribeNarrationStatus, getNarrationStatus);
  const narrationDetail = useSyncExternalStore(subscribeNarrationStatus, getNarrationDetail);
  const storageFailed = useSyncExternalStore(subscribeDrawStorage, getDrawStorageFailure);
  const preferences = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const menu = preferences.current;
      if (menu && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);
  const voiceLabel = isTauri() ? "Daniela High · voz integrada sin internet" : "Voz del navegador · Daniela High está en la aplicación instalada";
  return (
    <header className="topbar">
      <div className="brand-lockup" aria-label={neutralMode ? "Zona de Juegos" : "Auralis Fortuna Real"}>
        <div className="brand-mark" aria-hidden="true">
          {neutralMode ? <Gamepad2 size={21} /> : <Crown size={21} strokeWidth={1.7} />}
        </div>
        <div className="brand-name">{neutralMode ? <>Zona de <span>Juegos</span></> : <>Fortuna <span>Real</span></>}</div>
      </div>

      <div className="topbar-actions">
        {screen === "setup" ? (
          <button type="button" className="topbar-button results-open" onClick={onOpenResults} aria-label="Ver resultados"><History size={17} /> Resultados</button>
        ) : (
          <button type="button" className="topbar-button" onClick={onBack}
            aria-label={roundCommitted ? "Cancelar la ronda comprometida y volver al inicio" : "Volver al inicio"}>
            <ArrowLeft size={17} /> Inicio
          </button>
        )}
        <button className="topbar-button tutorial-help-button" type="button" disabled={tutorialDisabled} aria-label={screen === "setup" ? "Abrir tutorial del inicio" : "Abrir tutorial de este juego"} title={tutorialDisabled ? "La guía estará disponible al terminar esta ronda" : "Guía paso a paso"} onClick={onOpenTutorial}>
          <HelpCircle size={18} /> <span>Guía</span>
        </button>
        <button
          className={`topbar-button topbar-button--icon ${soundEnabled ? "is-active" : ""}`}
          type="button"
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? "Desactivar sonidos" : "Activar sonidos"}
          title={soundEnabled ? "Desactivar sonidos" : "Activar sonidos"}
          onClick={onToggleSound}
        >
          {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
        <details className="topbar-preferences" ref={preferences} onKeyDown={(event) => {
          if (event.key === "Escape" && preferences.current?.open) {
            event.stopPropagation();
            preferences.current.open = false;
            summary.current?.focus();
          }
        }}>
          <summary className="topbar-button" ref={summary} title="Ajustes y novedades"><SlidersHorizontal size={17} /> <span>Ajustes</span></summary>
          <div className="topbar-preferences__body">
            <label className="topbar-preferences__volume">
              <span>Volumen general <small>{Math.round(audioVolume * 100)} %</small></span>
              <input type="range" min="0" max="1" step="0.05" value={audioVolume} aria-label="Volumen general" onChange={(event) => onVolumeChange(Number(event.target.value))} />
            </label>
            <button type="button" className="topbar-button" aria-pressed={voiceEnabled} onClick={onToggleVoice}>
              {voiceEnabled ? <Mic size={17} /> : <MicOff size={17} />} Locución <small>{voiceEnabled ? "Activada" : "Desactivada"}</small>
            </button>
            <button type="button" className="topbar-button" title={voiceLabel} onClick={() => fortunaAudio.previewNarration()} disabled={!voiceEnabled || audioVolume <= 0 || narrationStatus === "loading"}>
              <AudioLines size={17} /> Probar voz natural
            </button>
            <button type="button" className="topbar-button" aria-pressed={neutralMode} onClick={onToggleAppearance}><Gamepad2 size={17} /> Modo juego <small>{neutralMode ? "Activado" : "Desactivado"}</small></button>
            <button type="button" className="topbar-button" onClick={onToggleFullscreen}><Expand size={17} /> Pantalla completa</button>
            <button type="button" className="topbar-button" onClick={() => {
              if (preferences.current) preferences.current.open = false;
              summary.current?.focus();
              onOpenVersions();
            }} disabled={versionsDisabled} aria-label={`Novedades e historial de versiones. Versión ${currentVersion}`}>
              <History size={17} /> Novedades <small>v{currentVersion}</small>
            </button>
            <AuthorCard />
          </div>
        </details>
      </div>
      <span className={`narration-status ${narrationStatus === "error" ? "is-error" : narrationStatus === "idle" || narrationStatus === "browser" ? "sr-only" : ""}`} role="status">
        {narrationStatus === "error" ? `Daniela High: ${narrationDetail} Pulsa Probar voz para reintentar.`
          : narrationStatus === "loading" ? "Preparando Daniela High…"
            : narrationStatus === "playing" ? "Hablando: Daniela High" : voiceLabel}
      </span>
      {storageFailed && <div className="narration-status is-error" role="alert">No se pudo guardar en este equipo. No cierres el programa: <button type="button" onClick={onOpenResults}>abre Resultados y exporta una copia</button>.</div>}
    </header>
  );
}

function SetupScreen({
  onStart,
  game,
  participantCount,
  eligibleCount,
  mode,
  marbleDifficulty,
  onOpenDemo,
  onKartPractice,
}: {
  onStart: () => void;
  game: GameId;
  participantCount: number;
  eligibleCount: number;
  mode: DrawMode;
  marbleDifficulty: MarbleDifficulty;
  onOpenDemo: (game: GameId) => void;
  onKartPractice: () => void;
}) {
  const estimatedDuration = formatEstimatedDuration(game, eligibleCount, marbleDifficulty);
  const selectedGuide = gameGuides[isGamePlayable(game) ? game : "roulette"];
  const gameChosen = useDrawStore((state) => state.setupGameChosen) && isGamePlayable(game);
  const modeChosen = useDrawStore((state) => state.setupModeChosen);
  const remaining = eligibleCount < 2 ? "Agrega o habilita al menos dos participantes."
    : !gameChosen ? "Elige un juego."
      : !modeChosen ? "Elige un modo." : null;
  return (
    <section className="setup-page">
      <h1 className="setup-heading">Preparar partida</h1>
      <div className="setup-grid">
        <ParticipantPanel />
        <div className="setup-right-column">
          <DrawSetup onOpenDemo={onOpenDemo} onKartPractice={onKartPractice} />
        </div>
      </div>
      <div className="setup-launch-bar">
        <div className="setup-launch-copy">
          <span id="setup-next-step" role="status">{remaining ?? `${eligibleCount} de ${participantCount} participantes habilitados`}</span>
          {!remaining && mode === "elimination" && <small>Duración mínima estimada: {estimatedDuration}</small>}
        </div>
        <button type="button" className="start-button setup-start-button setup-hero-start" data-tour="start-draw"
          onClick={onStart} disabled={remaining !== null} aria-describedby="setup-next-step">
          <Play size={17} fill="currentColor" /> {gameChosen ? `Entrar a ${selectedGuide.title}` : "Entrar al juego"}
        </button>
      </div>
      <div className="setup-extras">
        <details className="content-disclosure">
          <summary><Trophy size={17} /> Ganadores y premios <ChevronDown size={16} /></summary>
          <div className="content-disclosure__body">
            <WinnersRibbon />
            <WinnerHistory />
          </div>
        </details>
        <WebAppPanel />
      </div>
    </section>
  );
}

function RouletteScreen({
  participants,
  activeParticipants,
  blockedWinnerIds,
  eliminatedIds,
  eliminationParity,
  entries,
  selectableCount,
  history,
  latestResult,
  mode,
  prize,
  roundNumber,
  sessionWinner,
  isSpinning,
  spinRequest,
  onSpin,
  onSpinEnd,
  onRestart,
  restartDisabled,
}: {
  participants: Participant[];
  activeParticipants: Participant[];
  blockedWinnerIds: string[];
  eliminatedIds: string[];
  eliminationParity: Parity | null;
  entries: RouletteEntry[];
  selectableCount: number;
  history: RoundResult[];
  latestResult: RoundResult | null;
  mode: DrawMode;
  prize: string;
  roundNumber: number;
  sessionWinner: RoundResult | null;
  isSpinning: boolean;
  spinRequest: { entryId: string; nonce: number; ballLandingAngle: number } | null;
  onSpin: () => void;
  onSpinEnd: () => void;
  onRestart: () => void;
  restartDisabled: boolean;
}) {
  const cannotSpin =
    isSpinning ||
    selectableCount === 0 ||
    !!sessionWinner ||
    (mode === "elimination" && activeParticipants.length < 2);
  const neutral = useNeutralAppearance();

  return (
    <section className="casino-workspace">
      <section className="casino-stage-column">
        <div className="stage-heading casino-stage-heading">
          <div>
            <span className="eyebrow">{modeLabels[mode]} · RONDA {roundNumber}</span>
            <h1>{neutral ? "Rueda de nombres" : "Ruleta"}</h1>
          </div>
          <div className="live-badge"><span /> {isSpinning ? "PELOTA EN JUEGO" : "GIRO DE ESPERA"}</div>
        </div>

        <div className="casino-controls">
          <button
            className={`start-button casino-spin-button ${isSpinning ? "is-spinning" : ""}`}
            type="button"
            onClick={onSpin}
            disabled={cannotSpin}
          >
            {isSpinning ? (
              <><span className="spinner-dot" /> La pelota está girando…</>
            ) : sessionWinner ? (
              <><Trophy size={21} /> Sorteo finalizado</>
            ) : selectableCount === 0 ? (
              <>No hay casillas habilitadas</>
            ) : (
              <><Play size={20} fill="currentColor" /> Lanzar pelota</>
            )}
          </button>
          <button className="text-button" type="button" onClick={onRestart} disabled={isSpinning || restartDisabled}>
            <RotateCcw size={15} /> Reiniciar ronda con los habilitados
          </button>
        </div>
        <div className="roulette-stage casino-stage">
          <div className="stage-glow stage-glow--one" />
          <div className="stage-glow stage-glow--two" />
          <div className="wheel-entry-count"><strong>{entries.length}</strong> casillas visibles</div>
          <RouletteWheel
            entries={entries}
            spinRequest={spinRequest}
            isSpinning={isSpinning}
            onSpinEnd={onSpinEnd}
          />
          <div className="wheel-caption">
            <Sparkles size={16} />
            {entries.length > 32
              ? "Cada número corresponde al nombre visible en la lista lateral"
              : "Cada casilla muestra su número y el nombre correspondiente"}
          </div>
        </div>

      </section>

      <aside className="panel casino-roster-panel">
        <div className="panel-title panel-title--spread">
          <span><Users size={18} /> Participantes</span>
          <small>{activeParticipants.length}/{participants.length}</small>
        </div>
        <p className="roster-help">El número enlaza cada nombre con su casilla actual.</p>
        <div className="roster-list" aria-label="Todos los participantes del sorteo">
          {participants.map((person) => {
            const activeIndex = activeParticipants.findIndex((active) => active.id === person.id);
            const isEliminated = eliminatedIds.includes(person.id);
            const isWinner = blockedWinnerIds.includes(person.id);
            const parity = activeIndex >= 0 ? numberParity(activeIndex + 1) : null;
            const rowClasses = [
              "roster-row",
              isEliminated ? "is-eliminated" : "",
              isWinner ? "is-winner" : "",
            ].filter(Boolean).join(" ");
            const status = isWinner
              ? "Ganador"
              : isEliminated
                ? "Eliminado"
                : parity === "even"
                    ? "Par"
                    : "Impar";
            return (
              <div className={rowClasses} key={person.id}>
                <span className="roster-number">{activeIndex >= 0 ? activeIndex + 1 : "—"}</span>
                <i style={{ background: person.color }} />
                <strong title={person.name}>{person.name}</strong>
                <em>{status}</em>
              </div>
            );
          })}
        </div>
        <div className="roster-legend">
          <span><i className="even-dot" /> Pares</span>
          <span><i className="odd-dot" /> Impares</span>
        </div>
      </aside>

      <aside className="casino-info-column">
        <section className="panel casino-mode-card">
          <div className="panel-title"><Dices size={18} /> {modeLabels[mode]}</div>
          {mode === "elimination" ? (
            <div className="compact-rule">
              <div><span className="parity-token parity-token--even">PAR</span><p>Referencia visual de números pares</p></div>
              <div><span className="parity-token parity-token--odd">IMPAR</span><p>Referencia visual de números impares</p></div>
              {eliminationParity && (
                <div className="active-filter-note">
                  Filtro heredado <strong>{eliminationParity === "even" ? "PAR" : "IMPAR"}</strong>; la selección oficial sigue siendo uniforme.
                </div>
              )}
              <div className="active-filter-note">PAR e IMPAR no compiten: antes de girar se compromete uniformemente a una persona habilitada.</div>
            </div>
          ) : (
            <p className="mode-description">Cada ganador queda fuera hasta que lo habilites de nuevo.</p>
          )}
        </section>

        <section className="panel casino-prize-card">
          <div className="panel-title"><Gift size={18} /> Premio actual</div>
          <div className="compact-prize"><Trophy size={28} /><strong>{prize || "Premio sorpresa"}</strong></div>
        </section>

        <section className="panel casino-current-result">
          <div className="panel-title"><Target size={18} /> Resultado actual</div>
          {sessionWinner ? (
            <div className="mini-result mini-result--winner"><Trophy size={25} /><span>Ganador final</span><strong>{sessionWinner.participantName}</strong></div>
          ) : latestResult ? (
            <div className={`round-result-summary round-result-summary--${latestResult.kind}`}>
              <span className="landed-number"><Hash size={15} /> {latestResult.landedNumber}</span>
              <strong>{latestResult.participantName}</strong>
              <em>
                {latestResult.kind === "qualified"
                  ? `Referencia ${latestResult.parity === "even" ? "PAR" : "IMPAR"}`
                  : latestResult.kind === "parity-selected"
                    ? `Referencia ${latestResult.participantName}`
                    : latestResult.kind === "winner"
                      ? "Ganador"
                      : "Eliminado"}
              </em>
            </div>
          ) : (
            <div className="empty-result"><CircleDot size={25} /><strong>Esperando la pelota</strong><span>Lánzala para iniciar la ronda.</span></div>
          )}
        </section>

        <WinnerHistory compact />

        <section className="panel history-panel casino-history-panel">
          <div className="panel-title panel-title--spread">
            <span><History size={18} /> Historial</span><small>{history.length}</small>
          </div>
          <div className="history-list">
            {history.length === 0 ? (
              <div className="history-empty">Las rondas aparecerán aquí.</div>
            ) : (
              history.map((result) => (
                <div className="history-row casino-history-row" key={result.id}>
                  <span>R{result.round} · #{result.landedNumber}</span>
                  <strong>{result.participantName}</strong>
                  <em className={result.kind}>
                    {result.kind === "qualified"
                      ? result.parity === "even" ? "PAR" : "IMPAR"
                      : result.kind === "parity-selected"
                        ? "FILTRO"
                        : result.kind === "winner"
                          ? "GANÓ"
                          : "FUERA"}
                  </em>
                </div>
              ))
            )}
          </div>
        </section>

        <div className="casino-stats-row">
          <StatCard icon={<Users />} tone="cyan" label="Activos" value={activeParticipants.length} />
          <StatCard icon={<CheckCircle2 />} tone="green" label="Casillas" value={entries.length} />
        </div>
      </aside>
    </section>
  );
}

function CardsScreen({
  participants,
  activeParticipants,
  blockedWinnerIds,
  eliminatedIds,
  history,
  latestResult,
  mode,
  prize,
  roundNumber,
  sessionWinner,
  onCommit,
  initialSeed,
  onSelect,
  onRestart,
  restartDisabled,
}: {
  participants: Participant[];
  activeParticipants: Participant[];
  blockedWinnerIds: string[];
  eliminatedIds: string[];
  history: RoundResult[];
  latestResult: RoundResult | null;
  mode: DrawMode;
  prize: string;
  roundNumber: number;
  sessionWinner: RoundResult | null;
  onCommit: (seed: string) => void;
  initialSeed?: string;
  onSelect: (assignment: CardAssignment, position: number) => void;
  onRestart: () => void;
  restartDisabled: boolean;
}) {
  const finalWinner = resolveFinalWinner(sessionWinner, latestResult, activeParticipants.length);
  const cannotPlay = !!finalWinner || activeParticipants.length < 2;

  return (
    <section className="cards-workspace">
      <section className="cards-stage-column">
        <div className="stage-heading casino-stage-heading">
          <div>
            <span className="eyebrow">{modeLabels[mode]} · RONDA {roundNumber}</span>
            <h1>Mesa de cartas</h1>
          </div>
          <div className="live-badge"><span /> {finalWinner ? "RONDA FINALIZADA" : "MAZO VERIFICABLE"}</div>
        </div>

        {finalWinner ? (
          <div className="cards-final-state">
            <Crown size={58} />
            <span>Ganador final</span>
            <strong>{finalWinner.participantName}</strong>
            <p>El historial conserva el premio y permite habilitarlo para otro sorteo.</p>
          </div>
        ) : (
          <CardGame
            participants={activeParticipants}
            mode={mode}
            disabled={cannotPlay}
            initialSeed={initialSeed}
            onCommit={onCommit}
            onSelect={onSelect}
          />
        )}
      </section>

      <aside className="panel casino-roster-panel cards-roster-panel">
        <div className="panel-title panel-title--spread">
          <span><Users size={18} /> Participantes</span>
          <small>{activeParticipants.length}/{participants.length}</small>
        </div>
        <p className="roster-help">Todos los nombres se muestran primero en su carta asignada.</p>
        <div className="roster-list" aria-label="Participantes de la mesa de cartas">
          {participants.map((person) => {
            const activeIndex = activeParticipants.findIndex((active) => active.id === person.id);
            const isEliminated = eliminatedIds.includes(person.id);
            const isWinner = blockedWinnerIds.includes(person.id);
            return (
              <div
                className={`roster-row ${isEliminated ? "is-eliminated" : ""} ${isWinner ? "is-winner" : ""}`}
                key={person.id}
              >
                <span className="roster-number">{activeIndex >= 0 ? activeIndex + 1 : "—"}</span>
                <i style={{ background: person.color }} />
                <strong title={person.name}>{person.name}</strong>
                <em>{isWinner ? "Ganador" : isEliminated ? "Eliminado" : "En juego"}</em>
              </div>
            );
          })}
        </div>
        <button className="text-button cards-restart-button" type="button" onClick={onRestart} disabled={restartDisabled}>
          <RotateCcw size={15} /> Reiniciar con los habilitados
        </button>
      </aside>

      <aside className="casino-info-column cards-info-column">
        <section className="panel casino-mode-card">
          <div className="panel-title"><Layers3 size={18} /> {modeLabels[mode]}</div>
          <p className="mode-description">
            {mode === "direct"
              ? "La carta sellada antes de elegir entrega el premio. Su ganador queda fuera hasta que lo habilites nuevamente."
              : "La carta sellada elimina una sola persona. Después se crea un nuevo mazo verificable con quienes siguen."}
          </p>
          <div className="cards-process-mini">
            <span>1 · Ver</span><span>2 · Reunir</span><span>3 · Barajar</span><span>4 · Elegir</span>
          </div>
        </section>

        <section className="panel casino-prize-card">
          <div className="panel-title"><Gift size={18} /> Premio actual</div>
          <div className="compact-prize"><Trophy size={28} /><strong>{prize || "Premio sorpresa"}</strong></div>
        </section>

        <section className="panel casino-current-result">
          <div className="panel-title"><Target size={18} /> Resultado actual</div>
          {latestResult ? (
            <div className={`round-result-summary round-result-summary--${latestResult.kind}`}>
              <span className="landed-number card-result-symbol"><Layers3 size={16} /></span>
              <strong>{latestResult.participantName}</strong>
              <em>{latestResult.kind === "winner" ? "Ganador" : "Eliminado"}</em>
              {latestResult.selectionLabel && <small>{latestResult.selectionLabel}</small>}
            </div>
          ) : (
            <div className="empty-result"><Layers3 size={25} /><strong>Mazo preparado</strong><span>Muestra y baraja las cartas.</span></div>
          )}
        </section>

        <WinnerHistory compact />

        <section className="panel history-panel casino-history-panel cards-history-panel">
          <div className="panel-title panel-title--spread">
            <span><History size={18} /> Historial</span><small>{history.length}</small>
          </div>
          <div className="history-list">
            {history.length === 0 ? (
              <div className="history-empty">Las cartas elegidas aparecerán aquí.</div>
            ) : history.map((result) => (
              <div className="history-row casino-history-row" key={result.id}>
                <span>R{result.round} · carta {result.landedNumber}</span>
                <strong>{result.participantName}</strong>
                <em className={result.kind}>{result.kind === "winner" ? "GANÓ" : "FUERA"}</em>
              </div>
            ))}
          </div>
        </section>

        <div className="casino-stats-row">
          <StatCard icon={<Users />} tone="cyan" label="Activos" value={activeParticipants.length} />
          <StatCard icon={<Shuffle />} tone="gold" label="Cartas" value={activeParticipants.length} />
        </div>
      </aside>
    </section>
  );
}

function MarblesScreen({
  participants,
  activeParticipants,
  blockedWinnerIds,
  eliminatedIds,
  history,
  latestResult,
  mode,
  difficulty,
  circuitSettings,
  onCircuitSettingsChange,
  finishRule,
  prize,
  roundNumber,
  sessionWinner,
  previousWinnerIds,
  onCommit,
  initialSeed,
  onFinish,
  onDifficultyChange,
  onFinishRuleChange,
  onRestart,
  restartDisabled,
}: {
  participants: Participant[];
  activeParticipants: Participant[];
  blockedWinnerIds: string[];
  eliminatedIds: string[];
  history: RoundResult[];
  latestResult: RoundResult | null;
  mode: DrawMode;
  difficulty: MarbleDifficulty;
  circuitSettings: MarbleRaceSettings;
  onCircuitSettingsChange: (settings: MarbleRaceSettings) => void;
  finishRule: MarbleFinishRule;
  prize: string;
  roundNumber: number;
  sessionWinner: RoundResult | null;
  previousWinnerIds: ReadonlySet<string>;
  onCommit: (seed: string) => void;
  initialSeed?: string;
  onFinish: (racer: MarbleRacer, label: string, standings?: readonly GameStanding[]) => void;
  onDifficultyChange: (difficulty: MarbleDifficulty) => void;
  onFinishRuleChange: (finishRule: MarbleFinishRule) => void;
  onRestart: () => void;
  restartDisabled: boolean;
}) {
  const finalWinner = resolveFinalWinner(sessionWinner, latestResult, activeParticipants.length);
  const cannotPlay = !!finalWinner || activeParticipants.length < 2;
  const [trackInfo, setTrackInfo] = useState<MarbleTrack | null>(null);

  return (
    <section className="marbles-workspace">
      <section className="marbles-stage-column">
        <div className="stage-heading casino-stage-heading">
          <div>
            <span className="eyebrow">{modeLabels[mode]} · RONDA {roundNumber}</span>
            <h1>Carrera de Canicas</h1>
          </div>
        </div>

        {finalWinner ? (
          <div className="cards-final-state marbles-final-state">
            <Crown size={58} />
            <span>Ganador final</span>
            <strong>{finalWinner.participantName}</strong>
            <p>El historial conserva el premio y permite habilitarlo para otra carrera.</p>
          </div>
        ) : (
          <Suspense fallback={<p className="panel" role="status">Cargando la pista…</p>}>
            <MarbleRace
              participants={activeParticipants}
              mode={mode}
              difficulty={difficulty}
              circuitSettings={circuitSettings}
              onCircuitSettingsChange={onCircuitSettingsChange}
              finishRule={finishRule}
              disabled={cannotPlay}
              previousWinnerIds={previousWinnerIds}
              initialSeed={initialSeed}
              onCommit={onCommit}
              onDifficultyChange={onDifficultyChange}
              onFinishRuleChange={onFinishRuleChange}
              onTrackPrepared={setTrackInfo}
              onFinish={onFinish}
            />
          </Suspense>
        )}
      </section>

      <aside className="panel casino-roster-panel marbles-roster-panel">
        <div className="panel-title panel-title--spread">
          <span><Users size={18} /> Participantes</span>
          <small>{activeParticipants.length}/{participants.length}</small>
        </div>
        <p className="roster-help">Cada nombre conserva su número y color durante toda la carrera.</p>
        <div className="roster-list" aria-label="Participantes de la carrera de canicas">
          {participants.map((person) => {
            const activeIndex = activeParticipants.findIndex((active) => active.id === person.id);
            const isEliminated = eliminatedIds.includes(person.id);
            const isWinner = blockedWinnerIds.includes(person.id);
            return (
              <div
                className={`roster-row ${isEliminated ? "is-eliminated" : ""} ${isWinner ? "is-winner" : ""}`}
                key={person.id}
              >
                <span className="roster-number">{activeIndex >= 0 ? activeIndex + 1 : "—"}</span>
                <i style={{ background: person.color }} />
                <strong className="roster-champion-name" title={person.name}>{person.name}{activeIndex >= 0 && previousWinnerIds.has(person.id) && <Crown size={11} fill="currentColor" aria-label="Ganador anterior" />}</strong>
                <em>{isWinner ? "Ganador" : isEliminated ? "Eliminado" : "En carrera"}</em>
              </div>
            );
          })}
        </div>
        <button className="text-button cards-restart-button" type="button" onClick={onRestart} disabled={restartDisabled}>
          <RotateCcw size={15} /> Reiniciar con los habilitados
        </button>
      </aside>

      <aside className="casino-info-column marbles-info-column">
        <details className="content-disclosure marble-map-info-card">
          <summary><Dices size={17} /> Detalles de la pista <ChevronDown size={16} /></summary>
          <div className="content-disclosure__body">
            <p className="mode-description">
              {mode === "direct"
                ? `La canica que llegue ${finishRule === "first" ? "primera" : "última"} gana. Puedes volver a habilitar a la persona ganadora.`
                : `La canica que llegue ${finishRule === "first" ? "primera" : "última"} queda eliminada. El circuito y las vueltas se conservan para la siguiente ronda.`}
            </p>
            {trackInfo ? (
              <div className="marble-map-info-grid">
                <span><small>Semilla</small><strong>{trackInfo.signature.toUpperCase()}</strong></span>
                <span><small>Longitud</small><strong>{trackInfo.lengthRating}</strong></span>
                <span><small>Zonas</small><strong>{trackInfo.zones.length}</strong></span>
                <span><small>Secciones</small><strong>{trackInfo.sections.length}</strong></span>
                <span><small>Trampas</small><strong>{trackInfo.obstacles.length}</strong></span>
                <span><small>Poderes</small><strong>{trackInfo.powerZones.length}</strong></span>
                <span><small>Eventos</small><strong>{trackInfo.events.length}</strong></span>
                <span><small>Escala</small><strong>{trackInfo.mapScale.toFixed(2)}×</strong></span>
              </div>
            ) : (
              <div className="history-empty">{finalWinner ? "Carrera finalizada" : "Generando pista…"}</div>
            )}
            <div className="panel-title"><Sparkles size={16} /> Poderes y efectos</div>
            <div className="marble-power-legend">
              {powersByDifficulty[difficulty].map((power) => (
                <span key={power} className={`marble-power-chip marble-power-chip--${power}`}>
                  <i />{powerLabels[power]}
                </span>
              ))}
            </div>
          </div>
        </details>

        <section className="panel casino-prize-card">
          <div className="panel-title"><Gift size={18} /> Premio actual</div>
          <div className="compact-prize"><Trophy size={28} /><strong>{prize || "Premio sorpresa"}</strong></div>
        </section>

        <section className="panel casino-current-result">
          <div className="panel-title"><Target size={18} /> Resultado actual</div>
          {latestResult ? (
            <div className={`round-result-summary round-result-summary--${latestResult.kind}`}>
              <span className="landed-number marble-result-symbol"><Gem size={16} /></span>
              <strong>{latestResult.participantName}</strong>
              <em>{latestResult.kind === "winner" ? "Ganador" : "Eliminado"}</em>
              {latestResult.selectionLabel && <small>{latestResult.selectionLabel}</small>}
            </div>
          ) : (
            <div className="empty-result"><Gem size={25} /><strong>Compuerta cerrada</strong><span>Abre la salida para iniciar.</span></div>
          )}
        </section>

        <WinnerHistory compact />

        <section className="panel history-panel casino-history-panel marbles-history-panel">
          <div className="panel-title panel-title--spread">
            <span><History size={18} /> Historial</span><small>{history.length}</small>
          </div>
          <div className="history-list">
            {history.length === 0 ? (
              <div className="history-empty">Los resultados de meta aparecerán aquí.</div>
            ) : history.map((result) => (
              <div className="history-row casino-history-row" key={result.id}>
                <span>R{result.round} · canica {result.landedNumber}</span>
                <strong>{result.participantName}</strong>
                <em className={result.kind}>{result.kind === "winner" ? "GANÓ" : finishRule === "first" ? "PRIMERA" : "ÚLTIMA"}</em>
              </div>
            ))}
          </div>
        </section>

        <div className="casino-stats-row">
          <StatCard icon={<Users />} tone="cyan" label="Activos" value={activeParticipants.length} />
          <StatCard icon={<Gem />} tone="gold" label="Canicas" value={activeParticipants.length} />
        </div>
      </aside>
    </section>
  );
}

function DucksScreen({
  participants,
  activeParticipants,
  blockedWinnerIds,
  eliminatedIds,
  history,
  latestResult,
  prize,
  sessionWinner,
  previousWinnerIds,
  onFinish,
  onCommit,
  resumedCommitment,
  onRestart,
  restartDisabled,
}: {
  participants: Participant[];
  activeParticipants: Participant[];
  blockedWinnerIds: string[];
  eliminatedIds: string[];
  history: RoundResult[];
  latestResult: RoundResult | null;
  prize: string;
  sessionWinner: RoundResult | null;
  previousWinnerIds: ReadonlySet<string>;
  onFinish: (survivor: DuckContestant, knockoutOrder: DuckContestant[]) => void;
  onCommit: (commitmentId: string, seed: string, survivorId: string) => void;
  resumedCommitment: { commitmentId: string; seed: string } | null;
  onRestart: () => void;
  restartDisabled: boolean;
}) {
  const finalWinner = resolveFinalWinner(sessionWinner, latestResult, activeParticipants.length);
  const cannotPlay = !!finalWinner || activeParticipants.length < 2;
  const startingLives = resumedCommitment ? duckStartingLivesFromSeed(resumedCommitment.seed) : 1;

  return (
    <section className="ducks-workspace">
      <section className="ducks-stage-column">
        <div className="stage-heading casino-stage-heading ducks-stage-heading">
          <div>
            <span className="eyebrow">BETA · SUPERVIVENCIA · {startingLives === 1 ? "1 VIDA" : "3 VIDAS"}</span>
            <h1>Patos de Fortuna</h1>
          </div>
          <div className="live-badge"><span /> {finalWinner ? "PARTIDA FINALIZADA" : "CAMPO DE TIRO RETRO"}</div>
        </div>

        {finalWinner ? (
          <div className="cards-final-state ducks-final-state">
            <Bird size={64} />
            <span>Último pato en pie</span>
            <strong>{finalWinner.participantName}</strong>
            <p>Conservó al menos una vida. El premio ya está guardado en el salón de ganadores.</p>
          </div>
        ) : (
          <DuckHunt
            participants={activeParticipants}
            previousWinnerIds={previousWinnerIds}
            disabled={cannotPlay}
            onCommit={onCommit}
            resumedCommitment={resumedCommitment}
            onFinish={onFinish}
          />
        )}
      </section>

      <aside className="casino-info-column ducks-info-column">
        <section className="panel ducks-rule-card">
          <div className="panel-title"><Crosshair size={18} /> Reglas de supervivencia</div>
          <div className="duck-rule-steps">
            <span><b>1</b><strong>{startingLives === 1 ? "Una vida" : "Tres vidas"}</strong><small>{startingLives === 1 ? "Un impacto oficial elimina al participante revelado." : "La partida recuperada conserva sus vidas originales."}</small></span>
            <span><b>2</b><strong>Bandada completa</strong><small>Todos los supervivientes salen juntos; tres disparos por tanda.</small></span>
            <span><b>3</b><strong>Cámara fija</strong><small>El campo no se mueve mientras apuntas.</small></span>
            <span><b>4</b><strong>Orden comprometido</strong><small>El clic solo avanza el próximo impacto ya sellado.</small></span>
            <span><b>5</b><strong>Identidad protegida</strong><small>Nombre, color y corona se revelan después del impacto.</small></span>
            <span><b>6</b><strong>Poderes de pato</strong><small>Paleta, temblor o inversión visual; nunca cambian el ganador.</small></span>
            <span><b>7</b><strong>Escape y salida</strong><small>Si fallas o expira el tiempo, escapan; un impacto hace salir a todos.</small></span>
          </div>
        </section>

        <section className="panel casino-prize-card ducks-prize-card">
          <div className="panel-title"><Gift size={18} /> Premio actual</div>
          <div className="compact-prize"><Trophy size={28} /><strong>{prize || "Premio sorpresa"}</strong></div>
        </section>

        <section className="panel casino-current-result ducks-current-result">
          <div className="panel-title"><Target size={18} /> Resultado</div>
          {latestResult ? (
            <div className={`round-result-summary round-result-summary--${latestResult.kind}`}>
              <span className="landed-number"><Bird size={16} /></span>
              <strong>{latestResult.participantName}</strong>
              <em>{latestResult.kind === "winner" ? "Superviviente" : "Sin vidas"}</em>
              {latestResult.selectionLabel && <small>{latestResult.selectionLabel}</small>}
            </div>
          ) : (
            <div className="empty-result"><Bird size={25} /><strong>Bandada intacta</strong><span>Los nombres se revelan al acertar.</span></div>
          )}
        </section>

        <WinnerHistory compact />

        <section className="panel history-panel casino-history-panel ducks-history-panel">
          <div className="panel-title panel-title--spread"><span><History size={18} /> Bajas</span><small>{history.length}</small></div>
          <div className="history-list">
            {history.length === 0 ? (
              <div className="history-empty">Aquí aparecerá el orden de eliminación.</div>
            ) : history.map((result) => (
              <div className="history-row casino-history-row" key={result.id}>
                <span>Pato {result.landedNumber}</span>
                <strong>{result.participantName}</strong>
                <em className={result.kind}>{result.kind === "winner" ? "GANÓ" : "FUERA"}</em>
              </div>
            ))}
          </div>
        </section>

        <button className="text-button cards-restart-button ducks-restart" type="button" onClick={onRestart} disabled={restartDisabled}>
          <RotateCcw size={15} /> Reiniciar supervivencia
        </button>

        <div className="casino-stats-row">
          <StatCard icon={<Users />} tone="cyan" label="Cargados" value={participants.length} />
          <StatCard icon={<Bird />} tone="gold" label="En partida" value={activeParticipants.length - eliminatedIds.filter((id) => activeParticipants.some((participant) => participant.id === id)).length} />
        </div>
        {blockedWinnerIds.length > 0 && <small className="ducks-winner-note">Los ganadores anteriores siguen fuera hasta que decidas volver a incluirlos.</small>}
      </aside>
    </section>
  );
}

function StatCard({
  icon,
  label,
  value,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  tone: "red" | "gold" | "cyan" | "green";
}) {
  return (
    <article className={`stat-card stat-card--${tone}`}>
      <div>{icon}<span>{label}</span></div>
      <strong>{value}</strong>
    </article>
  );
}

export default App;
