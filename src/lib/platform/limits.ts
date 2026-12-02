/** Free chats per user per day on the hub's AI Gateway budget, before a key is required. */
export const TRIAL_CHATS_PER_DAY = 5;
/** Daily chats with the user's own key (protects their bill from runaway loops). */
export const BYOK_CHATS_PER_DAY = 300;
/** Daily runs of the hub's built-in agents for signed-in users (they run on the hub owner's keys). */
export const PLATFORM_RUNS_PER_DAY = 15;
