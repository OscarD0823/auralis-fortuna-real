# Fortuna Real

Aplicación de escritorio y web instalable para sorteos mediante Ruleta, Cartas,
Canicas, Patos Retro, Carrera de Patos y Carrera de Karts. Incluye ganador directo sin repetir
ganadores y modo eliminación.

Pinball está retirado definitivamente de los juegos disponibles. Sus resultados antiguos se conservan.

## Web oficial: jugar, instalar o descargar Windows

Abre **[Fortuna Real en la web](https://oscard0823.github.io/auralis-fortuna-real/)**.
Puedes jugar allí, pulsar **Instalar web** en un navegador compatible o elegir
**Descargar para PC** para ir al [instalador estable](https://github.com/OscarD0823/auralis-fortuna-real/releases/latest).
No son la misma instalación: la web no incluye Daniela High y no comparte el historial con Windows.

Fortuna Real se distribuye para Windows y la web. En el programa de PC,
el autor aparece junto al nombre y el inicio incluye **Usar versión web**, que abre
la página oficial. En la página, **Descargar para PC** lleva al instalador firmado
publicado en GitHub Releases.

La web usa GitHub Pages sin dominio de pago. Después de descargar todos los recursos
puede funcionar sin conexión mientras el navegador conserve su caché. Para aplicar una
actualización preparada, termina las partidas, cierra todas las ventanas y vuelve a abrir.
No borres los datos del navegador si quieres conservar el historial; exporta primero tus resultados.
Consulta [Privacidad](https://oscard0823.github.io/auralis-fortuna-real/privacidad.html).

Las salas por código **todavía no están implementadas**. Consulta el
[plan de interacción y mejoras](1%20Programa/docs/SALAS-Y-JUEGOS.md) y la
[guía para Microsoft Store](1%20Programa/docs/MICROSOFT-STORE.md).

Desde 1.0.11: **Patos Retro** estrena un campo pixelado propio,
cámara frontal y un pato por participante. Todos los supervivientes despegan en
la misma tanda (hasta 200), sin el antiguo límite de cinco. Las alas, caída y
escape se animan; los árboles y el pasto ocultan y bloquean impactos. El marcador
queda fuera del campo. Las nuevas partidas usan **Patos rápidos**, con una vida
por participante y mayor velocidad. Las partidas antiguas conservan sus tres
vidas. Se mantienen los poderes y el orden sellado:
acertar revela el siguiente impacto oficial, no permite elegir quién gana.
Un impacto oficial elimina a un participante en modo rápido; hay tres disparos
por tanda. La regla y el sello se muestran antes de iniciar.

El botón **Novedades** muestra la versión del programa y el historial de cada
actualización, con búsqueda y consulta sin conexión. El mismo registro está en
el [historial de cambios de este README](#historial-de-cambios).

La Ruleta compromete uniformemente a una persona antes de animar (PAR/IMPAR es
solo presentación). Patos genera un orden recuperable con CSPRNG AES-CTR/256 y
publica su sello SHA-256 antes de iniciar. Las sesiones y compromisos pendientes
persisten; cancelarlos exige un motivo que queda en el registro local de auditoría.
Cartas y Canicas guardan además una semilla CSPRNG por ronda para
reconstruir exactamente su asignación, distribución o pista después de reiniciar.

## Estructura del repositorio

La descarga de GitHub queda organizada así:

```text
Fortuna Real/
├── 1 Programa/       # código, recursos, pruebas y scripts de compilación
├── 2 Instaladores/   # instrucciones y enlace a la versión estable publicada
├── 3 Ejecutar/       # accesos para abrir, compilar o preparar desde GitHub
└── README.md          # esta guía
```

Las carpetas técnicas ocultas `.github`, `.vscode` y el archivo `.gitignore`
permanecen en la raíz porque GitHub y las herramientas de desarrollo los necesitan.
Para abrir el proyecto no hay que mover archivos: entra a `3 Ejecutar` y usa
`Iniciar Fortuna Real.cmd`.

Después de ejecutar el creador, la carpeta local `Entrega` contiene la versión
para compartir con la misma división: `1 Programa`, `2 Instaladores` y
`3 Ejecutar`. `Entrega` no se sube al historial de Git porque contiene binarios
grandes; los instaladores oficiales se publican en
[GitHub Releases](https://github.com/OscarD0823/auralis-fortuna-real/releases/latest).

El instalador normal es la opción recomendada. Configura Fortuna Real, crea los accesos de Windows e instala
WebView2 silenciosamente si el equipo no lo tiene, con el paquete sin conexión
incluido. Está preparado para Windows 10/11 x64. El usuario no necesita Internet
para instalar/jugar, Node.js, Rust, Visual Studio ni copiar el código del proyecto.
Internet solo se utiliza para buscar o descargar actualizaciones. El instalador
incluye **Daniela High**, una voz neuronal en español que funciona sin conexión.
Si falla, muestra un aviso y permite reintentar con **Probar voz**, sin sustituirla
por una voz de Windows. La versión de desarrollo abierta en un navegador sí usa
la voz del navegador y lo indica; Daniela requiere la aplicación de escritorio.

La versión 1.0.9 corrige la carga de Daniela en las rutas canónicas de Windows
y precarga el modelo sin hablar al iniciar. La entrega portátil incluye la
carpeta `resources`: debe permanecer junto al ejecutable. El instalador comprueba
una síntesis real antes de generar la entrega y verifica los archivos de la voz
portátil. Si se produce un error, el aviso muestra su causa y permite reintentar.

Desde la 1.1.3, la aplicación compara su versión con `latest-v2.json` en GitHub
Releases. Si existe una versión superior, muestra **Actualizando Fortuna Real**,
descarga el instalador firmado, presenta el porcentaje, verifica la firma, instala
y vuelve a abrir el programa. No descarga ni ejecuta código fuente. Si GitHub o
Internet no están disponibles, Fortuna Real inicia normalmente y conserva todos
los datos locales.

El iniciador de respaldo de `3 Ejecutar/Iniciador GitHub` nunca contiene
credenciales ni exige iniciar sesión.
Descarga el repositorio público `OscarD0823/auralis-fortuna-real`, permite elegir la
carpeta de destino e instala las dependencias declaradas. La descarga queda
organizada igualmente en `1 Programa`, `2 Instaladores` y `3 Ejecutar`.

## Inicio guiado y demos

La primera entrada muestra una guía breve sobre los controles reales. La barra
numerada tiene tres indicadores: participantes, juego y modo. Los pasos completos
se marcan en verde y el siguiente pendiente en amarillo. El
botón **Guía** vuelve a abrir la ayuda en cualquier juego.

Los juegos disponibles incluyen demostraciones de cuatro pasos desde **Ver demo paso
a paso**. La de Ruleta permite practicar la carga de nombres; la de Cartas permite
revelar un reverso de ejemplo. Ninguna práctica modifica participantes, premios,
historial ni resultados reales. Cada juego tiene su guía de controles y reglas.
La práctica de Karts está disponible desde **Practicar conducción** al elegir el juego.

Puedes avanzar con las flechas, salir con Escape y escuchar cada paso si la
locución está activada y el volumen es mayor que cero. Al cerrar la guía inicial,
el campo de nombres queda listo para escribir. La ayuda se recuerda por juego y
se muestra automáticamente solo la primera vez.

## Resultados y apariencia

**Ver resultados** conserva las rondas, eliminaciones, último eliminado, ganador y
premio de cada partida. Se puede buscar por nombre, juego o premio y exportar una
copia JSON. Cambiar de juego o vaciar participantes no borra este archivo. Las
rondas antiguas que ya habían sido borradas no pueden recuperarse. Si el equipo
no permite guardar, aparece un aviso para exportar antes de cerrar.

La cinta del inicio recorre los ganadores con nombre, juego, modo, premio y fecha.
Se pausa con su botón, al colocar el cursor encima o al enfocarla con el teclado.
**Modo juego** cambia la paleta y el nombre a **Zona de Juegos**, conservando el
logo. Es solo una apariencia alternativa: no oculta ni borra registros.

## Canicas y los juegos de patos

Las canicas generan tres familias: **Cañón sinuoso**, **Espiral descendente** y
**Trébol de circuitos**. En mapas nuevos, puedes comparar la misma familia al cambiar
la dificultad. Fácil ofrece una pista de 2,8 m de ancho, curvas abiertas y 5,6 m de
desnivel. Media combina un ancho de 2,2 m con 14,8 m de desnivel y más obstáculos.
Difícil usa tramos de 1,7 m, curvas cerradas y 27 m de desnivel. El panel muestra
la longitud del recorrido. El hielo, el río y el tornado afectan el avance de las
canicas al cruzar los tramos señalizados.

La carrera abre en una vista general fija. Elige un circuito de F1 o el Circuito de la Fundición y configura de una a cuatro vueltas. Puedes seguir a una canica con las
cámaras Persecución, A bordo, Lateral y Aérea, o activar AUTO para seguir la
posición que decide la ronda. **Transmisión TV** cambia el plano durante la prueba.

En **Patos Retro**, todos los patos supervivientes salen juntos. Los árboles, el
pasto y los troncos bloquean los tiros y cada acierto provoca una salida colectiva.

En **Carrera de Patos**, elige un trazado de F1 o uno de los ríos ramificados de Fortuna Real.
La distancia que configuras se aplica a cada vuelta. La estimación abarca toda la carrera.
La orilla, los obstáculos y los contactos entre patos cambian su velocidad y dirección.
Un pato que se mantiene detrás de otro y a poca distancia puede aprovechar su estela.
Los patos pueden perder el ritmo o abrirse demasiado en una curva. Los cocodrilos pueden sacarlos de la carrera o dejarlos heridos.

## Carrera de Karts

Elige un circuito de F1, la **Cantera del Cobre** o el **Puerto del Pinar**, con una a cuatro vueltas.
En práctica puedes acelerar, frenar y girar con flechas, WASD o los controles táctiles.
Mayús carga un turbo al derrapar. Púlsala al saltar de una rampa para ganar turbo al aterrizar
sobre el asfalto. Espacio usa el objeto recogido. La cámara de seguimiento muestra el minimapa
y el piloto seleccionado. El rebufo reduce la resistencia cuando un auto va cerca de otro
y en su misma línea. Los contactos con otros autos, barreras y neumáticos afectan el manejo. Los rivales pueden pasarse de frenada, patinar al acelerar o corregir tarde su trayectoria.
En sorteo, la clasificación se reproduce a partir de la semilla guardada antes de la salida.

## Circuitos y cámaras

Canicas, Patos y Karts comparten 31 trazados de los calendarios de 2021 y 2026, adaptados a la escala
de cada juego. **Generar variante** modifica la forma del circuito seleccionado y **Restaurar trazado**
vuelve al modelo base. **Transmisión TV** alterna planos de pista, aéreos, abiertos y de teleobjetivo.
La [atribución de los trazados](1%20Programa/src/shared/racing/f1-circuits-license.md) incluye las fuentes de los calendarios.

## Crear el instalador

Abre `3 Ejecutar/Crear instalador Fortuna Real.cmd` con doble clic. La primera vez, Windows
pedirá permiso de administrador para instalar automáticamente cualquier
herramienta de desarrollo que falte y solicitará la contraseña de firma. Cuando
la contraseña sea correcta se guarda cifrada con DPAPI, ligada a tu usuario de
Windows. Los siguientes instaladores se crean con un solo doble clic y al terminar
se abre `Entrega/2 Instaladores` con el archivo nuevo seleccionado.

El creador conserva una huella local de las dependencias y de la última validación.
Solo repite `npm ci` cuando cambian los paquetes de `package-lock.json` (no cuando
solo se incrementa la versión del producto), y solo repite toda la batería
de pruebas cuando cambia el código. La compilación firmada siempre se realiza.
Al terminar se verifica criptográficamente el instalador distribuido contra la
clave pública incorporada en la aplicación, además de comprobar `latest-v2.json`.
La firma del actualizador no es un certificado Authenticode: Windows puede mostrar
un aviso de editor desconocido. El instructivo se copia junto al instalador.

Cuando el instalador detecta una versión anterior muestra dos decisiones explícitas:

- `Actualizar directamente y conservar mis datos (recomendado)` reemplaza los
  archivos del programa en la misma ubicación y mantiene participantes, historial,
  premios y configuración.
- `Desinstalar la versión anterior e instalar la nueva` retira primero los archivos
  de la aplicación. El desinstalador pregunta por separado si también se quieren
  eliminar los datos personales; esa casilla queda sin marcar de forma predeterminada.

Si se vuelve a abrir exactamente la misma versión, la primera alternativa cambia a
`Actualizar o reparar esta instalación`; en ese caso no existe una versión superior
que instalar.

Para pasar de la 1.1.2 o una versión anterior a la 1.1.3 en Windows, descarga
el instalador oficial y selecciona **Actualizar directamente y conservar mis datos**.
Esta instalación manual incorpora la nueva clave pública. A partir de la 1.1.3,
el actualizador descarga las próximas versiones firmadas desde el nuevo canal.

Para que las instalaciones existentes detecten una actualización hay que aumentar
la versión en los archivos del proyecto y ejecutar `npm run publicar-actualizacion`.
Un commit común de GitHub no reemplaza una instalación: la actualización aparece
cuando existe un Release nuevo con `latest-v2.json`, instalador y firma válidos.

## Modo de desarrollo

En Windows puedes abrir `3 Ejecutar/Iniciar Fortuna Real.cmd` con doble clic. Este iniciador
es solamente para trabajar en el código: no debe entregarse a los usuarios. El script
comprueba Node.js, Rust y las herramientas de C++ de Visual Studio. Si falta algo,
pide permiso de administrador y lo instala automáticamente. Después comprueba que
los puertos 1420 y 1421 estén disponibles y ejecuta la aplicación. Por seguridad,
el iniciador nunca finaliza procesos: si un puerto está ocupado muestra el PID y la
ruta para que el desarrollador decida qué cerrar manualmente.

También puedes iniciarla desde PowerShell:

```powershell
cd "1 Programa"
npm install
npm run fortuna
```

El iniciador prepara automáticamente las herramientas de C++ de Visual Studio
(MSVC y Windows SDK). La primera apertura puede tardar varios minutos mientras
Rust compila Tauri; las siguientes aperturas son mucho más rápidas.

```powershell
cd "1 Programa"
npm run tauri dev
```

## Compilación

```powershell
cd "1 Programa"
npm run build
npm test
npm run tauri build
```

La configuración, los participantes, el historial de ganadores y el estado de una
sesión activa se guardan localmente en el equipo. El formato persistido está
versionado y valida los datos al recuperar; una lista admite como máximo 200
participantes. Vaciar la lista no borra el historial de ganadores.

## Actualizaciones automáticas

Las versiones desde 1.0.1 incluyen el actualizador. Los usuarios de una versión sin
actualizador deben instalar la versión actual una sola vez. A partir de ahí, Fortuna Real
comprueba al iniciar si existe una versión más reciente, muestra sus notas,
descarga el paquete firmado, lo instala y reinicia la aplicación. Los avisos
esperan a que regreses al inicio y cierres cualquier guía o demo.

Desde 1.0.11 se incorpora una pantalla integrada con cinco pasos:

1. Comprobar la versión publicada en GitHub.
2. Descargar archivos, mostrando bytes, porcentaje cuando se conoce el tamaño,
   velocidad media y tiempo restante aproximado.
3. Verificar la firma del paquete; terminar la descarga no significa que la firma
   ya esté comprobada.
4. Guardar la versión esperada para verificar el resultado después del reinicio.
5. Aplicar el paquete en modo silencioso y confirmar la versión realmente abierta.

El actualizador no muestra el asistente de instalación. Windows necesita cerrar
brevemente Fortuna Real para reemplazar el ejecutable y volver a abrirlo; la
interfaz avisa antes de ese paso. No se inventa un porcentaje de instalación ni
se ocultan avisos de seguridad del sistema. El instalador abierto manualmente
conserva sus opciones de instalar, actualizar o reinstalar.

Si falla la descarga, la firma o la preparación, se puede reintentar o continuar
con la versión disponible. Si el reinicio no abre la versión esperada, el próximo
inicio lo indica sin entrar en un ciclo de instalación automática. Una consulta
fallida a GitHub no bloquea el uso sin conexión.

La primera transición desde un cliente antiguo puede mostrar su ventana de
actualización anterior; el modo silencioso rige cuando ya se ejecuta un cliente
compilado con esta configuración. La demostración local
`marbles-preview.html?game=updater` solo muestra estados y no instala archivos.

Las actualizaciones se publican en GitHub Releases del repositorio
`OscarD0823/auralis-fortuna-real`. La clave privada de firma y la contraseña protegida
se conservan únicamente en el perfil local de Windows, fuera del proyecto.
La clave del canal actual se guarda en `%USERPROFILE%\.tauri\fortuna-real-v2.key`.
El archivo `latest.json` contiene el último manifiesto firmado del canal anterior,
correspondiente a la 1.1.2.

La contraseña local se recupera cifrada con DPAPI y solo desde la cuenta de
Windows que la creó. Si todavía no está protegida, el script la solicita, la
valida antes de compilar y permite tres intentos. Tras el primer acierto la
protege automáticamente con DPAPI y nunca conserva texto plano. La clave, el
archivo local protegido y la contraseña original no se comparten ni se suben a
GitHub. Debe conservarse una copia de seguridad segura; sin ella no se pueden
entregar actualizaciones a quienes ya tengan el programa instalado.

La publicación recomendada mantiene la clave exclusivamente en este computador:

1. Aumenta la versión en `1 Programa/package.json`, `1 Programa/package-lock.json`,
   `1 Programa/src-tauri/Cargo.toml`, `1 Programa/src-tauri/Cargo.lock` y
   `1 Programa/src-tauri/tauri.conf.json`. Añade primero los cambios reales de esa
   versión a `1 Programa/src/shared/releases/versionHistory.json` y ejecuta
   `npm run historial:actualizar` desde `1 Programa`: sincroniza este README y
   `NOTAS-VERSION-<versión>.md`. La aplicación y el actualizador usan esas mismas notas.
2. Confirma que GitHub CLI tiene sesión mediante `gh auth status`.
3. Entra a `1 Programa` y ejecuta `npm run publicar-actualizacion`.
4. Escribe la contraseña únicamente si es el primer uso o cambió la clave.
5. El script valida el proyecto, genera el instalador, `.sig` y `latest-v2.json`,
   crea la etiqueta y el Release, y comprueba ambos manifiestos remotos.

El script detiene la publicación si fallan los tipos, las pruebas de dominio y
persistencia, la compilación, `cargo test`, Clippy o la coherencia de versiones.
El endpoint `latest-v2.json` informa la versión recién creada. La sesión local
de `gh` publica los archivos. La clave de firma se mantiene en el perfil de Windows.

Hasta publicar el Release correspondiente (por ejemplo `v1.0.6`), la versión local
no se ofrecerá como actualización automática. Si no hay ningún Release publicado,
el endpoint devolverá 404 sin bloquear el programa. El instalador local funciona
igualmente sin conexión; publicar y verificar el Release es un paso separado.

`3 Ejecutar/Crear instalador Fortuna Real.cmd` o `npm run crear-instalador`
producen dentro de `Entrega/2 Instaladores` el instalador, su archivo `.sig`,
el ZIP y los manifiestos sin publicarlos.

## Validación en GitHub

Cada cambio enviado a `main` ejecuta automáticamente las pruebas de TypeScript,
dominio, persistencia, distribución, Rust, formato y Clippy. Este flujo no firma
ni publica instaladores y no necesita secretos. La firma y la publicación se
hacen solamente desde el computador autorizado para que la clave privada nunca
salga de él.

<!-- VERSION-HISTORY:START -->
## Historial de cambios

Versión actual del código: **1.1.11**. También disponible desde **Novedades** dentro del programa, sin conexión.

Los cambios se resumen por función; los enlaces llevan al registro original. Las fechas de Releases usan el día de publicación en Colombia. Las versiones sin un Release conservado lo indican expresamente.

### 1.1.10 → 1.1.11 — Actualizaci?n de seguridad

Fecha: 2026-12-20. Versión actual del código.

Esta versi?n actualiza las dependencias del programa y del instalador de Windows.

#### Seguridad y compatibilidad

- Se actualiz? el motor de actualizaci?n de Tauri a una versi?n que usa la biblioteca ZIP corregida.
- Se actualiz? el motor de voz integrado para mantener la narraci?n local con dependencias corregidas.
- Se actualizaron las dependencias del frontend y de la conexi?n segura del instalador.

### 1.1.9 → 1.1.10 — Interfaz adaptable para pantallas pequeñas y grandes

Fecha: 2026-12-09.

Fortuna Real reorganiza la pantalla de inicio y los seis juegos según el tamaño y la orientación de la pantalla.

#### Interfaz y juegos

- El botón principal aparece antes del tablero. En pantallas estrechas, las listas y los detalles pasan debajo del juego.
- Canicas mantiene la clasificación fuera de la pista. Canicas, Patos y Karts ajustan la vista 3D al cambiar el tamaño y permiten plegar los ajustes del circuito.
- En Karts, los mandos táctiles de práctica aparecen al lado de la pista cuando el dispositivo está en horizontal y hay poca altura.

#### Windows y pantallas pequeñas

- La ventana inicial de Windows se ajusta al área útil del monitor y admite un tamaño mínimo de 320 por 320.
- El menú, la guía y los diálogos se ajustan al espacio disponible. La interfaz web se probó en 12 tamaños entre 280 y 3440 píxeles de ancho.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/releases/tag/v1.1.10).

### 1.1.8 → 1.1.9 — Inicio más sencillo, carreras 3D y 212 trazados

Fecha: 2026-12-06.

Prepara cada partida desde una sola pantalla y vuelve con Inicio desde cualquier juego.

#### Interfaz

- Participantes, juego, modo y premio están en el mismo flujo. El botón de entrada indica cuándo la partida está lista.
- Guía y Resultados siguen visibles en el inicio. Ajustes reúne el volumen, la voz, la apariencia, la pantalla completa y las novedades.

#### Gráficos 3D

- Canicas tiene vetas minerales más visibles, sombras suaves y una pista con acabado de acero cepillado.
- Carrera de Patos muestra aguas someras, reflejos y estelas más definidas. El plumaje de los corredores tiene más relieve.
- Karts tiene neumáticos con perfil redondeado, carrocerías más detalladas, sombras de contacto y asfalto con huellas de frenado.

#### Circuitos y recorridos

- Canicas, Patos y Karts comparten 212 trazados de F1, WEC, IndyCar, Fórmula E, MotoGP, Dakar y las variantes del Nürburgring.
- Filtra por campeonato y temporada entre 2021 y 2026. El trazado base se conserva al seleccionarlo y puedes generar una variante cuando quieras.
- Dakar adapta sus etapas a circuitos de juego. La lista de otros mapas recorre el catálogo antes de volver a ofrecer un trazado.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/releases/tag/v1.1.9).

### 1.1.7 → 1.1.8 — Circuitos de F1 y carreras por vueltas

Fecha: 2026-12-05.

Canicas, Patos y la nueva Carrera de Karts comparten 31 trazados de 2021 y 2026, adaptados a la escala de cada juego.

#### Trazados y vueltas

- Elige de una a cuatro vueltas. Puedes generar variantes a partir del circuito seleccionado o volver al trazado base.
- En Patos se fija la longitud por vuelta y se estima la duración de toda la carrera. Canicas conserva sus niveles de dificultad, obstáculos y poderes sobre pistas cerradas.
- Transmisión TV alterna planos de pista, aéreos, abiertos y de teleobjetivo. La clasificación indica la vuelta de cada participante.

#### Patos y Karts

- Los patos y los karts chocan entre sí y con el entorno. Pueden ganar velocidad en la estela de un rival alineado o perder tiempo por una mala maniobra.
- Karts incluye derrapes, turbos, rampas, acrobacias y objetos. Puedes conducir con teclado o controles táctiles en práctica, o usar la carrera en un sorteo.
- Se mejoraron los materiales de la pista de Canicas, el agua y las orillas de Patos y las fachadas de los circuitos urbanos de Karts.

### 1.1.6 → 1.1.7 — Recorridos ajustables en Carrera de Patos

Fecha: 2026-12-04.

El Delta de los islotes abre por defecto y los cinco mapas se eligen encima del río.

#### Longitud y duración

- Escribe una distancia entre 120 y 480 metros y pulsa Aplicar. El río se ajusta para que su ruta más corta tenga la longitud elegida. Los brazos alternativos pueden ser más largos.
- Antes de iniciar se muestra la duración estimada. Al terminar, el resultado indica el tiempo real de la carrera.

#### Continuidad de las rondas

- Al reanudar una carrera guardada se recuperan su mapa, longitud y resultado. En las siguientes rondas de Eliminación se conserva la configuración del recorrido.

### 1.1.5 → 1.1.6 — Ríos con bifurcaciones y Canicas más exigentes

Fecha: 2026-12-04.

Carrera de Patos amplía sus recorridos y las canicas se distinguen mejor durante la carrera y el rescate.

#### Carrera de Patos

- Hay cinco mapas más amplios. El Delta de los islotes y la Garganta del azud se suman al remanso, el molino y el cañón.
- Cada río se divide dos veces en brazos con corrientes y obstáculos distintos. Los atajos pueden cambiar el liderazgo cerca de la meta, mientras que un encuentro con un cocodrilo puede dejar a un pato herido o fuera de carrera.
- Usa Seguir de cerca para ver al pato que va delante o al que elijas en la lista. La clasificación indica por qué brazo nada cada pato.

#### Canicas 3D

- Las canicas siguen visibles con marcadores de color en la vista general, y el rescate las eleva sobre la pista al regresar.
- Media y Difícil tienen pistas más estrechas, más desnivel y tramos exigentes. Difícil tiene entre 24 y 28 obstáculos y ocho zonas de clima localizado.

### 1.1.4 → 1.1.5 — Ríos 3D para Patos y nuevas pistas para Canicas

Fecha: 2026-12-03.

Se renovaron los dos escenarios de carreras y ambos juegos tienen un botón Volver al inicio.

#### Carrera de Patos

- El Remanso de los juncos, los Meandros del molino y el Cañón de las cascadas tienen recorridos 3D con desniveles, puentes, muelles y vegetación.
- Los saltos de agua aceleran a los patos y los remolinos los frenan y desvían. Puedes elegir el tipo de río o generar otra variante antes de la salida.
- La clasificación sigue el desarrollo de la carrera y, al reanudar una ronda guardada, se reconstruyen su recorrido y su resultado.

#### Canicas 3D

- Se rediseñaron la salida, la meta, las rampas y los soportes, con superficies mate y señalización en todo el recorrido.
- Cada dificultad tiene su propio escenario: Cantera de cobre en Fácil, Taller de fundición en Media y Paso de basalto en Difícil.

### 1.1.3 → 1.1.4 — Carrera de Patos y clima por tramos en Canicas

Fecha: 2026-12-03.

Carrera de Patos se incorpora al menú de Fortuna Real como juego en beta.

#### Carrera de Patos

- Cada participante tiene un pato que nada por uno de tres tipos de río. Las corrientes aceleran o frenan, y los troncos, piedras y tortugas pueden desviarlo.
- El cocodrilo puede sacar al pato de la carrera. Si escapa herido, sigue nadando más lento durante el resto del recorrido.
- Elige un pato para localizarlo en el río y consultar sus incidentes. Están disponibles Ganador directo y Eliminación, con clasificación y recuperación de la ronda.

#### Canicas 3D

- Las carreras nuevas tienen tramos señalizados de hielo, río y tornado. El hielo provoca derrapes, la corriente empuja de lado y el tornado levanta las canicas que pasan por su zona.
- Se retiró el temblor de las pistas nuevas. Las canicas tienen reflejos más suaves y el tablero anuncia el efecto que alcanza a la canica que estás siguiendo.

#### Actualización

- Fortuna Real 1.1.3 para Windows puede instalar esta actualización desde la aplicación. La versión web se actualiza al volver a abrirla después de cerrar sus ventanas.

### 1.1.2 → 1.1.3 — Canicas con cámara fija y pistas más exigentes

Fecha: 2026-12-03.

Mejoras de Canicas 3D en las carreras nuevas y en la presentación de rondas recuperadas.

#### Cámara y materiales

- La carrera abre en una vista general fija. El seguimiento se activa desde el control de cámara.
- Se retiraron las sacudidas y los cambios de zoom ligados al turbo y al clima. Los avisos aparecen sobre la pista.
- El circuito tiene texturas de concreto y barandillas de acero mate. Las canicas tienen vetas y reflejos más suaves.

#### Dificultad del recorrido

- En mapas nuevos, Fácil ofrece una pista ancha y curvas abiertas. Media añade desnivel y obstáculos. Difícil estrecha la pista e incorpora curvas cerradas y descensos más pronunciados.

#### Instalación de Windows

- Para pasar de la 1.1.2 a la 1.1.3, abre el instalador oficial y elige Actualizar directamente y conservar mis datos.
- El instalador incorpora una nueva clave pública para verificar las próximas actualizaciones automáticas.

### 1.1.1 → 1.1.2 — Animación de inicio reparada

Fecha: 2026-10-16.

Actualización de la misma aplicación. Conserva participantes y resultados.

#### Inicio y pantallas pequeñas

- La corona vuelve a encajar en el centro de la ruleta animada.
- La introducción termina una sola vez aunque la interfaz se actualice durante el arranque.
- Título y créditos se ajustan a pantallas estrechas y se conserva la opción de saltar la introducción.

### 1.1.0 → 1.1.1 — El mismo programa, dentro de Auralis

Fecha: 2026-10-16.

Actualización BETA de la aplicación existente. Conserva sus datos y su corona original.

#### Identidad y enlaces

- La corona y el emblema originales siguen identificando Fortuna Real.
- Direcciones actualizadas al repositorio Auralis existente, conservando versiones e historial.
- La instalación actualiza la misma aplicación y mantiene su identificador y firma.

### 1.0.13 → 1.1.0 — Auralis y recuperación de borradores

Fecha: 2026-10-16.

Versión BETA. Conserva participantes, resultados, compromisos de las rondas y almacenamiento anterior.

#### Identidad y continuidad

- Nueva identidad Auralis Fortuna Real con iconos para la web y Windows.
- Los nombres pendientes de añadir se recuperan al volver a abrir el programa.
- Se conservan los identificadores de la aplicación y los formatos de verificación de resultados.

### 1.0.12 → 1.0.13 — Web instalable, autor en la cabecera y retirada de Pinball

Fecha: 2026-10-07.

Actualización para Windows y la web. Conserva la voz Daniela High en PC y los resultados locales. Las salas por Internet y Microsoft Store son propuestas documentadas, aún no disponibles.

#### Web oficial e instalación

- Fortuna Real se publica en GitHub Pages con instalación desde navegadores compatibles y enlace separado a la descarga estable de Windows.
- El inicio del programa para PC ofrece Usar versión web, que abre la página oficial en el navegador. La página ofrece Descargar para PC para obtener el instalador de Windows.
- Tras cargar sus recursos en línea, la web puede abrirse sin conexión mientras el navegador conserve su caché. No incluye la voz nativa Daniela High: usa las voces disponibles en el navegador.
- La web prepara las actualizaciones sin recargar partidas abiertas. La versión nueva se activa después de cerrar todas las ventanas de Fortuna Real.
- Los historiales de la web y del programa son locales e independientes; no se sincronizan entre equipos.

#### Interfaz y juegos disponibles

- Creado por OscarD0823 se coloca junto al nombre, cerca de Ver resultados, con enlaces al repositorio y a la web oficial.
- Pinball se retira de la selección, del renderizado y de las demostraciones. Sus registros históricos se conservan; una sesión antigua pendiente requiere cancelación explícita.
- Ruleta, Cartas, Canicas y Patos siguen disponibles con sus reglas y resultados verificables.

#### Siguientes pasos documentados

- Guía para publicar la PWA en Microsoft Store y explicación de las diferencias frente al instalador firmado de escritorio.
- Propuesta de salas por código, turnos de Ruleta y Cartas, nuevos juegos y mejoras de cámaras, pistas y Patos. No se habilita un servidor ni se cobran servicios.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.12...v1.0.13).

### 1.0.11 → 1.0.12 — Autor visible e historial con clasificación completa

Fecha: 2026-09-19.

Se conservan la voz Daniela High, los juegos y sus reglas. Los cambios de historial no alteran los resultados comprometidos. Canicas y Patos siguen en beta; Pinball continúa desactivado.

#### Creado por OscarD0823

- Tarjeta permanente inspirada en Caja Fantasma: nombre del autor y enlace al repositorio de Fortuna Real, sin un nuevo mensaje emergente al iniciar.
- El enlace abre el navegador predeterminado. El permiso nativo de apertura se limita a la dirección exacta del proyecto.

#### Clasificaciones guardadas

- Cada nueva partida terminada guarda una fotografía de todos sus participantes, puestos, resultados y premio; permanece aunque después se borre la lista de nombres.
- En eliminación, la tabla empieza por el ganador y sigue por el orden inverso de salida, incluido el último eliminado. En Patos guarda a todos los integrantes de la bandada.
- Canicas en ganador directo conserva la clasificación completa en el instante que decide la carrera: posiciones, tiempos de quienes llegaron y avance de quienes siguen en pista. Respeta las reglas Primero y Último.
- Ruleta y Cartas en ganador directo distinguen al ganador de todos los no seleccionados: no asignan segundos o terceros puestos que el sorteo no disputó.
- Tabla desplazable con encabezados fijos, búsqueda por cualquier participante y exportación JSON v2 con las clasificaciones. Los registros antiguos sin tabla completa se identifican explícitamente.
- El acceso a Ver resultados permanece visible también en ventanas estrechas; antes una regla de diseño lo ocultaba por debajo de 1050 píxeles.
- Las reglas laterales de Patos muestran una vida en las partidas rápidas y tres solo al recuperar una partida antigua; describen la salida de toda la bandada.

#### Sin partidas abortadas en los resultados

- El historial público se confirma únicamente al obtener un ganador. Las rondas parciales de una partida activa no aparecen como partidas terminadas.
- Las partidas canceladas no aparecen en el historial, en el salón de ganadores, en la cinta de inicio ni en la exportación de resultados.
- La auditoría interna se conserva. Los registros parciales anteriores se apartan del historial visible sin destruir su copia local de recuperación.
- Pruebas de persistencia y recuperación con los cinco motores, grupos de 2, 8 y 200 participantes, cancelaciones y las dos reglas de llegada de Canicas.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.11...v1.0.12).

### 1.0.10 → 1.0.11 — Actualización integrada, clima en carrera y Patos rápidos

Fecha: 2026-09-12.

Canicas y Patos siguen en beta; Pinball continúa desactivado. La voz Daniela High no cambia. Las reglas de selección siguen siendo iguales para todos.

#### Actualización dentro del programa

- Cinco etapas visibles: comprobar versión, descargar, verificar firma, preparar y aplicar/reabrir. Descarga con bytes, velocidad media y tiempo restante aproximado.
- Configuración silenciosa de NSIS, sin asistente durante las próximas actualizaciones. Se avisa del breve cierre necesario para reemplazar el ejecutable; no se ocultan avisos de seguridad de Windows.
- La firma solo se confirma al terminar la verificación nativa. Al reabrir se comprueba la versión realmente ejecutada antes de anunciar éxito.
- Recuperación ante descarga incompleta o reinicio interrumpido, reintento explícito y posibilidad de continuar. Escape no oculta la actualización activa.
- Los clientes anteriores pueden mostrar todavía su ventana pasiva durante la transición a esta versión, pues usan su configuración ya compilada.

#### Canicas: fenómenos naturales y cámara

- Hielo, río, tornado y temblor aparecen por tiempo de carrera, con orden, inicio y duración aleatorios derivados de la semilla; dejan de ser decoraciones permanentemente activas.
- Aviso previo y estado de clima activo. Los fenómenos alteran velocidad, deriva y elevación de las canicas en distintas posiciones, y desaparecen al terminar su intervalo.
- La animación usa tiempo absoluto y transiciones suaves, sin depender de los FPS. Se conservan los tiempos de llegada y resultados comprometidos del sorteo.
- La cámara compensa el desplazamiento de la canica antes del suavizado para evitar retraso en tramos rápidos. Acerca el encuadre para canicas pequeñas y corrige objetivos que quedan fuera de pantalla.
- Se mantienen la colisión con piezas, el paso bajo tableros y los modos de persecución, a bordo, lateral y aéreo.

#### Patos Retro y modo rápido

- Escenario pixelado original con cielo, bosque y pasto; alas, caída y escape animados. Todos los supervivientes salen juntos, hasta 200 participantes.
- Patos rápidos: nuevas partidas con una sola vida por participante y velocidad inicial mayor. Un impacto oficial elimina al participante revelado; se conserva el límite de tres disparos por tanda.
- La regla de una vida se muestra en la interfaz y se incluye en el compromiso recuperable. Las partidas antiguas guardadas conservan sus tres vidas y su sello original.
- Los árboles y el pasto ocultan por completo a los patos y bloquean disparos. El marcador queda fuera del campo y los poderes visuales no cambian quién gana.
- Pruebas para 2–200 participantes, calendario de fenómenos, continuidad del movimiento, selección uniforme y compatibilidad con resultados anteriores.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.10...v1.0.11).

