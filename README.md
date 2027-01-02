# Sodium Quay

An on-rails light-gun shooter for the browser. The camera walks through a frozen container port at night. You aim, shoot the raiders, and spare the dock workers. There are three stages; the last one ends with a fight against the gunboat Motorslup.

Play it at https://a403.space/sodium-quay/

## Controls

| Action | Input |
|---|---|
| Aim | Move the mouse |
| Shoot | Click, or tap on a touch screen |
| Reload | R, Space or right-click |
| Pause | P or Esc |
| Skip the opening of a stage | Click, tap, Space or Enter |
| Menus | Click or tap; or the arrow keys, then Enter |
| Sound on/off | M |
| How much the announcers say | "Full" or "Default", on the title screen and the pause screen |

Sound starts with your first click, tap or key press. Every stage waits at its first camera stop until its opening has been said: the stage and the radio's briefing, about 6 seconds, and the game's name before them in a new game, about 9 in all. With the sound off it does not wait. The game has two announcers. He calls the game's name, the stages, the gunboat's warning and the end of a stage; she calls what happens in play: power-ups, reload, low health, a dock worker hit. They take turns to praise a combo. By default ("Default") he says the game's name and each stage's number, and she says nothing; on "Full" both say all of those lines. The radio, the raiders and the dock workers always speak. The choice is saved in the browser.
Raiders in red coats fire when the brackets close on them. Workers in lime vests cost 1000 points and one health if you hit them. Teal cases give a med kit, a weapon or a heat sight. The heat sight shows the port as a heat camera for 12 seconds, and fades to the normal view over the last second and a half (`HEAT_FADE` in `src/state.js`): people glow, so raiders are easy to find in the fog. Dock workers glow too; their vest and hard hat stay dark. Yellow drums explode.

The gunboat Motorslup waits at the end of the pier. Its hull is armoured, and its rockets can be shot down. The blue core on its cabin roof is behind shutters, which open while its gun winds up. Hit the core then: the gun jams, the boat stalls for about three seconds, and the open core takes five times the damage. The fight has three parts, marked on the boat's health bar. Each part is faster and has more rockets, and at the start of the second and the third, raiders climb onto the pier.

**High scores.** The title screen has a board of the ten best runs for each difficulty. A run has one row, with its best score, also when you retry a stage. The row is saved after every stage and at game over, and you can type a name for it when the run ends. The boards are kept in the browser's `localStorage`, so they are not shared between players or devices. A run you leave from the pause screen keeps what it had after its last cleared stage.

## Commands

```bash
npm install
npm run dev       # dev server with hot reload
npm run lint
npm run build     # output in dist/
npm run preview   # serves the build at http://localhost:4173/sodium-quay/
npm run check:sound   # checks the sound in a headless Chrome; needs `npm run dev` running
```

## How the code is organized

The game is plain JavaScript modules with three.js. It has no framework. Textures are drawn on canvases. Web Audio combines synthesized music and effects with recordings in `public/talk/`, `public/guns/` and `public/sound/`.

The title screen is a quayside sign: the name on split-flap lettering, a window where a heat camera watches the pier, and the menu on yellow and steel plates. It is HTML and CSS. The window shows the last stage, drawn by the game; `viewWindow` in `src/gfx.js` puts the 3D view there. The tally, game over and pause screens use the same flaps and plates in a panel at the left.

The look of the 3D view is a mid-1990s 32-bit console. The 3D view is drawn about 240 pixels high and enlarged with sharp pixels, the colours are dithered down to 15 bits, the textures are small, grainy and unsmoothed, and fog closes the distance. `LINES` in `src/gfx.js` sets the height.

