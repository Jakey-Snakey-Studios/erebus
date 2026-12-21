"""Pack extracted Freedoom sprites into one atlas per family and convert sounds to ogg.

python tools/pack.py <extract_dir> <assets_dir>
"""
import glob, json, os, shutil, subprocess, sys
from PIL import Image

FAMILIES = ["SHT2", "SGN2", "POSS", "SPOS", "TROO", "SARG", "SKUL", "HEAD", "BOSS", "BAL1", "BAL7", "MISL", "PLSS", "PLSE",
            "PUFF", "BLUD", "SHTG", "SHTF", "CHGG", "CHGF", "MISG", "MISF", "PLSG", "PLSF", "PISG", "PISF",
            "SHOT", "MGUN", "LAUN", "PLAS", "STIM", "MEDI", "BAR1", "BEXP", "TFOG", "IFOG", "SHEL", "CLIP",
            "ROCK", "CELL", "COLU", "TLMP", "TLP2", "CAND", "ELEC", "POL1", "POL5", "POB1", "SMIT", "COL1",
            "FCAN", "CEYE", "APLS", "APBX"]


def main():
    src, dst = sys.argv[1], sys.argv[2]
    offs = json.load(open(os.path.join(src, "spr", "offsets.json")))
    os.makedirs(os.path.join(dst, "spr"), exist_ok=True)
    index = {}
    for fam in FAMILIES:
        names = sorted(n for n in offs if n.startswith(fam))
        if not names:
            continue
        ims = [(n, Image.open(os.path.join(src, "spr", n + ".png"))) for n in names]
        # shelf pack into a width of up to 1024
        W = min(1024, max(256, sum(i.width + 2 for _, i in ims)))
        x = y = rowh = 0
        rects = {}
        for n, im in ims:
            if x + im.width > W:
                x, y, rowh = 0, y + rowh + 2, 0
            rects[n] = [x, y, im.width, im.height, offs[n][2], offs[n][3]]
            x += im.width + 2
            rowh = max(rowh, im.height)
        H = y + rowh
        sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for n, im in ims:
            r = rects[n]
            sheet.paste(im, (r[0], r[1]))
        sheet.save(os.path.join(dst, "spr", fam + ".png"), optimize=True)
        index[fam] = {"w": W, "h": H, "f": rects}
    json.dump(index, open(os.path.join(dst, "spr", "index.json"), "w"), separators=(",", ":"))
    for sub in ("tex", "flat", "maps"):
        shutil.copytree(os.path.join(src, sub), os.path.join(dst, sub), dirs_exist_ok=True)
    os.makedirs(os.path.join(dst, "snd"), exist_ok=True)
    for w in glob.glob(os.path.join(src, "snd", "*.wav")):
        out = os.path.join(dst, "snd", os.path.basename(w)[:-4].lower() + ".ogg")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", w, "-ar", "22050", "-c:a", "libvorbis", "-q:a", "4", out], check=True)
    print("families", len(index))


if __name__ == "__main__":
    main()
