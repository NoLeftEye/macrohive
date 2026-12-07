# AGENTS.md — instrucciones y mapa del proyecto

Estas instrucciones aplican a todo el repositorio. Usa este documento como
fuente de consulta para orientarte antes de cambiar código y como mapa para
localizar responsabilidades y contratos. Confirma los detalles en la
implementación actual; el mapa no sustituye al código ni a las pruebas.

Macrohive es una aplicación Electron que carga datos desde archivos `.xlsx` o
una API HTTP/HTTPS, los persiste en SQLite y los muestra en una cuadrícula
virtualizada.

## Instrucciones para agentes

- Antes de editar, localiza el flujo y los consumidores afectados en el mapa y
  comprueba su implementación y pruebas. Haz cambios acotados y conserva los
  contratos entre renderer, preload, proceso principal y worker.
- Para cambios en Excel o API, mantén sincronizados la vista de origen, la
  validación y transformación del worker, los canales IPC, la persistencia y
  `test/source.test.js` o `test/parser.test.js`, según corresponda.
- El worker ejecuta el procesamiento y conserva en memoria las fuentes para las
  consultas. SQLite las persiste individualmente; agregar o sustituir fuentes
  es transaccional y conserva las demás. No asumas que una API se vuelve a
  consultar al iniciar.
- Mantén este documento alineado con los cambios de arquitectura, rutas,
  contratos, límites y comandos. Usa el README principal para la introducción
  y las instrucciones de uso; este archivo contiene el contexto de desarrollo
  y las pautas para agentes.
- Para cambios de comportamiento, ejecuta las pruebas dirigidas y, cuando
  corresponda, `npm test`. Para cambios únicamente documentales, comprueba los
  enlaces y revisa el diff.

## Dónde está cada cosa

| Ruta | Responsabilidad |
| --- | --- |
| [`README.md`](README.md) | Introducción y comandos básicos. |
| [`doc/issues.md`](doc/issues.md) | Fallos observados, reproducción y pistas de investigación. |
| [`package.json`](package.json) | Punto de entrada, scripts y dependencias de ejecución y desarrollo. |
| [`package-lock.json`](package-lock.json) | Versiones resueltas del árbol de dependencias de npm. |
| [`forge.config.js`](forge.config.js) | Configuración de empaquetado y formatos de distribución de Electron Forge. |
| [`assets/Macrohive.ico`](assets/Macrohive.ico), [`assets/Macrohive.png`](assets/Macrohive.png) y [`assets/WaitPhrases`](assets/WaitPhrases) | Icono de Windows, logo y frases de la pantalla de inicio. |
| [`src/main.js`](src/main.js) | Ciclo de vida y ventana Electron (incluido el overlay nativo en Windows), directorio del proyecto, diálogo de archivos, manejadores IPC y coordinación del proceso de análisis. |
| [`src/settings.js`](src/settings.js) | Roles de color, contraste, migración, validación y escritura atómica de `Macrohive.config.json`. |
| [`src/project-state.js`](src/project-state.js) | Validación, lectura y escritura atómica de lógicas, análisis y filtros del proyecto. |
| [`src/project-archive.js`](src/project-archive.js) | Creación y validación streaming de archivos ZIP `.mhv`. |
| [`src/project-files.js`](src/project-files.js) | Instantáneas, archivos temporales y sustitución recuperable del directorio de proyecto. |
| [`src/preload.js`](src/preload.js) | Puente que expone `window.api` a la interfaz mediante `contextBridge`. |
| [`src/splash-preload.js`](src/splash-preload.js) | Puente aislado para solicitar las frases del splash. |
| [`src/renderer/index.html`](src/renderer/index.html) | Estructura persistente, navegación, campo de búsqueda y política de seguridad de contenido. |
| [`src/renderer/splash.html`](src/renderer/splash.html), [`splash.css`](src/renderer/splash.css) y [`splash.js`](src/renderer/splash.js) | Presentación local de inicio en Windows y versión suministrada por el proceso principal. |
| [`src/renderer/action-bar.js`](src/renderer/action-bar.js) | Sintaxis, sugerencias y presentación de errores de la barra de acciones. |
| [`src/renderer/renderer.js`](src/renderer/renderer.js) | Ciclo de vida de secciones, interacción, carga, pestañas, caché y renderizado virtual de filas. |
| [`src/renderer/logic-model.js`](src/renderer/logic-model.js) | Contrato y validación de documentos lógicos, referencias y compatibilidad con metadatos de hojas. |
| [`src/renderer/typing-view.js`](src/renderer/typing-view.js) | Vista de tipado explícito, compatibilidad, referencias de las lógicas e importación/exportación. |
| [`src/renderer/logic-view.js`](src/renderer/logic-view.js) | Editor de lógicas y ciclo de vida de su interfaz. |
| [`src/renderer/report-view.js`](src/renderer/report-view.js) | Árbol de reportes y presentación virtualizada de resultados por hoja. |
| [`src/renderer/analysis-view.js`](src/renderer/analysis-view.js) | Configuración, vista previa y gráficas SVG de resúmenes por lógica. |
| [`src/renderer/data-toolbar.js`](src/renderer/data-toolbar.js) | Controles de filtros, columnas calculadas y programación de refresco en Vista de datos. |
| [`src/renderer/calc-dialog.js`](src/renderer/calc-dialog.js) | Editor y sugerencias de fórmulas, y modal de progreso de columnas calculadas. |
| [`src/renderer/styles.css`](src/renderer/styles.css) | Apariencia y dimensiones de la interfaz y la cuadrícula. |
| [`src/worker/worker.js`](src/worker/worker.js) | Proceso auxiliar: abre e hidrata el proyecto SQLite, carga Excel o API, conserva los datos de las hojas y devuelve metadatos o filas. |
| [`src/worker/report-engine.js`](src/worker/report-engine.js) | Evaluación de filtros, agrupaciones, medidas y consulta acotada de resultados. |
| [`src/worker/data-view.js`](src/worker/data-view.js) | Filtrado y orden de la vista, reutilizando las comparaciones de reportes. |
| [`src/worker/refresh-scheduler.js`](src/worker/refresh-scheduler.js) | Temporizadores, cuenta regresiva y control de refrescos API programados. |
| [`src/worker/sort.js`](src/worker/sort.js) | Comparación estable de filas por tipo, con vacíos al final. |
| [`src/worker/excel-parser.js`](src/worker/excel-parser.js) | Lectura con ExcelJS, validación y conversión de celdas. |
| [`src/worker/report-export.js`](src/worker/report-export.js) | Exportación streaming del reporte vigente a Excel y validación de sus límites. |
| [`src/worker/db.js`](src/worker/db.js) | SQLite (`better-sqlite3`): guarda y recupera fuentes, filas, tipos explícitos y definiciones de columnas calculadas. |
| [`src/worker/typing.js`](src/worker/typing.js) | Perfilado y conversión estricta y reversible de columnas; los decimales tipados usan `big.js`. |
| [`src/worker/typing-document.js`](src/worker/typing-document.js) | Formato JSON de tipado y validación de hojas, columnas y compatibilidad antes de importar. |
| [`src/worker/formula.js`](src/worker/formula.js) | Análisis, referencias y evaluación decimal de fórmulas de columnas calculadas. |
| [`src/worker/calculated.js`](src/worker/calculated.js) | Validación, cálculo, dependencias y reconstrucción de columnas calculadas. |
| [`src/worker/api-source.js`](src/worker/api-source.js) | Origen API: valida configuración y respuesta, ejecuta y prueba peticiones HTTP/HTTPS, detecta rutas candidatas y convierte un arreglo JSON de objetos en una hoja. |
| [`src/renderer/source-view.js`](src/renderer/source-view.js) | Vista Origen de datos: selector de tipo y formulario exclusivo Excel o API. |
| [`src/renderer/settings-view.js`](src/renderer/settings-view.js) | Vista Configuración: selectores y vista previa de roles de color. |
| [`test/settings.test.js`](test/settings.test.js) | Pruebas de creación, recuperación y errores del archivo de configuración. |
| [`test/source.test.js`](test/source.test.js) | Pruebas de persistencia SQLite y del origen API. |
| [`test/parser.test.js`](test/parser.test.js) | Pruebas del parser con archivos Excel generados durante las pruebas. |
| [`test/logic-model.test.js`](test/logic-model.test.js) | Pruebas del formato lógico y compatibilidad de referencias. |
| [`test/report-engine.test.js`](test/report-engine.test.js) | Pruebas del cálculo y navegación de resultados de reportes. |
| [`test/analysis.test.js`](test/analysis.test.js) | Pruebas de selección y validación de datos para gráficas. |
| [`test/data-view.test.js`](test/data-view.test.js) | Pruebas de filtros y programación de refresco. |
| [`test/typing.test.js`](test/typing.test.js) | Pruebas de conversiones, precisión decimal, fechas y documentos de tipado. |
| [`test/calculated.test.js`](test/calculated.test.js) | Pruebas de fórmulas, dependencias, persistencia y reconstrucción de columnas calculadas. |
| [`test/project-state.test.js`](test/project-state.test.js), [`test/project-archive.test.js`](test/project-archive.test.js) y [`test/project-files.test.js`](test/project-files.test.js) | Persistencia de configuraciones, formato ZIP y recuperación del proyecto. |
| [`test/ui.test.js`](test/ui.test.js) y [`test/fixtures`](test/fixtures) | Pruebas de interfaz Electron y de importación/exportación mediante IPC. |
| [`.gitignore`](.gitignore) | Exclusiones de Git, incluidas `node_modules` y `.env`. |

