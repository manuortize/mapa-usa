# Mapa interactivo de EE. UU.

Mapa web estático de Estados Unidos con selectores encadenados de **estado → condado → ciudad**.
El usuario se comunica en español; responde y comenta en español.

## Stack
- HTML + CSS + JavaScript puro, sin paso de compilación ni bundler.
- **D3 v7** y **topojson-client v3**, guardados en `lib/` (funciona sin internet, no usa CDN).
- Proyección `d3.geoAlbersUsa()` (pone Alaska y Hawái abajo a la izquierda). Las ciudades fuera de la proyección dan `null` y se descartan.
- No hay Node en la máquina. Para comprobar en local hay que levantar un servidor HTTP.

## Ejecutar
```sh
./servir.sh          # python3 -m http.server 8000 → http://localhost:8000
```
No se puede abrir `index.html` con `file://` porque `d3.json` y `d3.csv` necesitan HTTP.

## Archivos
- `index.html`: panel lateral (`#panel`) con `#sel-state`, `#sel-county`, `#sel-city`, `#btn-reset` e `#info`. El mapa está en `svg#map`.
- `css/styles.css`: clases `.state`, `.county`, `.city`, `.active` y `.dim`. Los trazos llevan `vector-effect: non-scaling-stroke`.
- `js/map.js`: toda la lógica del mapa.
- `data/counties-10m.json`: TopoJSON de us-atlas@3 **sin proyectar** (lon/lat), con los objetos `states`, `counties` y `nation`.
- `data/relieve-usa.jpg`: relieve sombreado de Natural Earth (`SR_50M`, 1:50m) recortado con `sips` a lon −180…−60 y lat 75…15. Es equirectangular, de 3600×1800 px y 30 px/°. En las zonas planas el gris vale 206 (`RELIEF.flat`).
- `data/California_ICE_mapa.geojson`: 77 puntos de California. `properties.capa` vale `"evento"` (57: redadas, protestas, etc., con `id` como `CV-01` o `LA-08`) o `"grupo"` (20: grupos de resistencia, con `eventos_vinculados` que apunta a ids de eventos). Copia del original en `~/Desktop/ICE/REPORTES & GUION/`.
- `data/us-cities.csv`: las 1000 ciudades más pobladas (fuente: plotly/datasets). Columnas `City,State,Population,lat,lon`. `State` es el nombre completo del estado.

## Cómo funciona `js/map.js`
- El viewBox es fijo, de 975×610. El zoom usa `d3.zoom` sobre el grupo `root`, y el radio de las ciudades se divide entre `k` para que no crezcan con el zoom.
- Capas, en orden: `gStates`, `gRelief`, `gCounties`, `gBorders`, `gCities`, `gIce`, `gLabels`.
- Relieve: `renderRelief()` reproyecta el JPG píxel a píxel con `projection.invert` en un canvas. Las sombras salen como gris translúcido y las luces como blanco. `gRelief` va recortado con `#clip-nation`. Al abrir se dibuja todo el mapa a 2×, y al terminar un zoom (`onZoomEnd`) se vuelve a dibujar solo la zona visible. La nitidez máxima la limita la fuente (1:50m).
- Etiquetas: muestran las ciudades más pobladas de la vista y su tamaño en pantalla no cambia (`styleLabels`). `declutterLabels()` oculta las que se solapan.
- Estética: tierra casi blanca, mar `#dfe3e8`, fronteras grises finas y ciudades en amarillo `#e8d44d`.
- Capa ICE: `gIce` dibuja los eventos como círculos rojos y los grupos como rombos azules, con `d3.symbol` y tamaño constante en pantalla (`iceTransform`). Las casillas de `#ice-toggles` muestran u ocultan cada tipo. Al hacer clic en un punto, `selectIce()` muestra su ficha en `#info`, y los eventos vinculados de un grupo son botones que llevan a cada evento. El texto del GeoJSON siempre pasa por `esc()` y solo se enlazan URL http(s).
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
