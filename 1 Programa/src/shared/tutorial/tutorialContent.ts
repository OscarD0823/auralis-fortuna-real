import type { PlayableGameId } from "../../core/gameAvailability";

export type TutorialId = "setup" | PlayableGameId;

export interface GuidedTourStep {
  target: string;
  eyebrow: string;
  title: string;
  description: string;
  tip: string;
}

export interface GameDemoStep {
  title: string;
  description: string;
  action: string;
}

export interface GameGuide {
  title: string;
  badge: string;
  summary: string;
  beta: boolean;
  steps: GameDemoStep[];
}

export const gameGuides: Record<PlayableGameId, GameGuide> = {
  roulette: {
    title: "Ruleta",
    badge: "CLÁSICO",
    beta: false,
    summary: "Cada nombre ocupa una casilla y el resultado se sella antes de que la rueda empiece a girar.",
    steps: [
      { title: "Carga los nombres", description: "Cada participante recibe número, color y una casilla visible. La ruleta se adapta sin dejar espacios vacíos.", action: "Comprueba la lista de la izquierda." },
      { title: "Elige el modo", description: "Ganador directo entrega premios sin repetir; Eliminación retira una persona por ronda hasta llegar al final.", action: "Selecciona el modo antes de iniciar." },
      { title: "Gira la ruleta", description: "Pulsa Lanzar pelota. La selección ya está comprometida y la animación representa ese resultado verificable.", action: "No necesitas elegir una casilla manualmente." },
      { title: "Confirma el resultado", description: "La tarjeta final anuncia el nombre, registra el premio y actualiza el historial automáticamente.", action: "Cierra el resultado para continuar." },
    ],
  },
  cards: {
    title: "Cartas",
    badge: "CLÁSICO",
    beta: false,
    summary: "Los nombres se asignan a cartas visibles, el mazo se reúne y después se reparte boca abajo.",
    steps: [
      { title: "Verifica la asignación", description: "Antes de barajar puedes comprobar qué carta pertenece a cada persona. El vínculo queda visible y numerado.", action: "Revisa nombres y cartas en la mesa." },
      { title: "Reúne y baraja", description: "El botón principal recoge todas las cartas, sella la ronda y ejecuta el barajado visual.", action: "Pulsa Reunir y barajar una sola vez." },
      { title: "Escoge cualquier reverso", description: "Cuando las cartas estén boca abajo, toca cualquiera. La posición elegida revela el resultado previamente sellado.", action: "Las cartas disponibles brillan al pasar el cursor." },
      { title: "Revela y continúa", description: "La carta gira, muestra la persona y el historial conserva el resultado para las rondas siguientes.", action: "Usa Continuar en el anuncio final." },
    ],
  },
  marbles: {
    title: "Canicas 3D",
    badge: "CARRERA 3D",
    beta: false,
    summary: "Una pista modular cuya longitud, altura, trampas y eventos crecen de verdad con la dificultad.",
    steps: [
      { title: "Define dificultad y llegada", description: "Elige Fácil, Media o Difícil y decide si cuenta la primera o la última canica. Puedes generar otro mapa mientras la ronda no esté sellada.", action: "Comprueba los controles antes de abrir la compuerta." },
      { title: "Escoge una cámara", description: "Vista general muestra toda la carrera desde un encuadre fijo. Persecución mira hacia delante y detecta los pasos bajo tramos elevados. A bordo, Lateral y Aérea ofrecen otros ángulos.", action: "Elige un nombre para seguir una canica o activa AUTO para seguir la posición decisiva." },
      { title: "Observa poderes y eventos", description: "El hielo reduce el agarre, el agua empuja de lado y el tornado levanta las canicas que cruzan su tramo.", action: "Mira en el recorrido dónde empieza cada efecto." },
      { title: "Recuperación y meta", description: "Si una canica abandona la pista vuelve de forma segura al inicio. La posición elegida decide quién gana o sale.", action: "Pulsa Iniciar carrera y sigue la clasificación." },
    ],
  },
  ducks: {
    title: "Patos Retro",
    badge: "BETA",
    beta: true,
    summary: "Patos rápidos: un pato por participante, una vida y tres disparos por tanda. Un impacto oficial elimina al participante revelado.",
    steps: [
      { title: "Toda la bandada", description: "Cada participante tiene un pato. Todos los que siguen con vidas despegan juntos, sin tandas limitadas a cinco. El cielo se distribuye según el tamaño de la lista y la cámara permanece fija.", action: "Pulsa Soltar los patos. Apunta al cuerpo o a las alas y haz clic." },
      { title: "Tres disparos", description: "Cada tanda permite tres intentos y tiene tiempo limitado. Si fallas los tres o se acaba el reloj, los patos escapan.", action: "Un impacto revela el siguiente nombre sellado y resta una vida." },
      { title: "Refugio y salida colectiva", description: "Dispara a la parte del pato que veas: los troncos y las hojas bloquean el disparo. Cuando se oculta por completo no puede recibir impactos. Tras un acierto sale toda la bandada.", action: "Espera a que asomen y apunta al cuerpo o la cabeza." },
      { title: "Bosque vivo y poderes", description: "Cada tanda puede traer viento, niebla, luciérnagas o tormenta. Además, algunos patos cambian la paleta, invierten colores o hacen temblar la vista; todo es visual y no altera quién gana.", action: "El último participante con vidas vence." },
    ],
  },
  "duck-race": {
    title: "Carrera de Patos",
    badge: "CARRERA 3D",
    beta: false,
    summary: "Los patos nadan solos por un río con corrientes, obstáculos, tortugas y cocodrilos.",
    steps: [
      { title: "Prepara la salida", description: "Elige uno de los cinco ríos y escribe la distancia del recorrido. El mapa se ajusta a esa longitud y muestra la duración estimada antes de la salida.", action: "Pulsa Aplicar para ver el nuevo recorrido y después Iniciar carrera." },
      { title: "Sigue las corrientes", description: "Los patos se reparten entre los brazos del río. El agua clara y los saltos los aceleran. El agua oscura y los remolinos los frenan.", action: "Pulsa Seguir de cerca para ver al pato que va delante o elige uno en la lista." },
      { title: "Observa los obstáculos", description: "Los troncos, las piedras y las tortugas desvían a los patos. Un cocodrilo puede atrapar a un pato o dejarlo herido y más lento el resto del recorrido.", action: "La clasificación indica quién está herido o fuera." },
      { title: "Revisa la clasificación", description: "En Ganador directo gana quien cruza primero. En Eliminación sale el último clasificado de cada ronda.", action: "Abre el resultado para ver el premio y guardar el comprobante." },
    ],
  },
  karts: {
    title: "Carrera de Karts",
    badge: "CARRERA 3D",
    beta: false,
    summary: "Pilotos, derrapes, rampas y objetos en dos circuitos. Puedes conducir en práctica o ver una carrera de sorteo.",
    steps: [
      { title: "Prepara la parrilla", description: "Escoge la Cantera del Cobre o el Puerto del Pinar y elige entre dos y cuatro vueltas.", action: "Pulsa Practicar conducción o inicia una carrera con los participantes del sorteo." },
      { title: "Conduce y derrapa", description: "Conduce con flechas, WASD o los botones táctiles. Frena antes de la curva y mantén Mayús mientras giras.", action: "Suelta el derrape cargado para salir de la curva con turbo." },
      { title: "Aprovecha la pista", description: "Las franjas y rampas te dan impulso. Las cajas entregan nitro, escudo, un charco o un pulso.", action: "Usa Espacio para activar el objeto. Sigue a un rival de cerca para aprovechar su rebufo." },
      { title: "Lee la clasificación", description: "Los adelantamientos, el terreno y los objetos cambian el orden de llegada. La tabla cuenta las vueltas y los puestos.", action: "En sorteo gana el primero o sale el último según el modo elegido." },
    ],
  },
};

