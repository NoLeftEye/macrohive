# Macrohive

App Electron (tema oscuro) que carga hasta cinco fuentes de datos desde archivos Excel `.xlsx` y API y las muestra en pestañas virtualizadas.

- Reglas de Excel: la primera fila de cada hoja seleccionada contiene encabezados de texto sin vacíos ni duplicados. Se importan los resultados guardados de las fórmulas; las fórmulas sin resultado guardado se consideran vacías y no se recalculan.
- El análisis de Excel y las peticiones API corren en un `utilityProcess`; la UI pide solo las filas visibles.
- La barra lateral incluye Origen de datos, Tipado de datos, Vista de datos, Lógicas, Reportes, Configuración y Análisis.
- En **Configuración > Apariencia** puedes personalizar los colores de **Fondo** (`#2E294E`), **Acento principal** (`#D90368`), **Acento secundario** (`#820263`) y **Confirmación** (`#7BF1A8`). El texto blanco o negro se calcula y guarda automáticamente para cada color. Los cambios se aplican sin reiniciar; el splash usa los colores guardados al iniciar. Se conservan en `Macrohive.config.json`, junto al ejecutable o en la raíz del proyecto durante desarrollo, independientemente de `MACROHIVE_PROJECT_DIR`. Una configuración anterior conserva su acento al migrarse. Si el archivo está corrupto o es inválido, se avisa y restablece; si no se puede leer o escribir, se muestra un error y se cierra la aplicación.
- **Origen de datos**: pulsa **Agregar** y elige Archivo Excel o API en el modal. Al abrir un `.xlsx`, selecciona las hojas que deseas importar: cada hoja cuenta como una fuente. La tabla muestra nombre, archivo o URL, filas, fecha de carga y cantidades de lógicas, grupos, análisis y columnas calculadas asociados. Cada lógica se cuenta una vez por fuente referenciada y cada grupo una vez si contiene alguna de esas lógicas; los análisis se cuentan según su propia fuente. El botón de acción permite sustituir una fuente Excel o actualizar una API con su configuración guardada. El resto de fuentes se conserva. La API admite HTTP/HTTPS y los métodos GET, POST, PUT, PATCH y DELETE; puede enviar un header Authorization y un body opcional (desactivado por defecto y no disponible con GET; se envía con `Content-Type: application/json` cuando no está vacío). **Tests** ejecuta la petición y valida la respuesta sin guardar datos; también detecta arreglos de objetos en la raíz o hasta cuatro niveles de propiedades para ayudar a elegir **Propiedad de datos** (por ejemplo `data` o `resultado.items`; vacío = raíz). Para cargar, la respuesta debe ser un arreglo JSON no vacío de objetos. La unión de sus claves forma los encabezados; los valores `null` o ausentes quedan vacíos, y los valores objeto se guardan como texto JSON. Las peticiones tienen un límite de 30 segundos y las respuestas un máximo de 100 MB. La vista principal es Origen de datos si no hay dataset persistido y Vista de datos si lo hay.
- **Persistencia**: las fuentes y sus datos se guardan con SQLite (`better-sqlite3`) en `TEMP/proyecto` por defecto, dentro de la raíz de la app (ignorado por Git). Se puede cambiar el directorio base con `MACROHIVE_PROJECT_DIR`. Al iniciar se recuperan los datos guardados; las API no se vuelven a consultar automáticamente. Authorization se guarda sin cifrar en SQLite. Los proyectos anteriores se migran sin eliminar hojas; si ya tenían más de cinco, se conservan y pueden sustituirse, pero no se pueden añadir más fuentes.
- La **Vista de datos** solo muestra los datos del proyecto; el dataset permanece en memoria del worker para volver sin recargar.
- En la vista de datos y el resumen de Reportes, selecciona un encabezado para ordenar de forma ascendente, descendente o volver al orden original. El ordenamiento abarca todas las filas, no solo las visibles, y no modifica los datos originales ni el detalle del reporte.
- En Windows se usan los controles nativos de ventana en una barra superior personalizada. El campo superior permite ejecutar acciones. **Ctrl + Espacio** lo enfoca y cierra los diálogos abiertos, lo que puede descartar borradores; durante un cálculo bloqueante el atajo no está disponible.
- En Windows, al iniciar aparece una pantalla sin marco con el logo, la versión y frases de espera durante al menos cinco segundos. La aplicación se abre cuando el proyecto y las primeras filas visibles están listos; si la carga tarda más, la pantalla permanece abierta. Usa el botón de cierre para cancelar el inicio. Si falla la recuperación del proyecto o de las filas, la aplicación muestra el error.
- En **Lógicas** se crean planos de agrupaciones, medidas y condiciones para las hojas del origen cargado. Se pueden importar o exportar individualmente o como documento; se guardan automáticamente en el proyecto junto con los análisis.
- **Reportes** aplica cada lógica a las fuentes cargadas y muestra filas, agrupaciones y medidas por fuente. Agregar, sustituir o actualizar fuentes conserva las lógicas.

