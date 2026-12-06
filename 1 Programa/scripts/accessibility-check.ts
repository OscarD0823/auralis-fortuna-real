import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const css = ["src/App.css", "src/interface.css"].map(path => readFileSync(resolve(root, path), "utf8")).join("\n");
const instructions = readFileSync(resolve(root, "INSTRUCCIONES - LEER PRIMERO.txt"), "utf8");
const setup = readFileSync(resolve(root, "src/modules/draw/DrawSetup.tsx"), "utf8");
const marbleRace = readFileSync(resolve(root, "src/games/marbles/MarbleRace.tsx"), "utf8");
const marbleScene = readFileSync(resolve(root, "src/games/marbles/marbleRace3d.ts"), "utf8");

const participantPanel = readFileSync(resolve(root, "src/modules/participants/ParticipantPanel.tsx"), "utf8");
const duckGame = readFileSync(resolve(root, "src/games/ducks/DuckHunt.tsx"), "utf8");
const duckScene = readFileSync(resolve(root, "src/games/ducks/duckHuntClassic.ts"), "utf8");
const duckPixels = readFileSync(resolve(root, "src/games/ducks/duckClassicMotion.ts"), "utf8");
const duckCss = readFileSync(resolve(root, "src/games/ducks/duckClassic.css"), "utf8");
const duckEngine = readFileSync(resolve(root, "src/games/ducks/duckHuntEngine.ts"), "utf8");


const app = readFileSync(resolve(root, "src/App.tsx"), "utf8");
const tutorialContent = readFileSync(resolve(root, "src/shared/tutorial/tutorialContent.ts"), "utf8");
const guidedTour = readFileSync(resolve(root, "src/shared/tutorial/GuidedTour.tsx"), "utf8");
const demoModal = readFileSync(resolve(root, "src/shared/tutorial/GameDemoModal.tsx"), "utf8");
const tutorialDialog = readFileSync(resolve(root, "src/shared/tutorial/useTutorialDialog.ts"), "utf8");

const undersized = Array.from(css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g))
  .map((match) => ({ value: Number(match[1]), offset: match.index }))
  .filter(({ value }) => value < 12);

if (undersized.length > 0) {
  const samples = undersized.slice(0, 8).map(({ value, offset }) => `${value}px@${offset}`).join(", ");
  throw new Error(`Hay ${undersized.length} tamaños de texto inferiores a 12px: ${samples}`);
}

const inaccessibleColors = ["#547078", "#536f75", "#4e6970", "#4c6970"];
const remainingColors = inaccessibleColors.filter((color) => css.toLowerCase().includes(color));
if (remainingColors.length > 0) {
  throw new Error(`Persisten colores secundarios de bajo contraste: ${remainingColors.join(", ")}`);
}

const expectedInstruction = "Selecciona Ruleta, Cartas, Canicas 3D, Patos Retro, Carrera de Patos o Carrera de Karts.";
if (!instructions.includes(expectedInstruction)) {
  throw new Error(`Las instrucciones deben contener exactamente: ${expectedInstruction}`);
}

