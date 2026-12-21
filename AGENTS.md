# AGENTS.md instructions for sodium-quay

<INSTRUCTIONS>
- Primary goal: Sodium Quay, an on-rails light-gun shooter, published at https://a403.space/sodium-quay/ and linked from the root site.
- Repository: project GitHub Pages site (Vite, plain JavaScript modules, three.js; no framework; `base: "/sodium-quay/"`).
- Build: `npm run build` (output in `dist/`).
- Lint: `npm run lint`.
- Preview/dev: `npm run dev`; `npm run preview` serves the build at http://localhost:4173/sodium-quay/.
- Tests: No dedicated test suite. After a change to a stage layout or a wave, open the page with `?debug=1` and run `sodiumQuay.check()` in the console; it must return an empty list. Then play the changed stage. After a change to sound, run `npm run check:sound` with `npm run dev` running (see "Sound" in `README.md`).
- Deploy: `.github/workflows/pages.yml` lints, builds and deploys `dist/` on push to `main`.
- Code map: see "How the code is organized" in `README.md`. Stage layouts and waves are data in `src/stages.js`.
- Art and sound: art and sound effects are generated in code (canvas textures in `src/assets.js`, Web Audio in `src/audio.js`). The music is a musicbox score, `music/sodium-quay.scrim`. The spoken lines are the one kind of asset file: `talk/script.txt` is rendered with Fish Audio Drama 3 (`tools/talk_drama.py`) and with Kokoro, and `tools/talk.py` packs both into `public/talk/` (see "Sound" in `README.md`). Keep the "Built with Fish Audio" credit on the title screen and in `public/NOTICE.txt` while Drama 3 voices ship. Do not add image files, or audio files of any other kind, without asking.
- The game is an original work. Keep its own name, setting, characters and look; do not copy another game's.
</INSTRUCTIONS>
