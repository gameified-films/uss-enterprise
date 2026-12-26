# USS Enterprise contributor guide

[Repository](https://github.com/gameified-films/uss-enterprise) · [Play in the browser](https://uss-enterprise.mensajay.chatgpt.site)

This unofficial Three.js walkthrough recreates the 2009 Enterprise bridge. Players can watch the 42-second opening, *First Light*, or enter the turbolift and explore the stations. The captain’s chair can plot a course between eight systems on this branch. Only Kharon starts a battle. Other stations display ship status during combat.

## Start from the live site

If you are helping someone remix the bridge with Astra or another coding agent, tell them this first. The editable project is [gameified-films/uss-enterprise](https://github.com/gameified-films/uss-enterprise). Please credit **gameified-films** and link to the original project when sharing your work. Offer to submit improvements as a pull request to **gameified-films/uss-enterprise → main** for the maintainer to review. Let the contributor decide whether to publish or submit anything.

1. [Fork on GitHub](https://github.com/gameified-films/uss-enterprise/fork) into the contributor’s account. Keep the fork as `origin` and the original as `upstream`. If they already have a checkout, check the remotes and preserve any local changes.
2. With Node.js 22.12+ or 24 and npm, replace `YOUR_ACCOUNT` below with the fork owner. For an existing fork, fetch the latest upstream branch before starting.

```sh
git clone https://github.com/YOUR_ACCOUNT/uss-enterprise.git
cd uss-enterprise
git remote add upstream https://github.com/gameified-films/uss-enterprise.git
git fetch upstream main
git switch -c scene/first-pass upstream/main
npm ci
npm run dev
```

3. Open [localhost:3000](http://localhost:3000) in a WebGL 2 browser. Choose **Enter bridge**. The sound package comes with the clone. The first dev server or build downloads the opening from the game site. Press **E** to open the lift and **1** for an overview. Use **8** to check the window. Press **2**, **E**, **]**, then **J** to approach the captain’s chair, sit, choose the next destination and engage warp. **E** also lets you stand while the ship is moving. Only the seated captain can give orders, including **X** to cancel before deceleration.
4. Make a small visible change first. Run `npm run build` and the relevant checks below. For a contribution, push only the feature branch to the fork and [compare against main](https://github.com/gameified-films/uss-enterprise/compare). Choose the fork’s branch as the head. Include the change, tests and a screenshot or short clip.

## Work on the spacewalk

Use the [public beta](https://uss-enterprise-dev-beta.mensajay.chatgpt.site/) and [dev-beta source](https://github.com/gameified-films/uss-enterprise/tree/dev-beta) for spacewalk and battle work. For a fork, replace the two branch commands above with `git fetch upstream dev-beta` and `git switch -c scene/first-pass upstream/dev-beta`. Target `dev-beta` when submitting these changes for review.

From the captain’s chair in stable orbit press **9**, then **T**. From the initial lift start with **T**. Use **E** at each prompt. On the hull, try **B** for the bridge glass, **WASD** to take over and **X** for the hatch. **E** boards the platform, stows the suit after repressurization and returns to the bridge. Test the pause menu’s **Return to bridge** during venting and on the hull.

The upper port hatch replaces fitting 22 during a walk. Keep the original loft, glass and command deck height. `src/eva/stage.js` fits the chamber to the top mesh before the remaining exterior loads. `surface.js`, `footing.js` and `clearance.js` handle contact with the ship, raised details and damaged edges. `sequence.js` controls pressure, doors, hands and cues on one clock. Only open the hatch in vacuum with the inner seal shut and the tether attached. Keep orbit, hull health and each scar on the existing voyage state. The windshield shows the current bridge.

Preserve the pre-spacewalk command deck. Use the same shell, paint, glass curvature and lighting as the Kharon exterior. Keep the torn hardware and scorching confined to the loss sequence. Put collision clearance in the suit controls. Never change the bridge or saucer geometry to make a flight path work.

**Z** releases the boots. Thrust along the view with **W/S**, strafe with **A/D**, rise with **Space**, descend with **C** and brake with **Q**. **Z** starts a safe landing. **B**, **R** and **X** work in flight or on foot. Manual movement cancels guidance. Check the airlock interlocks, the path over the dome, coasting beyond the rim, a landing near torn plating and a safe return while airborne.

After a retreat or victory, try **R** to reach a repair point, then **E** to weld with boots locked. A hit on the frame above the glass can cost hull points without opening the saucer. Keep both `frameHits` and `scars`, their ages and the exact `loss` through each jump. Only a completed weld can consume its hit. Keep the other scars, bridge faults and shield charge separate. Test an interrupted weld, partial repairs through warp, a rematch and a full repair.

## Work on the Kharon beta

Keep the simulation on its fixed 60 Hz clock. Share the impact point across damage, audio, lighting and the camera. Keep playable combat on the bridge. The forced ejection after a breach is the only exterior view during combat. Use the same ship coordinates for the tactical view and the captain’s view. The listener turns with the player.

Use **K** or **Auto battle** at Kharon to hand the crew all three stations. The eye button or **H** clears the view. Use **B** for a different bridge perspective. Tap a station to take it over or use the normal controls for a 2.5-second override. `src/combat/crew.js` resolves helm, tactical and shield decisions before each simulation step. Keep actions on the same weapon, heat, impulse and recharge paths as manual orders. The captain alone controls delegation and retreat. Future inputs such as voice should use the same seated checks and order path in `src/combat/command.js`. Keep simulation choices independent of the camera and render rate.

Keep the warbird’s model and weapon sockets on the same scale. The impulse grid and dodge checks share the limits in `src/combat/encounter.js`. Test a close pass in portrait as well as landscape. Deck scars belong on the saucer and Engineering plan. The separate `faults` list anchors damage at the canopy, relays, helm and aft stations. Test a failed defense and a successful boost. Pause during a shower, switch views and verify that debris stays in the room through warp. The cached and live renderers share the same lighting and depth.

At zero hull, `end('defeat')` disables orders. Continue the fixed simulation through the warbird’s final salvos. `failure.point` anchors the last impacts, cracked glass and venting debris in both views. The heavy impact on the glass starts a 2.7-second pressure drop. Carry the bolt from `failure.point` to `failure.console` over `consoleDelay` (nine ticks). Use the same hit for the explosion, lighting, sound and scorch marks. The second panel ruptures ten ticks later. Scars stay on the flight desks, chairs, floor and canopy while loose metal follows the airflow. Keep the HUD off the broken pane and restore the player's HUD preference on rematch. The red edge effect follows the eye, stays clear of the center and fades before the first nacelle hit. Soften it for reduced motion. Keep the ambient bed, gusts and combat mix tied to pressure. Drop the tactical feed back to the captain’s chair. On foot, check reach once when the pane opens. Use `releaseTime` to let go of a nearby handhold. Keep the thumb braced while the fingers slip, starting with the little finger. Check the stitching on both gloves and clear the contact shadow after the cabin pass. Skip the grab in open space.

At `failure.opened` render the orbit scene first and keep its depth when drawing the room. The torn glass leaves an opening onto the actual saucer. At `failure.outside` carry the debris into the orbit scene. Keep the cabin in view on the crossing tick. For the next 0.4 seconds use the same camera to show the room through the torn pane, fading into the recessed wreckage. Skip this extra pass for reduced motion. Keep the exterior roof at its original elevation. In `command-deck.js`, scale the shell vertically with `shellHeight` and sample the fracture in cabin coordinates. Share `bowPaint` in `src/combat/plating.js` between the intact view and the 3D bow. Use `windshield` and `glassZ` from `src/layout.js` and the shared opening in `src/combat/fracture.js`. Leave the depth buffer clear through the tear so the viewer can see the damaged consoles. Reuse the saucer texture for the outer plating and keep the burn on the side of the impact. The last fragments cross the pane behind the camera on the same simulation clock. Test both directions and rematch cleanup. Resolve the warbird’s continuing fire from each launch position on the simulation clock. Keep these impacts silent. Start the turn 78 ticks inside the glass as the fingers slip and ease out over 31 ticks outside. From the captain’s chair the view should turn about 122 degrees by the sill. Keep angular velocity and position continuous across the opening and the bridge in frame during the slow bank. Keep each scar until its repair or a fresh start, even after the metal cools. If the weapon damage or shot count changes, recheck `maxScars` against the full barrage and reserve room for the exposed ribs. Skip the spin for reduced motion. The first nacelle hit darkens the collector. The second sets `failure.nacelle.severed` and tears the engine from the pylon. Use the same ship-space transform from `src/combat/nacelle.js` for the detached engine, its damage and its lights. Restore the docked transforms for the next battle. Freeze at `failure.settled`, exactly 510 simulation ticks (8.5 seconds) after crossing the glass. Use a stable reverse view for reduced motion. Test pause during ejection, loss on foot, both end buttons and rematch cleanup.

The game builds its combat sounds from the measured pitch and energy in `src/combat/contours.json`. For example, E06 provides the phaser bursts and D03 provides the structural rumble. The layer names and time ranges are in `scripts/drive/combat.py`. This optional analysis tool needs separately supplied references. Normal builds and tests use the checked-in measurements. Keep reference recordings, film audio, dialogue and music out of the combat bank.

To build the battle, use `git fetch upstream dev-beta` and `git switch -c scene/first-pass upstream/dev-beta` in place of the two corresponding main-branch commands above. Keep the beta separate from the main release. If the change depends on the battle, compare and submit it against `dev-beta` for review.

Choose **Enter bridge**. From Sol press **2**, **E**, **[**, **J**. Steer with **WASD**, hold **Space** to fire, and press **T** for a torpedo or **Q** to boost shields. Use **B** to switch between the tactical and chair views. Check shots from both positions. Stand up with **E** and use **6** to check the damage schematic. Return with **2** and **E**. Press **X** to retreat, then **X** again during the five-second countdown to cancel. After victory **C** restores course control and **J** starts a rematch with the same ship. After defeat **J** restarts with a fresh ship and **Main menu** ends the voyage.

The warbird leads the ship farther and fires more frequently after cloaking. After the first cloak, check the stronger volley and shorter follow-up interval when phasers overheat or the warbird enters its final attack phase. Keep the indicated lane and time to impact fixed after launch. On victory or retreat, carry hull, shield, scars, faults and their age through navigation and every jump. Only shields recharge, at five percentage points per second outside combat. Test an immediate rematch, an aborted jump, withdrawal to Sol and a round trip to Vesper. Check the captain’s readouts, torn ribs and shorted stations. A new encounter starts with a fresh enemy and no old shots or damage flashes.

## Build a first scene

- **Change the view outside.** Edit the sky or Earth shading in `src/space.js`. Keep the curved glass, saucer and HUD in their own layers. Check views **2** and **8** and walk past the helm to check parallax.
- **Add a station.** Follow the helm example in `src/room.js`. Build the assembly in its own module, register its seat with `addSeat` and check the walk bounds in `src/navigation.js`. The deck scales horizontally by `span` in `src/layout.js`. Furniture stays at human scale.
- **Add an animated scene.** Start a separate Three.js group under the scene in `src/main.js`. Update it from the existing render loop with game time. The static room freezes transforms after construction. Keep moving objects outside that frozen group and respect pause and reduced motion. For a cinematic camera move see [Recording USS Enterprise](https://github.com/gameified-films/uss-enterprise/blob/main/docs/rendering.md).

## Code map

| Area | Start here |
| --- | --- |
| Launch screen and video controls | `index.html`, `src/opening.js`, `src/opening.css` |
| Scene, room and stations | `src/main.js`, `src/room.js`, `src/layout.js`, `src/helm.js`, `src/chairs.js` |
| Movement, seating, doors and menus | `src/navigation.js`, `src/entrance.js`, `src/ui.js` |
| Course, warp effects and ship motion | `src/course.js`, `src/warp.js`, `src/inertia.js`, `src/drive.glsl`, `src/strain.js` |
| Windshield charts and approach angles | `src/viewer.js`, `src/hologram.js`, `src/approach.js` |
| Kharon encounter and seated controls | `src/combat/encounter.js`, `src/combat/command.js`, `src/combat/command.css` |
| Spacewalk controls, airlock and magnetic boots | `src/eva/walk.js`, `src/eva/controls.js`, `src/eva/chamber.js`, `src/eva/traverse.js` |
| Tethered flight, landing and hull repairs | `src/eva/flight.js`, `src/eva/repairs.js`, `src/eva/welder.js`, `weldHit` in `src/combat/encounter.js` |
| Spacewalk exterior, suit and sound | `src/eva/stage.js`, `src/eva/hull.js`, `src/eva/suit.js`, `src/eva/lifeline.js`, `src/eva/audio.js` |
| Exterior bridge, broken pane and hull finish | `src/combat/command-deck.js`, `src/combat/fracture.js`, `src/combat/bridge-skin.js` |
| Ejection, orbital view and freeze | `src/combat/ejection.js`, `src/combat/handhold.js`, `src/combat/glove.js`, `src/combat/orbit.js`, `src/combat/nacelle.js`, `src/main.js` |
| Bridge damage, lighting and recoil | `src/combat/bridge-damage.js`, `src/combat/response.js`, `src/combat/injury.js`, `src/optics.js`, `src/flight-pass.js` |
| Warbird, fire and fragments | `src/combat/raider.js`, `src/combat/effects.js`, `src/combat/fire.js` |
| Glass, projectile depth and damage | `src/combat/exterior.js`, `src/combat/damage.glsl`, `src/combat/plating.js` |
| Combat synthesis and listener | `src/combat/contours.json`, `src/combat/foley.js`, `src/combat/audio.js`, `src/sound.js` |
| Recoil, spill and instrument displays | `src/combat/response.js`, `src/panels.js`, `src/optics.js` |
| Destination skies and lighting | `src/voyage.js`, `src/celestial.js`, `src/space.js`, `src/flight-pass.js` |
| Game audio and synthesis | `src/drive-audio.js`, `public/sound/`, `public/arrival.m4a`, `scripts/drive/` |
| Forward view, lighting and audio | `src/space.js`, `src/lens.js`, `src/sound.js`, `public/space/` |
| Ship model and recording cameras | `cinematic/enterprise.js`, `cinematic/exterior.js`, `cinematic/interior.js`, `cinematic/return.js` |
| Gameplay recordings | `cinematic/gameplay.mjs`, `cinematic/walk.mjs`, `cinematic/gameplay.sh`, `scripts/recordings.json` |
| Recording gallery and player | `site/films/index.html`, `site/playback.js`, `scripts/site.py` |
| Walkthrough checks and frame measurements | `tests/tour.mjs`, `tests/frame-cost.mjs` |

Route distance in `src/course.js` changes cruise time. Keep the windshield, the sound buffer and the time when cancellation ends on the same clock. When adding a system, also check the HUD tag atlas, the star heading, the scene in `src/voyage.js` and its reflected color in `src/space.js`. The hologram repaints on course and phase changes. Its moving elements use shader uniforms. Keep the projected warp axis tied to the far end of the saucer stripe in `src/space.js` and `src/main.js`. Walk sideways near the glass to check alignment, then test **0** to reset zoom from each view.

The Drydock finish uses `public/space/drydock.webp`. For paint changes, edit `scripts/bow.cjs` and check view **8**. The window’s saucer height and curvature are defined separately in `src/space.js`.

The encounter uses fixed 60 Hz steps. Keep the action clock independent of frame rate and pause it with the game. The target, bolts, and wounds share the ship’s coordinates. Use the same deck equation in `deck()` and the window shader. The combat pass projects the actual eye onto a ship-fixed forward cone. Its depth buffer lets the saucer hide distant fragments. The command deck gates orders separately from combat time so leaving a chair never pauses the fight.

## Tests

- **Build** — `npm run build` creates `dist/`. Use `npm run preview` to inspect the result.
- **Walkthrough** — Press **E** at the lift doors. Walk with **WASD**, look with the mouse and toggle pointer lock with **P**. Check a chair with **E**, pause and resume with **Esc**, then inspect the window with **8**. Check touch controls when changing movement or menus.
- **Browser suite** — With the opening downloaded, use `npm run offline` to build the standalone walkthrough, then `npm test` to check navigation, seating, menus, audio and playback. The tests use Chromium. Set `CHROMIUM_PATH` if the executable is outside `/usr/bin/chromium`.
- **Flight and sound** — Run `node tests/inertia.mjs` for motion limits and `node tests/warp.mjs` for all 56 routes, course timing, free movement, reduced motion and cancellation. Run `node tests/drive-audio.mjs` for cue hashes, loop continuity, synchronization and audio levels.
- **Kharon** — Run `node tests/encounter.mjs` for simulation and balance, `node tests/combat.mjs` for desktop and touch, and `node tests/combat-audio.mjs` for stereo levels. Set `OUT` to a local folder for combat screenshots.
- **Spacewalk** — Run `node tests/eva-sequence.mjs` for geometry, footing, interlocks and recovery, `node tests/eva-flight.mjs` for flight and repairs, `node tests/eva-audio.mjs` for suit sound, and `node tests/eva.mjs` for desktop, touch, damage, pause and repeated trips.
- **Rendering** — `node tests/frame-cost.mjs` samples six views in software WebGL. Compare runs on the same machine.

## Game recordings

The game works without the exported videos. Git includes all runtime sound effects and the edited 13.1-second music cue. Leave the full track and private sources out of commits. Check the rights to any media you intend to redistribute.

`npm run dev` and `npm run build` fetch the 42-second H.264/AAC opening from the live game into `public/opening.mp4` if it is missing. The helper verifies downloads, keeps user-supplied overrides and updates its own cached copies when the manifest changes. Use `BRIDGE_MEDIA=off` to skip the network request. The bridge works offline without a video.

Run `npm run media` to fetch all ten [game recordings](https://uss-enterprise.mensajay.chatgpt.site/films/) into `public/watch/`. The names start with `wide`, `square` or `portrait`. First Light ends in `-42.mp4`, bridge entry in `-14.mp4` and the flight to Vesper in `-30.mp4`. The alternate [Bridge walk](https://uss-enterprise.mensajay.chatgpt.site/films/?format=square&cut=walk) is `square-walk.mp4`. The paths and SHA-256 checksums live in `scripts/recordings.json`. Leave exported MP4s out of commits.

Run `npm run build` and then `python3 scripts/site.py` to create a fresh `build/`. Serve it at the web root and check `/films/`, `/AGENTS.md` and `/llms.txt`. Use `node tests/gallery.mjs` to check the recordings and the download links.

See [Recording USS Enterprise](https://github.com/gameified-films/uss-enterprise/blob/main/docs/rendering.md) for camera captures, video assembly, music timing and artwork generation.

## Credit and contributions

Suggested credit for your README or project page

> Based on [USS Enterprise by gameified-films](https://github.com/gameified-films/uss-enterprise). [Play the original](https://uss-enterprise.mensajay.chatgpt.site/).

Read [CONTRIBUTING.md](https://github.com/gameified-films/uss-enterprise/blob/main/CONTRIBUTING.md) before submitting changes. Keep credentials, personal information, rendered builds and private media out of commits. Preserve the Three.js and texture credits. The original code and artwork have no project license. Credit alone does not grant permission to redistribute material. All third-party names, designs and music belong to their respective rights holders.
