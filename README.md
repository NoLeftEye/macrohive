# Macrohive

App Electron (tema oscuro) que carga archivos Excel `.xlsx` y los muestra en una hoja de datos virtualizada.

- Reglas: la primera fila de cada hoja son encabezados (texto, sin vacíos ni duplicados) y no se aceptan fórmulas; si se incumplen se muestra el error y no se continúa.
- El análisis corre en un `utilityProcess` (streaming) y la UI pide solo las filas visibles.
- La barra lateral incluye Origen de datos, Tipado de datos, Vista de datos, Lógicas, Reportes, Configuración y Análisis. Tipado de datos y Configuración están vacías.
- **Origen de datos**: se elige primero el tipo (Archivo Excel o API) y solo se muestra el formulario de ese tipo. La API recibe URL, método, header Authorization y un body opcional (desactivado por defecto; no disponible con GET); el botón **Tests** prueba la petición sin guardar. La respuesta debe contener un arreglo JSON de objetos: indica en **Propiedad de datos** de dónde tomarlo (por ejemplo `data` o `resultado.items`; vacío = raíz) o usa **Tests** para detectar las propiedades disponibles y elegirlas de una lista. Las claves de los objetos son los encabezados. Al iniciar, la vista principal es Origen de datos si `TEMP/proyecto` no tiene datos, y Vista de datos si los tiene.
- **Persistencia**: los datos cargados se guardan con SQLite (`better-sqlite3`) en `TEMP/proyecto`, dentro de la raíz de la app (ignorado por Git; el header Authorization se guarda tal cual). Al iniciar, si existe ese archivo se carga en la vista de datos. SQLite y las peticiones de red se ejecutan en el `utilityProcess`. Tras cargar un origen, la vista se alimenta desde `proyecto`.
- La **Vista de datos** solo muestra los datos del proyecto; el libro permanece en memoria del worker para volver sin recargar.
- En la vista de datos y el resumen de Reportes, selecciona un encabezado para ordenar de forma ascendente, descendente o volver al orden original. El ordenamiento abarca todas las filas, no solo las visibles, y no modifica los datos originales ni el detalle del reporte.
- En Windows se usan los controles nativos de ventana en una barra superior personalizada. El campo de búsqueda es solo visual por ahora.
- En **Lógicas** se crean planos de agrupaciones, medidas y condiciones para las hojas del Excel. Se pueden importar o exportar individualmente o como documento; las lógicas viven en memoria durante la sesión.
- **Reportes** aplica cada lógica al Excel abierto y muestra filas, agrupaciones y medidas por hoja. Al reemplazar el Excel se ofrece guardar el documento lógico antes de limpiar las lógicas.

## Uso de Lógicas

1. Abre un Excel y entra en **Lógicas**. También puedes importar un documento lógico antes de abrir el archivo.
2. Usa la barra del árbol **Proyecto** para crear o importar lógicas y crear grupos de un nivel. Selecciona una lógica para editarla, copiarla o moverla con el selector **Grupo**. La copia aparece junto a la original y se puede editar de forma independiente. Puedes ordenar grupos y lógicas con arrastre o con los botones de flecha. Eliminar un grupo también elimina sus lógicas, previa confirmación.
3. Agrega agrupaciones por valores únicos, medidas y filtros desde sus barras. Las tablas permiten editar o quitar cada elemento y reordenar agrupaciones y medidas con arrastre o flechas; los filtros no se reordenan. Los modales muestran la expresión del borrador; **Guardar** aplica los cambios y **Cancelar** los descarta.
4. Exporta la lógica seleccionada con **Exportar lógica** o el árbol completo con **Exportar documento**. El documento conserva grupos vacíos y orden; una lógica individual se exporta sin grupo. La importación añade los elementos al final y rechaza conflictos de nombres. De los archivos anteriores solo se admite importar aquellos con una lógica.

Las referencias identifican hoja y columna por separado, incluso si sus nombres contienen espacios o puntos. Los nombres de lógica son únicos sin distinguir mayúsculas ni espacios exteriores. Los filtros admiten `=`, `!=`, `>`, `<`, `>=`, `<=`, Y y O; Y tiene precedencia sobre O. Los valores se guardan como texto literal y se interpretan al generar el reporte.

## Uso de Reportes

Abre un Excel, crea o importa lógicas y selecciona una en el árbol **Proyecto** de Reportes, que refleja el orden y los grupos configurados en Lógicas sin permitir modificarlos. Cada hoja referenciada se muestra por separado: sus propios filtros, grupos y medidas se aplican sin cruzar filas entre hojas. Elige la hoja en la barra de herramientas cuando haya varias.

Por defecto, **Resumen** muestra una fila por combinación única de grupos y una columna por cada medida. Sin grupos, muestra las medidas totales de la hoja; sin grupos ni medidas no hay datos que resumir. En **Detalle** se pueden expandir y contraer los grupos para ver las filas filtradas; sin grupos se muestran directamente. Las medidas aparecen por grupo y en el total de la hoja. Al seleccionar otra lógica o volver a Reportes se abre Resumen con los datos actualizados; todavía no se pueden exportar reportes.

Los literales se convierten a número o booleano (`true`/`false`) según el tipo de la celda; los demás valores se comparan como texto y con distinción de mayúsculas. Una conversión inválida no coincide. Los vacíos solo son iguales al literal vacío y no admiten comparaciones de orden. Conteo incluye todas las filas filtradas; suma, promedio, mínimo y máximo solo consideran celdas numéricas, y muestran `—` si no hay ninguna.

Al ordenar, los números, booleanos y textos se comparan dentro de su tipo, en ese orden ascendente; los textos usan orden español y comparación numérica. Los valores vacíos quedan al final en ambas direcciones y los empates conservan su orden original.

Las lógicas y grupos no se guardan automáticamente. Al sustituir un Excel con lógicas o grupos cargados puedes exportarlos, descartarlos o cancelar el cambio. Si continúas, se limpian antes de analizar el nuevo archivo, incluso si la carga falla.

```
npm install
npm start        # desarrollo
npm test         # pruebas del parser y de la interfaz Electron
npm run make     # genera binarios con Electron Forge
```

Consulta el [mapa del proyecto](doc/README.md) para conocer el formato JSON, los límites y los componentes de Lógicas.

Iconos: [Codicons de Microsoft](https://github.com/microsoft/vscode-codicons), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