### 1.0.9 → 1.0.10 — Nuevos circuitos de canicas e historial de versiones

Fecha: 2026-09-08.

Canicas y Patos continúan en beta. Daniela High conserva el modelo y los ajustes aprobados en 1.0.9.

#### Canicas: pistas y espacio

- Tres familias de geometría: Cañón sinuoso, Espiral descendente y Trébol de circuitos; la semilla determina la forma y la orientación.
- Curvas en S visibles, horquillas amplias y órbitas con lóbulos; se conserva una ruta continua hasta la meta, sin cruces planos forzados.
- Área de referencia ampliada a 56 × 42 m en Fácil, 75,6 × 56,7 m en Media y 98 × 73,5 m en Difícil. Desniveles de 5,6 m, 11,2 m y 18,5 m respectivamente.
- El panel del mapa muestra la familia y la longitud del recorrido en metros.
- Pruebas de separación sobre los bordes reales de los tramos; se exigen al menos 3 m entre corredores independientes y se mantiene el control de altura entre niveles.
- La geometría usa una secuencia aleatoria independiente para no alterar resultados comprometidos. Se contrastan 240 carreras de 1.0.9: mismos ganadores, tiempos de llegada y poderes.

#### Cámaras de canicas

- El alcance de la cámara general se calcula con los límites del escenario; corrige el recorte de tramos lejanos en los mapas grandes.
- Al volver de una pausa de renderizado o de segundo plano, la cámara se resincroniza con la canica en lugar de quedarse mirando una posición antigua.
- Persecución adapta la distancia y la altura a la curva, y apunta parcialmente hacia el siguiente tramo para anticipar el giro.
- Transiciones suaves del campo de visión y menor sacudida de cámara con turbo, tornado o temblor. Los efectos sobre las canicas permanecen activos.
- Se conservan los controles de visibilidad, colisiones y paso por debajo de tableros, además de las vistas Desde la canica, Lateral y Aérea.

