# MCI Auditor

App Electron (tema oscuro) que carga archivos Excel `.xlsx` y los muestra en una hoja de datos virtualizada.

- Reglas: la primera fila de cada hoja son encabezados (texto, sin vacíos ni duplicados) y no se aceptan fórmulas; si se incumplen se muestra el error y no se continúa.
- El análisis corre en un `utilityProcess` (streaming) y la UI pide solo las filas visibles.
- La barra lateral permite cambiar entre Excel, Lógicas y dos secciones de ejemplo. Al salir de Excel se desmonta la vista, pero el libro permanece en memoria para volver sin analizarlo de nuevo.
- En Windows se usan los controles nativos de ventana en una barra superior personalizada. El campo de búsqueda es solo visual por ahora.
- En **Lógicas** se crean planos de agrupaciones, medidas y condiciones para las hojas del Excel. Se pueden importar o exportar individualmente o como documento; las lógicas viven en memoria durante la sesión.
- Los planos se comprueban contra los nombres exactos de hojas y columnas, pero todavía no ejecutan resúmenes. Al reemplazar el Excel se ofrece guardar el documento lógico antes de limpiar las lógicas.

## Uso de Lógicas

1. Abre un Excel y entra en **Lógicas**. También puedes importar un documento lógico antes de abrir el archivo.
2. Usa la barra del árbol **Proyecto** para crear o importar lógicas; selecciona una para editar su nombre y contenido.
3. Agrega agrupaciones por valores únicos, medidas y filtros desde sus barras. Las tablas permiten editar o quitar cada elemento. Los modales muestran la expresión del borrador; **Guardar** aplica los cambios y **Cancelar** los descarta.
4. Exporta la lógica seleccionada con **Exportar lógica** o todas con **Exportar documento**. La importación añade las lógicas del JSON a las existentes.

Las referencias identifican hoja y columna por separado, incluso si sus nombres contienen espacios o puntos. Los filtros admiten `=`, `!=`, `>`, `<`, `>=`, `<=`, Y y O; Y tiene precedencia sobre O. Los valores se guardan como texto literal: la conversión de tipos, el cruce entre hojas y la ejecución en Análisis aún están pendientes.

Las lógicas no se guardan automáticamente. Al sustituir un Excel con lógicas cargadas puedes exportarlas, descartarlas o cancelar el cambio. Si continúas, se limpian antes de analizar el nuevo archivo, incluso si la carga falla.

```
npm install
npm start        # desarrollo
npm test         # pruebas del parser y de la interfaz Electron
npm run make     # genera binarios con Electron Forge
```

Consulta el [mapa del proyecto](doc/README.md) para conocer el formato JSON, los límites y los componentes de Lógicas.

Iconos: [Codicons de Microsoft](https://github.com/microsoft/vscode-codicons), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
