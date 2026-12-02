# Fallos conocidos

Este archivo registra fallos observados durante el desarrollo. Las hipótesis
indicadas requieren investigación; no representan una causa confirmada.

## Lectura intermitente de archivos Excel

**Estado:** pendiente de investigar y corregir.

En Windows, con Node.js `v24.21.0` y ExcelJS `4.4.0`, la suite ha mostrado
fallos intermitentes al leer archivos `.xlsx` generados por las pruebas. En una
ejecución de `npm test` fallaron cinco pruebas de
[`parser.test.js`](../test/parser.test.js):

- Lectura de encabezados y filas de un libro válido.
- Rechazo de encabezados numéricos.
- Rechazo de encabezados con huecos.
- Rechazo de fórmulas.
- Rechazo de una hoja vacía.

La prueba de 50.000 filas pasó en esa misma ejecución. En otra ejecución
aislada del archivo de pruebas pasó también la lectura básica, mientras que las
otras cuatro pruebas indicadas fallaron.

El error observado fue:

```text
TypeError: Cannot read properties of undefined (reading 'sheets')
    at WorkbookReader._parseWorksheet (...\exceljs\lib\stream\xlsx\workbook-reader.js:303:54)
    at parseExcel (...\src\worker\excel-parser.js:56:20)
```

Los casos de validación esperaban un `ExcelValidationError` o un mensaje
específico, pero recibieron el `TypeError` antes de completar la validación.
El problema se observó en el parser existente, que utiliza el lector streaming
de ExcelJS; no se modificaron el parser ni sus pruebas al implementar Reportes.

### Cómo intentar reproducirlo

Desde la raíz del proyecto:

```sh
node --test test\parser.test.js
```

También puede aparecer al ejecutar `npm test`. Es intermitente, por lo que
una ejecución exitosa no descarta el fallo. Las pruebas generan sus propios
archivos Excel.

### Observación adicional sobre hojas

Durante la preparación de la prueba de integración de Reportes se observaron
lecturas de un libro generado con dos hojas en las que los nombres esperados
no coincidían: en una lectura aparecieron `Sheet1` y `Sheet2`, y en otra la
interfaz mostró únicamente `Sheet1`. No se confirmó si esta observación y el
`TypeError` tienen la misma causa. Una lectura incorrecta o incompleta de hojas
puede impedir que las referencias de una lógica coincidan con el libro abierto.

La prueba de integración de Reportes reordena las entradas del archivo de
prueba para colocar los metadatos del libro antes de las hojas y con ese archivo
el flujo probado pasó. Esto es una preparación de la prueba, **no una corrección
del lector ni una garantía para archivos reales**.

### Pistas para investigar

- Revisar la lectura de metadatos y relaciones del libro en el lector streaming
  de ExcelJS y su interacción con el orden de las entradas del `.xlsx`.
- Reproducir con libros válidos y de varias hojas, y comprobar tanto nombres
  como cantidad de hojas y filas.
- Confirmar la causa antes de modificar el parser o las dependencias, y agregar
  pruebas de regresión que no dependan del orden favorable de las entradas.

## Expectativa de inicio en la prueba de interfaz

**Estado:** pendiente de corregir la prueba o investigar si debe cambiar el
comportamiento inicial.

La prueba `desmonta y restaura secciones durante cargas y renderizados` de
[`ui.test.js`](../test/ui.test.js) falló al comprobar que `#welcome` existe al
inicio. El runner espera la vista de datos vacía, mientras que la aplicación
inicia en Origen de datos cuando no hay dataset. La aserción falla antes de
ejercitar Tipado de datos, por lo que no demuestra un fallo de esa sección.

Para reproducir:

```sh
node --test --test-name-pattern="desmonta y restaura" test\ui.test.js
```

Revisar el contrato esperado de inicio y ajustar la prueba sin eliminar las
comprobaciones de navegación y desmontaje. La integración Electron de tipado
se ejecuta por separado con el filtro `genera reportes`.
