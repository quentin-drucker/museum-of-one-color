"""Step 2: choose works that cover the whole range of colors, download them once, and measure their real palettes.

Downloads one picture at a time with a pause, as the museum asks. Finished pictures are skipped, so it can be rerun.
Output: public/art/l (800 px), public/art/t (256 px), public/art/works.json
Usage: python tools/curate.py --pick   (choose, about a minute), then python tools/curate.py   (download and measure)
"""
import base64, collections, io, json, math, pathlib, sys, textwrap, time, urllib.request
import numpy as np
from PIL import Image

HERE = pathlib.Path(__file__).parent
ART = HERE.parent / "public" / "art"
PER_COLOR = 9
# Looked at and left out: mostly blank sheets, ruined photographs, calibration cards in frame, and similar.
SKIP = set(json.loads((HERE / "skip.json").read_text())) if (HERE / "skip.json").exists() else set()


def oklab(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lms = np.cbrt(c @ np.array([[0.4122214708, 0.2119034982, 0.0883024619],
                                [0.5363325363, 0.6806995451, 0.2817188376],
                                [0.0514459929, 0.1073969566, 0.6299787005]]))
    return lms @ np.array([[0.2104542553, 1.9779984951, 0.0259040371],
                           [0.7936177850, -2.4285922050, 0.7827717662],
                           [-0.0040720468, 0.4505937099, -0.8086757660]])


def preview(work):
    data = (work.get("thumbnail") or {}).get("lqip") or ""
    try:
        return oklab(np.array(Image.open(io.BytesIO(base64.b64decode(data.split(",", 1)[1]))).convert("RGB")).reshape(-1, 3))
    except Exception:
        return None


def targets():
    for lightness in (0.15, 0.3, 0.45, 0.6, 0.75, 0.9):
        yield (lightness, 0, 0)
    for step in range(24):
        for lightness in (0.3, 0.45, 0.6, 0.75, 0.88):
            for chroma in (0.05, 0.10, 0.16):
                h = math.radians(step * 15)
                yield (lightness, chroma * math.cos(h), chroma * math.sin(h))


def pick():
    works = {}
    for line in open(HERE / "cache" / "works.jsonl", encoding="utf-8"):
        w = json.loads(line)
        if w["id"] not in SKIP and w.get("title") and w.get("image_id"):
            works[w["id"]] = w
    works = [w for w in works.values() if (p := preview(w)) is not None and not w.__setitem__("_p", p)]
    size = max(len(w["_p"]) for w in works)
    pixels = np.stack([np.resize(w["_p"], (size, 3)) for w in works])  # repeats a small preview to a common size
    bonus = np.array([(1.35 if "Painting" in w["artwork_type_title"] else 1) * (1.35 if w["is_boosted"] else 1)
                      * (0.8 if w["artwork_type_title"] in ("Textile", "Photograph") else 1) for w in works])
    weight = np.array([1, 1.8, 1.8], np.float32)  # hue counts more than lightness
    flat = pixels.reshape(-1, 3).astype(np.float32) * weight
    square = (flat ** 2).sum(1)
    chosen, by_artist = {}, collections.Counter()
    for target in targets():
        t = np.array(target, np.float32) * weight
        score = np.exp((2 * (flat @ t) - square - t @ t) / 0.0081).reshape(-1, size).mean(1) * bonus
        got, here = 0, collections.Counter()
        for i in np.argsort(-score)[:120]:
            if score[i] < 0.12 or got == PER_COLOR:
                break
            w, artist = works[i], works[i]["artist_title"]
            if w["id"] in chosen:
                got += 1
            elif here[artist] < 2 and (artist is None or by_artist[artist] < 14):
                chosen[w["id"]] = w
                by_artist[artist] += 1
                here[artist] += 1
                got += 1
    print(len(works), "works listed,", len(chosen), "chosen,", dict(collections.Counter(w["artwork_type_title"] for w in chosen.values())))
    return list(chosen.values())


def fetch(work):
    big, small = ART / "l" / f"{work['id']}.webp", ART / "t" / f"{work['id']}.webp"
    if big.exists() and small.exists():
        return True
    width = min(843, work["thumbnail"].get("width") or 843)  # the server refuses to enlarge a picture
    if width < 450:
        return False  # too small to step up to
    url = f"https://www.artic.edu/iiif/2/{work['image_id']}/full/{width},/0/default.jpg"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "art-harvest/1.0"})
        img = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=60).read())).convert("RGB")
    except OSError as error:
        print("skipped", work["id"], error, flush=True)
        return False
    finally:
        time.sleep(0.8)
    for path, side, quality in ((big, 800, 76), (small, 256, 70)):
        copy = img.copy()
        copy.thumbnail((side, side), Image.LANCZOS)
        copy.save(path, quality=quality, method=6)
    return True


def palette(path, k=7):
    """k-means in OKLab: the colors a picture is really made of, each with its share of the picture."""
    img = Image.open(path).convert("RGB")
    img.thumbnail((72, 72))
    rgb = np.array(img).reshape(-1, 3)
    lab = oklab(rgb)
    centers = [lab.mean(0)]
    for _ in range(k - 1):  # farthest-point start, so small bright areas get a color of their own
        centers.append(lab[np.min([((lab - c) ** 2).sum(1) for c in centers], 0).argmax()])
    centers = np.array(centers)
    for _ in range(12):
        near = ((lab[:, None] - centers) ** 2).sum(2).argmin(1)
        centers = np.array([lab[near == j].mean(0) if (near == j).any() else centers[j] for j in range(k)])
    out = [("%02x%02x%02x" % tuple(int(v) for v in rgb[near == j].mean(0).round()), round(float((near == j).mean()), 3)) for j in range(k) if (near == j).any()]
    return sorted((p for p in out if p[1] >= 0.01), key=lambda p: -p[1])


def record(w):
    with Image.open(ART / "l" / f"{w['id']}.webp") as img:
        ratio = round(img.width / img.height, 3)
    sizes = [max(d["width"] or 0, d["height"] or 0) for d in w.get("dimensions_detail") or [] if d.get("width") and d.get("height")]
    return {"id": w["id"], "title": w["title"], "artist": w["artist_title"] or "Unknown artist", "date": w["date_display"] or "",
            "medium": textwrap.shorten((w["medium_display"] or "").split("\n")[0], 130, placeholder="..."), "ratio": ratio, "cm": sizes[0] if sizes else 40,
            "colors": palette(ART / "t" / f"{w['id']}.webp")}


def save(kept):
    (ART / "works.json").write_text(json.dumps(kept, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    saved = HERE / "cache" / "chosen.json"
    if "--pick" in sys.argv or not saved.exists():
        chosen = pick()
        saved.write_text(json.dumps([{k: v for k, v in w.items() if k != "_p"} for w in chosen]))
    chosen = [w for w in json.loads(saved.read_text()) if w["id"] not in SKIP]
    if "--pick" not in sys.argv:
        kept = []
        for n, w in enumerate(chosen):
            if fetch(w):
                kept.append(record(w))
            if n % 50 == 0:
                print(n, "of", len(chosen), flush=True)
                save(kept)
        keep = {str(w["id"]) for w in kept}
        for old in (ART / "l").glob("*.webp"):
            if old.stem not in keep:
                old.unlink(); (ART / "t" / old.name).unlink(missing_ok=True)
        save(kept)
        print("done:", len(kept), "works")
