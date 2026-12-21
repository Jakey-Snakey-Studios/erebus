"""Draft a rail for a Freedoom map: a walkable route from the player start to the exit, plus ambush stops.

python tools/autorail.py assets/fd/maps/E1M2.json out.json [stops=6]

Walking rules (what the camera may ride through, so nothing clips):
  - never across one-sided lines, impassable lines, or lines with a mid texture (railings, bars, grates)
  - steps up or down of at most 24 units (no ledge vaults, no drops out of windows)
  - headroom of at least 60 units, except door sectors (they open as the camera arrives)
  - lifts are avoided (they start lowered), and the route keeps 24+ units off walls
Stops go where the view from the route is widest; the last open room near the exit becomes the boss arena.
The result is a draft: stage files still get their waves, captions and hand checks.
"""
import json, math, heapq, sys
import numpy as np

src, out = sys.argv[1], sys.argv[2]
NSTOP = int(sys.argv[3]) if len(sys.argv) > 3 else 6
m = json.load(open(src)); V = m['v']; L = m['l']; S = m['s']; SEC = m['sec']; T = m['t']
G = 16
LIFT_SP = {10, 21, 62, 88, 120, 121, 122, 123}
lift_tags = {l[4] for l in L if l[3] in LIFT_SP and l[4]}
lift_sec = {i for i, s in enumerate(SEC) if s[6] in lift_tags} if len(SEC[0]) > 6 else set()
door_sec = {i for i, s in enumerate(SEC) if s[1] - s[0] <= 8}

