#!/usr/bin/env bash
#
# Deployment der Wohlfahrt-Seite auf den Strato-VPS.
#
# Laeuft auf dem Mac: baut lokal, laedt nur das fertige Bundle hoch und
# startet den Dienst neu. Auf dem Server wird weder gebaut noch installiert –
# der hat dafuer zu wenig RAM.
#
#   ./deploy/deploy.sh root@<SERVER-IP>
#
# Optionen ueber Umgebungsvariablen:
#   PORT=3000              Port, auf dem die App lauscht
#   APP_DIR=/opt/wohlfahrt Zielverzeichnis auf dem Server
#   BIND=127.0.0.1         Schnittstelle. Standard: nur lokal, Caddy reicht
#                          die Anfragen durch. "0.0.0.0" nur zum Testen ueber
#                          die nackte IP (dann ist die App direkt erreichbar).
#
# Die Variablen aus .env.local landen auf dem Server NICHT im App-Ordner,
# sondern in /etc/wohlfahrt/wohlfahrt.env (nur fuer root lesbar). systemd liest
# die Datei beim Start und reicht die Werte an die App weiter – die App selbst
# kann die Datei nicht oeffnen. Der Storyblok-Management-Token wird gar nicht
# erst hochgeladen, die Website braucht ihn nicht.

set -euo pipefail

TARGET="${1:-}"
PORT="${PORT:-3000}"
APP_DIR="${APP_DIR:-/opt/wohlfahrt}"
BIND="${BIND:-127.0.0.1}"
SECRETS=/etc/wohlfahrt/wohlfahrt.env
SERVICE=wohlfahrt

log()  { printf '\n\033[1;34m==>\033[0m %s\n' "$*"; }
ok()   { printf '    \033[32mok\033[0m %s\n' "$*"; }
die()  { printf '\n\033[31mAbbruch:\033[0m %s\n' "$*" >&2; exit 1; }

[ -n "$TARGET" ] || die "Kein Ziel. Aufruf: ./deploy/deploy.sh root@<SERVER-IP>"
cd "$(dirname "$0")/.."
[ -f package.json ] || die "package.json nicht gefunden – falsches Verzeichnis?"
[ -f .env.local ]   || die ".env.local fehlt – ohne die Variablen startet die App nicht."

# --- 1. Lokal bauen ---------------------------------------------------------

log "Baue lokal (der Server hat dafuer zu wenig Speicher)"
npm run build >/dev/null || die "Build fehlgeschlagen – nichts hochgeladen."
[ -d .next/standalone ] || die ".next/standalone fehlt. Steht output: 'standalone' in der next.config.mjs?"
ok "Build fertig"

# --- 2. Bundle zusammenstellen ---------------------------------------------

log "Stelle das Upload-Paket zusammen"
# Next kopiert static/ und public/ NICHT selbst nach standalone – das ist so
# dokumentiert und eine haeufige Fehlerquelle ("Seite ohne Styles").
rm -rf .next/standalone/.next/static .next/standalone/public
cp -r .next/static .next/standalone/.next/static
[ -d public ] && cp -r public .next/standalone/public
# Keine .env-Dateien ins Paket – die Geheimnisse gehen getrennt hoch (Schritt 3).
rm -f .next/standalone/.env*
ok "Paket bereit ($(du -sh .next/standalone | cut -f1))"

# --- 3. Hochladen -----------------------------------------------------------

log "Lade nach ${TARGET}:${APP_DIR}"
ssh "$TARGET" "mkdir -p '$APP_DIR'"
rsync -az --delete \
  --exclude '.env*' \
  .next/standalone/ "$TARGET:$APP_DIR/"
ok "Upload fertig"

log "Uebertrage die Geheimnisse nach ${SECRETS}"
# Direkt per stdin, ohne Zwischendatei. Kommentare, Leerzeilen, "export " und
# der Management-Token fliegen raus. umask 077 + mv: die Datei ist zu keinem
# Zeitpunkt fuer andere lesbar oder halb geschrieben.
grep -vE '^[[:space:]]*(#|$)' .env.local \
  | sed -E 's/^[[:space:]]*export[[:space:]]+//' \
  | grep -vE '^STORYBLOK_MANAGEMENT_TOKEN=' \
  | ssh "$TARGET" "install -d -m 700 -o root -g root '$(dirname "$SECRETS")' \
      && umask 077 && cat > '${SECRETS}.neu' && mv '${SECRETS}.neu' '$SECRETS'"
ok "Geheimnisse liegen nur fuer root lesbar auf dem Server"

# --- 4. Dienst einrichten und starten ---------------------------------------

log "Richte den systemd-Dienst ein und starte neu"
ssh "$TARGET" APP_DIR="$APP_DIR" PORT="$PORT" BIND="$BIND" SERVICE="$SERVICE" SECRETS="$SECRETS" 'bash -se' <<'REMOTE'
set -euo pipefail

command -v node >/dev/null || { echo "Node.js ist nicht installiert."; exit 1; }
major="$(node -v | sed 's/^v\([0-9]*\).*/\1/')"
[ "$major" -ge 20 ] || { echo "Node $major ist zu alt – Next 16 braucht mindestens 20."; exit 1; }

