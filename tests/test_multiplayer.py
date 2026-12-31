#!/usr/bin/env python3
"""Two-client WebSocket test for VOID STRIKES X.

Usage: start the server first, then:
    VS1_PORT=8899 python tests/test_multiplayer.py
Checks: room create, join by code, position sync, server-validated
shot (health drops by the server's damage value), cooldown rejection,
chat, quick_join, rematch gating, ping/pong RTT, lag-compensated
rewind hit on a moving target, 250ms rewind-cap rejection, range
falloff, cover block, thin-wall penetration, and /health over HTTP.
"""
import asyncio
import json
import os
import urllib.request

import websockets

PORT = os.environ.get("VS1_PORT", "8765")
BASE = f"http://127.0.0.1:{PORT}"
WS = f"ws://127.0.0.1:{PORT}/ws"


async def recv_type(ws, wanted, timeout=5):
    """Read messages until one of `wanted` types arrives."""
    while True:
        msg = json.loads(await asyncio.wait_for(ws.recv(), timeout))
        if msg.get("type") in wanted:
            return msg


async def zone_unit_test():
    """In-process: shortened zone phases prove shrink + zone damage +
    last-alive win without waiting minutes on the live schedule."""
    import sys
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
    import server as srv

    class FakeWS:
        def __init__(self):
            self.sent = []
        async def send(self, data):
            self.sent.append(json.loads(data))

    room = srv.Room("TESTBR", "br")
    players = []
    for i, name in enumerate(("ZONE-A", "ZONE-B")):
        pl = srv.Player(FakeWS(), name, "raven", {})
        pl.room = room
        room.players[pl.id] = pl
        players.append(pl)
    old = srv.BR_ZONE_PHASES
    srv.BR_ZONE_PHASES = [(0.2, 0.6, 10, 60), (0.2, 0.6, 4, 120)]
    try:
        await srv.start_match(room)
        assert all(pl.y == 100 for pl in players), "parachute spawn y"
        # A lands centre, B lands far outside the final circle
        players[0].x, players[0].y, players[0].z = 0, 0, 0
        players[1].x, players[1].y, players[1].z = 70, 0, 0
        for _ in range(60):
            await asyncio.sleep(0.2)
            if room.finished:
                break
        assert room.finished, "zone should finish the match"
        assert players[0].alive and players[0].placement == 1, players[0].placement
        assert not players[1].alive and players[1].placement == 2, players[1].placement
        types = [m.get("type") for m in players[0].ws.sent]
        assert "zone" in types and "match_over" in types, types
        print("PASS zone loop shrink/damage/last-alive win (in-process)")
    finally:
        srv.BR_ZONE_PHASES = old
        if room.zone_task and not room.zone_task.done():
            room.zone_task.cancel()


