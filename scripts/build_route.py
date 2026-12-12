"""Bygger én sammenhengende senterlinje Oslo S–Trondheim S fra OSM-veier.

Inndata:  data/raw/garder_ways.json, data/raw/dovre_ways.json (Overpass, out tags geom)
          data/raw/hamar_new_ways.json: nytt dobbeltspor Eidsvoll–Hamar under bygging og planlagt
          (way["railway"~"^(construction|proposed)$"](60.44,10.95,60.83,11.40))
Utdata:   site/data/route.json  (punkter [lon, lat, km, fartsgrense] + stasjoner + tiltak).
          Toppnivået er dagens trasé. "hamar" er samme rute med nytt dobbeltspor til Hamar.
Kjør:     python3 scripts/build_route.py
"""
import heapq
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "site" / "data"
OFFICIAL_KM = 552.87  # Bane NORs kilometrering Trondheim S

STATIONS = [  # navn, lat, lon, type (major = stopp i ekspresskonseptet)
    ("Oslo S", 59.9109, 10.7530, "end"),
    ("Oslo lufthavn", 60.1930, 11.0970, "pass"),
    ("Eidsvoll", 60.3290, 11.2620, "pass"),
    ("Hamar", 60.7910, 11.0640, "stop"),
    ("Brumunddal", 60.8830, 10.9390, "pass"),
    ("Moelv", 60.9330, 10.6960, "pass"),
    ("Lillehammer", 61.1150, 10.4610, "stop"),
    ("Ringebu", 61.5290, 10.1390, "pass"),
    ("Vinstra", 61.5960, 9.7480, "pass"),
    ("Otta", 61.7720, 9.5350, "pass"),
    ("Dombås", 62.0740, 9.1210, "stop"),
    ("Hjerkinn", 62.2210, 9.5400, "pass"),
    ("Kongsvoll", 62.3020, 9.6060, "pass"),
    ("Oppdal", 62.5940, 9.6910, "pass"),
    ("Berkåk", 62.8260, 10.0120, "pass"),
    ("Støren", 63.0420, 10.2860, "pass"),
    ("Melhus", 63.2850, 10.2780, "pass"),
    ("Heimdal", 63.3510, 10.3580, "pass"),
    ("Trondheim S", 63.4366, 10.3990, "end"),
]

MEASURES = [  # id, navn, type, lat, lon
    ("brumunddal", "Brumunddal–Moelv: to linjeomlegginger", "curve", 60.905, 10.820),
    ("rosten", "Rosten: ny tunnel 5–6 km", "curve", 61.870, 9.400),
    ("drivdalen", "Drivdalen: to korte tunneler", "curve", 62.420, 9.620),
    ("storen", "Støren: rett gjennomkjøring", "curve", 63.030, 10.280),
    ("gauldalen", "Gauldalen: to nye bruer over Gaula", "curve", 63.170, 10.300),
    ("x-dombas", "Dombås", "loop", 62.0746, 9.1268),
    ("x-fokstua", "Fokstua", "loop", 62.1146, 9.285),
    ("x-oyer", "Øyer", "loop", 61.265, 10.413),
    ("x-vinstra", "Vinstra", "loop", 61.596, 9.748),
    ("x-kongsvoll", "Kongsvoll", "loop", 62.302, 9.606),
    ("x-ulsberg", "Ulsberg", "loop", 62.744, 9.985),
    ("x-berkak", "Berkåk", "loop", 62.826, 10.012),
    ("x-soknedal", "Soknedal", "loop", 62.950, 10.200),
]


def hav(a, b):
    """Avstand i km mellom (lat, lon)-punkter."""
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371.0088 * 2 * math.asin(math.sqrt(h))


