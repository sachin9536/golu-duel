/** In-memory userId -> open socket count. */
export class Presence {
  private readonly counts = new Map<string, number>();

  /** Returns true when the user just came online (0 -> 1). */
  add(userId: string): boolean {
    const n = this.counts.get(userId) ?? 0;
    this.counts.set(userId, n + 1);
    return n === 0;
  }

  /** Returns true when the user just went offline (1 -> 0). */
  remove(userId: string): boolean {
    const n = this.counts.get(userId) ?? 0;
    if (n <= 1) {
      this.counts.delete(userId);
      return n === 1;
    }
    this.counts.set(userId, n - 1);
    return false;
  }

  isOnline = (userId: string): boolean => (this.counts.get(userId) ?? 0) > 0;
}
