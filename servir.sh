#!/bin/sh
# Sirve el mapa en http://localhost:8000
cd "$(dirname "$0")"
echo "Mapa en http://localhost:8000  (Ctrl+C para parar)"
python3 -m http.server 8000
