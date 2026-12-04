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
- `data/us-cities.csv`: las 1000 ciudades más pobladas (fuente: plotly/datasets). Columnas `City,State,Population,lat,lon`. `State` es el nombre completo del estado.

## Cómo funciona `js/map.js`
- El viewBox es fijo, de 975×610. El zoom usa `d3.zoom` sobre el grupo `root`, y el radio de las ciudades se divide entre `k` para que no crezcan con el zoom.
- Capas, en orden: `gStates`, `gCounties`, `gBorders`, `gCities`.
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
