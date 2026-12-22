# ADR-0010: Authentication — scryptSync Sessions with httpOnly Cookies

**Status:** Accepted
**Date:** 2026-02-28

## Context

Zombie-Killer benoetigt ein optionales Account-System (Sprint 12). Anforderungen:
- Registrierung + Login mit Username/Passwort
- Gaeste koennen weiterhin ohne Account spielen (kein Login-Zwang)
- Sessions muessen sowohl REST-API als auch Socket.IO-Verbindungen authentifizieren
- Highscores/Stats koennen nachtraeglich an einen Account gebunden werden
- Keine externen Auth-Provider (kein OAuth, kein SSO) — Self-hosted, minimale Dependencies
- SQLite als einzige Datenbank (keine Redis, keine separate Session-DB)

## Decision

### Passwort-Hashing: `crypto.scryptSync`

Node.js built-in `scryptSync` mit 16-Byte Random Salt und 64-Byte Key-Laenge.

```typescript
// Speicherformat: "salt:hash" (hex-encoded)
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64);
const stored = `${salt.toString('hex')}:${hash.toString('hex')}`;
```

**Verifikation** mit `timingSafeEqual` gegen Timing-Attacks.

### Sessions: Server-seitig in SQLite

```sql
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_sessions_token ON sessions(token);
```

**Token:** `crypto.randomBytes(32).toString('hex')` — 64 Zeichen, kryptographisch sicher.
**Lifetime:** 30 Tage, Server-seitig berechnet (`datetime('now', '+30 days')`).
**Cleanup:** `cleanExpiredSessions()` loescht abgelaufene Sessions (periodisch aufrufbar).

### Cookie-Konfiguration

```
Set-Cookie: zk-session=<token>; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000
```

| Flag | Wert | Begruendung |
|------|------|-------------|
| `HttpOnly` | immer | Kein JavaScript-Zugriff auf Session-Token |
| `SameSite` | `Lax` | CSRF-Schutz, erlaubt Top-Level-Navigation |
| `Secure` | nur Production | HTTPS-only in Production, HTTP erlaubt fuer lokale Entwicklung |
| `Max-Age` | 30 Tage | Langlebige Sessions fuer Casual-Gamer (kein taeglicher Login-Zwang) |
| `Path` | `/` | Cookie gilt fuer gesamte Domain (API + Socket.IO Handshake) |

### Socket.IO Auth-Integration

Socket.IO liest den Session-Cookie aus dem HTTP-Handshake:

```typescript
// Im connection-Handler
const cookieHeader = socket.handshake.headers.cookie;
const token = parseCookieValue(cookieHeader, 'zk-session');
const session = token ? findSession(db, token) : null;
```

- **Authentifiziert:** `userId` + `username` als Nickname, Scores werden mit `user_id` gespeichert
- **Gast:** Guest-Token wie bisher (UUID v4), kein `user_id`
- **Session wird nur bei Connection validiert**, nicht pro Message (Performance)
- **Mid-Game Session-Expiry:** Socket bleibt connected (by design — Spiel nicht unterbrechen)

### Guest-Flow Kompatibilitaet

```
Gast spielt → Score mit nickname="Alice", user_id=NULL
Alice registriert → Auto-Claim: UPDATE highscores SET user_id=42 WHERE nickname='Alice' AND user_id IS NULL
```

`COLLATE NOCASE` auf dem Username verhindert Case-basierte Claim-Tricks.

### Rate Limiting

| Endpoint | Limit | Fenster |
|----------|-------|---------|
| `POST /auth/register` | 5 | 1 Minute |
| `POST /auth/login` | 10 | 1 Minute |

Nutzt die bestehende `rateLimit()` Infrastruktur (In-Memory Sliding Window).

## Alternatives Considered

### bcrypt / argon2
- **bcrypt:** Bewaehrter Standard, aber benoetigt native Compilation (`node-gyp`). Problem in Alpine Docker und bei Cross-Platform-Builds.
- **argon2:** Memory-hard, modernster Algorithmus. Aber ebenfalls native Compilation (`node-gyp`, `argon2` npm-Paket). Overkill fuer ein Browser-Spiel mit Username/Passwort-Auth.
- **scryptSync:** Node.js built-in, keine extra Dependencies, memory-hard (wie argon2), kein `node-gyp`. Performance: ~100ms pro Hash — akzeptabel fuer Login/Register (nicht im Hot Path).

### JWT (stateless Tokens)
- **Vorteil:** Kein Server-seitiger Session-Storage, horizontal skalierbar.
- **Nachteil:** Kein sofortiges Invalidieren (Logout = Client wirft Token weg, Server kann nicht forcen). Refresh-Token-Rotation komplex. Fuer ein Spiel mit 1-4 Spielern und SQLite ist Session-Storage kein Bottleneck.

### External Auth (OAuth, Auth0, Supabase Auth)
- **Vorteil:** Erprobte Security, MFA out-of-the-box, Social Login.
- **Nachteil:** Externe Dependency, Internet-Zugang noetig, Self-hosted-Philosophie widerspricht externen Auth-Providern.

### cookie-parser / express-session npm-Pakete
- **Vorteil:** Bewaehtere, abstrahierte API.
- **Nachteil:** Zusaetzliche Dependencies. Cookie-Parsing ist trivial (String-Split), Session-Management ist wenige Funktionen. Kein Mehrwert gegenueber custom Implementation.

## Consequences

- **Zero new dependencies** — Auth komplett mit Node.js built-ins (`crypto`) + SQLite
- Gaeste bleiben vollstaendig funktional (kein Login-Zwang)
- Session-Token ist 256 Bit Entropie (kryptographisch sicher gegen Brute-Force)
- HttpOnly-Cookie verhindert XSS-basiertes Session-Hijacking
- `timingSafeEqual` verhindert Timing-basierte Passwort-Enumeration
- Session-Expiry Server-seitig kontrolliert (nicht Client-manipulierbar)
- Account-Linking (Claim) ist optional und non-destructive (nur `user_id IS NULL` Rows)
- Socket.IO nutzt denselben Cookie — kein separater Auth-Mechanismus fuer WebSocket
- Rate Limiting auf Auth-Endpoints verhindert Brute-Force-Angriffe
- **Limitation:** Keine MFA, kein Passwort-Reset (out of scope fuer MVP)