def load_graph(files, planned=()):
    """planned: filer der spor under bygging og planlagte spor også tas med."""
    adj = {}
    for f in list(files) + list(planned):
        ok = ("rail", None) + (("construction", "proposed") if f in planned else ())
        for el in json.loads((RAW / f).read_text())["elements"]:
            if el.get("type") != "way" or "geometry" not in el:
                continue
            tags = el.get("tags", {})
            if tags.get("railway") not in ok or tags.get("service") in ("yard", "siding", "spur", "crossover"):
                continue
            if f in planned and tags.get("railway") == "rail":
                continue
            try:
                speed = int(tags.get("maxspeed", "0").split()[0])
            except ValueError:
                speed = 0
            try:
                tilt = int(tags.get("maxspeed:tilting", "0").split()[0])
            except ValueError:
                tilt = 0
            speed = (speed, tilt)   # fartsgrense og fartsgrense for krengetog (0 = ukjent)
            pts = [(round(p["lat"], 7), round(p["lon"], 7)) for p in el["geometry"]]
            for a, b in zip(pts, pts[1:]):
                d = hav(a, b)
                adj.setdefault(a, []).append((b, d, speed))
                adj.setdefault(b, []).append((a, d, speed))
    return adj


def bridge_gaps(adj, max_km=1.5):
    """Kobler løse ender (grad 1) til nærmeste node i en annen komponent."""
    nodes = list(adj)
    comp = {}
    for n in nodes:
        if n in comp:
            continue
        stack, comp[n] = [n], n
        while stack:
            x = stack.pop()
            for y, _, _ in adj[x]:
                if y not in comp:
                    comp[y] = comp[n]
                    stack.append(y)
    ends = [n for n in nodes if len(adj[n]) == 1]
    added = 0
    for e in ends:
        best, bd = None, max_km
        for n in nodes:
            if comp[n] == comp[e] or abs(n[0] - e[0]) > 0.015:
                continue
            d = hav(e, n)
            if d < bd:
                best, bd = n, d
        if best:
            adj[e].append((best, bd, (0, 0)))
            adj[best].append((e, bd, (0, 0)))
            added += 1
    return added


def nearest(adj, pt):
    return min(adj, key=lambda n: hav(n, pt))


def dijkstra(adj, src, dst):
    dist, prev, pq = {src: 0.0}, {}, [(0.0, src)]
    while pq:
        d, u = heapq.heappop(pq)
        if u == dst:
            break
        if d > dist.get(u, 1e18):
            continue
        for v, w, s in adj[u]:
            nd = d + w
            if nd < dist.get(v, 1e18):
                dist[v], prev[v] = nd, (u, s)
                heapq.heappush(pq, (nd, v))
    if dst not in prev:
        raise SystemExit("Fant ingen sammenhengende vei – sjekk hull i dataene")
    path, node = [], dst
    while node != src:
        u, s = prev[node]
        path.append((node, s))
        node = u
    path.append((src, path[-1][1]))
    return path[::-1]


def simplify(pts, tol_km=0.02):
    """Douglas–Peucker i lokal plan-projeksjon."""
    if len(pts) < 3:
        return pts
    lat0 = math.radians(pts[0][0])
    xy = [(p[1] * 111.32 * math.cos(lat0), p[0] * 110.57) for p in pts]
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = xy[a]
        bx, by = xy[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-12
        idx, md = -1, tol_km
        for i in range(a + 1, b):
            d = abs((xy[i][0] - ax) * dy - (xy[i][1] - ay) * dx) / L
            if d > md:
                idx, md = i, d
        if idx > 0:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(pts, keep) if k]


