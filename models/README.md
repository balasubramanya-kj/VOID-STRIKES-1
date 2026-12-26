# models/ — optional GLB operator previews (v1.2)

**Current model status: this folder contains no GLB/GLTF files.**
All 8 operators are **original procedural models** built in code
(`frontend/js/characters.js`, smoother detailed rigs as of v1.2).
No properly licensed realistic GLB assets were available in the build
environment, and downloading random models would risk copyright/licence
issues — so none were downloaded. No model files are required and no
copyrighted assets are used. The hook below is the supported path to
true licensed GLB models.

## Optional: your own GLB preview model

Drop a properly licensed / original GLB here named after the operator id:

```
models/ghost.glb   models/raven.glb   models/venom.glb  models/phantom.glb
models/titan.glb   models/nova.glb    models/blaze.glb  models/shadow.glb
```

When the game is served by `backend/server.py`, the OPERATORS selection
screen lazy-loads `models/<operator-id>.glb` (only for the operator
being viewed) with
Three.js GLTFLoader for the rotating preview (auto-scaled to ~2.05 m).
If the file is missing, the loader CDN is unreachable, or loading fails,
the procedural model is used instead — the game never breaks.

Notes / honest limits:
- GLB models are **preview-only**. In-game characters always use the
  procedural rig, because gameplay animations (walk/run/crouch/reload/
  emotes), customization (outfit/mask/helmet/…) and browser performance
  are built around it. A GLB without matching rigging would not animate.
- GLB animations embedded in the file are not played in the preview.
- Only add models you made or have a licence for. Do not rip characters
  from Free Fire, BGMI, Call of Duty or any other game.
