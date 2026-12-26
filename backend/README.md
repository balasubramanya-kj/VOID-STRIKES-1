# backend/
`server.py` — one Python process serving the frontend, `/health`,
optional `/models/<operator-id>.glb` previews, and the WebSocket
multiplayer (`/ws`): rooms of 2–8 players, position + animation-state
sync, chat, operator/customization sync (server-whitelisted), and
server-validated hits (server owns health/kills/score; online HP is 100
for every operator).
Run from the project root: `python backend/server.py`
