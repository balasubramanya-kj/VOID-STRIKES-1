#!/usr/bin/env python3
"""
VOID STRIKES X — multiplayer + static file server (v2.8.1)

One process, one port (PORT env, default 8765):
  - HTTP  GET /            -> frontend/index.html (and /css/*, /js/*)
  - HTTP  GET /health      -> {"status":"ok", ...}
  - HTTP  GET /leaderboard -> ranked top 50 (persisted via Upstash if configured)
  - HTTP  GET /stats       -> visits / peak / matches counters
  - HTTP  POST /visit?id=  -> anonymous visit counter (hashed device id)
  - WS    /ws              -> rooms, position sync, server-validated hits,
                              submit_result (usable before joining a room)

Rooms hold 2-8 players (FFA 8, Duo 2v2 = 4, Squad 4v4 = 8,
Online BR lite Solo/Duo = 8, server-timed shrinking zone, no respawns).
The server owns health, kills, team score and friendly-fire rules.
v1.6 lag compensation: the server keeps a 1s ring buffer of every
player's positions. A shot claim carries the camera-ray origin/direction
plus the client's RTT; the server rewinds the target's hitbox to the
shooter's view time (RTT/2 + 100ms interpolation, HARD CAPPED at 250ms),
then validates the ray against head/torso/arm/leg capsules, obstacle
line-of-sight (thin crates penetrate at 55% damage), range falloff and
cooldown before applying server-computed damage.

Run locally:  python backend/server.py   then open http://localhost:8765
This project is completely separate from CHAOS X.
"""
import asyncio
import base64
import datetime
import hashlib
import json
import math
from collections import deque
import mimetypes
import os
import random
import string
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

import websockets

try:  # websockets >= 13 (asyncio implementation)
    from websockets.asyncio.server import serve
    from websockets.http11 import Response
    from websockets.datastructures import Headers
except ImportError:  # pragma: no cover - older websockets
    from websockets.server import serve  # type: ignore
    from websockets.http import HTTPResponse as Response  # type: ignore
    from websockets.datastructures import Headers  # type: ignore

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"
PORT = int(os.environ.get("PORT", "8765"))
MAX_PLAYERS = 8
VERSION = "2.8.1"
SEASON = "SEASON 1 \u2014 VOID AWAKENING"
# Phase 3 online squad modes: host picks at create; Quick Match is FFA only.
ROOM_MODES = {"ffa": {"max": 8}, "duo": {"max": 4}, "squad": {"max": 8},
              "br": {"max": 8}, "brduo": {"max": 8}}  # Phase 8 online BR lite
BR_MODES = {"br", "brduo"}
# Server-timed zone: (wait_s, shrink_s, target_radius, dps outside).
# Radius is interpolated server-side and broadcast every second, so
# every client sees the same wall; damage is applied by the server.
BR_ZONE_PHASES = [(20, 15, 64, 2), (18, 14, 44, 4), (15, 12, 28, 7),
                  (12, 10, 16, 11), (10, 8, 8, 16)]
BR_SPAWNS = [(-52, -36), (52, -36), (-52, 40), (52, 62),
             (0, -64), (0, 64), (-64, -8), (64, 14)]
RADIO_MESSAGES = {"enemy": "Enemy spotted!", "help": "Need help!",
                  "go": "Let's go!", "revive": "Revive me!",
                  "loot": "Loot here!", "zone": "Get to zone!"}
TEAM_TARGET_SCORE = 10

# Server-side weapon table — the client cannot invent damage values.
WEAPONS = {
    "ar":     {"damage": 18, "cooldown": 0.11, "range": 95,
               "falloff_start": 25, "falloff_end": 72, "min_damage": 0.55},
    "smg":    {"damage": 11, "cooldown": 0.06, "range": 65,
               "falloff_start": 12, "falloff_end": 40, "min_damage": 0.45},
    "sniper": {"damage": 85, "cooldown": 1.05, "range": 190,
               "falloff_start": 120, "falloff_end": 190, "min_damage": 0.85},
    # Phase 4: shotgun damage is PER PELLET (8 pellets, burst-validated
    # below); DMR is semi-auto marksman.
    "shotgun": {"damage": 9, "cooldown": 0.80, "range": 42, "pellets": 8,
                "falloff_start": 6, "falloff_end": 26, "min_damage": 0.18},
    "dmr":    {"damage": 42, "cooldown": 0.34, "range": 150,
               "falloff_start": 55, "falloff_end": 130, "min_damage": 0.62},
}
REWIND_CAP_MS = 250.0
INTERP_MS = 100.0
HISTORY_SECONDS = 1.0
OBSTACLES = [
    (0, -14, 12, 8, 10, "building"), (-20, -20, 10, 10, 8, "building"),
    (20, -22, 10, 8, 12, "building"), (-22, 14, 12, 8, 9, "building"),
    (22, 16, 10, 10, 7, "building"), (0, 22, 14, 7, 11, "building"),
    (-38, -2, 8, 12, 8, "building"), (38, 0, 8, 12, 9, "building"),
    (0, 2, 7, 7, 6, "building"),
    (-10, -34, 3, 3, 1.2, "crate"), (12, -8, 3, 3, 1.2, "crate"),
    (-14, 28, 3, 3, 1.2, "crate"), (14, 34, 3, 3, 1.2, "crate"),
    (-32, 30, 3, 3, 1.2, "crate"), (32, -34, 3, 3, 1.2, "crate"),
    (-6, 12, 4, 2, 1.4, "crate"), (8, -28, 4, 2, 1.4, "crate"),
    (-30, -34, 4, 2, 1.4, "crate"), (30, 30, 4, 2, 1.4, "crate"),
    (-12, -4, 2, 6, 2.2, "wall"), (12, 8, 2, 6, 2.2, "wall"),
]


def damage_at_range(weapon, dist):
    if dist <= weapon["falloff_start"]:
        return weapon["damage"]
    if dist >= weapon["falloff_end"]:
        return weapon["damage"] * weapon["min_damage"]
    t = (dist - weapon["falloff_start"]) / (weapon["falloff_end"] - weapon["falloff_start"])
    return weapon["damage"] * (1 - (1 - weapon["min_damage"]) * t)


def _clamp01(v):
    return 0.0 if v < 0 else 1.0 if v > 1 else v


def segment_segment(p1, q1, p2, q2):
    d1 = [q1[i] - p1[i] for i in range(3)]
    d2 = [q2[i] - p2[i] for i in range(3)]
    r = [p1[i] - p2[i] for i in range(3)]
    a = sum(v * v for v in d1)
    e = sum(v * v for v in d2)
    f = sum(d2[i] * r[i] for i in range(3))
    if a <= 1e-9 and e <= 1e-9:
        s = t = 0.0
    elif a <= 1e-9:
        s, t = 0.0, _clamp01(f / e)
    else:
        c = sum(d1[i] * r[i] for i in range(3))
        if e <= 1e-9:
            t, s = 0.0, _clamp01(-c / a)
        else:
            b = sum(d1[i] * d2[i] for i in range(3))
            den = a * e - b * b
            s = _clamp01((b * f - c * e) / den) if den > 1e-9 else 0.0
            t = (b * s + f) / e
            if t < 0:
                t, s = 0.0, _clamp01(-c / a)
            elif t > 1:
                t, s = 1.0, _clamp01((b - c) / a)
    cx = p1[0] + d1[0] * s - (p2[0] + d2[0] * t)
    cy = p1[1] + d1[1] * s - (p2[1] + d2[1] * t)
    cz = p1[2] + d1[2] * s - (p2[2] + d2[2] * t)
    return math.hypot(cx, cy, cz), s, t


