# Deployment Runbook — Zombie-Killer

> Copy-paste-Befehle fuer den VPS (Ubuntu 24.04, Docker, Nginx).
> Konfiguriert fuer `zombie-killer.example.com` auf Host-Port 3006.

## Uebersicht

| Key | Value |
|-----|-------|
| Domain | `zombie-killer.example.com` |
| Host-Port | `3006` (Container intern: 3001) |
| Verzeichnis | `/opt/apps/zombie-killer` |
| Repo | `https://github.com/besercer/zombie-killer-game.git` |
| DB | SQLite (WAL-Modus, Docker Volume `game-data`) |
| Health | `GET /health` → `{"status":"ok","uptime":...,"rooms":0}` |

---

## Erstmalige Einrichtung

### 1. Repo klonen

```bash
cd /opt/apps
git clone https://github.com/besercer/zombie-killer-game.git
cd zombie-killer
```

### 2. Environment

```bash
cp .env.example .env
# Defaults sind OK:
#   HOST_PORT=3006
#   DB_PATH=/app/data/zombie-killer.db
```

### 3. Docker-Container bauen + starten

```bash
docker compose up -d --build
```

Pruefen:

```bash
docker compose ps
# → Status: running (healthy)

curl http://localhost:3006/health
# → {"status":"ok","uptime":...,"rooms":0}
```

### 4. Nginx einrichten

```bash
sudo cp nginx/zombie-killer.conf /etc/nginx/sites-available/zombie-killer
sudo ln -s /etc/nginx/sites-available/zombie-killer /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 5. SSL mit Let's Encrypt

```bash
sudo certbot --nginx -d zombie-killer.example.com
sudo nginx -t && sudo systemctl reload nginx
```

### 6. DNS

A-Record beim Domain-Provider anlegen:

```
zombie-killer.example.com  →  (Server-IP)
```

### 7. Smoke-Test

```bash
# Vom Server
curl -s https://zombie-killer.example.com/health | jq .

# Vom lokalen PC: Browser oeffnen
# https://zombie-killer.example.com
# → Hauptmenue mit "Start Game" Button
```

---

## Update-Deployment

```bash
cd /opt/apps/zombie-killer
git pull origin master
docker compose up -d --build
curl -s https://zombie-killer.example.com/health | jq .
```

---

## Rollback

```bash
cd /opt/apps/zombie-killer

# Letzten stabilen Commit finden
git log --oneline -5

# Zuruecksetzen
git checkout COMMIT_HASH

# Neu bauen
docker compose up -d --build
curl -s https://zombie-killer.example.com/health | jq .
```

---

## Nuetzliche Befehle

### Container

```bash
cd /opt/apps/zombie-killer

docker compose ps              # Status
docker compose logs -f         # Live-Logs
docker compose restart         # Neustart ohne Rebuild
docker compose down            # Stoppen
docker compose down -v         # Stoppen + DB loeschen (!)
```

### SQLite Backup

```bash
# Backup-API statt cp: eine reine Dateikopie verliert Daten, die noch im WAL stehen
docker compose exec app node --input-type=commonjs -e "require('better-sqlite3')('/app/data/zombie-killer.db').backup('/app/data/backup.db')"
docker compose cp app:/app/data/backup.db ~/zombie-killer-backup-$(date +%Y%m%d).db
```

### Nginx

```bash
sudo nginx -t                  # Config pruefen
sudo systemctl reload nginx    # Reload ohne Downtime
sudo certbot renew             # SSL erneuern (laeuft automatisch via Timer)
```

### Ressourcen

```bash
docker stats --no-stream       # RAM/CPU
docker system df               # Disk-Usage
docker image prune -f          # Alte Images aufraeumen
```

### Port pruefen

```bash
# Pruefen ob Port 3006 frei ist
ss -tlnp | grep 3006

# Alle Docker-Ports anzeigen
docker ps --format "table {{.Names}}\t{{.Ports}}"
```