## Proyectos

El menú principal permite **Nuevo Proyecto**, **Guardar Proyecto** y **Abrir Proyecto**. Guardar pide cada vez el destino de un archivo `.mhv`. Antes de sustituir un proyecto con fuentes, lógicas o grupos, se ofrece guardarlo, descartarlo o cancelar; cancelar el guardado también cancela la sustitución.

El archivo `.mhv` es un ZIP que contiene una copia de la base de datos, lógicas, análisis y filtros. Las fuentes API conservan su configuración y pueden actualizarse después de abrirlo; abrir no consulta las API. **Authorization y los demás datos se incluyen sin cifrar**: protege el archivo y decide con quién compartirlo. Las preferencias de apariencia, el orden y la selección visual y los refrescos programados no se incluyen.

Los cambios de lógicas, análisis y filtros se guardan automáticamente en `TEMP`; al cerrar se espera a las escrituras pendientes. Si una configuración no puede leerse o guardarse, se informa el error. Los proyectos anteriores sin estos archivos se abren con lógicas y filtros vacíos.

El archivo se valida antes de sustituir el proyecto actual. Se admiten hasta 8 GiB de base de datos y 10 MiB por archivo JSON descomprimido. No se puede guardar el `.mhv` dentro de `TEMP`; si el directorio contiene archivos ajenos, la operación se detiene sin eliminarlos. Si no es posible recuperar un proyecto después de un error, se muestra la ubicación de su copia de recuperación.

## Barra de acciones

Escribe una acción y pulsa Enter:

- `\fd` abre Origen de datos.
- `\dv nombre de fuente` abre la pestaña indicada de Vista de datos.
- `\logica nombre` abre una lógica existente; `\reporte nombre` abre su reporte.
- `\filtrar fuente.columna operador valor` agrega el filtro a esa fuente y abre su Vista de datos. Por ejemplo: `\filtrar hoja1.año = 2026`. Los filtros se combinan con los ya existentes y no afectan reportes.

Los nombres se buscan sin distinguir mayúsculas cuando no hay coincidencia exacta. Para referencias de filtro con puntos, operadores, comillas o barras invertidas, usa comillas JSON: `\filtrar "Hoja.1"."Año fiscal" >= 2026`. Se admiten espacios en nombres sin comillas; también puedes usar comillas para preservar espacios en el valor o `""` para filtrar un valor vacío. Las sugerencias incluyen comandos, fuentes, columnas y lógicas; usa las flechas y Enter, Tab o el ratón para completarlas. Los errores aparecen con un borde rojo y un aviso durante cinco segundos.

## Uso de la Vista de datos

La barra inferior identifica la fuente como **EXCEL** o **API**; pulsa el indicador para ver el archivo o la URL. La barra superior permite agregar filtros por columna con `=`, `!=`, `<=`, `>=`, `>`, `<` y `~`; todos deben cumplirse. El selector muestra los filtros y permite quitarlos individualmente o todos juntos. Se guardan por fuente en el proyecto y afectan solo a esta vista, no a los datos de origen, las lógicas, los reportes ni los análisis. El conteo indica filas visibles y totales; la numeración corresponde a la vista filtrada y ordenada.