xs = [v[0] for v in V]; ys = [v[1] for v in V]
X0, X1, Y0, Y1 = min(xs) - G, max(xs) + G, min(ys) - G, max(ys) + G
NX, NY = int((X1 - X0) // G) + 1, int((Y1 - Y0) // G) + 1
cx = lambda i: X0 + i * G + G / 2
cy = lambda j: Y0 + j * G + G / 2

# --- sector raster: cast a ray to +x from each cell centre; the first line it meets tells the side it is on
ax = np.array([V[l[0]][0] for l in L], float); ay = np.array([V[l[0]][1] for l in L], float)
bx = np.array([V[l[1]][0] for l in L], float); by = np.array([V[l[1]][1] for l in L], float)
sR = np.array([S[l[5]][5] if l[5] >= 0 else -1 for l in L]); sL = np.array([S[l[6]][5] if l[6] >= 0 else -1 for l in L])
sec = -np.ones((NY, NX), int)
xc = np.array([cx(i) for i in range(NX)])
for j in range(NY):
    y = cy(j)
    hit = ((ay <= y) & (by > y)) | ((by <= y) & (ay > y))
    idx = np.nonzero(hit)[0]
    if not len(idx): continue
    xi = ax[idx] + (y - ay[idx]) * (bx[idx] - ax[idx]) / (by[idx] - ay[idx])
    o = np.argsort(xi); xi = xi[o]; idx = idx[o]
    k = np.searchsorted(xi, xc, side='right')
    ok = k < len(xi); kk = np.where(ok, k, 0); li = idx[kk]
    cr = (bx[li] - ax[li]) * (y - ay[li]) - (by[li] - ay[li]) * (xc - ax[li])
    s = np.where(cr < 0, sR[li], sL[li])
    sec[j] = np.where(ok, s, -1)
FLOOR = np.array([s[0] for s in SEC] + [0]); CEIL = np.array([s[1] for s in SEC] + [0])
fl = np.where(sec >= 0, FLOOR[sec], 0); ce = np.where(sec >= 0, CEIL[sec], 0)
isdoor = np.vectorize(lambda s: s in door_sec)(sec); islift = np.vectorize(lambda s: s in lift_sec)(sec)
walk = (sec >= 0) & ~islift & ((ce - fl >= 60) | isdoor)

# --- lines the camera must never cross, bucketed for quick tests
def mid(sd): return sd >= 0 and S[sd][4] not in ('-', '')
block = []
for n, l in enumerate(L):
    a, b, f, sp, tag, r, lf = l
    if lf < 0 or (f & 1) or mid(r) or mid(lf): block.append((V[a][0], V[a][1], V[b][0], V[b][1]))
BK = 128; buck = {}
for k, (x1, y1, x2, y2) in enumerate(block):
    for gx in range(int((min(x1, x2) - X0) // BK) - 1, int((max(x1, x2) - X0) // BK) + 2):
        for gy in range(int((min(y1, y2) - Y0) // BK) - 1, int((max(y1, y2) - Y0) // BK) + 2):
            buck.setdefault((gx, gy), []).append(k)
def near_lines(x, y): return buck.get((int((x - X0) // BK), int((y - Y0) // BK)), [])
def dseg(px, py, s):
    x1, y1, x2, y2 = s; dx, dy = x2 - x1, y2 - y1; LL = dx * dx + dy * dy or 1
    t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / LL)); return math.hypot(px - x1 - t * dx, py - y1 - t * dy)
def crosses(p, q):
    d = lambda u, v, w: (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
    for k in set(near_lines(*p)) | set(near_lines(*q)):
        x1, y1, x2, y2 = block[k]; a, b = (x1, y1), (x2, y2)
        if d(p, q, a) * d(p, q, b) <= 0 and d(a, b, p) * d(a, b, q) <= 0: return True
    return False
clear = np.full((NY, NX), 99.0)
for j in range(NY):
    for i in range(NX):
        if walk[j, i]:
            ks = near_lines(cx(i), cy(j)); clear[j, i] = min([dseg(cx(i), cy(j), block[k]) for k in ks] + [99])
clearW = clear.copy()
# floor-step edges also count as walls for clearance (except for fade cuts)
for j in range(1, NY - 1):
    for i in range(1, NX - 1):
        if walk[j, i] and any(abs(fl[j + dj, i + di] - fl[j, i]) > 24 or not walk[j + dj, i + di] for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            clear[j, i] = min(clear[j, i], G / 2)
def cell(x, y): return int((y - Y0) // G), int((x - X0) // G)
ridable = (sec >= 0) & ((ce - fl >= 60) | isdoor)
def edge_ok(j, i, j2, i2):
    """0 = blocked, 1 = walk, 2 = only by a fade cut (a lift ride or a ledge the camera cannot take smoothly)"""
    if not (0 <= j2 < NY and 0 <= i2 < NX) or not ridable[j2, i2] or clearW[j2, i2] < 22: return 0
    if crosses((cx(i), cy(j)), (cx(i2), cy(j2))): return 0
    if islift[j2, i2] or islift[j, i]: return 2
    step = abs(fl[j2, i2] - fl[j, i])
    if step > 24 and not (isdoor[j2, i2] or isdoor[j, i]): return 2 if step <= 160 else 0
    return 1 if clear[j2, i2] >= 22 else 2

# --- start and exit
st = next(t for t in T if t[3] == 1); start = (st[0], st[1]); sang = math.radians(st[2])
ex = next(l for l in L if l[3] in (11, 52, 197, 198))
(e1x, e1y), (e2x, e2y) = V[ex[0]], V[ex[1]]
mx, my = (e1x + e2x) / 2, (e1y + e2y) / 2; nx, ny = (e2y - e1y), -(e2x - e1x); nn = math.hypot(nx, ny) or 1
goal = (mx + nx / nn * 64, my + ny / nn * 64)
def snap(p):
    j, i = cell(*p); best = None
    for r in range(0, 12):
        for dj in range(-r, r + 1):
            for di in range(-r, r + 1):
                jj, ii = j + dj, i + di
                if 0 <= jj < NY and 0 <= ii < NX and walk[jj, ii] and clear[jj, ii] >= 22:
                    dd = math.hypot(dj, di)
                    if best is None or dd < best[0]: best = (dd, jj, ii)
        if best: return best[1], best[2]
    raise SystemExit('no walkable cell near %s' % (p,))
VIA = json.loads(sys.argv[5]) if len(sys.argv) > 5 else []
s0, g0 = snap(start), snap(goal)
used = set()
def astar(s0, g0):
    """A*: prefers the middle of rooms and corridors, and avoids going back over ground already ridden"""
    pq = [(0, s0)]; came = {s0: None}; cost = {s0: 0}
    while pq:
        _, c = heapq.heappop(pq)
        if c == g0: break
        j, i = c
        for dj in (-1, 0, 1):
            for di in (-1, 0, 1):
                if not dj and not di: continue
                n2 = (j + dj, i + di); ek = edge_ok(j, i, *n2)
                if not ek: continue
                nc = cost[c] + math.hypot(di, dj) * (1 + 3 * max(0, 48 - clear[n2]) / 48 + (4 if n2 in used else 0)) + (60 if ek == 2 else 0)
                if n2 not in cost or nc < cost[n2]:
                    cost[n2] = nc; came[n2] = c; heapq.heappush(pq, (nc + math.hypot(n2[0] - g0[0], n2[1] - g0[1]), n2))
    if g0 not in came:
        far = min(came, key=lambda c: math.hypot(c[0]-g0[0], c[1]-g0[1]))
        print('NO ROUTE: reached %d cells; closest to %s at %s (%.0f units away)' % (len(came), (round(cx(g0[1])), round(cy(g0[0]))), (round(cx(far[1])), round(cy(far[0]))), G*math.hypot(far[0]-g0[0], far[1]-g0[1])))
        if len(sys.argv) > 4:
            from PIL import Image
            img = np.zeros((NY, NX, 3), np.uint8); img[walk] = (60, 60, 60); img[(sec >= 0) & ~walk] = (90, 20, 20)
            for (j, i) in came: img[j, i] = (40, 160, 40)
            img[g0] = (255, 255, 0); img[s0] = (0, 200, 255)
            Image.fromarray(img[::-1]).resize((NX*2, NY*2), 0).save(sys.argv[4])
        raise SystemExit(1)
    seg = [g0]
    while came[seg[-1]]: seg.append(came[seg[-1]])
    seg = seg[::-1]
    for c in seg:
        for dj in range(-2, 3):
            for di in range(-2, 3): used.add((c[0] + dj, c[1] + di))
    return seg
path = []; prevc = s0
for q in [snap(v) for v in VIA] + [g0]:
    seg = astar(prevc, q); path += seg if not path else seg[1:]; prevc = q
cutk = [k for k in range(1, len(path)) if edge_ok(*path[k - 1], *path[k]) == 2]
# one fade per run of cut edges: the camera reappears where walking resumes
cuts = []
for k in cutk:
    if cuts and k - cuts[-1][1] <= 2: cuts[-1][1] = k
    else: cuts.append([k, k])
cuts = [(a, min(b + 2, len(path) - 1)) for a, b in cuts]
path = [(cx(i), cy(j)) for j, i in path]
print('cuts at', [(round(path[b][0]), round(path[b][1])) for a, b in cuts])
# --- simplify: drop points while the straight line keeps to the rules
def seg_ok(a, b):
    n = max(1, int(math.dist(a, b) / 8)); pj, pi = cell(*a)
    for k in range(1, n + 1):
        x = a[0] + (b[0] - a[0]) * k / n; y = a[1] + (b[1] - a[1]) * k / n; j, i = cell(x, y)
        if (j, i) != (pj, pi):
            if not walk[j, i] or clear[j, i] < 26 or (abs(fl[j, i] - fl[pj, pi]) > 24 and not (isdoor[j, i] or isdoor[pj, pi])): return False
            pj, pi = j, i
    return not crosses(a, b)
simp = [path[0]]; k = 0
while k < len(path) - 1:
    n = min(len(path) - 1, k + 40)
    while n > k + 1 and not seg_ok(path[k], path[n]): n -= 1
    simp.append(path[n]); k = n
# --- openness along the route: raymarch the raster from eye height
def view(p, ang, half=0.75, far=1100):
    j0, i0 = cell(*p); f0 = fl[j0, i0]; eye = f0 + 46; cells = set(); total = 0
    for r in range(25):
        a = ang - half + 2 * half * r / 24; dx, dy = math.cos(a), math.sin(a)
        for d in range(24, far, 16):
            x, y = p[0] + dx * d, p[1] + dy * d; j, i = cell(x, y)
            if not (0 <= j < NY and 0 <= i < NX) or sec[j, i] < 0 or ce[j, i] - fl[j, i] < 40 or fl[j, i] > eye - 10 or ce[j, i] < eye + 6: break
            if d > 200 and walk[j, i] and abs(fl[j, i] - f0) <= 64: cells.add((j, i)); total += 1
    return total, cells
dist = [0]
for a, b in zip(path, path[1:]): dist.append(dist[-1] + math.dist(a, b))
cand = []
for k in range(0, len(path), 3):
    if dist[k] < 350 or any(a - 10 <= k <= b + 15 for a, b in cuts): continue
    best = None
    for a8 in range(16):
        ang = a8 * math.pi / 8; sc, cs = view(path[k], ang)
        if best is None or sc > best[0]: best = (sc, ang, cs)
    cand.append((best[0], k, best[1], best[2]))
total = dist[-1]; chosen = []
bossc = max([c for c in cand if dist[c[1]] > total * 0.55] or cand, key=lambda c: c[0])
for c in sorted(cand, key=lambda c: -c[0]):
    if len(chosen) >= NSTOP: break
    if abs(dist[c[1]] - dist[bossc[1]]) < 700: continue
    if all(abs(dist[c[1]] - dist[o[1]]) > 650 for o in chosen): chosen.append(c)
chosen = [c for c in chosen if c[1] < bossc[1]]; chosen.sort(key=lambda c: c[1]); chosen.append(bossc)
# --- legs: simplified points between stops
def pts_between(k0, k1):
    a, b = path[k0], path[k1]; seq = [path[k0]]; k = k0
    while k < k1:
        n = min(k1, k + 40)
        while n > k + 1 and not seg_ok(path[k], path[n]): n -= 1
        seq.append(path[n]); k = n
    return [[round(x), round(y)] for x, y in seq[1:]]
legs = []; prev = 0
for n, (sc, k, ang, cells) in enumerate(chosen):
    p = path[k]; boss = n == len(chosen) - 1
    xs_ = [cx(i) for j, i in cells] or [p[0]]; ys_ = [cy(j) for j, i in cells] or [p[1]]
    look = [round(p[0] + math.cos(ang) * 400), round(p[1] + math.sin(ang) * 400)]
    lc = [b for a, b in cuts if prev < b <= k]; leg = {}
    if lc: leg['cut'] = [round(path[lc[-1]][0]), round(path[lc[-1]][1])]; prev = lc[-1]
    leg.update({'pts': pts_between(prev, k) or [[round(p[0]), round(p[1])]], 'stop': {'look': look, 'region': [round(min(xs_)) - 32, round(min(ys_)) - 32, round(max(xs_)) + 32, round(max(ys_)) + 32], 'score': sc, 'boss': boss, 'floor': int(fl[cell(*p)])}}); legs.append(leg)
    prev = k
res = {'map': src, 'start': [round(start[0]), round(start[1])], 'startLook': [round(start[0] + math.cos(sang) * 300), round(start[1] + math.sin(sang) * 300)], 'length': round(total), 'legs': legs}
json.dump(res, open(out, 'w'), indent=1)
if len(sys.argv) > 4:
    from PIL import Image, ImageDraw
    img = np.zeros((NY, NX, 3), np.uint8); img[walk] = (60, 60, 60); img[(sec >= 0) & ~walk] = (90, 20, 20)
    im = Image.fromarray(img[::-1]).resize((NX * 2, NY * 2), 0); d = ImageDraw.Draw(im)
    P = lambda x, y: ((x - X0) / G * 2, (Y1 - y) / G * 2)
    d.line([P(*p) for p in path], fill=(40, 220, 40), width=2)
    for lg in legs:
        q = lg['pts'][-1]; c = (255, 60, 60) if lg['stop']['boss'] else (255, 220, 0)
        d.ellipse([P(*q)[0] - 5, P(*q)[1] - 5, P(*q)[0] + 5, P(*q)[1] + 5], fill=c); d.line([P(*q), P(*lg['stop']['look'])], fill=c)
    im.save(sys.argv[4])
print('route %d units, %d stops; scores %s' % (total, len(legs), [l['stop']['score'] for l in legs]))
