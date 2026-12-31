#!/usr/bin/env python3
"""Phase 9 storage tests: fake Upstash transport, memory fallback,
visit dedupe, leaderboard + stats save/load roundtrip. No network."""
import json
import sys
import types
from pathlib import Path

# Stub websockets so server.py imports without the package installed.
ws_stub = types.ModuleType("websockets")
ws_stub.exceptions = types.SimpleNamespace(ConnectionClosed=Exception)
asyncio_pkg = types.ModuleType("websockets.asyncio")
server_pkg = types.ModuleType("websockets.asyncio.server")
server_pkg.serve = lambda *a, **k: None
http11 = types.ModuleType("websockets.http11")
http11.Response = object
ds = types.ModuleType("websockets.datastructures")
ds.Headers = dict
sys.modules.update({"websockets": ws_stub, "websockets.asyncio": asyncio_pkg,
                    "websockets.asyncio.server": server_pkg,
                    "websockets.http11": http11,
                    "websockets.datastructures": ds})

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
import server  # noqa: E402


class FakeRedis:
    def __init__(self):
        self.data = {}
        self.calls = 0

    def transport(self, url, token, commands):
        assert url == "https://fake.upstash.io" and token == "fake-token"
        self.calls += 1
        out = []
        for cmd in commands:
            if cmd[0] == "GET":
                out.append(self.data.get(cmd[1]))
            elif cmd[0] == "SET":
                self.data[cmd[1]] = cmd[2]
                out.append("OK")
            else:
                raise AssertionError(cmd)
        return out


def reset_state():
    server.leaderboard.clear()
    server.stats.update({"visitsTotal": 0, "visitsByDate": {}, "devices": set(),
                         "peakPlayers": 0, "matchesPlayed": 0, "roomsCreated": 0})
    server._visit_log.clear()


def main():
    # 1. Memory fallback when env vars missing: never configured, no crash.
    reset_state()
    mem = server.Storage(url="", token="")
    assert not mem.configured and mem.mode == "memory"
    assert mem.load() is False and mem.save_now() is False
    mem.schedule_save()  # no-op, must not raise
    print("PASS memory fallback when env missing")

    # 2. Visit counting + dedupe window + hashed devices (no raw id stored).
    assert server.record_visit("device-aaaa-1111", now=1000.0) is True
    assert server.record_visit("device-aaaa-1111", now=1100.0) is False  # dedupe
    assert server.record_visit("device-bbbb-2222", now=1100.0) is True
    assert server.record_visit("", now=1100.0) is False
    assert server.record_visit("short", now=1100.0) is False
    assert server.stats["visitsTotal"] == 2
    assert server.stats["visitsByDate"][server.ist_today()] == 2
    assert len(server.stats["devices"]) == 2
    assert all("device" not in d for d in server.stats["devices"])
    # after dedupe window the same device counts again
    assert server.record_visit("device-aaaa-1111",
                               now=1000.0 + server.VISIT_DEDUPE_SECONDS + 1) is True
    assert server.stats["visitsTotal"] == 3
    print("PASS visit counter dedupe + hashed devices")

    # 3. Leaderboard submit + stats, save via fake Redis, wipe, load back.
    ok, payload = server.submit_result(
        {"name": "TESTER", "rp": 99999, "kills": 50, "wins": 5,
         "clanTag": "void", "clanName": "Void Legion",
         "clanColor": "#2ee6c8", "clanLevel": 7}, "1.2.3.4", 1)
    assert ok and payload["entries"][0]["rp"] == 15000  # clamped
    server.bump_stat("matchesPlayed", 3)
    server.bump_stat("roomsCreated", 2)
    server.note_peak(6)
    fake = FakeRedis()
    store = server.Storage(url="https://fake.upstash.io",
                           token="fake-token", transport=fake.transport)
    assert store.save_now() is True and store.mode == "connected"
    assert set(fake.data) == {"vsx:leaderboard", "vsx:stats"}
    saved_stats = json.loads(fake.data["vsx:stats"])
    assert saved_stats["visitsTotal"] == 3 and len(saved_stats["devices"]) == 2

    reset_state()  # simulate Render restart / sleep wipe
    assert server.leaderboard == {} and server.stats["visitsTotal"] == 0
    store2 = server.Storage(url="https://fake.upstash.io",
                            token="fake-token", transport=fake.transport)
    assert store2.load() is True and store2.mode == "connected"
    entries = server.leaderboard_entries()
    assert entries[0]["name"] == "TESTER" and entries[0]["rp"] == 15000
    assert entries[0]["clanTag"] == "VOID"
    payload = server.stats_payload()
    assert payload["visitsTotal"] == 3 and payload["uniqueDevices"] == 2
    assert payload["peakPlayers"] >= 6 and payload["matchesPlayed"] == 3
    assert payload["roomsCreated"] == 2 and payload["visitsToday"] == 3
    print("PASS leaderboard + stats save/load roundtrip (fake Redis)")

    # 4. Redis unreachable: load/save fail soft, game state intact.
    def boom(url, token, commands):
        raise OSError("network down")
    down = server.Storage(url="https://fake.upstash.io",
                          token="fake-token", transport=boom)
    assert down.load() is False and down.mode == "memory"
    assert down.save_now() is False and down.mode == "memory"
    assert server.leaderboard_entries()[0]["name"] == "TESTER"
    print("PASS unreachable Redis falls back to memory, state intact")
    assert down.error == "network"

    # 5. v2.8.1 hotfix: pasted env values are cleaned (quotes, KEY=
    # prefix, bare =, missing https://, Bearer, trailing /pipeline).
    fake2 = FakeRedis()
    messy = server.Storage(
        url='  UPSTASH_REDIS_REST_URL="fake.upstash.io/pipeline"  ',
        token="  = 'Bearer fake-token'  ",
        transport=fake2.transport)
    assert messy.url == "https://fake.upstash.io", messy.url
    assert messy.token == "fake-token"
    assert messy.configured and messy.error == "ok"
    assert messy.save_now() is True and messy.error == "ok"
    messy2 = server.Storage(url="'https://fake.upstash.io/'",
                            token='UPSTASH_REDIS_REST_TOKEN="fake-token"',
                            transport=fake2.transport)
    assert messy2.load() is True and messy2.mode == "connected"
    print("PASS quoted / KEY= / no-https env values cleaned")

    # 6. Safe diagnostic categories, never secret values.
    assert server.Storage(url="", token="x").error == "missing_url"
    assert server.Storage(url="https://fake.upstash.io",
                          token="  ").error == "missing_token"
    assert server.Storage(url="redis://fake.upstash.io:6379",
                          token="x").error == "bad_url"
    assert server.Storage(url="not a url", token="x").error == "bad_url"
    import urllib.error
    def denied(url, token, commands):
        raise urllib.error.HTTPError(url, 401, "denied", {}, None)
    auth = server.Storage(url="https://fake.upstash.io",
                          token="secret-token-value", transport=denied)
    assert auth.load() is False and auth.error == "auth_failed"
    assert auth.save_now() is False and auth.error == "auth_failed"
    payload = server.stats_payload()
    assert payload["storageError"] == server.storage.error
    assert "secret-token-value" not in json.dumps(payload)
    print("PASS storageError categories (no secrets leaked)")

    print("ALL PHASE 9 STORAGE TESTS PASS")


if __name__ == "__main__":
    main()
