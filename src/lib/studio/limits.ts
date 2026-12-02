/**
 * Guards for the Studio chat. The hard ceiling on model spend is the AI
 * Gateway team budget; these limits stop one conversation or a runaway loop
 * from using it up. State is per server instance.
 */
export const CHAT_LIMITS = {
  maxMessages: 30,
  maxRequestBytes: 200_000,
  maxSteps: 8,
  maxOutputTokens: 1_500,
  requestsPerDay: Number(process.env.STUDIO_CHAT_DAILY_LIMIT ?? 100),
};

export class DailyCounter {
  private day = "";
  private count = 0;

  tryTake(limit: number, now = new Date()): boolean {
    const today = now.toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.count = 0;
    }
    if (this.count >= limit) return false;
    this.count += 1;
    return true;
  }
}

/** Fixed-window limiter for sign-in attempts, per client address. */
export class AttemptLimiter {
  private attempts = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit = 10,
    private readonly windowMs = 15 * 60_000,
  ) {}

  tryTake(key: string, now = Date.now()): boolean {
    const entry = this.attempts.get(key);
    if (!entry || now - entry.start > this.windowMs) {
      this.attempts.set(key, { start: now, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }
}
