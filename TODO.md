# Proyecto General

## Propuestas
- Agregar la creación de columnas de calculo
  - Es decir que se pueda hacer (columnaX+columnaY) y la columna muestre el resultado
- Nuevos Origines de datos
  - Desde Consulta Mysql
- Origenes de datos (API) capacidad de actualizarse cada cierto tiempo [HECHO]
  - Capacidad de congelar estados y guardar diferencias entre actualizaciones
- Multiples origenes de datos (máximo de 3) [HECHO: Se aceptan 5]
  - Capacidad de hacer Relación de datos [Pendiente]
    - Los datos deben ser cruzables con el mismo dato una relación tipo id - id

## Pendientes

### Relaciones
  - Se Agregará la vista "Relaciones"
    - A nivel lógico las relaciones funcionarán como "LEFT JOIN" de SQL
    - Crear una relación implica una correspondencia directa entre 2 columnas de distintas fuentes de datos
    - Será posible agregar un filtro condicional para relacionar fuentes de datos
    - Se representará con un circulo de color, al lado del nombre de <fuente de datos> en la vista de datos, aquellas tablas que tengan una relación, la idea es identificarlas con colores, además se numerarán las fuentes de datos
      - Ya que el proyecto solo admite 5 fuentes diferentes, se numerarán del 1 al 5
      - Cuando una Columna tenga una "Relación" en el nombre de la columna, habrá un circulo del color de la <fuente de datos> que le corresponde, pasar el cursor en cima del circulo mostrará un tooltip con el nombre de la <fuente de datos>
    - La vista de "Relaciones" tengrá un topbar con un selector que mostrará y listará las <fuente de datos> disponibles
      - Otro selector permitirá seleccionar otra <fuente de datos> que será donde se establecerá la relación
    - En una tabla se listarán las columnas de la <fuente de datos> en contexto
    - La idea es plantear la estructura de un LEFT JOIN visualmente
    - Se ingegrará un botón en la vista de "Relaciones" que nos permitirá cambiar entre ver la tabla, y ver un mapa de las relaciones
      - No requiere ser estrictamente así, pero lo imagino como un canva que permita ver las <fuentes de datos>, y la <columna> conectada a otra <fuente de datos> y su referencia, unidas por una linea (no recta de preferencia)
      - Este apartado de "Mapa" vivirá dentro de la misma vista de "Relaciones" solo visible con un botón para cambiar entre la vista de tablas y mapa
      - En el apartado de "Mapa" no es posible crear relaciones, solo es una guia visual de como está compuesto el proyecto
      - Las lineas dibujadas, serán por defecto color gris
      - El diseño general del mapa debe ir acorde a la UI de la interfáz
      - Seleccionar una <fuente de datos> en el "Mapa" hará que su linea cambie de color al color del tema de la aplicación
    - Solo se permitirán 4 relaciones por proyecto

### Vistas
  - Se Agregará la vista "Vistas"
    - Los elementos de "Vistas" serán configurados en base a las "Relaciones" configuradas en el proyecto
    - Solo se permitirán 4 "Vistas" por proyecto
    - El botón de acceso en el sidebar de "Vistas" solo será visible cuando existan "Relaciones" en el proyecto
    - Configurar una "Vista"
      - Implica elegir los datos a mostrar entre las fuentes de datos involucradas
      - Debe existir una forma de agregar rápido todas las columnas de las fuentes de datos
      - No se pueden crear <columnas calculadas> en las vistas
      - Si se pueden traer <columnas calculadas> desde las <fuente de datos> seleccionadas en la relación
        - Recordemos que estas se guardan en BD, traermos el dato como esté almacenado


### Guardado de proyecto
  - Las configuraciones
    - Las lógicas y analisis tendrán su propio archivo JSON en "TEMP" la aplicación debe cargarlas si existen
    - Revisar las configuraciones pertinentes en el proyecto, aquellas que no existan en BD, y solo vivan en "memoria" tendrán que tener su respectivo JSON, para poder realizar los procesos de guardado/carga
    - Se implementarán las opciones en el menú hamburguesa
      - "Nuevo Proyecto" Ofrece guardar el que se está trabajando (si es que hubiese uno), y luego procederá a limpiar la carpeta "TEMP" para sustituirla por un proyecto vacio
      - "Guardar Proyecto" comprimirá el contenido de la carpeta "TEMP" y generará un archivo con extencion mhv
      - Las configuraciones de las <fuentes de datos> de APIs deben ser guardados para poder ser abiertos en la carga de los archivos "mhv", y con esto se conserve la capacidad de "Actualizar"
        - Si una <fuente de datos> del tipo API tiene Authorization Header, tendrá que guardarse para usarse
          - Se implementará un guardado sencillo, la proteccion y secrecía del dato es completamente responsabilidad del usuario
    - Se agregará la opción "Abrir Proyecto" al menú hamburguesa
      - Permitirá seleccionar un archivo con terminación "mhv"
        - Esto extraerá el contenido del archivo "mhv" en la carpeta "TEMP" del proyecto y cargará el nuevo contenido

# Pendientes Sobre los avances
- Cambiar la terminología de "Hoja" en la vista de "Tipado de datos", por "Fuente de datos"
- Poder cambiar de "número" a "Fecha", usando el mismo principio de "Excel"
- Vista de datos: Despliegue de filtros aplicados, genera scrollbars, revisar espacios (agregar más ancho de ser necesario), evitar scrollbars horizontales, dejar el vertical
- Vista "Análisis" el "Modal" de Agregar no tiene espacio suficiente entre sus inputs y el borde del modal, revisar espacios