const Helpers = {
    normalizeKey(raw) {
        return String(raw || "").trim().toUpperCase();
    },

    isValidKey(key) {
        return CONFIG.KEY_PATTERN.test(key);
    },

    generateKey() {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let key = "";

        for (let i = 0; i < CONFIG.KEY_LENGTH; i++) {
            key += chars[Math.floor(Math.random() * chars.length)];
        }

        return key;
    }
};