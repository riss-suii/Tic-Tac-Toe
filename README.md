# Super Mario Tic-Tac-Toe

A Super Mario-themed take on the classic Tic-Tac-Toe game, built with plain HTML, CSS and JavaScript (ES modules). No build step and no dependencies.

## Features

- **2 Player:** create a game, share its key, and let another player join. Others can watch with the same key.
- **Vs Bowser:** practice against a bot opponent that uses minimax. Bowser sometimes plays a random move (see `BOT_MISTAKE_RATE`), so he can be beaten.
- **Dice roll for first move:** each player presses ROLL, and the higher number goes first. Ties roll again.
- **Rematches:** play again with the same opponent, with a running scoreboard of wins, draws and losses.
- **Sound effects:** synthesized with the Web Audio API, with a mute toggle that is remembered.
- **Responsive layout:** works on phones, tablets and desktops, in portrait and landscape.

## Getting Started

The game uses ES modules, so it has to be served over HTTP. Opening `index.html` directly from the file system will not work.

```
# Start Payara Server 5
asadmin start-domain

# Deploy the application
asadmin deploy <application-war-file>
```

Then open http://localhost:8080/<application-context-root>.

## How to Play

1. Pick **2 PLAYER** or **VS BOWSER**.
2. For 2 player, enter a key (or press **AUTO**) and choose **CREATE GAME**. The other player enters the same key and chooses **JOIN GAME**. **WATCH GAME** joins as a spectator.
3. Each player presses **ROLL** to decide who goes first.
4. Take turns hitting the `?` blocks. Three in a row, across, down or diagonal, clears the stage.
5. If all 9 blocks are filled with no line, it's a draw.

## Multiplayer Mode

Both players go through a multiplayer servlet, so they can use different browsers and devices.

