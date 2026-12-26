"""Step 2: turn what the museums and Wikidata say into one list of famous works in one shape.

What counts as famous: articles in several Wikipedia languages, or a highlight named by the museum itself,
or a print or drawing by an artist known in 40 languages or more.
Used by choose.py
"""
import collections, json, re, urllib.parse
from net import CACHE, get

KIND_OF = {"Q11060274": "Print", "Q93184": "Drawing", "Q184296": "Tapestry and textile", "Q28823": "Tapestry and textile", "Q125191": "Photograph", "Q18761202": "Watercolor",
           "Q429785": "Print", "Q22669139": "Fresco", "Q18219090": "Print", "Q15123870": "Print", "Q18218093": "Print"}
GENRES = [(r"self-portrait", "Self-portrait"), (r"portrait", "Portrait"), (r"landscape|veduta", "Landscape"), (r"cityscape|city view|townscape", "City view"), (r"marine|seascape|maritime", "Sea"),
          (r"still life|flower|vanitas|floral", "Still life"), (r"^nude|nude$|nude art", "Nude"), (r"myth", "Myth"), (r"religious|christian|sacred|madonna|icon|marian|biblical|altarpiece|annunciation|nativity|crucifixion|adoration", "Religious"),
          (r"history|battle|historical|military", "History"), (r"genre (art|painting|scene)|^genre$|domestic|tronie|merry company", "Everyday life"), (r"animal|equestrian|bird", "Animals"),
          (r"allegor", "Allegory"), (r"interior", "Interior"), (r"abstract", "Abstract"), (r"ukiyo|bijin", "Floating world")]
STYLES = {"early netherlandish painting": "Early Netherlandish", "dutch golden age painting": "Dutch Golden Age", "impressionist painting": "Impressionism", "renaissance art": "Renaissance", "italian renaissance painting": "Italian Renaissance", "italian renaissance": "Italian Renaissance", "baroque painting": "Baroque", "flemish baroque painting": "Flemish Baroque",
          "high renaissance": "High Renaissance", "ukiyo-e": "Ukiyo-e", "academic art": "Academic art", "peredvizhniki": "Peredvizhniki", "pre-raphaelite brotherhood": "Pre-Raphaelites", "pre-raphaelitism": "Pre-Raphaelites", "expressionist painting": "Expressionism", "gothic art": "Gothic", "gothic painting": "Gothic", "international gothic": "International Gothic", "danish golden age": "Danish Golden Age", "realism": "Realism", "french realism": "Realism", "italian baroque painting": "Baroque", "romantic painting": "Romanticism", "german romanticism": "Romanticism", "neoclassical painting": "Neoclassicism", "post-impressionism": "Post-Impressionism",
          "neo-impressionism": "Neo-Impressionism", "pointillism": "Neo-Impressionism", "dutch and flemish renaissance painting": "Northern Renaissance", "international gothic art in italy": "International Gothic", "quattrocento": "Early Renaissance", "trecento": "Proto-Renaissance", "abstract art": "Abstract art", "catalan modernism": "Modernisme", "northern renaissance": "Northern Renaissance"}
# Names that say which museum is meant, and the place where the notes do not
MUSEUMS = {"National Gallery": "National Gallery, London", "Nationalmuseum": "Nationalmuseum, Stockholm", "Gemäldegalerie": "Gemäldegalerie, Berlin", "Museum of Fine Arts": "Museum of Fine Arts, Budapest", "Museum of Fine Arts Boston": "Museum of Fine Arts, Boston",
           "collection du musée Gustave-Moreau": "Musée Gustave Moreau", "Jean Walter-Paul Guillaume Collection": "Musée de l'Orangerie", "Condé Museum": "Condé Museum, Chantilly", "Musée National d'Art Moderne": "Centre Pompidou", "National Museum of Art, Architecture and Design": "National Museum, Oslo", "Museo del Prado": "Prado Museum",
           "Tate Britain": "Tate", "Bavarian State Painting Collections": "Alte and Neue Pinakothek, Munich", "Staatliche Kunstsammlungen Dresden": "Dresden State Art Collections", "Musée des Beaux-Arts de la ville de Paris": "Petit Palais"}