#### Clasificación y llegada

- Las canicas que ya llegaron se ordenan por su tiempo de llegada, no por su posición en la lista de participantes.
- Un cuadro tardío o una ventana en segundo plano no adelanta la clasificación más allá del instante del resultado. Se comprueba que la tabla coincida con el ganador tanto en Primero como en Último.

#### Novedades y documentación

- Nuevo acceso Novedades con la versión actual, búsqueda y cambios agrupados para cada salto de versión, disponible sin internet.
- README, notas de la versión y avisos del actualizador comparten el mismo registro de cambios.
- La validación impide preparar una nueva versión sin su entrada de historial y detecta un README desactualizado. Las versiones antiguas sin notas independientes se identifican expresamente.

### 1.0.8 → 1.0.9 — Daniela High fiable, resultados e inicio renovado

Fecha: 2026-09-07.

Pinball queda temporalmente desactivado para jugar; sus resultados anteriores se conservan.

#### Voz

- Corrección de las rutas canónicas de Windows que impedían a sherpa/eSpeak abrir los diccionarios de Daniela High.
- Precarga silenciosa en segundo plano, sin bienvenida hablada; validación de los archivos del modelo al solicitar la locución.
- La aplicación de escritorio deja de sustituir silenciosamente a Daniela por una voz de Windows; muestra preparación, reproducción y la causa concreta de los errores.
- Una sola síntesis activa y descarte de narraciones de tutorial que ya no corresponden al paso actual.
- Prueba de síntesis real usando la ruta canónica de Tauri, ejecutada localmente y en GitHub Actions.

