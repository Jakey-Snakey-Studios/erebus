"""Extract Freedoom (BSD-3) data from freedoom1.wad into web-ready files.

python tools/wad_extract.py <freedoom1.wad> <out_dir> E1M1 [E1M2 ...]

Writes, under out_dir:
  tex/<NAME>.png     composite wall textures used by the listed maps (+ SKY1)
  flat/<NAME>.png    floor/ceiling flats used by the listed maps
  spr/<LUMP>.png     sprites for the families in SPRITES, plus spr/offsets.json
  maps/<MAP>.json    vertexes, linedefs, sidedefs, sectors, things
  snd/<NAME>.wav     the sound effects listed in SOUNDS (converted later to ogg)
"""
import json, os, struct, sys, wave
from PIL import Image

SPRITES = ["SHT2", "SGN2", "POSS", "SPOS", "TROO", "SARG", "HEAD", "SKUL", "BOSS", "BAL1", "BAL2", "BAL7",
           "MISL", "PLSS", "PLSE", "PUFF", "BLUD", "SHTG", "SHTF", "CHGG", "CHGF", "MISG",
           "MISF", "PLSG", "PLSF", "PISG", "PISF", "SHOT", "MGUN", "LAUN", "PLAS", "STIM",
           "MEDI", "BAR1", "BEXP", "TFOG", "IFOG", "CYBR", "SHEL", "CLIP", "ROCK", "CELL",
           "COLU", "TLMP", "TLP2", "CAND", "ELEC", "POL1", "POL5", "POB1", "SMIT", "COL1",
           "FCAN", "CEYE", "PLAY", "SPID", "BSPI", "APLS", "APBX", "MANF", "FATT", "SKEL",
           "PAIN", "CPOS", "BOS2", "VILE", "FATB"]
SOUNDS = None  # None = every DS* lump


def read_wad(path):
    data = open(path, "rb").read()
    ident, n, off = struct.unpack_from("<4sii", data, 0)
    lumps = []
    for i in range(n):
        lo, ls, name = struct.unpack_from("<ii8s", data, off + i * 16)
        lumps.append((name.rstrip(b"\0").decode("ascii", "replace").upper(), data[lo:lo + ls]))
    return lumps


def between(lumps, start_names, end_names):
    out, inside = {}, False
    for name, d in lumps:
        if name in start_names:
            inside = True
            continue
        if name in end_names:
            inside = False
            continue
        if inside and d:
            out[name] = d
    return out


def picture(d, pal):
    w, h, lo, to = struct.unpack_from("<hhhh", d, 0)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for x in range(w):
        p = struct.unpack_from("<I", d, 8 + x * 4)[0]
        top = -1
        while p < len(d) and d[p] != 0xFF:
            delta, ln = d[p], d[p + 1]
            top = delta if delta > top else top + delta  # tall patches
            for i in range(ln):
                y = top + i
                if 0 <= y < h:
                    r, g, b = pal[d[p + 3 + i]]
                    px[x, y] = (r, g, b, 255)
            p += ln + 4
    return img, lo, to


