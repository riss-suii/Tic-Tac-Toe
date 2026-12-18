export function attempt(action, fallback) {
  try {
    return action();
  } catch {
    return fallback;
  }
}

export async function attemptAsync(action, fallback) {
  try {
    return await action();
  } catch {
    return fallback;
  }
}