#### Inicio y resultados

- Tres indicadores de preparación: participantes, juego y modo; verde al completar y amarillo para el siguiente paso.
- Archivo de partidas con rondas, eliminaciones, ganador y premio; búsqueda y exportación JSON independientes de la lista de participantes.
- Cinta de ganadores con pausa y apariencia alternativa Modo juego / Zona de Juegos, sin ocultar ni borrar resultados.
- Aviso visible cuando el almacenamiento local no permite conservar los resultados.

#### Juegos y entrega

- Canicas reconstruidas en terrazas descendentes, seguimiento por distancias en metros, colisión de cámara y correcciones de rotación, color e iluminación del metal.
- Hielo, río, tornado y temblor afectan avance, velocidad y desplazamiento; turbo mantiene su descontrol y el rescate regresa a la salida.
- Patos con bandadas de hasta cinco objetivos, refugios, plumas y bosque renovados; troncos, hojas y pasto bloquean los disparos y un pato completamente oculto no se puede acertar.
- Edición portátil con resources/tts, modelo, diccionarios y licencias; comprobación SHA-256 de todos los archivos copiados.
- Verificación de archivos mediante .NET para evitar fallos de carga de módulos de PowerShell, y tolerancia a la propagación del manifiesto de GitHub.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.8...v1.0.9).

