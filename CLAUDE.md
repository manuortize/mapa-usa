# Mapa interactivo de EE. UU.

Mapa web estático de Estados Unidos con selectores encadenados de **estado → condado → ciudad**.
El usuario se comunica en español; responde y comenta en español.

## Stack
- HTML + CSS + JavaScript puro, sin paso de compilación ni bundler.
- **D3 v7**, **topojson-client v3** y **html2canvas 1.4.1** (exportar la infografía de muertes a PNG), guardados en `lib/` (funciona sin internet, no usa CDN).
- Proyección `d3.geoAlbersUsa()` (pone Alaska y Hawái abajo a la izquierda). Las ciudades fuera de la proyección dan `null` y se descartan.
- No hay Node en la máquina. Para comprobar en local hay que levantar un servidor HTTP.

## Ejecutar
```sh
./servir.sh          # servidor Python con "Cache-Control: no-cache" → http://localhost:8000
```
`index.html` carga los `.css` y `.js` con `?v=N`. Si el navegador sigue mostrando una versión vieja, sube N en todas las etiquetas.
No se puede abrir `index.html` con `file://` porque `d3.json` y `d3.csv` necesitan HTTP.

## Archivos
- `index.html`: interfaz tipo "multimedia" (boceto en `boceto/propuesta-multimedia.html`).
  - Barra superior oscura (`#topbar`): secciones `.nav [data-nav]` (Explorar, Historia = recorrido, Opinión = modo opinión, Fuentes y videos), buscador `#search` / `#search-results`, menú `#btn-explore` (estado/condado/ciudad), `#btn-tour` ("▶ Ver la historia") y `#btn-help`.
  - `#map-wrap` = `#map-stage` (svg `#map`, panel de capas `#layers`, controles `.map-ctl` con `#btn-national`, `#zoom-in`, `#zoom-out`, `#ice-popup`) + reproductor `#timeline` fijo abajo (`#tl-label`, `#tl-prev`, `#tl-play`, `#tl-next`, pistas `#tl-hitos`, `#tl-range`, `#tl-cd`, `#tl-pp`). `#tooltip` va en `#map-wrap` para no cortarse sobre el reproductor.
  - Panel de capas `#layers`: una `.layer` por capa con cabecera `.layer-h` (número, nombre, interruptor `input.switch`: `#casos-on`, `#cd-on`, `#pp-on`, `#cal-on`) y leyenda `.layer-b`, plegada por defecto (botón ▸ `.layer-x`, lo añade layout.js). California solo se ve en su modo: `#cal-on` cambia al modo California.
  - Panel derecho `#side`: tres pestañas (Casos `caso`, Ciudadanos `ciudadanos`+`propublica` vía `data-panes`, California `crono`); Fuentes/Videos llevan la subbarra `#side-sub`; Opinión no tiene pestaña (se abre desde la barra superior).
  - Enlace propio por caso: `#CE-03` o `#CD-46` en la URL abre la ficha (casos.js/ciudadanos.js hacen `history.replaceState`).
- `css/styles.css`: clases `.state`, `.county`, `.city`, `.active` y `.dim`. Los trazos llevan `vector-effect: non-scaling-stroke`.
- `js/map.js`: lógica del mapa base (estados, condados, ciudades, zoom).
- `js/ciudadanos.js`: capa "Ciudadanos detenidos" (`initCiudadanos()`, datos en `data/Ciudadanos_detenidos_ICE.geojson`, 46 casos CD-01…CD-46, copia del archivo de `~/Downloads/`). Es independiente de los modos y se enciende y apaga en su propia leyenda (`#legend-cd-box`, arriba a la derecha del mapa), que también tiene los filtros ("Solo deportados", desmarcado por defecto, y una casilla por cada valor de `verificacion`) y el contador "N verificados (de 519 … ProPublica)". El contador no incluye "No verificado (ciudadanía disputada)".
  - Marcadores en `gCd`, el grupo SVG superior. Son de color violeta (`--c-cd`) y su tamaño en pantalla no cambia con el zoom. Según `verificacion`: borde sólido para 2+ fuentes, punteado para 1 fuente, punteado con «!» para parcial, y gris con «?» para no verificado. Los deportados (`deportado` empieza por "Sí") llevan un aro exterior.
  - Clusters: los casos a menos de 18 px en pantalla se agrupan con un número. Al hacer clic, el mapa se acerca hasta separarlos. Las parejas que siguen juntas incluso con el zoom máximo (CD-12/13, CD-19/27, CD-41/43) se abren en abanico, con una línea hasta su punto real, a partir de un zoom de 20 (`SPREAD_K`).
  - Línea del tiempo: puntos en `#tl-cd`, bajo el deslizador. Los casos posteriores al mes elegido no se dibujan en el mapa. Al hacer clic en un caso futuro, la línea se mueve a su mes.
  - Pestaña "Ciudadanos" (`#cd-panel`): sin caso elegido muestra la lista. En la ficha de un caso, "No verificado" lleva un aviso arriba con un enlace a la nota.
