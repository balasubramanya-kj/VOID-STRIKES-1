#!/usr/bin/env python3
"""
VOID STRIKES 1 — multiplayer + static file server (v1.5.0)

One process, one port (PORT env, default 8765):
  - HTTP  GET /            -> frontend/index.html (and /css/*, /js/*)
  - HTTP  GET /health      -> {"status":"ok", ...}
  - WS    /ws              -> rooms, position sync, server-validated hits

Rooms hold 2-8 players. The server owns health, kills and score:
clients only *claim* a hit (target id + weapon); the server checks the
weapon cooldown, range (from server-known positions), room membership
and that both players are alive before applying damage.

Run locally:  python backend/server.py   then open http://localhost:8765
This project is completely separate from CHAOS X.
"""
import asyncio
import base64
import json
import mimetypes
import os
import random
import string
import time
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

# Server-side weapon table — the client cannot invent damage values.
WEAPONS = {
    "ar":     {"damage": 18, "cooldown": 0.11, "range": 90},
    "smg":    {"damage": 11, "cooldown": 0.06, "range": 60},
    "sniper": {"damage": 85, "cooldown": 1.05, "range": 160},
}
SPAWNS = [(-38, -38), (38, -38), (-38, 38), (38, 38),
          (0, -42), (0, 42), (-42, 0), (42, 0)]

# v1.1 operators + customization whitelists (server clamps everything;
# clients cannot invent characters, skins or stats). Online health is
# 100 for every operator so no character is overpowered in rooms.
CHARACTERS = {"ghost", "raven", "venom", "phantom",
              "titan", "nova", "blaze", "shadow"}