| File | Contents |
|---|---|
| `index.html` | The page: HUD and menu markup |
| `src/main.js` | Entry point and the frame loop |
| `src/state.js` | Shared state: `game`, `pl` (player), `world`, `rail`, difficulty and weapon tables |
| `src/stages.js` | The three stages: scenery builders and the rail (camera stops and waves) |
| `src/rail.js` | The camera walk and wave timing |
| `src/figures.js` | Raiders and dock workers: models and behaviour |
| `src/boss.js` | The gunboat Motorslup and its fight |
| `src/combat.js` | Shooting, reloading, damage, score, explosions, projectiles |
| `src/props.js` | Containers, cover, drums, supply cases, lamps, glass |
| `src/world.js` | Building blocks (`box`, `part`, `glow`) and the entity list |
| `src/effects.js` | Particles, flashes, snow |
| `src/hud.js` | HUD, which menu screen shows, and the 2D overlay (crosshair, warning brackets) |
| `src/menu.js` | The menus' sign: split-flap lettering, the worn-steel texture, the "How to play" and "High scores" sheets, arrow keys |
| `src/scores.js` | The high scores: the boards in `localStorage`, the name field, the rows of the sheet |
| `src/flow.js` | Title, stage start, tally, game over, pause |
| `src/input.js` | Pointer, keyboard and button handlers |
| `src/audio.js` | Sound effects, and the mixer that effects, voices and music play through |
| `src/voice.js` | Spoken lines: loading, the arcade effects for each speaker, the announcers' queue, barks |
| `src/music.js` | The soundtrack: tells the musicbox player which cue and intensity the game is in |
| `music/sodium-quay.scrim` | The score |
| `talk/script.txt` | Every spoken line, and who says it |
| `vendor/musicbox/` | The [musicbox](https://github.com/andre-larsson/musicbox) player, copied in (Apache 2.0) |
| `tools/` | The voice tools (`talk.py`, `talk_drama.py`), the sound check and the music check; not part of the build |
| `src/assets.js` | Generated textures, shared materials and geometry; what each material looks like in the heat sight |
| `src/gfx.js` | Renderer, scene, camera, lights; the low-resolution screen with its dither and heat-sight shader |
| `src/debug.js` | Test hooks, loaded only with `?debug=1` |

## Sound

`src/audio.js` places effects left or right by where their source is on screen, with a shared reverb. Gunfire layers short CC0 recordings from `public/guns/` over synthesized bass and mechanical sounds. The raiders share the carbine sample. Motorslup has its own cannon, with the pitched-down shotgun as a fallback. Shots play entirely through synthesis while a recording loads or if it fails. See `public/NOTICE.txt` for sources.

The 20 OpenAI Sound recordings in `public/sound/` cover the harbour, reloads, steps, steel impacts, breaking glass, explosions and Motorslup. Each reload fits its weapon's reload time. Each step file holds four 400 ms takes. The latch file has three 600 ms takes and the ice file has three one-second takes. The four stereo loops play from 0.5 to 8.5 seconds, with a crossfade baked into the join. Keep those timings when replacing recordings.

Each stage blends recordings with Web Audio synthesis. Quay 7 keeps its gusts and distant diesel under the recorded wind and latch. Shed C mixes ventilation with fluorescent hum and muffled wind. Pier End mixes water and ice with wind and the freighter rumble. Motorslup's diesel follows the boat and fades out when the engine stalls. Radio calls and attack warnings turn down the ambience independently of the shots. The browser remembers mute. The walk sets the footstep sound and timing. Scenery uses `surface` for bullet impacts (`metal` by default on boxes, `wood`, `concrete` or `water`). A shotgun blast plays at most two different surface sounds.

To listen in isolation, open `?debug=1`, click the title screen to start audio and run `sodiumQuay.music(null)` followed by `sodiumQuay.ambience('yard')`, `sodiumQuay.ambience('shed')` or `sodiumQuay.ambience('pier')`. On the shed bed, `sodiumQuay.ambienceCue('blackout')` previews the power cut and fan rundown for the planned blackout. Run `sodiumQuay.title()` and `sodiumQuay.music()` to restore the title mix.

**Voices.** Five kinds of speaker: two arcade announcers (a man, and a woman for what happens in play), the raiders, the dock workers, and port control on the radio. `talk/script.txt` holds every line, and says who voices each speaker. A call can have numbered variants (`holdfire.1`, `holdfire.2`...): `say('holdfire')` picks one, never the same twice running. The clips in `public/talk/` are clean speech.

A speaker with a `drama` line in the script is voiced by [Fish Audio Drama 3](https://huggingface.co/fishaudio/drama-3), run locally (it needs a 24 GB GPU and about 36 GB of free memory). Drama 3 has no fixed voices. It designs one from a written description, and it clones a voice, with its delivery, from a clip. So each speaker has a reference clip in `talk/refs/`, and every line is cloned from it with a direction such as `[low, menacing growl]` in front:

```bash
../drama3-tts/.venv/bin/python tools/talk_drama.py --design   # a voice for each speaker that has none (DESIGN in the tool)
../drama3-tts/.venv/bin/python tools/talk_drama.py            # four takes of every line that lacks them, checked, one picked
../drama3-tts/.venv/bin/python tools/talk_drama.py --report   # which lines have a passing take
../drama3-tts/.venv/bin/python tools/talk_drama.py --use announcer=1   # take another candidate as a speaker's voice
```

`--design` writes every candidate, with a few game lines cloned from it, to `talk/audition/drama/`, and an `index.html` there to play them. It picks by measurement; `--use` overrules it by ear. After `--use`, render that speaker's lines again. A take passes when [whisper.cpp](https://github.com/ggml-org/whisper.cpp) hears its words (and hears Quay as "kway", not "key"), it has no whistle and no long silence, and it still sounds like the reference.

Every line is also rendered with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), which runs on the CPU. `tools/talk.py` does that, and packs both sets:

```bash
../kokoro-tts/.venv/bin/python tools/talk.py            # needs a Kokoro install at ../kokoro-tts or $KOKORO_DIR
../kokoro-tts/.venv/bin/python tools/talk.py --check    # also has whisper.cpp transcribe every clip
../kokoro-tts/.venv/bin/python tools/talk.py --preview  # also writes talk/preview.mp3, every line in order
../kokoro-tts/.venv/bin/python tools/talk.py --audition # writes talk/audition/: other Kokoro voices to compare by ear
```

`public/talk/` is the game's set: Drama 3's picked takes, and Kokoro's clips for a speaker without a `drama` line. `public/talk/kokoro/` is Kokoro's set of every line. Add `?voices=kokoro` to the address to play the game with it and compare. A Kokoro voice is one of Kokoro's or a blend of them, such as `am_onyx*0.5+am_adam*0.5`. Quay is said "kway" in every line.

The arcade sound is added in the browser, so it can be tuned without rendering again. `PROFILE` in `src/voice.js` has the settings for each speaker: the sample rate and number of bits the clip is crushed to, the band it plays in, the drive, the echo, and the radio's static.

**Music.** `music/sodium-quay.scrim` is a [musicbox](https://github.com/andre-larsson/musicbox) score with six cues: `title`, `patrol`, `combat`, `boss`, `clear` and `over`. It has three layers. The combo multiplier raises the intensity, and so does low health. The music heats up at once and cools down slowly (`musicFollow` in `src/music.js`): the fight's cue stays through the short walks between waves, and the intensity falls one step only after the game has asked for less for 8 bars. To hear the score, or to edit it:

```bash
npx -y github:andre-larsson/musicbox check music/sodium-quay.scrim   # errors, warnings and an analysis
npx -y github:andre-larsson/musicbox link music/sodium-quay.scrim    # a link that opens it in the editor
```

**Checking.** `npm run check:sound` plays the game in a headless Chrome. It checks that every voice line loads, that the music follows the game, and that pause holds the sound. It prints the level of each bus. With `-- --hear` it also records voices over combat music and gunfire, and has whisper.cpp transcribe the recordings. It cannot tell whether anything sounds good. `npm run check:voices` plays every line alone through its effects, prints how loud it comes out, and has whisper.cpp transcribe it (`-- --voices kokoro` for Kokoro's set). `npm run check:music` has a bot play for a few minutes and counts how often the cue and the intensity change, against how often the game asks for a change.

With `?debug=1`, `sodiumQuay.say('reload')` (or `'reload.2'` for one variant), `sodiumQuay.bark('raid.see.1')`, `sodiumQuay.sfx.boom()` and `sodiumQuay.music('boss', 2)` play single sounds from the console. On the dev server, `sodiumQuay.audition('announcer.michael')` plays a clip from `talk/audition/` through the announcer's effects, and `sodiumQuay.audition('radio.kore', 'radio')` through the radio's. `sodiumQuay.audition('drama/announcer.s2')` does the same for a Drama 3 candidate.

Credits for the music player and the voices are in `public/NOTICE.txt`.

## Changing a stage

Stage layouts and waves are data in `src/stages.js`. The comments at the top of that file and of `src/figures.js` explain the format.

After a change, open the page with `?debug=1` and run this in the browser console:

```js
sodiumQuay.check()
```

It returns a list of targets that are hidden or off screen from where the camera stops, and of places where the walk passes through scenery. An empty list means the layout is sound. `sodiumQuay.go(stage, node)` starts a game at a given camera stop. The check also covers the raiders that come onto the pier during the gunboat's fight (`crew` in the last rail node). `sodiumQuay.go(2, sodiumQuay.bossNode(2))` starts at the gunboat, and `sodiumQuay.boss()` gives its health and the part of the fight.