CITIES = {"Bibliothèque nationale de France": "Paris, France", "National Gallery of Umbria": "Perugia, Italy", "Naples National Archaeological Museum": "Naples, Italy", "Museo Correr": "Venice, Italy", "Musée Gustave Moreau": "Paris, France", "Fondazione Magnani-Rocca": "Mamiano di Traversetolo, Italy", "Musée d'art moderne de Paris": "Paris, France",
          "Regional Museum of Messina": "Messina, Italy", "National Library of Wales": "Aberystwyth, Wales", "Musée Granet": "Aix-en-Provence, France", "Tate": "London, England", "Centre Pompidou": "Paris, France", "Musée de l'Orangerie": "Paris, France", "Petit Palais": "Paris, France", "Dumbarton Oaks": "Washington, D.C., United States"}
CITIES |= {"Alte and Neue Pinakothek, Munich": "Munich, Germany", "Dresden State Art Collections": "Dresden, Germany", "Pushkin Museum of Fine Arts": "Moscow, Russia", "Royal Collection": "Royal residences, United Kingdom", "Vatican Museums": "Vatican City", "Pinacoteca Vaticana": "Vatican City", "Sistine Chapel": "Vatican City",
           "St. Peter's Basilica": "Vatican City", "The Frick Collection": "New York City, United States", "Whitney Museum of American Art": "New York City, United States", "Hispanic Society of America": "New York City, United States", "National Galleries Scotland": "Edinburgh, Scotland", "Condé Museum, Chantilly": "Chantilly, France", "Indianapolis Museum of Art": "Indianapolis, United States",
           "Finnish National Gallery": "Helsinki, Finland", "National Museum, Oslo": "Oslo, Norway", "Sorolla Museum": "Madrid, Spain", "Royal Palace of Madrid": "Madrid, Spain", "El Escorial": "San Lorenzo de El Escorial, Spain", "Galleria nazionale di Parma": "Parma, Italy", "Accademia Carrara": "Bergamo, Italy", "National Gallery of Ireland": "Dublin, Ireland",
           "Harvard Art Museums": "Cambridge, Massachusetts, United States", "Ny Carlsberg Glyptotek": "Copenhagen, Denmark", "Belvedere": "Vienna, Austria", "Musée de l'Histoire de France": "Versailles, France", "Courtauld Gallery": "London, England", "Courtauld Institute of Art": "London, England", "Apsley House": "London, England", "Imperial War Museum London": "London, England",
           "Fitzwilliam Museum": "Cambridge, England", "Museum Ingres Bourdelle": "Montauban, France", "Beaux-Arts de Paris": "Paris, France", "Art Gallery of South Australia": "Adelaide, Australia", "Amgueddfa Cymru – Museum Wales": "Cardiff, Wales", "Smithsonian American Art Museum": "Washington, D.C., United States", "White House": "Washington, D.C., United States",
           "Museo Soumaya": "Mexico City, Mexico", "Hungarian National Gallery": "Budapest, Hungary", "Museo Civico di Sansepolcro": "Sansepolcro, Italy", "The Palace Museum": "Beijing, China", "Fine Arts Museums of San Francisco": "San Francisco, United States", "Kelvingrove Art Gallery and Museum": "Glasgow, Scotland", "Israel Museum": "Jerusalem"}


def tidy(town):
    """Only a place name, never the rest of the sentence it came from."""
    town = re.split(r",? (?:founded|formerly|including|dedicated|with|for|spread|now|and precursor|the former|former|located|a division)\b", town)[0]
    town = re.sub(r"^the (?=Vatican)|^.* in (?=[A-Z])|, (?=UK$)", lambda m: ", " if m[0] == ", " else "", town).replace(". ", ", ").strip(" .,").replace("the Netherlands", "Netherlands")
    return re.sub(r",? (?:central|northern|southern) Italy$", ", Italy", town) if re.match(r"[A-ZÀ-Ž]", town) and len(town) < 60 else ""


GONE = r"degenerate|Sedelmeyer|Kunstbezit|F.hrermuseum|Orleans Collection|Kaiser-Friedrich|Altes Museum$|Museum der bildenden K.nste \(former"
UNKNOWN = {"Q4233718", "Q24238356"}
UMBRELLA = r"(?i)\b(collection|inventory|corpus|catalog|google art|bequest|heritage|foundation|trust|king|queen|duke|pinakothek? \(|recuperation|database|society|fund)\b"
METERS = {"Q174728": 1, "Q11573": 100, "Q174789": 0.1, "Q218593": 2.54, "Q3710": 30.48}


def things():
    return json.loads((CACHE / "things.json").read_text(encoding="utf-8"))


