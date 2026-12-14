#!/usr/bin/env python3
"""Regenera data/calendario/Calendario_ICE_Out.geojson.

Une los eventos verificados a mano (eventos_manuales.json, que nunca se
sobrescribe) con las actividades públicas de Mobilize (api.mobilize.us, sin
clave) que mencionan ICE o inmigración en las regiones del alcance.
Solo biblioteca estándar (Python 3.9+). Si Mobilize falla, publica igual los
eventos manuales y anota el error en metadata.avisos.

Uso:
  python3 scripts/actualizar_calendario.py \
      --manuales data/calendario/eventos_manuales.json \
      --salida data/calendario
"""
import argparse, json, math, os, re, subprocess, sys, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

API = "https://api.mobilize.us/v1/events"
UA = "mapa-calendario-ice-out/1.0"
SEMANAS = 12          # horizonte de fechas que se publican
PAUSA = 2.5           # segundos entre peticiones (Mobilize limita la frecuencia)

# Regiones del alcance: centro (lat, lon), radio en millas y códigos postales de consulta.
# Cada evento se asigna a la región cuyo centro esté más cerca dentro de su radio.
REGIONES = [
    ("San Francisco",          37.7749, -122.4194, 6,  ["94103"]),
    ("Oakland",                37.8044, -122.2712, 8,  ["94612"]),
    ("Condado de San Mateo",   37.5300, -122.3000, 14, ["94403"]),
    ("Condado de Santa Clara", 37.3382, -121.8863, 20, ["95112", "94301"]),
    ("Santa Rosa",             38.4404, -122.7141, 20, ["95404"]),
    ("Valle Central",          38.2000, -121.4000, 60, ["95814", "95202", "95354"]),
    ("Oxnard",                 34.1975, -119.1771, 15, ["93030"]),
    ("Los Ángeles",            34.0522, -118.2437, 40, ["90012", "91355", "90802"]),
    ("Chicago",                41.8781, -87.6298, 9,   ["60604"]),
    ("Chicago (área metropolitana)", 41.8781, -87.6298, 45, ["60540", "60201"]),
]
# Regiones por estado completo (se consultan varios puntos y se filtra por estado)
ESTADOS = {
    "Minnesota": ("MN", ["55401", "55101", "56401", "55802", "55901", "56301", "56208", "56001", "56560"]),
    "Texas": ("TX", ["77002", "78701", "75201", "78205", "79901", "76701", "78501", "76102"]),
}
RADIO_ESTADO = 75

# "ICE" solo en mayúsculas (si no, entran "ice skating", "ice cream"…); el resto sin distinguir mayúsculas
PAL_ICE = re.compile(r"\bICE\b|\bI\.C\.E\.|\bDHS\b")
PAL = re.compile(r"inmigra|immigra|migrant|deport|la migra|abolish ?ice|#no ?ice\b|ice ?out\b|ice ?watch|"
                 r"occupy ?ice|de-?ice\b|sanctuary|santuario|refugee|asylum|asilo|287 ?\(?g\)?|whistle|silbato", re.I)


def menciona(t):
    return bool(PAL_ICE.search(t) or PAL.search(t))

TIPO_TITULO = [
    (r"vigil", "Vigilia"),
    (r"\bmarch\b|marcha", "Marcha"),
    (r"school board|city council|board of supervisors|county board|council meeting", "Sesión de gobierno local"),
    (r"know your rights|\bkyr\b|conozca sus derechos|whistle|silbato", "Taller / Conozca sus derechos"),
    (r"court ?watch|hearing support|accompan|acompañ", "Acompañamiento / tribunal"),
    (r"rapid response|hotline|línea de ayuda", "Respuesta rápida / línea de ayuda"),
    (r"ice ?watch|patrol", "Observación / vigilancia (ICE Watch)"),
    (r"protest|\brally\b|picket|mitin|protesta", "Mitin / protesta"),
    (r"town hall|\bforum\b|foro", "Foro público"),
]
TIPO_MOBILIZE = {
    "RALLY": "Mitin / protesta", "PROTEST": "Mitin / protesta", "MARCH": "Marcha",
    "VISIBILITY_EVENT": "Acción de visibilidad", "COMMUNITY": "Actividad comunitaria",
    "SOLIDARITY_EVENT": "Acción de solidaridad", "TRAINING": "Taller / Conozca sus derechos",
    "WORKSHOP": "Taller / Conozca sus derechos", "MEETING": "Reunión de organización",
    "GROUP_MEETING": "Reunión de organización", "TOWN_HALL": "Foro público",
    "ADVOCACY_CALL": "Incidencia política", "LOBBY_DAY": "Incidencia política",
    "PETITION": "Incidencia política", "MEET_THE_CANDIDATE": "Foro público",
}