# Eigener Systembenutzer: die App laeuft nicht als root.
id wohlfahrt >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin wohlfahrt

# Alte .env.local aus der Zeit vor /etc/wohlfahrt entfernen.
rm -f "$APP_DIR"/.env*

# Der Code gehoert root und ist fuer die App nur lesbar – wer die App
# uebernimmt, kann sie nicht dauerhaft veraendern. Schreiben darf sie nur in
# ihren Cache (Bildoptimierung, Fetch-Cache).
chown -R root:root "$APP_DIR"
chmod -R u=rwX,go=rX "$APP_DIR"
install -d -o wohlfahrt -g wohlfahrt -m 700 "$APP_DIR/.next/cache"

cat > /etc/systemd/system/${SERVICE}.service <<UNIT
[Unit]
Description=Wohlfahrt Website (Next.js)
After=network.target

[Service]
Type=simple
User=wohlfahrt
Group=wohlfahrt
WorkingDirectory=${APP_DIR}
# Liest systemd als root, bevor es auf den Benutzer wohlfahrt wechselt.
EnvironmentFile=${SECRETS}
Environment=NODE_ENV=production
Environment=PORT=${PORT}
Environment=HOSTNAME=${BIND}
ExecStart=$(command -v node) ${APP_DIR}/server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT

# Die Abschottung liegt in einem eigenen Drop-in, damit sie sich im Notfall
# abschalten laesst, ohne die eigentliche Unit anzufassen (siehe unten).
DROPIN_DIR=/etc/systemd/system/${SERVICE}.service.d
mkdir -p "$DROPIN_DIR"
rm -f "$DROPIN_DIR/haertung.conf.aus"
cat > "$DROPIN_DIR/haertung.conf" <<UNIT
[Service]
NoNewPrivileges=true
PrivateTmp=true
PrivateDevices=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=${APP_DIR}/.next/cache
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectKernelLogs=true
ProtectControlGroups=true
ProtectClock=true
ProtectHostname=true
ProtectProc=invisible
RestrictNamespaces=true
RestrictRealtime=true
RestrictSUIDSGID=true
LockPersonality=true
RemoveIPC=true
CapabilityBoundingSet=
AmbientCapabilities=
# AF_NETLINK braucht Node, um die Netzwerkschnittstellen aufzulisten.
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged
# Verbotene Aufrufe schlagen fehl, statt den Prozess abzuschiessen.
SystemCallErrorNumber=EPERM
UMask=0077
# Bewusst KEIN MemoryDenyWriteExecute: der JIT-Compiler von V8 braucht das.
UNIT

healthy() {
  systemctl is-active --quiet "$SERVICE" || return 1
  local code
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "http://127.0.0.1:${PORT}/" || true)"
  [ "$code" = 200 ] || [ "$code" = 401 ]
}

systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null 2>&1 || true
systemctl restart "$SERVICE"
sleep 3
if ! healthy; then
  # Lieber eine laufende Seite mit weniger Abschottung als gar keine.
  echo "    Start mit Abschottung fehlgeschlagen:"
  journalctl -u "$SERVICE" -n 30 --no-pager
  mv "$DROPIN_DIR/haertung.conf" "$DROPIN_DIR/haertung.conf.aus"
  systemctl daemon-reload
  systemctl restart "$SERVICE"
  sleep 3
  if healthy; then
    echo "    ACHTUNG: Die Seite laeuft wieder, aber OHNE Abschottung."
    echo "    Die Fehlermeldung oben zeigt, welche Regel stoert."
  else
    journalctl -u "$SERVICE" -n 30 --no-pager
  fi
  exit 1
fi
echo "    Dienst laeuft auf ${BIND}:${PORT}"
echo "    Abschottung: $(systemd-analyze security "$SERVICE" --no-pager 2>/dev/null | tail -1)"
REMOTE
ok "Dienst neu gestartet"

# --- 5. Funktionspruefung ---------------------------------------------------

log "Pruefe, ob die Seite antwortet"
code="$(ssh "$TARGET" "curl -sS -o /dev/null -w '%{http_code}' --max-time 15 http://127.0.0.1:${PORT}/" || true)"
case "$code" in
  200) ok "Die Seite antwortet mit 200" ;;
  # 401 kommt vom Passwortschutz in proxy.ts (SITE_PASSWORD gesetzt) – die
  # App laeuft dann genauso, sie verlangt nur vorher eine Anmeldung.
  401) ok "Die Seite antwortet mit 401 – der Passwortschutz ist aktiv, die App laeuft" ;;
  *)   die "Die Seite antwortet mit '$code'. Logs: ssh $TARGET journalctl -u $SERVICE -n 50" ;;
esac

host="${TARGET#*@}"
cat <<EOF

  Fertig.

  Test ueber die IP :  http://${host}:${PORT}/   (nur wenn BIND=0.0.0.0)
  Logs             :  ssh ${TARGET} journalctl -u ${SERVICE} -f
  Neustart         :  ssh ${TARGET} systemctl restart ${SERVICE}
  Server pruefen   :  ssh ${TARGET} 'bash -s' -- --check < deploy/harden-server.sh

EOF
