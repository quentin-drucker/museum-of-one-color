"""Step 1: list famous flat works around the world, from Wikidata (about 15 minutes, resumable).

Famous means articles in several Wikipedia languages. Only metadata here, no pictures.
Output: tools/cache/famous.jsonl (works) and tools/cache/things.json (the artists, museums, genres they mention)
"""
import json
from net import CACHE, batches, fetch, get
import urllib.parse

# Kind of work -> how many linked wikis it takes to be considered. Paintings are plentiful, so their bar is higher.
KINDS = {"Q3305213": 4, "Q11060274": 2, "Q93184": 2, "Q184296": 2, "Q125191": 2, "Q18761202": 2, "Q429785": 2, "Q132137": 3, "Q22669139": 3,
         "Q18219090": 2, "Q15123870": 2, "Q18218093": 2, "Q28823": 2, "Q8362": 2}
KEEP = {"P31", "P18", "P170", "P571", "P136", "P186", "P135", "P195", "P276", "P2048", "P2049", "P495", "P973", "P6216", "P9394", "P4610", "P180"}
API = "https://www.wikidata.org/w/api.php"
WORKS, THINGS = CACHE / "famous.jsonl", CACHE / "things.json"


def value(statement):
    v = statement["mainsnak"].get("datavalue", {}).get("value")
    if isinstance(v, dict):
        return v.get("id") or ({"time": v["time"], "precision": v["precision"]} if "time" in v else {"amount": v["amount"], "unit": v["unit"].split("/")[-1]} if "amount" in v else v.get("text"))
    return v


def slim(e, keep):
    claims = {}
    for p, statements in e.get("claims", {}).items():
        if p in keep:
            claims[p] = [{"v": value(s), "best": s["rank"] == "preferred", "ended": "P582" in s.get("qualifiers", {}),
                          "q": sorted(set(s.get("qualifiers", {})) & {"P1774", "P1773", "P1775", "P1777", "P1779", "P5102", "P1480", "P518"})}
                         for s in statements if s["rank"] != "deprecated" and value(s) is not None]
    labels = e.get("labels", {})
    label = next((labels[l]["value"] for l in ("en", "mul", "fr", "es", "de", "it", "nl") if l in labels), "")
    return {"id": e["id"], "label": label, "note": e.get("descriptions", {}).get("en", {}).get("value", ""), "claims": claims,
            "wikis": sorted(s for s in e.get("sitelinks", {}) if s.endswith("wiki") and s not in ("commonswiki", "specieswiki", "metawiki")),
            "page": e.get("sitelinks", {}).get("enwiki", {}).get("title", "")}


def entities(ids, keep, props="labels|descriptions|claims|sitelinks"):
    for group in batches(ids):
        ask = {"action": "wbgetentities", "format": "json", "ids": "|".join(group), "props": props, "languages": "en|mul|fr|es|de|it|nl"}
        reply = json.loads(fetch(API + "?" + urllib.parse.urlencode(ask), 1))
        yield [slim(e, keep) for e in reply["entities"].values() if "missing" not in e]


def ask_things(ids):
    """Names, notes and a few facts for many items in one question to the query service."""
    lists = {"P361": "wdt:P361", "P135": "wdt:P135"}
    query = f"""SELECT ?i ?label ?note ?n ?page (MIN(?b) AS ?born) (MIN(?d) AS ?died) {" ".join(f'(GROUP_CONCAT(DISTINCT ?{p}; separator=" ") AS ?{p}s)' for p in lists)} WHERE {{
      VALUES ?i {{ {" ".join("wd:" + i for i in ids)} }} ?i wikibase:sitelinks ?n.
      OPTIONAL {{ ?i rdfs:label ?en FILTER(LANG(?en) = "en") }} OPTIONAL {{ ?i rdfs:label ?mul FILTER(LANG(?mul) = "mul") }} OPTIONAL {{ ?i rdfs:label ?fr FILTER(LANG(?fr) = "fr") }}
      BIND(COALESCE(?en, ?mul, ?fr, "") AS ?label)
      OPTIONAL {{ ?i schema:description ?note FILTER(LANG(?note) = "en") }}
      OPTIONAL {{ ?a schema:about ?i; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?page }}
      OPTIONAL {{ ?i wdt:P569 ?b }} OPTIONAL {{ ?i wdt:P570 ?d }} {" ".join(f"OPTIONAL {{ ?i {path} ?{p} }}" for p, path in lists.items())}
    }} GROUP BY ?i ?label ?note ?n ?page"""
    out = {}
    for row in get("https://query.wikidata.org/sparql", 2, format="json", query=query)["results"]["bindings"]:
        of = lambda k: row.get(k, {}).get("value", "")
        claims = {p: [{"v": q.split("/")[-1], "best": False, "ended": False, "q": []} for q in of(p + "s").split()] for p in lists}
        for p, k in (("P569", "born"), ("P570", "died")):
            if of(k)[:1].isdigit(): claims[p] = [{"v": {"time": "+" + of(k), "precision": 9}, "best": False, "ended": False, "q": []}]
        i = of("i").split("/")[-1]
        out[i] = {"id": i, "label": of("label"), "note": of("note"), "claims": claims, "wikis": ["?"] * int(of("n") or 0), "page": of("page")}
    return out


if __name__ == "__main__":
    ids = {}
    for kind, least in KINDS.items():
        query = f"SELECT ?p ?s ?c WHERE {{ ?p wdt:P31 wd:{kind}; wdt:P18 ?i; wdt:P195 ?c; wikibase:sitelinks ?s. FILTER(?s>=2) }}"
        for row in get("https://query.wikidata.org/sparql", 3, format="json", query=query)["results"]["bindings"]:
            if int(row["s"]["value"]) >= least:
                ids[row["p"]["value"].split("/")[-1]] = 1
    done = {json.loads(l)["id"] for l in open(WORKS, encoding="utf-8")} if WORKS.exists() else set()
    todo = [i for i in ids if i not in done]
    print(len(ids), "famous works,", len(todo), "to read", flush=True)
    with open(WORKS, "a", encoding="utf-8") as f:
        for n, group in enumerate(entities(todo, KEEP)):
            f.writelines(json.dumps(e, ensure_ascii=False) + "\n" for e in group)
            if n % 20 == 0:
                print(n * 50, flush=True)
    works = [json.loads(l) for l in open(WORKS, encoding="utf-8")]
    named = {s["v"] for w in works for p in ("P31", "P170", "P136", "P186", "P135", "P195", "P276") for s in w["claims"].get(p, []) if isinstance(s["v"], str)}
    print(len(named), "artists, museums, genres and materials to read", flush=True)
    known = {}
    for group in batches(sorted(named), 220):
        known.update(ask_things(group))
        print(len(known), flush=True)
    whole = {s["v"] for t in known.values() for p in ("P361", "P135") for s in t["claims"].get(p, [])} - set(known)
    for group in batches(sorted(whole), 220):
        known.update(ask_things(group))
    THINGS.write_text(json.dumps(known, ensure_ascii=False), encoding="utf-8")
    print("done", len(works), len(known))
