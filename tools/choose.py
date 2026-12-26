"""Step 3: choose about 3,000 of the famous works so that they cover the colors well, then download and measure them.

The best known works are always in. The rest are taken color by color, the most famous match first.
Pictures come from Wikimedia Commons and the museums, a few at a time with pauses. Reruns continue where they stopped.
Output: public/art/l (800 px), public/art/t (256 px), tools/cache/chosen.json, then details.py writes the data files.
Usage: python tools/choose.py --look (colors of every candidate), --pick (choose), or nothing (download the chosen)
"""
import base64, collections, hashlib, html, io, json, re, shutil, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from candidates import chicago, cleveland, up, world
from net import CACHE, batches, fetch, get
from pathlib import Path

HERE = Path(__file__).parent
ART = HERE.parent / "public" / "art"
SMALL = CACHE / "looked"
TOTAL, SURE, PER_ARTIST = 3000, 1100, 40
# Looked at and left out: mostly blank sheets, ruined photographs, calibration cards in frame, and similar.
SKIP = set(map(str, json.loads((HERE / "skip.json").read_text())))


def oklab(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lms = np.cbrt(c @ np.array([[0.4122214708, 0.2119034982, 0.0883024619],
                                [0.5363325363, 0.6806995451, 0.2817188376],
                                [0.0514459929, 0.1073969566, 0.6299787005]]))
    return lms @ np.array([[0.2104542553, 1.9779984951, 0.0259040371],
                           [0.7936177850, -2.4285922050, 0.7827717662],
                           [-0.0040720468, 0.4505937099, -0.8086757660]])


def commons(files):
    """Size and license of each file, from Wikimedia Commons. Answers are kept, so a new choice asks only about new files."""
    kept = CACHE / "licenses.json"; out = json.loads(kept.read_text(encoding="utf-8")) if kept.exists() else {}
    files = [f for f in files if f not in out and f.replace("_", " ") not in out]
    for group in batches(files):
        reply = get("https://commons.wikimedia.org/w/api.php", 0, action="query", format="json", prop="imageinfo", titles="|".join("File:" + f for f in group),
                    iiprop="url|size|mime|extmetadata", iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist", iiurlwidth=250)["query"]
        names = {n["to"]: n["from"] for n in reply.get("normalized", [])}
        for p in reply["pages"].values():
            if p.get("imageinfo"):
                i = p["imageinfo"][0]; name = names.get(p["title"], p["title"])[5:]
                said = lambda k: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", str(i.get("extmetadata", {}).get(k, {}).get("value", ""))))).strip()
                out[name] = {"w": i["width"], "h": i["height"], "license": said("LicenseShortName"), "terms": said("LicenseUrl"), "photographer": said("Artist"), "page": i["descriptionurl"]}
    kept.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    return out


def thumbnail(name, width=960):
    """Where Commons keeps a file follows from its name, so choosing needs no questions."""
    name = up(name.replace(" ", "_")); code = hashlib.md5(name.encode()).hexdigest(); quoted = urllib.parse.quote(name)
    last = f"lossy-page1-{width}px-{quoted}.jpg" if re.search(r"(?i)\.tiff?$", name) else f"{width}px-{quoted}" + (".png" if name.lower().endswith(".svg") else "")
    return f"https://upload.wikimedia.org/wikipedia/commons/thumb/{code[0]}/{code[:2]}/{quoted}/{last}"


def candidates():
    famous = sorted((w for w in world() if str(w["id"]) not in SKIP and w["fame"] >= 4), key=lambda w: -w["fame"])
    free = [{**w, "small": thumbnail(w["file"])} for w in famous if w["free"]]
    # The highlights, and for rare colors anything by world-famous artists
    more = [w for w in [*cleveland({w["id"] for w in famous}), *(w for w in chicago({w["chicago"] for w in famous}) if w.get("highlight") or w["known"] >= 30)] if str(w["id"]) not in SKIP]
    print(len(famous), "in the world,", len(free), "of them free to use,", len(more), "more from Chicago and Cleveland", flush=True)
    return free + more


def look(works):
    SMALL.mkdir(parents=True, exist_ok=True)
    todo = [w for w in works if "small" in w and not (SMALL / f"{w['id']}.webp").exists()]
    print(len(todo), "pictures to fetch", flush=True)
    def one(w):
        try:
            img = Image.open(io.BytesIO(fetch(w["small"], 0))).convert("RGB"); img.thumbnail((800, 800), Image.LANCZOS); img.save(SMALL / f"{w['id']}.webp", quality=74, method=5)
        except OSError as error:
            print("no picture", w["id"], error, flush=True)
    with ThreadPoolExecutor(2) as pool:
        for n, _ in enumerate(pool.map(one, todo)):
            if n % 500 == 0: print(n, flush=True)


def pixels(w, side=9):
    try:
        img = Image.open(SMALL / f"{w['id']}.webp") if "small" in w else Image.open(io.BytesIO(base64.b64decode(w["lqip"].split(",", 1)[1])))
        return oklab(np.array(img.convert("RGB").resize((side, side), Image.BOX)).reshape(-1, 3))
    except (OSError, AttributeError, TypeError):
        return None


# The dabs of the paint field, from hexAt() in src/paintbox.js
PAINTS = """
ffc7c6 ffc9bb fecbb0 ffcd9d fecf7f f2d76e dcdf76 c4e686 aaec9b 8ef1b2 73f3cb 5ef3e2 55f1f9 88e8ff a6e1fe b7ddfd c2d9fd ccd5fd d6d1fd e2ccfe f4c3ff
fec1f0 ffc4df fec7d2 ede6e6 fb8c8d fa9075 f5965e ec9e4a dea63c ccaf3b b7b846 9dc05a 81c672 60ca8b 3acca4 16ccbc 11c9d1 17c5e5 3ac0f6 62b9ff 82b2ff
9aaaff b0a2ff c59af6 d794e6 e68fd3 f18bbd f88aa5 b6afaf d16064 d1644a cc6b2c c17409 b17f0e a1870a 8f8f0a 759724 559d45 26a261 09a17e 169e92 179ca2
0199b3 0d96c5 2790d9 5388df 717fdf 8977d9 9e70ce af6abe bd64ab c76195 ce5f7d 7f7878 9c353c 9c3920 934302 864f04 7a5604 6f5c02 626208 4e6806 2a6f18
03703f 046e55 0b6c64 0f6b6f 0c697a 066788 08629b 2b5aaa 4953aa 5f4ca5 70459b 7f3f8d 8a3a7c 933668 993453 4c4646 680417 621602 562502 4e2c01 473104
403504 383804 2c3c02 0f4101 014122 014030 033f39 073d40 033c48 023b50 03385c 033076 262976 382271 451c69 51155d 5a0f4f 61083e 66042c 1e1919
""".split()


def pick(works):
    works = [w for w in works if (p := pixels(w)) is not None and not w.__setitem__("_p", p)]
    fame = np.array([w["fame"] + min(w["known"], 150) / 25 for w in works])
    order = np.argsort(-fame)
    chosen, by_artist, titles = {}, collections.Counter(), set()
    def take(i):
        w = works[i]; name = (w["artist"], re.sub(r"\W", "", w["title"].lower()))
        most = 24 if "lqip" in w and not w.get("highlight") else PER_ARTIST
        if i in chosen or (w["artist"] != "Unknown artist" and by_artist[w["artist"]] >= most) or (name in titles and "lqip" in w):
            return False
        chosen[i] = 1; by_artist[w["artist"]] += 1; titles.add(name); return True
    for i in order:
        if len(chosen) >= SURE: break
        take(i)
    for i, w in enumerate(works):
        if w.get("highlight"): take(i)
    # The same rule as likeness() in src/match.js, at its usual strictness
    flat = np.concatenate([w["_p"] for w in works]).astype(np.float32); strong = np.hypot(flat[:, 1], flat[:, 2]); reach = 0.17 - 0.6 * 0.12
    scores = []
    for paint in PAINTS:
        L, a, b = oklab([int(paint[k:k + 2], 16) for k in (0, 2, 4)]).astype(np.float32)
        vivid = float(np.hypot(a, b)); paler = strong - vivid
        turned = np.maximum(0, (flat[:, 1] - a) ** 2 + (flat[:, 2] - b) ** 2 - paler ** 2)
        near = np.exp(-(0.8 * (flat[:, 0] - L) ** 2 + np.where(paler < 0, 1, 0.5) * paler ** 2 + 5 * turned) / reach ** 2)
        if vivid >= 0.03: near *= np.clip((strong / vivid - 0.3) / 0.4, 0, 1)
        scores.append(near.reshape(len(works), -1).mean(1) * (1 + min(1.2, vivid / 0.1)))
    # Rarest paints first: each gets its most famous matches until it has enough of them
    ENOUGH, PER_PAINT = 0.15, 24
    for score in sorted(scores, key=lambda s: (s > ENOUGH).sum()):
        good = np.where(score > ENOUGH)[0]; have = sum(1 for i in good if i in chosen)
        for i in good[np.argsort(-fame[good])]:
            if have >= PER_PAINT: break
            have += take(i)
        # Still too few: the nearest there are. The museum's tiny previews are blurred, so they look grayer than the works.
        for i in np.argsort(-score * (1 + fame / 60))[:400]:
            if have >= PER_PAINT or score[i] < 0.02: break
            have += take(i)
    print(len(chosen), "after the paints")
    for i in order:
        if len(chosen) >= TOTAL: break
        if works[i]["fame"] >= 4: take(i)
    # Commons has the last word on what is free to use, and knows the real sizes
    out = [works[i] for i in chosen]; info = commons([w["file"] for w in out if "file" in w]); kept = []
    for w in out:
        if "file" in w:
            i = info.get(w["file"].replace("_", " ")) or info.get(w["file"])
            shared = i and re.fullmatch(r"CC BY(-SA)? \d\.\d.*", i["license"]) and i["photographer"] and i["terms"]  # photo may be used with credit
            if not i or not (shared or re.search(r"(?i)public domain|cc0|^pd|no restrictions", i["license"])) or min(i["w"], i["h"]) < 400 or not 0.28 < i["w"] / i["h"] < 3.6:
                print("left out:", w["title"], i and (i["license"], i["w"], i["h"])); continue
            if shared: w["credit"] = {"name": i["photographer"][:80], "license": i["license"], "terms": i["terms"], "page": i["page"]}
        kept.append(w)
    out = kept
    print(len(works), "candidates,", len(out), "chosen; from", len({w.get("museum", "Chicago") for w in out}), "museums; least articles", collections.Counter(min(w["fame"], 10) for w in out))
    return [{k: v for k, v in w.items() if k != "_p"} for w in out]


def save(w):
    big, small = ART / "l" / f"{w['id']}.webp", ART / "t" / f"{w['id']}.webp"
    if big.exists() and small.exists():
        return True
    try:
        source = SMALL / f"{w['id']}.webp"
        if source.exists() and "small" in w:
            shutil.copyfile(source, big); img = Image.open(big); img.thumbnail((256, 256), Image.LANCZOS); img.save(small, quality=68, method=5)
            return True
        url = w.get("large") or f"https://www.artic.edu/iiif/2/{w['image']}/full/{min(843, w['wide'])},/0/default.jpg"
        img = Image.open(io.BytesIO(fetch(url, 0.8))).convert("RGB")
    except (OSError, Image.DecompressionBombError) as error:
        print("skipped", w["id"], error, flush=True); return False
    if min(img.size) < 330:
        print("too small", w["id"], img.size, flush=True); return False
    for path, side, quality in ((big, 800, 74), (small, 256, 68)):
        copy = img.copy(); copy.thumbnail((side, side), Image.LANCZOS); copy.save(path, quality=quality, method=5)
    return True


if __name__ == "__main__":
    Image.MAX_IMAGE_PIXELS = 400_000_000
    saved = CACHE / "chosen.json"
    if "--look" in sys.argv:
        works = candidates(); (CACHE / "candidates.json").write_text(json.dumps(works, ensure_ascii=False), encoding="utf-8"); look(works)
    elif "--pick" in sys.argv:
        saved.write_text(json.dumps(pick([w for w in json.loads((CACHE / "candidates.json").read_text(encoding="utf-8")) if str(w["id"]) not in SKIP]), ensure_ascii=False), encoding="utf-8")
    else:
        chosen = json.loads(saved.read_text(encoding="utf-8"))
        with ThreadPoolExecutor(2) as pool:
            done = 0
            for n, ok in enumerate(pool.map(save, chosen)):
                done += ok
                if n % 200 == 0: print(n, "of", len(chosen), flush=True)
        print("done:", done, "of", len(chosen))