async def main():
    await zone_unit_test()
    with urllib.request.urlopen(BASE + "/health", timeout=5) as r:
        health = json.loads(r.read())
        assert r.status == 200 and health["status"] == "ok", health
        assert health["version"] == "2.8.1", health
        print("PASS /health:", health)
    with urllib.request.urlopen(BASE + "/", timeout=5) as r:
        html = r.read().decode()
        assert r.status == 200 and "VOID STRIKES" in html
        print("PASS / serves lobby HTML (%d bytes)" % len(html))

    async with websockets.connect(WS) as a, websockets.connect(WS) as b:
        await a.send(json.dumps({"type": "create", "name": "ALPHA", "character": "nova",
                                 "custom": {"outfit": "arctic", "mask": "visor",
                                            "weaponSkin": "magma", "emote": "dance",
                                            "gloves": "HACKED"}}))
        created = await recv_type(a, {"created"})
        code, a_id = created["code"], created["playerId"]
        print("PASS room created:", code)

        await b.send(json.dumps({"type": "join", "code": code, "name": "BRAVO",
                                 "character": "wraith",
                                 "custom": {"outfit": "wraith", "helmet": "hood",
                                            "vest": "heavy"}}))
        joined = await recv_type(b, {"joined"})
        b_id = joined["playerId"]
        assert len(joined["players"]) == 2
        joined_evt = await recv_type(a, {"player_joined"})
        assert joined_evt["player"]["name"] == "BRAVO"
        print("PASS join by code + player_joined broadcast")

        # v1.1: character + customization sync, invalid values clamped
        alpha = [pl for pl in joined["players"] if pl["name"] == "ALPHA"][0]
        assert alpha["character"] == "nova", alpha
        assert alpha["custom"]["outfit"] == "arctic", alpha
        assert alpha["custom"]["weaponSkin"] == "magma", alpha
        assert alpha["custom"]["gloves"] == "black", alpha  # "HACKED" rejected
        assert joined_evt["player"]["character"] == "wraith", joined_evt
        assert joined_evt["player"]["custom"]["outfit"] == "wraith", joined_evt
        assert joined_evt["player"]["custom"]["vest"] == "heavy", joined_evt
        print("PASS character/customization sync + server clamping (incl. WRAITH)")

        # position sync: A moves, B must receive it
        await a.send(json.dumps({"type": "state", "x": 5, "y": 0, "z": 5, "ry": 1.2, "act": 9}))
        state = await recv_type(b, {"state"})
        assert state["playerId"] == a_id and state["x"] == 5 and state["z"] == 5, state
        assert state["act"] == 9, state  # crouch + firing animation bits
        print("PASS position sync:", state)

        # B stands next to A, A shoots B with the sniper (server damage = 85)
        await b.send(json.dumps({"type": "state", "x": 7, "y": 0, "z": 5, "ry": 0}))
        await recv_type(a, {"state"})
        await a.send(json.dumps({"type": "shoot", "targetId": b_id, "weapon": "sniper"}))
        hit = await recv_type(b, {"hit"})
        assert hit["targetId"] == b_id and hit["damage"] == 85 and hit["hp"] == 15, hit
        await recv_type(a, {"hit"})  # drain shooter's copy of the broadcast
        print("PASS server-validated shot, HP 100 ->", hit["hp"])

        # immediate second sniper shot must be rejected by server cooldown
        await a.send(json.dumps({"type": "shoot", "targetId": b_id, "weapon": "sniper"}))
        rejected = await recv_type(a, {"shot_rejected", "hit"})
        assert rejected["type"] == "shot_rejected" and rejected["reason"] == "cooldown", rejected
        print("PASS cooldown validation:", rejected)

        # out-of-range shot must be rejected (B teleports far, AR range 90 < dist)
        await b.send(json.dumps({"type": "state", "x": -60, "y": 0, "z": -60, "ry": 0}))
        await recv_type(a, {"state"})
        await asyncio.sleep(0.15)  # let AR be off cooldown anyway
        await a.send(json.dumps({"type": "shoot", "targetId": b_id, "weapon": "smg"}))
        rejected = await recv_type(a, {"shot_rejected", "hit"})
        assert rejected["type"] == "shot_rejected" and rejected["reason"] == "out of range", rejected
        print("PASS range validation:", rejected)

        # chat broadcast
        await a.send(json.dumps({"type": "chat", "text": "gg squad"}))
        chat = await recv_type(b, {"chat"})
        assert chat["from"] == "ALPHA" and chat["text"] == "gg squad", chat
        print("PASS chat:", chat)

        # v1.3 quick match: third client joins the open (not started) room
        async with websockets.connect(WS) as c:
            await c.send(json.dumps({"type": "quick_join", "name": "CHARLIE",
                                     "character": "ghost"}))
            q = await recv_type(c, {"joined", "created"})
            assert q["type"] == "joined" and q["code"] == code and q["quick"], q
            assert len(q["players"]) == 3, q
            print("PASS quick_join joined open room:", q["code"])
            # rematch before match end is rejected with an error
            await c.send(json.dumps({"type": "rematch"}))
            err = await recv_type(c, {"error"})
            assert "Rematch" in err["message"], err
            print("PASS rematch gated until match end:", err["message"])

            # v1.6 ping/pong RTT echo (client measures ping for lag comp)
            await a.send(json.dumps({"type": "ping", "t": 12345}))
            pong = await recv_type(a, {"pong"})
            assert pong["t"] == 12345 and "serverTime" in pong, pong
            print("PASS ping/pong RTT echo:", pong["t"])

            c_id = q["playerId"]
            # --- lag compensation: C was at (-10,-30), strafes to (-10,-20).
            # A fires at where C *was* on A's screen; server rewinds 200ms.
            await a.send(json.dumps({"type": "state", "x": -20, "y": 0, "z": -30, "ry": 1.57}))
            await recv_type(b, {"state"})
            for _ in range(2):
                await c.send(json.dumps({"type": "state", "x": -10, "y": 0, "z": -30, "ry": -1.57}))
                await recv_type(a, {"state"})
                await asyncio.sleep(0.18)
            await c.send(json.dumps({"type": "state", "x": -10, "y": 0, "z": -20, "ry": -1.57}))
            await recv_type(a, {"state"})
            await a.send(json.dumps({"type": "shoot", "targetId": c_id, "weapon": "ar",
                                     "origin": [-20, 1.25, -30], "dir": [1, 0, 0],
                                     "zone": "torso", "rewindMs": 200}))
            hit = await recv_type(c, {"hit", "shot_rejected"})
            assert hit["type"] == "hit" and hit["zone"] == "torso", hit
            assert hit["damage"] == 18 and hit["hp"] == 82, hit
            assert hit["rewindMs"] == 200, hit
            await recv_type(a, {"hit"})
            print("PASS lag-comp rewind hit on moving target, HP 100 ->", hit["hp"])

            # --- rewind cap: claiming a 10s-old position must NOT hit.
            # C is now at (-10,-20); ray at the old (-10,-30) spot with a
            # huge claimed rewind is capped to 250ms, where C already left.
            await asyncio.sleep(0.35)
            await c.send(json.dumps({"type": "state", "x": -10, "y": 0, "z": -20, "ry": -1.57}))
            await recv_type(a, {"state"})
            await asyncio.sleep(0.15)
            await a.send(json.dumps({"type": "shoot", "targetId": c_id, "weapon": "ar",
                                     "origin": [-20, 1.25, -30], "dir": [1, 0, 0],
                                     "zone": "torso", "rewindMs": 10000}))
            rejected = await recv_type(a, {"shot_rejected", "hit"})
            assert rejected["type"] == "shot_rejected", rejected
            assert rejected["rewindMs"] == 250, rejected
            print("PASS rewind hard-capped at 250ms:", rejected)

            # --- range falloff: 50m AR torso hit < 18 base damage
            await a.send(json.dumps({"type": "state", "x": -40, "y": 0, "z": 40, "ry": 1.57}))
            await recv_type(b, {"state"})
            await c.send(json.dumps({"type": "state", "x": 10, "y": 0, "z": 40, "ry": -1.57}))
            await recv_type(a, {"state"})
            await asyncio.sleep(0.15)
            await a.send(json.dumps({"type": "shoot", "targetId": c_id, "weapon": "ar",
                                     "origin": [-40, 1.25, 40], "dir": [1, 0, 0],
                                     "zone": "torso", "rewindMs": 0}))
            hit = await recv_type(c, {"hit", "shot_rejected"})
            assert hit["type"] == "hit" and 12 < hit["damage"] < 15, hit
            await recv_type(a, {"hit"})
            print("PASS server range falloff at 50m, damage", hit["damage"])

            # --- cover block: building between shooter and target
            await a.send(json.dumps({"type": "state", "x": 0, "y": 0, "z": -30, "ry": 0}))
            await recv_type(b, {"state"})
            await c.send(json.dumps({"type": "state", "x": 0, "y": 0, "z": -5, "ry": 3.14}))
            await recv_type(a, {"state"})
            await asyncio.sleep(0.15)
            await a.send(json.dumps({"type": "shoot", "targetId": c_id, "weapon": "ar",
                                     "origin": [0, 1.25, -30], "dir": [0, 0, 1],
                                     "zone": "torso", "rewindMs": 0}))
            rejected = await recv_type(a, {"shot_rejected", "hit"})
            assert rejected["type"] == "shot_rejected" and "cover" in rejected["reason"], rejected
            print("PASS building blocks shot (LOS):", rejected["reason"])

            # --- thin-wall penetration: 55% damage through the 2m wall
            await a.send(json.dumps({"type": "state", "x": -20, "y": 0, "z": -4, "ry": 1.57}))
            await recv_type(b, {"state"})
            await c.send(json.dumps({"type": "state", "x": -5, "y": 0, "z": -4, "ry": -1.57}))
            await recv_type(a, {"state"})
            await asyncio.sleep(0.15)
            await a.send(json.dumps({"type": "shoot", "targetId": c_id, "weapon": "ar",
                                     "origin": [-20, 1.25, -4], "dir": [1, 0, 0],
                                     "zone": "torso", "pen": True, "rewindMs": 0}))
            hit = await recv_type(c, {"hit", "shot_rejected"})
            assert hit["type"] == "hit" and abs(hit["damage"] - 9.9) < 0.2, hit
            await recv_type(a, {"hit"})
            print("PASS thin-wall penetration at 55% damage:", hit["damage"])

            # --- Phase 4 shotgun: 8 pellet claims in one burst all land,
            # the 9th is pump-cooldown rejected. C is 15m away: each
            # pellet ~5.7 dmg after falloff, x0.55 through the wall = ~3.1.
            await asyncio.sleep(0.4)  # cross-weapon switch cooldown
            for _ in range(8):
                await a.send(json.dumps({"type": "shoot", "targetId": c_id,
                                         "weapon": "shotgun",
                                         "origin": [-20, 1.25, -4], "dir": [1, 0, 0],
                                         "zone": "torso", "rewindMs": 0}))
            pellet_hits = 0
            for _ in range(8):
                hit = await recv_type(c, {"hit", "shot_rejected"})
                assert hit["type"] == "hit" and 2.8 < hit["damage"] < 3.4, hit
                pellet_hits += 1
            assert pellet_hits == 8
            for _ in range(8):
                await recv_type(a, {"hit"})  # drain shooter copies
            await a.send(json.dumps({"type": "shoot", "targetId": c_id,
                                     "weapon": "shotgun",
                                     "origin": [-20, 1.25, -4], "dir": [1, 0, 0],
                                     "zone": "torso", "rewindMs": 0}))
            rejected = await recv_type(a, {"shot_rejected", "hit"})
            assert rejected["type"] == "shot_rejected" and rejected["reason"] == "cooldown", rejected
            print("PASS shotgun 8-pellet burst validated, 9th cooldown-rejected")

            # --- Phase 4 DMR: 42 dmg semi-auto marksman hit
            await asyncio.sleep(0.9)  # pump cooldown over
            await a.send(json.dumps({"type": "shoot", "targetId": c_id,
                                     "weapon": "dmr",
                                     "origin": [-20, 1.25, -4], "dir": [1, 0, 0],
                                     "zone": "torso", "rewindMs": 0}))
            hit = await recv_type(c, {"hit", "shot_rejected", "death"})
            assert hit["type"] == "hit" and abs(hit["damage"] - 23.1) < 0.2, hit  # 42 x 0.55 wall pen
            print("PASS DMR server-validated hit, damage", hit["damage"])

    # --- Phase 3 leaderboard: standalone submit (no room), clamping ---
    async with websockets.connect(WS) as lb:
        await lb.send(json.dumps({"type": "submit_result", "name": "<b>HACK</b>X",
                                  "rp": 999999, "kills": -5, "wins": 999999,
                                  "clanTag": "[vo!id]xx", "clanName": "<Void> Legion",
                                  "clanColor": "red;evil", "clanLevel": 999}))
        ack = await recv_type(lb, {"leaderboard"})
        top = ack["entries"][0]
        assert "<" not in top["name"] and ">" not in top["name"], top
        assert top["rp"] == 15000 and top["kills"] == 0 and top["wins"] == 10000, top
        assert ack["yourRank"] == 1 and "SEASON 1" in ack["season"], ack
        assert top["clanTag"] == "VOIDX" and "<" not in top["clanName"], top
        assert top["clanColor"] == "#ff2a1f" and top["clanLevel"] == 30, top
        print("PASS leaderboard clan tag/name/colour/level sanitize+clamp")
        print("PASS leaderboard standalone submit + sanitize/clamp:", top)
        # a lower re-submit never lowers the season-best entry
        await lb.send(json.dumps({"type": "submit_result", "name": top["name"],
                                  "rp": 10, "kills": 7, "wins": 1}))
        ack = await recv_type(lb, {"leaderboard"})
        assert ack["entries"][0]["rp"] == 15000, ack
        print("PASS leaderboard keeps season-best RP")
    with urllib.request.urlopen(BASE + "/leaderboard", timeout=5) as r:
        board = json.loads(r.read())
        assert r.status == 200 and board["entries"] and "restart" in board["note"], board
        print("PASS GET /leaderboard:", board["entries"][0], "|", board["note"])
    # rate limit: 6th submit on one connection is rejected
    async with websockets.connect(WS) as rl:
        last = None
        for i in range(6):
            await rl.send(json.dumps({"type": "submit_result", "name": f"RATE{i}",
                                      "rp": 1, "kills": 0, "wins": 0}))
            last = await recv_type(rl, {"leaderboard", "error"})
        assert last["type"] == "error" and "rate limit" in last["message"], last
        print("PASS leaderboard submit rate limit")

    # --- Phase 3 online squad: duo 2v2 balanced teams, no friendly fire ---
    async with websockets.connect(WS) as t1, websockets.connect(WS) as t2, \
            websockets.connect(WS) as t3, websockets.connect(WS) as t4:
        await t1.send(json.dumps({"type": "create", "mode": "duo", "name": "T1",
                                  "character": "raven"}))
        created = await recv_type(t1, {"created"})
        duo_code = created["code"]
        assert created["room"]["mode"] == "duo" and created["room"]["maxPlayers"] == 4, created
        assert created["team"] == 0, created
        # Quick Match must NOT join the open duo room (FFA only)
        async with websockets.connect(WS) as qm:
            await qm.send(json.dumps({"type": "quick_join", "name": "QUICK",
                                      "character": "nova"}))
            q = await recv_type(qm, {"joined", "created"})
            assert q["code"] != duo_code and q["room"]["mode"] == "ffa", q
            print("PASS quick match stays FFA (skips duo room)")
        teams = {}
        for ws, nm in ((t2, "T2"), (t3, "T3"), (t4, "T4")):
            await ws.send(json.dumps({"type": "join", "code": duo_code, "name": nm,
                                      "character": "raven"}))
            j = await recv_type(ws, {"joined"})
            teams[nm] = j["team"]
        assert teams == {"T2": 1, "T3": 0, "T4": 1}, teams  # balanced 2v2
        print("PASS duo balanced team assignment:", teams)
        # 5th player: duo room is full at 4
        async with websockets.connect(WS) as t5:
            await t5.send(json.dumps({"type": "join", "code": duo_code, "name": "T5",
                                      "character": "raven"}))
            err = await recv_type(t5, {"error", "joined"})
            assert err["type"] == "error" and "full" in err["message"], err
            print("PASS duo room capacity 4:", err["message"])
        ids = {}
        # start, then learn ids from match_started
        await t1.send(json.dumps({"type": "start"}))
        started = await recv_type(t1, {"match_started"})
        for pl in started["players"]:
            ids[pl["name"]] = pl["id"]
            assert pl["team"] in (0, 1), pl
        assert started["room"]["teamScores"] == [0, 0], started
        for ws in (t2, t3, t4):
            await recv_type(ws, {"match_started"})
        print("PASS duo match_started with teams + teamScores")
        # everyone close together; T1 shoots teammate T3 -> blocked
        for ws, x in ((t1, 0), (t2, 4), (t3, 2), (t4, 6)):
            await ws.send(json.dumps({"type": "state", "x": x, "y": 0, "z": 0, "ry": 0}))
        await asyncio.sleep(0.2)
        await t1.send(json.dumps({"type": "shoot", "targetId": ids["T3"],
                                  "weapon": "sniper"}))
        rej = await recv_type(t1, {"shot_rejected", "hit"})
        assert rej["type"] == "shot_rejected" and "friendly" in rej["reason"], rej
        print("PASS friendly fire blocked server-side:", rej["reason"])
        # T1 shoots enemy T2 twice (85 + 85) -> death, team score 1-0
        await t1.send(json.dumps({"type": "shoot", "targetId": ids["T2"],
                                  "weapon": "sniper"}))
        hit = await recv_type(t2, {"hit"})
        assert hit["hp"] == 15, hit
        await asyncio.sleep(1.15)  # sniper cooldown
        await t1.send(json.dumps({"type": "shoot", "targetId": ids["T2"],
                                  "weapon": "sniper"}))
        death = await recv_type(t1, {"death"})
        assert death["targetId"] == ids["T2"], death
        assert death["room"]["teamScores"] == [1, 0], death
        print("PASS team score increments on enemy kill:", death["room"]["teamScores"])
        # team chat reaches teammate T3 only, not enemy T2
        await t1.send(json.dumps({"type": "chat", "text": "push B",
                                  "channel": "team"}))
        chat = await recv_type(t3, {"chat"})
        assert chat["channel"] == "team" and chat["text"] == "push B", chat
        try:
            leaked = await recv_type(t2, {"chat"}, timeout=0.7)
            raise AssertionError(f"team chat leaked to enemy: {leaked}")
        except asyncio.TimeoutError:
            pass
        print("PASS team chat routed to teammates only")
        # all chat still reaches everyone
        await t1.send(json.dumps({"type": "chat", "text": "gg all",
                                  "channel": "all"}))
        chat = await recv_type(t2, {"chat"})
        assert chat["channel"] == "all" and chat["text"] == "gg all", chat
        print("PASS all chat reaches enemy team")

    # ---- Phase 8 ONLINE BR solo: parachute, zone, radio, heal, placement ----
    async with websockets.connect(WS) as br1, websockets.connect(WS) as br2, \
            websockets.connect(WS) as br3:
        await br1.send(json.dumps({"type": "create", "mode": "br",
                                   "name": "BRONE", "character": "raven"}))
        created = await recv_type(br1, {"created"})
        assert created["room"]["mode"] == "br" and created["room"]["maxPlayers"] == 8, created
        assert created["room"]["zone"]["radius"] == 92, created
        br_code = created["code"]
        for ws, nm in ((br2, "BRTWO"), (br3, "BRTHREE")):
            await ws.send(json.dumps({"type": "join", "code": br_code,
                                      "name": nm, "character": "nova"}))
            await recv_type(ws, {"joined"})
        await br1.send(json.dumps({"type": "start"}))
        started = await recv_type(br1, {"match_started"})
        for ws in (br2, br3):
            await recv_type(ws, {"match_started"})
        spawns = {(pl["x"], pl["z"]) for pl in started["players"]}
        assert len(spawns) == 3, spawns
        assert all(pl["y"] == 100 for pl in started["players"]), started
        assert started["room"]["zone"]["radius"] == 92, started
        ids = {pl["name"]: pl["id"] for pl in started["players"]}
        print("PASS online BR parachute spawns + server zone:", spawns)
        # server zone broadcast ticks down
        zone_msg = await recv_type(br1, {"zone"}, timeout=3)
        assert zone_msg["alive"] == 3 and zone_msg["zone"]["phase"] == 1, zone_msg
        print("PASS server zone broadcast:", zone_msg["zone"])
        # radio: preset reaches room, invalid + rate-limited do not
        await br1.send(json.dumps({"type": "radio", "radio": "enemy"}))
        radio = await recv_type(br2, {"radio"})
        assert radio["text"] == "Enemy spotted!" and radio["from"] == "BRONE", radio
        await br1.send(json.dumps({"type": "radio", "radio": "hacked"}))
        await br1.send(json.dumps({"type": "radio", "radio": "help"}))
        try:
            leaked = await recv_type(br3, {"radio"}, timeout=0.8)
            # br3 may still receive the first (valid) radio; a second is a leak
            assert leaked["radio"] == "enemy", leaked
            leaked2 = await recv_type(br3, {"radio"}, timeout=0.8)
            raise AssertionError(f"invalid/rate-limited radio leaked: {leaked2}")
        except asyncio.TimeoutError:
            pass
        print("PASS radio preset broadcast + whitelist + rate limit")
        # land everyone close, sniper BRTWO -> 15hp, medkit heal -> 65 (server cap)
        for ws, x in ((br1, 0), (br2, 4), (br3, 8)):
            await ws.send(json.dumps({"type": "state", "x": x, "y": 0, "z": 0, "ry": 0}))
        await asyncio.sleep(0.25)
        await br1.send(json.dumps({"type": "shoot", "targetId": ids["BRTWO"],
                                   "weapon": "sniper"}))
        hit = await recv_type(br2, {"hit"})
        assert hit["hp"] == 15, hit
        await br2.send(json.dumps({"type": "heal", "kind": "medkit"}))
        heal = await recv_type(br2, {"heal"})
        assert heal["hp"] == 65, heal
        await br2.send(json.dumps({"type": "heal", "kind": "medkit"}))
        try:
            again = await recv_type(br2, {"heal"}, timeout=0.8)
            raise AssertionError(f"heal cooldown not enforced: {again}")
        except asyncio.TimeoutError:
            pass
        print("PASS server-capped BR heal + cooldown")
        # kill BRTWO -> placement 3, no respawn; kill BRTHREE -> match_over
        await asyncio.sleep(1.15)
        await br1.send(json.dumps({"type": "shoot", "targetId": ids["BRTWO"],
                                   "weapon": "sniper"}))
        death = await recv_type(br1, {"death"})
        assert death["targetId"] == ids["BRTWO"], death
        assert death["room"]["alive"] == 2, death
        try:
            resp = await recv_type(br2, {"respawn"}, timeout=0.7)
            raise AssertionError(f"BR death must not respawn: {resp}")
        except asyncio.TimeoutError:
            pass
        print("PASS BR death placement/alive, no respawn")
        await asyncio.sleep(1.15)
        await br1.send(json.dumps({"type": "shoot", "targetId": ids["BRTHREE"],
                                   "weapon": "sniper"}))
        while True:
            hit3 = await recv_type(br3, {"hit"})
            if hit3["targetId"] == ids["BRTHREE"]:
                break
        assert hit3["hp"] == 15, hit3
        await asyncio.sleep(1.15)
        await br1.send(json.dumps({"type": "shoot", "targetId": ids["BRTHREE"],
                                   "weapon": "sniper"}))
        over = await recv_type(br1, {"match_over"}, timeout=6)
        assert over["winnerId"] == ids["BRONE"] and over["placement"] == 1, over
        print("PASS online BR last-alive match_over:", over["winnerId"] == ids["BRONE"])
        # joiner after the finish is alive again, ready for rematch
        async with websockets.connect(WS) as late:
            await late.send(json.dumps({"type": "join", "code": br_code,
                                        "name": "LATE", "character": "raven"}))
            joined = await recv_type(late, {"joined", "error"})
            assert joined["type"] == "joined" and joined["finished"], joined
            me = [pl for pl in joined["players"] if pl["name"] == "LATE"][0]
            assert me["alive"] is True, me
            print("PASS post-match BR joiner ready for rematch")

    # ---- Phase 8 ONLINE BR duo: pairs, friendly fire, team radio ----
    async with websockets.connect(WS) as d1, websockets.connect(WS) as d2, \
            websockets.connect(WS) as d3, websockets.connect(WS) as d4:
        await d1.send(json.dumps({"type": "create", "mode": "brduo",
                                  "name": "D1", "character": "raven"}))
        created = await recv_type(d1, {"created"})
        assert created["room"]["mode"] == "brduo" and created["team"] == 0, created
        teams = {"D1": 0}
        for ws, nm in ((d2, "D2"), (d3, "D3"), (d4, "D4")):
            await ws.send(json.dumps({"type": "join", "code": created["code"],
                                      "name": nm, "character": "raven"}))
            j = await recv_type(ws, {"joined"})
            teams[nm] = j["team"]
        assert teams == {"D1": 0, "D2": 0, "D3": 1, "D4": 1}, teams
        await d1.send(json.dumps({"type": "start"}))
        started = await recv_type(d1, {"match_started"})
        for ws in (d2, d3, d4):
            await recv_type(ws, {"match_started"})
        ids = {pl["name"]: pl["id"] for pl in started["players"]}
        pos = {pl["name"]: (pl["x"], pl["z"]) for pl in started["players"]}
        assert abs(pos["D1"][0] - pos["D2"][0]) <= 8, pos  # duo drops together
        for ws, x in ((d1, 0), (d2, 2), (d3, 5), (d4, 7)):
            await ws.send(json.dumps({"type": "state", "x": x, "y": 0, "z": 0, "ry": 0}))
        await asyncio.sleep(0.25)
        await d1.send(json.dumps({"type": "shoot", "targetId": ids["D2"],
                                  "weapon": "sniper"}))
        rej = await recv_type(d1, {"shot_rejected", "hit"})
        assert rej["type"] == "shot_rejected" and "friendly" in rej["reason"], rej
        await d1.send(json.dumps({"type": "radio", "radio": "revive"}))
        radio = await recv_type(d2, {"radio"})
        assert radio["text"] == "Revive me!" and radio["team"] == 0, radio
        try:
            leaked = await recv_type(d3, {"radio"}, timeout=0.8)
            raise AssertionError(f"duo radio leaked to enemy duo: {leaked}")
        except asyncio.TimeoutError:
            pass
        print("PASS BR duo pairs + friendly fire off + team radio:", teams)
        # late joiner mid-BR spectates (alive False) until rematch
        async with websockets.connect(WS) as late2:
            await late2.send(json.dumps({"type": "join", "code": created["code"],
                                         "name": "LATE2", "character": "raven"}))
            joined = await recv_type(late2, {"joined", "error"})
            assert joined["type"] == "joined", joined
            me = [pl for pl in joined["players"] if pl["name"] == "LATE2"][0]
            assert me["alive"] is False and me["hp"] == 0, me
            print("PASS late BR joiner is spectator until rematch")

    print("\nALL MULTIPLAYER + PHASE 3-8 TESTS PASSED")


if __name__ == "__main__":
    asyncio.run(main())
