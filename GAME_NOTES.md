# Game notes

Working notes for the next session. Not documentation: the README has that.

## The opening waits, and the heat sight fades out (built 2026-12-27)

André: "make sure initial spoken audio length (when starting new game), ends before actual game begins. also, make transition of heat vision to normal vision less disruptive."

- **Opening.** The voices ended 12.8 s after Start, and the first raiders came at 4.1 s. Now the camera stands at its first stop until the voices have ended (`game.opening`, `railUpdate` in `src/rail.js`); the walk starts then, and the raiders come 1.8 s later. Claude's choices: a click, a tap, Space or Enter skips the opening, and there is no shooting during it, so a skip is not a missed shot.
- Every stage start waits, retries too. The first version waited only in a new game; André then said yes to the rest, and asked to "also shorten the speech".
- **Shorter lines.** The announcer no longer names the place, which the banner shows and the radio says: "Stage one.", "Stage two.", "Final stage." The radio lost "Inspector," (stage 1), "Check your targets." (2) and "Last stop," (3), and its pauses are at most 0.22 s. A new game's opening went from 12.4 s to 8.6, a retry of stage 1 from about 10 to 6, and stages 2 and 3 from 9 to 10 down to about 5.5.
- Those six clips are not new renders: they are cut out of the Drama 3 takes of the longer lines, on the CPU, as the GPU was in use. All four takes of each were cut and put in `talk/.cache/drama` under the new lines' keys, and `tools/talk_drama.py --recheck` and `--second` checked them and picked; all 24 pass. For stage 3's radio line take 1 was set by hand: through the radio's effects whisper's small model heard "crater" for "freighter" in the picked one. If a line ends too abruptly by ear, delete its takes there and run `tools/talk_drama.py` to render it anew. Kokoro's set was rendered from the new text.
- **Heat sight.** It ended with 1.5 s of rising static and then a cut in one frame. Now both views are drawn for the last 1.5 s and the screen blends from one to the other, without static. The switch-off sound comes as the fade starts. The switch-on is as it was: a cut with a short burst of static.
- Measured in headless Chrome as the mean change of a pixel from one frame to the next (0 to 255): the static rose from 5 to 37 and the cut was 50; now it stays at about 5 or below, but for camera shake.

Not checked: by hand, or on a phone, where the fade draws the scene twice for 1.5 s.

## High scores (built 2026-12-22)

André asked for a leaderboard in `localStorage`. Before this the game kept one number, the best score. How it works is in `README.md` and at the top of `src/scores.js`.

Claude's choices, for André to overrule:

- It is called "High scores" and not "Leaderboard": the name has to fit the sign's 11 tiles, and the board is not shared with anyone.
- One board of ten for each difficulty, as the score does not count the difficulty.
- One row for each run. A retried stage raises the run's row and never adds one, and the row does not say how many retries it took.
- The name is asked for at game over and after the last stage, not between stages. The name typed last is filled in. The main button keeps the focus, so a player who does not care can go straight on.
- The old best score is still at the foot of the title. It is not on a board, because the game did not save its difficulty.

## The gunboat: Motorslup, and a fight in three parts (built 2026-12-21)

André: "can you make the final boss a bit harder, more involved. also rename the boss boat to Motorslup". Nobody has played the result; a bot has (see below).

**The name.** The gunboat was Skarv. It is now Motorslup: on the health bar ("Gunboat Motorslup"), the banners, and the radio's two lines. Claude's reading: Motorslup is the boat's name, and "Gunboat" stays as what it is. The voices say "motor-sloop": the Swedish word, as an English speaker would say it (`[Motorslup](/mˈOtəɹslˌup/)` for Kokoro, `respell motorslup motorsloop` for Drama 3). The captions show "Motorslup". If André wants "slup" to rhyme with "cup", or wants the label to be only "Motorslup", those are small changes; the three radio lines would be rendered again.

**The old fight** took about 10 seconds with the pistol and 5 with the carbine: the boat had 40 health on Inspector and every hit on the hull took 1.

