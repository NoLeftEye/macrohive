# Macrohive

App Electron (tema oscuro) que carga datos desde archivos Excel `.xlsx` o una API y los muestra en una hoja de datos virtualizada.

- Reglas de Excel: la primera fila de cada hoja son encabezados (texto, sin vacíos ni duplicados) y no se aceptan fórmulas; si se incumplen se muestra el error y no se continúa.
- El análisis de Excel y las peticiones API corren en un `utilityProcess`; la UI pide solo las filas visibles.
- La barra lateral incluye Origen de datos, Tipado de datos, Vista de datos, Lógicas, Reportes, Configuración y Análisis. Tipado de datos está vacío.
- En **Configuración > Apariencia** se puede cambiar el color de acento de toda la aplicación. La selección se guarda en `Macrohive.config.json`, junto al ejecutable o en la raíz del proyecto durante desarrollo. Al iniciar se crea con el azul predeterminado si no existe; si está corrupto se muestra un aviso y se restablece. Si no se puede leer o escribir, se muestra un error y se cierra la aplicación.
- **Origen de datos**: se elige primero el tipo (Archivo Excel o API) y solo se muestra el formulario correspondiente. Excel admite `.xlsx`; la primera fila debe contener encabezados válidos y no se permiten fórmulas. La API admite HTTP/HTTPS y los métodos GET, POST, PUT, PATCH y DELETE; puede enviar un header Authorization y un body opcional (desactivado por defecto y no disponible con GET; se envía con `Content-Type: application/json` cuando no está vacío). **Tests** ejecuta la petición y valida la respuesta sin guardar datos; también detecta arreglos de objetos en la raíz o hasta cuatro niveles de propiedades para ayudar a elegir **Propiedad de datos** (por ejemplo `data` o `resultado.items`; vacío = raíz). Para cargar, la respuesta debe ser un arreglo JSON no vacío de objetos. La unión de sus claves forma los encabezados; los valores `null` o ausentes quedan vacíos, y los valores objeto se guardan como texto JSON. Las peticiones tienen un límite de 30 segundos y las respuestas un máximo de 100 MB. La vista principal es Origen de datos si no hay dataset persistido y Vista de datos si lo hay.
- **Persistencia**: el dataset y la configuración del origen se guardan con SQLite (`better-sqlite3`) en `TEMP/proyecto` por defecto, dentro de la raíz de la app (ignorado por Git). Se puede cambiar el directorio base con `MACROHIVE_PROJECT_DIR`. Al iniciar, se recuperan el origen y los datos guardados; la API no se vuelve a consultar automáticamente. El header Authorization se guarda tal cual en la configuración SQLite. SQLite y las peticiones de red se ejecutan en el `utilityProcess`; tras cargar un origen, la vista se alimenta desde el dataset persistido en `proyecto`.
- La **Vista de datos** solo muestra los datos del proyecto; el dataset permanece en memoria del worker para volver sin recargar.
- En la vista de datos y el resumen de Reportes, selecciona un encabezado para ordenar de forma ascendente, descendente o volver al orden original. El ordenamiento abarca todas las filas, no solo las visibles, y no modifica los datos originales ni el detalle del reporte.
- En Windows se usan los controles nativos de ventana en una barra superior personalizada. El campo de búsqueda es solo visual por ahora.
- En **Lógicas** se crean planos de agrupaciones, medidas y condiciones para las hojas del origen cargado. Se pueden importar o exportar individualmente o como documento; las lógicas viven en memoria durante la sesión.
- **Reportes** aplica cada lógica al origen cargado y muestra filas, agrupaciones y medidas por hoja. Al reemplazar el origen se ofrece guardar el documento lógico antes de limpiar las lógicas.

## Uso de Lógicas

1. Carga datos desde Excel o una API y entra en **Lógicas**. También puedes importar un documento lógico antes de cargar el origen.
2. Usa la barra del árbol **Proyecto** para crear o importar lógicas y crear grupos de un nivel. Selecciona una lógica para editarla, copiarla o moverla con el selector **Grupo**. La copia aparece junto a la original y se puede editar de forma independiente. Puedes ordenar grupos y lógicas con arrastre o con los botones de flecha. Eliminar un grupo también elimina sus lógicas, previa confirmación.
3. Agrega agrupaciones por valores únicos, medidas y filtros desde sus barras. Las tablas permiten editar o quitar cada elemento y reordenar agrupaciones y medidas con arrastre o flechas; los filtros no se reordenan. Los modales muestran la expresión del borrador; **Guardar** aplica los cambios y **Cancelar** los descarta.
4. Exporta la lógica seleccionada con **Exportar lógica** o el árbol completo con **Exportar documento**. El documento conserva grupos vacíos y orden; una lógica individual se exporta sin grupo. La importación añade los elementos al final y rechaza conflictos de nombres. De los archivos anteriores solo se admite importar aquellos con una lógica.

Las referencias identifican hoja y columna por separado, incluso si sus nombres contienen espacios o puntos. Los nombres de lógica son únicos sin distinguir mayúsculas ni espacios exteriores. Los filtros admiten `=`, `!=`, `>`, `<`, `>=`, `<=`, Y y O; Y tiene precedencia sobre O. Los valores se guardan como texto literal y se interpretan al generar el reporte.

## Uso de Reportes

Carga un origen, crea o importa lógicas y selecciona una en el árbol **Proyecto** de Reportes, que refleja el orden y los grupos configurados en Lógicas sin permitir modificarlos. Cada hoja referenciada se muestra por separado: sus propios filtros, grupos y medidas se aplican sin cruzar filas entre hojas. Elige la hoja en la barra de herramientas cuando haya varias.

Por defecto, **Resumen** muestra una fila por combinación única de grupos y una columna por cada medida. Sin grupos, muestra las medidas totales de la hoja; sin grupos ni medidas no hay datos que resumir. En **Detalle** se pueden expandir y contraer los grupos para ver las filas filtradas; sin grupos se muestran directamente. Las medidas aparecen por grupo y en el total de la hoja. Al seleccionar otra lógica o volver a Reportes se abre Resumen con los datos actualizados; todavía no se pueden exportar reportes.

Los literales se convierten a número o booleano (`true`/`false`) según el tipo de la celda; los demás valores se comparan como texto y con distinción de mayúsculas. Una conversión inválida no coincide. Los vacíos solo son iguales al literal vacío y no admiten comparaciones de orden. Conteo incluye todas las filas filtradas; suma, promedio, mínimo y máximo solo consideran celdas numéricas, y muestran `—` si no hay ninguna.

Al ordenar, los números, booleanos y textos se comparan dentro de su tipo, en ese orden ascendente; los textos usan orden español y comparación numérica. Los valores vacíos quedan al final en ambas direcciones y los empates conservan su orden original.

Las lógicas y grupos no se guardan automáticamente. Al sustituir un origen con lógicas o grupos cargados puedes exportarlos, descartarlos o cancelar el cambio. Si continúas, se limpian antes de cargar el nuevo origen, incluso si la carga falla.

```
npm install
npm start        # desarrollo
npm test         # pruebas del parser y de la interfaz Electron
npm run make     # genera binarios con Electron Forge
```

Consulta [AGENTS.md](AGENTS.md), la guía del proyecto y de trabajo para agentes, para conocer su arquitectura, contratos, formato JSON y componentes de Lógicas.

Iconos: [Codicons de Microsoft](https://github.com/microsoft/vscode-codicons), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
