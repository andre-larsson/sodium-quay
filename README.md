# Sodium Quay

An on-rails light-gun shooter for the browser. The camera walks through a frozen container port at night. You aim, shoot the raiders, and spare the dock workers. There are three stages; the last one ends with a gunboat.

Play it at https://a403.space/sodium-quay/

## Controls

| Action | Input |
|---|---|
| Aim | Move the mouse |
| Shoot | Click, or tap on a touch screen |
| Reload | R, Space or right-click |
| Pause | P or Esc |
| Sound on/off | M |

Raiders in red coats fire when the brackets close on them. Workers in lime vests cost 1000 points and one health if you hit them. Teal cases give a med kit, a weapon or a heat sight. The heat sight shows the port as a heat camera for 12 seconds: people glow, so raiders are easy to find in the fog. Dock workers glow too; their vest and hard hat stay dark. Yellow drums explode.

## Commands

```bash
npm install
npm run dev       # dev server with hot reload
npm run lint
npm run build     # output in dist/
npm run preview   # serves the build at http://localhost:4173/sodium-quay/
```

## How the code is organized

The game is plain JavaScript modules with three.js. It has no framework and no asset files: textures are drawn on canvases and all sound is synthesized.

The look is a mid-1990s 32-bit console. The 3D view is drawn about 240 pixels high and enlarged with sharp pixels, the colours are dithered down to 15 bits, the textures are small, grainy and unsmoothed, and fog closes the distance. `LINES` in `src/gfx.js` sets the height.

| File | Contents |
|---|---|
| `index.html` | The page: HUD and menu markup |
| `src/main.js` | Entry point and the frame loop |
| `src/state.js` | Shared state: `game`, `pl` (player), `world`, `rail`, difficulty and weapon tables |
| `src/stages.js` | The three stages: scenery builders and the rail (camera stops and waves) |
| `src/rail.js` | The camera walk and wave timing |
| `src/figures.js` | Raiders and dock workers: models and behaviour |
| `src/boss.js` | The gunboat |
| `src/combat.js` | Shooting, reloading, damage, score, explosions, projectiles |
| `src/props.js` | Containers, cover, drums, supply cases, lamps, glass |
| `src/world.js` | Building blocks (`box`, `part`, `glow`) and the entity list |
| `src/effects.js` | Particles, flashes, snow |
| `src/hud.js` | HUD, menu screens, and the 2D overlay (crosshair, warning brackets) |
| `src/flow.js` | Title, stage start, tally, game over, pause |
| `src/input.js` | Pointer, keyboard and button handlers |
| `src/audio.js` | Sound effects and music |
| `src/assets.js` | Generated textures, shared materials and geometry; what each material looks like in the heat sight |
| `src/gfx.js` | Renderer, scene, camera, lights; the low-resolution screen with its dither and heat-sight shader |
| `src/debug.js` | Test hooks, loaded only with `?debug=1` |

## Changing a stage

Stage layouts and waves are data in `src/stages.js`. The comments at the top of that file and of `src/figures.js` explain the format.

After a change, open the page with `?debug=1` and run this in the browser console:

```js
sodiumQuay.check()
```

It returns a list of targets that are hidden or off screen from where the camera stops, and of places where the walk passes through scenery. An empty list means the layout is sound. `sodiumQuay.go(stage, node)` starts a game at a given camera stop.
