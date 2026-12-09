import { CONFIG } from "./config.js";

export const Dice = {
  hash(text) {
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  },

  face(seed, player) {
    return (this.hash(seed + "|" + player) % 6) + 1;
  },

  decide(seed) {
    const attempts = [];
    for (let i = 0; i < 20; i++) {
      const x = this.face(seed + "#" + i, "X");
      const o = this.face(seed + "#" + i, "O");
      attempts.push({ x, o });
      if (x !== o) return { attempts, first: x > o ? "X" : "O" };
    }
    attempts.push({ x: 6, o: 1 });
    return { attempts, first: "X" };
  },

  durationMs(dice) {
    return (dice.attempts.length - 1) * CONFIG.DICE_STEP_MS + CONFIG.DICE_SPIN_MS + CONFIG.DICE_END_MS;
  }
};
