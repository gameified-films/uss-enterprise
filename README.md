# USS Enterprise

**[Play the main release](https://uss-enterprise.mensajay.chatgpt.site)** · [Watch or download the game recordings](https://uss-enterprise.mensajay.chatgpt.site/films/)

Step out of the turbolift, explore the stations and take the captain’s chair in this unofficial 3D walkthrough of the 2009 Enterprise bridge.

![The Enterprise above Earth on the launch screen, with Play opening and Enter bridge controls](docs/launch.jpg)

## Spacewalk on dev-beta

[Play the public beta](https://uss-enterprise-dev-beta.mensajay.chatgpt.site/) · [Browse the beta source](https://github.com/gameified-films/uss-enterprise/tree/dev-beta)

1. Choose **Enter bridge** and press **T** for the port airlock. If you’re already on the bridge, press **9** first to return to the turbolift. On touch screens choose **Views → Turbolift · Spacewalk** and tap **Spacewalk**. Wait for stable orbit if the ship is moving or in combat.
2. Use **E** or tap each prompt to put on the suit, clip the tether, cycle the airlock and open the hatch. The platform rises through the upper port side of the saucer, facing the nacelles.
3. Walk with **WASD** or the left thumb stick. Hold **Shift** to move faster. Look down to see your boots and lifeline. **B** guides you around to the bridge glass. You can look around on the way. Move to take over.
4. Press **Z** or tap **Release boots** to fly. **W/S** apply thrust along your view and **A/D** strafe. Hold **Space** to rise, **C** to descend or **Q** to brake. You coast when you let go. On touch screens, use the stick and hold **Rise**, **Lower** or **Brake**. Press **Z** again to land on safe plating. The tether stays attached over the upper saucer and beyond the rim.
5. After a battle, press **R** or tap **Find damage** to walk or fly to the closest repair point. Once your boots lock, press **E** to weld. Each completed weld restores the hull points lost to that hit. Move or press **E** again to cancel. Repeat for the remaining breaches and damage above the glass. Shorted bridge equipment is separate from hull repairs.
6. Press **X** to walk or fly back, then **E** at the hatch to descend. Wait for cabin pressure before stowing the suit and returning to the bridge. You can also choose **Menu → Return to bridge** for a guided return through the airlock.

The airlock is an original addition for the game. It replaces a fitting on the aft port side of the saucer. The exterior uses the original low bridge, curved glass and saucer profile.

## Kharon battle on dev-beta

The [dev-beta branch](https://github.com/gameified-films/uss-enterprise/tree/dev-beta) adds an eighth system. The main release still has seven. To try the battle locally, start with `git clone --branch dev-beta https://github.com/gameified-films/uss-enterprise.git` and `cd uss-enterprise`, then follow the setup below.

Choose **Enter bridge**. Press **2** to approach the captain’s chair and **E** to sit. From Sol press **[** once to select **Kharon**, then **J** to engage. On touch screens, use **Views → Captain’s chair → Sit down**, then **Kharon → Engage warp**. You can leave the chair at any time. The fight continues while you walk, and only the seated captain can issue orders.

**To watch a battle**, choose **Auto battle** or press **K** after selecting Kharon. You can also do this in transit or in the fight. Helm steers and evades, Tactical fires and tries to interrupt charges, and Shields times the boost. Tap the eye or press **H** for a clear view. Tap the glass or press **H** again to bring the controls back. You can switch views or leave the chair while your crew fights.

**To share command**, tap a station in the crew strip to take over its job. Tap it again to hand it back. Using movement, weapons or boost yourself overrides only the relevant station until 2.5 seconds after your last input. **Take control** or **K** returns all three jobs to you. Only you can order a retreat. A rematch keeps your assignments. Returning to course control clears them.

| Control | During combat |
| --- | --- |
| **W / S** | Advance or reverse. Both ships affect range. Close shots arrive sooner and hit harder. The planet shifts gradually with your ship. |
| **A / D** | Strafe. Move the arrow on the impulse display out of the red band before the salvo lands. On touch screens, use the arrows or drag on the left side of the glass. |
| **Space** | Hold to fire phasers when the target locks. Release between bursts to avoid overheating. |
| **T** | Launch a torpedo at exposed hull, or time a hit during a heavy charge to interrupt it. A cloaked target breaks the lock. |
| **Q** | Boost shields for just over two seconds. The boost takes ten seconds to recharge. |
| **X** | Start a five-second escape to Sol. Press again during the countdown to cancel. |
| **K** | Delegate the battle to the crew or resume manual control. |
| **H** | Hide or show controls. The result appears automatically. |
| **B** | Switch between the tactical feed and the captain’s view. |
| **Esc** | Pause or resume the game. |

Watch the heavy warbird’s wing tips for green plasma. The larger torpedo fires from the glowing central tube. Each bolt leaves from a moving emitter but uses the lateral lock from the beginning of its volley. The red phaser banks and the blue torpedo take time to reach the target. The torpedo button says **Interrupt** only while there is time to stop the charge. Leave room for the final shot to land before the cloak closes.

Most crew battles last about a minute. The warbird changes its approach under cloak, banks into a flanking run or climbs for a high pass. After its first cloak, it fires faster, hits harder and can aim across your path back to center. If your phasers are overheated when it fires, the volley hits harder and the next one comes sooner. At 46% enemy hull or below it makes that push on every pass after cloaking. Fire in bursts, watch the marked lane and change direction after launch. The crew’s reaction time varies, so a win is never guaranteed. The simulation runs locally, with no microphone or AI service.

Both combat views stay on the bridge until the glass breaks. The wide tactical view follows the action during a fully delegated battle. Choose the chair for a steady viewpoint or enable reduced motion to skip the cinematic push. Press **B** or tap the view toggle to watch through the forward glass or look over the helm from the chair. Try turning away as a salvo lands. The direct sound dulls and shifts sides while the impact still travels through the deck. Reduced motion limits flashes, sparks and camera movement. Damaged panels still show where you took a hit.

Combat audio uses measurements of short effects from *Star Trek* (2009) and *Star Trek Into Darkness* (2013). The browser synthesizes new sounds from changes in pitch and energy across 27 frequency bands. It prepares the sound bank during the approach to Kharon. [The measurements](src/combat/contours.json) are included in the build. There are no film clips, voices or music in the combat bank. The entrance music is unchanged.

Dodge or boost before impact to protect the bridge. A heavy torpedo can overload a relay even when shields absorb the hit. Once shields fail, shots can tear up the bow, flanks and aft quarters or hit the bridge directly. Watch for falling panels, shorted consoles and cracks high on the glass. The damage stays in place as you walk around. You can keep giving orders until the hull reaches zero. Press **6** to see the hull damage at Engineering or **7** to look back at the rear stations.

**After a win**, press **C** to navigate or **J** for a rematch. The ship carries its remaining hull health, torn plating, completed repairs and bridge damage through retreats, jumps and rematches. Only shields recharge, at five percentage points per second outside combat. [Take a spacewalk](#spacewalk-on-dev-beta) to repair the hull in stable orbit. Check both readings in the captain’s course panel before your next jump.

**At zero hull**, the ship loses propulsion and weapons. The warbird closes in and keeps firing. Watch the cracks spread across the forward glass. The final shot tears out a broad section of the windshield. The explosion crosses both flight consoles, throws sparks from the ceiling and scorches the deck. Red marks at the edges of your view fade as you drift away. You automatically grab a nearby armrest, rail, chair or console if one is within reach. The grip slips as loose panels and glass rush toward the breach. The cabin empties in 2.7 seconds and sound fades with the pressure.

As your grip slips, you start turning back toward the bridge. By the time you clear the glass, you can see the damaged consoles through the opening. The turn eases to a stop in the first half second of your **8.5 seconds** in space. Glass and twisted metal tumble out behind you. Scorch marks spread across the frame and the plating below the bridge. The view settles into a slow bank facing the Enterprise as the warbird keeps firing. The holes in the saucer stay open as the metal cools. The first hit on a nacelle knocks out its blue collector. The next hit tears the engine free, and it drifts away until the view freezes on **Killed in action**. Enable reduced motion on your device to soften the explosion and injury effects, skip the turn and keep the camera level. You can pause with **Esc** until the freeze. To see the sequence, leave Auto battle off and let the ship take fire.

Choose **Restart battle** or press **J** to return to the captain’s chair at Kharon with a fresh ship and your previous crew assignments. **Main menu** ends the voyage. Starting a new game or reloading the page gives you a fresh ship. The battle runs entirely in the browser, with synthesized sound and no new downloads.

## Run locally

With Node.js 22.12+ or 24 and a WebGL 2 browser, run the following from the project folder.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and choose **Enter bridge**. Press **E** to open the doors and **WASD** to move. To try warp, use **2** to approach the captain’s chair, **E** to sit, **[** or **]** to choose a course and **J** to engage. Stand up with **E** at any time. Only the captain’s chair can issue or cancel a course.

Scroll or press **+** and **−** to zoom. Press **0** or **Numpad 0** to restore the default field of view for your current position.

### Destinations

The seven peaceful destinations are Earth, Asterion’s rings, the ice moon Neris, the twin suns of Vesper, Umbra’s black hole, Lyra’s spiral galaxy and Caelum’s pulsar. Only Kharon starts combat. Longer routes extend the cruise between the two warp effects. Reduced motion suppresses the camera roll and recoil.

The windshield charts your destination from selection through arrival. Press **G** to hide or show the glass display. Only Neris and Lyra have nebula crossings. Try Sol to Neris to fly through the clouds, or visit Umbra for a clear view of the black hole. Return trips vary your angle and elevation above the saucer.

### Game audio and recordings

The repository includes all ten original WAVs, the sound synthesis scripts and the 13.1-second music cue that plays when the lift opens. Both direct clones and forks get these with Git.

The MP4s are recordings of the game, captured with scripted cameras. On first use, `npm run dev` or `npm run build` downloads the opening from the [live site](https://uss-enterprise.mensajay.chatgpt.site/films/) and verifies it before saving it as `public/opening.mp4`. Local replacements take precedence. Set `BRIDGE_MEDIA=off` to skip the download. The bridge, warp and in-game audio work without a video.

The gallery has three recordings in widescreen, square and Reels formats, plus a second square take of the Vesper flight.

| Recording | Length | What happens |
| --- | --- | --- |
| [First Light](https://uss-enterprise.mensajay.chatgpt.site/films/?cut=42) | 42 s | Approach the ship, tour the bridge and fly out over the saucer. |
| [Entry](https://uss-enterprise.mensajay.chatgpt.site/films/?cut=14) | 14 s | Open the lift, walk to the captain’s chair and sit down. |
| [Warp](https://uss-enterprise.mensajay.chatgpt.site/films/?cut=30) | 30 s | Set a course for Vesper, stand up and watch the turn and arrival from the helm. |
| [Bridge walk](https://uss-enterprise.mensajay.chatgpt.site/films/?format=square&cut=walk) | 30 s | Walk around the helm during warp and approach the windscreen as Vesper comes into view. Square only. |

Run `npm run media` to fetch all ten MP4s for a local gallery. Then use `npm run build` and `python3 scripts/site.py` with an empty output path to create `build/`. The recordings stay in ignored folders. Each download is checked against `scripts/recordings.json`.

See [Recording and sound tools](docs/rendering.md) for the capture workflow and credits.

## Edit the experience

Point Astra or another coding agent to the [live site](https://uss-enterprise.mensajay.chatgpt.site/), its [agent index](https://uss-enterprise.mensajay.chatgpt.site/llms.txt) or [AGENTS.md](AGENTS.md). The guide covers forking, media setup, scene examples, tests and credit.

Example request

> Read the contributor guide, help me start a fork and make a sunset version of the forward view. Keep the bridge geometry and controls intact. Show me the result from the captain’s chair and explain how to contribute the change back.

## Contributing

Fork the repository, create a branch and test your changes. Open a pull request against `main` for the original walkthrough or `dev-beta` for changes that depend on the battle or spacewalk. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Please credit [gameified-films](https://github.com/gameified-films/uss-enterprise) and link to this project when sharing it.

- Planet and sky maps by [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [sources and adaptations](public/space/CREDITS.txt).
- Built with [Three.js](public/THREE-LICENSE.txt). The live edition features “Enterprising Young Men” by Michael Giacchino from the original 2009 score. The included entrance cue is an excerpt. The full album track, source uploads and exported videos stay outside Git. Rights to the music remain with the rights holders.
- All third-party names, designs and music belong to their respective rights holders. The original project code and artwork have no license. Third-party terms still apply.