### 1.0.7 → 1.0.8 — Instalar, actualizar o reinstalar con opciones claras

Fecha: 2026-09-03.

#### Instalación y actualización

- Opciones explícitas en español: actualizar directamente conservando datos, o desinstalar la versión anterior e instalar la nueva.
- La misma versión se puede actualizar o reparar. La eliminación de participantes, historial, premios y configuración es una decisión separada del desinstalador.
- Reintentos para comprobar el manifiesto remoto después de publicar, evitando declarar un error inmediatamente mientras GitHub propaga la versión.
- Pruebas y documentación actualizadas para las opciones del instalador.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.7...v1.0.8).

### 1.0.6 → 1.0.7 — Dificultad de canicas, eventos y actualización en el mismo lugar

Fecha: 2026-09-03.

Pinball era jugable en esta versión; se desactiva después en 1.0.9.

#### Canicas

- Mapas más grandes y elevados según la dificultad, separación entre niveles y mejoras en los encuadres de persecución y paso bajo pistas.
- Regla de victoria configurable: primera o última canica en llegar, con persistencia de la selección.
- Eventos de hielo, río, tornado y temblor, además de mayor dificultad y descontrol con turbo.

#### Patos, Pinball e inicio

- Eventos de bosque, cambios visuales de ambiente y ajustes en la presentación de Patos.
- Mejoras de control manual, seguimiento y funcionamiento automático de Pinball.
- Ajustes de la configuración inicial, ayudas de controles y pruebas de persistencia y accesibilidad.

