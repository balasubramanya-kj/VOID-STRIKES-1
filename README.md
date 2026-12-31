# VOID STRIKES X

**NO MERCY. NO LIMITS. ONLY SURVIVAL.**

A 3D third-person browser shooter — black, dark grey and red. Built with
HTML/CSS/JavaScript, Three.js for 3D, and a Python WebSocket server for
online rooms. Every visual and sound is procedural/synthesized: **no
copyrighted assets**.

> VOID STRIKES X is a completely separate project from CHAOS X — its own
> logo, website, server, files and identity.

## Run it locally

You need Python 3.10+ and an internet connection for the first load
(Three.js comes from a CDN).

```bash
cd VOID-STRIKES-1
pip install -r requirements.txt
python backend/server.py
```

Then open **http://localhost:8765** in your browser.

That single server serves the website, `/health`, and the multiplayer
WebSocket (`/ws`) on one port. To play online with friends on the same
Wi-Fi, they open `http://<your-PC-IP>:8765`, go to **ONLINE**, and join
your room code.

## Game modes (all playable in v1.0)

| Mode | Players | How it works |
|---|---|---|
| Battle Royale | 8 fighters | You + 7 enemy bots, shrinking red zone damages anyone outside it, last one standing wins |
| Team Deathmatch | 4 vs 4 | You + 3 ally bots vs 4 enemies, respawns, first squad to 10 eliminations |
| Solo Survival | 1 vs waves | 5 waves of enemy bots, +30 HP between waves |
| Zombie Apocalypse | Survival | 5 waves of fast melee zombies in toxic green dark |
| Training Ground | Practice | 60 seconds vs moving targets, you take no damage, score chase |
| Online rooms | 2–8 real players | Create/join by 6-character code, real-time movement, server-validated hits, chat, first to 10 kills |

## Controls

**PC:** WASD move · Shift sprint · Space jump (tap = short hop, hold = full
jump; coyote time + jump buffering; you can land on crates) · Ctrl (hold) /
C (toggle) crouch · **Sprint + crouch = slide** · Mouse look (click to lock) ·
Click shoot · Right-mouse aim/zoom · R reload · 1/2/3 switch weapon ·
**G frag grenade** · **Q ability** · **B emote** · P or Esc pause ·
**F drive/exit VOID BUGGY** (WASD drive, Space handbrake, H horn) ·
**E pick up loot** (BR) · **H medkit** · **X shield cell** · **Tab/I inventory**

**Mobile:** Dynamic joystick (touch the left side — it appears under your
thumb; push fully to sprint, hold CROUCH while sprinting to slide) · Drag
right side to look · FIRE / AIM / JUMP / 💣 GRENADE / RLD / WPN / CROUCH /
ABILITY / EMOTE buttons · PICK/DRIVE context button,
🎒 bag, ✚ heal, GAS/BRAKE/📯 while driving · Optional **gyro aim** (Settings: off / always /
scope-only, sensitivity, invert Y, calibrate/recenter — tilt the phone to
aim, combines with drag; iOS asks for motion permission) · Optional
auto-fire + soft aim assist (single-player) · Button size/opacity and
left-hand mode in Settings

## Gameplay (v1.5)

- **Movement:** acceleration/friction, air control with sprint momentum,
  sprint FOV kick, crouch-slide, head bob, landing dip + dust, footsteps.
- **Shooting:** recoil kick with recovery, muzzle flash + light, tracers,
  ejected casings, hitmarkers, damage numbers, headshot ding, kill confirm,
  smooth ADS, dynamic crosshair bloom, reload/weapon-switch timing.
- **Bots:** Easy/Normal/Hard difficulty (reaction time, burst fire, strafing,
  accuracy/damage), bots jump and throw telegraphed frag grenades
  (Normal/Hard). Player grenades: **G** / 💣 button, arc + bounce + AoE.
