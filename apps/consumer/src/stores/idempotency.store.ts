import { Injectable } from '@nestjs/common';

type Entry = { seenAtMs: number };

@Injectable()
export class IdempotencyStore {
  private readonly map = new Map<string, Entry>();

  // Demo implementation: in-memory TTL store.
  // In production: persist in Redis/Postgres to survive restarts.
  private readonly ttlMs = Number(process.env.IDEMPOTENCY_TTL_MS ?? 6 * 60 * 60 * 1000); // 6h
  private readonly maxSize = Number(process.env.IDEMPOTENCY_MAX_SIZE ?? 50_000);

  has(id: string): boolean {
    this.cleanupIfNeeded();
    const e = this.map.get(id);
    if (!e) return false;
    if (Date.now() - e.seenAtMs > this.ttlMs) {
      this.map.delete(id);
      return false;
    }
    return true;
  }

  mark(id: string): void {
    this.cleanupIfNeeded();
    this.map.set(id, { seenAtMs: Date.now() });
  }

  private cleanupIfNeeded() {
    if (this.map.size <= this.maxSize) return;
    // remove oldest ~10%
    const entries = Array.from(this.map.entries());
    entries.sort((a, b) => a[1].seenAtMs - b[1].seenAtMs);
    const toRemove = Math.max(1, Math.floor(this.maxSize * 0.1));
    for (let i = 0; i < toRemove && i < entries.length; i++) {
      this.map.delete(entries[i]![0]);
    }
  }
}

