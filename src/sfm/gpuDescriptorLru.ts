export class GpuDescriptorLru {
  private readonly resident = new Map<string, number>();
  private readonly pinned = new Map<string, number>();
  private _residentBytes = 0;
  private _effectiveBudgetBytes: number;

  constructor(initialBudgetBytes: number) {
    this._effectiveBudgetBytes = initialBudgetBytes;
  }

  get residentBytes(): number {
    return this._residentBytes;
  }

  get effectiveBudgetBytes(): number {
    return this._effectiveBudgetBytes;
  }

  get size(): number {
    return this.resident.size;
  }

  setEffectiveBudgetBytes(budgetBytes: number): void {
    this._effectiveBudgetBytes = budgetBytes;
  }

  has(id: string): boolean {
    return this.resident.has(id);
  }

  pin(id: string): void {
    this.pinned.set(id, (this.pinned.get(id) ?? 0) + 1);
  }

  unpin(id: string): void {
    const next = (this.pinned.get(id) ?? 0) - 1;
    if (next <= 0) this.pinned.delete(id);
    else this.pinned.set(id, next);
  }

  isPinned(id: string): boolean {
    return this.pinned.has(id);
  }

  touch(id: string): void {
    const bytes = this.resident.get(id);
    if (bytes === undefined) return;
    this.resident.delete(id);
    this.resident.set(id, bytes);
  }

  mark(id: string, approxBytes: number): void {
    const existing = this.resident.get(id);
    if (existing !== undefined) {
      this._residentBytes -= existing;
      this.resident.delete(id);
    }
    this.resident.set(id, approxBytes);
    this._residentBytes += approxBytes;
    if (this._residentBytes > this._effectiveBudgetBytes && this.resident.size > 2) {
      for (const oldestKey of this.resident.keys()) {
        if (this._residentBytes <= this._effectiveBudgetBytes || this.resident.size <= 2) break;
        if (this.pinned.has(oldestKey) || oldestKey === id) continue;
        this._residentBytes -= this.resident.get(oldestKey)!;
        this.resident.delete(oldestKey);
      }
    }
  }

  isHighPressure(thresholdRatio = 0.75): boolean {
    return this._residentBytes > this._effectiveBudgetBytes * thresholdRatio;
  }
}