- `js/propublica.js`: capa "Recuento ProPublica" (`initPropublica()`, grupo `gPp` bajo los casos, color `--c-pp`). Un círculo por localidad (área ∝ ciudadanos), filtro "Incidentes con" (grabando, menores, armas de control de multitudes, retenidos sin contacto; con filtro cuenta solo las personas con esa marca, como ProPublica), respeta la línea del tiempo, barras por mes en `#tl-pp`, vista `#pp-panel` (pane `propublica`) con selector "Con nombre (46) | Recuento ProPublica (519)". `places()`/`openPlace()` para el buscador. Las descripciones (`descripcion_en`, 117 de 302) se muestran en inglés, sin traducir.
- `js/muertes.js`: capa "Muertes vinculadas a ICE" (`initMuertes()`, grupo `gMu`, apagada al inicio). Botón «Muertes» de la barra superior (`[data-nav=muertes]`: enciende la capa y abre el pane `muertes`; otro clic la apaga y vuelve al panel anterior) e interruptor `#mu-on` en el panel de capas (`#legend-mu`).
  - Categorías (`MU_CATS`, color `--mc`): disparos `--c-mu-da` casi negro, círculo mediano; otras muertes `--c-mu-om` rosa, rombo; custodia `--c-mu-cu` azul petróleo, círculo pequeño. Borde por `verificacion` (`MU_VERIF`): sólido, punteado, punteado + «!», pendiente semitransparente + «?». Aro si `ciudadano_eeuu` = "Sí" (vacío = no consta, sin aro). `muSvg()` dibuja el marcador como texto SVG.
  - Clusters a menos de 16 px; los que comparten punto (centros de detención) se abren en abanico con zoom ≥ 20, como en ciudadanos.js. Los puntos posteriores al mes elegido no se dibujan; pista `#tl-mu` en la línea del tiempo.
  - Fuera de Albers USA: recuadros "fuera de escala" para Saipán (MP, a la derecha de Hawái) y Puerto Rico (PR, al este de Miami), con botones "1 caso en …" en la leyenda.
  - Panel `#mu-panel` con selector "Mapa | Infografía". La infografía (`#mu-info`, ventana casi a pantalla completa, contenido en `#mu-info-sheet`) muestra cada cifra de `Muertes_totales_por_fuente.json` con su periodo y fuente, sin sumar categorías ni dar total. El bloque de custodia (`custodiaBlock`) agrupa las cifras por `periodo` en tres filas de año calendario (2025, 2026, segundo mandato), con rango grande y una línea por fuente; omite las de año fiscal (no debe aparecer "fiscal") y las aclaraciones van en notas (i) (`CU_SRC`), que en el PNG salen como texto; línea del tiempo por categoría (clic → caso en el mapa) y barras apiladas por mes. «Descargar PNG» usa html2canvas sobre la copia sin scroll (`onclone`) para exportar la infografía entera.
  - Filtro "Solo ciudadanos estadounidenses" desmarcado por defecto (marcado dejaría 4 casos).