Online play uses the multiplayer servlet in the course's `TicTacToeServer.war`
(`/TicTacToeServer/tictactoeserver`, port 8080). Move history uses the separate
[Tic Tac Toe web service](https://github.com/riss-suii/Tic-Tac-Toe-WebService)
(`/tictactoeserver/api/v1`). Deploy both on the same Payara; the paths differ only in
letter case, and Payara treats them as different applications.

The game uses only these five endpoints (all `GET`, under `<multiplayer base>/`), with exactly the parameters shown. `ServerApi` (`js/services/serverApi.js`) exposes nothing else, and the session never calls the server directly.

| Endpoint | Parameters | Used for |
| --- | --- | --- |
| `createGame` | `key=yourId` | Take a seat in the game with this id: the first caller gets `X`, the second gets `O` (and starts the game); a third caller is answered `[GAME ALREADY STARTED]` |
| `move` | `key=yourId&tile=playerTile&y=yPos&x=xPos` | Add a move (`[TAKEN]` if the block is already hit) |
| `reset` | `key=yourId` | Remove the game with this id (`[EXIT]`, or `[NO GAME TO RESET]` if there was none) |
| `check` | `key=yourId` | `true` once the game with this id has both players; `false` while waiting for player 2 and when no such game exists |
| `board` | `key=yourId` | The board, e.g. `X::O::::::`; `[GAME NOT YET STARTED]` until both players are in |

`key` is the shared game id shown in the lobby as the game key: both players use the **same** id, because a different id is a different game on the backend (both callers would get `X` and neither game would ever start). The backend gives each player a different seat instead — the first caller is `X`, the second is `O` — and the frontend keeps that per-player seat locally as `<key>|<tile>` (see `GameSession.seat()`).

**Duplicate ids are checked against the backend before a game is created.** `check` alone cannot spot a waiting game (it answers `false` for waiting and for missing alike), so creating is: `check(key)` — `true` means a game with this id already started, so the id is in use; otherwise `createGame(key)` — `X` means the id was free, `O` means a waiting game with this id already exists in the backend, so the seat just taken is undone (`reset` + `createGame` again, which leaves the waiting host waiting) and the id is reported as in use. **JOIN** is the mirror image: it takes the `O` seat, and removes the empty game again if it got `X` (nobody was waiting). **WATCH** only works once `check` is `true`.

To run it:

1. Deploy `TicTacToeServer.war` (multiplayer) and the web service WAR (history) on Payara, port 8080, and start the domain.
2. Serve this folder over HTTP (e.g. copy it into Payara's docroot, or any static server) and open `http://<host>:<port>/<folder>/index.html`.
3. On another device on the same Wi-Fi, open the same address with this PC's IP. Allow the ports through the firewall.

### Leaving, rematches and reloads with five endpoints

There is no `status` endpoint and no heartbeat: the servlet only knows the endpoints in the table above, so leaving and rematches are built from `check`, `board`, `createGame` and `reset`.

- **EXIT GAME** (and a lost or duplicated tab, or a cleared saved session) calls `reset`, removing the game on the server. The opponent polls `check` every tick; while a round is on, `false` for `MISS_LIMIT` polls in a row means the game is gone, so the opponent is told "OPPONENT LEFT" (a spectator is told the game ended).
- **Closing or reloading a tab leaves the game.** On `pagehide`, a player's tab sends `reset` for its game id (waiting or in play) with `fetch` keepalive so the request survives the unload, tells any other tabs of the same player it has ended, and clears its saved session — a spectator's tab never sends `reset`. A page restored from the back/forward cache (`pageshow` with `persisted`) reloads fresh into the lobby rather than resuming the frozen page. Closing and reloading cannot be told apart at `pagehide`, so leaving wins over rejoining: a reload ends the game for both players, exactly like closing the tab. What still cannot be detected is a crash or kill that never fires `pagehide` (and no heartbeat ever reaches the server) — then the game stays on the server and the opponent keeps waiting on the last board, unless another tab of the same player notices the silence (see Tabs below).
- **Rematch:** pressing PLAY AGAIN checks the game. If the finished game is still on the server, it is removed (`reset`) and a fresh waiting game is created for the opponent to join; if the opponent already asked, their waiting game is taken instead (seat `O`). An exit and a rematch request both make `check` turn `false` on a finished board, so nothing is decided automatically: after `MISS_LIMIT` failed checks the finished screen says "OPPONENT LEFT OR WANTS A REMATCH" and the player chooses. Pressing PLAY AGAIN probes with `createGame` — `O` means a waiting rematch game was there to join (the next round starts), `X` means nobody was waiting (the opponent left), in which case the seat just taken is undone (`reset`) and the match ends as "OPPONENT LEFT" with the final score. A spectator cannot probe (spectators never reset the room) and is simply told the game ended if a finished game stays gone.
- **Dice:** both players get the same dice from the shared key and round number. Pressing ROLL tells the history web service (`POST /dice/roll`), which answers `WAIT` until both players pressed and then `GO` with a shared delay, so both animations start together; after `ROLL_SYNC_TIMEOUT_MS` without the opponent, the roll plays anyway, and if the call fails it plays locally rather than stalling.

### Tabs of the same browser

- **Reload / cache restore:** like closing the tab, it leaves the game (see above): `pagehide` resets the game and clears the saved session, and a cache-restored page reloads into the lobby — there is no restore/reconnect after a `pagehide`.
- **Duplicated tab:** it starts with a copy of the saved session, notices through a `BroadcastChannel` that the original is still open, and joins the same game as a second view of the same player. If either of the two tabs closes or reloads, its `pagehide` ends the game for everyone right away (the other tab is told over the channel); if a tab instead stops responding without a `pagehide` (crash), the surviving tab notices its silence after `SIBLING_TIMEOUT_MS` and ends the game the same way.
- **Cleared session:** the saved session is each tab's ticket to the game and is checked every second. If it is cleared (for example Clear storage in the browser's developer tools) the game ends for everyone.
- The polling timer runs in a Web Worker (`utils/ticker.js`) so that hidden tabs are not slowed down by the browser.

## Project Structure

```
.
├── index.html
├── assets/images/           # Pixel-art sprites (coin, mushroom, piranha plant, ? block)
├── css/
│   ├── style.css            # Entry point, imports everything below
│   ├── global.css           # Variables, reset, base styles, page layout, shared animations
│   ├── responsive.css       # Media queries
│   └── components/
│       ├── backdrop.css     # Sky, hills, clouds, ground
│       ├── header.css       # Title, room info, status bar
│       ├── navbar.css       # Controls bar, mode picker, help button
│       ├── button.css
│       ├── card.css         # Cards and scoreboard panels
│       ├── modal.css        # Modal overlay and how-to-play dialog
│       ├── board.css        # Game board, blocks, coin animation
│       ├── dice.css
│       ├── history.css       # Watch-history page, round detail and replay modal
│       ├── toast.css
│       └── lobby.css
└── js/
    ├── main.js              # App entry point
    ├── pages/               # Lobby and game pages
    ├── components/          # UI components
    ├── services/            # Game session, APIs, CPU opponent, audio
    └── utils/               # Config, helpers, dice, assets
```

## Code Overview

- **Modules:** every file exports a single class or object and imports what it needs. `index.html` loads only `js/main.js`.
- **Components:** each UI component builds its own DOM and exposes a small API (`update`, `show`, `render`, ...).
- **`GameSession`:** owns the game state and phases (`lobby`, `waiting`, `rolling`, `playing`, `finished`, `ended`) and emits `state` events that the pages render.
- **`ServerApi`:** the servlet endpoints above, and nothing else, so the session never calls the server directly.

## Configuration

Settings live in `js/utils/config.js`.

| Option | Description |
| --- | --- |
| `SERVER_PORT`, `SERVER_URL` | Payara port, or a full multiplayer base override |
| `MULTIPLAYER_PATH` | Multiplayer servlet path on the Payara host (default `/TicTacToeServer/tictactoeserver`, after the deployed `TicTacToeServer.war`; if the WAR is deployed under another context root such as `tictactoe`, the base is `/tictactoe/tictactoeserver` — set this, or `SERVER_URL`, to match) |
| `HISTORY_URL`, `HISTORY_PATH` | History web service base override / path (see Game History below) |
| `POLL_MS` | How often to check for game updates |
| `MISS_LIMIT` | `check` answers of `false` in a row before acting: during a round the game is considered gone (the opponent removed it); after a finished round the player is offered to join the waiting seat, which tells a rematch request from an exit |
| `ROLL_SYNC_POLL_MS`, `ROLL_SYNC_TIMEOUT_MS` | Dice sync polling interval, and how long to wait for the opponent's ROLL before rolling anyway |
| `SLEEP_GAP_MS` | Gap between polls after which the page assumes the computer slept, so tab-presence timers restart instead of ending the game |
| `REQUEST_TIMEOUT_MS` | How long a request to the server may take before it counts as failed |
| `SIBLING_GRACE_MS`, `SIBLING_TIMEOUT_MS` | Same for another tab of the same player (a duplicated tab): closed, or silent without a close event |
| `DICE_STEP_MS`, `DICE_SPIN_MS`, `DICE_END_MS` | Dice roll timing |
| `BOT_DELAY_MS` | How long Bowser "thinks" before moving |
| `BOT_MISTAKE_RATE` | Chance (0 to 1) that Bowser plays a random move. Default `0.3`, so he can be beaten. `0` means he never errs |
| `KEY_LENGTH`, `KEY_PATTERN` | Game key generation and validation |

## Browser Support

Any modern browser with ES module, CSS container query, `localStorage` and `sessionStorage` support.

## Game History

Moves are saved to the Tic Tac Toe web service (`CONFIG.HISTORY_PATH`, default `http://<page host>:8080/tictactoeserver/api/v1`). Each frontend generates its own player's UUID once (crypto-random, kept in the tab's `sessionStorage` — so a reload or duplicated tab keeps the same player's ID, while another tab or window, being the other player, gets a different one). The UUID identifies the player, never the character their tile shows: there are no per-character player IDs. Each player records only their own moves, under their own UUID, so each move is saved once, by the player who made it; in a solo game the solo player also records Bowser's moves, under a UUID generated for the bot for that match. Each **round** is saved as its own game: the web service refuses a block used twice within one `gameid`, and rounds reuse blocks, so both frontends derive a `gameid` per round from the shared game key, a per-tab match counter for that key and the round number, and the halves saved by the two players join per round. The tab also remembers, for each `gameid`, the game key, match and round it belongs to, since the web service stores only the `gameid`.

**HISTORY** in the lobby opens the history page, which lists one entry per **match** this tab's player took part in (queried by that player's UUID): the saved rounds are grouped again by game key and match number, and the entry is labelled with its game key when this tab recorded it. The page works out each round's players, winner and dates from its saved moves. Opening a match lists its rounds in play order (result and dates per round, wins/draws tally at the top), and any round can be replayed in a modal, one move every 2 seconds with its move number, player, symbol, block and time. BACK in the replay returns to the previous page. The web service (`/games/save`, `/games/{gameid}`, `/players/{playerid}/games` and `/dice/roll`) must be running for saving, replaying and dice sync to work — if it is not, moves play normally (the dice rolls locally) but a "MOVE NOT SAVED TO HISTORY" toast appears, and the history page says the web service is not running.
