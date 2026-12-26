"""Step 4: write what the site reads: works.json (facts, for the rooms and the search) and texts.json (the longer texts).

A label carries, in this order: the museum's own text, the Wikipedia article about the work, the museum's or
Wikipedia's text about the artist, or how such a piece is made, going by its recorded materials.
"""
import html, json, re, textwrap
from concurrent.futures import ProcessPoolExecutor
from candidates import title_genres
from choose import ART, SKIP, oklab
from net import CACHE, batches, get
import numpy as np
from PIL import Image

CHICAGO, WIKI = "https://api.artic.edu/api/v1/", "https://en.wikipedia.org/w/api.php"

# The first pattern found in a work's technique and materials wins, so the more telling ones come first.
MADE = [
    (r"cyanotype", "A cyanotype is a photograph made with iron salts instead of silver. Sunlight turns the coated paper a deep Prussian blue, and plain water fixes the picture."),
    (r"daguerreotype", "A daguerreotype is a photograph on a polished, silver-coated copper plate. Each one is unique, because there is no negative to print from."),
    (r"photogravure", "A photogravure is a photograph etched into a copper plate and printed in ink, which gives it soft, deep tones."),
    (r"albumen|gelatin silver", "The picture was printed by light, through a negative, onto paper coated with light-sensitive silver salts."),
    (r"relief etching|zincograph|zinc", "Everything around the drawing was cut or eaten away from a metal plate. The raised lines that remained could be inked and printed cheaply, in large numbers."),
    (r"wire foundation", "The shapes were worked by needle over a wire frame, loop by loop, with no woven cloth underneath."),
    (r"^textile.*(quilt|pieced)", "It was pieced together from many separate cuts of cloth, so the pattern is built from their colors and edges."),
    (r"^textile.*(tapestry)", "In tapestry the picture is the cloth itself. Each color of weft is woven back and forth only where the design needs it."),
    (r"^textile.*(jacquard)", "This was woven on a loom with a Jacquard attachment, where a chain of punched cards lifts the threads and so stores the pattern."),
    (r"^textile.*(embroider)", "The design was stitched by needle onto cloth that was already woven, so the threads sit slightly raised on its surface."),
    (r"^textile.*(velvet)", "Velvet is woven with an extra set of threads that stand up as a short, dense pile. The pile catches the light and deepens the color."),
    (r"^textile.*((copper|engraved).*plate|plate.printed)", "The cloth was printed from an engraved metal plate. Plates could hold far finer lines than carved wooden blocks, and much larger patterns."),
    (r"^textile.*(roller.printed)", "The cloth was printed by engraved metal rollers, which repeated a pattern without a break and far faster than printing by hand."),
    (r"^textile.*(block.printed)", "The pattern was printed by hand with carved wooden blocks, usually one block for each color, pressed onto the cloth again and again."),
    (r"^textile.*(ikat|warp.dyed|resist)", "Parts of the threads or cloth were protected from the dye, so the pattern appears where the color could not reach."),
    (r"^textile.*(coverlet|double cloth)", "A coverlet is a woven bed cover. The pattern comes from the crossing of its colored threads, not from printing or stitching."),
    (r"^textile.*(knotted)", "The surface is made of short tufts of yarn, knotted by hand around the threads of the ground weave, row after row."),
    (r"^textile.*(damask|brocad|satin|twill|lampas|compound|supplementary)", "The pattern is woven in. Threads pass over and under each other in different orders, so parts of the design reflect the light differently."),
    (r"^textile", "The cloth was woven by crossing two sets of threads, the warp held tight on the loom and the weft passed through it."),
    (r"wood(block|cut)|wood engraving", "The design was carved into a block of wood. Whatever was left standing took the ink and was pressed onto paper."),
    (r"lithograph", "A lithograph is drawn with greasy crayon or ink on stone. Printing ink sticks to the drawing and is repelled by the wet stone around it."),
    (r"etching|drypoint|engraving|aquatint|mezzotint", "The picture was cut or bitten into a metal plate. Ink held in the sunken lines was pressed into damp paper, often in several copies."),
    (r"handscroll", "A handscroll is not hung up. It is unrolled on a table from right to left, an arm's length at a time, so the picture unfolds like a journey."),
    (r"hanging scroll", "A hanging scroll is painted on silk or paper and mounted so that it can be rolled up. It was put on the wall for a season or an occasion, then stored away."),
    (r"screen", "A folding screen is furniture as well as a painting. Its panels divided a room, and stood in a zigzag that gave the picture depth."),
    (r"collage|valentine|cut paper|\blace\b", "It was put together from separate pieces of paper and other materials, glued in layers onto a sheet."),
    (r"on ivory\b(?!.*(paper|card|board))", "Miniatures were often painted in watercolor on thin sheets of ivory, whose glow shows through as the light of the skin."),
    (r"pastel|chalk|charcoal|graphite|crayon", "It was drawn with a dry stick of color that leaves its powder in the grain of the paper, so it can be smudged into soft tones."),
    (r"\boil\b", "Oil paint dries slowly. Painters could blend it for hours, correct it, and build up thin transparent layers that let light through."),
    (r"pigments?\b.*(cotton|cloth)|distemper", "The colors are ground minerals bound with a little glue, brushed onto prepared cloth."),
    (r"tempera", "Tempera is pigment bound with egg or glue. It dries within minutes, so colors are laid in small strokes side by side."),
    (r"opaque|gouache|bodycolor", "Opaque watercolor, or gouache, covers what is under it. That makes for flat, bright fields of color with crisp edges."),
    (r"watercolor", "Watercolor is thin enough for the paper to shine through, so the brightest lights are simply paper left bare."),
    (r"\binks?\b", "Ink cannot be erased. Every line shows the speed and pressure of the hand that made it."),
]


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


