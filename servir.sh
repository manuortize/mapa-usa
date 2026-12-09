#!/bin/sh
# Sirve el mapa en http://localhost:8000
# Envía "Cache-Control: no-cache" para que el navegador compruebe siempre si hay una versión nueva
# de los .js, .css y datos (con "python3 -m http.server" Chrome podía seguir usando copias antiguas).
cd "$(dirname "$0")"
echo "Mapa en http://localhost:8000  (Ctrl+C para parar)"
exec python3 - <<'PY'
import contextlib, http.server, socket

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

class DualStack(http.server.ThreadingHTTPServer):
    # Igual que "python3 -m http.server": escucha en IPv6 e IPv4 (localhost puede ser ::1 o 127.0.0.1)
    address_family = socket.AF_INET6
    def server_bind(self):
        with contextlib.suppress(Exception):
            self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        return super().server_bind()

DualStack(("::", 8000), NoCache).serve_forever()
PY