- **Map/HUD:** gradient sky + stars, fog, lit windows, street lamps,
  explosive red barrels, health/ammo pickups, HP regen after 5s out of
  fire, compass strip, damage-direction indicator, low-HP vignette,
  ability cooldown + grenade count, optional FPS counter, auto quality
  scaling by FPS. Barrels/pickups/grenades/regen are single-player only —
  online, the server owns health and damage (jump height `y` and the
  airborne animation bit do sync online).

## Operators (v1.2 character system)

Eight **original** operators — not copied from any existing game — each with
a distinct build, face, hairstyle, outfit and a balanced special ability
(**Q** / ABILITY button, cooldown shown on the HUD):

| Operator | Rarity | Signature weapon | Role | HP | Speed | Ability (cooldown) |
|---|---|---|---|---|---|---|
| GHOST | EPIC | VOID-SMG | Stealth assassin | 85 | 118% | PHANTOM STEP — speed + enemies miss more (22s) |
| RAVEN | RARE | VOID-AR | Tactical soldier | 100 | 105% | RECON PULSE — reveal enemies on minimap (24s) |
| VENOM | EPIC | VOID-SMG | Combat specialist | 105 | 100% | ADRENAL SURGE — heal 30 HP over 5s (26s) |
| PHANTOM | LEGENDARY | VOID-LONGSHOT | Sniper expert | 90 | 102% | DEADEYE — near-zero spread, deeper zoom (24s) |
| TITAN | MYTHIC | VOID-AR | Heavy armour | 150 | 85% | AEGIS SHIELD — 50-point shield (28s) |
| NOVA | EPIC | VOID-SMG | Female commando | 95 | 112% | VOID DASH — forward dash + speed (18s) |
| BLAZE | RARE | VOID-AR | Assault specialist | 110 | 108% | OVERDRIVE — faster fire + reload (24s) |
| SHADOW | LEGENDARY | VOID-LONGSHOT | Silent warrior | 92 | 114% | SHADOW STRIKE — +25% damage (26s) |

Armor, aim spread and stealth (how accurate enemy bots are against you)
also differ per operator and are shown on the selection screen. No operator
is a straight upgrade — speed/stealth trade against health/armor.

**Selection screen (OPERATORS, redesigned in v1.2):** premium showcase
with a much larger operator on a layered hologram platform — smooth 360°
drag rotation with inertia, gentle auto-rotate when idle, scroll/pinch
zoom, cinematic red + white lighting, ember/smoke particles and backdrop
depth. The info panel shows rarity, biography, **operator level** (real
per-operator mastery earned by playing matches as that operator — 300
mastery XP per level), stat bars, ability + cooldown, signature weapon
with working weapon-switch chips (sets your starting weapon), and unlock
requirements. The 8-card operator collection (rarity, role, signature
weapon, lock/price/equipped state) switches the preview instantly;
arrows / ← → / flick also work. Animation preview buttons:
idle/walk/run/sprint/shoot/reload/victory/emote. RAVEN is free; the rest cost
**coins** earned from matches (15 per kill, 100 per win, 30 per loss —
you start with 600). Your equipped operator appears in the lobby profile
and in every match; bots use random distinct operators, and online
players see each other's operator + customization.

**Customization** (saved per operator in localStorage, visible in preview
and in-game): outfit colour schemes, mask style, helmet/headgear, glove
and boot colours, backpack, vest, weapon skins, and emotes
(Victory Raise / Salute / Void Dance — **B** or EMOTE button in-game,
cancelled by moving or shooting).

**Animations** are a procedural rig shared by you, bots and online players:
idle breathing, walk, run, sprint lean, jump, crouch, shooting recoil,
reload (hand + magazine), weapon-hold poses per weapon, victory raise on
the win screen, defeat fall, and emotes.