def hit_zones(pos, yaw, crouch):
    rx, rz = -math.cos(yaw or 0), math.sin(yaw or 0)
    top = 0.78 if crouch else 1.0

    def pt(side, y):
        return (pos[0] + rx * side, pos[1] + y * top, pos[2] + rz * side)

    return [
        ("head", 1.8, pt(0, 1.62), pt(0, 1.78), 0.27),
        ("torso", 1.0, pt(0, 0.92), pt(0, 1.48), 0.43),
        ("arm", 0.8, pt(0.5, 0.78), pt(0.5, 1.38), 0.19),
        ("arm", 0.8, pt(-0.5, 0.78), pt(-0.5, 1.38), 0.19),
        ("legs", 0.75, pt(0.18, 0.14), pt(0.18, 0.88), 0.21),
        ("legs", 0.75, pt(-0.18, 0.14), pt(-0.18, 0.88), 0.21),
    ]


def ray_vs_fighter(origin, direction, max_range, pos, yaw, crouch, radius_bonus=0.0):
    end = tuple(origin[i] + direction[i] * max_range for i in range(3))
    best = None
    for zone, mult, a, b, radius in hit_zones(pos, yaw, crouch):
        dist, t1, _ = segment_segment(origin, end, a, b)
        if dist <= radius + radius_bonus:
            hit_dist = t1 * max_range
            if best is None or hit_dist < best["dist"]:
                best = {"zone": zone, "mult": mult, "dist": hit_dist}
    return best


def ray_vs_world(origin, direction, max_range):
    best = None
    for o in OBSTACLES:
        mins = (o[0] - o[2] / 2, 0.0, o[1] - o[3] / 2)
        maxs = (o[0] + o[2] / 2, float(o[4]), o[1] + o[3] / 2)
        tmin, tmax, ok = 0.0, max_range, True
        for ax in range(3):
            if abs(direction[ax]) < 1e-9:
                if origin[ax] < mins[ax] or origin[ax] > maxs[ax]:
                    ok = False
                    break
            else:
                inv = 1.0 / direction[ax]
                t1 = (mins[ax] - origin[ax]) * inv
                t2 = (maxs[ax] - origin[ax]) * inv
                if t1 > t2:
                    t1, t2 = t2, t1
                tmin = max(tmin, t1)
                tmax = min(tmax, t2)
                if tmin > tmax:
                    ok = False
                    break
        if ok and tmin > 0.01 and (best is None or tmin < best["dist"]):
            best = {"dist": tmin, "exit_dist": tmax, "obstacle": o}
    return best
SPAWNS = [(-38, -38), (38, -38), (-38, 38), (38, 38),
          (0, -42), (0, 42), (-42, 0), (42, 0)]

# v1.1 operators + customization whitelists (server clamps everything;
# clients cannot invent characters, skins or stats). Online health is
# 100 for every operator so no character is overpowered in rooms.
CHARACTERS = {"ghost", "raven", "venom", "phantom",
              "titan", "nova", "blaze", "shadow", "wraith"}
LEGACY_CHARACTERS = {"vanguard": "raven"}
CUSTOM_OPTIONS = {
    "outfit": {"signature", "void", "stealth", "desert", "jungle",
               "arctic", "toxic", "royal", "crimson", "ember", "wraith"},
    "mask": {"default", "none", "half", "full", "visor", "fang"},
    "helmet": {"default", "none", "cap", "helmet", "hood", "headset"},
    "gloves": {"black", "red", "tan", "olive", "white", "blue"},
    "boots": {"black", "red", "tan", "olive", "white", "blue"},
    "backpack": {"default", "none", "small", "large"},
    "vest": {"default", "light", "heavy"},
    "weaponSkin": {"void", "gold", "crimson", "frost", "toxic", "carbon",
                   "neon", "magma", "royalvoid", "spectre"},
    "emote": {"victory", "salute", "dance", "flex"},
}
CUSTOM_DEFAULTS = {"outfit": "signature", "mask": "default", "helmet": "default",
                   "gloves": "black", "boots": "black", "backpack": "default",
                   "vest": "default", "weaponSkin": "void", "emote": "victory"}


def clean_character(value):
    value = LEGACY_CHARACTERS.get(value, value)
    return value if value in CHARACTERS else "raven"


def clean_custom(value):
    value = value if isinstance(value, dict) else {}
    return {key: (value.get(key) if value.get(key) in options else CUSTOM_DEFAULTS[key])
            for key, options in CUSTOM_OPTIONS.items()}



# ---- Phase 9 persistent storage (Upstash Redis REST, optional) ----
# When UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set (Render
# env vars, never in code), the leaderboard + stats counters survive
# free-tier sleep/restart. Without them everything still works exactly
# as before, in memory only, and /health honestly reports "memory".
# All Redis I/O is stdlib urllib with a short timeout, run in a thread
# (asyncio.to_thread) and debounced, so it never blocks the game loop.
STORAGE_KEYS = {"leaderboard": "vsx:leaderboard", "stats": "vsx:stats"}
DEVICE_CAP = 20000
VISIT_DEDUPE_SECONDS = 600
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))

stats = {"visitsTotal": 0, "visitsByDate": {}, "devices": set(),
         "peakPlayers": 0, "matchesPlayed": 0, "roomsCreated": 0}
_visit_log = {}  # device hash -> monotonic time of last counted visit


class StorageError(Exception):
    """Carries only a safe category, never secret values."""

    def __init__(self, category):
        super().__init__(category)
        self.category = category


def _clean_env_value(value, key=None):
    """Clean a pasted env value: whitespace/BOM, surrounding quotes,
    a leading ``KEY=`` or bare ``=`` prefix (copying the whole line
    from the Upstash console is the common setup mistake)."""
    text = str(value or "").strip().strip("\ufeff").strip()
    for _ in range(4):  # e.g. KEY="value" needs two passes
        if key and text.upper().startswith(key.upper() + "="):
            text = text[len(key) + 1:].strip()
        elif text.startswith("="):
            text = text[1:].strip()
        elif len(text) >= 2 and text[0] == text[-1] and text[0] in "\"'":
            text = text[1:-1].strip()
        else:
            break
    return text


def _normalize_upstash_url(value):
    """Return (url, error_category). Accepts a bare host without
    https:// and strips a pasted trailing /pipeline."""
    text = _clean_env_value(value, "UPSTASH_REDIS_REST_URL")
    if not text:
        return "", "missing_url"
    if "://" not in text:
        text = "https://" + text
    parsed = urllib.parse.urlparse(text)
    host = parsed.hostname or ""
    if (parsed.scheme not in ("http", "https") or not host
            or "." not in host or any(c.isspace() for c in text)
            or parsed.username or parsed.password):
        return "", "bad_url"
    path = parsed.path.rstrip("/")
    if path.endswith("/pipeline"):
        path = path[:-len("/pipeline")]
    if path:  # REST base URL has no path; anything else is a bad paste
        return "", "bad_url"
    return "%s://%s" % (parsed.scheme, parsed.netloc), "ok"


