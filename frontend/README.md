# frontend/
- `index.html` — lobby, character selection screen + HUD shell
- `css/style.css` — black / dark-grey / red theme
- `js/characters.js` — 8 original operators: roster/abilities, procedural
  3D models, customization options, animation rig (v1.1)
- `js/app.js` — profile/coins/unlocks, 3D operator preview + customization
  UI, settings, mode/armory screens, online rooms
- `js/game.js` — Three.js third-person shooter (all modes, abilities,
  crouch, emotes)
- `js/audio.js` — synthesized WebAudio SFX + music
Three.js loads from CDN, so the first load needs internet. GLTFLoader is
loaded as an optional module for `models/<operator-id>.glb` previews;
failure falls back to procedural models.
