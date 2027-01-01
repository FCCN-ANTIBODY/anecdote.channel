// the constellation's PLATFORM KEY SLOT.
const fromEnv = (typeof process !== "undefined" && process.env && process.env.ANECDOTE_PLATFORM_KEY) || null;

export const PLATFORM_KEY = fromEnv;

export default PLATFORM_KEY;
