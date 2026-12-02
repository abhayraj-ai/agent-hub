/**
 * Fixed one-minute window per capability. State lives in the function
 * instance, so on serverless hosting each warm instance counts separately:
 * this caps runaway loops in one conversation, and the capability's own
 * limits remain the hard backstop.
 */
export class RateLimiter {
  private windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly windowMs = 60_000) {}

  tryTake(key: string, limit: number, now: number): boolean {
    const window = this.windows.get(key);
    if (!window || now - window.start >= this.windowMs) {
      this.windows.set(key, { start: now, count: 1 });
      return true;
    }
    if (window.count >= limit) return false;
    window.count += 1;
    return true;
  }
}
