const CONFIG = {
    USE_SERVER: false, // false = play in the browser only (localStorage)
    API_BASE: "/tictactoe/tictactoeserver",

    POLL_MS: 1000, 
    MISS_LIMIT: 3, 
    
    KEY_LENGTH: 6,
    KEY_PATTERN: /^[A-Z0-9_-]{3,16}$/
};