#### Entrega

- Iniciador INSTALAR O ACTUALIZAR para detectar una instalación existente y usar el modo de actualización.
- Actualización de la descarga alternativa desde GitHub para obtener los recursos de voz mediante Git LFS.
- GitHub Actions descarga el modelo de voz y se refuerzan las comprobaciones de manifiestos de publicación.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.6...v1.0.7).

### 1.0.5 → 1.0.6 — Primera integración de Daniela High sin conexión

Fecha: 2026-09-02.

Esta integración todavía podía recurrir a una voz de Windows si fallaba. La corrección que fija Daniela y normaliza las rutas llega en 1.0.9.

#### Audio

- Modelo es_AR-daniela-high integrado mediante sherpa-onnx en Rust, con diccionarios, licencias y recursos distribuidos con el programa.
- Generación de WAV local, procesamiento del timbre de anuncio y eliminación del mensaje hablado al iniciar.
- Compilación nativa estática del motor para no exigir Python ni DLL de voz instaladas por el usuario.

#### Actualizaciones

- Comprobación al abrir, descarga automática del instalador firmado, progreso visible, instalación y reinicio.
- El programa puede iniciar sin conexión; las actualizaciones esperan a que no haya una partida, guía o demo activa.
- Pruebas del flujo de descarga e instalación y almacenamiento del modelo grande con Git LFS.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.5...v1.0.6).

