# Command Table

A mobile-first companion for a physical Magic table. Track one to eight players on **One device**, or create a **Shared room** and invite friends by code, link, or QR. Players join in a browser with no accounts or client installation. Hosts run the app with Docker.

Start with the [Docker installation](#docker) below to host on your own computer or server and receive app updates. See the [v0.5.2 changes](docs/releases/v0.5.2.md) for compact boards, new visuals and rules fixes, the [v0.4.1 release notes](docs/releases/v0.4.1.md) for the latest security fixes and the [v0.4.0 release notes](docs/releases/v0.4.0.md) for what is new: Two-Headed Giant, Planechase, dungeons, playgroup stats, saved players, spectator links, simulated dice and more.

**Source-available for noncommercial use:** free to use, modify, and share under the [PolyForm Noncommercial License 1.0.0](LICENSE). Commercial use is not licensed. See [licensing](#publication-and-project-scope) for the scope and earlier releases.

Commander damage is tracked separately for every commander, including partners. Choose **Damage from my own commander** to record or correct combat damage from a stolen commander or redirected attack. Life, poison, cast counts, optional turns, timers, dice, and first-player selection share the same game model in both modes. Warnings are reminders; elimination and rules decisions stay with the players.

During play, tap **Damage** or **Tax** beneath a player's life total for quick commander controls. Both stay visible at zero. Damage remembers the last selected source for each seat on that device, even after the tab closes, and can subtract life in the same action; the displayed damage number is the highest total from one commander. Each partner has its own tax shortcut and cast count.

| Commander controls and player statuses                                                                      | Eight-player table                                              |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![Four-player board with Damage and Tax shortcuts and a poison badge](docs/screenshots/player-statuses.png) | ![Actual eight-player board](docs/screenshots/eight-player.png) |

## Docker

Use the published image for regular hosting, including on your own hardware. The image includes the app and its runtime; you do not need to install Node.js, npm or a compiler on the host.

### Install

1. Install [Docker with Compose](https://docs.docker.com/compose/install/) on the computer that will host the app. See [hardware and operating systems](docs/deployment.md#hardware-and-operating-systems) for the Docker setup to use on your machine.
2. Save [compose.yaml](https://raw.githubusercontent.com/Addison16/command-table/main/compose.yaml) and [.env.docker.example](https://raw.githubusercontent.com/Addison16/command-table/main/.env.docker.example) from this repository into the same folder, then copy `.env.docker.example` to `.env`. From a terminal:

   ```sh
   curl -fLO https://raw.githubusercontent.com/Addison16/command-table/main/compose.yaml
   curl -fL -o .env https://raw.githubusercontent.com/Addison16/command-table/main/.env.docker.example
   ```

   Each release also attaches the same two files, with the second named `docker.env.example`.

3. Edit `.env`: keep `MTG_IMAGE=ghcr.io/addison16/commandtable:latest` and set `PUBLIC_ORIGIN` to the exact URL every player will open. For a home network, use your server's address, for example:

   ```dotenv
   PUBLIC_ORIGIN=http://192.168.1.50:8080
   ALLOW_INSECURE_HTTP=true
   MTG_IMAGE=ghcr.io/addison16/commandtable:latest
   ```

4. In that folder, start the app:

   ```sh
   docker compose -p mtg-util -f compose.yaml pull
   docker compose -p mtg-util -f compose.yaml up -d
   docker compose -p mtg-util -f compose.yaml ps
   ```

5. Open your configured address on your phone or computer. For the example above, that is **http://192.168.1.50:8080**. A phone's `localhost` refers to the phone, so use the server's address for shared play.

For reference, the image pull command is:

```sh
docker pull ghcr.io/addison16/commandtable:latest
```

Compose handles the download, configuration and persistent storage together. The image supports `amd64` and `arm64` hosts. A single container serves the frontend and shared-room server on port 8080; server data stays in the named volume `mtg-util_mtg-util-data`.

The primary Docker image name is **`commandtable`**. The source repository is `Addison16/command-table`. The existing `ghcr.io/addison16/commanders-table` image will be kept as a compatibility alias, and future releases will be published to both names.

On Unraid, add Command Table from its template instead so it shows its icon on the **Docker** page; see [Unraid](docs/deployment.md#unraid).

For public access or installable/offline phone support, configure HTTPS and `ALLOW_INSECURE_HTTP=false` using the [Docker deployment guide](docs/deployment.md#https-through-a-proxy). Keep the chosen address stable so browser saves and guest sessions stay associated with it.

### Update

Keep the app running in Docker and [create a verified backup](docs/deployment.md#back-up). If your existing `.env` still uses the old `commanders-table` image, change its image setting once:

```dotenv
MTG_IMAGE=ghcr.io/addison16/commandtable:latest
```

Keep all other settings, the Compose project/service names, data volume and public origin. The image-name migration originally preserved the v0.2.0 application; both image names now follow stable releases without resetting games or room memberships. From the same configuration folder, run:

```sh
docker compose -p mtg-util -f compose.yaml pull
docker compose -p mtg-util -f compose.yaml up -d
docker compose -p mtg-util -f compose.yaml ps
```

The `latest` tag follows stable releases. Pull downloads the new image; `up -d` recreates the container with it while preserving the mounted data volume. Keep the same Compose project name, `.env`, volume and public origin. Do not use `down -v` when updating: it deletes the server data. Browser-local games remain in their browsers.

Updates are applied when you run these commands or update through your Docker manager; selecting `latest` does not restart containers automatically. Players can tap **Save & update** when the browser update prompt appears. To stay on a fixed release, set `MTG_IMAGE` to a published version such as `ghcr.io/addison16/commandtable:0.4.1`, or to an image digest. See [backup, restore and updates](docs/deployment.md) for details.

## Play

- Choose **Quick 4 · 40 life**, **Quick 2 · 20 life**, or customize a table. Once a table has real names or commanders, **Same table again** on Home starts a new one-phone game with the same players, commanders and life totals. Tap life controls or hold to repeat; a long hold moves by five and then by ten, and the whole hold is one Undo. Open a player's name for **Edit player & commanders**, exact values, poison, commander tools, and rotation. **Save changes** saves the player name, color and commander names/artwork together; Undo restores the whole edit. Recorded damage and casts stay intact. Undo groups an uninterrupted hold while each increment is saved immediately.
- On narrow upright boards, Damage and Tax share a row. Extra counters can expand when space is tight. An unused seat shows the current turn, the last confirmed move and a d20 shortcut. **TV view** on a spectator device hides editing controls and enlarges the score. Tap **Table view** to return.
- **Utilities → Pin favorites** keeps up to two tools first on this browser. **Effects** controls the life pulse, commander strikes, active turn, theme accents and recap replay. System motion preferences take priority.
- **Share game recap** shows a life summary, highlights the largest recorded change and offers optional turn-time bars in the PNG when time has been recorded. Rapid changes can appear as a single step.
- Beneath each life total, **Damage** shows the highest damage received from one commander, and **Tax** shows the additional mana for the next command-zone cast. Both shortcuts stay visible at zero when commander tools are enabled; partners keep separate **Tax I / Tax II** controls. **Poison** appears when its counter is above zero, and disabled trackers stay hidden. Poison and commander-damage warnings use your configured thresholds. Open the player's name for the full breakdown and corrections.
- **Follow device rotation is on by default** on phones and tablets: **Shared table** in landscape and **All facing me** in portrait. Existing browsers adopt this default when this update loads, including those with an older fixed layout saved; a fixed layout chosen afterward is remembered. In a four-player shared table, the top two counters face the far side, the bottom two face you, and larger +/− areas are easy to reach. Rotation preserves the game and each shared guest’s **My seat** selection. **Game menu → Table layout → Follow device rotation** controls this behavior. Choosing a layout or flipping an individual seat turns automatic switching off on that device; turn it back on to follow rotation again. Desktop layouts stay manual.
- To share, choose **Create room**, choose a table size, and open **Live room** for the code and QR. Friends enter their name, choose their own player name and one or two commanders in the lobby, then request a seat. The host previews their choices and taps **Approve seat**; the names appear on everyone's board without resetting any totals. Commander names can be left for later, and commander fields stay hidden when those tools are off. Pending choices survive refresh and can be revised with **Update request**. Pending guests cannot see the game. On the join screen, **Scan a room code** reads the host's QR with the camera where the browser allows it. The host can also switch on **Allow spectators** to get a separate watch link and QR: spectators see the live table read-only, never take a seat, and lose access when the host switches it off.
- Every approved player, including the host, controls only their own life, trackers, player name, and commanders. Everyone can view the other players and read their commander cards. The host manages invitations, seat assignments, and table controls. After undoing your own action in a room, **Redo** in History puts it back until anyone changes the table. **My seat** makes your controls larger.
- **Commander artwork** is optional in setup, joining, and **Edit player & commanders**. Type a name and choose a suggested card, or paste a Scryfall card link and tap **Find artwork**. During play, tap **Save changes** to save the selected art with the rest of the player details; partners share the panel. Artwork follows approved guests, saved games and rematches. **Remove artwork** restores the plain background after saving. Player details show artist credits and a link to the full card. Manual names still work without artwork or internet.
- To read another player's commander, tap their name/profile and choose **View commander**. The full card appears with readable rules text, mana cost, type and stats. Select either partner or switch faces on a double-faced card. **Rulings & notes** loads Scryfall's card-specific rulings with dates and source attribution. Rulings can be retried independently if lookup fails; previously loaded rulings stay available in the current tab for up to one hour, including during an outage. Saved names work even without selected artwork. Viewing is read-only: approved guests can read any player's commander without gaining permission to edit that seat.
- **Utilities → Group life change** applies one effect to selected opponents. Choose the caster first; all other active players are selected initially, and you can deselect anyone unaffected. The caster cannot be selected for life loss. Enter life lost per opponent and, optionally, the **total** life the caster gains; gain is never guessed or multiplied. Review each before/after total, then apply. One Undo reverses the whole effect. This tool is available for games on one device and, in a shared room, to the host; other players still update only their own life, and the host can undo the effect. If the table changes before saving, review the effect again. If a save is not confirmed, check totals/history and clear the form before starting another effect. Card rules, prevention and replacement effects remain the players' decision; this tool changes life only.
- **Archenemy** is a game preset. Choose who plays the archenemy; everyone else is one team. The team starts at 40 life and the archenemy at 60 by default (both editable in setup). Start one from Home with **Archenemy · 1 vs 3**, or choose the preset in setup. The archenemy's seat is outlined in red and carries an **Archenemy · Schemes** chip that opens the scheme deck. **Shuffle the scheme deck** builds it from all 102 official scheme cards (Archenemy 2010 with its promotional schemes, Archenemy: Nicol Bolas, and Duskmourn Commander), or only the sets you pick. **Set the top scheme in motion** reveals the next card with its art and rules text; it then goes to the bottom, so the deck cycles through every card. Ongoing schemes stay face up, are skipped while they are out, and return to the cycle when abandoned. The deck is shared in rooms, can be undone, and is reshuffled for a rematch. Playing with a physical deck? Record schemes by name instead. Rules text works offline; card art needs a connection. The archenemy takes the first turn; with turn tracking on, **Next turn** alternates between the archenemy and the team's shared turn. Group life changes treat only the other side as opponents. When the archenemy or the whole team is eliminated, the board says who won, and the final recap offers **The team wins**.
- **Set the mood** on Home switches the whole table look in one tap. **Settings → Appearance** offers ten coordinated looks: **Gilded night**, **Celestial spell**, **Verdant haven**, **Dragon’s hearth**, **Sunlit plains**, **Vampire’s court**, **Necropolis**, **Phyrexian oil**, **Tidal sanctum**, and **Opal dreams**. One tap sets a matching palette, accent and finish while keeping your chosen light/dark mode. Open **Customize colors & finish** for individual controls. It offers **Classic**, **Arcane**, **Forest**, **Ocean**, **Ember**, **Monochrome**, **Dawn**, **Crimson**, **Shadow**, and **Phyrexian** color themes with live previews. Each works with **Light**, **Dark**, or **Use device setting**. Accents default to **Gold**; choose **Red**, **Violet**, **Green**, **Blue**, **Rose**, **Teal**, or **Copper** for another color. Eight table finishes bring matching materials to the table and every player panel: **Astral silk**, **Dragonfire**, **Celestial atlas**, **Verdant sanctuary**, **Stormglass**, **Prismatic veil**, **Gilded marble**, and **Onyx minimal**. Choose from visual previews or the background selector. **Reset appearance** restores the defaults. Choices are remembered in this browser, work offline after the app has loaded successfully and been cached, and leave player colors, game data and everyone else’s display unchanged. During a game, open **Game menu → Display & preferences**.
- **Utilities** adapts rendering detail for crowded throws and slower devices while keeping every recorded result and its motion. It rolls 3D dice over the life-counter board, with smooth bevels, soft lighting, subtle resin grain, recessed ink numbers and contact shadows. Each die is thrown with real rigid-body physics: it tumbles in from the players' side, strikes the table on its corners, bounces, rolls and settles on a face by itself, then shows the recorded face straight on with upright lettering. No two throws move alike, and the result is always the saved one. **Roll for** matches the resin body to a player’s seat color; local rolls default to the last player saved or selected, and shared guests default to their own seat. Table rolls use warm ivory. Coins have a metallic face and a milled rim. Rerolls, percentile pairs and replays keep the selected player. Each player gets a matching colored die in **d20 for everyone**; tied leaders roll again before the starting player is revealed. Every approved room member can roll for the table. Results are saved before animation; skipping or reopening a result never rolls again. Sound effects add a knock at each strike on the table, louder for harder hits; **Display & preferences → Test dice sound** previews it.
- **Turn tracking** is off by default. Enable it in Utilities to show a compact **Next turn** button beside Undo; shared turn controls belong to the host. The player whose turn it is shows a small **turn clock** that restarts each turn. The game timer is also in Utilities.
- **Two-Headed Giant** is a game preset for an even number of players in teams of two. Start one from Home with **Two-Headed Giant · 2 vs 2**, or choose the preset in setup. Each team shares one life total (30 by default), one poison total (15 to lose) and one turn; changing either teammate's life changes both. Seats carry a **Team A / Team B** tag, eliminating a player eliminates their teammate, and the winner screen and recap name the winning team.
- **Planechase** (Utilities) builds one shared planar deck from every printed plane and phenomenon, or only the sets you pick: the classic Planechase cards, March of the Machine Commander, and Doctor Who. Opening phenomena move to the bottom of the deck. Planeswalking keeps this turn’s roll cost. **Roll from card effect** leaves the cost unchanged. Advance the turn or use **New turn · Reset cost** when turn tracking is off. The current plane shows its art and full rules text, the **planar die** shows Blank, Chaos or Planeswalk and counts this turn's rolls so the next roll's cost is clear, and **Planeswalk** moves to the next plane. A chip on the board names the current plane. The host sets the deck up in a room; any seated player can roll and planeswalk. Rules text works offline; card art needs a connection.
- **Optional trackers** (setup and Utilities) are off until the table wants them: per-player counters such as Energy, Experience, Rad, Tickets, The Ring and City’s blessing, or any name you type, plus the **Monarch**, **Initiative** and **Day and night** markers. A counter appears on a seat once it is above zero. In a room, players claim Monarch or Initiative for their own seat and the host can move or clear them.
- **Utilities → Random opponent** picks one of the selected player's opponents still in the game, with the same saved-before-animation result as a die. **Utilities → Look up a card** reads any card by name or Scryfall link with its rules text and rulings.
- **Dungeons** (Utilities) keeps each player's place when they venture into the dungeon: **Lost Mine of Phandelver**, **Dungeon of the Mad Mage**, **Tomb of Annihilation**, and the **Undercity** for the initiative. The map highlights available exits. Tap an exit number or its named button to advance. Open **All rooms & rules** for the full text. Completed dungeons are counted for the game. Players move their own marker in a room, and Undo steps back a room.
- **Storm count & mana pool** (Utilities) is a scratchpad for a big turn: count spells cast for storm and track floating mana by color. It stays on your device, and with turn tracking on it clears itself when the turn passes.
- **Life history** in a player's details lists that seat's life changes, newest first, with the time into the game.
- **Record winner** (Game menu) saves who won, a team win, or a draw. The winner screen records it for you. **Playgroup stats** on Home and in the Game menu counts every finished game in this browser: games, wins and win rate per player and per commander, and average game length. Results can be corrected or removed, and the stats exported. **Import stats from another device** adds the games from an exported file without duplicating any already counted. Nothing leaves the browser.
- **Saved players**: in a player's details, **Save to my regulars** keeps their name, color and commanders on this device. Pick a regular in setup or when joining a room to fill a seat in one tap; manage the list in Settings. In setup, **Shuffle seating** deals the players into a random seating order.
- **Deck links**: paste a public **Archidekt** deck link in setup, when joining, or in player details to bring in its commander and artwork. Moxfield links are recognized, but Moxfield currently refuses automated readers, so the app says so and asks for the commander name instead.
- **Seat background**: in player details, choose any card's art as that seat's background in place of the commander art (shared with the table), or a photo from this device (kept on this device only).
- **Keyboard shortcuts** on a computer: **U** or **Ctrl+Z** undo, **N** next turn, **D** utilities, **M** game menu, **H** history, **?** settings, and **1–8** open a seat. They never fire while typing. The list is in Settings.
- **New game** asks **One phone** or **Multiple phones** again and opens a fresh setup with default players, colors, commanders and settings. Previous player details do not carry over; choose a preset and starting life for the new table. Tap the **Command Table** logo for Home and the last ten unfinished local/shared games. **Resume** reopens the original local game with its names, totals, and history, or reconnects to a shared room using the current guest cookie.
- **Eliminate player** (in a player's details) shows a short notice on every screen that fades back to the table by itself and never blocks a tap. When only one player is left in a game of two or more, a **winner screen** names them. Archenemy team victories remain shared and are announced on the board. On one device, or for the host of a shared room, it offers **Rematch** and **End game**; **Back to the table** keeps playing, and Undo or **Restore player** brings the eliminated player back. Elimination stays a manual decision: zero life, poison and commander-damage thresholds only show warnings.
- **End game** offers **Rematch**, **End game** or **Cancel**. **Rematch** keeps the current player names, colors, commanders/artwork and shared seats, restores the configured starting life (including custom values), and clears counters, damage, commander casts, markers, elimination, turns, timer, dice and undo history. Names and commanders remain editable in player details. Choosing **End game** returns everyone to the starting options after the ending is saved. **Recently ended** keeps up to ten recent games available for 24 hours. **Reopen** restores the original totals, damage, commanders and history; the timer stays paused. In shared rooms, only the host can reopen play, and existing seat assignments remain intact. **View final game** lets you inspect a finished game and still use its dice. Starting another game does not remove the recovery entry. Expired recovery entries disappear; existing archives and server retention remain separate.
- **Game menu → Share game recap** creates a PNG with player colors, names, commanders, life totals and game duration. During play it is marked **In progress**. For a final recap, end the game, choose **View final game** from Home, then open the recap. A recorded winner is preselected, and you can choose a different winner or draw for the image; the app never guesses a winner or changes the saved game. Once life totals have changed, the image includes a **life graph** of every player across the game. With turn tracking on, the recap also lists the **time each player spent on their turns** (per side when turns are shared); time while the timer is paused is left out. Use **Share image** where supported, or **Download PNG**. The image is generated on your device with no external artwork requests.
- **Game menu** also offers history, settings, export/import, rematch, and archived local games. A rematch keeps room assignments and seat identities. A new shared setup creates a new room; previous unfinished rooms stay resumable. Local archives and the unfinished-game list are each bounded to ten stored entries.

Exact life, recorded damage and cast corrections stay in their fields until saving is confirmed. A rejected correction keeps its draft for review and retry. In player details, **Artwork framing on this device** lets you move each saved commander’s crop without changing anyone else’s display.

If a shared connection drops, new edits pause. Reconnecting accounts for already-submitted actions before enabling controls. **Continue a copy on this device** forks the last confirmed game into independent local play; it never merges back into the room.

## What is remembered

| Data                                          | Location and lifetime                                                |
| --------------------------------------------- | -------------------------------------------------------------------- |
| Local game, ten recent games, preferences     | IndexedDB in this browser at this exact scheme, host, and port       |
| Shared games, memberships, operation receipts | Server SQLite volume; inactive rooms expire after 30 days by default |
| Guest authority                               | Persistent HttpOnly cookie with a rolling 90-day lifetime by default |
| Unused guest sessions                         | Removed a day after their last use when they belong to no room       |
| Local installation ID                         | Random organizational ID; never a login or room credential           |

Clearing site data, switching browser profiles, or changing the URL can lose local access. **Export game backup** creates portable JSON without credentials. Import validates the file and creates a local game, preserving the receiving browser's identity. Server backups do not include browser-local games. Maintenance source builds add verified daily SQLite backups (14 scheduled copies by default) and private operator diagnostics; see [automatic backups and diagnostics](docs/deployment.md#automatic-backups-and-private-diagnostics). Automatic copies in the data volume still need a separate off-host copy for protection from host loss.

Losing a guest cookie means requesting host approval for a replacement seat. A lost host cookie has no invitation-code recovery; transfer host to another approved guest before leaving when appropriate. If the host's guest session expires while others keep the room active, the longest-seated approved player becomes host. Heartbeats alone do not keep an inactive room alive. Room details show its expiry and previous match exports.

If browser storage is blocked, local play continues in memory with a visible warning. Export before leaving. Unreadable or future-version saves are preserved for recovery rather than silently reset.

## Offline and installation

One-device play works without a guest session or network connection. A production build can reopen offline after its service worker has installed through HTTPS or localhost. Plain HTTP on a LAN supports core play and saving, but is not a secure context for offline installation or wake lock.

Looking up new artwork requires internet access. Selected card metadata is saved with the game. On an installed production app, viewed Scryfall art crops are cached separately (up to 64 images for 30 days); uncached or unavailable artwork falls back to the normal panel while counters keep working.

Commander card and ruling lookups also require internet access. Recently read card text and rulings can reopen from the current tab's memory for up to one hour, including during a connection outage. Reloading clears those text caches; full card images are not guaranteed to work offline. If an image cannot load, available card text remains readable. Group life changes in one-device games and recap PNG exports work offline after the app has loaded.

On iPhone Safari, use **Share → Add to Home Screen**. On Android, use the browser's install/home-screen menu. Installed apps and ordinary browser tabs can have separate storage. Settings explain optional fullscreen, vibration, sound, and keep-awake behavior. System reduced motion always takes priority. Updates wait for **Save & update**, then confirmation; they do not force a reload during play.

## Development

Use **Node 26 LTS** (`.nvmrc`) and npm. A compiler toolchain (Python 3, make, and a C++ compiler on Linux) is needed if the native SQLite dependency cannot use a prebuilt binary.

```sh
npm ci
npm run dev
```

Open **http://localhost:5173**. This starts Vite and the API server together; Vite proxies HTTP and WebSockets to port 8080. Development data goes in ignored `.mtg-data/`. Use the published Docker image above for regular hosting and updates.

For phones on the same network, replace the example address with your computer's LAN IP:

```sh
PUBLIC_ORIGIN=http://192.168.1.50:5173 ALLOW_INSECURE_HTTP=true npm run dev
```

Open **that exact address** on the computer and every phone. A phone's `localhost` refers to the phone. Allow port 5173 through your local firewall if needed; the development proxy uses API port 8080 internally. Avoid exposing a development server publicly.

For testing a production build directly during development:

```sh
npm run build
PUBLIC_ORIGIN=http://localhost:8080 ALLOW_INSECURE_HTTP=true npm start
```

`npm start` serves both the built frontend and backend at port 8080. Optional configuration can be copied from `.env.example` to `.env`; explicit environment variables take precedence. The example `.env` uses **5173 for development**: change `PUBLIC_ORIGIN` to the actual production address before starting or sharing a room.

### Build a development image

Contributors can test source changes in Docker too. From a source checkout, run:

```sh
PUBLIC_ORIGIN=http://localhost:8080 ALLOW_INSECURE_HTTP=true \
  docker compose -p mtg-util -f compose.local.yaml up -d --build
```

This builds your checkout rather than downloading a release. For regular hosting and image updates, use `compose.yaml` and the published `latest` image. Both examples use the same project and volume; run only one at a time. Details are in the [local image guide](docs/deployment.md#start-a-locally-built-image).

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install --with-deps chromium webkit
npm run test:e2e
npm run test:pwa
npm run test:proxy
npm run test:lan
docker build -t mtg-util:local .
npm run test:container
```

`test:e2e` starts development servers when needed. `test:pwa` starts a temporary production server and verifies offline reopening and prompted updates in both browser engines. `test:proxy` requires OpenSSL and verifies HTTPS cookies and WSS using a temporary certificate. Container checks use their own temporary volumes.

If the regular Docker app already uses port 8080, give browser tests a separate API port:

```sh
PORT=8083 PUBLIC_ORIGIN=http://localhost:5173 ALLOW_INSECURE_HTTP=true npm run test:e2e
```

See [testing evidence and the physical-device checklist](docs/testing.md), [architecture](docs/architecture.md), [milestone status](docs/progress.md), and [asset licenses](docs/assets.md). Automated browser coverage is not a claim of physical iPhone/Android validation.

## Publication and project scope

Starting with v0.1.2, application code, documentation, and original artwork are available under the [PolyForm Noncommercial License 1.0.0](LICENSE), SPDX identifier `PolyForm-Noncommercial-1.0.0`. You may use, modify, self-host, and share the app for noncommercial purposes, retaining the license terms and required notice.

Commercial use is not granted, including resale, paid hosting, and use for commercial purposes even when no copy is sold. The license defines its permitted personal and noncommercial organizational uses. These terms are **source-available, not OSI open source**; see the full [license](LICENSE) and [official license text](https://polyformproject.org/licenses/noncommercial/1.0.0).

**Earlier releases keep their original permissions:** [v0.1.0 remains MIT](https://github.com/Addison16/command-table/blob/v0.1.0/LICENSE), and [v0.1.1 remains MIT with Commons Clause](https://github.com/Addison16/command-table/blob/v0.1.1/LICENSE). This change does not revoke permissions already granted for those releases or code available under their original terms. Bundled fonts and dependencies retain their separate licenses; see [asset licenses](docs/assets.md).

The release workflow verifies the app, Chromium/WebKit journeys, offline updates, HTTPS/WebSockets, and native amd64/arm64 containers before publishing GHCR images and GitHub release downloads. Maintainers publish updates by bumping the package version and pushing a matching `vX.Y.Z` tag; see [publishing a release](docs/deployment.md#publishing-a-release).

This is an independent manual tracker, not a Wizards of the Coast product or a rules engine. Accounts, a bundled card database, team formats beyond Archenemy and Two-Headed Giant, and multi-server deployment are outside this release. [BUILD_PLAN.md](BUILD_PLAN.md) describes the product and implementation as built, including how it differs from the original specification.
