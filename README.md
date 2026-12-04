# Mapa interactivo de EE. UU.

Mapa web (D3 + TopoJSON, proyección Albers USA) con selectores de estado, condado y ciudad.

## Ejecutar
    ./servir.sh        # luego abre http://localhost:8000

## Estructura
- `index.html`: página
- `css/styles.css`: estilos
- `js/map.js`: lógica del mapa
- `data/counties-10m.json`: estados y condados (us-atlas, US Census)
- `data/us-cities.csv`: las 1000 ciudades más pobladas (City, State, Population, lat, lon)
- `lib/`: d3 v7 y topojson-client (locales, funciona sin internet)

## Ideas para seguir
- Colorear estados/condados con datos propios (unir por FIPS: `id` en el TopoJSON)
- Sustituir `us-cities.csv` por un dataset más completo
- Añadir mapa base de calles con MapLibre/Leaflet
