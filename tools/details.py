"""Step 3: add what the label beside each picture says (a few minutes at most).

Facts and descriptions come from the Art Institute of Chicago. Where it has no text about a work, the label
introduces the artist from Wikipedia, but only if the article names the artist's birth and death years.
Failing both, it says how such a piece is made, going by its recorded materials.
Reads and rewrites public/art/works.json
"""
import hashlib, html, json, pathlib, re, time, urllib.parse, urllib.request

FILE = pathlib.Path(__file__).parent.parent / "public" / "art" / "works.json"
CACHE = pathlib.Path(__file__).parent / "cache" / "details"
CHICAGO, WIKI = "https://api.artic.edu/api/v1/", "https://en.wikipedia.org/w/api.php?"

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


def get(url):
    """One reply, kept in tools/cache so that a rerun does not ask again."""
    kept = CACHE / (hashlib.sha1(url.encode()).hexdigest() + ".json")
    if kept.exists():
        return json.loads(kept.read_text(encoding="utf-8"))
    for attempt in range(6):
        try:
            text = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "art-harvest/1.0"}), timeout=60).read().decode()
            CACHE.mkdir(parents=True, exist_ok=True)
            kept.write_text(text, encoding="utf-8")
            time.sleep(3 if url.startswith(WIKI) else 1)
            return json.loads(text)
        except OSError as error:
            wait = int((getattr(error, "headers", None) or {}).get("Retry-After") or 15 * (attempt + 1))
            print("waiting", wait, "s:", error, flush=True)
            time.sleep(wait)
    raise SystemExit("The server stopped answering. Run this again later.")


def chicago(kind, ids, fields):
    out = {}
    for i in range(0, len(ids), 100):
        page = get(f"{CHICAGO}{kind}?limit=100&fields={fields}&ids={','.join(map(str, ids[i:i + 100]))}")
        out.update({row["id"]: row for row in page["data"]})
    return out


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


def wikipedia(agents):
    """Artist id -> (text, address), for the artists whose dates agree."""
    known = {a["title"]: a for a in agents.values() if a.get("birth_date") and a.get("death_date")}
    names, found = list(known), {}
    for i in range(0, len(names), 20):
        ask = {"action": "query", "format": "json", "prop": "extracts|info", "inprop": "url", "exintro": 1, "explaintext": 1, "exlimit": 20,
               "redirects": 1, "titles": "|".join(names[i:i + 20])}
        reply = get(WIKI + urllib.parse.urlencode(ask))["query"]
        moved = {m["from"]: m["to"] for k in ("normalized", "redirects") for m in reply.get(k, [])}
        pages = {p["title"]: p for p in reply["pages"].values()}
        for name in names[i:i + 20]:
            title = name
            while title in moved and moved[title] != title:
                title = moved[title]
            text = pages.get(title, {}).get("extract") or ""
            agent = known[name]
            if str(agent["birth_date"]) in text[:600] and str(agent["death_date"]) in text[:600]:
                found[agent["id"]] = (shorten(plain(unspoken(text).replace("\n", "\n\n")), 520), pages[title]["fullurl"])
    return found


if __name__ == "__main__":
    works = json.loads(FILE.read_text(encoding="utf-8"))
    rows = chicago("artworks", [w["id"] for w in works], "id,artist_id,artist_display,description,short_description,place_of_origin,dimensions,artwork_type_title,classification_title,style_title,date_start,date_end")
    agents = chicago("agents", sorted({r["artist_id"] for r in rows.values() if r["artist_id"]}), "id,title,description,birth_date,death_date")
    wiki = wikipedia(agents)
    count = {"work": 0, "artist": 0, "wiki": 0, "made": 0, "none": 0}
    for w in works:
        r = rows[w["id"]]
        w["by"], w["life"] = maker(r["artist_display"], w["artist"])
        w["place"] = r["place_of_origin"] or ""
        w["size"] = (r["dimensions"] or "").split(";")[0].split("\n")[0].strip()
        w["kind"], w["technique"], w["style"] = r["artwork_type_title"], r["classification_title"] or "", r["style_title"] or ""
        w["years"] = [r["date_start"], r["date_end"]]
        for old in ("about", "source", "link"):
            w.pop(old, None)
        own, artist = plain(r["description"] or r["short_description"]), plain(agents.get(r["artist_id"], {}).get("description"))
        materials = " ".join(("textile" if w["kind"] == "Textile" else "", w["technique"], w["medium"])).lower().strip()
        made = next((text for pattern, text in MADE if re.search(pattern, materials)), None)
        source = "work" if own else "artist" if artist else "wiki" if r["artist_id"] in wiki else "made" if made else "none"
        count[source] += 1
        if source != "none":
            w["source"] = source
            w["about"], link = wiki[r["artist_id"]] if source == "wiki" else (made if source == "made" else shorten(own or artist), "")
            if link:
                w["link"] = link
    FILE.write_text(json.dumps(works, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(count)