**The new fight** (`src/boss.js`; the numbers are `PARTS`, `STALL` and `CORE` there, and `boss` in `DIFF` in `src/state.js`):

- Health 105 / 160 / 195 (Deckhand / Inspector / Harbor master). A hit on the hull takes 1.
- The blue core is behind shutters. They open while the gun winds up. A hit on the core then jams the gun, as before, and now also stalls the boat for 3.2 seconds: it stops, it holds its fire, and the core stays open. A hit on the open core takes 5. Before, the core took 3 at any time.
- Three parts, by health: above two thirds, above one third, the rest. The bar has a mark at each. Speed, rockets in a volley (1, 2, 3; a volley fans out) and the time between gun bursts change with the part. The boat smokes in the second part, and burns and lists in the third.
- Raiders come onto the pier as the second and the third part start (`crew` in the last rail node, `src/stages.js`): two grunts over the pier's edge, then a grunt 4 m from the camera and a heavy who runs in from the pier's end. Yellow ladder tops mark the three places at the edge. When the boat sinks, the raiders still up leave.
- A stall ends when the next part starts, so one stall cannot take the boat through two parts.
- Radio: a new line as the second part starts ("Raiders climbing onto the pier! Watch the edge."); "She's taking on water" moved from half health to the start of the third part. The opening line now says when to hit the core.

**Measured with bots** (headless Chrome, pistol, full health at the start, 3 fights each). The "average" bot fires 3 shots a second, hits 75% of them and the open core 45% of the time; the "good" bot 4.5 a second, 90% and 75%; the "weak" bot 2.2 a second, 60% and 25%.

| | Deckhand | Inspector | Harbor master |
|---|---|---|---|
| weak | wins 1 fight of 2 (66 s, loses 4 of 8 health) | dies, with the boat at 18% to 63% | dies, with the boat at 37% to 43% |
| average | wins in 39 to 44 s, loses 1 or 2 | wins in 49 to 64 s, loses 1 to 4 of 6 | wins 1 fight of 3 (64 s, loses 4 of 5); in the others the boat is at 5% and 9% |
| good | wins in 21 to 22 s, loses 0 | wins in 28 to 34 s, loses 0 or 1 | wins in 31 to 36 s, loses 0 |

Deckhand was measured with 2 fights each. With a full carbine, held, the average bot wins on Inspector in 18 to 26 s. The bots do not shoot supply cases, so the med kit at the boat (below) is not in these figures. A bot knows at once what is on screen, so a person will do worse than the bot of the same aim. The bot scripts were in the session's scratch folder and are not kept; `sodiumQuay.boss()`, `sodiumQuay.weapon(k)` and `k` in `sodiumQuay.targets()` were added for them and stay.

**For André to judge:** is this "a bit" harder, or too much? The quick levers: `boss` in `DIFF` (health), `CORE` and `STALL`, `wind` in `PARTS` (how long the core is open before the gun fires), and the `crew` lists. A player who dies at the boat starts the pier again. A med kit (+2 health) is now on the pier in view at the boat; it can also be shot from the stop before.

