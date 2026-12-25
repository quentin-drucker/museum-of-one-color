"""Step 1: list every public-domain flat work at the Art Institute of Chicago (metadata only, about 10 minutes).

The API includes a tiny blurred preview (about 5x5 pixels) with each record, which is enough to judge color
without downloading 40,000 pictures. Output: tools/cache/works.jsonl
"""
import json, pathlib, time, urllib.request

OUT = pathlib.Path(__file__).parent / "cache"
OUT.mkdir(exist_ok=True)
TYPES = ["Painting", "Miniature Painting", "Drawing and Watercolor", "Print", "Textile", "Photograph"]
FIELDS = ["id", "title", "artist_title", "date_display", "date_end", "image_id", "dimensions_detail",
          "medium_display", "artwork_type_title", "thumbnail", "is_boosted"]


def search(kind, after):
    body = {"query": {"bool": {"filter": [
        {"term": {"is_public_domain": True}}, {"exists": {"field": "image_id"}},
        {"term": {"artwork_type_title.keyword": kind}}, {"range": {"id": {"gt": after}}}]}},
        "sort": [{"id": "asc"}], "fields": FIELDS, "limit": 100}
    req = urllib.request.Request("https://api.artic.edu/api/v1/artworks/search", json.dumps(body).encode(),
                                 {"Content-Type": "application/json", "User-Agent": "art-harvest/1.0"})
    for attempt in range(5):
        try:
            return json.load(urllib.request.urlopen(req, timeout=60))["data"]
        except OSError as error:
            print("retry", kind, after, error, flush=True)
            time.sleep(10 * (attempt + 1))
    raise SystemExit("The API stopped answering. Run this again later.")


with open(OUT / "works.jsonl", "w", encoding="utf-8") as f:
    for kind in TYPES:
        after, n = 0, 0
        while rows := search(kind, after):
            for row in rows:
                f.write(json.dumps(row) + "\n")
            after, n = rows[-1]["id"], n + len(rows)
            time.sleep(1)  # the limit is 60 requests a minute
        print(kind, n, flush=True)