### 1.0.4 → 1.0.5 — Interfaz, cámaras y distribución desde GitHub

Fecha: 2026-08-31.

#### Programa

- Mejoras de interfaz y cámaras de los juegos beta, junto con sus comprobaciones de accesibilidad y audio.
- Consolidación del repositorio en 1 Programa, 2 Instaladores y 3 Ejecutar, y actualización de la guía de uso.

#### Herramientas y entrega

- Correcciones de descarga pública y decodificación de manifiestos en Windows PowerShell.
- Corrección de la publicación de un Release nuevo cuando todavía no existe en GitHub.
- Actualización del flujo de GitHub Actions y sus referencias, manteniendo la firma del instalador en el computador local.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.4...v1.0.5).

### 1.0.3 → 1.0.4 — Entrega ordenada y nuevos encuadres 3D

Fecha: 2026-08-29.

#### Juegos

- Cámara lateral de Canicas, junto a las vistas Persecución, A bordo y Aérea.
- Cámaras Persecución y Cenital de Pinball, conservando la salida simultánea de las pelotas.
- Pupilas, patas animadas y retroceso visual al disparar en Patos.

#### Instalación

- Entrega organizada en carpetas de programa, instaladores y ejecución; acceso directo fuera de la carpeta interna de la instalación.
- Iniciador público de respaldo, instalador firmado con WebView2 sin conexión y ZIP del instalador.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/compare/v1.0.3...v1.0.4).

