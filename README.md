<p align="center">
  <img src="freetar/static/guitar.png" width="96" alt="TabStash logo">
</p>

# TabStash

A self-hosted frontend for Ultimate Guitar chords and tabs. Search, read, transpose, and keep favorites, with no account and no ads.

TabStash is a fork of [Freetar](https://github.com/kmille/freetar) by kmille. The idea and the Ultimate Guitar scraper are theirs. Everything under [What's different](#whats-different) is mine. The original README is [here](https://github.com/kmille/freetar#readme).

> Not affiliated with Ultimate Guitar, the Freetar author, or the unrelated "Tab Stash" browser extensions.

## What's different

Modified from Freetar starting December 2026.

**Chords**
- Chord diagrams are drawn as SVG from Ultimate Guitar's own data. Barres, open and muted strings, finger numbers, and the base fret are all shown. "Show chords" uses the same drawing.
- Tap any chord in a tab to open a popup diagram. Use the arrows to step through alternate fingerings. There is no diagram while a tab is transposed.
- Transposing keeps your spelling. A flat stays a flat, a sharp stays a sharp, and plain notes follow the rest of the tab.

**Favorites**
- Favorites live on the server (`favorites.json` in the data directory), so they follow you across devices.
- A browser's first sync merges its local favorites into the server's list. After that, the server wins. Export and import still work.

**Interface**
- New stylesheet: system font, amber chords, a logo in the navbar, and a toolbar that stays pinned while you scroll a tab.
- Search results and favorites turn into cards on phones, with a proper pager and an empty state.
- Sort favorites and search results by artist or song.
- Removed the "View on Ultimate Guitar" link.

**Privacy and networking**
- Direct mode only. TabStash always fetches from Ultimate Guitar itself and never uses the maintainer's proxy (`LOCAL_MODE` is hard-coded on).
- Optional VPN setup with gluetun and Proton, see [below](#run-it-through-a-vpn-gluetun).

**Fixes**
- Autoscroll no longer restarts when you tap the speed arrows after turning it off.
- Your saved light or dark choice now beats the system theme.
- Importing favorites no longer reloads the page before the file is read.

**Housekeeping**
- Static files carry a content-hash version (`?v=...`), so a deploy shows up on every device without a hard refresh.
- A GitHub Actions workflow builds the image and publishes it to GHCR on every push to `custom-ui`.

## Run it

~~bash
mkdir -p tabstash/cache tabstash/data && cd tabstash
chown 1000:1000 cache data
~~

`docker-compose.yml`:

~~yaml
services:
  tabstash:
    image: ghcr.io/theduke427/tabstash:latest
    container_name: tabstash
    restart: unless-stopped
    ports:
      - "22000:22000"
    security_opt:
      - no-new-privileges
    cap_drop:
      - ALL
    read_only: true
    environment:
      - FREETAR_CACHING=disk
      - FREETAR_CACHE_DIR=/cache
    volumes:
      - ./cache:/cache
      - ./data:/data
~~

Run `docker compose up -d` and open `http://<host>:22000`. Back up `data/favorites.json`.

## Run it through a VPN (gluetun)

TabStash shares gluetun's network, so all its traffic leaves through the VPN. This example uses Proton with WireGuard.

~~yaml
services:
  gluetun:
    image: qmcgaw/gluetun:latest
    container_name: gluetun
    restart: unless-stopped
    cap_add:
      - NET_ADMIN
    devices:
      - /dev/net/tun:/dev/net/tun
    ports:
      - "22000:22000"
    environment:
      - VPN_SERVICE_PROVIDER=protonvpn
      - VPN_TYPE=wireguard
      - WIREGUARD_PRIVATE_KEY=${WG_PRIVATE_KEY}
      - SERVER_COUNTRIES=United States
      - FIREWALL_INPUT_PORTS=22000
      - FIREWALL_OUTBOUND_SUBNETS=192.168.1.0/24  # your LAN

  tabstash:
    image: ghcr.io/theduke427/tabstash:latest
    container_name: tabstash
    restart: unless-stopped
    network_mode: "service:gluetun"
    depends_on:
      gluetun:
        condition: service_healthy
        restart: true
    security_opt:
      - no-new-privileges
    cap_drop:
      - ALL
    read_only: true
    environment:
      - FREETAR_CACHING=disk
      - FREETAR_CACHE_DIR=/cache
    volumes:
      - ./cache:/cache
      - ./data:/data
~~

- Put your key in a `.env` file as `WG_PRIVATE_KEY`. For Proton, create a WireGuard config in your account and copy the `PrivateKey` value.
- Port 22000 is published on gluetun, because TabStash has no network of its own.
- Set `FIREWALL_OUTBOUND_SUBNETS` to your LAN range, or replies to your devices go out through the VPN and the page never loads.
- In a Proxmox LXC, pass `/dev/net/tun` through to the container first.
- Other VPN providers use different variables. See the gluetun wiki.

## Configuration

Environment variables. The `FREETAR_` prefix is unchanged from upstream.

| Variable | Default | What it does |
|---|---|---|
| `FREETAR_HOST` | `0.0.0.0` | Address to listen on |
| `FREETAR_PORT` | `22000` | Port to listen on |
| `FREETAR_CACHING` | `ram` | `ram`, `disk`, or `off` |
| `FREETAR_CACHE_DIR` | `/tmp` | Where `disk` caching writes |
| `FREETAR_CACHE_TIMEOUT` | `0` | Seconds before a cached page expires. `0` means never |
| `FREETAR_CACHE_THRESHOLD` | `100000` | Maximum number of cached items |
| `FREETAR_DATA_DIR` | `/data` | Where `favorites.json` lives |
| `THREADS` | `4` | Server threads |
| `DEBUG` | unset | `1` turns on debug logging |

Tab and search pages are cached as finished HTML. After an upgrade, clear the cache directory if old pages still look old.

## Development

~~bash
git clone git@github.com:TheDuke427/tabstash.git
cd tabstash
FREETAR_CACHING=off FREETAR_DATA_DIR=/tmp/ts-data uv run freetar/backend.py
~~

Open `http://localhost:22000`. UI work lives in `freetar/templates` and `freetar/static` (`custom.css`, `ft.js`). The Python package is still called `freetar` on purpose, so merging upstream stays easy.

To pull in upstream changes:

~~bash
git remote add upstream https://github.com/kmille/freetar.git
git fetch upstream
git checkout main && git merge --ff-only upstream/main
git checkout custom-ui && git rebase main
~~

## Credits

- [Freetar](https://github.com/kmille/freetar) by kmille and contributors. This project exists because of it.
- Chord and tab data comes live from Ultimate Guitar. The tabs belong to their authors and to Ultimate Guitar.
- The interface uses Bootstrap, bundled in `freetar/static/bootstrap`.
- Logo: the `my-guitar-tabs` icon from [homarr-labs/dashboard-icons](https://github.com/homarr-labs/dashboard-icons). Check that repo for its license and who owns the artwork before reusing it.

## License

Same license as Freetar. See `LICENSE`.