Para una API, **Refrescar API** consulta la configuración guardada. **Refresco programado** permite elegir entre 1 y 86400 segundos y detener la programación; el contador aparece junto al origen. Si la fuente tiene columnas calculadas, el mínimo es 15 segundos para el refresco manual y programado. La programación funciona al cambiar de sección y termina al cerrar o reabrir el proyecto. El siguiente intervalo comienza al terminar la petición anterior; si falla, se informa el error y se vuelve a intentar después del intervalo. Detenerla impide aplicar el resultado de una petición programada aún en curso. Al actualizar se descarta el tipado previo de esa fuente, salvo el tipo Número de las columnas calculadas reconstruidas; las demás fuentes y las lógicas se conservan. Si cambia una columna o el tipo y un filtro deja de ser válido, se informa el error y puede quitarse.

## Columnas calculadas

En la Vista de datos, **Columna calculada** pide un nombre y una fórmula como
`Ventas.Precio * Ventas.Cantidad`. Admite `+ - * /` y paréntesis, solo con
columnas numéricas de la misma fuente (con autocompletado). El resultado se
guarda como dato fijo y se puede editar o eliminar desde **Calculadas**. En
orígenes API se recalcula en cada refresco, cuyo mínimo es 15 s.

## Uso de Lógicas

1. Carga datos desde Excel o una API y entra en **Lógicas**. También puedes importar un documento lógico antes de cargar el origen.
2. Usa la barra del árbol **Proyecto** para crear o importar lógicas y crear grupos de un nivel. Selecciona una lógica para editarla, copiarla o moverla con el selector **Grupo**. La copia aparece junto a la original y se puede editar de forma independiente. Puedes ordenar grupos y lógicas con arrastre o con los botones de flecha. Eliminar un grupo también elimina sus lógicas, previa confirmación.
3. Agrega agrupaciones por valores únicos, medidas y filtros desde sus barras. Las tablas permiten editar o quitar cada elemento y reordenar agrupaciones y medidas con arrastre o flechas; los filtros no se reordenan. Los modales muestran la expresión del borrador; **Guardar** aplica los cambios y **Cancelar** los descarta.
4. Exporta la lógica seleccionada con **Exportar lógica** o el árbol completo con **Exportar documento**. El documento conserva grupos vacíos y orden; una lógica individual se exporta sin grupo. La importación añade los elementos al final y rechaza conflictos de nombres válidos y de grupos. Los nombres antiguos se adaptan automáticamente y se informa de los cambios; se resuelven las colisiones causadas por la adaptación.

Las referencias identifican hoja y columna por separado, incluso si sus nombres contienen espacios o puntos. Los nombres de lógica admiten hasta 29 caracteres: letras y números ASCII, `.` y `_`. Los espacios escritos se convierten en `_` y el campo muestra los caracteres restantes. Los nombres son únicos sin distinguir mayúsculas. Al abrir proyectos anteriores o importar lógicas se eliminan los acentos, se sustituyen los caracteres no permitidos por `_`, se acortan los nombres necesarios y se añade un contador si hay colisiones. Se notifican los cambios. Los filtros admiten `=`, `!=`, `>`, `<`, `>=`, `<=` y `~`, además de Y y O; Y tiene precedencia sobre O. `~` divide el literal por espacios, ignora espacios repetidos y exige que cada término no vacío aparezca como subcadena, sin distinguir mayúsculas; el valor de la celda se convierte a texto. Los valores se guardan como texto literal y se interpretan al generar el reporte.

## Tipado de datos

Selecciona una hoja en **Tipado de datos**. La tabla muestra cada columna, su tipo original cuando puede determinarse, los tipos compatibles y el número de referencias en agrupaciones, medidas y filtros. Selecciona una columna para ver sus usos en todas las lógicas en el panel derecho. El conteo de filas no hace referencia a una columna. El círculo naranja muestra ejemplos de **Tipado incompatible** al colocar el puntero o el foco sobre él; los números de fila corresponden al dataset cargado, no necesariamente a la fila original de Excel.