def _normalize_upstash_token(value):
    text = _clean_env_value(value, "UPSTASH_REDIS_REST_TOKEN")
    if text.lower().startswith("bearer "):
        text = _clean_env_value(text[7:], "UPSTASH_REDIS_REST_TOKEN")
    return text


def _storage_error_category(exc):
    if isinstance(exc, StorageError):
        return exc.category
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code in (401, 403):
            return "auth_failed"
        if exc.code in (400, 404, 405):
            return "bad_url"
        return "network"
    return "network"


def _upstash_transport(url, token, commands):
    """One pipeline call. Returns list of results. Raises on failure."""
    req = urllib.request.Request(
        url.rstrip("/") + "/pipeline",
        data=json.dumps(commands).encode(),
        headers={"Authorization": "Bearer " + token,
                 "Content-Type": "application/json"},
        method="POST")
    with urllib.request.urlopen(req, timeout=4) as resp:
        payload = json.loads(resp.read().decode())
    if isinstance(payload, dict) and payload.get("error"):
        raise StorageError("auth_failed")
    results = []
    for item in payload if isinstance(payload, list) else []:
        if isinstance(item, dict) and item.get("error"):
            raise StorageError("auth_failed")
        results.append(item.get("result") if isinstance(item, dict) else None)
    return results


class Storage:
    """Write-through cache persistence; memory fallback when unconfigured
    or when Redis is unreachable (game keeps running either way)."""

    def __init__(self, url=None, token=None, transport=None):
        raw_url = url if url is not None else os.environ.get("UPSTASH_REDIS_REST_URL", "")
        raw_token = token if token is not None else os.environ.get("UPSTASH_REDIS_REST_TOKEN", "")
        self.url, url_error = _normalize_upstash_url(raw_url)
        self.token = _normalize_upstash_token(raw_token)
        self.transport = transport or _upstash_transport
        self.connected = False
        # Safe diagnostic category only — never secret values.
        if url_error != "ok":
            self.error = url_error
        elif not self.token:
            self.error = "missing_token"
        else:
            self.error = "ok"
        self._dirty = False
        self._save_task = None

    @property
    def configured(self):
        return bool(self.url and self.token)

    @property
    def mode(self):
        return "connected" if self.connected else "memory"

    def _call(self, commands):
        return self.transport(self.url, self.token, commands)

    def load(self):
        """Blocking load (call via to_thread). Merges persisted state."""
        if not self.configured:
            return False
        try:
            lb_raw, stats_raw = self._call(
                [["GET", STORAGE_KEYS["leaderboard"]],
                 ["GET", STORAGE_KEYS["stats"]]])
        except Exception as exc:
            self.connected = False
            self.error = _storage_error_category(exc)
            return False
        self.connected = True
        self.error = "ok"
        try:
            saved_lb = json.loads(lb_raw) if lb_raw else {}
            if isinstance(saved_lb, dict):
                for key, entry in saved_lb.items():
                    if isinstance(entry, dict) and "name" in entry:
                        leaderboard[str(key)[:20].upper()] = entry
            saved = json.loads(stats_raw) if stats_raw else {}
            if isinstance(saved, dict):
                stats["visitsTotal"] = max(stats["visitsTotal"],
                                           _clamp_int(saved.get("visitsTotal"), 0, 10**9))
                by_date = saved.get("visitsByDate") or {}
                if isinstance(by_date, dict):
                    for day, count in list(by_date.items())[-90:]:
                        stats["visitsByDate"][str(day)[:10]] = _clamp_int(count, 0, 10**9)
                devices = saved.get("devices") or []
                if isinstance(devices, list):
                    stats["devices"].update(str(d)[:16] for d in devices[:DEVICE_CAP])
                for field in ("peakPlayers", "matchesPlayed", "roomsCreated"):
                    stats[field] = max(stats[field], _clamp_int(saved.get(field), 0, 10**9))
        except (ValueError, TypeError):
            pass  # corrupt blob: keep in-memory state, next save overwrites
        return True

    def _snapshot(self):
        return (json.dumps(leaderboard),
                json.dumps({"visitsTotal": stats["visitsTotal"],
                            "visitsByDate": dict(list(stats["visitsByDate"].items())[-90:]),
                            "devices": sorted(stats["devices"])[:DEVICE_CAP],
                            "peakPlayers": stats["peakPlayers"],
                            "matchesPlayed": stats["matchesPlayed"],
                            "roomsCreated": stats["roomsCreated"]}))

    def save_now(self):
        """Blocking save (call via to_thread)."""
        if not self.configured:
            return False
        lb_json, stats_json = self._snapshot()
        try:
            self._call([["SET", STORAGE_KEYS["leaderboard"], lb_json],
                        ["SET", STORAGE_KEYS["stats"], stats_json]])
        except Exception as exc:
            self.connected = False
            self.error = _storage_error_category(exc)
            return False
        self.connected = True
        self.error = "ok"
        self._dirty = False
        return True

    def schedule_save(self):
        """Debounced async save; safe to call from sync code in the loop."""
        if not self.configured:
            return
        self._dirty = True
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        if self._save_task is None or self._save_task.done():
            self._save_task = loop.create_task(self._flush_later())

    async def _flush_later(self):
        await asyncio.sleep(2.0)  # debounce bursts (visits, submits)
        if self._dirty:
            await asyncio.to_thread(self.save_now)


storage = Storage()


def leaderboard_note():
    if storage.connected:
        return ("Season 1 board saved \u2014 survives server restarts. "
                "Your RP is also saved on this device.")
    return ("In-memory board \u2014 resets on server restart. "
            "Your RP itself is saved on this device and re-submits after every match "
            "(turn off in Settings).")


def ist_today():
    return datetime.datetime.now(IST).date().isoformat()