def get_json(url):
    """urllib y, si falla el certificado del sistema, curl."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise
        raise
    except Exception:
        out = subprocess.run(["curl", "-s", "-m", "30", "-A", UA, "-w", "\n%{http_code}", url], capture_output=True, text=True)
        body, _, code = out.stdout.rpartition("\n")
        if code == "429":
            raise RuntimeError("429")
        if code != "200":
            raise RuntimeError(f"HTTP {code}")
        return json.loads(body)


def get_retry(url):
    for intento in range(6):
        try:
            time.sleep(PAUSA)
            return get_json(url)
        except Exception as e:
            if "429" in str(e) and intento < 5:
                time.sleep(20 * (intento + 1))
                continue
            raise


def consultar(zipcode, radio, desde):
    eventos, url = [], f"{API}?" + urllib.parse.urlencode({
        "zipcode": zipcode, "max_dist": radio, "timeslot_start": f"gte_{desde}", "per_page": 100})
    while url:
        d = get_retry(url)
        eventos += d.get("data", [])
        url = d.get("next")
    return eventos


def millas(a, b, c, d):
    r = math.radians
    h = math.sin(r(c - a) / 2) ** 2 + math.cos(r(a)) * math.cos(r(c)) * math.sin(r(d - b) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(h))


SAN_MATEO = {"daly city", "colma", "brisbane", "south san francisco", "san bruno", "pacifica", "millbrae", "burlingame",
             "hillsborough", "san mateo", "foster city", "belmont", "san carlos", "redwood city", "menlo park", "atherton",
             "east palo alto", "woodside", "portola valley", "half moon bay", "el granada", "montara", "moss beach"}
SANTA_CLARA = {"san jose", "santa clara", "sunnyvale", "mountain view", "palo alto", "los altos", "los altos hills",
               "cupertino", "campbell", "saratoga", "los gatos", "monte sereno", "milpitas", "morgan hill", "gilroy", "stanford"}


def region_de(lat, lon, estado, ciudad):
    c = norm_ciudad(ciudad)
    for nombre, (st, _) in ESTADOS.items():
        if estado == st:
            return nombre
    if estado == "IL":
        if c == "chicago":
            return "Chicago"
        return "Chicago (área metropolitana)" if millas(lat, lon, 41.8781, -87.6298) <= 45 else None
    if estado != "CA":
        return None
    if c == "san francisco":
        return "San Francisco"
    if c in ("oakland", "alameda", "piedmont", "emeryville", "berkeley"):
        return "Oakland"
    if c in SAN_MATEO:
        return "Condado de San Mateo"
    if c in SANTA_CLARA:
        return "Condado de Santa Clara"
    if millas(lat, lon, 38.4404, -122.7141) <= 20:
        return "Santa Rosa"
    if millas(lat, lon, 34.1975, -119.1771) <= 15:
        return "Oxnard"
    # Valle Central (Sacramento, Yolo, San Joaquín, Stanislaus…): al este de las colinas de la bahía
    if 36.5 <= lat <= 39.3 and (lon > -121.6 or (lat > 38.3 and lon > -122.0)):
        return "Valle Central"
    # Condado de Los Ángeles aproximado: sin Orange, Ventura ni el Inland Empire
    if millas(lat, lon, 34.0522, -118.2437) <= 40 and lon > -118.66 and lon < -117.70 and not (lat < 33.95 and lon > -118.03):
        return "Los Ángeles"
    return None


def texto(e, *campos):
    partes = []
    for c in campos:
        v = e.get(c)
        if c == "tags":
            v = " ".join(t.get("name", "") for t in (v or []))
        partes.append(v or "")
    return " ".join(partes)


def clasificar(e):
    visible = texto(e, "title", "summary", "tags")
    if menciona(visible):
        enfoque = "Principal"
    elif menciona(texto(e, "description")):
        enfoque = "Secundario"
    else:
        return None, None
    titulo = e.get("title", "")
    for patron, tipo in TIPO_TITULO:
        if re.search(patron, titulo, re.I):
            return enfoque, tipo
    return enfoque, TIPO_MOBILIZE.get(e.get("event_type", ""), "Otra actividad")


def hhmm(dt):
    return dt.strftime("%H:%M")


CENTROS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "centros_ciudades.json"), encoding="utf-8"))["centros"]


def norm_ciudad(s):
    s = re.sub(r"^saint ", "st ", (s or "").lower().replace(".", "").strip())
    return re.sub(r"\s+", " ", re.sub(r"^mount ", "mt ", s))


def coordenadas(e):
    """(lat, lon, privada). Dirección privada o sin coordenadas: centro de la localidad (Census Gazetteer)."""
    loc = e.get("location") or {}
    geo = loc.get("location") or {}
    privada = e.get("address_visibility") == "PRIVATE" or not geo.get("latitude")
    if not privada:
        return geo["latitude"], geo["longitude"], False
    c = CENTROS.get(f"{loc.get('region', '')}|{norm_ciudad(loc.get('locality'))}")
    return (c[0], c[1], True) if c else (None, None, True)


def ocurrencias_mobilize(e, region, enfoque, tipo, hoy, limite, consulta):
    loc = e.get("location") or {}
    lat, lon, privada = coordenadas(e)
    if lat is None:
        return []
    tz = ZoneInfo(e.get("timezone") or "America/Los_Angeles")
    slots = []
    for s in e.get("timeslots", []):
        ini = datetime.fromtimestamp(s["start_date"], tz)
        fin = datetime.fromtimestamp(s["end_date"], tz) if s.get("end_date") else None
        if (fin or ini + timedelta(hours=2)) < hoy or ini.date() > limite:
            continue
        slots.append((ini, fin))
    slots.sort()
    sponsor = (e.get("sponsor") or {}).get("name", "")
    url = e.get("browser_url") or f"https://www.mobilize.us/mobilize/event/{e['id']}/"
    base = {
        "evento_id": f"MOB-{e['id']}",
        "zona_horaria": str(tz.key),
        "titulo": (e.get("title") or "").strip(),
        "organizador": sponsor,
        "tipo": tipo,
        "enfoque_ice": enfoque,
        "region": region,
        "ciudad": loc.get("locality", ""),
        "estado": loc.get("region", ""),
        "lugar": "" if privada else (loc.get("venue") or ""),
        "direccion": "" if privada else ", ".join(x for x in (loc.get("address_lines") or []) if x),
        "precision_geo": "Centro de la ciudad (dirección privada: se obtiene al inscribirse)" if privada else "Dirección publicada por el organizador",
        "recurrente": len(slots) > 1,
        "n_fechas": len(slots),
        "virtual": False,
        "permanente": False,
        "horario_texto": "",
        "verificacion": "Anunciado por el organizador (Mobilize)",
        "fuente_tipo": "Automática (API de Mobilize)",
        "url": url,
        "fuentes": [{"nombre": f"Mobilize: {sponsor}", "url": url}],
        "nota": "",
        "fecha_consulta": consulta,
    }
    feats = []
    for ini, fin in slots:
        p = {"id": f"MOB-{e['id']}-{ini:%Y%m%d}", **base, "fecha": ini.strftime("%Y-%m-%d"),
             "hora_inicio": hhmm(ini), "hora_fin": hhmm(fin) if fin else "",
             "inicio_iso": ini.isoformat(), "fin_iso": (fin or ini + timedelta(hours=2)).isoformat()}
        orden = ["id", "evento_id", "fecha", "hora_inicio", "hora_fin"]
        p = {k: p[k] for k in orden} | {k: v for k, v in p.items() if k not in orden}
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]}, "properties": p})
    return feats


CAMPOS = ["id", "evento_id", "fecha", "hora_inicio", "hora_fin", "zona_horaria", "titulo", "organizador", "tipo",
          "enfoque_ice", "region", "ciudad", "estado", "lugar", "direccion", "precision_geo", "recurrente", "n_fechas",
          "virtual", "permanente", "horario_texto", "verificacion", "fuente_tipo", "url", "fuentes", "nota",
          "fecha_consulta", "inicio_iso", "fin_iso"]


def ocurrencias_manuales(m, hoy):
    tz = ZoneInfo(m["zona_horaria"])
    comunes = {k: m.get(k, "") for k in ("zona_horaria", "titulo", "organizador", "tipo", "enfoque_ice", "region", "ciudad",
                                         "estado", "lugar", "direccion", "precision_geo", "verificacion", "nota", "fecha_consulta")}
    comunes |= {"virtual": bool(m.get("virtual", False)), "fuente_tipo": "Manual (verificado por DAL)",
                "url": m.get("url") or (m.get("fuentes") or [{}])[0].get("url", ""), "fuentes": m.get("fuentes", [])}
    geom = {"type": "Point", "coordinates": [m["lon"], m["lat"]]}
    if m.get("permanente"):
        p = {**comunes, "id": m["id"], "evento_id": m["id"], "fecha": "", "hora_inicio": "", "hora_fin": "",
             "recurrente": False, "n_fechas": 0, "permanente": True, "horario_texto": m.get("horario_texto", ""),
             "inicio_iso": "", "fin_iso": ""}
        return [{"type": "Feature", "geometry": geom, "properties": {k: p[k] for k in CAMPOS}}]
    fechas = []
    for f in m.get("fechas", []):
        h = f.get("hora_inicio") or "00:00"
        ini = datetime.fromisoformat(f"{f['fecha']}T{h}").replace(tzinfo=tz)
        fin = datetime.fromisoformat(f"{f['fecha']}T{f['hora_fin']}").replace(tzinfo=tz) if f.get("hora_fin") else ini + timedelta(hours=2)
        ya_paso = (fin if f.get("hora_inicio") else ini.replace(hour=23, minute=59)) < hoy
        if not ya_paso:
            fechas.append((f, ini, fin))
    feats = []
    for f, ini, fin in fechas:
        p = {**comunes, "id": f"{m['id']}-{f['fecha'].replace('-', '')}", "evento_id": m["id"], "fecha": f["fecha"],
             "hora_inicio": f.get("hora_inicio", ""), "hora_fin": f.get("hora_fin", ""),
             "recurrente": len(m.get("fechas", [])) > 1, "n_fechas": len(m.get("fechas", [])), "permanente": False,
             "horario_texto": f.get("horario_texto", ""), "inicio_iso": ini.isoformat(), "fin_iso": fin.isoformat()}
        feats.append({"type": "Feature", "geometry": geom, "properties": {k: p[k] for k in CAMPOS}})
    return feats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--manuales", required=True)
    ap.add_argument("--salida", required=True)
    ap.add_argument("--sin-mobilize", action="store_true", help="solo eventos manuales (pruebas)")
    ap.add_argument("--volcado", help="guarda aquí la respuesta cruda de Mobilize (revisión)")
    ap.add_argument("--desde-volcado", help="usa una respuesta cruda guardada en lugar de consultar Mobilize (pruebas)")
    a = ap.parse_args()

    ahora = datetime.now(ZoneInfo("America/Los_Angeles"))
    consulta = ahora.strftime("%Y-%m-%d")
    limite = (ahora + timedelta(weeks=SEMANAS)).date()
    destino = os.path.join(a.salida, "Calendario_ICE_Out.geojson")
    previo = json.load(open(destino, encoding="utf-8")) if os.path.exists(destino) else {}
    meta = dict(previo.get("metadata") or {})
    avisos = []

    manuales = json.load(open(a.manuales, encoding="utf-8"))
    feats = [f for m in manuales["eventos"] for f in ocurrencias_manuales(m, ahora)]

    mob_feats = []
    if not a.sin_mobilize:
        try:
            vistos, sin_lugar = {}, []
            desde = int(ahora.timestamp())
            consultas = [(z, r) for _, _, _, r, zs in REGIONES for z in zs] + [(z, RADIO_ESTADO) for _, zs in ESTADOS.values() for z in zs]
            if a.desde_volcado:
                vistos = {e["id"]: e for e in json.load(open(a.desde_volcado, encoding="utf-8"))}
            else:
                for z, r in consultas:
                    for e in consultar(z, r, desde):
                        vistos.setdefault(e["id"], e)
            if a.volcado:
                json.dump(list(vistos.values()), open(a.volcado, "w", encoding="utf-8"), ensure_ascii=False)
            print(f"Mobilize: {len(vistos)} eventos únicos en {len(consultas)} consultas", file=sys.stderr)
            for e in vistos.values():
                if e.get("is_virtual") or e.get("visibility") == "PRIVATE":
                    continue
                enfoque, tipo = clasificar(e)
                if not enfoque:
                    continue
                loc = e.get("location") or {}
                lat, lon, _ = coordenadas(e)
                if lat is None:
                    sin_lugar.append(e["title"])
                    continue
                region = region_de(lat, lon, loc.get("region", ""), loc.get("locality", ""))
                if not region:
                    continue
                mob_feats += ocurrencias_mobilize(e, region, enfoque, tipo, ahora, limite, consulta)
            if sin_lugar:
                print(f"Sin ubicación (se omiten): {len(sin_lugar)}", file=sys.stderr)
        except Exception as ex:
            avisos.append(f"No se pudo consultar Mobilize el {consulta} ({ex}); se muestran solo los eventos verificados a mano.")
            mob_feats = []

    feats += mob_feats
    feats.sort(key=lambda f: (f["properties"]["fecha"] or "9999", f["properties"]["hora_inicio"] or "", f["properties"]["id"]))
    meta.update({
        "actualizado": ahora.strftime("%Y-%m-%dT%H:%M%z")[:-2] + ":" + ahora.strftime("%z")[-2:],
        "fecha_consulta": consulta,
        "eventos_mobilize": len(mob_feats),
        "avisos": avisos,
    })
    salida = {"type": "FeatureCollection", "name": previo.get("name", "Calendario_ICE_Out"), "metadata": meta, "features": feats}
    with open(destino, "w", encoding="utf-8") as fh:
        json.dump(salida, fh, ensure_ascii=False, indent=1)
    print(f"{len(feats)} fechas ({len(mob_feats)} de Mobilize) → {destino}", file=sys.stderr)


if __name__ == "__main__":
    main()