LEGACY_CHARACTERS = {"vanguard": "raven"}
CUSTOM_OPTIONS = {
    "outfit": {"signature", "void", "stealth", "desert", "jungle",
               "arctic", "toxic", "royal", "crimson", "ember"},
    "mask": {"default", "none", "half", "full", "visor", "fang"},
    "helmet": {"default", "none", "cap", "helmet", "hood", "headset"},
    "gloves": {"black", "red", "tan", "olive", "white", "blue"},
    "boots": {"black", "red", "tan", "olive", "white", "blue"},
    "backpack": {"default", "none", "small", "large"},
    "vest": {"default", "light", "heavy"},
    "weaponSkin": {"void", "gold", "crimson", "frost", "toxic", "carbon"},
    "emote": {"victory", "salute", "dance"},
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
        self.room = None

    def public(self):
        return {"id": self.id, "name": self.name, "character": self.character,
                "custom": self.custom, "act": self.act,
                "x": self.x, "y": self.y, "z": self.z, "ry": self.ry,
                "hp": self.hp, "kills": self.kills, "deaths": self.deaths,
                "alive": self.alive}


class Room:
    def __init__(self, code):
        self.code = code
        self.players = {}  # id -> Player
        self.started = False
        self.finished = False
        self.host_id = None
        self.rematch_votes = set()


rooms = {}
peak_players = 0


def player_count():
    return sum(len(r.players) for r in rooms.values())


async def start_match(room, rematch=False):
    """Server-owned reset + start: hp/scores/spawns all reset here."""
    room.started = True
    room.finished = False
    room.rematch_votes.clear()
    for pl in room.players.values():
        pl.hp = 100
        pl.kills = 0
        pl.deaths = 0
        pl.alive = True
        pl.last_shot = 0.0
        place_at_spawn(pl, room)
    await broadcast(room, {"type": "match_started", "code": room.code,
                           "rematch": rematch,
                           "players": [pl.public() for pl in room.players.values()]})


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
    idx = list(room.players).index(player.id) % len(SPAWNS)
    player.x, player.z = SPAWNS[idx]
    player.y = 0.0


async def handle_shoot(player, msg):
    room = player.room
    if room is None or not player.alive:
        return
    weapon = WEAPONS.get(msg.get("weapon", "ar"))
    target = room.players.get(msg.get("targetId", ""))
    if weapon is None or target is None or target.id == player.id or not target.alive:
        await send(player, {"type": "shot_rejected", "reason": "invalid target"})
        return
    now = time.monotonic()
    if now - player.last_shot < weapon["cooldown"]:
        await send(player, {"type": "shot_rejected", "reason": "cooldown"})
        return
    dist = ((player.x - target.x) ** 2 + (player.z - target.z) ** 2) ** 0.5
    if dist > weapon["range"]:
        await send(player, {"type": "shot_rejected", "reason": "out of range"})
        return
    player.last_shot = now
    target.hp -= weapon["damage"]
    await broadcast(room, {"type": "hit", "targetId": target.id,
                           "shooterId": player.id, "damage": weapon["damage"],
                           "hp": max(target.hp, 0)})
    if target.hp <= 0:
        target.hp = 0
        target.alive = False
        target.deaths += 1
        player.kills += 1
        await broadcast(room, {"type": "death", "targetId": target.id,
                               "killerId": player.id,
                               "scores": {p.id: {"kills": p.kills, "deaths": p.deaths}
                                          for p in room.players.values()}})
        if player.kills >= 10 and not room.finished:
            room.finished = True
            room.rematch_votes.clear()
            await broadcast(room, {"type": "match_over", "winnerId": player.id,
                                   "scores": {p.id: {"kills": p.kills, "deaths": p.deaths}
                                              for p in room.players.values()}})
        else:
            asyncio.create_task(respawn(target, room))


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
    try:
        async for raw in ws:
            try:
                msg = json.loads(raw)
            except (ValueError, TypeError):
                continue
            kind = msg.get("type")

            if kind in ("create", "join", "quick_join") and player is None:
                quick = False
                if kind == "quick_join":
                    # Public quick match: join the fullest open lobby, else create.
                    open_rooms = [r for r in rooms.values()
                                  if not r.started and not r.finished
                                  and 0 < len(r.players) < MAX_PLAYERS]
                    if open_rooms:
                        room = max(open_rooms, key=lambda r: len(r.players))
                        kind = "join"
                    else:
                        room = Room(new_code())
                        rooms[room.code] = room
                        kind = "create"
                    quick = True
                elif kind == "create":
                    room = Room(new_code())
                    rooms[room.code] = room
                else:
                    room = rooms.get(str(msg.get("code", "")).strip().upper())
                    if room is None:
                        await ws.send(json.dumps({"type": "error", "message": "Room not found. Check the code."}))
                        continue
                    if len(room.players) >= MAX_PLAYERS:
                        await ws.send(json.dumps({"type": "error", "message": "Room is full (8 players)."}))
                        continue
                player = Player(ws, msg.get("name", "PLAYER"),
                                msg.get("character", "raven"), msg.get("custom"))
                player.room = room
                room.players[player.id] = player
                if room.host_id is None:
                    room.host_id = player.id
                place_at_spawn(player, room)
                global peak_players
                peak_players = max(peak_players, player_count())
                await send(player, {"type": "created" if kind == "create" else "joined",
                                    "code": room.code, "playerId": player.id,
                                    "hostId": room.host_id, "quick": quick,
                                    "started": room.started, "finished": room.finished,
                                    "players": [p.public() for p in room.players.values()]})
                await broadcast(room, {"type": "player_joined", "player": player.public()},
                                exclude=player.id)

            elif player is None:
                await ws.send(json.dumps({"type": "error", "message": "Create or join a room first."}))

            elif kind == "state":
                try:
                    player.x = max(-60.0, min(60.0, float(msg.get("x", player.x))))
                    player.y = max(0.0, min(20.0, float(msg.get("y", player.y))))
                    player.z = max(-60.0, min(60.0, float(msg.get("z", player.z))))
                    player.ry = float(msg.get("ry", player.ry))
                    player.act = max(0, min(31, int(msg.get("act", 0))))
                except (TypeError, ValueError):
                    continue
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
                                        "message": "Rematch opens after the match ends (first to 10 kills)."})
                else:
                    room.rematch_votes.add(player.id)
                    if not await maybe_rematch(room):
                        await rematch_status(room)

            elif kind == "chat":
                text = str(msg.get("text", ""))[:200].strip()
                if text:
                    await broadcast(player.room, {"type": "chat", "from": player.name, "text": text})

            elif kind == "ping":
                await send(player, {"type": "pong"})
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
                if room.finished and not await maybe_rematch(room):
                    await rematch_status(room)
            else:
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
    path = request.path.split("?")[0]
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
        body = json.dumps({"status": "ok", "game": "VOID STRIKES 1",
                           "version": "1.5.0", "rooms": len(rooms),
                           "players": player_count(), "peakPlayers": peak_players})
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
    async with serve(handler, "0.0.0.0", PORT, process_request=process_request):
        print(f"VOID STRIKES 1 server on http://0.0.0.0:{PORT}  (ws path: /ws)", flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
