import {
  Bird,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Flag,
  Gem,
  Layers3,
  Trophy,
  UsersRound,
  Waves,
} from "lucide-react";
import type { GameId } from "../../core/types";
import { useNeutralAppearance } from "../../shared/appearance";
import { isGamePlayable } from "../../core/gameAvailability";
import { gameGuides } from "../../shared/tutorial/tutorialContent";
import { useDrawStore } from "../participants/drawStore";

export function DrawSetup({ onOpenDemo, onKartPractice }: { onOpenDemo: (game: GameId) => void; onKartPractice: () => void }) {
  const neutral = useNeutralAppearance();
  const game = useDrawStore((state) => state.game);
  const mode = useDrawStore((state) => state.mode);
  const gameChosen = useDrawStore((state) => state.setupGameChosen);
  const modeChosen = useDrawStore((state) => state.setupModeChosen);
  const prize = useDrawStore((state) => state.prize);
  const marbleFinishRule = useDrawStore((state) => state.marbleFinishRule);
  const setGame = useDrawStore((state) => state.setGame);
  const setMode = useDrawStore((state) => state.setMode);
  const setPrize = useDrawStore((state) => state.setPrize);
  const setMarbleFinishRule = useDrawStore((state) => state.setMarbleFinishRule);
  const selectedGuide = gameGuides[isGamePlayable(game) ? game : "roulette"];
  return (
    <div className="setup-options-stack">
      <section className="panel setup-choice-panel">
        <div className="section-heading">
          <h2>Juego</h2>
        </div>
        <div className="game-options game-options--large" data-tour="game-picker" role="radiogroup" aria-label="Juego del sorteo">
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "roulette"}
            className={`game-option ${gameChosen && game === "roulette" ? "is-active" : ""}`}
            onClick={() => setGame("roulette")}
          >
            <CircleDot size={22} />
            <span>{neutral ? "Rueda de nombres" : "Ruleta"}</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "cards"}
            className={`game-option ${gameChosen && game === "cards" ? "is-active" : ""}`}
            onClick={() => setGame("cards")}
          >
            <Layers3 size={22} />
            <span>Cartas</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "marbles"}
            className={`game-option ${gameChosen && game === "marbles" ? "is-active" : ""}`}
            onClick={() => setGame("marbles")}
          >
            <Gem size={22} />
            <span>Canicas</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "ducks"}
            className={`game-option game-option--beta game-option--ducks ${gameChosen && game === "ducks" ? "is-active" : ""}`}
            onClick={() => {
              setGame("ducks");
              setMode("elimination");
            }}
          >
            <Bird size={22} />
            <span>Patos Retro</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "duck-race"}
            className={`game-option game-option--duck-race ${gameChosen && game === "duck-race" ? "is-active" : ""}`}
            onClick={() => setGame("duck-race")}
          >
            <Waves size={22} />
            <span>Carrera de Patos</span>
          </button>
          <button type="button" role="radio" aria-checked={gameChosen && game === "karts"}
            className={`game-option game-option--karts ${gameChosen && game === "karts" ? "is-active" : ""}`}
            onClick={() => setGame("karts")}>
            <Flag size={22} />
            <span>Carrera de Karts</span>
          </button>
        </div>
        <div className="selected-game-guide" data-tour="game-guide">
          <p>{gameChosen ? selectedGuide.summary : "Puedes probar los juegos antes de cargar nombres."}</p>
          {game === "karts" ? <button type="button" onClick={onKartPractice}>Practicar conducción <ChevronRight size={16} /></button>
            : <button type="button" disabled={!isGamePlayable(game)} onClick={() => onOpenDemo(game)} aria-label={`Ver demostración paso a paso de ${selectedGuide.title}`}>
              Ver demostración <ChevronRight size={16} />
            </button>}
        </div>
      </section>

      <section className="panel setup-choice-panel mode-choice-panel" data-tour="mode-picker">
        <div className="section-heading">
          <h2>Modo de partida</h2>
        </div>
        <div className="mode-options mode-options--two" role="radiogroup" aria-label="Modo del sorteo">
          <button
            type="button"
            role="radio"
            aria-checked={modeChosen && mode === "direct"}
            className={modeChosen && mode === "direct" ? "is-active" : ""}
            onClick={() => setMode("direct")}
            disabled={game === "ducks"}
            title={game === "ducks" ? "Patos Retro siempre se juega como supervivencia" : undefined}
          >
            <Trophy size={22} />
            <span>
              <strong>Ganador directo</strong>
              <small>Varios premios sin repetir ganador</small>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={modeChosen && mode === "elimination"}
            className={modeChosen && mode === "elimination" ? "is-active" : ""}
            onClick={() => setMode("elimination")}
          >
            <UsersRound size={22} />
            <span>
              <strong>Eliminación</strong>
              <small>{game === "roulette" ? "Incluye las casillas PAR e IMPAR" : game === "marbles" ? "La última canica queda eliminada" : game === "ducks" ? "Una vida; gana el último en pie" : game === "duck-race" || game === "karts" ? "Sale el último de la clasificación" : "Una carta sale en cada ronda"}</small>
            </span>
          </button>
        </div>

        {gameChosen && game === "marbles" && (
          <div className="marble-finish-choice">
            <div className="marble-finish-choice__heading">
              <Flag size={17} />
              <strong>Posición que decide el resultado</strong>
            </div>
            <div className="marble-finish-choice__options" role="radiogroup" aria-label="Posición de llegada que decide el resultado de Canicas">
              <button type="button" role="radio" aria-checked={marbleFinishRule === "first"} className={marbleFinishRule === "first" ? "is-active" : ""} onClick={() => setMarbleFinishRule("first")}>
                <Trophy size={19} /><span><strong>Primero</strong><small>{mode === "direct" ? "La primera canica gana" : "La primera canica sale"}</small></span>
              </button>
              <button type="button" role="radio" aria-checked={marbleFinishRule === "last"} className={marbleFinishRule === "last" ? "is-active" : ""} onClick={() => setMarbleFinishRule("last")}>
                <Flag size={19} /><span><strong>Último</strong><small>{mode === "direct" ? "La última canica gana" : "La última canica sale"}</small></span>
              </button>
            </div>
          </div>
        )}

        <label className="prize-input prize-input--setup">
          <span>Premio <small>Opcional</small></span>
          <input
            value={prize}
            onChange={(event) => setPrize(event.target.value.slice(0, 60))}
            placeholder="Ej. Cena para dos"
          />
        </label>
        {gameChosen && modeChosen && (mode === "direct" || game === "roulette" || game === "cards" || game === "ducks") && (
          <details className="setup-rules">
            <summary>Cómo se decide el resultado <ChevronDown size={15} /></summary>
            {game === "ducks" ? <p>El resultado y el orden de impactos se sellan antes de soltar la bandada. Cada acierto revela el siguiente impacto oficial.</p>
              : mode === "direct" ? <p>Cada ganador queda fuera de las siguientes rondas hasta que pulses «Volver a incluir». Los premios quedan guardados en Resultados.</p>
                : game === "cards" ? <p>El resultado se sella antes de elegir una carta boca abajo. El mazo se reconstruye con quienes continúan.</p>
                  : <p>Cada persona habilitada tiene la misma probabilidad de salir. Las casillas PAR e IMPAR sirven de referencia visual.</p>}
          </details>
        )}
      </section>
    </div>
  );
}