def record_visit(device_id, now=None):
    """Count one anonymous visit. Device id is hashed (no IP stored);
    repeat pings from the same device inside the dedupe window and
    empty ids are ignored. Returns True when counted."""
    device_id = str(device_id or "").strip()[:64]
    if len(device_id) < 8:
        return False
    digest = hashlib.sha256(device_id.encode()).hexdigest()[:16]
    now = time.monotonic() if now is None else now
    last = _visit_log.get(digest)
    if last is not None and now - last < VISIT_DEDUPE_SECONDS:
        return False
    _visit_log[digest] = now
    if len(_visit_log) > DEVICE_CAP:  # bound memory: drop oldest half
        for key in sorted(_visit_log, key=_visit_log.get)[:DEVICE_CAP // 2]:
            del _visit_log[key]
    stats["visitsTotal"] += 1
    today = ist_today()
    stats["visitsByDate"][today] = stats["visitsByDate"].get(today, 0) + 1
    if len(stats["devices"]) < DEVICE_CAP:
        stats["devices"].add(digest)
    storage.schedule_save()
    return True


def bump_stat(field, amount=1):
    stats[field] = stats.get(field, 0) + amount
    storage.schedule_save()


def note_peak(count):
    if count > stats["peakPlayers"]:
        stats["peakPlayers"] = count
        storage.schedule_save()


def stats_payload():
    today = ist_today()
    return {"version": VERSION, "season": SEASON, "storage": storage.mode,
            "storageError": storage.error,
            "visitsTotal": stats["visitsTotal"],
            "visitsToday": stats["visitsByDate"].get(today, 0),
            "visitsByDate": dict(list(stats["visitsByDate"].items())[-14:]),
            "uniqueDevices": len(stats["devices"]),
            "peakPlayers": max(stats["peakPlayers"], peak_players),
            "matchesPlayed": stats["matchesPlayed"],
            "roomsCreated": stats["roomsCreated"],
            "playersOnline": player_count(), "rooms": len(rooms)}


# ---- Phase 3 ranked leaderboard (top 50, Phase 9 persisted) ----
# RP is earned client-side (localStorage profile) and submitted after a
# match, so it is client-trusted by design; the server sanitizes the
# name, clamps every number and rate-limits submissions. The board is
# season-best per name; Phase 9 persists it via Upstash when configured.
leaderboard = {}          # NAME -> {"name","rp","kills","wins","updated"}
_submit_log = {}          # ip -> [monotonic timestamps]


def clean_name(value):
    name = "".join(c for c in str(value or "")[:20] if c not in "<>&\"'")
    return " ".join(name.split()).strip() or "PLAYER"


CLAN_COLORS = {"#ff2a1f", "#ffd23f", "#2ee6c8", "#4db8ff",
               "#b46bff", "#5ee07a", "#ff6fa5", "#ffffff"}


def clean_clan_tag(value):
    return "".join(c for c in str(value or "").upper() if c.isalnum())[:5]


def clean_clan_name(value):
    name = "".join(c for c in str(value or "")[:24] if c not in "<>&\"'")
    return " ".join(name.split()).strip()


def clean_clan_color(value):
    color = str(value or "").lower()
    return color if color in CLAN_COLORS else "#ff2a1f"


def _clamp_int(value, lo, hi):
    try:
        return max(lo, min(hi, int(float(value))))
    except (TypeError, ValueError):
        return lo


def leaderboard_entries(limit=50):
    ranked = sorted(leaderboard.values(),
                    key=lambda e: (-e["rp"], -e["kills"], -e["wins"], e["name"]))
    return [{"rank": i + 1, "name": e["name"], "rp": e["rp"],
             "kills": e["kills"], "wins": e["wins"],
             "clanTag": e.get("clanTag", ""), "clanName": e.get("clanName", ""),
             "clanColor": e.get("clanColor", "#ff2a1f"),
             "clanLevel": e.get("clanLevel", 1)}
            for i, e in enumerate(ranked[:limit])]


def submit_result(msg, ip, conn_count):
    """Validate + store one ranked submission. Returns (ok, payload)."""
    now = time.monotonic()
    log = [t for t in _submit_log.get(ip, []) if now - t < 60]
    if conn_count > 5 or len(log) >= 20:
        _submit_log[ip] = log
        return False, {"type": "error",
                       "message": "Leaderboard submit rate limit \u2014 try again in a minute."}
    log.append(now)
    _submit_log[ip] = log
    name = clean_name(msg.get("name"))
    entry = {"name": name,
             "rp": _clamp_int(msg.get("rp"), 0, 15000),
             "kills": _clamp_int(msg.get("kills"), 0, 100000),
             "wins": _clamp_int(msg.get("wins"), 0, 10000),
             "clanTag": clean_clan_tag(msg.get("clanTag")),
             "clanName": clean_clan_name(msg.get("clanName")),
             "clanColor": clean_clan_color(msg.get("clanColor")),
             "clanLevel": _clamp_int(msg.get("clanLevel"), 1, 30),
             "updated": now}
    key = name.upper()
    old = leaderboard.get(key)
    if old is None or entry["rp"] >= old["rp"]:
        if old is not None:  # season-best: never let a submit lower stats
            entry["kills"] = max(entry["kills"], old["kills"])
            entry["wins"] = max(entry["wins"], old["wins"])
        leaderboard[key] = entry
    storage.schedule_save()
    entries = leaderboard_entries()
    rank = next((e["rank"] for e in entries if e["name"].upper() == key), None)
    return True, {"type": "leaderboard", "season": SEASON, "entries": entries,
                  "yourRank": rank, "storage": storage.mode, "note": leaderboard_note()}


class Player:
    def __init__(self, ws, name, character, custom=None):
        self.id = uuid.uuid4().hex[:8]
        self.ws = ws
        self.name = "".join(c for c in str(name)[:20] if c not in "<>&\"'").strip() or "PLAYER"
        self.character = clean_character(character)
        self.custom = clean_custom(custom)
        self.act = 0  # animation bits: 1 crouch, 2 emote, 4 ability, 8 firing, 16 airborne
        self.x, self.y, self.z, self.ry = 0.0, 0.0, 0.0, 0.0
        self.hp = 100
        self.kills = 0
        self.deaths = 0
        self.alive = True
        self.last_shot = 0.0
        self.pellet_burst_at = 0.0  # Phase 4 shotgun pellet window
        self.pellet_burst_count = 0
        self.last_weapon = None
        self.room = None
        self.team = None  # Phase 3: 0/1 in duo/squad rooms, None in FFA
        self.placement = None  # Phase 8 online BR final placement
        self.heal_at = 0.0     # Phase 8 server-capped BR heal cooldown
        self.radio_at = 0.0    # Phase 8 radio rate limit
        self.history = deque()

    def record(self, now=None):
        now = time.monotonic() if now is None else now
        self.history.append((now, self.x, self.y, self.z, self.ry, self.act))
        cutoff = now - HISTORY_SECONDS
        while len(self.history) > 2 and self.history[0][0] < cutoff:
            self.history.popleft()

    def position_at(self, when):
        if not self.history:
            return (self.x, self.y, self.z, self.ry, self.act)
        if when <= self.history[0][0]:
            return self.history[0][1:]
        if when >= self.history[-1][0]:
            return self.history[-1][1:]
        for i in range(1, len(self.history)):
            a, b = self.history[i - 1], self.history[i]
            if a[0] <= when <= b[0]:
                span = max(1e-6, b[0] - a[0])
                t = (when - a[0]) / span
                vals = [a[j] + (b[j] - a[j]) * t for j in range(1, 5)]
                vals.append(int(b[5] if t > 0.5 else a[5]))  # act bits: nearest, not interpolated
                return tuple(vals)
        return self.history[-1][1:]

    def public(self):
        return {"id": self.id, "name": self.name, "character": self.character,
                "custom": self.custom, "act": self.act,
                "x": self.x, "y": self.y, "z": self.z, "ry": self.ry,
                "hp": self.hp, "kills": self.kills, "deaths": self.deaths,
                "alive": self.alive, "team": self.team, "placement": self.placement}


class Room:
    def __init__(self, code, mode="ffa"):
        self.code = code
        self.mode = mode if mode in ROOM_MODES else "ffa"
        self.max_players = ROOM_MODES[self.mode]["max"]
        self.players = {}  # id -> Player
        self.started = False
        self.finished = False
        self.host_id = None
        self.rematch_votes = set()
        self.team_scores = [0, 0]  # duo/squad: first team to 10
        # Phase 8 online BR lite: server owns zone timing + alive count.
        self.zone = {"x": 0.0, "z": 0.0, "radius": 92.0, "target": 92.0,
                     "phase": 1, "dps": 0, "timer": BR_ZONE_PHASES[0][0]}
        self.zone_task = None
        self.br_total = 0

    def info(self):
        return {"mode": self.mode, "maxPlayers": self.max_players,
                "teamScores": list(self.team_scores),
                "targetScore": TEAM_TARGET_SCORE,
                "zone": dict(self.zone) if self.mode in BR_MODES else None,
                "alive": sum(1 for p in self.players.values() if p.alive),
                "started": self.started, "finished": self.finished}


def assign_team(room, player):
    """Balanced teams: join the smaller side (ties -> team 0).
    BR Duo pairs players into up to four 2-player teams (0..3)."""
    if room.mode in ("ffa", "br"):
        player.team = None
        return
    if room.mode == "brduo":
        counts = [0, 0, 0, 0]
        for p in room.players.values():
            if p is not player and p.team in (0, 1, 2, 3):
                counts[p.team] += 1
        open_teams = [t for t in range(4) if counts[t] < 2]
        # Fill pairs in order: 4 players = two full duos, not 4 solos.
        player.team = min(open_teams or [0])
        return
    counts = [0, 0]
    for p in room.players.values():
        if p is not player and p.team in (0, 1):
            counts[p.team] += 1
    player.team = 0 if counts[0] <= counts[1] else 1


def br_alive_players(room):
    return [p for p in room.players.values() if p.alive]


def br_alive_teams(room):
    if room.mode == "brduo":
        return sorted({p.team for p in br_alive_players(room)
                       if p.team is not None})
    return [p.id for p in br_alive_players(room)]


def br_placement_for(room, player):
    """Placement at elimination: teams still alive (incl. yours) for
    duo, players still alive (incl. you) for solo."""
    if room.mode == "brduo":
        return max(1, len(br_alive_teams(room)))
    return max(1, len(br_alive_players(room)))


rooms = {}
peak_players = 0


def player_count():
    return sum(len(r.players) for r in rooms.values())


async def start_match(room, rematch=False):
    """Server-owned reset + start: hp/scores/spawns all reset here.
    Online BR: parachute spawns (y=100), server zone clock starts."""
    if room.zone_task and not room.zone_task.done():
        room.zone_task.cancel()
    room.zone_task = None
    room.started = True
    room.finished = False
    bump_stat("matchesPlayed")
    room.rematch_votes.clear()
    room.team_scores = [0, 0]
    room.zone = {"x": 0.0, "z": 0.0, "radius": 92.0, "target": 92.0,
                 "phase": 1, "dps": 0, "timer": BR_ZONE_PHASES[0][0]}
    room.br_total = len(room.players)
    for pl in room.players.values():  # rematch keeps teams; fill any gaps
        valid = (0, 1, 2, 3) if room.mode == "brduo" else (0, 1)
        if room.mode not in ("ffa", "br") and pl.team not in valid:
            assign_team(room, pl)
    for pl in room.players.values():
        pl.hp = 100
        pl.kills = 0
        pl.deaths = 0
        pl.alive = True
        pl.placement = None
        pl.heal_at = 0.0
        pl.last_shot = 0.0
        pl.pellet_burst_at = 0.0
        pl.pellet_burst_count = 0
        pl.last_weapon = None
        place_at_spawn(pl, room)
    await broadcast(room, {"type": "match_started", "code": room.code,
                           "rematch": rematch, "room": room.info(),
                           "players": [pl.public() for pl in room.players.values()]})
    if room.mode in BR_MODES:
        if len(room.players) <= 1:
            await check_br_win(room)
        else:
            room.zone_task = asyncio.create_task(br_zone_loop(room))


async def br_zone_loop(room):
    """Authoritative BR zone: wait -> shrink (radius interpolated,
    centre drifts) -> repeat; 1s ticks damage players outside.
    Parachuting players above 25m are not zone-damaged yet."""
    try:
        for phase_idx, (wait, shrink, target, dps) in enumerate(BR_ZONE_PHASES):
            room.zone["phase"] = phase_idx + 1
            room.zone["target"] = float(target)
            room.zone["dps"] = dps
            room.zone["timer"] = wait
            tick = 1.0 if wait >= 2 else 0.1
            for _ in range(max(1, math.ceil(wait / tick))):
                await asyncio.sleep(tick)
                if room.finished or not room.players:
                    return
                room.zone["timer"] = max(0, room.zone["timer"] - tick)
                await broadcast(room, {"type": "zone", "zone": dict(room.zone),
                                       "alive": len(br_alive_players(room))})
            start_radius = room.zone["radius"]
            start_x, start_z = room.zone["x"], room.zone["z"]
            end_x = max(-30.0, min(30.0, start_x + random.uniform(-12, 12)))
            end_z = max(-30.0, min(30.0, start_z + random.uniform(-12, 12)))
            tick = 1.0 if shrink >= 2 else 0.1
            steps = max(1, math.ceil(shrink / tick))
            for step in range(1, steps + 1):
                await asyncio.sleep(tick)
                if room.finished or not room.players:
                    return
                f = step / steps
                room.zone["radius"] = start_radius + (target - start_radius) * f
                room.zone["x"] = start_x + (end_x - start_x) * f
                room.zone["z"] = start_z + (end_z - start_z) * f
                room.zone["timer"] = max(0, shrink - step * tick)
                await br_zone_tick(room, tick)
                await broadcast(room, {"type": "zone", "zone": dict(room.zone),
                                       "alive": len(br_alive_players(room))})
        # Final circle: keep ticking at max damage until one team remains.
        room.zone["dps"] = 22
        while not room.finished and room.players:
            await asyncio.sleep(1)
            await br_zone_tick(room)
            await broadcast(room, {"type": "zone", "zone": dict(room.zone),
                                   "alive": len(br_alive_players(room))})
    except asyncio.CancelledError:
        pass


async def br_zone_tick(room, tick_seconds=1.0):
    z = room.zone
    for pl in list(br_alive_players(room)):
        if pl.y > 25:  # still parachuting in
            continue
        if math.hypot(pl.x - z["x"], pl.z - z["z"]) > z["radius"]:
            await apply_damage(room, pl, None,
                               float(z["dps"]) * tick_seconds, "zone")


async def check_br_win(room):
    """Last player (solo) / last team (duo) standing wins. Server-owned."""
    if room.mode not in BR_MODES or room.finished or not room.started:
        return False
    alive = br_alive_players(room)
    teams = br_alive_teams(room)
    if len(teams) > 1:
        return False
    room.finished = True
    room.rematch_votes.clear()
    if (room.zone_task and not room.zone_task.done()
            and room.zone_task is not asyncio.current_task()):
        room.zone_task.cancel()
    winner = alive[0] if alive else None
    winner_team = teams[0] if (room.mode == "brduo" and teams) else None
    for pl in alive:
        pl.placement = 1
    scores = {p.id: {"kills": p.kills, "deaths": p.deaths, "team": p.team,
                     "placement": p.placement}
              for p in room.players.values()}
    await broadcast(room, {"type": "match_over",
                           "winnerId": winner.id if winner else None,
                           "winnerTeam": winner_team,
                           "placement": 1, "room": room.info(),
                           "scores": scores})
    return True


async def apply_damage(room, target, killer, damage, zone_name="torso",
                       rewind_ms=0.0):
    """Single server damage path for shots + BR zone. Owns death,
    placement, team score, respawn (non-BR) and match-over."""
    if not target.alive or room.finished:
        return
    damage = round(float(damage), 1)
    target.hp -= damage
    await broadcast(room, {"type": "hit", "targetId": target.id,
                           "shooterId": killer.id if killer else None,
                           "damage": damage, "zone": zone_name,
                           "rewindMs": round(rewind_ms),
                           "hp": max(target.hp, 0),
                           "alive": len(br_alive_players(room))
                           if room.mode in BR_MODES else None})
    if target.hp > 0:
        return
    if room.mode in BR_MODES:
        target.placement = br_placement_for(room, target)
    target.hp = 0
    target.alive = False
    target.deaths += 1
    if killer is not None:
        killer.kills += 1
        if room.mode in ("duo", "squad") and killer.team in (0, 1):
            room.team_scores[killer.team] += 1
    scores = {p.id: {"kills": p.kills, "deaths": p.deaths, "team": p.team,
                     "placement": p.placement}
              for p in room.players.values()}
    await broadcast(room, {"type": "death", "targetId": target.id,
                           "killerId": killer.id if killer else None,
                           "placement": target.placement,
                           "alive": len(br_alive_players(room)),
                           "scores": scores, "room": room.info()})
    if room.mode in BR_MODES:
        await check_br_win(room)
        return
    team_won = (killer is not None and room.mode in ("duo", "squad")
                and killer.team in (0, 1)
                and room.team_scores[killer.team] >= TEAM_TARGET_SCORE)
    ffa_won = (killer is not None and room.mode == "ffa"
               and killer.kills >= TEAM_TARGET_SCORE)
    if (team_won or ffa_won) and not room.finished:
        room.finished = True
        room.rematch_votes.clear()
        await broadcast(room, {"type": "match_over", "winnerId": killer.id,
                               "winnerTeam": killer.team if team_won else None,
                               "room": room.info(), "scores": scores})
    else:
        asyncio.create_task(respawn(target, room))


async def rematch_status(room):
    await broadcast(room, {"type": "rematch_status",
                           "votes": len(room.rematch_votes),
                           "total": len(room.players),
                           "names": [room.players[i].name for i in room.rematch_votes
                                     if i in room.players]})


async def maybe_rematch(room):
    if (room.finished and len(room.players) >= 2
            and len(room.rematch_votes) >= len(room.players)):
        await start_match(room, rematch=True)
        return True
    return False


def new_code():
    while True:
        code = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
        if code not in rooms:
            return code


async def send(player, payload):
    try:
        await player.ws.send(json.dumps(payload))
    except Exception:
        pass


async def broadcast(room, payload, exclude=None):
    msg = json.dumps(payload)
    for p in list(room.players.values()):
        if exclude is not None and p.id == exclude:
            continue
        try:
            await p.ws.send(msg)
        except Exception:
            pass


def place_at_spawn(player, room):
    if room.mode in BR_MODES:
        idx = list(room.players).index(player.id) % len(BR_SPAWNS)
        player.x, player.z = BR_SPAWNS[idx]
        if room.mode == "brduo":  # duo partners drop together
            mates = [p.id for p in room.players.values() if p.team == player.team]
            base = BR_SPAWNS[(player.team or 0) % len(BR_SPAWNS)]
            off = mates.index(player.id) * 7
            player.x, player.z = base[0] + off, base[1] + off
        player.y = 100.0  # parachute start, synced to every client
        player.history.clear()
        player.record()
        return
    if room.mode != "ffa" and player.team in (0, 1):
        side = [(-38, -38), (-38, 38), (-42, 0), (-28, -40)] if player.team == 0 \
            else [(38, -38), (38, 38), (42, 0), (28, 40)]
        mates = [p.id for p in room.players.values() if p.team == player.team]
        player.x, player.z = side[mates.index(player.id) % len(side)]
    else:
        idx = list(room.players).index(player.id) % len(SPAWNS)
        player.x, player.z = SPAWNS[idx]
    player.y = 0.0
    player.history.clear()
    player.record()


async def handle_shoot(player, msg):
    """Lag-compensated shot validation.

    Claim: {targetId, weapon, origin[3], dir[3], zone, pen, rttMs,
    travelMs, rewindMs?}. Server rewinds the target to the shooter's
    view time: rewind = clamp(rtt/2 + interp + projectile travel,
    0, 250ms). Claims without origin/dir (old clients) fall back to
    range-only validation at base damage.
    """
    room = player.room
    if room is None or not player.alive:
        return
    weapon = WEAPONS.get(msg.get("weapon", "ar"))
    target = room.players.get(msg.get("targetId", ""))
    if weapon is None or target is None or target.id == player.id or not target.alive:
        await send(player, {"type": "shot_rejected", "reason": "invalid target"})
        return
    if (room.mode != "ffa" and player.team in (0, 1)
            and target.team == player.team):
        await send(player, {"type": "shot_rejected", "reason": "friendly fire is off"})
        return
    now = time.monotonic()
    # Shotgun: up to 8 pellet claims inside a 150ms window count as one
    # shot; the 0.80s pump cooldown applies between bursts.
    is_pellet = False
    if msg.get("weapon") == "shotgun":
        if (now - player.pellet_burst_at < 0.15
                and player.pellet_burst_count < weapon.get("pellets", 8)):
            is_pellet = True
    # Switching weapons shouldn't eat the first shot: cross-weapon
    # cooldown is capped at 0.30s (switch animation), same-weapon
    # cooldown is the full table value.
    eff_cooldown = weapon["cooldown"] if player.last_weapon in (None, msg.get("weapon")) \
        else min(weapon["cooldown"], 0.30)
    if not is_pellet and now - player.last_shot < eff_cooldown:
        await send(player, {"type": "shot_rejected", "reason": "cooldown"})
        return

    def num(v, default=0.0):
        try:
            return float(v)
        except (TypeError, ValueError):
            return default

    origin = msg.get("origin")
    direction = msg.get("dir")
    zone = "torso"
    pen_factor = 1.0
    rewind_ms = 0.0
    if (isinstance(origin, (list, tuple)) and len(origin) == 3
            and isinstance(direction, (list, tuple)) and len(direction) == 3):
        origin = tuple(num(v) for v in origin)
        direction = tuple(num(v) for v in direction)
        dlen = math.hypot(*direction)
        if dlen < 1e-6:
            await send(player, {"type": "shot_rejected", "reason": "bad direction"})
            return
        direction = tuple(v / dlen for v in direction)

        if msg.get("rewindMs") is not None:
            rewind_ms = num(msg.get("rewindMs"))
        else:
            rewind_ms = (num(msg.get("rttMs")) / 2.0 + INTERP_MS
                         + num(msg.get("travelMs")))
        rewind_ms = max(0.0, min(REWIND_CAP_MS, rewind_ms))
        view_t = now - rewind_ms / 1000.0

        # Origin must be near the shooter's rewound position (anti-teleport).
        sx, sy, sz, _sry, _sact = player.position_at(view_t)
        if math.hypot(origin[0] - sx, origin[2] - sz) > 4.5 or not (sy - 0.6 <= origin[1] <= sy + 3.4):
            await send(player, {"type": "shot_rejected", "reason": "origin too far from shooter"})
            return

        tx, ty, tz, try_, tact = target.position_at(view_t)
        hit = ray_vs_fighter(origin, direction, weapon["range"],
                             (tx, ty, tz), try_, bool(tact & 1),
                             radius_bonus=0.10)  # small lag-comp tolerance
        if hit is None:
            await send(player, {"type": "shot_rejected", "reason": "miss (rewound hitbox)",
                                "rewindMs": round(rewind_ms)})
            return
        zone = hit["zone"]
        dist = hit["dist"]
        world = ray_vs_world(origin, direction, weapon["range"])
        if world and world["dist"] < dist - 0.05:
            obstacle = world["obstacle"]
            thickness = world["exit_dist"] - world["dist"]
            if obstacle[5] != "building" and thickness < 2.6 and dist < world["dist"] + 14:
                pen_factor = 0.55
            else:
                await send(player, {"type": "shot_rejected", "reason": "blocked by cover",
                                    "rewindMs": round(rewind_ms)})
                return
        damage = damage_at_range(weapon, dist) * hit["mult"] * pen_factor
    else:
        # Legacy claim (no ray): range-only, base damage.
        dist = math.hypot(player.x - target.x, player.z - target.z)
        if dist > weapon["range"]:
            await send(player, {"type": "shot_rejected", "reason": "out of range"})
            return
        damage = float(weapon["damage"])

    if msg.get("weapon") == "shotgun":
        if is_pellet:
            player.pellet_burst_count += 1
        else:
            player.pellet_burst_at = now
            player.pellet_burst_count = 1
            player.last_shot = now
            player.last_weapon = "shotgun"
    else:
        player.last_shot = now
        player.last_weapon = msg.get("weapon")
    await apply_damage(room, target, player, damage, zone, rewind_ms)

async def respawn(player, room):
    await asyncio.sleep(3)
    if player.room is not room or player.id not in room.players:
        return
    player.hp = 100
    player.alive = True
    place_at_spawn(player, room)
    await broadcast(room, {"type": "respawn", "playerId": player.id,
                           "x": player.x, "y": player.y, "z": player.z, "hp": 100})


async def handler(ws):
    player = None
    submit_count = 0
    remote = getattr(ws, "remote_address", None)
    client_ip = str(remote[0]) if remote else "unknown"
    try:
        async for raw in ws:
            try:
                msg = json.loads(raw)
            except (ValueError, TypeError):
                continue
            kind = msg.get("type")

            if kind == "submit_result":
                submit_count += 1
                _ok, payload = submit_result(msg, client_ip, submit_count)
                await ws.send(json.dumps(payload))
                continue
            if kind == "get_leaderboard":
                await ws.send(json.dumps(
                    {"type": "leaderboard", "season": SEASON,
                     "entries": leaderboard_entries(), "storage": storage.mode,
                     "note": leaderboard_note()}))
                continue

            if kind in ("create", "join", "quick_join") and player is None:
                quick = False
                if kind == "quick_join":
                    # Public quick match: join the fullest open lobby, else create.
                    open_rooms = [r for r in rooms.values()
                                  if r.mode == "ffa"  # Quick Match is FFA only
                                  and not r.started and not r.finished
                                  and 0 < len(r.players) < r.max_players]
                    if open_rooms:
                        room = max(open_rooms, key=lambda r: len(r.players))
                        kind = "join"
                    else:
                        room = Room(new_code())
                        rooms[room.code] = room
                        bump_stat("roomsCreated")
                        kind = "create"
                    quick = True
                elif kind == "create":
                    room = Room(new_code(), str(msg.get("mode", "ffa")).lower())
                    rooms[room.code] = room
                    bump_stat("roomsCreated")
                else:
                    room = rooms.get(str(msg.get("code", "")).strip().upper())
                    if room is None:
                        await ws.send(json.dumps({"type": "error", "message": "Room not found. Check the code."}))
                        continue
                    if len(room.players) >= room.max_players:
                        await ws.send(json.dumps({"type": "error",
                            "message": "Room is full (%d players)." % room.max_players}))
                        continue
                player = Player(ws, msg.get("name", "PLAYER"),
                                msg.get("character", "raven"), msg.get("custom"))
                player.room = room
                room.players[player.id] = player
                assign_team(room, player)
                if room.mode in BR_MODES and room.started and not room.finished:
                    player.alive = False  # late joiner spectates this BR
                    player.hp = 0
                if room.host_id is None:
                    room.host_id = player.id
                place_at_spawn(player, room)
                global peak_players
                peak_players = max(peak_players, player_count())
                note_peak(peak_players)
                await send(player, {"type": "created" if kind == "create" else "joined",
                                    "code": room.code, "playerId": player.id,
                                    "hostId": room.host_id, "quick": quick,
                                    "room": room.info(), "team": player.team,
                                    "started": room.started, "finished": room.finished,
                                    "players": [p.public() for p in room.players.values()]})
                await broadcast(room, {"type": "player_joined", "player": player.public()},
                                exclude=player.id)

            elif player is None:
                await ws.send(json.dumps({"type": "error", "message": "Create or join a room first."}))

            elif kind == "state":
                try:
                    player.x = max(-78.0, min(78.0, float(msg.get("x", player.x))))
                    player.y = max(0.0, min(130.0, float(msg.get("y", player.y))))
                    player.z = max(-78.0, min(78.0, float(msg.get("z", player.z))))
                    player.ry = float(msg.get("ry", player.ry))
                    player.act = max(0, min(31, int(msg.get("act", 0))))
                except (TypeError, ValueError):
                    continue
                player.record()
                await broadcast(player.room,
                                {"type": "state", "playerId": player.id,
                                 "x": player.x, "y": player.y, "z": player.z,
                                 "ry": player.ry, "act": player.act},
                                exclude=player.id)

            elif kind == "shoot":
                await handle_shoot(player, msg)

            elif kind == "start":
                await start_match(player.room)

            elif kind == "rematch":
                room = player.room
                if not room.finished:
                    await send(player, {"type": "error",
                                        "message": "Rematch opens after the match ends."})
                else:
                    room.rematch_votes.add(player.id)
                    if not await maybe_rematch(room):
                        await rematch_status(room)

            elif kind == "chat":
                text = str(msg.get("text", ""))[:200].strip()
                channel = msg.get("channel")
                if text and channel == "team" and player.team is not None:
                    payload = {"type": "chat", "from": player.name, "text": text,
                               "channel": "team", "team": player.team}
                    for mate in list(player.room.players.values()):
                        if mate.team == player.team:
                            await send(mate, payload)
                elif text:
                    await broadcast(player.room,
                                    {"type": "chat", "from": player.name,
                                     "text": text, "channel": "all"})

            elif kind == "radio":
                # Phase 8 quick-chat radio: preset ids only, rate-limited,
                # team-routed when the sender has a team, else room-wide.
                radio_id = str(msg.get("radio", ""))
                now_r = time.monotonic()
                if radio_id in RADIO_MESSAGES and now_r - player.radio_at >= 1.2:
                    player.radio_at = now_r
                    payload = {"type": "radio", "from": player.name,
                               "fromId": player.id, "radio": radio_id,
                               "text": RADIO_MESSAGES[radio_id],
                               "team": player.team,
                               "x": player.x, "z": player.z}
                    if player.team is not None:
                        for mate in list(player.room.players.values()):
                            if mate.team == player.team:
                                await send(mate, payload)
                    else:
                        await broadcast(player.room, payload)

            elif kind == "heal":
                # Phase 8 online BR medkit: loot is client-side, so the
                # server caps healing (amount + 15s cooldown + max HP).
                room_h = player.room
                now_h = time.monotonic()
                amount = {"medkit": 50, "bandage": 20}.get(str(msg.get("kind", "")), 0)
                if (room_h.mode in BR_MODES and player.alive and amount
                        and now_h - player.heal_at >= 15 and player.hp < 100):
                    player.heal_at = now_h
                    player.hp = min(100, player.hp + amount)
                    await broadcast(room_h, {"type": "heal",
                                             "playerId": player.id,
                                             "hp": player.hp, "amount": amount})

            elif kind == "ping":
                await send(player, {"type": "pong", "t": msg.get("t"),
                                    "serverTime": time.monotonic() * 1000})
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        if player is not None and player.room is not None:
            room = player.room
            room.players.pop(player.id, None)
            room.rematch_votes.discard(player.id)
            if room.host_id == player.id:
                room.host_id = next(iter(room.players), None)
            if room.players:
                await broadcast(room, {"type": "player_left", "playerId": player.id, "name": player.name})
                if room.mode in BR_MODES and room.started and not room.finished:
                    await check_br_win(room)
                if room.finished and not await maybe_rematch(room):
                    await rematch_status(room)
            else:
                if room.zone_task and not room.zone_task.done():
                    room.zone_task.cancel()
                rooms.pop(room.code, None)


def http_response(status, body, content_type, extra_headers=None):
    if isinstance(body, str):
        body = body.encode()
    hdrs = [("Content-Type", content_type),
            ("Content-Length", str(len(body))),
            ("Cache-Control", "no-cache")]
    if extra_headers:
        overridden = {k.lower() for k, _ in extra_headers}
        hdrs = [(k, v) for k, v in hdrs if k.lower() not in overridden]
        hdrs.extend(extra_headers)
    headers = Headers(hdrs)
    try:
        return Response(status, "OK" if status == 200 else "Error", headers, body)
    except TypeError:  # older websockets signature
        return Response(status, headers, body)  # type: ignore


def process_request(connection, request):
    """Serve the frontend + /health over HTTP; let /ws upgrade to WebSocket."""
    path, _, query = request.path.partition("?")
    if path == "/ws":
        return None  # continue WebSocket handshake
    if path.startswith("/icons/") or path == "/favicon.ico":
        name = "favicon.ico" if path == "/favicon.ico" else Path(path).name
        try:
            from icons import ICONS_B64
        except ImportError:
            import sys
            sys.path.insert(0, str(Path(__file__).resolve().parent))
            from icons import ICONS_B64
        if name not in ICONS_B64:
            return http_response(404, "Not found", "text/plain")
        ctype = "image/x-icon" if name.endswith(".ico") else "image/png"
        return http_response(200, base64.b64decode(ICONS_B64[name]), ctype)
    if path == "/og.png":
        try:
            from og_image import OG_PNG_B64
        except ImportError:  # when run as a package / different cwd
            import sys
            sys.path.insert(0, str(Path(__file__).resolve().parent))
            from og_image import OG_PNG_B64
        return http_response(200, base64.b64decode(OG_PNG_B64), "image/png")
    if path == "/health":
        body = json.dumps({"status": "ok", "game": "VOID STRIKES X",
                           "version": VERSION, "season": SEASON,
                           "rooms": len(rooms),
                           "players": player_count(),
                           "peakPlayers": max(peak_players, stats["peakPlayers"]),
                           "leaderboard": len(leaderboard),
                           "storage": storage.mode,
                           "storageError": storage.error,
                           "visits": stats["visitsTotal"]})
        return http_response(200, body, "application/json")
    if path == "/leaderboard":
        body = json.dumps({"season": SEASON, "version": VERSION,
                           "entries": leaderboard_entries(),
                           "storage": storage.mode,
                           "storageError": storage.error,
                           "note": leaderboard_note()})
        return http_response(200, body, "application/json")
    if path == "/stats":
        return http_response(200, json.dumps(stats_payload()), "application/json")
    if path == "/visit":
        # POST /visit?id=<anonymous device id> (query, no body: the
        # websockets HTTP hook does not read request bodies).
        from urllib.parse import parse_qs
        device_id = (parse_qs(query).get("id") or [""])[0]
        counted = record_visit(device_id)
        body = json.dumps({"ok": True, "counted": counted,
                           "visitsTotal": stats["visitsTotal"],
                           "visitsToday": stats["visitsByDate"].get(ist_today(), 0),
                           "storage": storage.mode})
        return http_response(200, body, "application/json")
    if path.startswith("/models/") and path.endswith((".glb", ".gltf")):
        models_dir = (ROOT / "models").resolve()
        target = (models_dir / Path(path).name).resolve()
        if models_dir not in target.parents or not target.is_file():
            return http_response(404, "Not found", "text/plain")
        return http_response(200, target.read_bytes(), "model/gltf-binary")
    rel = "index.html" if path in ("/", "") else path.lstrip("/")
    target = (FRONTEND / rel).resolve()
    if FRONTEND.resolve() not in target.parents and target != FRONTEND.resolve():
        return http_response(404, "Not found", "text/plain")
    if not target.is_file():
        return http_response(404, "Not found", "text/plain")
    ctype = {".webmanifest": "application/manifest+json",
             ".js": "text/javascript",
             ".css": "text/css",
             ".html": "text/html; charset=utf-8",
             ".png": "image/png",
             ".ico": "image/x-icon",
             ".json": "application/json"}.get(target.suffix) or \
        mimetypes.guess_type(str(target))[0] or "application/octet-stream"
    extra = None
    if path == "/sw.js":
        # Allow the worker to control the whole origin; never serve stale.
        extra = [("Service-Worker-Allowed", "/"),
                 ("Cache-Control", "no-cache, no-store, must-revalidate")]
    elif path in ("/", "/index.html", "/manifest.webmanifest"):
        extra = [("Cache-Control", "no-cache, no-store, must-revalidate")]
    return http_response(200, target.read_bytes(), ctype, extra)


async def main():
    if storage.configured:
        await asyncio.to_thread(storage.load)
    print(f"Phase 9 storage: {storage.mode} storageError={storage.error} "
          f"(leaderboard {len(leaderboard)}, visits {stats['visitsTotal']})",
          flush=True)
    async with serve(handler, "0.0.0.0", PORT, process_request=process_request):
        print(f"VOID STRIKES X server on http://0.0.0.0:{PORT}  (ws path: /ws)", flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