def current(statements):
    now = [s for s in statements if not s["ended"]]
    return [s for s in now if s["best"]] or now


def when(statement):
    v, circa = statement["v"], "P1480" in statement["q"]
    year = int(re.match(r"[+-]\d+", v["time"])[0])
    if v["precision"] >= 9:
        return ("c. " if circa else "") + (str(year) if year > 0 else f"{-year} BC"), [year, year]
    if v["precision"] == 8:
        return f"{year // 10 * 10}s", [year // 10 * 10, year // 10 * 10 + 9]
    if v["precision"] == 7 and year > 0:
        c = (year - 1) // 100 + 1
        return f"{c}{'st' if c % 10 == 1 and c != 11 else 'nd' if c % 10 == 2 and c != 12 else 'rd' if c % 10 == 3 and c != 13 else 'th'} century", [(c - 1) * 100, c * 100 - 1]
    return "", [None, None]


def up(text):
    return text[:1].upper() + text[1:]


def life(person):
    """"Dutch painter (1632-1675)" becomes "Dutch painter, 1632-1675"."""
    note = person["note"].split(";")[0]
    m = re.match(r"(.*?)\s*\(([^)]*\d[^)]*)\)", note)
    if m:
        return up(f"{m[1]}, {m[2]}")
    year = lambda p: next((re.sub(r"^\+0*", "", s["v"]["time"])[:4] for s in person["claims"].get(p, []) if isinstance(s["v"], dict) and s["v"].get("precision", 0) >= 9 and s["v"]["time"][0] == "+"), "")
    dates = f"{year('P569')}–{year('P570')}"
    return up(note) + (f", {dates}" if len(dates) > 7 and not re.search(r"\d{4}", note) else "")


def kind(types, medium):
    m = medium.lower()
    fixed = next((KIND_OF[t] for t in types if t in KIND_OF), None)
    if fixed and fixed != "Fresco":
        return fixed
    for pattern, name in ((r"fresco", "Fresco"), (r"\boil\b", "Oil painting"), (r"pastel", "Pastel"), (r"watercolou?r|gouache", "Watercolor"), (r"tempera|egg", "Tempera"), (r"\bink\b|silk", "Ink painting"), (r"chalk|charcoal|pencil|graphite|crayon", "Drawing")):
        if re.search(pattern, m):
            return name
    return fixed or "Painting"


def world():
    T, works = things(), [json.loads(l) for l in open(CACHE / "famous.jsonl", encoding="utf-8")]
    named = lambda q: T.get(q, {}).get("label", "")
    held = collections.Counter(s["v"] for w in works for s in current(w["claims"].get("P195", [])))
    # A department stands for its museum
    def museum_of(q):
        for _ in range(3):
            whole = next((s["v"] for s in T.get(q, {}).get("claims", {}).get("P361", []) if s["v"] in T and held[s["v"]]), None)
            if not whole or not re.search(r"(?i)department|collection|room|gallery of|wing|cabinet", named(q)):
                break
            q = whole
        return "Q19675" if "Louvre" in named(q) and "Lens" not in named(q) and "Abu" not in named(q) else q
    lost = collections.Counter()
    # A web address counts as the museum's own page when several works of that museum use the same site
    host = lambda url: re.sub(r"^(https?://)?(www\.)?", "", url).split("/")[0]
    sites = collections.Counter((museum_of(o["v"]), host(s["v"])) for w in works for o in current(w["claims"].get("P195", [])) for s in w["claims"].get("P973", []) if isinstance(s["v"], str))
    for w in works:
        c = w["claims"]
        if len(w["wikis"]) < 3 or not (c.get("P18") and w["label"]):
            lost["few articles"] += 1; continue
        owners = list(dict.fromkeys(museum_of(s["v"]) for s in current(c.get("P195", []))))
        places = {museum_of(s["v"]) for s in current(c.get("P276", []))} | {p["v"] for s in current(c.get("P276", [])) for p in T.get(s["v"], {}).get("claims", {}).get("P361", [])}
        owners = [q for q in owners if named(q) and not re.search(GONE, named(q))]
        if not owners:
            lost["no museum"] += 1; continue
        museum = max(owners, key=lambda q: (q in places, not re.search(UMBRELLA, named(q)), held[q] + (1000 if q == "Q19675" else 0)))
        if museum == "Q19675" and "P9394" not in c and not any("Louvre" in named(s["v"]) for s in c.get("P276", [])):
            lost["left the Louvre"] += 1; continue  # sold, returned or never there: the Louvre's own catalog does not list it
        if re.search(UMBRELLA, named(museum)) and museum not in places and held[museum] < 5:
            lost["private or unclear"] += 1; continue
        makers = [s for s in c.get("P170", []) if isinstance(s["v"], str)]
        maker = next((s for s in makers if s["best"]), makers[0] if makers else None)
        person = T.get(maker["v"]) if maker and maker["v"] not in UNKNOWN else None
        doubt = {"P5102": "Attributed to ", "P1773": "Attributed to ", "P1774": "Workshop of ", "P1775": "Follower of ", "P1777": "Manner of "}
        artist = person["label"] if person and person["label"] else "Unknown artist"
        by = next((doubt[q] for q in maker["q"] if q in doubt), "") + artist if person else artist
        date, years = when(c["P571"][0]) if c.get("P571") and isinstance(c["P571"][0]["v"], dict) else ("", [None, None])
        paint = [named(s["v"]) for s in c.get("P186", []) if "P518" not in s["q"]]; ground = [named(s["v"]) for s in c.get("P186", []) if "P518" in s["q"]]
        if not ground:
            ground = [p for p in paint if re.search(r"canvas|panel|wood|paper|copper|silk|board|linen|parchment|vellum|plaster", p)]; paint = [p for p in paint if p not in ground]
        paint = [re.sub(r" paint$", "", p) for p in paint if p]
        paint, ground = ([m for m in dict.fromkeys(l) if m and "transfer" not in m] for l in (paint, ground))
        if any(m != "panel" and re.search(r"panel|wood", m) for m in ground): ground = [m for m in ground if m not in ("panel", "wood")]
        if "canvas" in ground and "panel" in ground: ground = ["canvas"]  # moved from one to the other
        medium = up(" and ".join(paint) + (" on " if paint and ground else "") + " and ".join(g for g in dict.fromkeys(ground) if g))
        size = [round(float(s[0]["v"]["amount"]) * METERS[s[0]["v"]["unit"]], 1) if (s := c.get(p)) and isinstance(s[0]["v"], dict) and s[0]["v"].get("unit") in METERS else None for p in ("P2048", "P2049")]
        genres = list(dict.fromkeys(g for s in c.get("P136", []) for pattern, g in GENRES if re.search(pattern, named(s["v"]).lower())))
        if "Self-portrait" in genres and "Portrait" in genres: genres.remove("Portrait")
        styles = [s["v"] for s in c.get("P135", [])] or [s["v"] for s in (person or {"claims": {}})["claims"].get("P135", [])][:2]
        where = T[museum]
        city = re.search(r"\b(?:in|at|of) ((?:the )?[A-Z][^;(]*)", where["note"])
        louvre = c.get("P9394")
        site = next((s["v"] for s in c.get("P973", []) if isinstance(s["v"], str) and s["v"].startswith("http") and sites[museum, host(s["v"])] >= 4 and not re.search(r"twitter|x\.com|facebook|wiki|youtube|instagram|artuk|google|rkd|issuu", s["v"])), "")
        article = "https://en.wikipedia.org/wiki/" + urllib.parse.quote(w["page"].replace(" ", "_")) if w["page"] else ""
        name = MUSEUMS.get(where["label"], where["label"]); town = CITIES.get(name) or tidy(city[1] if city else "")
        yield {"id": w["id"], "title": up(w["label"]), "artist": artist, "by": by, "life": life(person) if person else "", "date": date, "years": years, "medium": medium,
               "kind": kind([s["v"] for s in c["P31"]], medium), "genres": genres, "styles": list(dict.fromkeys(STYLES.get(named(q).lower(), up(named(q))) for q in styles if named(q))),
               "museum": name, "city": re.sub(r",? U\.?S\.?A?\.?$", ", United States", town), "place": "", "sizes": size, "cm": max([s for s in size if s] or [80]),
               "fame": len(w["wikis"]), "known": len(person["wikis"]) if person else 0, "page": w["page"], "artistPage": person["page"] if person else "", "text": "", "file": c["P18"][0]["v"], "free": any(s["v"] == "Q19652" for s in c.get("P6216", [])) or (years[1] or 9999) < 1900,
               "url": f"https://collections.louvre.fr/ark:/53355/cl{louvre[0]['v'].removeprefix('cl')}" if louvre and museum == "Q19675" else site or article or f"https://www.wikidata.org/wiki/{w['id']}", "chicago": (c.get("P4610") or [{}])[0].get("v", "")}
    print("left out:", dict(lost))


def title_genres(title):
    t = title.lower()
    return ["Self-portrait"] if "self-portrait" in t else ["Portrait"] if "portrait" in t else ["Still life"] if "still life" in t else ["Landscape"] if "landscape" in t else []


def famous_artists(least=40):
    """Name -> how many Wikipedia languages know the artist."""
    return {t["label"].lower(): t for t in things().values() if len(t["wikis"]) >= least and re.search(r"(?i)paint|artist|print|engrav|photograph|draw|draft|sculpt|illustrat|draughts", t["note"])}


ALIASES = {"hilaire germain edgar degas": "edgar degas", "francisco josé de goya y lucientes": "francisco goya", "katsushika hokusai": "katsushika hokusai", "utagawa hiroshige": "hiroshige", "kitagawa utamaro": "kitagawa utamaro",
           "rembrandt van rijn": "rembrandt", "joseph mallord william turner": "j. m. w. turner", "honoré-victorin daumier": "honoré daumier", "paul cezanne": "paul cézanne", "jean-eugène-auguste atget": "eugène atget"}


def chicago(taken):
    known = famous_artists()
    for line in open(CACHE / "works.jsonl", encoding="utf-8"):
        w = json.loads(line)
        name = (w["artist_title"] or "").lower()
        person = known.get(ALIASES.get(name, name)) or known.get(name)
        if str(w["id"]) in taken or not w.get("title") or not w.get("image_id") or not (w["is_boosted"] or (person and w["artwork_type_title"] in ("Print", "Drawing and Watercolor", "Painting", "Photograph"))):
            continue
        yield {"id": w["id"], "title": w["title"], "artist": person["label"] if person else w["artist_title"] or "Unknown artist", "fame": 6 if w["is_boosted"] else 1, "known": len(person["wikis"]) if person else 0,
               "highlight": w["is_boosted"], "lqip": (w.get("thumbnail") or {}).get("lqip"), "wide": (w.get("thumbnail") or {}).get("width") or 843, "image": w["image_id"], "artistPage": person["page"] if person else "", "type": w["artwork_type_title"]}


FLAT = {"Painting", "Drawing", "Print", "Photograph", "Textile", "Carpet", "Portrait Miniature", "Calligraphy", "Manuscript"}


def cleveland(taken):
    known = famous_artists(1)
    for skip in (0, 100, 200):
        for w in get("https://openaccess-api.clevelandart.org/api/artworks/", 2, cc0=1, has_image=1, highlight=1, limit=100, skip=skip)["data"]:
            linked = " ".join((w.get("external_resources") or {}).get("wikidata") or [])
            if w["type"] not in FLAT or any(q in taken for q in re.findall(r"Q\d+", linked)):
                continue
            first = (w["creators"] or [{}])[0]; person = known.get((first.get("name_in_original_language") or first.get("description") or "").split(" (")[0].lower())
            name = (first.get("description") or "").split(" (")[0]; lived = re.search(r"\(([^)]*)\)", first.get("description") or "")
            size = next(iter(((w.get("dimensions") or {}) or {"": {}}).values()), {}) or {}
            medium = up(w["technique"] or "")
            yield {"id": f"cma{w['id']}", "title": w["title"], "artist": person["label"] if person else name or "Unknown artist", "by": name or "Unknown artist", "life": up(lived[1]) if lived else "", "date": w["creation_date"] or "",
                   "years": [w["creation_date_earliest"], w["creation_date_latest"]], "medium": medium, "kind": {"Textile": "Tapestry and textile", "Carpet": "Tapestry and textile", "Drawing": "Drawing", "Print": "Print", "Photograph": "Photograph"}.get(w["type"]) or kind([], medium),
                   "genres": title_genres(w["title"]), "styles": [], "museum": "Cleveland Museum of Art", "city": "Cleveland, Ohio, United States", "place": (w["culture"] or [""])[0].split(",")[0], "sizes": [round(size[k] * 100, 1) if size.get(k) else None for k in ("height", "width")],
                   "cm": max([size[k] * 100 for k in ("height", "width") if size.get(k)] or [60]), "fame": 6, "highlight": True, "known": len(person["wikis"]) if person else 0, "page": "", "artistPage": person["page"] if person else "",
                   "text": w["description"] or "", "url": w["url"], "small": w["images"]["web"]["url"], "large": w["images"]["web"]["url"]}