def plain(text):
    """English paragraphs without markup."""
    parts = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", p)).strip() for p in re.split(r"</p>|<br\s*/?>|\n\n", html.unescape(text or ""))]
    return [p for p in parts if len(re.findall(r"[a-zA-Z]", p)) > len(p) / 2]


def shorten(paragraphs, limit=750):
    """Whole sentences, up to about `limit` characters."""
    out, left = [], limit
    for p in paragraphs:
        keep = ""
        for sentence in re.split(r"(?<=[a-z0-9)”\"’][.!?])\s+(?=[A-Z“\"])|(?<=[.!?][”\"])\s+(?=[A-Z“\"])", p):
            if len(sentence) > left and (keep or out):
                return "\n".join(out + [keep] if keep else out)
            keep = f"{keep} {sentence}".strip()
            left -= len(sentence)
        out.append(keep)
        if left < 120:
            break
    return "\n".join(out)


def maker(display, artist):
    """Splits "Claude Monet (French, 1840-1926)" into a name and a life. Anything less simple is kept whole."""
    if artist == "Unknown artist" and not re.search(r"\d|(?i:by |after |attributed)", display or ""):
        return artist, ""  # only a place or a people, which the label lists separately
    lines = [l.strip() for l in (display or "").split("\n") if l.strip()]
    one = re.fullmatch(r"([^()]+?)\s*\(([^()]+)\)", lines[0]) if len(lines) == 1 else None
    if one:
        return one[1], one[2]
    if len(lines) == 2 and "(" not in lines[0] + lines[1] and not re.match(r"(?i)(or|and|after|published|printed|written)\b", lines[1]):
        return lines[0], lines[1]
    return " ".join(lines) or artist, ""


def unspoken(text):
    """Drops the first brackets of an article: pronunciation and dates, which the label shows already."""
    text = re.sub(r"\s*\([^()]*\[[^()]*\)", "", text)
    start = text.find("(")
    if not 0 <= start < 120:
        return text
    depth = 0
    for i in range(start, len(text)):
        depth += {"(": 1, ")": -1}.get(text[i], 0)
        if not depth and not re.search(r"[\d:]", text[start:i]):
            return text
        if not depth:
            return re.sub(r"\s+([,.])", r"\1", text[:start].rstrip() + text[i + 1:])
    return text


def wikipedia(titles, limit):
    """Article title -> (first sentences, address)."""
    found = {}
    for group in batches(sorted(titles), 20):
        reply = get(WIKI, 0, action="query", format="json", prop="extracts|info", inprop="url", exintro=1, explaintext=1, exlimit=20, titles="|".join(group))["query"]
        for p in reply["pages"].values():
            text = shorten(plain(unspoken(p.get("extract") or "").replace("\n", "\n\n")), limit)
            if len(text) > 60:
                found[p["title"]] = (text, p["fullurl"])
    return found


def chicago(ids):
    out = {}
    for group in batches(ids, 100):
        page = get(CHICAGO + "artworks", limit=100, ids=",".join(map(str, group)), fields="id,artist_id,artist_display,date_display,medium_display,description,short_description,place_of_origin,dimensions,dimensions_detail,artwork_type_title,classification_title,style_title,date_start,date_end")
        out.update({r["id"]: r for r in page["data"]})
    return out


CHICAGO_KIND = {"Textile": "Tapestry and textile", "Print": "Print", "Photograph": "Photograph", "Drawing and Watercolor": "Drawing"}


def from_chicago(w, r):
    by, life = maker(r["artist_display"], w["artist"])
    medium = (r["medium_display"] or "").split("\n")[0]; kind = CHICAGO_KIND.get(r["artwork_type_title"])
    if kind == "Drawing" and re.match(r"(?i)[^,;]*(watercolor|gouache)", medium): kind = "Watercolor"
    if not kind: kind = "Oil painting" if re.search(r"(?i)\boil\b", medium) else "Tempera" if "empera" in medium else "Watercolor" if "atercolor" in medium else "Ink painting" if re.search(r"(?i)\bink\b", medium) else "Painting"
    style = r["style_title"] or ""
    size = [max(d["width"] or 0, d["height"] or 0) for d in r["dimensions_detail"] or [] if d.get("width") and d.get("height")]
    return {**w, "by": by, "life": life, "date": r["date_display"] or "", "years": [r["date_start"], r["date_end"]], "medium": medium, "kind": kind, "genres": title_genres(w["title"]),
            "styles": [style] if style and style[0].isupper() and "culture" not in style and "entury" not in style else [], "museum": "Art Institute of Chicago", "city": "Chicago, Illinois, United States", "place": r["place_of_origin"] or "",
            "size": (r["dimensions"] or "").split(";")[0].split("\n")[0].strip(), "cm": size[0] if size else 40, "text": r["description"] or r["short_description"] or "", "url": f"https://www.artic.edu/artworks/{w['id']}"}


