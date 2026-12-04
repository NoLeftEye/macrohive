# Proyecto General

## Propuestas
- Agregar la creación de columnas de calculo
  - Es decir que se pueda hacer (columnaX+columnaY) y la columna muestre el resultado
- Nuevos Origines de datos
  - Desde Consulta Mysql
- Origenes de datos (API) capacidad de actualizarse cada cierto tiempo
  - Capacidad de congelar estados y guardar diferencias entre actualizaciones
- Multiples origenes de datos (máximo de 3)
  - Capacidad de hacer Relación de datos
    - Los datos deben ser cruzables con el mismo dato una relación tipo id - id

## Pendientes
### Filtro "LIKE" [Implementado]
  - Agregaremos soporte para un filtro que tenga un funcionamiento similar a "LIKE" de SQL, el simbolo del filtro será "~"
   - Si el parametro de comparación tiene " " (espacios) dichos espacios, se buscarán las cadenas de texto (que no sean espacio) en el contenido de la "columna" comparada, siendo que dichas cadenas tienen que existir dentro del contenido para ser aplicable para el filtro

### Vista "Reportes" agregar botón "Totales" [Implementado]
  - Agregar la opción de mostrar "Totales" en los "Resumenes", solo aplicable a columnas de "Medidas"

### Cambiar terminologías [Implementado]
  - En vista de "logicas", tenemos advertencia para la compatibilidad de lógicas con los datos en la data-view ej. "Referencias compatibles con el Excel actual." cambiaremos las referencias que hay en este sentido cambiando "Excel" con "Fuente de datos"

### Multiples Origenes de datos [Implementado]
  - Actualmente podemos aceptar API, y libros de excel (con multiples hojas) para poder aplicar analisis de datos
  - Agregaremos la capacidad al proyecto de agregar hasta 5 "Fuentes de datos", estas se representarán en "pestañas" en la "vista de datos", así como actualmente se presentan las "hojas" de "excel"
  - Cambiaremos la mecánica de importación de archivos de excel
    - La regla de formulas NO se mantiene
    - Al cargar un Excel ahora hay que selecionar que "Hoja" u "Hojas" se quieren cargar al programa
    - La regla de selección de "hojas" mantiene que cada "hoja" es una "Fuente de datos", así que cada una cuenta como +1 para "Fuentes de datos seleccionadas
  - Ahora "Origen de datos" mostrará una tabla en la parte inferior que resuma las "Fuentes de datos" que tiene el proyecto
    - La tabla expresará
      - "Nombre de origen" Nombre del archivo de excel / URL consultada (para las APIs)
      - Filas Importadas
      - Fecha y hora de carga de datos
  - Opción de "Sustituir"/"Actualizar" Fuente de datos
    - Se dará la opción de "Sustituir": para los datos con procedencia de "Excel"
    - Se dará la opción de "Actualizar": para los datos con procedencia de "API"

### Vista de "Analisis"
  - El fujo implica alimentarse del resultado de las lógicas es decir la información que se muestra en "Resumen" de la vista de reportes
  - La estructura de la UI, será una topbar y contenido en la parte inferior ocupando el espacio restante disponible
    - Topbar:
      - Aquí estará la opción "Agregar Analisis" idealmente representado con un font-icon y explicado con tooltip, esto lanzará el modal para agregar "Analisis"
        - Un modal ofrecerá la opción de armar una gráfica, lo que implica la selección de ejes, y los datos, una vez configurados, se ofrecerá la opción de "Agregar", lo que creará el gráfico en el contenido
        - La selección de ejes y datos, siempre será bajo el contexto del resultado mostrado en "Resumen" de la vista "Reportes" correspondiente a la lógica seleccionada para el "Analisis"
        - La construcción de estas gráficas en la medida de lo posible debe ser lo más sencillo de usar para el usuario
        - Si es posible en el modal, que sea de tamaño grande, y que presente un preview de como se vería la gráfica
        - Ofrecer una pequeña variedad de tipos de gráficos
          - Sugiero de paste, barras, lineas
      - No existirá en sí un botón para Importar/Exportar Analisis pero si existirá esta mecánica
        - Los analisis creados desde una lógica, se exportarán/importarán cuando la lógica se exporte/importe
          - Lo que buscamos con importar/exportar es la configuración que permite dibujar la gráfica, y la gráfica seleccionada
          - Los datos siempre estarán basados en los resultados de los filtros, mismos que están basados en el origen de datos que se trabaje en el momento, por lo que las validaciones de "Lógicas" ya nos sirven para los "Analisis"
      - Un divisor
      - Selector de Grupo, con un estilo de input-group, teniendo como primer elemento un font-icon el cual al pasar por en cima explicará su contexto
        - El selector mostrara los grupos de lógicas
        - Este selector funcionará como un filtro de visibilidad para los "Analisis" agregados al contenido
    - Contenido:
      - Aquí se mostrarán los "Analisis" lo que en sí significará como tal, las gráficas hechas con el modal mencionado antes
        - Estos Analisis se mostrarán con su grupo de lógicas, lo que nos dará contexto para el control de visibilidad