**Voices.** `radio.boss`, `radio.sunk` and the new `radio.crew` were rendered with Drama 3 (4 takes each; whisper's large model hears 3, 4 and 4 of them word for word) and with Kokoro. Through the radio's effects whisper's small model hears "motor swoop" for the name in both lines, and hears `radio.crew` right; the name is in the caption. `tools/talk_drama.py` now treats only a kw word (Quay) as a respelled word that must be heard a certain way; "it's" for "its" passes. `npm run check:sound` passes.

Checked on 2026-12-21 in headless Chrome: `sodiumQuay.check()` returns `[]` at 16:9, 667:375 and 21:9 (it now covers the crew); the walk from the stop before reaches the boat; the stage clears with raiders still up; screenshots at 1280×720 and 667×375. Not checked: by hand, on a phone (the core is about 20 pixels wide at 375 pixels of height), and how the fight feels.

## Menu: the quayside sign (built 2026-12-21)

André chose the mockup "Yard Slab" from a gallery of generated menu mockups and asked for a new menu based on it. The image is `assets-src/mockups/menu-yard-slab.png`; the rest of the gallery was in `/tmp` and is not kept. `assets-src/mockups/menu-concepts.html` is an earlier set of three coded concepts, not used.

What is built, all in code (no image files):

- **Title screen** (`#title` in `index.html`, "the title's sign" in `src/style.css`): the name on split-flap tiles, a wide window, a yellow Start plate with chevrons, and rows for Difficulty, Announcer and How to play. Sizes are in container units, so it keeps its proportions from 640×360 to ultrawide; on a tall screen the name takes two rows.
- **The window is live.** It shows the pier (the last stage) through the heat sight, with six posed figures (`toTitle` in `src/flow.js`, the camera in `src/main.js`). `viewWindow` in `src/gfx.js` draws the 3D view in the window's box only; the sign's opaque blocks cover the rest of the canvas. The mockup's window was a painted quay with a ship.
- **Flaps** (`src/menu.js`): one tile per letter, and they run through random letters when a screen appears. "How to play" changes the sign's own flaps (it has 11 tiles, as SODIUM QUAY has). The tally, game over and pause headings are flaps too, in the old left-hand panel.
- **Worn steel**: one canvas tile of scuffs, laid over the steel, the plates and the letters (`grunge` in `src/menu.js`).
- **Arrow keys** walk the buttons of any menu; Esc closes "How to play".

Claude's choices, for André to overrule:

- The mockup has one row, "Difficulty: Inspector". The game shows all three difficulties in the row, and the one in force is lit: one click picks any, and the sound check clicks these buttons. The Announcer row is not in the mockup; the setting had to stay on the title.
- The rules and the story moved from the title to "How to play". A new player can now start without seeing "hold your fire" for lime vests.
- Lettering is Rokkitt (Google Fonts, weights 800 and 900), stretched to 155% of its height on the flaps to fill them as the mockup's letters do. The HUD keeps Big Shoulders Display.
- The sign's yellow is the game's amber (`#ffb238`), a little more orange than the mockup's.
- The focus ring in menus is cream and follows the plate's shape; in the HUD it is still lime.
- The "Hold" line above "Paused" is gone. The reload rule now also names the Reload button, for touch.
- The window's caption says "Berth 3 · 02:40 · −14 °C": the pier is Berth 3, and 02:40 is when the shift starts.

Checked on 2026-12-21 in headless Chrome: screenshots at 1672×941, 1280×720, 2560×1080, 667×375 (also at 2x), 640×360 and a 500×844 portrait; arrow keys; `sodiumQuay.check()` returns `[]`; `npm run check:sound` passes. Not checked: a real phone, Safari, hover states, and how the flaps and the window feel in motion.

## André's verdict on the Drama 3 voices, and the announcer setting (2026-12-21)

André listened to the Drama 3 voices and the candidates on the audition page, and said:

- "new announcer voice is a bit too much/over-the-top, but we can keep it for now." So the announcer stays candidate 3 (deep) for now; a calmer announcer is an open wish, not asked for yet.
- "maybe have frequency of announcer barks as a setting (intro only, or full narration)". Built: **Announcer: Full / Intro only**, two buttons on the title screen and on the pause screen, saved in the browser (`sodium-quay.announcer`), Full by default. With Intro only the announcer says the game's name and the stage's name as a stage starts, and nothing else: no calls in play, no difficulty names, no "Warning!", "Stage clear!", "Port secured!" or "Shift over." That is Claude's literal reading of "intro only"; to keep more, add ids to `INTRO` in `src/voice.js`. The radio, the raiders and the workers always speak. There is no "Off" value; he named two.
- His picks of the other voices, by ear, from `talk/audition/drama/index.html`: **radio 2, raider 4, heavy 4 (the "bruiser" style), worker 1, worker2 2.** Raider, worker and worker2 were already those. The radio (was 3) and the heavy (was 1, the growl) were switched with `--use` and their lines rendered again. The directions on the lines were left as they were (`[low and steady, clipped, firm]` for the radio, `[low, menacing growl]` for the heavy): the heavy's audition lines were made with that direction, but the radio's were made with `[clipped, urgent]`, so the radio in the game is calmer than on the page. The tables below show the earlier picks, made by measurement.

After the switch: all 11 radio and heavy lines have a take both whisper models hear, but for "Hit the blue core to jam its gun" (the small model hears "blue cord"). The new radio speaks faster (the first line is 5.3 s, was 6.3 s) and higher (235 to 300 Hz, to 370 when urgent); the heavy is at 80 to 160 Hz. Through the effects the small model hears 39 of the 49 lines (`npm run check:voices`): the radio lost three single words ("shed C", "core to", "is ours"), and the radio has a caption on screen. `npm run check:sound` passes, with new tests for the setting; `-- --hear` still fails its mark as described below.

He has not yet said anything about the music, about "kway", or about Drama 3 against Kokoro, so both sets still ship.

## Sound, second pass: Drama 3 voices and steadier music (2026-12-21)

André, after the answers below: "I think we should try with drama 3. Also, the music should be a bit more 'persistent' if possible, to make it switch less between normal/intense." Both are built and nobody has listened. The music change is described under **Steadier music** in the next section.

**All six speakers are now Fish Audio Drama 3's** (`drama` lines in `talk/script.txt`). The Kokoro clips of every line still ship, in `public/talk/kokoro/`, and `?voices=kokoro` in the address plays the game with them. This is a trial: once André has chosen, remove the set he drops (delete the `drama` line of a speaker to give it back to Kokoro, or delete `public/talk/kokoro/`, `KOUT` in `tools/talk.py` and `VOICES` in `src/voice.js`). The "Built with Fish Audio" credit (title screen, `public/NOTICE.txt`) is required by the Fish Audio Community License while Drama 3 voices ship; the licence allows non-commercial use and commercial use under USD 500k of yearly revenue.

How the voices were made (`tools/talk_drama.py`, adapted from hotwire-bay-2's): Drama 3 designs a voice from a description, a different one per seed, and clones a voice with its delivery from a clip. Each speaker got 5 to 8 candidates; each candidate is a reference line in character. The pick was by measurement, so it is provisional: whisper hears the words, no whistle, the game lines cloned from it say their words and stay that voice, and for the announcer, the radio and the heavy the lowest pitch in those lines. `talk/refs/` holds the picked reference of each speaker and `picks.json` says why. **`talk/audition/drama/index.html` (not in git) plays all 35 candidates**, each with a few game lines; `tools/talk_drama.py --use announcer=1` takes another, after which that speaker's lines are rendered again. With `?debug=1` on the dev server, `sodiumQuay.audition('drama/announcer.s2')` plays a candidate through the announcer's effects.

| Speaker | Drama 3 voice (candidate) | Direction on its lines | Pitch in its lines |
|---|---|---|---|
| announcer | 3, "deep": a film-trailer bass, slow, never shouting | `[deep, firm and commanding, with weight]` | 100 to 210 Hz |
| radio | 3: a low, dry, clipped dispatcher | `[low and steady, clipped, firm]`, `[urgent]` on the two gunboat lines | 185 to 250 Hz, 280 to 360 when urgent |
| raider | 4: rough, hoarse, shouting | `[shouting]` | 250 to 420 Hz |
| heavy | 1, "growl": a very deep, calm, menacing growl | `[low, menacing growl]` | 110 to 135 Hz |
| worker, worker2 | 1 and 2: terrified, pleading | `[terrified, pleading]`, `[relieved]` on the thanks | 230 to 400 Hz |

- The announcer has two styles on the audition page. "ring" (a ring announcer, the first description tried) shouts every line at 310 to 340 Hz; "deep" was written after that, and is in the game. Claude chose deep because an arcade announcer is usually low and weighty; André may prefer the other.
- The heavy's first voice ("bruiser") shouted at 330 to 370 Hz, no lower than the raiders, so it was designed again as a growl.
- The radio's test lines came out shouted with `[clipped, urgent]`; the calmer direction lowered them by about 100 Hz.
- Drama 3 speaks more slowly than Kokoro: the announcer's one-word calls are 1.1 to 1.8 s (Kokoro: 0.5 to 0.9 s), "Stage one. Quay seven." is 4.3 s, and the first radio line is 6.4 s against 4.0 s. The calls may feel late in a fast fight. `speed` in `PROFILE` (the announcer's is .95, to lower it) is the quick lever.
- A line can carry its own direction in the script: `over: [grim, slow and low] Shift over.` Kokoro and the captions leave directions out.
- "Quay": Drama 3 takes no phonemes, so `respell quay kway` in the script gives it "Kway", and a take passes only if whisper hears a kw sound there ("key" fails; tested on Kokoro's three renderings in `talk/audition/`).
- Each line got 4 takes (up to 10 for four lines). All 49 lines have a take that whisper's large model hears word for word. A second listener, whisper's small model on the clip as packed, also hears 48 of 49; it hears "Warning!" as "Morning!" in all ten takes.
- Through the arcade effects, alone, whisper's small model hears 41 of the 49 Drama 3 lines and 43 of the 49 Kokoro lines (`npm run check:voices`, and with `-- --voices kokoro`). Over full-intensity music and held fire it hears 11 of 18 test lines, against 16 to 17 for Kokoro: the drawn-out announcer and the shouted barks are harder for it there. Whether a person has the same trouble is for André to say. One retune of the announcer's effects (no low shelf, less drive) made no difference, 17 of 25 against 18, and was undone.
- `npm run check:sound -- --hear` now FAILS its mark for voices through their effects: 14 to 15 of 18 test lines, and the mark is 16 (it was 18 of 18 with Kokoro). The misses are "Warning!" ("Morning!"), "Bullseye!" ("Boozeye!"), "Grenade!" ("Good night!") and the name Skarv. The advisor's view, which Claude followed: keep the mark and report the failure, do not lower it. Without `--hear` the check passes.
- The longer lines change the timing. The opening (name, stage, radio) now talks for about 13.5 s, against 7.5 s with Kokoro, and the first wave starts about 4 s in; while a line plays, short calls with a time limit ("Reload!", combo calls) are dropped. After the gunboat, "Port secured!" used to cut the radio's "Skarv is going down" (4.1 s now, the stage clears 3.2 s after the kill): the announcer now waits for the radio at the win (`stageClear` in `src/flow.js`), and the sound check tests it.
- The barks' gains in `PROFILE` were lowered (raider .8 to .55, heavy .9 to .78, workers .75 to .58): shouted lines came out of the drive about 3 dB louder than Kokoro's. With `?voices=kokoro` the barks are that much quieter than they were.
- The first squeal check, taken from hotwire-bay-2, failed nearly every shouted candidate (4 of 5 raiders): it flagged loud, high, harmonic voices. It is now a whistle check (one pure tone above 1200 Hz). The pitch figures are rough (autocorrelation; pYIN was worse on creaky voices); spectrograms agreed with them.
- Drama 3 needs the 24 GB GPU and about 36 GB of free memory, loads in about 4 minutes, and renders at about half real time; all of the above took about 360 takes, an hour and a half with the checks. Claude stopped it afterwards.

**For André to judge by ear, this pass:**

- The announcer: is the deep voice announcer-like, or is the ring style (audition page) nearer to what he meant? Are its calls too slow?
- The radio: distinct enough now, and is the calm delivery right?
- Raiders shouting, the heavy's growl, the workers' panic: right for the game, or too much?
- Is anything hard to understand in a fight ("Warning!", "Bullseye!", "Grenade!" are the lines whisper misses)?
- Drama 3 or Kokoro, per speaker: play both with and without `?voices=kokoro`.
- The music: steady enough, and is it right that `patrol` is now only a few seconds at the start of a stage?

## Sound: voices, new effects, a musicbox score (built 2026-12-21)

André asked for spoken lines with arcade-style filters, better sound effects, and a more intense soundtrack. He chose Kokoro clips as audio files (the one exception to "everything in code", now in `AGENTS.md`), all four speakers, and a musicbox score. He left the music's style to Claude, so the style is provisional. He pointed to `~/code/hotwire-bay-2` for how to use Kokoro; `tools/talk.py` and `talk/script.txt` follow its pattern.

André listened once on 2026-12-21 and said four things. Each led to a change the same day, and he has not heard the result yet:

1. "The voices should sound more like announcer." Claude read this as: the announcer sounded like plain text-to-speech. The announcer is now a blend of `am_onyx` and `am_adam`, slower, played 5% lower, with a low shelf and more reverb. Raiders and workers were left as they were.
2. "Quay sounds like key." Claude read this as wanting "kway", as spelled. Every Quay in the script is now `[Quay](/kwˈA/)`. If he meant something else, `talk/audition/quay.key.mp3`, `quay.kway.mp3` and `quay.kay.mp3` have the three ways.
3. The radio voice sounded like the generic Kokoro female voice (it was `af_heart`, Kokoro's default). It is now a blend of `af_kore` and `bf_emma`.
4. No "Sodium Quay!" when the page first gets a click; say it when Start is pressed. Done: Start gives the name, then the stage, then the radio.

Apart from those four points, every choice below was made from numbers and from whisper transcriptions, not by ear.

`tools/talk.py --audition` writes other announcer and radio voices to `talk/audition/` (not in git). With `?debug=1` on the dev server, `sodiumQuay.audition('announcer.michael')` or `sodiumQuay.audition('radio.kore', 'radio')` plays one through the game's effects. If Kokoro's delivery is still not announcer-like, the next step to offer is Fish Audio Drama 3 (`~/code/drama3-tts`), which André chose for acted lines in hotwire-bay-2; it has not been discussed for this game, and its licence needs a "Built with Fish Audio" notice.

**Voices (the Kokoro set, now in `public/talk/kokoro/`).** `talk/script.txt` has 49 lines; the Kokoro set is 216 KB of MP3 (16 kHz mono, -16 LUFS) and the Drama 3 set 364 KB. `talk/preview.mp3` (not in git) plays the game's set, clean, in order.

| Speaker | Kokoro voice | Speed | Arcade profile (`PROFILE` in `src/voice.js`) |
|---|---|---|---|
| announcer | `am_onyx*0.5+am_adam*0.5` | 0.88 | 11 kHz, 8 bits, played 5% lower, low shelf, drive, slapback echo, reverb; ducks the music to 40% |
| raider | `am_fenrir` | 1.15 | 9 kHz, 7 bits, more drive, reverb, random pitch per line |
| heavy | `bm_lewis` | 1.0 | 8 kHz, 6 bits, played 7% slower |
| worker, worker2 | `am_puck`, `af_sarah` | 1.1 | 9 kHz, 7 bits, light drive, reverb |
| radio (port control) | `af_kore*0.5+bf_emma*0.5` | 1.05 | 7 kHz, 8 bits, narrow band, static and a squelch; has an on-screen caption |

- The announcer was `am_onyx` (the deepest voice) at first. whisper heard 7 of its 12 short test lines wrong, so it became `am_adam`, the clearest of seven voices tried, and then the half-and-half blend: 109 Hz against 130 Hz for `am_adam`, and 13 of 14 short lines heard right as clean clips.
- The clips are quantised on a mu-law curve. With even steps, quiet consonants vanished ("Grenade!" was heard as "Renate").
- Lines reworded because whisper misheard them: "Steady!" became "Good shot!", "Dead eye!" became "Bullseye!", and "Our people" became "Dock workers". With the deeper announcer, "Med kit!" became "First aid!" and "Heat sight!" became "Heat vision!" (heard as "Men kiss" and "We need sight" through the effects). The banners still say Med kit and Heat sight.
- Kokoro's model is Apache 2.0. Its pages give no separate licence for the voice packs; `public/NOTICE.txt` credits Kokoro.
- The Piper voices on this machine were not used: `lessac` is research-only and `ryan` is CC BY-NC-SA.

**Music.** `music/sodium-quay.scrim`, played by musicbox (`vendor/musicbox/`, commit 65d5621, with its LICENSE and NOTICE; copies are in `public/licenses/`). Provisional style: D minor at 144 BPM, a synth bass driving in threes over a four-on-the-floor kick, brass stabs and a saw lead; the boss cue is at 152 BPM with a flat second (E flat). The theme opens with D, C, A, F, the notes of the old in-code lead. Cues: `title` (96 BPM), `patrol`, `combat`, `boss`, `clear` (a fanfare, then the title music), `over`. Intensity 0 to 2 comes from the combo multiplier, or 2 when health is 2 or less (`soundtrack()` in `src/main.js`). `musicbox check` reports no errors or warnings.

**Steadier music (2026-12-21).** André: "the music should be a bit more 'persistent' if possible, to make it switch less between normal/intense." The cause: the walks between waves are 3 to 6 seconds, so the cue fell back to `patrol` after every wave, and one missed shot ends the combo, so the layers dropped out at every miss. Now `musicFollow` in `src/music.js` follows the game at once on the way up and slowly on the way down. `CALM` = 8 s without a raider before `combat` or `boss` gives way to `patrol` (longer than any walk between waves, so `patrol` is now only the lead-in of a stage, about 4 s; that is a side effect André has not judged). `STEP` = 8 bars (13.3 s) of the game asking for less before the intensity falls one step; layers fade in over 0.5 s and out over 2.5 s. Both clocks run on game time, so a pause stops them. Measured with `npm run check:music` (a bot that hits 80% of its shots, 150 s): cue changes fell from about 14 a minute to 2, intensity changes from 5 to 6 a minute to 2. A 4-bar step, the advisor's suggestion, only reached 5.5 a minute, and 12 bars gave the same 2 as 8. The bot is a stand-in; whether it now feels steady is André's to say. Not changed: the announcer still ducks the music to 40% for each call, which may also read as the music coming and going.

**Effects.** `src/audio.js` was rewritten: layered shots, panning by screen position, a shared reverb, and new sounds for footsteps, the bracket warning, combo steps, the heat sight, rockets and grenades, and the gunboat's gun winding up. The old 104 BPM sequencer is gone.

**Checks.** `npm run check:sound` (needs `npm run dev`). Levels on 2026-12-21, in dB before the master gain: combat music about -17.5 RMS, pistol fire -22 RMS with peaks at 0, announcer and radio -11 RMS, barks -17 to -19 RMS. With `--hear`, after the changes above, whisper heard 18 of 18 test lines through their effects, and 16 of 18 over full-intensity music with held carbine fire (it varies by a line or two from run to run with where the music is). The misses were "Quake 7" for "Quay seven" and "Renate" for "Grenade!". The check starts Chrome with its autoplay rule off, so it does not test that the first click unlocks the sound; Safari and iOS are untested.

**For André to judge by ear:**

- Do the voices sound arcade-like, or only distorted? Is the crush too strong or too weak? (`PROFILE`: raise `rate` and `bits` for cleaner, lower them for rougher.)
- Is the announcer announcer-like now, or does it need acted delivery that Kokoro cannot give (see Drama 3 above)?
- Is "kway" the pronunciation he wants, and is the new radio voice distinct enough?
- How often the raiders bark (half of them call out when they appear) and whether "Reload!" every empty magazine is too much (it has an 8 second gap).
- The music: style, tempo, and whether layer 0 is already intense enough. The layers add parts, not loudness.
- The balance of music, effects and voices (`AU.mus`, `AU.fx`, `AU.vox` gains in `src/audio.js`).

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
- **The HUD is still sharp, full-resolution text.** The mockup's HUD was a placeholder, so this was not changed. The menus were redone later as a sign (see the top of these notes), also at full resolution.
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
