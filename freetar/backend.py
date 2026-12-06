import hashlib
import json
import logging
import re
import threading
import waitress
import sys
import os
from pathlib import Path
from flask import Flask, jsonify, render_template, request
from flask_caching import Cache
from flask_minify import Minify

level = logging.DEBUG if os.getenv("DEBUG") == "1" else logging.INFO
logging.getLogger("urllib3").setLevel(logging.INFO)
logging.basicConfig(
    level=level,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)


from freetar.ug import Search, ug_tab
from freetar.utils import get_version, FreetarError

FREETAR_CACHING = os.environ.get("FREETAR_CACHING", "ram")
CACHE_TIMEOUT = int(os.environ.get("FREETAR_CACHE_TIMEOUT", 0))
CACHE_THRESHOLD = int(os.environ.get("FREETAR_CACHE_THRESHOLD", 100000))
CACHE_DIR = os.environ.get("FREETAR_CACHE_DIR", "/tmp")

if FREETAR_CACHING == "off":
    logger.info("Disabling caching")
    cache_config = {'CACHE_TYPE': 'NullCache'}
elif FREETAR_CACHING == "ram":
    logger.info("Enabling memory caching")
    cache_config = {
        'CACHE_TYPE': 'SimpleCache',
        "CACHE_DEFAULT_TIMEOUT": CACHE_TIMEOUT,
        "CACHE_THRESHOLD": CACHE_THRESHOLD,
    }
elif FREETAR_CACHING == "disk":
    Path(CACHE_DIR).mkdir(parents=True, exist_ok=True)
    logger.info(f"Enabling disk caching ({CACHE_DIR})")
    cache_config = {
        'CACHE_TYPE': 'FileSystemCache',
        "CACHE_DIR": CACHE_DIR,
        "CACHE_DEFAULT_TIMEOUT": CACHE_TIMEOUT,
        "CACHE_THRESHOLD": CACHE_THRESHOLD,
    }
else:
    logger.error(f"Invalid FREETAR_CACHING value: {FREETAR_CACHING}")
    sys.exit(1)

app = Flask(__name__)
cache = Cache(config=cache_config)
cache.init_app(app)
Minify(app=app, html=True, js=True, cssless=True)


@app.context_processor
def export_variables():
    return {
        'version': get_version(),
    }


_STATIC_REF = re.compile(rb"""((?:src|href)=["']?)(/static/[^"'\s>?]+)(?=["'\s>])""")
_static_v = None


def static_version():
    """Short hash of everything under static/, so changed files get new URLs."""
    global _static_v
    if _static_v is None or app.debug:
        h = hashlib.sha1()
        root = Path(app.static_folder)
        for f in sorted(root.rglob("*")):
            if f.is_file():
                h.update(f.relative_to(root).as_posix().encode())
                h.update(f.read_bytes())
        _static_v = h.hexdigest()[:10]
    return _static_v


@app.after_request
def version_static_urls(resp):
    # done on the way out, so pages already stored in the cache get it too
    if resp.mimetype == "text/html" and not resp.direct_passthrough:
        v = b"?v=" + static_version().encode()
        resp.set_data(_STATIC_REF.sub(lambda m: m.group(1) + m.group(2) + v, resp.get_data()))
    return resp


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/search")
@cache.cached(query_string=True)
def search():
    search_term = request.args.get("search_term")
    try:
        page = int(request.args.get("page", 1))
    except ValueError:
        return render_template('error.html',
                               error="Invalid page requested. Not a number.")
    search_results = None
    if search_term:
        search_results = Search(search_term, page)
    return render_template("index.html",
                           search_term=search_term,
                           title=f"TabStash - Search: {search_term}",
                           search_results=search_results)


@app.route("/tab/<artist>/<song>")
@cache.cached()
def show_tab(artist: str, song: str):
    tab = ug_tab(f"{artist}/{song}")
    return render_template("tab.html",
                           tab=tab,
                           title=f"{tab.artist_name} - {tab.song_name}")


@app.route("/tab/<tabid>")
@cache.cached()
def show_tab2(tabid: int):
    tab = ug_tab(tabid)
    return render_template("tab.html",
                           tab=tab,
                           title=f"{tab.artist_name} - {tab.song_name}")


FAV_DIR = Path(os.environ.get("FREETAR_DATA_DIR", "/data"))
FAV_FILE = FAV_DIR / "favorites.json"
FAV_MAX_BYTES = 1_000_000
fav_lock = threading.Lock()


def _fav_response(data, status=200):
    resp = jsonify(data)
    resp.status_code = status
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _read_favs():
    try:
        data = json.loads(FAV_FILE.read_text())
    except FileNotFoundError:
        return {}
    if not isinstance(data, dict):
        raise ValueError("favorites file is not a JSON object")
    return data


def _write_favs(favs):
    FAV_DIR.mkdir(parents=True, exist_ok=True)
    tmp = FAV_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(favs, indent=1, sort_keys=True))
    os.replace(tmp, FAV_FILE)


def _valid_favs(data):
    return (isinstance(data, dict)
            and len(data) <= 5000
            and all(isinstance(k, str) and isinstance(v, dict) for k, v in data.items()))


@app.route("/api/favorites", methods=["GET", "PUT", "POST", "DELETE"])
def favorites_api():
    if (request.content_length or 0) > FAV_MAX_BYTES:
        return _fav_response({"error": "payload too large"}, 413)
    try:
        with fav_lock:
            if request.method == "GET":
                return _fav_response(_read_favs())
            if request.method == "PUT":
                favs = request.get_json(silent=True)
                if not _valid_favs(favs):
                    return _fav_response({"error": "expected an object of favorites"}, 400)
            elif request.method == "POST":
                item = request.get_json(silent=True)
                if not isinstance(item, dict) or not isinstance(item.get("tab_url"), str):
                    return _fav_response({"error": "expected a favorite with tab_url"}, 400)
                favs = _read_favs()
                favs[item["tab_url"]] = item
            else:
                favs = _read_favs()
                favs.pop(request.args.get("url", ""), None)
            _write_favs(favs)
            return _fav_response({"ok": True, "count": len(favs)})
    except Exception:
        logger.exception("favorites API failed")
        return _fav_response({"error": "server error"}, 500)


@app.route("/about")
def show_about():
    return render_template('about.html')


@app.errorhandler(403)
@app.errorhandler(500)
@app.errorhandler(FreetarError)
def internal_error(error):
    logger.exception("Exception occured")
    search_term = request.args.get("search_term")
    return render_template('error.html',
                           search_term=search_term,
                           error=error)


def main():
    host = os.getenv('FREETAR_HOST', '0.0.0.0')
    port = os.getenv('FREETAR_PORT', 22000)
    if __name__ == '__main__':
        app.run(debug=True,
                host=host,
                port=port)
    else:
        threads = int(os.environ.get("THREADS", "4"))
        logger.info(f"Running freetar {get_version()} backend on {host}:{port} with {threads} threads")
        waitress.serve(app, listen=f"{host}:{port}",
                       threads=threads,
                       channel_timeout=30)


if __name__ == '__main__':
    main()