def build(adj, scale=None):
    print("noder:", len(adj), "broer over hull:", bridge_gaps(adj))
    oslo = (STATIONS[0][1], STATIONS[0][2])
    trd = (STATIONS[-1][1], STATIONS[-1][2])
    a, b = nearest(adj, oslo), nearest(adj, trd)
    print("avstand Oslo S -> nærmeste spor: %.2f km" % hav(a, oslo))
    path = dijkstra(adj, a, b)

    # Fyll hull i fartsgrense med forrige kjente verdi
    last, lastT = 80, 80
    filled, tilts = [], []
    for node, s in path:
        if s[0]:
            last, lastT = s[0], max(s[1], s[0])   # uten egen krengegrense gjelder vanlig fartsgrense
        filled.append((node[0], node[1], last))
        tilts.append(lastT)
    if hav(a, oslo) > 0.05:  # rett forbindelse fra Oslo S til første spor i datasettet
        filled.insert(0, (oslo[0], oslo[1], 80))
        tilts.insert(0, 80)

    km, total = [0.0], 0.0
    for p, q in zip(filled, filled[1:]):
        total += hav(p, q)
        km.append(total)
    scale = scale or OFFICIAL_KM / total
    total_km = round(total * scale, 2)
    print("OSM-lengde %.1f km, skalert med %.4f til %.2f km" % (total, scale, total_km))
    full = [(p[0], p[1], k * scale, p[2]) for p, k in zip(filled, km)]

    # Forenkle per sammenhengende fartsgrense slik at grensene bevares
    out, run = [], [full[0]]
    for p in full[1:]:
        if p[3] != run[-1][3]:
            out += simplify(run)
            run = [run[-1][:3] + (p[3],)]
        run.append(p)
    out += simplify(run)
    pts = [[round(p[1], 5), round(p[0], 5), round(p[2], 2), p[3]] for p in out]

    def snap(lat, lon):
        return min(full, key=lambda p: hav((p[0], p[1]), (lat, lon)))

    stations = []
    for name, lat, lon, kind in STATIONS:
        p = snap(lat, lon)
        stations.append({"name": name, "lon": round(p[1], 5), "lat": round(p[0], 5), "km": round(p[2], 1), "kind": kind})
        print("%-14s km %6.1f  (avvik %.2f km)" % (name, p[2], hav((p[0], p[1]), (lat, lon))))
    measures = []
    for mid, name, kind, lat, lon in MEASURES:
        p = snap(lat, lon)
        measures.append({"id": mid, "name": name, "kind": kind, "lon": round(p[1], 5), "lat": round(p[0], 5), "km": round(p[2], 1)})

    # Fartsprofil: lengdevektet snitt per 5 km til diagram og rapport
    bins = {}
    for p, q in zip(full, full[1:]):
        bins.setdefault(int(p[2] // 5), []).append((q[2] - p[2], p[3]))
    profile = [[k * 5, round(sum(d * s for d, s in v) / max(sum(d for d, _ in v), 1e-9))] for k, v in sorted(bins.items())]
    # Fartsgrenser hver 200 m: [km, vanlig, krengetog]. Brukes til fartsdiagrammet i rapporten.
    speeds, j = [], 0
    step = 0.2
    for i in range(int(total_km / step) + 1):
        k = i * step
        while j < len(full) - 2 and full[j + 1][2] <= k:
            j += 1
        speeds.append([round(k, 1), full[j][3], tilts[j]])
    under100 = sum(q[2] - p[2] for p, q in zip(full, full[1:]) if p[3] < 100)
    print("andel under 100 km/t: %.0f %%" % (100 * under100 / total_km))
    print("punkter:", len(pts))
    return {"totalKm": total_km, "points": pts, "stations": stations, "measures": measures,
            "profile": profile, "speeds": speeds, "shareUnder100": round(under100 / total_km, 3)}, scale


def main():
    base_files = ["garder_ways.json", "dovre_ways.json"]
    today, scale = build(load_graph(base_files))
    print("--- med nytt dobbeltspor til Hamar")
    hamar, _ = build(load_graph(base_files, planned=["hamar_new_ways.json"]), scale)
    out = {"source": "© OpenStreetMap-bidragsytere (ODbL). Fartsgrenser fra OSM-taggen maxspeed, ikke offisiell linjehastighet."}
    out.update(today)
    out["hamar"] = hamar
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "route.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print("->", OUT / "route.json")


if __name__ == "__main__":
    main()
