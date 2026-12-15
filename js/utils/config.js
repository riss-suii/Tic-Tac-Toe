export const CONFIG = {
  SERVER_APP: "tictactoe",
  SERVER_PORT: 8080,
  SERVER_URL: "",

  POLL_MS: 1000, // how often each tab checks the shared game for updates
  MISS_LIMIT: 3, // missed checks in a row before we decide the game is gone
  REQUEST_TIMEOUT_MS: 5000, // a request to the server that takes longer than this counts as failed
  SIBLING_GRACE_MS: 3500, // a duplicate tab of the same player closed this long ago (not just a refresh) -> end the game
  SIBLING_TIMEOUT_MS: 8000, // a duplicate tab went silent this long (crash, no close event) -> end the game
  SLEEP_GAP_MS: 5000, // a gap this long between two ticks means the computer slept: forget old observations
  DICE_SPIN_MS: 1100,
  DICE_STEP_MS: 2000, // one roll: tumble + a moment to read the numbers
  DICE_END_MS: 1600, // "X goes first!" pause after the last roll
  BOT_DELAY_MS: 800,
  BOT_MISTAKE_RATE: 0.3, // chance (0-1) that Bowser plays a random move, so he can be beaten. 0 = never errs

  KEY_LENGTH: 6,
  KEY_PATTERN: /^[A-Z0-9]{3,16}$/ // the lobby input only lets letters and numbers through
};