- `js/infografia.js`: vista "Infografía" de cada capa y sección, con el mismo diseño que la de Muertes (clases `.mu-info`, `.mi-*`, más `.ig-*`). Componente `Infografia` (ventana `#ig-info` / `#ig-info-sheet`, encabezado con título y fecha, pie con verificación y fuentes enlazadas sin repetir URL, «Descargar PNG» con html2canvas, tooltip) e `initInfografias()` (lo llama map.js) con ocho infografías: `california` (eventos), `grupos`, `casos`, `ciudadanos`, `propublica`, `fuentes`, `videos` y `opinion`. Selector `#side-view` encima del panel según el pane: "Mapa | Infografía" (casos, ciudadanos, propublica; en crono, "Infografía: eventos" y "Infografía: grupos") o "Lista | Infografía" (fuentes, videos, opinión). El pane `muertes` usa su propio selector (muertes.js).
  - Todas las cifras salen de los archivos; si falta un dato no se muestra (California no tiene fecha de datos ni los grupos campo de verificación; los casos 6, 8 y 10 no tienen `encuestadoras`). En Ciudadanos, CD-46 (no verificado) va aparte y no entra en los totales. En Opinión, los puntos con `encuestadora` se agrupan por encuestadora (nunca una línea entre encuestadoras distintas). No usar la palabra "fiscal".
- `js/casos.js`: capa nacional "Casos emblemáticos" (`initCasos()`). Se carga después de `ice.js` y usa sus utilidades (`esc`, `link`, `monthIdx`, `fechaLarga`, `TL_MONTHS`).
- `js/fuentes.js`: panel general "Fuentes" (`initFuentes()`, botón `#btn-fuentes`, panel `#fuentes-panel` a la izquierda del mapa). Agrupa por `categorias` (plegables con `<details>`, contador), ordena por fecha descendente, búsqueda sin acentos en título/medio/resumen y casillas por categoría. Chips `casos_relacionados` → `casosLayer.openById()`. Exporta `itemHtml()` y `byId`, que usa el panel de cada caso. Se carga antes de `casos.js`.
- `js/videos.js`: panel "Videos y opinión" (`initVideos()`, botón `#btn-videos`, panel `#videos-panel`, mismo sitio que `#fuentes-panel`: abrir uno cierra el otro). Tarjetas de `hallazgos_clave` con chips V-xx que bajan a la fuente y la resaltan 3 s (`goToSource`, quita filtros si la ocultaban). Lista con etiqueta `tipo_afirmacion` (Evidencia azul `.af-ev`, Opinión experta violeta `.af-op`, Dato oficial no verificado ámbar `.af-dov`), leyenda, casillas por tipo, búsqueda (título, medio, autor, resumen), ícono ⓘ con `nota_verificacion`. Fechas de solo año ("2021") al final del grupo. `casoHtml(id)` da la sección "Videos y opinión pública" del panel del caso (vacía si no hay fuentes).
- `js/fuentes-comun.js`: objeto `FK` con lo que comparten "Videos" y "Opinión pública": formato de fuente (`itemHtml`), tarjetas de hallazgos, colores de `tipo_afirmacion`, fechas (`fmtFecha` admite "2026-02" y "2021"), grupos plegables, `flashItem` y `togglePanel`. Se carga antes de `videos.js` y `opinion.js`.
- `js/opinion.js`: panel "Opinión pública" (`initOpinion()`, botón `#btn-opinion`, panel `#opinion-panel`). Tarjeta destacada (cifra grande sacada del texto), hallazgos, tres gráficos SVG hechos con d3 (A barras Gallup con referencia y "Récord"; B líneas aprueba/desaprueba en el punto medio del campo; C barras NBC), dos tablas y lista de fuentes. Tooltip propio `.op-tip` (fixed; el del mapa queda debajo de los paneles) con ratón, toque y teclado. Colores fijos `--op-ap` azul y `--op-des` frambuesa. Los gráficos usan viewBox de 340 de ancho y se ajustan al panel.
- Paneles laterales izquierdos: "Fuentes", "Videos" y "Opinión pública" son excluyentes (`closeSidePanels` en map.js).
- `js/ice.js`: capa ICE de California (`initIce()`), con marcadores, línea del tiempo, cronología, filtros y popups. Se carga antes de `map.js`, que la inicia dentro de `init()`.
- `data/counties-10m.json`: TopoJSON de us-atlas@3 **sin proyectar** (lon/lat), con los objetos `states`, `counties` y `nation`.
- `data/relieve-usa.jpg`: relieve sombreado de Natural Earth (`SR_50M`, 1:50m) recortado con `sips` a lon −180…−60 y lat 75…15. Es equirectangular, de 3600×1800 px y 30 px/°. En las zonas planas el gris vale 206 (`RELIEF.flat`).
- `data/California_ICE_mapa.geojson`: 77 puntos de California. `properties.capa` vale `"evento"` (57: redadas, protestas, etc., con `id` como `CV-01` o `LA-08`) o `"grupo"` (20: grupos de resistencia, con `eventos_vinculados` que apunta a ids de eventos). Copia del original en `~/Desktop/ICE/REPORTES & GUION/`.
- `data/Casos_emblematicos_ICE.geojson`: 10 casos nacionales (`orden` 1–10). Copia del archivo que el usuario dejó en `~/Downloads/`.
- `data/Fuentes_opinion_publica_ICE.json`: 29 fuentes (`F-01`…) en 6 categorías. Los casos enlazan a ellas con `properties.fuentes_ids`.
- `data/Fuentes_videos_ICE.json`: 4 `hallazgos_clave` (H-1…) y 22 fuentes (V-01…) en 4 categorías; mismos campos que las fuentes de opinión más `tipo_afirmacion`. Se enlazan a los casos por `casos_relacionados` (no hay campo en el GeoJSON).
- `data/Opinion_inmigracion_Trump.json`: `destacado`, 4 `hallazgos_clave`, 5 `series` (una encuestadora por serie: no unir en una línea datos de encuestadoras distintas) y 11 fuentes (O-01…). Copia de `~/Desktop/ICE/`.
- `data/Ciudadanos_ProPublica_519.json`: 302 incidentes / 519 ciudadanos de ProPublica (ene 2025 – 21 oct 2026), extraídos el 2026-12-08 de los datos incrustados en su página (no ofrece descarga). Coordenadas = centro de la localidad según el Census Gazetteer 2024; barrios de LA/San Diego al centro de la ciudad; Ellabell = coordenadas del caso 4; "Nebraska" sin coordenadas (centroide del estado en el JS). Campo `mistake` de ProPublica descartado (no tiene etiqueta pública).
- `data/Muertes_operativos_ICE.geojson` (74 casos DA-/OM-/CU-) y `data/Muertes_totales_por_fuente.json` (cifras por fuente y categoría; el nombre de la categoría de disparos lleva "(ICE y CBP)", se cruza por el comienzo). Copias de `~/Downloads/`.
- `data/us-cities.csv`: las 1000 ciudades más pobladas (fuente: plotly/datasets). Columnas `City,State,Population,lat,lon`. `State` es el nombre completo del estado.