### 1.0.2 → 1.0.3 — Patos por tandas e iniciador público

Fecha: 2026-08-28.

#### Patos

- Cámara frontal fija, tandas de uno o dos patos, tres disparos por tanda, reloj de escape e indicadores de impacto.
- Ocultamiento completo y presentación inspirada en juegos de tiro a patos, con modelos propios.

#### Distribución

- Marca de autor OscarD0823 y referencia al proyecto.
- Instalador firmado con WebView2 sin conexión, entrega separada por funciones y ZIP de respaldo.
- Iniciador para descargar desde el repositorio público, elegir destino y preparar dependencias sin iniciar sesión en GitHub; se debe conservar el CMD junto al PS1.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/releases/tag/v1.0.3).

### 1.0.1 → 1.0.2 — Tutoriales interactivos y creador de instaladores

Fecha: 2026-08-27.

Fecha y cambios recuperados del commit 316aeca; no se conserva un Release separado de esta versión.

#### Uso y juegos

- Guía interactiva del inicio y demos por juego, con controles reales, navegación por teclado y narración de los pasos.
- Prácticas aisladas de los participantes, premios e historial reales.
- Mejoras de cámaras, pista y recuperación de Canicas, escenario de Patos y presentación de Pinball; etiquetas BETA y ayudas de controles.

#### Instaladores y pruebas

- Creación local con contraseña de firma protegida mediante DPAPI y comprobación previa de la clave.
- Caché de dependencias y validaciones para evitar repetir trabajo sin cambios.
- Verificador criptográfico del instalador y manifiesto; WebView2 sin conexión e instrucciones de entrega.
- Pruebas ampliadas de tutoriales, audio, accesibilidad, capacidad y semillas de Canicas.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/commit/316aeca).

### 1.0.0 → 1.0.1 — Versión intermedia sin notas independientes conservadas

Fecha no confirmada.

La documentación menciona compatibilidad del actualizador desde 1.0.1, pero el historial disponible salta de 1.0.0 a 1.0.2. No se inventa una lista de cambios para ese intervalo.

#### Estado del registro

- Sin etiqueta, fecha de publicación ni notas independientes conservadas en este repositorio. Los cambios confirmados están documentados en las versiones adyacentes.

### 1.0.0 — Base inicial de Fortuna Real

Fecha: 2026-08-25.

Resumen acumulado hasta el commit 27aea67, que todavía declara 1.0.0. La fecha corresponde al código, no a una publicación independiente del instalador.

#### Funciones iniciales

- Gestión de participantes, ganador directo, eliminación, premios, historial y rehabilitación de ganadores.
- Ruleta animada y Cartas, con anuncios de resultados y presentación de premios.
- Capacidad de hasta 200 participantes e integración de Canicas, Pinball y Patos 3D.
- Pistas procedurales, zonas temáticas y poderes en Canicas; cámaras, bosque y comportamiento adaptativo de Patos.
- Mejoras de rendimiento, controles de audio, funcionamiento de escritorio con Tauri y base del actualizador.

[Registro original de esta versión](https://github.com/OscarD0823/auralis-fortuna-real/commit/27aea67).

<!-- VERSION-HISTORY:END -->