> **Honest model note:** there are **no GLB/GLTF model files** in this
> project (`models/` contains only a README) — no properly licensed
> realistic character assets were available, and random downloads would
> risk copyright/licence problems. The operators are original, detailed
> procedural models built in code (v1.2: smoother capsule limbs, rounded
> chest/shoulders, detailed faces with eyelids/cheekbones/lips, glove
> fingers, rounded boots, layered vests/gear, fabric bump texture) with
> realistic proportions. They are **not** photorealistic GLB scans. If you add your own properly
> licensed `models/<operator-id>.glb` (e.g. `models/nova.glb`), the
> selection screen loads it for the preview via GLTFLoader and falls back
> to the procedural model if anything fails — see `models/README.md`.
> In-game characters always use the procedural rig so animations,
> customization and performance stay consistent.

**Weapons:** VOID-AR auto rifle · VOID-SMG rapid fire · VOID-LONGSHOT
sniper (85 damage, deep zoom). Pick a starting weapon in the ARMORY;
switch any time with 1/2/3. Weapon skins come from operator customization.

Profile (name, level/XP, coins, unlocks, customization, per-operator
mastery, kills, matches,
wins) and settings (sensitivity, music/SFX volume, graphics quality,
invert Y, mute, bot difficulty, gyro aim, auto-fire, FPS counter,
touch button size/opacity, left-hand mode) are saved in your browser's localStorage. v1.0 profiles
migrate automatically (VANGUARD → RAVEN; GHOST/TITAN stay unlocked free).

## Multiplayer architecture (honest scope)

`backend/server.py` (Python + `websockets`) hosts rooms of 2–8 players.
Clients stream position/rotation; the **server owns health, kills and
score** and validates every hit claim (weapon cooldown, range from
server-known positions, same room, both alive) before applying damage,
then broadcasts hit/death/respawn. Dead players respawn after 3 seconds;
first to 10 kills wins the room match.

What multiplayer is **not** yet: a full online battle royale with
loot/zone sync — that is the v1.3–1.4 roadmap below. Online play today is
a real-time arena deathmatch in the same VOID CITY map. Operator +
customization sync to the room (server-whitelisted), and crouch/emote/
ability/firing/airborne animation state and jump height sync too. Online health is 100 for every
operator and heal/shield/damage-bonus abilities are visual-only online,
because the server owns health and damage — nobody can cheat stats.

## Deploy publicly on Render (free)

1. Create a **new** GitHub repository, e.g. `VOID-STRIKES-1`, and push
   this folder to it (keep it separate from any CHAOS X repo).
