# Game notes

Working notes for the next session. Not documentation: the README has that.

## Look: 32-bit console (chosen 2026-12-20)

André chose `console-1` from round 3 (`assets-src/mockups/console-1.png`, top right of `sheet-round3.png`) as the look, and the `thermal` view from round 2 as a timed power-up. Both were built on 2026-12-20. The mockup rounds below are kept as the record of how the choice was made. Git holds the three comparison sheets, the two chosen images and the requests; the other mockup images are ignored (`assets-src/mockups/.gitignore`) and exist only on the machine that generated them.

What is built:

- **Low-resolution screen** (`src/gfx.js`): the view is drawn about 240 lines high (188 to 270, so that each pixel covers a whole number of screen pixels), enlarged with sharp pixels, and dithered to 15-bit colour.
- **Textures** (`src/assets.js`): grainy 64-pixel canvas textures with no smoothing for containers, ground, crates, drums and pallet loads.
- **Fog**: denser in all three stages (`env` in `src/stages.js`); the lights are brighter to make up for the darker textures.
- **People** (`src/figures.js`): prisms with a painted face or balaclava, quilted coat, boots and a blob shadow. Hit boxes and behaviour are unchanged.
- **Heat sight**: a teal case with a sight icon, one per stage. It lasts 12 seconds (`HEAT_TIME` in `src/state.js`). Materials carry a `heat` value; see the comment above `heatReg` in `src/assets.js`.

Not done, and worth asking André about:

- **Targets are still small.** At 240 lines a raider 20 m away is about 17 pixels high, so the face and coat detail only shows up close. The mockup has people nearer the camera. That is a change to camera stops and waves in `src/stages.js`.
- **No vertex wobble or texture warping.** Both are typical of the hardware and were left out as optional.
- **The HUD and menus are still sharp, full-resolution text.** The mockup's HUD was a placeholder, so this was not changed.
- **Fog is lighter than in the mockup**, so that far raiders stay visible.
- **Not checked by a person**: how the look feels in motion, and whether the heat sight's 12 seconds and one case per stage are right.

Verified on 2026-12-20 in headless Chrome: `sodiumQuay.check()` returns `[]` at 16:9 and 667:375, shooting the heat case switches the sight on and it ends on time, and loading a stage while it is on restores the normal colours.

## Look: how it was chosen

### Constraints

| Constraint | Value |
|---|---|
| Engine | three.js (WebGL) with Vite; see `src/gfx.js` |
| Camera | 3D, first person on a rail, eye height 1.65 m, about 60° vertical field of view at 16:9 |
| Targets | Desktop browsers, and phones held in landscape. Smallest screen: about 667×375 |
| Aspect ratio | Fluid, designed for 16:9. Portrait is not supported |
| Native resolution | When the mockups were made: none, the game rendered at the screen's resolution. Now about 240 lines |
| Palette | None fixed. Current colours: night teal `#0d2029`, amber `#ffb03a`, signal red `#ff5a36`, lime `#c6f432` |
| How art is made | All in code today: box geometry and canvas textures, no image or model files |
| Renderer features in use | Fog, a hemisphere light, a directional light, one point light for muzzle flashes. No shadows or post-processing |
| Input | Mouse, or touch on phones; the HUD buttons sit at the bottom right |

### Round 1 mockups

One scene of play in four styles, two takes each. All eight were generated on 2026-12-20 and are waiting for André to look at them: open `assets-src/mockups/sheet-round1.png`. Requests and the file naming are in `assets-src/mockups/prompts.md`. `current-play.png` is a screenshot of the game as it is, for comparison; it is the last image on the sheet.

The four styles came out closer to each other than the requests asked for. All eight read as detailed pixel art. `flat` still has shading and rib detail, and `prerender` is not visibly smooth CG once fitted to 426×240. If the choice is hard to make from this sheet, regenerate with stronger style wording before choosing.

### Round 2 mockups

André asked for more variation and more different styles (2026-12-20). Round 2 leaves the 32-bit-era brief: eight styles, one take each, the same scene. Open `assets-src/mockups/sheet-round2.png`; it ends with `textured-1` from round 1 and the current game. No style is chosen yet.

| Style | What it is | What it would need from the game |
|---|---|---|
| `facet` | Untextured flat polygons, crisp, full resolution | Flat-shaded solid-colour materials in place of the canvas textures. All in code; the smallest change from today |
| `ink` | Cel shading with black outlines and halftone shadows | A two-step toon material, an outline pass and a halftone shader. All in code |
| `vector` | Glowing wireframe lines on black | Edge-line geometry and a bloom pass. All in code. Objects are see-through, so cover is harder to read |
| `onebit` | Amber on black, dithered, 426×240 | A low-resolution render target and a dither shader. All in code. Raiders and workers differ only by shape; in the mockup the raiders are hard to see |
| `cutout` | Cardboard shooting-gallery diorama with standee figures | Flat panels with painted textures, and painted character art as billboards. The painted look is more than canvas code draws today |
| `print` | Screen print in six flat inks | Unlit flat materials, light cones as geometry, a shader that maps to the six inks. All in code |
| `thermal` | False-colour heat camera | A heat value per material and a colour-ramp shader. All in code. Raiders and workers differ only by shape; it could also be a scope mode and not the whole look |
| `miniature` | Photographed tabletop model with toy figures | Lit glossy materials, shadow maps, a depth-of-field pass and detailed models. Heavy for phones; not possible in the game as it is |

Things the image model added that the requests did not ask for: torch beams in `facet`, a ship and a second light cone in `print`.

### Round 3 mockups

André asked for a look more inspired by Time Crisis and the Die Hard game (2026-12-20). Round 3 takes the rendering traits of that hardware generation only: the requests do not name the games, and the setting, characters and HUD stay the game's own (see `AGENTS.md`). Open `assets-src/mockups/sheet-round3.png`. No style is chosen yet. Unlike round 1, these read as real-time polygon graphics and not as pixel art.

| Style | What it is | What it would need from the game |
|---|---|---|
| `arcade` (3 takes) | Mid-1990s arcade board: 480 lines, slightly blurry filtered textures, Gouraud shading, bright saturated colours, blob shadows | A 480-line render target, small canvas textures with linear filtering, vertex lighting (Lambert), a blob shadow per person, lamp glow as a flat disc, a gradient sky |
| `console` (3 takes) | 32-bit home console: 240 lines, blocky unfiltered grainy textures, dithering, dark short-range fog | A 240-line render target scaled up with nearest filtering, tiny canvas textures with nearest filtering, a dither pass, denser fog. Optional: a vertex-snapping and texture-warping shader |
| `arcade-close-1`, `console-close-1` | The same looks with one raider close to the camera, about 40% of the screen height, with a muzzle flash | A change to stage layouts and waves in `src/stages.js`, not only to the look: today's targets are small and far away |

Both looks need proper low-polygon people: tapered limbs, a head with a face texture, about 250 to 400 triangles. Today's people are boxes. The grainy photo-like textures in the mockups are more than canvas code draws; image files for textures need André's permission (see `AGENTS.md`).

The skill's `codex_image.sh` and `codex_image_queue.sh` hang when Codex inherits an open input stream. Run them with `</dev/null`.

| Style | What it would need from the game |
|---|---|
| `textured` | A low-resolution render target, unfiltered small textures, vertex lighting, a dither pass. Textures can stay generated in code |
| `sprites` | The same world as `textured`, plus generated character art: sprite frames for each pose, shown as billboards |
| `prerender` | Painted or rendered backdrops per camera stop, or baked textures. Fits poorly with a camera that walks freely |
| `flat` | Vertex colours only. All in code; closest to the current look |