### Vista de datos
  - Modificaremos lo que entiendo funciona como "Topbar", donde actualmente se muestra el "Origen de datos" como texto
    - Quitaremos este texto y lo pasaremos a la barra inferior donde se muestran las filas, columnas, logicas y grupos, al principio antes de las filas, agregaremos un icono (alucivo a data), y la aplicación expresará "EXCEL", "API" según sea el caso, dar click en cima desplegará hacía arriba, un cuadro informativo que dará la información más precisa (la url de la API, o el nombre del archivo de excel)
  - En la "Nueva Topbar"
    - Toolbar (API Toolbar):
      - Botón Refrescar (font-icon con texto en tooltip): Refresco manual para origen de datos API
      - Refresco Programado (font-icon con texto en tooltip): 
        - Lanzará un Modal para especificar un tiempo de refresco para el origen de datos API
          - Si hay uno programado aparecerá en la barra inferior, Junto a la especificación de Origen de datos API, un contador con tiempo restante  antes del siguiente refresco (usar worker para esto)
          - Este mismo Modal ofrecerá la opción de detener esta función cuando se detecte que está iniciada
      - Este toolbar solo aparecerá cuando el origen de datos sea una API
    - Toolbar Filtros
      - Quiero aclarar que esta mecánica de "filtros" en este contexto habla de filtros aplicados a la "vista de datos"
      - Los filtros en la vista de datos no modifican la información tal cual, solo enfocan los datos que apliquen según el filtro
      - La idea sería un contenedor con tamaño adecuado que despliegue como si fuera un "selector" los filtros aplicados a la "data-view"
      - Cada elemento tendrá su icono "X" para quitar dicho filtro
      - Botón "Agregar", desplegará una interfáz simple tipo tooltip casi como un dropdown, se ofrecerá la opción de seleccionar una Columna por nombre, un selector de las operaciones lógicas de filtro como en las lógicas pero limitado a (!=, =, <=, >=, >, <, ~), por ultimo un input que indique el valor que se requiere comprara para hacer el filtro
      - Botón "Quitar Filtros": Quitará todos los filtros aplicados
    - Filtros en Data-View
      - Los filtros aplicados desde el toolbar de esta vista, solo se aplican a la data en esta vista

### Search Bar/Action Bar
  - Agregaremos la posibilidad de ejecutar "Acciones", esto será atraves de palabras claves precedidas por "\", agregaremos las siguientes acciones
    - "\filtrar" recibirá los siguientes parametros <fuente de datos> (nombre de la fuente de datos que se usará), <.> usaremos identación de punto tipo referencia de propiedad de JSON para indicar pertenencia, <columna> (nombre de la columna a filtrar), <operacion lógica> (!=, =, >=, <=, >, <, ~), <parametro de filtro> (aquello que se va a usar como punto de comparación), así que la acción filtrar quedaría algo así ej.: \filtrar hoja1.año = 2026
      - Aceptar los parametros como validos, creará un filtro en la <fuente de datos> indicada
    - "\logica" recibirá un solo parametro <nombre>, ej.: \logica Reporte Inventarios
    - "\reporte" recibirá un solo parametro <nombre>, ej.: \reporte Reporte Inventarios
    - "\fd" por si solo será la acción, nos moverá a la vista de "Fuentes de datos"
    - "\dv" recibirá 1 parametro <nombre de grupo de datos>, nos moverá a la vista de datos, a con la pestaña activa del grupo de datos especificado
  - Dentro de lo posible es necesario que se autocompleten los parametros que tengan que ver con referencias a "objetos" referenciados de la aplicación, nombres de lógicas, nombres de reportes, fuentes de datos, columnas
  - Errores, si una operación no tiene el formato o de cualquier tipo, el borde del input de busqueda usará un efecto de bordeado neon como el que se usa en el focus, pero en color rojo
    - En caso de un error, mostrar un popover en la esquina inferior derecha, con borde superior rojo, y explicando el error, dejar solo por 5s (usar una función con tiempo configurable, ya que eventualmente será una opción en configuraciones)


# Pendientes Sobre los avances
- Cambiar la terminología de "Hoja" en la vista de "Tipado de datos", por "Fuente de datos"