## Cómo funciona `js/map.js`
- El viewBox es fijo, de 975×610. El zoom usa `d3.zoom` sobre el grupo `root`, y el radio de las ciudades se divide entre `k` para que no crezcan con el zoom.
- Capas, en orden: `gStates`, `gRelief`, `gCounties`, `gBorders`, `gCities`, `gIce`, `gLabels`.
- Relieve: `renderRelief()` reproyecta el JPG píxel a píxel con `projection.invert` en un canvas. Las sombras salen como gris translúcido y las luces como blanco. `gRelief` va recortado con `#clip-nation`. Al abrir se dibuja todo el mapa a 2×, y al terminar un zoom (`onZoomEnd`) se vuelve a dibujar solo la zona visible. La nitidez máxima la limita la fuente (1:50m).
- Etiquetas: muestran las ciudades más pobladas de la vista y su tamaño en pantalla no cambia (`styleLabels`). `declutterLabels()` oculta las que se solapan.
- Estética: tierra casi blanca, mar `#dfe3e8`, fronteras grises finas y ciudades en amarillo `#e8d44d`.
- Capa ICE (`js/ice.js`):
  - Categorías de color: agrupan los `tipo` del GeoJSON en `ICE_CATS`. Operativo federal (Redada / operativo, Militarización, Muerte / violencia) va en rojo. Resistencia / respuesta (Protesta, Respuesta / resistencia, Acción legal) va en azul. El resto va como Contexto, en gris. Los grupos son rombos verdes.
  - "Sin confirmar": `estado_verificacion` contiene "sin confirmar" o "no verificad". Se dibuja como marcador hueco punteado y lleva un aviso en el popup.
  - "Ubicación general": `precision_geo` contiene "centroide". Se dibuja con un halo punteado. Todos los eventos son aproximados de algún modo, y el popup muestra siempre `precision_geo`.
  - Línea del tiempo: va de ene 2025 a dic 2026 (`TL_MONTHS`). Muestra los eventos con `fecha_inicio` hasta el mes elegido. Al reproducir avanza un mes cada 0,9 s, y los eventos del mes actual se resaltan (`is-new`).
  - Filtros: región (coincidencia exacta en eventos; en grupos, si la región del grupo contiene la elegida o vale "California"), categoría y tipo. Los grupos no tienen fecha y no dependen de la línea del tiempo.
  - Lista: muestra los eventos visibles por fecha. Al hacer clic, `flyTo()` hace zoom y abre el popup, que se recoloca en cada zoom con `onZoom()`. Si el evento está oculto por los filtros, `flyTo()` los reinicia.
  - El texto del GeoJSON siempre pasa por `esc()` y solo se enlazan URL http(s).