export const guidedTours: Record<TutorialId, GuidedTourStep[]> = {
  setup: [
    { target: ".setup-journey", eyebrow: "BIENVENIDA", title: "Tres indicadores te guían", description: "Participantes, juego y modo: verde significa completado y amarillo indica el siguiente paso. La cinta superior conserva las últimas victorias.", tip: "Abre Ver resultados para consultar las rondas y premios. La guía está en la barra superior." },
    { target: ".setup-name-entry", eyebrow: "PASO 1 · UN NOMBRE", title: "Escribe y agrega", description: "Escribe el nombre de una persona en este campo. Presiona Enter o el botón + para añadirla. Repite la operación con las demás personas.", tip: "Ejemplo: escribe Ana López y pulsa +. No pongas una coma si agregas solo una persona." },
    { target: ".setup-participant-actions", eyebrow: "PASO 1 · LISTA COMPLETA", title: "También puedes pegar varios", description: "Pulsa Pegar varios nombres. En el cuadro que se abre, escribe una persona por línea o sepáralas con comas. Después pulsa Agregar nombres.", tip: "Ejemplo: Ana, Bruno, Camila. Los nombres repetidos se omiten; no necesitas numerarlos." },
    { target: ".participant-list--full", eyebrow: "PASO 1 · REVISIÓN", title: "Comprueba tu lista", description: "Aquí verás a todas las personas cargadas. Si hay un error, usa la X junto al nombre para quitarlo y agrégalo de nuevo correctamente.", tip: "Necesitas al menos dos participantes habilitados para entrar al juego." },
    { target: ".game-options--large", eyebrow: "PASO 2", title: "Elige una experiencia", description: "Puedes jugar con Ruleta, Cartas, Canicas, Patos Retro, Carrera de Patos o Carrera de Karts.", tip: "Seleccionar un juego actualiza las instrucciones. Puedes practicar Karts sin cargar participantes." },
    { target: ".selected-game-guide", eyebrow: "DEMOSTRACIONES", title: "Aprende antes de jugar", description: "Cada juego incluye una demostración visual de cuatro pasos. Puedes verla antes de añadir nombres o repetirla cuando quieras.", tip: "Pulsa Ver demo paso a paso para explorar el juego seleccionado." },
    { target: ".mode-choice-panel", eyebrow: "PASO 3", title: "Define cómo termina", description: "Ganador directo permite varios premios sin repetir. Eliminación retira participantes hasta dejar un ganador. Aquí también defines el premio y los controles especiales.", tip: "Patos rápidos usa supervivencia de una vida; las partidas antiguas conservan sus tres vidas." },
    { target: ".setup-hero-start", eyebrow: "TODO LISTO", title: "Entra al juego", description: "Cuando los tres indicadores estén verdes, este botón abre el juego seleccionado. Allí verás sus controles reales.", tip: "El tutorial nunca realiza ni altera una partida." },
  ],
  roulette: [
    { target: ".casino-roster-panel", eyebrow: "RULETA · 1", title: "Relaciona nombre y casilla", description: "Esta lista conserva el número y color de cada participante durante la ronda.", tip: "En Eliminación también muestra PAR o IMPAR como referencia visual." },
    { target: ".roulette-stage", eyebrow: "RULETA · 2", title: "Lee la rueda", description: "La rueda se adapta a la cantidad real de nombres. La bola y la animación presentan un resultado que ya fue sellado de forma verificable.", tip: "No existen casillas vacías seleccionables." },
    { target: ".casino-spin-button", eyebrow: "RULETA · 3", title: "Lanza cuando estés listo", description: "Pulsa Lanzar pelota para iniciar la ronda. Mientras gira se bloquea para evitar dos resultados simultáneos.", tip: "Después aparecerá el anuncio oficial y se actualizará el historial." },
  ],
  cards: [
    { target: ".card-game-status", eyebrow: "CARTAS · 1", title: "Sigue la fase actual", description: "La cabecera te dice si estás verificando, reuniendo, barajando, repartiendo o revelando.", tip: "No necesitas memorizar el orden de acciones." },
    { target: ".card-table", eyebrow: "CARTAS · 2", title: "Verifica y escoge", description: "Primero verás nombres y cartas; después del barajado quedarán boca abajo y podrás tocar cualquier posición disponible.", tip: "La elección visual no puede cambiar el resultado sellado." },
    { target: ".card-game-controls", eyebrow: "CARTAS · 3", title: "Un botón te guía", description: "El control inferior cambia su mensaje según la fase y solo permite la acción correcta en cada momento.", tip: "Espera el mensaje Toca una carta antes de elegir." },
  ],
  marbles: [
    { target: ".marble-race-status", eyebrow: "CANICAS · 1", title: "Lee el mapa antes de salir", description: "Dificultad, riesgo, poderes, eventos, altura y cantidad de canicas están resumidos en la cabecera.", tip: "Longitud, escala y separación vertical crecen con la dificultad." },
    { target: ".marble-arena", eyebrow: "CANICAS · 2", title: "Pista modular con niveles", description: "Puentes altos, curvas, túneles y zonas especiales forman un circuito distinto para cada semilla.", tip: "Una canica fuera de pista activa recuperación segura." },
    { target: ".marble-camera-control", eyebrow: "CANICAS · 3", title: "Mira la acción con contexto", description: "Persecución muestra la canica y el tramo que viene. Activa TV para alternar planos de pista, aéreos y abiertos.", tip: "AUTO sigue la posición que decide la ronda." },
    { target: ".marble-power-quick-legend", eyebrow: "CANICAS · 4", title: "Entiende poderes y eventos", description: "El turbo aumenta la velocidad. El hielo, el agua y el tornado actúan donde los ves en la pista.", tip: "El registro avisa cuando las canicas entran en una zona de clima." },
    { target: ".marble-controls", eyebrow: "CANICAS · 5", title: "Configura y abre la compuerta", description: "Elige dificultad y si decide el primero o el último. Después pulsa Iniciar carrera.", tip: "La posición elegida puede ganar o quedar eliminada según el modo general." },
  ],
  ducks: [
    { target: ".duck-hunt__status", eyebrow: "PATOS · 1", title: "Una vida por participante", description: "Todos los participantes salen en la misma bandada. Cada tanda tiene tres disparos y un reloj; un impacto oficial elimina a un participante y los supervivientes vuelven a salir.", tip: "Patos rápidos empieza con una vida. Los nombres se revelan al registrar impactos, siguiendo el orden sellado." },
    { target: ".duck-hunt__arena", eyebrow: "PATOS · 2", title: "Cámara frontal y bosque vivo", description: "La vista permanece fija. Los patos vuelan frente al bosque, se esconden por completo y cada tanda activa viento, niebla, luciérnagas o tormenta.", tip: "El aviso superior identifica el evento; las lámparas registran las últimas diez tandas." },
    { target: ".duck-life-table", eyebrow: "PATOS · 3", title: "Sigue vidas y racha", description: "La tabla revela un nombre después de su primer impacto, resta corazones y conserva tu mejor racha.", tip: "Los participantes ocultos mantienen protegida su identidad." },
    { target: ".duck-hunt__controls", eyebrow: "PATOS · 4", title: "Dispara o resuelve", description: "Puedes apuntar directamente, usar Siguiente impacto o resolver el orden sellado con controles accesibles.", tip: "Paleta, temblor e inversión son efectos visuales temporales." },
  ],
  "duck-race": [
    { target: ".duck-race__map-options", eyebrow: "PATOS · RÍO", title: "Configura el recorrido", description: "Elige un circuito de F1 o un río de Fortuna Real. Aplica una distancia para adaptar el recorrido y actualizar el tiempo estimado.", tip: "Generar variante cambia la forma a partir del modelo elegido." },
    { target: ".duck-race__ranking", eyebrow: "PATOS · POSICIONES", title: "Sigue a cada participante", description: "Usa el número y color para reconocer a cada pato. La lista señala qué patos están heridos, fuera o ya en meta.", tip: "Si un cocodrilo atrapa a un pato, el pato sale de la carrera." },
    { target: ".duck-race__actions", eyebrow: "PATOS · CONTROLES", title: "Da la salida", description: "Pulsa Iniciar carrera y observa cómo las corrientes, los choques y la estela cambian las posiciones.", tip: "Transmisión TV alterna planos durante la carrera." },
  ],
  karts: [
    { target: ".kart-configuration", eyebrow: "KARTS · CIRCUITO", title: "Elige la pista y las vueltas", description: "Elige un trazado real de F1 o genera una variante a partir de él. En práctica puedes conducir contra rivales.", tip: "Puedes probar la conducción desde el inicio sin registrar un resultado." },
    { target: ".kart-arena", eyebrow: "KARTS · PISTA", title: "Conduce y recoge objetos", description: "Flechas o WASD para conducir, Mayús para derrapar y Espacio para usar un objeto. También hay controles táctiles.", tip: "Pulsa Mayús en el aire para hacer una acrobacia y ganar turbo al aterrizar sobre el asfalto." },
    { target: ".kart-ranking", eyebrow: "KARTS · META", title: "Mira el orden de llegada", description: "Sigue a un piloto o elige Transmisión TV para alternar cámaras mientras cambia la clasificación.", tip: "Acércate por detrás y alinea el kart para aprovechar el rebufo." },
  ],
};