`node_modules` contiene dependencias instaladas, no código fuente del proyecto.

## Arquitectura y flujo de datos

```text
index.html + styles.css + renderer.js
            |               |
            |               +---- logic-view.js ---- logic-model.js
            |               +---- typing-view.js
            |               +---- report-view.js
            |               +---- analysis-view.js
            |               +---- data-toolbar.js ---- calc-dialog.js
            |               +---- source-view.js (Excel o API)
            |                       | estado y metadatos en el renderer
            | window.api (contextBridge)
            v
         preload.js
            | IPC de Electron
            v
          main.js ---- diálogos nativos y archivos JSON de lógicas y tipado
            | utilityProcess: mensajes con id
            v
       worker/worker.js ---- report-engine.js
            |                 |
            |                 +---- db.js ---- SQLite: TEMP/proyecto
            +---- typing.js y typing-document.js ---- big.js
            +---- calculated.js ---- formula.js ---- big.js
            +---- excel-parser.js ---- ExcelJS ---- archivo .xlsx
            +---- api-source.js ------ fetch ---- API HTTP/HTTPS
```

La ventana se crea en `main.js` con aislamiento de contexto, integración de
Node desactivada y sandbox activado. El renderer accede a las operaciones
privilegiadas mediante el puente de `preload.js`, no importando módulos de Node.

1. Al iniciar, `renderer.js` llama a `openProject()`. `main.js` abre el proceso
   auxiliar y este abre SQLite en `TEMP/proyecto` (o en
   `MACROHIVE_PROJECT_DIR` si está definida), recupera las fuentes, sus datos,
   lógicas, análisis y filtros guardados.
   Si no hay datos, se muestra Origen de datos; si hay, Vista de datos.
2. Para Excel, el usuario elige un `.xlsx` con el diálogo o lo arrastra a la
   ventana. `pickFile()` o `pathForFile(file)` obtiene la ruta y
   `listExcelSheets(filePath)` lista las hojas y el usuario selecciona las que
   desea cargar. `loadExcel(filePath, sheetNames, replaceId)` envía `excel:load`.
   ExcelJS lee el libro en memoria tanto para listar como para importar.
3. La barra de Origen de datos abre con **Agregar** un modal para Excel o API.
   Para API, `source-view.js` permite configurar URL, método, Authorization,
   body opcional y ruta de datos. **Tests** llama a `testApi()` y comprueba la
   respuesta sin persistirla; **Aceptar** llama a `loadApi()`. El worker
   ejecuta la petición y convierte la ruta seleccionada en una hoja.
4. Después de una carga válida, el worker agrega las fuentes seleccionadas o
   reemplaza una fuente en una transacción SQLite y vuelve a hidratar el proyecto.
   **Actualizar** vuelve a consultar una API usando la configuración guardada.
   Las API no se ejecutan automáticamente al iniciar.
   El progreso y la respuesta se correlacionan con un `id` de solicitud.
5. El principal devuelve al renderer los metadatos de las hojas. Al seleccionar
   una hoja o desplazarse, el renderer solicita bloques mediante `getRows`; el
   worker devuelve solo el segmento pedido y el renderer mantiene una caché y
   dibuja el intervalo visible más un margen.

### Formatos y límites de los orígenes

