"""Polite requests: replies are kept in tools/cache so a rerun does not ask again, and "slow down" is obeyed."""
import hashlib, json, pathlib, threading, time, urllib.parse, urllib.request

CACHE = pathlib.Path(__file__).parent / "cache"
# Wikimedia asks automated tools to say what they are and where to reach their owner, and allows 2 downloads at a time:
# https://wikitech.wikimedia.org/wiki/Robot_policy
WIKIMEDIA = "MuseumOfOneColorBot/1.0 (https://github.com/quentin-drucker/museum-of-one-color) Python-urllib/3"


def agent(url):
    host = urllib.parse.urlsplit(url).hostname or ""
    return {"User-Agent": WIKIMEDIA if host.endswith(("wikimedia.org", "wikipedia.org", "wikidata.org")) else "art-harvest/1.0"}


pace, turn, line = 1.3, 0.0, threading.Lock()


def queue(url):
    """Requests to Wikimedia start one after another, at a pace that slows down when it says so."""
    global turn
    if agent(url)["User-Agent"] == WIKIMEDIA:
        with line:
            time.sleep(max(0, turn - time.monotonic()))
            turn = time.monotonic() + pace


def fetch(url, pause=1, tries=7):
    global pace, turn
    for attempt in range(tries):
        queue(url)
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers=agent(url)), timeout=90).read()
            time.sleep(pause)
            return data
        except OSError as error:
            if getattr(error, "code", 0) in (400, 403, 404, 410):
                raise
            wait = min(120, int((getattr(error, "headers", None) or {}).get("Retry-After") or 10 * (attempt + 1)))
            print("waiting", wait, "s:", error, flush=True)
            if getattr(error, "code", 0) == 429:
                pace = min(5, pace * 1.15); turn = max(turn, time.monotonic() + wait)
                print(f"now one request every {pace:.2f} s", flush=True)
            time.sleep(wait)
    raise SystemExit("The server stopped answering. Run this again later.")


def get(url, pause=1, **ask):
    """One JSON reply."""
    url += ("?" if ask else "") + urllib.parse.urlencode(ask)
    kept = CACHE / "replies" / (hashlib.sha1(url.encode()).hexdigest() + ".json")
    if kept.exists():
        return json.loads(kept.read_text(encoding="utf-8"))
    reply = json.loads(fetch(url, pause))
    kept.parent.mkdir(parents=True, exist_ok=True)
    kept.write_text(json.dumps(reply, ensure_ascii=False), encoding="utf-8")
    return reply


def batches(items, n=50):
    for i in range(0, len(items), n):
        yield items[i:i + n]
