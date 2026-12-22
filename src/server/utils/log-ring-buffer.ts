/**
 * In-Memory Ring Buffer for admin log viewer.
 *
 * Fixed-size FIFO buffer — oldest entries evicted first.
 * See ADR-0015 for rationale.
 */

export interface LogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  scope: string;
  message: string;
  context?: Record<string, unknown>;
}

export interface LogQueryOptions {
  level?: string;
  search?: string;
  limit?: number;
}

export class LogRingBuffer {
  private readonly buffer: (LogEntry | undefined)[];
  private head = 0;
  private count = 0;
  private readonly maxSize: number;

  constructor(maxSize = 500) {
    this.maxSize = maxSize;
    this.buffer = new Array<LogEntry | undefined>(maxSize);
  }

  push(entry: LogEntry): void {
    this.buffer[this.head] = entry;
    this.head = (this.head + 1) % this.maxSize;
    if (this.count < this.maxSize) this.count++;
  }

  query(opts: LogQueryOptions = {}): LogEntry[] {
    const limit = Math.min(opts.limit ?? 100, this.maxSize);
    const levelFilter = opts.level ?? '';
    const searchLower = opts.search?.toLowerCase() ?? '';
    const result: LogEntry[] = [];

    // Iterate from newest to oldest
    for (let i = 0; i < this.count && result.length < limit; i++) {
      const idx = (this.head - 1 - i + this.maxSize) % this.maxSize;
      const entry = this.buffer[idx];
      if (!entry) continue;

      if (levelFilter && entry.level !== levelFilter) continue;
      if (searchLower && !entry.message.toLowerCase().includes(searchLower) && !entry.scope.toLowerCase().includes(searchLower)) continue;

      result.push(entry);
    }

    return result;
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.buffer.fill(undefined);
    this.head = 0;
    this.count = 0;
  }
}

/** Singleton log buffer — imported by logger.ts and admin-routes.ts */
export const logBuffer = new LogRingBuffer(500);
