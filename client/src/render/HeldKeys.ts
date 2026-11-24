/** Integrates key hold time, including taps completed between render frames. */
export class HeldKeys extends Set<string> {
  private since = new Map<string, number>();
  private pressedAt = new Map<string, number>();
  private released = new Map<string, number>();
  override add(key: string): this {
    if (!this.has(key)) { const now = performance.now(); this.since.set(key, now); this.pressedAt.set(key, now); }
    return super.add(key);
  }
  override delete(key: string): boolean {
    const start = this.since.get(key);
    if (start !== undefined) {
      const now = performance.now();
      const held = (now - (this.pressedAt.get(key) ?? now)) / 1000;
      this.released.set(key, (this.released.get(key) ?? 0) + (now-start)/1000 + Math.max(0, .035-held));
    }
    this.since.delete(key);
    this.pressedAt.delete(key);
    return super.delete(key);
  }
  seconds(key: string): number {
    const now = performance.now();
    const start = this.since.get(key);
    const duration = (this.released.get(key) ?? 0) + (start === undefined ? 0 : (now - start) / 1000);
    if (start !== undefined) this.since.set(key, now);
    this.released.delete(key);
    return Math.min(duration, 0.1); // Never jump after a suspended/background frame.
  }
  discard(): void { for (const key of new Set([...this.since.keys(), ...this.released.keys()])) this.seconds(key); }
  override clear(): void { super.clear(); this.since.clear(); this.pressedAt.clear(); this.released.clear(); }
}