El tipo explícito solo se aplica si todos los valores no vacíos son compatibles. Una columna sin datos no admite un nuevo tipo. **Volver a Original** retira la indicación y restaura el comportamiento previo, sin modificar los datos importados. Los tipos se conservan al reiniciar; al sustituir o actualizar una fuente se descartan sus tipos previos, salvo el tipo Número de las columnas calculadas reconstruidas al refrescar una API. Las columnas calculadas y las columnas usadas por sus fórmulas no pueden cambiar de tipo, tampoco mediante importación. Las lógicas exportadas no incluyen tipos y sus resultados dependen del dataset activo.

Usa **Exportar** para guardar los tipos de todas las hojas en JSON y **Importar** para reemplazarlos desde otro archivo. El archivo debe contener exactamente las mismas hojas y columnas, con nombres idénticos; el orden puede ser diferente. También se comprueba la compatibilidad con los datos actuales. Si hay una discrepancia o un tipo incompatible, no se aplica ningún cambio. El archivo tiene un límite de 10 MB y no incluye filas ni configuración del origen. Por ejemplo:

```json
{
  "format": "macrohive-column-types",
  "version": 1,
  "sheets": [{
    "name": "Ventas",
    "columns": [
      { "name": "Importe", "type": "number" },
      { "name": "Código", "type": null }
    ]
  }]
}
```

Los valores de `type` son `text`, `number`, `date`, `boolean` o `null` para Original.

- **Texto:** convierte valores de texto, números y booleanos a texto. No recupera ceros o precisión ya perdidos en el origen.
- **Número:** acepta números y textos como `-1234.50` o `$1,234.50`, con punto decimal, comas de miles correctamente agrupadas y `$` opcional al principio. Se admiten hasta 38 dígitos significativos y 18 decimales. Los números tipados usan aritmética decimal: comparaciones, sumas, mínimo y máximo son exactos respecto de los valores recibidos; el promedio se redondea a seis decimales, con mitades alejadas de cero. Los números ya convertidos por Excel o JSON a JavaScript pueden haber perdido precisión antes del tipado.
- **Fecha:** admite texto `D/M/AAAA` o `D-M-AAAA` y números enteros del sistema Excel 1900 (`1` = 01/01/1900). Se rechazan el serial 60, fracciones, valores anteriores a 1 y fechas inexistentes o posteriores a 9999. No se detecta el sistema Excel 1904; el lector tampoco identifica fechas a partir del formato visual de la celda. Las fechas se muestran como `DD/MM/AAAA`.
- **Booleano:** acepta booleanos nativos, números o textos `1`/`0`, y textos `si`/`no`, `y`/`n` y `s`/`n`, sin distinguir mayúsculas. No se aceptan otras cadenas de origen, incluidas `true` y `false`.

Los filtros sobre columnas tipadas interpretan sus literales según el tipo: las fechas usan los formatos de texto anteriores, los números las mismas reglas decimales y los booleanos también aceptan `true`/`false` como literales de filtro. El operador `~` busca sobre la representación textual del valor tipado y no requiere convertir el literal al tipo de la columna. Un literal incompatible se informa al generar el reporte para los demás operadores. Las fechas admiten mínimo y máximo, pero no suma ni promedio. Cambiar el tipo puede modificar grupos, orden, filtros y medidas; los reportes se regeneran.

## Uso de Reportes

Carga un origen, crea o importa lógicas y selecciona una en el árbol **Proyecto** de Reportes, que refleja el orden y los grupos configurados en Lógicas sin permitir modificarlos. Cada hoja referenciada se muestra por separado: sus propios filtros, grupos y medidas se aplican sin cruzar filas entre hojas. Elige la hoja en la barra de herramientas cuando haya varias.

