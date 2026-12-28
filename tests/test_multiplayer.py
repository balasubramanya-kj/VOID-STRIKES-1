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


async def main():
    with urllib.request.urlopen(BASE + "/health", timeout=5) as r:
        health = json.loads(r.read())
        assert r.status == 200 and health["status"] == "ok", health
        print("PASS /health:", health)
    with urllib.request.urlopen(BASE + "/", timeout=5) as r:
        html = r.read().decode()
        assert r.status == 200 and "VOID STRIKES" in html
        print("PASS / serves lobby HTML (%d bytes)" % len(html))

    async with websockets.connect(WS) as a, websockets.connect(WS) as b:
        await a.send(json.dumps({"type": "create", "name": "ALPHA", "character": "nova",
                                 "custom": {"outfit": "arctic", "mask": "visor",
                                            "weaponSkin": "gold", "emote": "dance",
                                            "gloves": "HACKED"}}))
        created = await recv_type(a, {"created"})
        code, a_id = created["code"], created["playerId"]
        print("PASS room created:", code)

        await b.send(json.dumps({"type": "join", "code": code, "name": "BRAVO",
                                 "character": "titan",
                                 "custom": {"helmet": "hood", "vest": "heavy"}}))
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
        assert alpha["custom"]["weaponSkin"] == "gold", alpha
        assert alpha["custom"]["gloves"] == "black", alpha  # "HACKED" rejected
        assert joined_evt["player"]["character"] == "titan", joined_evt
        assert joined_evt["player"]["custom"]["vest"] == "heavy", joined_evt
        print("PASS character/customization sync + server clamping")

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

    print("\nALL MULTIPLAYER TESTS PASSED")


if __name__ == "__main__":
    asyncio.run(main())