def main():
    wad, out = sys.argv[1], sys.argv[2]
    maps = [m.upper() for m in sys.argv[3:]]
    lumps = read_wad(wad)
    byname = {}
    for n, d in lumps:
        byname.setdefault(n, d)
    pal = [tuple(byname["PLAYPAL"][i * 3:i * 3 + 3]) for i in range(256)]
    for sub in ("tex", "flat", "spr", "maps", "snd"):
        os.makedirs(os.path.join(out, sub), exist_ok=True)

    # maps
    used_tex, used_flat = {"SKY1"}, set()
    for m in maps:
        idx = next(i for i, (n, _) in enumerate(lumps) if n == m)
        L = {n: d for n, d in lumps[idx + 1: idx + 11]}
        v = [list(struct.unpack_from("<hh", L["VERTEXES"], i)) for i in range(0, len(L["VERTEXES"]), 4)]
        ld = [list(struct.unpack_from("<hhhhhhh", L["LINEDEFS"], i)) for i in range(0, len(L["LINEDEFS"]), 14)]
        sd = []
        for i in range(0, len(L["SIDEDEFS"]), 30):
            xo, yo, up, lo_, mid, sec = struct.unpack_from("<hh8s8s8sh", L["SIDEDEFS"], i)
            t = [s.rstrip(b"\0").decode().upper() for s in (up, lo_, mid)]
            used_tex.update(x for x in t if x != "-")
            sd.append([xo, yo, t[0], t[1], t[2], sec])
        se = []
        for i in range(0, len(L["SECTORS"]), 26):
            fh, ch, ft, ct, light, spec, tag = struct.unpack_from("<hh8s8shhh", L["SECTORS"], i)
            ft, ct = ft.rstrip(b"\0").decode().upper(), ct.rstrip(b"\0").decode().upper()
            used_flat.update((ft, ct))
            se.append([fh, ch, ft, ct, light, spec, tag])
        th = [list(struct.unpack_from("<hhhhh", L["THINGS"], i)) for i in range(0, len(L["THINGS"]), 10)]
        json.dump({"v": v, "l": ld, "s": sd, "sec": se, "t": th},
                  open(os.path.join(out, "maps", m + ".json"), "w"), separators=(",", ":"))

    # composite textures
    pn = byname["PNAMES"]
    pnames = [pn[4 + i * 8: 12 + i * 8].rstrip(b"\0").decode().upper() for i in range(struct.unpack_from("<i", pn, 0)[0])]
    patches = between(lumps, {"P_START", "PP_START", "P1_START", "P2_START"}, {"P_END", "PP_END", "P1_END", "P2_END"})
    pcache = {}
    texinfo = {}
    for tl in ("TEXTURE1", "TEXTURE2"):
        if tl not in byname:
            continue
        d = byname[tl]
        n = struct.unpack_from("<i", d, 0)[0]
        for k in range(n):
            o = struct.unpack_from("<i", d, 4 + k * 4)[0]
            name = d[o:o + 8].rstrip(b"\0").decode().upper()
            w, h = struct.unpack_from("<hh", d, o + 12)
            pc = struct.unpack_from("<h", d, o + 20)[0]
            texinfo[name] = (w, h)
            if name not in used_tex:
                continue
            img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            for j in range(pc):
                ox, oy, pi = struct.unpack_from("<hhh", d, o + 22 + j * 10)
                pname = pnames[pi]
                if pname not in pcache:
                    src = patches.get(pname) or byname.get(pname)
                    pcache[pname] = picture(src, pal)[0] if src else None
                if pcache[pname]:
                    img.alpha_composite(pcache[pname], (0, 0)) if False else img.paste(pcache[pname], (ox, oy), pcache[pname])
            img.save(os.path.join(out, "tex", name + ".png"))
    json.dump({k: texinfo[k] for k in used_tex if k in texinfo}, open(os.path.join(out, "tex", "sizes.json"), "w"))

    flats = between(lumps, {"F_START", "FF_START"}, {"F_END", "FF_END"})
    for pre, n in (("NUKAGE", 3), ("FWATER", 4), ("LAVA", 4), ("BLOOD", 3), ("SLIME0", 8)):
        if any(f.startswith(pre) for f in used_flat):
            used_flat.update(f"{pre}{i}" for i in range(1, n + 1))
    for name in used_flat:
        d = flats.get(name)
        if not d or len(d) < 4096:
            continue
        img = Image.new("RGB", (64, 64))
        img.putdata([pal[b] for b in d[:4096]])
        img.save(os.path.join(out, "flat", name + ".png"))

    sprites = between(lumps, {"S_START", "SS_START"}, {"S_END", "SS_END"})
    offs = {}
    for name, d in sprites.items():
        if name[:4] not in SPRITES:
            continue
        img, lo, to = picture(d, pal)
        img.save(os.path.join(out, "spr", name + ".png"))
        offs[name] = [img.width, img.height, lo, to]
    json.dump(offs, open(os.path.join(out, "spr", "offsets.json"), "w"), separators=(",", ":"))

    for name, d in lumps:
        if not name.startswith("DS") or len(d) < 8:
            continue
        fmt, rate, cnt = struct.unpack_from("<HHI", d, 0)
        if fmt != 3:
            continue
        samples = d[8 + 16: 8 + cnt - 16]
        with wave.open(os.path.join(out, "snd", name + ".wav"), "wb") as w:
            w.setnchannels(1); w.setsampwidth(1); w.setframerate(rate); w.writeframes(samples)
    print("maps", maps, "tex", len(used_tex), "flats", len(used_flat), "sprites", len(offs))


if __name__ == "__main__":
    main()