# One artist, one name, however each museum writes it. Cultures are not artists.
SAME = {"Michelangelo Buonarroti": "Michelangelo", "Rembrandt van Rijn": "Rembrandt", "Francisco de Goya": "Francisco Goya", "Pieter Bruegel": "Pieter Bruegel the Elder", "Jean Honoré Fragonard": "Jean-Honoré Fragonard", "Paul Cezanne": "Paul Cézanne",
        "Jean Antoine Watteau": "Jean-Antoine Watteau", "Jean-Etienne Liotard": "Jean-Étienne Liotard", "Sir Joshua Reynolds": "Joshua Reynolds", "Sir Thomas Lawrence": "Thomas Lawrence", "Jean Baptiste Camille Corot": "Jean-Baptiste Camille Corot",
        "Perugino": "Pietro Perugino", "Jean Siméon Chardin": "Jean-Baptiste-Siméon Chardin", "Joseph Mallord William Turner": "J. M. W. Turner", "Vasily Kandinsky": "Wassily Kandinsky", "Édouard Jean Vuillard": "Édouard Vuillard", "George Wesley Bellows": "George Bellows",
        "Fra Bartolommeo": "Fra Bartolomeo", "Spanish": "Unknown artist", "Islamic": "Unknown artist", "Chimú": "Unknown artist", "Teotihuacan": "Unknown artist"}


def one_name(w):
    name = SAME.get(w["artist"], w["artist"])
    return {**w, "artist": name, "by": name if w["by"] == w["artist"] and name != "Unknown artist" else w["by"]}


def inches(sizes):
    h, w = sizes
    return f"{h:g} × {w:g} cm ({h / 2.54:.1f} × {w / 2.54:.1f} in.)" if h and w else ""


if __name__ == "__main__":
    works = [w for w in json.loads((CACHE / "chosen.json").read_text(encoding="utf-8")) if str(w["id"]) not in SKIP and (ART / "l" / f"{w['id']}.webp").exists() and (ART / "t" / f"{w['id']}.webp").exists()]
    rows = chicago([w["id"] for w in works if "lqip" in w])
    works = [from_chicago(w, rows[w["id"]]) if "lqip" in w else {**w, "size": inches(w["sizes"])} for w in works]
    works = [one_name(w) for w in works]
    about = wikipedia({w["page"] for w in works if w.get("page") and not w["text"]}, 700)
    artists = wikipedia({w["artistPage"] for w in works if w["artistPage"]}, 520)
    facts, texts, count = [], {}, {}
    with ProcessPoolExecutor(6) as pool:
        colors = dict(zip([w["id"] for w in works], pool.map(palette, [ART / "t" / f"{w['id']}.webp" for w in works], chunksize=50)))
    for w in sorted(works, key=lambda w: (-w["fame"], -w["known"])):
        own = plain(w["text"]); materials = f"{'textile' if 'textile' in w['kind'] else ''} {w['medium']} {w['kind']}".lower().strip()
        made = next((text for pattern, text in MADE if re.search(pattern, materials)), None)
        if own: text = {"about": shorten(own), "source": "work"}
        elif w.get("page") in about: text = dict(zip(("about", "link"), about[w["page"]]), source="work")
        elif w["artistPage"] in artists: text = dict(zip(("about", "link"), artists[w["artistPage"]]), source="wiki")
        else: text = {"about": made, "source": "made"} if made else {}
        source = text.get("source", "none") + (" (Wikipedia)" if "link" in text else ""); count[source] = count.get(source, 0) + 1
        if w.get("credit"): text["photo"] = w["credit"]
        if text: texts[w["id"]] = text
        with Image.open(ART / "l" / f"{w['id']}.webp") as img: ratio = round(img.width / img.height, 3)
        facts.append({"id": w["id"], "title": w["title"], "artist": w["artist"], "by": w["by"], "life": w["life"], "date": w["date"], "years": w["years"] if None not in w["years"] else [None, None], "place": w["place"],
                      "medium": textwrap.shorten(w["medium"], 130, placeholder="..."), "size": w["size"], "kind": w["kind"], "genres": w["genres"], "styles": w["styles"], "museum": w["museum"], "city": w["city"], "url": w["url"],
                      "fame": w["fame"], "ratio": ratio, "cm": round(min(w["cm"], 900)), "colors": colors[w["id"]]})
    for name, data in (("works", facts), ("texts", texts)):
        (ART / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    keep = {str(w["id"]) for w in facts}
    for old in [*(ART / "l").glob("*.webp"), *(ART / "t").glob("*.webp")]:
        if old.stem not in keep: old.unlink()  # not chosen any more; git keeps the earlier collection
    print(len(facts), "works;", count)