Por defecto, **Resumen** muestra una fila por combinación única de grupos y una columna por cada medida. El botón **Totales**, apagado inicialmente, agrega al final una fila de total general para las medidas, calculada sobre todas las filas filtradas; solo está disponible cuando hay grupos y medidas. Sin grupos, Resumen ya muestra las medidas totales de la hoja y el botón no cambia ese resultado; sin grupos ni medidas no hay datos que resumir. En **Detalle** se pueden expandir y contraer los grupos para ver las filas filtradas; sin grupos se muestran directamente. Las medidas aparecen por grupo y en el total de la hoja. Al seleccionar otra lógica o volver a Reportes se abre Resumen con los datos actualizados.

Para guardar reportes, usa **Exportar** y elige para cada lógica **Resumen**, **Detalle**, **Ambos** o **Excluir**. La lista muestra su grupo y la cantidad de hojas de origen referenciadas; las lógicas sin referencias no pueden seleccionarse. Todas empiezan excluidas. Cada hoja de origen de cada lógica seleccionada crea una hoja de Excel por modalidad; **Ambos** cuenta como dos por hoja de origen, con un máximo de diez en el libro. Las pestañas terminan en `_R` para resumen o `_D` para detalle e incluyen la lógica y el origen cuando caben; se acortan y se numeran cuando es necesario. El diálogo de guardado permite elegir carpeta y nombre `.xlsx`. El Resumen de la lógica visible respeta el orden aplicado en pantalla y, si **Totales** está activado, incluye la fila de total general; los demás usan su orden original sin esa opción. El Detalle incluye únicamente los encabezados originales y las filas que cumplen los filtros de su lógica, en el orden del origen, sin grupos ni totales. Las fechas tipadas se exportan como texto `DD/MM/AAAA` y los números tipados como números de Excel, que pueden perder precisión. Si una lógica seleccionada es incompatible, el resultado supera los límites de Excel o contiene texto que no puede guardarse sin alteraciones, se informa el error sin guardar un libro incompleto.

En columnas Original, los literales se convierten a número o booleano (`true`/`false`) según el tipo de la celda; los demás valores se comparan como texto y con distinción de mayúsculas. El operador `~` es la excepción: busca todos sus términos como subcadenas sin distinguir mayúsculas, y los valores de cualquier tipo se convierten a texto. Una conversión inválida no coincide. Los vacíos solo son iguales al literal vacío y no admiten comparaciones de orden. Conteo incluye todas las filas filtradas; las medidas consideran los valores compatibles con su operación y muestran `—` si no hay ninguno.

Al ordenar, los números, booleanos y textos se comparan dentro de su tipo, en ese orden ascendente; los textos usan orden español y comparación numérica. Los valores vacíos quedan al final en ambas direcciones y los empates conservan su orden original.

Las lógicas y grupos se guardan automáticamente en el proyecto. Al agregar, sustituir o actualizar fuentes se conservan; si cambian las columnas, las referencias incompatibles se indican para corregirlas.

## Uso de Análisis

En **Análisis**, usa **Agregar análisis** para seleccionar una lógica, fuente, tipo de gráfica, categoría y medida. La vista previa muestra el resumen filtrado de la lógica; si hay varias agrupaciones, la etiqueta conserva también los demás valores de cada combinación. Sin agrupaciones se grafica el total. Hay gráficas de barras, líneas y pastel; cada tarjeta puede editarse o eliminarse y el selector de grupo filtra su visibilidad.

Las gráficas usan hasta 500 combinaciones del resumen y requieren medidas numéricas no vacías; el pastel no admite valores negativos ni todos ceros. Los decimales se aproximan para dibujar, aunque la tabla muestra el valor original. Se informa si el resultado no puede graficarse. Los análisis se guardan automáticamente en el proyecto y con su lógica al exportarla; no incluyen datos y se recalculan con las fuentes actuales. Si cambian las agrupaciones o medidas, edita los análisis afectados.

```
npm install
npm start        # desarrollo
npm test         # pruebas del parser y de la interfaz Electron
npm run make     # genera binarios con Electron Forge
```

Consulta [AGENTS.md](AGENTS.md), la guía del proyecto y de trabajo para agentes, para conocer su arquitectura, contratos, formato JSON y componentes de Lógicas.

Iconos: [Codicons de Microsoft](https://github.com/microsoft/vscode-codicons), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
