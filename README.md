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

# Start Payara Server 5
asadmin start-domain

# Deploy the application
asadmin deploy <application-war-file>

Then open http://localhost:8080/<application-context-root>.

## How to Play

1. Pick **2 PLAYER** or **VS BOWSER**.
2. For 2 player, enter a key (or press **AUTO**) and choose **CREATE GAME**. The other player enters the same key and chooses **JOIN GAME**. **WATCH GAME** joins as a spectator.
3. Each player presses **ROLL** to decide who goes first.
4. Take turns hitting the `?` blocks. Three in a row, across, down or diagonal, clears the stage.
5. If all 9 blocks are filled with no line, it's a draw.

## Multiplayer Mode

Both players go through a multiplayer servlet, so they can use different browsers and devices.

**Connected mode (recommended):** the game is bundled into the TicTacToe web service WAR
(`src/main/webapp`), which also provides the multiplayer servlet. Deploy that one WAR and
open `http://<host>:8080/tictactoeserver/index.html` on both devices — no separate course
servlet or docroot copy is needed. When the page comes from that WAR, the game uses the
same-origin `/tictactoeserver/multiplayer` endpoints for 2-player and
`/tictactoeserver/api/v1` for history. Run it with `./mvnw clean package payara-micro:start`
in the web service folder (`JAVA_HOME` set), or deploy the WAR to a standalone Payara.
After editing this folder, refresh the copies in the WAR with
`powershell -ExecutionPolicy Bypass -File .\sync-frontend.ps1` in the web service folder.

**Separate mode:** served on its own (e.g. a static file server, or copied into Payara's
docroot), the game talks to the web service WAR's multiplayer servlet on the page's host
at port 8080 (`http://<page host>:8080/tictactoeserver/multiplayer`) — so the WAR still
has to be deployed/running there, but the page itself does not have to come from it.

The game uses these endpoints (all `GET`, under `<multiplayer base>/`):

| Endpoint | Parameters | Used for |
| --- | --- | --- |
| `createGame` | `key` | Take a seat: the first caller gets `X`, the second gets `O` (and starts the game). The seat's token comes back in the `X-Seat-Token` response header |
| `status` | `key`, `tile`, `token` | The server's word on the game for this seat (`WAITING`, `PLAYING`, `OPPONENT_DISCONNECTED`, `DISCONNECTED`, ...). Polled every tick; with a seat it is also the heartbeat that keeps the seat alive |
| `leave` | `key`, `tile`, `token` | This seat left: the server ends the game, tells the opponent, and refuses this seat back in |
| `rematch` | `key`, `tile`, `token` | Ask for another round on the finished board; the server clears the board once both seats have asked |
| `move` | `key`, `tile`, `y`, `x`, `token` | Add a move |
| `reset` | `key` | Remove the game (legacy cleanup; leaving is `leave`, a rematch is `rematch`) |
| `check` | `key` | `true` once the game has two players and has not ended |
| `board` | `key`, `tile`, `token` | Read the board |
| `roll` | `key`, `tile`, `token` | Sync the dice animation: `WAIT` until both players pressed ROLL, then `GO:<ms>` to start together |

For separate mode:

