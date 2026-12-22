# Contributing to USS Enterprise

Please credit [gameified-films](https://github.com/gameified-films/uss-enterprise) and link to this repository when sharing your version. See the [agent guide](AGENTS.md) for example credit, scene ideas and setup. A pull request lets the maintainer review a change for inclusion in the original game.

1. Fork [gameified-films/uss-enterprise](https://github.com/gameified-films/uss-enterprise) on GitHub, clone your fork and open the project folder.
2. Start from the current upstream `main` for the original walkthrough. For Kharon combat work, use `upstream/dev-beta` as the starting point in the commands below.

   ```sh
   git remote add upstream https://github.com/gameified-films/uss-enterprise.git
   git fetch upstream
   git switch -c improve-bridge upstream/main
   npm ci
   npm run build
   npm run dev
   ```

3. Choose **Enter bridge** at [localhost:3000](http://localhost:3000). Check the doors, movement, seats, forward window and pause menu. Test your changes on the controls and screen sizes they affect. The first online build downloads the opening. Run `npm run media` for all ten [game recordings](AGENTS.md#game-recordings). With Chromium available, run `npm run offline` followed by `npm test`. Check flight changes with `node tests/warp.mjs` and sound changes with `node tests/drive-audio.mjs`.
   For the Kharon beta, test both a damaged retreat and a rematch. Check both bridge views with **B** or the touch control. Compare a blocked heavy shot with a direct hit, inspect the damage on foot, then check that the hull reading, holes and debris survive warp to another system. Only shields should recover. Let the hull reach zero and watch for follow-up hits, a breach in the glass and the pressure drop. Check the handhold at the chair, near a rail and out of reach in open space. Check that the last shot travels through the glass to the flight console on the same side. Look for a wide opening in the windshield, explosions at both consoles, a scorched deck and debris drawn back out. Check that the red marks stay at the edges, fade before the nacelle is hit and clear on rematch. Check the bridge from the helm and the aft rail. Pause during venting, during the turn across the saucer and again after the nacelle breaks loose. Check both impact directions. The turn should start as the fingers slip. Check that you are at least 60% of the way around at the sill, with no sudden change in speed or flash of the roof. The same bow lights and impact marks should move continuously under the camera. Watch the oldest holes as new shots land. They should remain visible through the freeze. During the turn, look for glass and metal coming through the opening, the damaged consoles behind it and scorch marks across the outer plating. Check the steady view after the turn, 8.5 seconds in space and silence in vacuum. Check that the second engine hit separates the damaged nacelle, that its fire moves with it, and that both engines are attached for the next battle. Check the frozen result, both buttons, a loss on foot and the sound after restarting. Verify that reduced motion keeps the view steady in space. Check the warbird at the forward impulse limit in portrait. Turn away from an incoming salvo and check the stereo direction. Verify that leaving the chair stops new captain commands and leaves assigned crew at work. Try **Auto battle** before warp, take back Helm during combat, pause during a temporary override and check the results with controls hidden. Run `node tests/encounter.mjs`, `node tests/combat.mjs` and `node tests/combat-audio.mjs`.
4. Review `git diff --cached` and your commit identity before committing. Keep credentials, personal information, video exports, private audio sources, dependencies and generated builds out of the pull request. Include the source and redistribution terms for any new third-party assets.
5. Push your branch with `git push -u origin improve-bridge`. Open a pull request against **gameified-films/uss-enterprise → main** for the original walkthrough or target **dev-beta** for changes that require the combat code. Describe the change and checks performed, mention skipped tests and include screenshots for visual changes. Follow the repository's review and branch protection rules.

This project has no license for its original code or artwork. Third-party notices still apply.
