export const CONFIG = {
  USE_SERVER: true,
  SERVER_APP: "TicTacToeServer", 
  SERVER_PORT: 8080,
  SERVER_URL: "",

  POLL_MS: 1000, // how often each tab checks the shared game for updates
  MISS_LIMIT: 3, // missed checks in a row before we decide the game is gone
  AWAY_NOTICE_MS: 3000, // opponent gone this long (not just a refresh) -> show "disconnected"
  AWAY_LIMIT_MS: 30000, // opponent gone this long -> end the game
  DICE_SPIN_MS: 1100,
  DICE_STEP_MS: 2000, // one roll: tumble + a moment to read the numbers
  DICE_END_MS: 1600, // "X goes first!" pause after the last roll
  BOT_DELAY_MS: 800,
  BOT_MISTAKE_RATE: 0, // 0 = Bowser never errs; e.g. 0.2 = 20% of his moves are random

  KEY_LENGTH: 6,
  KEY_PATTERN: /^[A-Z0-9_-]{3,16}$/
};