- **Excel:** solo se aceptan archivos `.xlsx`. Las reglas de encabezados,
  fórmulas, celdas y filas están detalladas en [Reglas del parser](#reglas-del-parser).
- Se permiten hasta cinco fuentes: cada hoja Excel seleccionada o cada API cuenta
  como una. Los nombres de pestaña nuevos se hacen únicos; al sustituir o
  actualizar se mantiene el nombre de la fuente. Los proyectos anteriores con
  más de cinco hojas se conservan, pero no permiten agregar fuentes adicionales.
- **API:** se admiten URL HTTP/HTTPS y métodos GET, POST, PUT, PATCH y DELETE.
  Authorization se envía como header; el body es opcional, se envía con
  `Content-Type: application/json` cuando está habilitado y no vacío, y no se
  admite con GET. La petición agota el tiempo a los 30 segundos y la respuesta
  se limita a 100 MB.
- La respuesta debe ser JSON válido y contener un arreglo **no vacío** de
  objetos, en la raíz o en la ruta indicada por `dataPath` (por ejemplo
  `resultado.items`). Una ruta vacía selecciona la raíz. **Tests** detecta
  arreglos candidatos hasta cuatro niveles de propiedades y reporta la cantidad
  de registros; no guarda los datos.
- La hoja API se llama `API` o recibe un sufijo para evitar duplicados. Sus encabezados son la unión de las claves de los
  objetos; los valores `null` o ausentes se convierten en celdas vacías y los
  valores que sean objetos o arreglos se serializan como texto JSON.
- SQLite conserva cada origen/configuración junto a su hoja y filas. La
  configuración de API, incluido el valor de Authorization, se guarda tal cual;
  la carga inicial posterior lee el dataset persistido, no repite la petición.
- La tabla de orígenes cuenta una vez cada lógica que referencia la fuente en
  agrupaciones, medidas, condiciones o análisis, y cada grupo de proyecto que
  contiene alguna de esas lógicas. Cuenta los análisis por su propia fuente y
  las columnas calculadas mediante los metadatos de la hoja correspondiente.

La barra lateral mantiene una sola sección montada: Origen de datos, Tipado de
datos, Vista de datos, Lógicas, Reportes, Configuración o Análisis. El campo
superior ejecuta acciones, no búsquedas de texto. El menú junto al título permite
crear, guardar y abrir proyectos, y abrir Origen de datos; Recargar origen de
datos permanece deshabilitado.
Al salir de la vista de datos se desmonta su DOM, se retiran sus escuchadores, se cancela
el renderizado programado y se invalida cualquier respuesta pendiente; además,
se vacía la caché de bloques del renderer. Se conserva el dataset en el worker,
sus metadatos y la hoja seleccionada para volver sin analizarlo de nuevo. Por
tanto, la memoria de las filas del worker no se libera al cambiar de sección.
En Windows el overlay de Electron proporciona los controles nativos de ventana;
en otras plataformas se conserva la barra de título nativa.

En Windows el proceso principal muestra una ventana de inicio independiente sin
marco, desplazable y con botón de cierre. Esta muestra el logo y
`app.getVersion()`, mientras la ventana principal permanece oculta.
El splash conserva un área de contenido de 500 × 500 píxeles dentro de una
ventana transparente de 548 × 548, con 24 píxeles por lado para el resplandor
del borde neón animado. Rota aleatoriamente las líneas no vacías de `assets/WaitPhrases`
cada 2,5 segundos, sin repetir la frase anterior cuando hay varias distintas;
informa si no puede cargar el archivo. Los números decorativos se ocultan si
el sistema solicita movimiento reducido; el borde permanece estático.
La ventana de inicio se mantiene al menos cinco segundos desde que se muestra y
hasta que el renderer recupera el proyecto y presenta las primeras filas de la
vista inicial, si existen. Si la recuperación o la consulta de filas falla, la
ventana principal muestra el error después de la espera mínima. Cerrar el splash
cancela el inicio; un fallo al cargar una ventana o la salida de su renderer
durante el inicio se notifica y cancela el arranque. Las ventanas usan sandbox
y aislamiento de contexto. El icono ICO se configura para la ventana, el
ejecutable y el instalador Squirrel; el identificador de aplicación de Windows
empaquetada coincide con el de sus accesos directos Squirrel. Linux y macOS
conservan su comportamiento previo.

Configuración muestra el grupo Apariencia y guarda los roles de fondo
(`#2e294e`), acento principal (`#d90368`), acento secundario (`#820263`) y
confirmación (`#7bf1a8`) en `Macrohive.config.json`, junto al ejecutable
empaquetado o en la raíz del proyecto en desarrollo. Cada entrada de
`appearance.colors` tiene `{ color, textColor }`; el texto blanco o negro se
calcula a partir de la luminancia en el proceso principal y se recalcula al
cambiar o recuperar el color. Los archivos anteriores con `accentColor` se
migran conservando ese valor y las demás preferencias. Al inicio se crea la
configuración predeterminada si no existe; un JSON inválido se restablece con
aviso. Un error de lectura o escritura se informa y cierra la aplicación.
El proceso principal valida y escribe atómicamente; el renderer aplica los
roles mediante variables CSS y la barra nativa de Windows usa el fondo y su
texto. El splash usa los colores guardados al iniciar. No depende de
`MACROHIVE_PROJECT_DIR`.

En la vista de datos cada encabezado alterna ascendente, descendente y orden
original. El orden se conserva por hoja durante la sesión y se reinicia al cargar
otro origen. El worker ordena todas las filas sin modificar las originales; el índice
mostrado corresponde a la posición en la vista ordenada. Los números, booleanos y
textos se ordenan por tipo, con comparación de texto en español y numérica; los
vacíos van al final en ambas direcciones y los empates mantienen el orden original.

La barra inferior muestra el tipo de la fuente y un cuadro desplegable con el
archivo o URL. La barra superior permite filtrar la hoja activa por columna,
operador y literal: los filtros se combinan con Y y usan exactamente las reglas
de comparación y tipado del motor de reportes. Se guardan por `source.id` en el
proyecto y no afectan los datos de origen, reportes ni análisis.
El worker prepara una vista filtrada y ordenada, devuelve su identificador y
conteo y pagina bloques de hasta 200 filas; un cambio de datos o tipado la
invalida. La numeración corresponde a la vista, no al índice original. Un
filtro que deja de ser válido tras cambiar una fuente o tipo se informa y se
puede quitar.

La barra de acciones admite `\fd`, `\dv nombre`, `\logica nombre`,
`\reporte nombre` y `\filtrar fuente.columna operador valor`. Las referencias
con puntos o símbolos pueden citarse como cadenas JSON; `""` representa un
literal vacío. Los nombres se resuelven primero exactamente y luego sin
distinguir mayúsculas si no hay ambigüedad. La barra sugiere comandos, fuentes,
columnas y lógicas; los errores muestran neón rojo y un aviso de cinco segundos.
Filtrar agrega condiciones solo a la Vista de datos y abre la fuente indicada.
Ctrl + Espacio cierra los diálogos abiertos (puede descartar borradores) y
enfoca la barra; no interrumpe el modal bloqueante de cálculo.
La validación se efectúa en el worker antes de modificar filtros, y la revisión
impide aplicar el filtro si los datos cambian entre validación y preparación.

En fuentes API se puede refrescar manualmente o programar un intervalo entero
entre 1 y 86400 segundos; con columnas calculadas el mínimo es 15 segundos.
El temporizador y la cuenta regresiva viven en el
worker, por fuente y durante la sesión; continúan al cambiar de sección y se
detienen al cerrar o reabrir el proyecto. El intervalo siguiente comienza al
terminar la petición anterior, sin solaparse con ella. Los errores se notifican
y la programación reintenta tras otro intervalo. Detener o cambiar la
programación invalida el resultado pendiente antes de persistirlo. Las cargas y
refrescos se serializan, y cada actualización invalida cachés y reportes como
una actualización manual. Se descarta el tipado previo de esa fuente salvo el
tipo Número de las columnas calculadas reconstruidas.

### Tipado de datos

`column_types` contiene un arreglo JSON alineado con los encabezados, con `null`
para Original o `text`, `number`, `date` y `boolean` para tipos explícitos.
Un valor SQL `NULL` significa que todas las columnas están en Original. El worker
conserva los datos originales y materializa las conversiones; antes de persistir
una indicación valida la columna completa y verifica la revisión del dataset.
Sustituir o actualizar una fuente descarta solo su tipado, salvo el tipo Número
de las columnas calculadas reconstruidas al refrescar una API; cambiar tipos o
fuentes invalida el reporte y los órdenes en caché.

Importar y exportar usa JSON versionado con todas las hojas y columnas. Al
importar se exige correspondencia exacta de nombres, sin importar el orden, y
se validan todos los valores antes de guardar todas las hojas en una transacción.
Los documentos de tipado no incluyen datos ni configuración del origen y
comparten el límite de 10 MB de los documentos lógicos.
El documento usa `format: "macrohive-column-types"`, `version: 1` y
`sheets: [{ name, columns: [{ name, type }] }]`; `type` puede ser `null` o
uno de los tipos explícitos indicados arriba. No se admiten hojas o columnas
duplicadas, faltantes o adicionales. Importar reemplaza las indicaciones de todas
las hojas, incluyendo las que vuelven a Original mediante `null`. El tipo de una
columna calculada o usada por una fórmula está bloqueado: importar solo permite
conservar su tipo.

La vista ofrece solo tipos compatibles, permite volver a Original y muestra
hasta tres ejemplos por tipo incompatible en el tooltip. Sus conteos y el panel
derecho se calculan a partir de las referencias de todas las lógicas en memoria.
El selector de hoja aparece cuando hay varias; importar y exportar requieren
datos cargados y actúan sobre el conjunto completo.

Los decimales tipados se representan entre procesos como
`{ type: 'number', value: '<decimal>' }` y las fechas como
`{ type: 'date', value: 'AAAA-MM-DD' }`. No convertir decimales tipados a
`Number`: filtros, agrupaciones, agregados y orden usan `big.js`. El promedio se
redondea a seis decimales, mitad hacia arriba. Las fechas se comparan como días
de calendario, sin zona horaria, y permiten mínimo y máximo. Las reglas de
entrada y límites están en el README. Las lógicas no incluyen el tipado y las
columnas Original conservan su semántica anterior.

### Columnas calculadas

Se crean desde la barra de la Vista de datos («Columna calculada») con una
fórmula `Fuente.Columna` combinada con `+ - * /`, signo unario y paréntesis
(nombres con espacios o puntos se escriben entre comillas JSON). Solo se usan
columnas numéricas (tipo Número explícito o implícito, vacíos = 0) de la misma
fuente y anteriores a la calculada. Las fórmulas también admiten constantes
numéricas, con un máximo de 2000 caracteres; los nombres de columna admiten
hasta 255 caracteres. `formula.js` analiza y evalúa con `big.js`;
`calculated.js` añade, edita, elimina y reconstruye (`rebuild`) columnas.
El resultado se guarda como valor fijo (decimal) en SQLite, con tipo `number`
y la definición en `sheets.calculated` (JSON alineado con encabezados:
`null` o `{ formula }`; esquema v3). Las columnas calculadas no pueden
cambiar de tipo, como tampoco las columnas usadas por una fórmula; importar
tipado no puede cambiarlos. Al editar se recalculan las columnas calculadas
posteriores, y no se elimina una que otra calculada use. Los mensajes `calc-add`,
`calc-update` y `calc-remove` (IPC `calc:add`, `calc:update`, `calc:remove`,
puente `addCalculatedColumn`, `updateCalculatedColumn`,
`removeCalculatedColumn`) comparten el canal de progreso; el cálculo emite
`{ calculating: true, rows, total }` y la interfaz muestra el modal bloqueante
«Calculando..» (`calc-dialog.js`). Al
refrescar una API se recalculan antes de persistir; con columnas calculadas el
refresco mínimo (manual y programado) es de 15 s. Una programación existente
con intervalo menor se ajusta a 15 s al agregar columnas calculadas. Si falla
el recálculo no se guardan los datos nuevos. Un origen Excel nuevo descarta las
columnas calculadas.

### Lógicas

Las lógicas son planos en memoria, no resultados. Cada una tiene un nombre y
listas de agrupaciones, medidas y condiciones. Una referencia guarda por
separado los nombres exactos de hoja y columna; la interfaz los representa como
`["Hoja"]["Columna"]`, escapando comillas y caracteres especiales. Las
agrupaciones indican columnas para valores únicos; las medidas disponibles son
conteo por hoja, suma, promedio, mínimo y máximo. Las condiciones usan `=`,
`!=`, `>`, `<`, `>=`, `<=` o `~`; este último divide el literal por espacios,
ignora espacios repetidos y exige que cada término no vacío aparezca como
subcadena de la representación textual del valor, sin distinguir mayúsculas.
La primera condición inicia la expresión y las restantes
se unen con Y/O. Y tiene precedencia sobre O. El valor se conserva literalmente
como texto, sin evaluación ni conversión de tipos en esta etapa.

El árbol «Proyecto» contiene lógicas y grupos de un nivel. La barra lateral permite
crear, renombrar y eliminar grupos; al eliminar un grupo se confirman y eliminan
también sus lógicas. Se pueden mover lógicas con el selector de grupo o arrastrándolas
y ordenar los elementos entre hermanos mediante arrastre o flechas. Las tablas resumen
agrupaciones, medidas y filtros; las agrupaciones y medidas pueden reordenarse por
separado mediante arrastre o flechas, mientras que los filtros no se reordenan.
Sus formularios modales muestran una expresión del borrador; para
filtros también muestran la expresión completa con la precedencia de Y sobre O.
Los cambios se aplican al guardar; cancelar o cerrar el modal los descarta.
El encabezado permite renombrar, copiar, exportar individualmente o eliminar la lógica
seleccionada. La copia recibe un nombre único, se inserta junto a la original en el
mismo grupo y sus agrupaciones, medidas y filtros se editan de forma independiente.
Cada fila de las tablas permite editar o quitar su elemento. La barra inferior de Lógicas muestra la cantidad de grupos de proyecto, además
de las lógicas y los datos de la hoja activa.

Las lógicas y grupos se conservan en `renderer.js` y se guardan automáticamente
en el JSON del proyecto junto con los análisis; la selección solo dura la sesión.
Al salir de la sección se desmontan su DOM y sus escuchadores.
`logic-view.js` edita los planos con los metadatos de hojas y encabezados;
`logic-model.js` valida y comprueba referencias. La sección no solicita filas
al worker ni procesa el origen de datos.

El formato JSON contiene `format: "mci-auditor-logic"`, `version: 3`,
`kind: "logic" | "document"` y un arreglo `logics`. Un documento completo incluye
`folders`, con `{ id, name, order }`, y cada lógica incluye `id`, `folderId` (nulo
para la raíz) y `order`. Los órdenes son índices consecutivos entre hermanos: grupos
y lógicas sin grupo comparten la raíz; cada grupo ordena sus propias lógicas.
Se conservan grupos vacíos. Una exportación individual omite estos metadatos de
organización. Los campos del plano de cada lógica
son `name`, `groups`, `measures`, `conditions` y el arreglo opcional `analyses`; los elementos usan `sheet` y
`column` separados. Una medida de conteo usa `operation: "count"` y `column`
vacía; las demás usan `sum`, `average`, `min` o `max`. Cada condición incluye
`operator`, `value` y `join` (`AND` o `OR`); el conector de la primera se
ignora. La importación valida estructura y versión antes de añadir lógicas,
sin reemplazar las existentes y conserva el orden importado al final de la raíz.
Los nombres de lógicas admiten de 1 a 29 caracteres ASCII: letras, números, `.` y
`_`; son únicos sin distinguir mayúsculas. Al escribir, los espacios se sustituyen
por `_`, se rechazan otros caracteres y el tooltip indica los caracteres restantes.
Los nombres automáticos y de copia respetan el límite. Al abrir proyectos anteriores
o importar lógicas se normalizan los acentos, se sustituyen por `_` los caracteres no
permitidos, se trunca a 29 y se resuelven colisiones con un contador. Se notifican
los nombres cambiados; la migración del proyecto se guarda mediante la cola normal.
La importación sigue rechazando conflictos entre nombres ya válidos y entre grupos.
Los grupos siguen siendo únicos ignorando espacios exteriores y mayúsculas/minúsculas.
Los cambios de nombre inválidos se revierten.
`kind: "logic"` exige exactamente una lógica; un documento importado puede contener
solo grupos vacíos, pero no estar completamente vacío. De la versión 1 solo se acepta
un archivo con exactamente una lógica, que se añade sin grupo al final de la raíz.
La versión 2 también se importa; las exportaciones nuevas usan la versión 3.
Los nombres deben contener texto
y las referencias deben tener hoja y, salvo el conteo, columna no vacías.
Los archivos se limitan a 10 MB.

Ejemplo de una lógica exportada:

```json
{
  "format": "mci-auditor-logic",
  "version": 3,
  "kind": "logic",
  "logics": [{
    "name": "Resumen_de_ventas",
    "groups": [{ "sheet": "Ventas", "column": "Tipo de artículo" }],
    "measures": [
      { "operation": "count", "sheet": "Ventas", "column": "" },
      { "operation": "sum", "sheet": "Ventas", "column": "Importe" }
    ],
    "conditions": [
      { "sheet": "Ventas", "column": "Estado", "operator": "=", "value": "Activo", "join": "AND" },
      { "sheet": "Ventas", "column": "Importe", "operator": ">", "value": "100", "join": "AND" }
    ]
  }]
}
```

La compatibilidad comprueba nombres exactos de hojas y columnas contra los
metadatos cargados. Las referencias faltantes se indican, pero no se descarta
la lógica: puede exportarse o corregirse. La comprobación no valida tipos,
valores ni la forma de combinar hojas. Al agregar, sustituir o actualizar fuentes
se conservan las lógicas y se vuelven a comprobar sus referencias. Una carga inicial permite
importar primero un documento lógico y comprobarlo cuando se cargan los datos.

### Análisis

Cada lógica puede contener `analyses: [{ name, type, sheet, group, measure }]`.
`type` es `bar`, `line` o `pie`; `group` es el nombre de una agrupación de la
fuente o `null` cuando el resumen no tiene agrupaciones, y `measure` contiene
`{ operation, column }`, con columna vacía para conteo. Se conserva solo la
configuración, no los datos. El formato valida su estructura sin exigir que las
referencias todavía existan en la lógica: al mostrar la gráfica se informa
si una fuente, agrupación o medida ya no está disponible. Copiar una lógica
copia sus análisis de forma independiente.

La vista permite crear, editar y eliminar gráficas, previsualizarlas y filtrar
por grupo de lógicas. Por cada lógica solicita `createReport` y páginas de
`getReportSummary` sin totales; serializa esas solicitudes porque el worker
mantiene un solo reporte vigente. La caché dura solo mientras la vista está
montada y se descartan respuestas tardías al salir. Cada gráfica usa una fuente
y hasta 500 combinaciones; sus etiquetas incluyen todas las agrupaciones,
empezando por la seleccionada. No se grafican medidas vacías o no numéricas,
ni valores fuera del rango de JavaScript. Pastel exige valores no negativos y
al menos uno positivo. Los decimales se aproximan para el dibujo y se muestran
sin convertir en la tabla de datos. Cambiar datos, tipado o lógica y volver a
la vista recalcula los resultados.

### Reportes

El árbol Proyecto muestra los grupos y el mismo orden que Lógicas, sin controles
de edición ni arrastre. Cada nombre de lógica identifica una entrada. Seleccionarla
solicita al worker un resultado actualizado; una lógica sin referencias necesita
configurarse antes. Se validan todas las referencias antes de mostrar resultados.
Cada hoja referenciada produce una sección independiente, sin unión entre hojas:
se filtran sus condiciones por hoja, manteniendo su orden y la precedencia de Y
sobre O; el conector de la primera condición de cada hoja se ignora.

La barra de herramientas permite cambiar entre **Resumen** y **Detalle** y
elegir una hoja si hay varias. Resumen es la vista inicial para cada lógica:
muestra una fila por combinación única de grupos, con una columna por grupo y
otra por medida (`Tipo-Columna`; el conteo usa `Conteo-filas`). Sin grupos,
muestra las medidas totales en una fila, incluso si ninguna fila cumple los
filtros. Sin grupos ni medidas indica que no hay datos que resumir.
Los encabezados de Resumen alternan orden ascendente, descendente y original.
El orden se aplica a todas las combinaciones antes de paginarlas, se conserva por
hoja al cambiar entre Resumen y Detalle y se reinicia al regenerar el reporte.
El botón **Totales**, apagado inicialmente, agrega al final una fila de total
general en resúmenes agrupados con medidas; solo las columnas de medidas llevan
valores y estos proceden de las filas filtradas. No cambia resúmenes sin grupos.
Detalle no se reordena.

En Detalle, los grupos siguen el orden de la lógica y la primera aparición de
cada valor; pueden expandirse para ver grupos anidados y las filas filtradas
con todas sus columnas. Sin grupos se muestran las filas directamente. Se
muestran medidas en cada grupo y el total de la hoja. Conteo incluye todas las
filas filtradas; suma y promedio consideran valores numéricos, y mínimo y máximo
también admiten fechas tipadas. Las medidas devuelven `—` cuando no hay valores
compatibles. Los vacíos se agrupan juntos.

En columnas Original, los literales se convierten a número o booleano (`true`/`false`,
sin distinguir mayúsculas ni espacios exteriores) según el tipo de la celda;
una conversión inválida no coincide. Los demás valores se comparan como texto,
respetando mayúsculas. El operador `~` busca todos los términos del literal como
subcadenas, sin distinguir mayúsculas y convirtiendo valores tipados a texto.
Vacío es igual al literal vacío, distinto de un literal
no vacío y no participa en comparaciones de orden. Las fechas convertidas a ISO
por el parser se comparan como texto en modo Original. En columnas tipadas se
usan las reglas del tipo explícito; un literal incompatible causa un error al
generar el reporte, y las fechas se comparan cronológicamente.

El worker conserva el resultado y la interfaz solicita bloques de hasta 200
entradas para cualquiera de las vistas; ambas se renderizan virtualmente. Se
visualiza una hoja a la vez en una cuadrícula que ocupa el espacio disponible,
sin un segundo desplazamiento vertical en el contenedor. Cambiar de
sección descarta las respuestas tardías; volver recalcula. Cambiar una fuente
invalida el resultado y conserva las lógicas.
El botón Exportar abre un modal con una opción por lógica: Excluir, Resumen,
Detalle o Ambos. Muestra el grupo y el número de hojas de origen referenciadas;
las lógicas sin referencias no se pueden seleccionar. Comienza sin selección
y admite de una a diez hojas de Excel, contando cada modalidad por hoja de
origen y Ambos como dos. El diálogo nativo elige carpeta y archivo. El worker
calcula por separado las lógicas seleccionadas y valida todas antes de guardar;
el resultado de cada hoja de origen se exporta por separado. Resumen respeta
el orden aplicado a la lógica visible y usa el orden original en las demás; la
opción **Totales** activa incluye la fila de total general en el Resumen de la
lógica visible. Las demás lógicas no reciben esa opción.
Detalle incluye solo las columnas originales y las filas filtradas en el orden
del origen, sin grupos, medidas ni total, y sin cambiar la expansión. Los
nombres de las hojas identifican la lógica y el origen cuando el espacio lo
permite, terminan en `_R` para resumen o `_D` para detalle y usan un contador
antes del sufijo para evitar colisiones sin distinguir mayúsculas. El worker genera
el libro por streaming en un temporal y lo publica tras comprobar la vigencia;
los errores no deben reemplazar el destino. Los nombres se ajustan a las reglas
de Excel, y se rechazan resultados que excedan sus límites de filas, columnas
o longitud de celda. Fechas tipadas se guardan como texto DD/MM/AAAA; números
tipados se guardan como números de Excel y pueden perder precisión.

### Contratos entre componentes

| Puente / canal | Solicitud y respuesta |
| --- | --- |
| `pickFile()` / `excel:pick` | Abre el diálogo nativo; devuelve una ruta o `null` si se cancela. |
| `pathForFile(file)` | Obtiene en preload la ruta de un archivo arrastrado mediante `webUtils`. |
| `listExcelSheets(filePath)` / `excel:sheets` | Devuelve los nombres de hojas del libro para su selección. |
| `loadExcel(filePath, sheetNames, replaceId)` / `excel:load` | Agrega las hojas seleccionadas o sustituye una fuente Excel; devuelve `{ ok: true, sheets, sources }` o `{ ok: false, validation, message }`. Cada hoja tiene `{ name, headers, rowCount, columnTypes, calculated, numeric }`; los tres últimos arreglos están alineados con los encabezados. |
| `loadApi(config)` / `api:load` | Agrega la API configurada; devuelve `{ ok: true, sheets, sources }` o `{ ok: false, validation, message }`. |
| `refreshApi(sourceId)` / `api:refresh` | Vuelve a consultar la API guardada y sustituye solo esa fuente. Con columnas calculadas exige 15 s desde la última carga y las reconstruye. Devuelve el mismo resultado que `loadApi`. |
| `scheduleApi(sourceId, seconds)` / `api:schedule` | Programa la fuente API con segundos enteros de 1 a 86400, o de 15 a 86400 si tiene columnas calculadas; `null` detiene la programación. |
| `onScheduleEvent(callback)` / `api:schedule-event` | Notifica estado, tiempo restante, detención, errores, actualización con `sheets` y `sources`, o salida del worker. |
| `testApi(config)` / `api:test` | Prueba la petición sin guardar el dataset; devuelve estado, duración, columnas/registros y candidatas, o un error. |
| `openProject()` / `project:open` | Abre o crea SQLite y devuelve `{ ok: true, sheets, sources, projectState }`, o `{ ok: false, message }`. `projectState` contiene `{ logics, folders, filters, nameChanges? }`; cada filtro se agrupa por ID de fuente y `nameChanges` enumera las migraciones de nombres. |
| `saveProjectLogics(logics, folders)` / `project:save-logics`; `saveProjectFilters(sources)` / `project:save-filters` | Validan y guardan atómicamente los JSON, con escrituras serializadas. |
| `confirmProjectReplacement()` / `project:confirm-replace` | Ofrece guardar, descartar o cancelar y devuelve `save`, `discard` o `cancel`. |
| `chooseProject()` / `project:choose`; `saveProject()` / `project:save` | Eligen archivo `.mhv` para abrir o guardar; el guardado devuelve `false` si se cancela. |
| `newProject()` / `project:new`; `importProject(file)` / `project:import` | Sustituyen el proyecto por uno vacío o por el archivo validado y devuelven `{ sheets, sources, projectState, warning? }`. |
| `onProjectCloseRequest`, `projectCloseReady`, `onProjectCloseCanceled` / `project:flush-before-close`, `project:close-ready`, `project:close-canceled` | Esperan las escrituras pendientes antes de cerrar y permiten cancelar si fallan. |
| `startupReady()` / `startup:ready` | Notifica que el renderer principal terminó el arranque y preparó las primeras filas o mostró un error. En Windows permite cerrar el splash tras el mínimo de cinco segundos; el proceso principal verifica el emisor. |
| `splashApi.getPhrases()` / `splash:phrases` | Lee el archivo UTF-8 de frases; el proceso principal acepta solo solicitudes del renderer principal del splash y propaga errores de lectura. |
| `getSettings()` / `settings:get` | Devuelve la configuración de aplicación cargada al iniciar. |
| `setAppearanceColor(role, color)` / `settings:set-color` | Valida el rol y color `#rrggbb`, calcula su texto blanco o negro, guarda y devuelve la configuración actualizada. |
| `onProgress(callback)` / `excel:progress` | Entrega objetos `{ sheet, rows }` al leer Excel, `{ calculating: true, rows, total }` al calcular columnas o `{ saving: true }` al guardar; la notificación final de cada hoja Excel también contiene `done: true`. |
| `addCalculatedColumn(sheet, name, formula)` / `calc:add` | Agrega una columna calculada a la hoja indicada por índice. Devuelve `{ ok: true, sheets, sources }` o `{ ok: false, validation, message }`. |
| `updateCalculatedColumn(sheet, column, formula)` / `calc:update` | Cambia la fórmula de una columna por índice y recalcula las posteriores; devuelve el mismo resultado que `calc:add`. |
| `removeCalculatedColumn(sheet, column)` / `calc:remove` | Elimina una columna calculada por índice si ninguna otra depende de ella; devuelve el mismo resultado que `calc:add`. |
| `getRows(sheet, start, count, sort)` / `excel:rows` | Recibe el índice de hoja, inicio, cantidad y orden opcional `{ column, direction }`; devuelve un arreglo de filas, cada una un arreglo de valores. |
| `prepareDataView(sheet, filters, sort, revision)` / `data:view` | Valida filtros `{ column, operator, value }` y orden, prepara la vista y devuelve `{ viewId, rowCount }`; `revision` opcional rechaza datos obsoletos. |
| `validateDataFilters(sheet, filters)` / `data:validate` | Valida los filtros sin modificar la vista y devuelve la revisión del dataset. |
| `getDataViewRows(viewId, start, count)` / `data:rows` | Devuelve hasta 200 filas de la vista vigente; rechaza identificadores obsoletos. |
| `getTypingProfile(sheet)` / `typing:profile` | Devuelve `{ revision, columns }` con tipo observado, tipos compatibles, ejemplos de incompatibilidad y `locked` por columna. |
| `applyColumnType(sheet, column, columnType, revision)` / `typing:apply` | Aplica un tipo explícito o `null` para Original; valida revisión y compatibilidad y devuelve `{ revision, sheets }`. |
| `importTyping(revision)` / `typing:import` | Abre y valida un documento de tipado; devuelve `{ revision, sheets }` tras aplicarlo o `null` si se cancela. |
| `exportTyping()` / `typing:export` | Exporta el tipado actual mediante un diálogo nativo; devuelve `true` si guardó o `false` si se canceló. |
| `createReport(logic)` / `report:create` | Valida y calcula el reporte; devuelve `{ reportId, sheets }` con metadatos, medidas y conteos por hoja. |
| `getReportEntries(reportId, sheet, start, count)` / `report:entries` | Devuelve hasta 200 grupos o filas visibles de una hoja; rechaza reportes obsoletos. |
| `getReportSummary(reportId, sheet, start, count, sort, includeTotals)` / `report:summary` | Devuelve hasta 200 combinaciones de valores agrupados y sus medidas, con orden opcional `{ column, direction }`; `includeTotals` agrega la fila de total general al final cuando hay grupos y medidas; rechaza reportes obsoletos. |
| `toggleReportGroup(reportId, sheet, groupId)` / `report:toggle` | Expande o contrae un grupo y devuelve el nuevo número de entradas visibles. |
| `exportReport(reportId, selections)` / `report:export` | Solicita destino `.xlsx` y exporta selecciones `{ logic, mode, sorts, includeTotals }`; devuelve `true` si guardó o `false` si se canceló. `mode` es `summary`, `detail` o `both`; `sorts` contiene `{ sheet, sort }` por índice de hoja para el resumen e `includeTotals` controla la fila general en el Resumen de la lógica visible. Rechaza reportes obsoletos y selecciones inválidas. |
| `importLogics()` / `logic:import` | Diálogo nativo y lectura UTF-8 de JSON; devuelve texto o `null` si se cancela. |
| `exportLogics(text)` / `logic:export` | Diálogo nativo y escritura UTF-8; devuelve `true` si guardó o `false` si se canceló. |
| `confirmLogicReplacement()` / `logic:confirm-replace` | Canal heredado para confirmar reemplazo de lógicas; el flujo de fuentes ya no lo usa. |

Entre `main.js` y `worker.js`, las solicitudes `project-open`, `project-close`,
`project-backup`, `project-validate`, `excel-sheets`, `load`,
`load-api`, `refresh-api`, `schedule-refresh`, `test-api`, `rows`, `data-view`, `data-validate`, `data-view-rows`, `typing-profile`, `typing-apply`,
`typing-import`, `typing-export`, `calc-add`, `calc-update`, `calc-remove`,
`report`, `report-entries`, `report-summary`, `report-toggle` y `report-export`
llevan un `id`. El worker responde con el mismo `id` y un tipo
`progress`, `loaded`, `excel-sheets`, `tested`, `rows`, `data-view`, `data-validate`, `schedule-refresh`, `report`, `report-entries`,
`report-summary`, `report-toggle`, `typing-profile`, `typing-applied`,
`typing-export`, `report-export`, `project-closed`, `project-backed-up`,
`project-validated` o `error`. Los errores incluyen `message` y
la marca `validation`; los eventos autónomos `schedule-event` no llevan `id`.
Si el proceso auxiliar termina, el principal rechaza
las solicitudes pendientes. El parser Excel devuelve
`{ sheets: [{ name, headers, rows }] }`; el origen API devuelve una hoja con la
misma forma. El worker transforma las hojas a metadatos para la carga y conserva
sus filas para consultas posteriores.

La base se abre en `TEMP/proyecto`, junto a la raíz de la aplicación (al
empaquetar, junto al ejecutable); `MACROHIVE_PROJECT_DIR` permite indicar otro
directorio base. La migración del esquema anterior asigna un origen a cada hoja
existente sin descartar datos ni tipados. Las operaciones de carga y sustitución
son transaccionales y conservan las demás fuentes. La tabla `sources` conserva tipo,
configuración y fecha de carga. Para API, esto incluye Authorization sin
cifrado; la restauración de inicio lee SQLite y no vuelve a solicitar la API.

### Persistencia y archivo de proyecto

`logicas.json` usa `{ format: "macrohive-project-logics", version: 1, logics,
folders }`; `filtros.json` usa `{ format: "macrohive-project-filters", version:
1, sources: [{ id, filters }] }`. Se admiten archivos ausentes para proyectos
anteriores, pero los archivos inválidos producen un error. El renderer serializa
las escrituras y avisa si fallan; al cerrar espera los cambios pendientes.
La selección, los órdenes de vista, los borradores y los temporizadores API no
se guardan. La apariencia sigue siendo global, fuera del proyecto.

`.mhv` es un ZIP con `manifest.json` (`format: "macrohive-project"`, `version:
1`), `proyecto`, `logicas.json` y `filtros.json`. Se genera con una instantánea
SQLite coherente con WAL y se publica mediante un archivo temporal; contiene
datos y Authorization sin cifrar. Se rechazan entradas desconocidas,
duplicadas, enlaces, rutas externas, CRC inválidos, JSON mayor de 10 MiB o base
mayor de 8 GiB. La apertura valida el manifiesto, los JSON y la integridad y
compatibilidad SQLite antes de sustituir. Nuevo y Abrir ofrecen guardar cuando
hay fuentes, lógicas o grupos y respetan la cancelación. Se detienen las
operaciones si el directorio contiene archivos ajenos o la base sigue en uso;
si falla la activación se intenta restaurar una copia y, si no es posible,
se informa su ubicación. No se consulta una API al abrir.

### Reglas del parser

- La primera fila debe existir y contener encabezados de texto no vacíos;
  se eliminan espacios en los extremos y se rechazan duplicados sin distinguir
  mayúsculas de minúsculas. Se descartan celdas vacías al final de la cabecera.
- Las fórmulas se importan por su resultado guardado; no se recalculan. Sin
  resultado guardado se tratan como vacías. No se aceptan hojas seleccionadas
  vacías ni libros sin hojas.
- Las filas de datos se ajustan al número de encabezados; se omiten filas sin
  datos dentro de esas columnas. El parser convierte fechas a ISO, texto
  enriquecido a texto y ciertos valores especiales a cadenas.
- El progreso se emite cada 5.000 filas de datos procesadas y al terminar cada
  hoja. El número de filas mostrado en los metadatos cuenta las filas guardadas.

## Dónde cambiar cada comportamiento

| Cambio deseado | Archivos y efectos a revisar |
| --- | --- |
| Validaciones, encabezados, fórmulas o valores de celdas | `excel-parser.js` y `test/parser.test.js`. Si cambia la forma de las filas o errores, revisar también `worker.js`, `main.js`, `preload.js` y `renderer.js`. Actualizar el texto de ayuda en `index.html` y la documentación si cambian las reglas visibles. |
| Configuración, prueba, transformación o límites del origen API | `api-source.js` y `test/source.test.js`; mantener coherentes `source-view.js`, `renderer.js`, `preload.js`, los canales de `main.js` y los mensajes de `worker.js`. Actualizar la documentación si cambian los métodos, formato esperado, rutas, límites o resultados de **Tests**. |
| Selección, arrastre o formatos admitidos | `renderer.js`, `preload.js` y `main.js`; el filtro del diálogo y la validación de extensión están en `main.js`. El parser y ExcelJS también deben admitir el formato. Actualizar ayuda, documentación y pruebas correspondientes. |
| Canales IPC, argumentos, metadatos, progreso o errores | Mantener sincronizados `renderer.js`, `preload.js`, `main.js` y, cuando corresponda, el protocolo de `worker.js` y la salida del parser. Una modificación en un extremo del contrato afecta a los demás. |
| Retención de datos, solicitudes de filas o ciclo de vida del worker | `worker.js` y `main.js`; revisar también la caché y el renderizado en `renderer.js`. El worker conserva las filas hasta una nueva carga o su terminación. |
| Ubicación, esquema o transacciones de persistencia | `main.js` (directorio del proyecto), `db.js`, `worker.js` y `test/source.test.js`; mantener sincronizada la descripción de restauración al inicio y reemplazo del dataset. |
| Guardado y apertura de proyectos | `project-state.js`, `project-files.js`, `project-archive.js`, `worker.js`, `main.js`, `preload.js` y `renderer.js`; conservar la validación previa, recuperación y serialización, y probar los archivos y el flujo IPC de proyecto. |
| Tipado, compatibilidad o documentos JSON de tipos | `typing-view.js`, `typing.js`, `typing-document.js`, `db.js`, `worker.js`, `main.js` y `preload.js`; revisar cálculos y presentación en `report-engine.js`, `sort.js`, `report-view.js` y `renderer.js`. Cubrir conversión, persistencia e IPC con `test/typing.test.js`, `test/source.test.js` y `test/fixtures/report-ipc-runner.cjs`. |
| Fórmulas o columnas calculadas | `formula.js`, `calculated.js`, `db.js`, `worker.js`, `main.js`, `preload.js`, `data-toolbar.js`, `calc-dialog.js`, `renderer.js` y `typing-document.js`; revisar bloqueos de tipado, recálculo y límites de refresco API. Probar `test/calculated.test.js` y los flujos afectados. |
| Editor, tablas, modales o expresiones de Lógicas | `logic-view.js` y `styles.css`; revisar el montaje y estado de sesión en `renderer.js` y los flujos de interfaz en `test/fixtures/ui-runner.cjs`. |
| Cálculo o visualización de Reportes | `report-engine.js`, `worker.js`, `main.js`, `preload.js`, `report-view.js`, `renderer.js` y `styles.css`; revisar las pruebas del motor y el flujo IPC de reportes. |
| Gráficas o documentos de Análisis | `analysis-view.js`, `logic-model.js`, `renderer.js` y `styles.css`; revisar la compatibilidad de documentos, las pruebas de `test/analysis.test.js` y el flujo Electron de `test/fixtures/analysis-ipc-runner.cjs`. |
| Formato, validación o compatibilidad de Lógicas | `logic-model.js` y `test/logic-model.test.js`; mantener coherentes el editor, la importación/exportación, la versión y este mapa. Revisar `main.js`, `preload.js` y `test/fixtures/logic-ipc-runner.cjs` si cambian los diálogos o el intercambio de archivos. |
| Aspecto, controles o estructura de la ventana | `index.html`, `styles.css`, `renderer.js` y `main.js`: mantener coherentes los identificadores, las secciones y el overlay nativo. La CSP y la fuente local de iconos están en `index.html`. |
| Tamaño de celdas, scroll o virtualización | `renderer.js` y `styles.css`. Mantener sincronizados `ROW_H` y `--row-h`, `IDX_W` y el ancho de `.cell.idx`, y `COL_W` y el ancho de `.cell`; afectan al cálculo de posiciones y al dibujo. Revisar también el tamaño de bloque y la caché al cambiar las consultas de filas. |
| Filtros de Vista de datos o refresco programado API | `data-toolbar.js`, `renderer.js`, `data-view.js`, `refresh-scheduler.js`, `worker.js`, `main.js` y `preload.js`; mantener las reglas compartidas de `report-engine.js` y probar `test/data-view.test.js` y `test/fixtures/data-view-ipc-runner.cjs`. |
| Dependencias o comandos | `package.json` y `package-lock.json`; revisar los consumidores de la dependencia y los comandos documentados. ExcelJS lo usan el parser, la exportación y las pruebas; su dependencia Archiver se fija a la versión 5 mediante `overrides` para generar ZIP válidos con el Node de Electron. Electron y Electron Forge controlan ejecución y distribución. |
| Ventana, empaquetado o instaladores | `main.js`, `package.json` y `forge.config.js`, según el cambio. Forge configura ASAR y los makers Squirrel, ZIP, DEB y RPM; comprobar los formatos y plataformas afectados. |

Al agregar o eliminar una responsabilidad, revisar sus puntos de entrada,
consumidores, contratos entre procesos, pruebas y documentación. Si se elimina
un archivo o canal, localizar también todas sus referencias antes de retirarlo.

## Desarrollo y comprobaciones

Desde la raíz del proyecto:

```sh
npm install
npm start
npm test
npm run package
npm run make
```

`npm start` inicia la aplicación con Electron Forge; `npm test` ejecuta las
pruebas de Node en `test/`; `package` empaqueta y `make` genera distribuibles
según la configuración de Forge y la plataforma. Las pruebas cubren el parser,
el formato de lógicas, transiciones de interfaz con un puente simulado y la
importación/exportación con IPC y archivos reales.
Para verificar específicamente el tipado y su flujo Electron:

```sh
node --test test\typing.test.js test\source.test.js
node --test --test-name-pattern="genera reportes" test\ui.test.js
```

## Mantener este AGENTS.md

Cuando un cambio altere una responsabilidad, ruta, contrato, dependencia, regla
de validación o comando, actualizar las secciones afectadas de este documento
junto con el código. Comprobar los enlaces y contrastar las descripciones con
la implementación y las pruebas; no presentar comportamiento previsto como si
ya estuviera implementado.