- Capa "Casos emblemáticos" (`js/casos.js`, grupo `gCasos`, color `--c-caso` ámbar oscuro `#b45309`; se descartó el rojo porque `#c8102e` ya es "Operativo federal"):
  - Marcador de alerta: círculo de 24 px con el número de `orden` y un anillo que pulsa (`@keyframes caso-pulse`, 2,5 s; fijo con `prefers-reduced-motion`). Tamaño constante en pantalla. Al pasar el cursor o seleccionar crece un 15 % (`.caso-body`). `lugares_adicionales` son círculos de 14 px sin número ni pulso que abren el mismo caso.
  - El caso 1 (El Salvador) queda fuera de Albers USA (`projection` da `null`), así que se dibuja en un recuadro "fuera de escala" en el Atlántico frente a Georgia (en el golfo lo tapaba la línea del tiempo).
  - `declutter(k)`: en cada zoom, los marcadores a menos de 27 px en pantalla se reparten en abanico con una línea hasta su ubicación real (casos 7, 8 y 9 en Minneapolis).
  - Panel `#caso-panel` a la derecha. Sección "Fuentes del caso" (`fuentesHtml`): primero `fuentes` propias y luego las de `fuentes_ids`, sin repetir URL (se compara sin protocolo, `www.` ni `/` final); enlace "Ver todas las fuentes". En pantallas ≤ 700 px los dos paneles ocupan todo el ancho y el último abierto va delante (`.front`). El caso 6 ("Nacional") no hace zoom y usa la vista nacional.
  - Hitos (punto + línea vertical ámbar) en `#tl-hitos` sobre el deslizador, por `fecha_inicio`. Los casos NO se filtran con la línea del tiempo.
  - Botones `#btn-national` (encuadra EE. UU. y el recuadro si la capa está activa) y `#btn-tour` (recorrido Anterior/Siguiente).
  - Pruebas: Chrome headless congela las transiciones CSS (p. ej. el color de los interruptores parece no cambiar) y no ejecuta `requestAnimationFrame`, así que las transiciones de D3 no avanzan. Para probar en headless, sustituir rAF por `setTimeout` antes de cargar d3. Tampoco avanza `scrollIntoView({behavior: "smooth"})`: forzar `"auto"` en la prueba.
- El estado de la selección se guarda en `current = { state, county, city }`. Las funciones de acción son `selectState(id)`, `selectCounty(id)`, `selectCity(id)` y `reset()`. Cada una actualiza a la vez el mapa, los selectores y el panel de info.
- Identificadores:
  - Estados: FIPS de 2 dígitos (como texto).
  - Condados: FIPS de 5 dígitos. Sus 2 primeros dígitos son el estado (`id.slice(0,2)`).
  - Ciudades: el índice de su fila en el CSV.
- Ciudad → estado: se cruza el nombre del CSV con `properties.name` de us-atlas.
- Ciudad → condado: se calcula bajo demanda por estado con `d3.geoContains` (`ensureCityCounties`).
- Los condados solo se dibujan para el estado seleccionado.

## Ideas pendientes
- Colorear estados o condados con datos propios (cruzar por FIPS).
- Cambiar la lista de 1000 ciudades por la lista completa de "places" del Census.
- Añadir un mapa base con calles (MapLibre o Leaflet).
- La parte visual no se ha probado de forma automática. Se revisa a mano en el navegador.
