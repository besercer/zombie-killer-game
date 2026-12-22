# ADR-0015: In-Memory Ring-Buffer für Admin Log Viewer

**Status:** Accepted
**Date:** 2026-03-08
**Context:** Das Admin Dashboard (#472) braucht einen Log Viewer (#477) damit der Betreiber Server-Logs ohne SSH einsehen kann. Die bestehende Logging-Infrastruktur (`createLogger()`) schreibt auf stdout/stderr — es gibt keinen persistenten Log-Speicher im Server-Prozess.

## Decision

Log-Einträge werden zusätzlich zur stdout-Ausgabe in einem **In-Memory Ring-Buffer** gesammelt und über einen Admin-API-Endpoint (`GET /api/v1/admin/logs`) abrufbar gemacht.

### Design

```
createLogger(scope)
    │
    ├── console.log/error (wie bisher → stdout/stderr → Docker logs)
    │
    └── LogRingBuffer.push(entry)  ← NEU
            │
            ├── Feste Größe: 500 Einträge
            ├── Eviction: älteste zuerst (FIFO)
            ├── Kein Disk-I/O, kein externer Service
            └── API: GET /api/v1/admin/logs?level=&search=&limit=100
```

### Implementation

```typescript
// src/server/utils/log-ring-buffer.ts
interface LogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  scope: string;
  message: string;
  context?: Record<string, unknown>;
  error?: { name: string; message: string; stack?: string };
}

class LogRingBuffer {
  private buffer: LogEntry[];
  private head = 0;
  private count = 0;
  private readonly maxSize: number;

  constructor(maxSize = 500) { ... }
  push(entry: LogEntry): void { ... }
  query(opts: { level?: string; search?: string; limit?: number }): LogEntry[] { ... }
}

// Singleton exportiert
export const logBuffer = new LogRingBuffer(500);
```

Integration in `createLogger()`: Nach jedem `console.log/error` auch `logBuffer.push()` aufrufen.

## Alternatives Considered

1. **Log-Datei parsen (tail -f Pattern):**
   - Pro: Vollständige History auch nach Restart
   - Contra: Filesystem-Zugriff nötig, Docker-Volume-Konfiguration, Parsing-Komplexität, potentiell große Dateien
   - Abgelehnt: zu viel Infrastruktur für den Use-Case

2. **SQLite Log-Tabelle:**
   - Pro: Persistenz, SQL-Queries
   - Contra: Schreib-Last bei jedem Log-Eintrag, WAL-Performance, DB-Größe wächst unbegrenzt
   - Abgelehnt: Logs sind ephemer, Persistenz nicht gefordert

3. **Externer Log-Service (Loki, CloudWatch):**
   - Pro: Professionell, skalierbar, Dashboard
   - Contra: Externe Abhängigkeit, Self-hosted-Constraint, Overkill für Solo/Small-Team
   - Abgelehnt: Out of Scope für aktuelles Projekt

## Consequences

**Positiv:**
- Zero-Dependency-Lösung, keine externe Infrastruktur
- O(1) Push, O(n) Query (n = buffer size, max 500)
- Bounded Memory: max ~500 * ~1KB = ~500KB RAM
- Server-Restart = leerer Buffer (explizit gewollt, kein Datenverlust da stdout/Docker-Logs weiterhin verfügbar)

**Negativ:**
- Keine Persistenz über Server-Restarts hinweg
- Max 500 Einträge — ältere werden evicted
- Kein Volltextindex — Search ist linear scan (bei 500 Einträgen: < 1ms)

**Risiken:**
- PII in Logs: Backend-Rules verbieten PII in Logs, aber Admin muss sensibilisiert sein
- Memory: Bei 500 Einträgen vernachlässigbar (~500KB)