1. Deploy the web service WAR on Payara (port 8080) and start the domain — it provides both the multiplayer servlet and the history API. A separately served page can reach it because the servlet answers CORS `*`.
2. Serve this folder over HTTP (e.g. copy it into Payara's docroot, or any static server) and open `http://<host>:<port>/<folder>/index.html`.
3. On another device on the same Wi-Fi, open the same address with this PC's IP. Allow the ports through the firewall.

2-player needs the updated web service WAR: the seat tokens, `status` heartbeat and `leave` live there, and the page believes the server's verdict instead of guessing locally. Point `SERVER_URL` in `js/utils/config.js` at another running WAR's multiplayer base if needed; the old course servlet no longer works for 2-player.

### Disconnects, decided by the server

- Each seat gets a token from `createGame` and proves it on every seat call. The session polls `status` with its seat every tick, which is also the heartbeat.
- If a seat goes silent longer than the server's `multiplayer.disconnect.timeout.ms` (tab closed, connection lost, crash), the **server** marks it disconnected and ends the game: the opponent is told "OPPONENT DISCONNECTED", the disconnected seat is told "DISCONNECTED" and cannot come back — `createGame` for that key answers `[GAME ENDED]` while the ended game is retained. A quick reload inside the timeout still reconnects, because the seat was never marked disconnected.
- **EXIT GAME** (and a lost or duplicated tab) calls `leave`, so the opponent is told "OPPONENT LEFT" right away — distinct from a disconnect and from a rematch request (`rematch`, after a finished round; the other seat's `status` is then `REMATCH_REQUESTED`).
- `check` still answers `false` both for a game waiting for player 2 and for one that doesn't exist, so **JOIN** simply tries to take the second seat (and removes the empty game again if nobody was waiting), and **WATCH** only works on a game that already has two players. A spectator's `status` turns into `ENDED` when a player disconnects or leaves.
- Both players get the same dice from the shared key and round number. Pressing ROLL tells the server (`roll`), and the animation starts on both screens together once both players have pressed; after `ROLL_SYNC_TIMEOUT_MS` without the opponent pressing, it rolls anyway instead of waiting forever. If the roll call itself fails (network), the roll still plays locally rather than stalling the game; a server *ended* reply is never rolled over.

### Tabs of the same browser

- **Reload:** the tab keeps its saved session (`sessionStorage`, including the seat token) and asks the server (`status`) whether the seat is still alive. Still alive (reload inside the heartbeat timeout) reconnects; already marked disconnected or left does **not** come back — the session is cleared and the player stays in the lobby.
- **Duplicated tab:** it starts with a copy of the saved session, notices through a `BroadcastChannel` that the original is still open, and joins the same game as a second view of the same player. If either of the two is closed (or stops responding) the game ends and the opponent and the other tab are told.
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
│       ├── history.css       # Watch-history list and round detail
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
| `SERVER_PORT`, `SERVER_URL` | Port of the web service WAR for a separately served page, or a full multiplayer base override pointing at a running WAR |
| `MULTIPLAYER_PATH` | Multiplayer servlet path used when the page is served by the web service WAR itself |
| `HISTORY_URL`, `HISTORY_PATH` | History web service base override / path (see Game History below) |
| `POLL_MS` | How often to check for game updates |
| `ROLL_SYNC_POLL_MS`, `ROLL_SYNC_TIMEOUT_MS` | Dice sync polling interval, and how long to wait for the opponent's ROLL before rolling anyway |
| `MISS_LIMIT` | Missed `NOT_FOUND` answers in a row before a game the server no longer has is considered gone (disconnects themselves are decided by the server, see above) |
| `REQUEST_TIMEOUT_MS` | How long a request to the server may take before it counts as failed |
| `SIBLING_GRACE_MS`, `SIBLING_TIMEOUT_MS` | Same for another tab of the same player (a duplicated tab): closed, or silent without a close event |
| `DICE_STEP_MS`, `DICE_SPIN_MS`, `DICE_END_MS` | Dice roll timing |
| `BOT_DELAY_MS` | How long Bowser "thinks" before moving |
| `BOT_MISTAKE_RATE` | Chance (0 to 1) that Bowser plays a random move. Default `0.3`, so he can be beaten. `0` means he never errs |
| `KEY_LENGTH`, `KEY_PATTERN` | Game key generation and validation |

## Browser Support

Any modern browser with ES module, CSS container query, `localStorage` and `sessionStorage` support.

## Game History

Moves are saved to the Tic Tac Toe web service (`CONFIG.HISTORY_PATH`, default `http://<page host>:8080/tictactoeserver/api/v1`; same-origin `/tictactoeserver/api/v1` when the page is served by that WAR). Only the host (or the solo player) records, so each move is saved once. One saved game is one room session: the recorder reuses its `gameid` for every round in the room and sends the round number with each move.

**HISTORY** in the lobby lists the last 10 games from the service's summaries (players, dates, round count and score — worked out by the service, displayed as given, each date on its own line so it is never split across lines). Opening a game shows every round played in that room, with the round's result and dates and the list of its moves, each move with its own date; any round can be replayed. The web service must be running for saving/replaying to work — if it is not, moves play normally but a "MOVE NOT SAVED TO HISTORY" toast appears, and the history list says the web service is not running.
