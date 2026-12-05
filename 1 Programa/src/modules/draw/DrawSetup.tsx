import {
  Bird,
  BookOpen,
  Check,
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
  const selectedIcon = game === "roulette"
    ? <CircleDot size={24} />
    : game === "cards"
      ? <Layers3 size={24} />
      : game === "marbles"
          ? <Gem size={24} />
          : game === "duck-race" ? <Waves size={24} /> : game === "karts" ? <Flag size={24} /> : <Bird size={24} />;

  return (
    <div className="setup-options-stack">
      <section className="panel setup-choice-panel">
        <div className="section-heading">
          <span className="step-number">2</span>
          <div>
            <h2>Elegir juego</h2>
            <p>Elige cómo se decidirá el sorteo.</p>
          </div>
        </div>
        <div className="game-options game-options--large" data-tour="game-picker" role="radiogroup" aria-label="Juego del sorteo">
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "roulette"}
            className={`game-option ${gameChosen && game === "roulette" ? "is-active" : ""}`}
            onClick={() => setGame("roulette")}
          >
            <CircleDot size={30} />
            <span>{neutral ? "Rueda de nombres" : "Ruleta"}</span>
            <small>Disponible</small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "cards"}
            className={`game-option ${gameChosen && game === "cards" ? "is-active" : ""}`}
            onClick={() => setGame("cards")}
          >
            <Layers3 size={29} />
            <span>Cartas</span>
            <small>Disponible</small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "marbles"}
            className={`game-option ${gameChosen && game === "marbles" ? "is-active" : ""}`}
            onClick={() => setGame("marbles")}
          >
            <Gem size={29} />
            <span>Canicas</span>
            <small>Pistas y desniveles</small>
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
            <Bird size={29} />
            <span>Patos Retro</span>
            <small>BETA · supervivencia</small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={gameChosen && game === "duck-race"}
            className={`game-option game-option--duck-race ${gameChosen && game === "duck-race" ? "is-active" : ""}`}
            onClick={() => setGame("duck-race")}
          >
            <Waves size={29} />
            <span>Carrera de Patos</span>
            <small>Ríos y obstáculos</small>
          </button>
          <button type="button" role="radio" aria-checked={gameChosen && game === "karts"}
            className={`game-option game-option--karts ${gameChosen && game === "karts" ? "is-active" : ""}`}
            onClick={() => setGame("karts")}>
            <Flag size={29} />
            <span>Carrera de Karts</span>
            <small>Circuitos y turbos</small>
          </button>
        </div>
        <div className="selected-game-guide" data-tour="game-guide">
          <div className="selected-game-guide__icon">{selectedIcon}</div>
          <div className="selected-game-guide__copy">
            <span><BookOpen size={14} /> Así funciona {selectedGuide.title}</span>
            <strong>{selectedGuide.summary}</strong>
            <div>
              {selectedGuide.steps.slice(0, 3).map((step) => <small key={step.title}><Check size={12} /> {step.title}</small>)}
            </div>
          </div>
          {game === "karts" ? <button type="button" onClick={onKartPractice}>Practicar conducción <ChevronRight size={16} /></button>
            : <button type="button" disabled={!isGamePlayable(game)} onClick={() => onOpenDemo(game)} aria-label={`Ver demostración paso a paso de ${selectedGuide.title}`}>
              Ver demo paso a paso <ChevronRight size={16} />
            </button>}
        </div>
      </section>

      <section className="panel setup-choice-panel mode-choice-panel" data-tour="mode-picker">
        <div className="section-heading">
          <span className="step-number">3</span>
          <div>
            <h2>Elegir modo</h2>
            <p>Define cómo se resolverá cada tirada</p>
          </div>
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

        {mode === "elimination" && game === "roulette" && (
          <div className="casino-rule-preview elimination-rule-preview">
            <span className="parity-token parity-token--even">PAR</span>
            <p>Referencia visual para reconocer números pares; no cambia quién puede salir.</p>
            <span className="parity-token parity-token--odd">IMPAR</span>
            <p>Antes de girar se compromete uniformemente una persona habilitada. PAR e IMPAR no participan en la selección.</p>
          </div>
        )}

        {mode === "elimination" && game === "cards" && (
          <div className="direct-rule-preview cards-rule-preview">
            <Layers3 size={17} />
            <p>Las cartas se muestran, se reúnen, se barajan y se reparten boca abajo. El resultado se sella antes de elegir una posición; el mazo se reconstruye con quienes continúan.</p>
          </div>
        )}

        {game === "marbles" && (
          <div className="marble-finish-choice">
            <div className="marble-finish-choice__heading">
              <Flag size={17} />
              <span><strong>¿Qué posición decide?</strong><small>Elige antes de entrar; el resultado se sella al iniciar la carrera.</small></span>
            </div>
            <div className="marble-finish-choice__options" role="radiogroup" aria-label="Posición de llegada que decide el resultado de Canicas">
              <button type="button" role="radio" aria-checked={marbleFinishRule === "first"} className={marbleFinishRule === "first" ? "is-active" : ""} onClick={() => setMarbleFinishRule("first")}>
                <Trophy size={19} /><span><strong>Primero</strong><small>{mode === "direct" ? "La primera canica gana" : "La primera canica sale"}</small></span>
              </button>
              <button type="button" role="radio" aria-checked={marbleFinishRule === "last"} className={marbleFinishRule === "last" ? "is-active" : ""} onClick={() => setMarbleFinishRule("last")}>
                <Flag size={19} /><span><strong>Último</strong><small>{mode === "direct" ? "La última canica gana" : "La última canica sale"}</small></span>
              </button>
            </div>
            <div className="direct-rule-preview marbles-rule-preview">
              <Gem size={17} />
              <p>Fácil usa un recorrido corto; Media amplía mapa y altura; Difícil añade más niveles, trampas y eventos extremos.</p>
            </div>
          </div>
        )}

        {game === "ducks" && (
          <div className="direct-rule-preview ducks-rule-preview">
            <Bird size={17} />
            <p>El superviviente y el orden de impactos se comprometen antes de soltar la bandada. Cada acierto solo revela y representa el siguiente impacto oficial.</p>
          </div>
        )}

        {mode === "direct" && game !== "ducks" && (
          <div className="direct-rule-preview">
            <Trophy size={17} />
            <p>Cada ganador queda fuera de las siguientes rondas hasta que pulses “Volver a incluir”. Sus premios se guardan aunque cambies de juego o de modo.</p>
          </div>
        )}

        <label className="prize-input prize-input--setup">
          <span>Premio de la siguiente tirada</span>
          <input
            value={prize}
            onChange={(event) => setPrize(event.target.value.slice(0, 60))}
            placeholder="Ej. Cena para dos"
          />
        </label>
      </section>
    </div>
  );
}