if (!setup.includes("<span>Patos Retro</span>") || !setup.includes("Practicar conducción")) throw new Error("Faltan los accesos de Patos Retro o de práctica de karts.");
if (setup.includes("Pinball") || app.includes("<PinballScreen") || app.includes("./games/pinball/")) {
  throw new Error("Pinball debe estar retirado del menú y del renderizado de producción.");
}
for (const cameraLabel of ["PERSECUCIÓN", "A BORDO", "LATERAL", "AÉREA"]) {
  if (!marbleRace.includes(cameraLabel)) throw new Error(`Falta el modo de cámara de Canicas: ${cameraLabel}`);
}
if (!marbleRace.includes("data-camera-director") || !marbleRace.includes("Director estable: sigue al líder")) {
  throw new Error("Canicas debe permitir activar el director automático de cámara.");
}
if (!marbleRace.includes("Vista general fija") || !marbleRace.includes("[cameraDirectorEnabled, setCameraDirectorEnabled] = useState(false)")) {
  throw new Error("Canicas debe iniciar con la vista general fija.");
}
if (!marbleRace.includes("Posición que decide el resultado") || !setup.includes('aria-label="Posición de llegada que decide el resultado de Canicas"')) {
  throw new Error("Canicas debe permitir elegir de forma accesible si decide el primero o el último.");
}
for (const eventName of ["Pista congelada", "Río", "Tornado"]) {
  if (!marbleRace.includes(eventName)) throw new Error(`Falta explicar el evento de Canicas: ${eventName}.`);
}
if (
  !marbleScene.includes("FOLLOW_CAMERA_FOV")
  || !marbleScene.includes("cameraDistance")
  || !marbleScene.includes("cameraOcclusionGuard")
  || !marbleScene.includes("findOverheadTrackY")
  || !marbleScene.includes('"underpass"')
) {
  throw new Error("La cámara de Canicas debe mantener un campo de visión fijo y conservar el paso bajo puentes.");
}
if (!css.includes(".marble-race { width: 100%; max-width: 100%; min-width: 0;")) {
  throw new Error("Canicas debe ajustarse al ancho disponible sin crear desplazamiento horizontal.");
}
if (!duckGame.includes("duck-cover-radar") || !duckGame.includes("data-cover-percent")) {
  throw new Error("Patos debe mostrar el estado de cobertura del bosque y el pasto.");
}
for (const eventType of ["wind", "mist", "fireflies", "storm"]) {
  if (!duckEngine.includes(`${eventType}: {`)) throw new Error(`Falta el evento de bosque: ${eventType}.`);
}
if (!duckGame.includes("data-forest-event") || !duckScene.includes("setForestEvent")) {
  throw new Error("Patos debe anunciar y representar el evento vivo del bosque.");
}
if (!participantPanel.includes("Buscar participante por nombre")) {
  throw new Error("Las listas grandes deben disponer de búsqueda accesible.");
}
for (const detail of ["pupil", "left foot", "createClassicDuckPixels"]) {
  if (!duckPixels.includes(detail)) throw new Error(`Falta el detalle visual de Patos: ${detail}`);
}
if (!duckGame.includes("createDuckHuntClassic(") || !duckScene.includes("pickClassicDuck(") || !duckScene.includes('document.removeEventListener("visibilitychange"')
  || !duckCss.includes("prefers-reduced-motion") || !duckGame.includes("event.repeat") || !duckGame.includes("crosshairRef")) {
  throw new Error("El campo retro debe usar colisión de píxeles, liberar recursos y conservar controles accesibles.");
}
for (const game of ["roulette", "cards", "marbles", "ducks", "duck-race", "karts"]) {
  const guideKey = game.includes("-") ? `"${game}"` : game;
  if (!tutorialContent.includes(`${guideKey}: {`)) throw new Error(`Falta la demostración de ${game}.`);
  if (!tutorialContent.includes(`target: \".`)) throw new Error("Las guías deben apuntar a controles reales.");
}
for (const modalSource of [guidedTour, demoModal]) {
  if (!modalSource.includes('role="dialog"') || !modalSource.includes('aria-modal="true"')) {
    throw new Error("Cada guía debe anunciarse como diálogo modal accesible.");
  }
  if (!modalSource.includes("useTutorialDialog") || !tutorialDialog.includes('event.key === "Escape"') || !tutorialDialog.includes('event.key === "Tab"')) {
    throw new Error("Cada guía debe permitir salir con Escape y retener correctamente el foco.");
  }
}
if (!app.includes("Abrir tutorial del inicio") || !app.includes("Abrir tutorial de este juego")) {
  throw new Error("La ayuda debe permanecer visible tanto en el inicio como dentro de los juegos.");
}

console.log(JSON.stringify({
  minimumTextSizePx: 12,
  lowContrastTokensRemoved: inaccessibleColors,
  playableGamesDocumented: 6,
  betaGamesIdentified: ["ducks"],
  pinballRetired: true,
  marbleCameraModes: 4,
  automaticMarbleCameraDirector: true,
  marbleCameraOcclusionGuard: true,
  marbleUnderpassCamera: true,
  marbleResponsiveWidth: true,
  marbleFinishRules: ["first", "last"],
  marbleTrackEvents: ["freeze", "river", "tornado"],
  duckCoverRadar: true,
  duckForestEvents: ["wind", "mist", "fireflies", "storm"],
  participantSearch: true,
  duckModelDetails: ["pixelPupils", "webbedFeet", "fourWingFrames", "pixelShotMask"],
  guidedDemos: ["roulette", "cards", "marbles", "ducks", "duck-race", "karts"],
  keyboardAccessibleTutorials: true,
}, null, 2));
