# MCI Auditor

App Electron (tema oscuro) que carga archivos Excel `.xlsx` y los muestra en una hoja de datos virtualizada.

- Reglas: la primera fila de cada hoja son encabezados (texto, sin vacíos ni duplicados) y no se aceptan fórmulas; si se incumplen se muestra el error y no se continúa.
- El análisis corre en un `utilityProcess` (streaming) y la UI pide solo las filas visibles.
- La barra lateral permite cambiar entre Excel y dos secciones de ejemplo. Al salir de Excel se desmonta la vista, pero el libro permanece en memoria para volver sin analizarlo de nuevo.
- En Windows se usan los controles nativos de ventana en una barra superior personalizada. El campo de búsqueda es solo visual por ahora.

```
npm install
npm start        # desarrollo
npm test         # pruebas del parser y de la interfaz Electron
npm run make     # genera binarios con Electron Forge
```

Consulta el [mapa del proyecto](doc/README.md) para localizar componentes, flujos y dependencias.

Iconos: [Codicons de Microsoft](https://github.com/microsoft/vscode-codicons), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