2. On [render.com](https://render.com): **New → Blueprint**, connect the
   repo. Render reads `render.yaml` (service `void-strikes-1`, free plan).
3. Deploy. Your game goes live at `https://void-strikes-1.onrender.com`
   (HTTPS + secure WebSocket `wss://` work automatically because the
   client connects to the same host).
4. Note: the free plan sleeps after inactivity, so the first visit can
   take ~30–60 seconds to wake up.

## Project structure

```
VOID-STRIKES-1/
├── frontend/          index.html, css/, js/ (app, characters, game, audio)
├── backend/           server.py (static + /health + WebSocket rooms)
├── assets/ models/ sounds/ maps/   README notes (procedural; optional .glb previews)
├── tests/             test_multiplayer.py (two-client WebSocket test)
├── requirements.txt   websockets
└── render.yaml        Render Blueprint (free plan)
```

## Tests

```bash
PORT=8899 python backend/server.py &        # terminal 1
VS1_PORT=8899 python tests/test_multiplayer.py
```

Checks `/health`, the lobby page, room create/join, position sync,
server-validated damage, cooldown + range rejection, and chat.

## Roadmap

| Version | Features |
|---|---|
| 1.0 | Homepage + playable 3D shooter (incl. online rooms) |
| 1.1 | 8-operator 3D character selection, customization, abilities, emotes |
| 1.2 | Premium Operators screen redesign: showcase, collection cards, rarity/biography/mastery, signature weapons, smoother models |
| 1.2.1 | Operators visual polish: framing (full body + platform), darker cinematic lighting (ACES, no cone wash), deeper outfit/weapon colours (BLAZE EMBER), serious faces, slimmer proportions (this release) |
| 1.3 | Public launch: quick match, invite links, share buttons, players-online, rematch |
| 1.4 | Installable PWA app: VOID STRIKES X logo/icons, manifest, service worker (offline single-player), install button (this release) |
| 1.5 | Proper game: gyro aim, jump/slide, grenades, barrels, pickups |
| 1.6 | Mobile polish + shooting pipeline (ballistics, recoil, lag compensation) |
| 1.7 | Smooth 60 FPS: dynamic resolution, graphics/FPS settings |
| 2.0 | VOID STRIKES X: rebrand, parachute drop, Solo/Duo/Squad BR with revive, 5-phase zone |
| 2.1 | Phase 2: drivable VOID BUGGY, BR loot (weapons/ammo/attachments/armor), airdrop, in-match inventory |
| 2.2 | Phase 3: ranked RP, leaderboard, online Duo/Squad |
| 2.3 | Phase 4: bigger 5-district BR map, shotgun + DMR, coin weapon skins |
| 2.4 | Phase 5: daily/weekly missions, BR day/night + weather, operator WRAITH, kill feed + Match MVP |
| 2.5 | Phase 6: Smooth+HD perf, low-end mode, error overlay, Battle Pass Season 1 |
| 2.6 | Phase 7: clan/friends lite, BR spectator + killcam, Gun Game vs bots, Aim Trainer (this release) |
| Next | Online BR sync |


## Phase 3 (v2.2.0) — Ranked, Leaderboard, Online Squad

- **Ranked RP** (`profile.rp` in localStorage, migrates to 0):
  SEASON 1 — VOID AWAKENING. Tiers: 🥉 Bronze 0 · 🥈 Silver 500 ·
  🥇 Gold 1200 · 💠 Platinum 2200 · 💎 Diamond 3500 · 🔥 Heroic 5200 ·
  👑 Grandmaster 7500. Formula: BR = placement points (45/32/24/16/10/5/2/0
  for #1–#8) + 6/kill (cap 48) + 15 win bonus; other modes incl. online =
  5/kill (cap 40, training cap 30) + 25 win bonus — minus a tier entry cost
  (0/4/8/14/22/32/45), so a poor finish at a high tier loses RP. Delta is
  clamped to [-60, +90] and RP is floored at 0. Tier shows in the lobby
  profile chip + stats, and the result screen animates the RP delta.
- **Leaderboard**: `GET /leaderboard` (top 50) + WebSocket `submit_result`
  (works before joining a room; the client reuses the room socket or opens a
  brief one after a match). Names are sanitized, RP/kills/wins clamped,
  submissions rate-limited, season-best per name. The board is **in-memory
  and resets on server restart** (labelled in the UI); RP itself is saved on
  the device. RP is client-trusted by design (no accounts/database).
  Auto-submit after matches can be turned off in Settings.
- **Online squad rooms**: host picks FFA (8), DUO 2v2 (4) or SQUAD 4v4 (8)
  before CREATE ROOM. Teams are balanced on join, friendly fire is blocked
  by the server, first team to 10 wins, teammates show ◆ green nameplates /
  minimap markers, team/all chat toggle in the room, rematch keeps teams.
  Quick Match is FFA only and never joins a team room.

Tests: `node tests/test_shooting.js` (ranked math) and, with the server
running, `python tests/test_multiplayer.py` (leaderboard submit/clamp/
rate-limit, 4-client duo: balanced teams, capacity, friendly-fire block,
team score, team chat routing, quick-match FFA-only).


## Phase 4 (v2.3.0) — Bigger BR Map, Shotgun + DMR, Weapon Skins

- **Bigger Battle Royale map**: BR arena half-extent 48 -> 72 (~2.25x area).
  Five named districts on the minimap + in-world signs: City Centre,
  Warehouse Yard (NW warehouses/crates), Ridge Hill (NE stepped sniper
  perch + rocks), Void Forest (SW instanced trees/rocks), River Bridge
  (SE river — wading slows you to 55%, bridge deck is dry, rails are
  cover). Ring roads connect districts; loot (47 spots), 6 buggies,
  barrels/pickups and spawns are spread across districts; enemy teams
  drop away from the player; parachute starts at 120m; zone scaled
  92 -> 64 -> 44 -> 28 -> 16 -> 8 with gentler early damage.
  Trees/rocks/windows/lamps are InstancedMeshes for phone FPS.
  **Other modes and online keep the original 48 map** (server map
  unchanged), so multiplayer balance/perf is untouched.
- **VOID-BREACHER shotgun** (key 4): pump, 8 pellets x 9 dmg, strong
  close falloff (6-26m, floor 18%), 6-shell tube, shell-by-shell reload
  + pump sounds, detailed model (tube mag, pump grip, shell rack).
- **VOID-MARKSMAN DMR** (key 5): semi-auto, 42 dmg, 10-round mag,
  mid/long falloff (55-130m), marksman scope model.
  Both are BR loot (guaranteed drops), Armory starting weapons, bot
  weapons (bots pick range/cadence per weapon), and server-validated
  online: shotgun pellets are burst-validated (8 claims / 150ms window,
  then pump cooldown; 9th rejected), DMR in the server damage table,
  cross-weapon switch cooldown capped at 0.30s. Lag-comp rewind applies
  to both exactly like AR/SMG.
- **Weapon skins**: 4 new coin-unlock skins in the Armory with preview
  cards — NEON PULSE 350, MAGMA CORE 500, ROYAL VOID 650, SPECTRE 800.
  Owned skins persist in `profile.unlockedSkins`; locked skins show
  🔒 in Customize and cannot be equipped until bought; server whitelist
  accepts the new skin ids for online sync. Existing 6 skins stay free.

## Phase 5 (v2.4.0) — Missions, Day/Night + Weather, WRAITH, MVP

- **Daily + weekly missions**: lobby mission board with progress bars and
  claim buttons. Daily: kills / headshot kills / revives / BR loot pickups /
  buggy distance. Weekly: wins / kills / BR top-3 finishes / headshots /
  buggy distance / revives. Rewards pay coins + RP on claim (once each).
  Boards live in the localStorage profile and reset by local date (daily)
  and Monday week (weekly); match-result stats feed progress and newly
  completed missions are announced on the result screen.
- **BR day/night + weather**: 5-minute day -> sunset -> night cycle with
  lerped sky/fog/sun/hemisphere lighting, lamp/window glow and stronger
  buggy headlights at night/fog. Each BR match rolls clear / rain / fog
  (possible one mid-match shift); rain is capped single-draw-call points
  (350 touch / 700 desktop) with synth rain/thunder audio, fog/rain/night
  shrink visibility, and a weather HUD shows phase + conditions. Settings
  toggle pins clear daylight for max visibility / FPS. Other modes and
  online are unchanged.
- **New 9th operator WRAITH** (MYTHIC, 1100 coins, DMR signature):
  original teal VOID VEIL outfit/bio/customization. Ability **VOID VEIL**
  (24s cooldown, 4s): +18% move speed, enemy bots far less accurate
  against you, silent footsteps. In bot rotation; server character/outfit
  whitelists accept her for online sync.
- **Kill feed + Match MVP**: icon/label/weapon kill feed for eliminations,
  headshots, downs, revives and run-overs with player highlighting; live
  damage/kill/revive tracking feeds a Match MVP card plus damage-dealt /
  headshot stats on the result screen.

Tests: `node tests/test_shooting.js` now also covers missions
(progress/claim/reset/clamp), day/night + weather math, MVP/kill-feed
logic and the 9-operator roster incl. WRAITH; multiplayer regression
covers WRAITH character/outfit sync.


## Phase 6 (v2.5.0) — Smooth+HD, Low-End Mode, Battle Pass

- **Performance**: central `perfProfile(settings, touch)` budget (DPR /
  particle caps, operator LOD touch detail 7m / mid 16m, shadow size,
  rain/star counts, fog, HUD interval). Dynamic resolution reacts every
  0.4s with bigger cuts when badly over budget and slow climb-back.
  Roof/crate trims and ring roads are single InstancedMeshes; lamp glow
  and river glints are single additive Points draws. Scene disposal on
  quit / before each match frees geometries/materials/textures.
- **Low-end mode** (Settings): DPR 0.75 touch, particle cap 8, LOD
  5/11m, no shadows/HD, fewer props, 256px ground texture, HUD 150ms.
- **Pause diagnostics**: FPS, frame avg/p95, graphics, low-end/HD state,
  resolution %, FPS target, frame-time graph with target line.
- **Error overlay**: hashed code `VSX-####`, message, RELOAD GAME and
  CONTINUE ANYWAY; boot errors and 7s loader stalls surface it instead
  of a frozen loader.
- **HD effects** (Settings Auto/On/Off; Auto = HD on PC, light glow on
  phone): richer sky gradient, sun/moon glow tracking the day cycle,
  ACES tone mapping, bloom-like glow sprites/points (no post chain),
  shadow tiers (touch High 512, desktop 1024, desktop High 2048
  PCFSoft), operator material sheen, brighter night windows.
- **Battle Pass Season 1**: 20 free tiers, 100 XP/tier, lobby pass
  screen with progress/claim. XP from matches (capped 180) + mission
  completions/claims. Rewards: coins, NEON PULSE / MAGMA CORE /
  ROYAL VOID / SPECTRE skins, VOID FLEX emote (tier 7), titles
  VOID ROOKIE/HUNTER/ELITE/GRAND VOID. Persisted on-device in
  `profile.pass` (device-local, like missions/RP).

Tests: `node tests/test_shooting.js` covers perf profile / dynamic
resolution / frame stats and Battle Pass tiers/rewards/claim/clamp;
multiplayer regression passes on the v2.5.0 server.


## Phase 7 (v2.6.0) — Clan/Friends, Spectator/Killcam, Gun Game, Aim Trainer

- **Clan / friends lite** (PLAY screen): clan tag (1–5 chars) + name +
  colour, clan XP from every match and clan levels (cap 30), friend list
  (add by name, `[TAG] name`, or `VOID-XXXXX` code) and your own shareable
  friend code. The tag shows in the lobby, on your in-game nameplate
  (coloured), in online rooms and on leaderboard submissions (server
  sanitizes tag/name, whitelists colour, clamps level). **Honest scope:**
  device-local only — no account database, so friends/clan do not sync
  across devices yet; the UI says so.
- **BR spectator + killcam lite**: a 4-second position ring buffer
  (player + bots) replays your last moments from the killer's side
  (skip/replay with the button or K), then you spectate living
  teammates/enemies (Q/E or ◀ ▶ cycle, touch buttons included) while the
  zone and match continue, until one team remains or you END MATCH.
- **Gun Game** (new mode, vs 7 bots): every kill advances your weapon
  SMG → Shotgun → AR → DMR → Sniper; a kill with the final weapon wins.
  Bots race the same ladder, respawns for everyone, HUD shows weapon
  x/5 + leader. Online rooms keep the server-validated FFA/duo/squad
  rules (no online Gun Game yet — labelled honestly in the mode card).
- **Aim Trainer** (Training Ground upgrade): 60s scored range — damage,
  headshot, range and streak bonuses, long-range targets, faster
  movers at high score, live streak/accuracy HUD and an S–E grade
  (S also needs ≥55% accuracy) on the result screen.

Tests: `node tests/test_shooting.js` covers clan/friend cleaning,
codes, dedupe, clan XP/levels; Gun Game ladder/finish/leader;
killcam ring-buffer trim + interpolation and spectator cycling;
aim-trainer scoring/grades. Multiplayer regression covers leaderboard
clan tag/name/colour/level sanitize+clamp on the v2.6.0 server.


## Phase 8 (v2.7.0) — Online BR Lite, Radio Quick-Chat, Motorbike, Achievements

- **Online BR lite** (ONLINE tab room types **BR SOLO** / **BR DUO**, up to
  8 real players): parachute spawns at district points (duo partners drop
  together), big 5-district map, **server-timed shrinking zone**
  (92 → 64 → 44 → 28 → 16 → 8, centre drift, zone damage server-side,
  parachuting players exempt above 25m), server-owned HP/death/placement,
  no respawns, last player (solo) / last team (duo, friendly fire off)
  wins, dead players spectate living fighters (killcam + Q/E cycle),
  late joiners spectate until rematch. **Honest limits:** loot is
  client-side fair-ish (weapons/ammo/attachments local; shield/grenade/
  armour pickups convert to medkits so nothing is a fake online effect;
  medkit/bandage heals are server-capped + cooldown). Vehicles stay
  single-player. Server LOS uses the base obstacle set, so district
  structures are client-raycast cover.
- **Radio quick-chat** (preset messages, no mic): keys **6** Enemy
  spotted, **7** Need help, **8** Let's go, **9** Revive me, **0** Loot
  here, **-** Get to zone, **V** / 📻 touch button opens the menu.
  Online: server whitelist + 1.2s rate limit, team-routed in team rooms.
  Squad modes: nearest ally bot replies in context and regroups/sprints
  to you on enemy/help/revive/go.
- **VOID BIKE motorbike** (BR/TDM/Survival): original procedural
  2-wheeler, faster than the buggy (34 vs 24 m/s), leans into steering,
  150 HP vs buggy 350, less damage absorption. **Buggy passenger seat:**
  nearest living ally boards when you drive, rides shotgun shooting at
  enemies, exits with you (or when the buggy explodes).
- **Achievements**: 20 achievements on the PLAY screen with progress
  bars, coin rewards paid once, unlock toast + result-screen summary.
  Cumulative stats from match results; existing profile totals (kills/
  wins/RP/operators/pass/clan) count retroactively. Device-local.

Tests: `node tests/test_shooting.js` covers radio, achievements
(retroactive/once-only/corrupt repair), online-BR winner/RP helpers,
bike specs/lean/physics. `tests/test_multiplayer.py` covers BR solo
(parachute spawns, zone broadcast, radio whitelist/rate limit,
server-capped heal + cooldown, placement/no-respawn, last-alive
match_over), BR duo pairs/friendly-fire/team radio, late-joiner
spectator, plus an in-process shortened-zone loop test proving shrink +
zone damage + last-alive win.

## Phase 9 (v2.8.0, hotfix v2.8.1) — Persistent Leaderboard + Visitor Counts

v2.8.1 storage hotfix: Upstash env values are cleaned (whitespace,
surrounding quotes, `KEY=`/`=` prefix, missing `https://`, `Bearer `)
and `/health` + `/stats` report a safe `storageError` category only
(`missing_url`/`missing_token`/`bad_url`/`auth_failed`/`network`/`ok`)
— never secret values.

- **Storage layer** (`backend/server.py`): when the Render env vars
  `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set (free
  Upstash Redis, REST API via stdlib urllib, debounced thread saves so
  the game loop never blocks), the ranked leaderboard and stats
  counters survive free-tier sleep/restart. Without the keys — or if
  Redis is unreachable — everything runs in memory exactly as before
  and `/health` honestly reports `"storage": "memory"`.
- **Counters**: total visits, visits per day (IST), unique anonymous
  devices (random device id generated on the device, SHA-256 hashed
  server-side, capped set; no IP or personal data stored), all-time
  peak players, matches played, rooms created.
- **Endpoints**: `POST /visit?id=<device id>` (once per session
  client-side + 10-minute server dedupe), `GET /stats`, `/health` now
  includes `storage` + `visits`. Lobby shows visits total/today + peak;
  the leaderboard note says "saved" only when storage is connected.
- **Setup (owner, one time)**: create a free database at upstash.com,
  copy its REST URL + token, paste them in Render → void-strikes-1 →
  Environment as the two env vars above, save (auto-redeploys). Keys
  live only in Render settings — never in code or GitHub.

Tests: `python tests/test_storage.py` (fake Redis transport, memory
fallback, visit dedupe, leaderboard/stats save-load roundtrip,
unreachable-Redis fallback).
