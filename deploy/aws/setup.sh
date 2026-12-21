#!/usr/bin/env bash
# Shaff Edits tracker backend: self-hosted Supabase on an AWS Lightsail Ubuntu 24.04 server.
# Run as root:  sudo bash setup.sh        (safe to run again: keeps existing secrets)
set -euo pipefail
DOMAIN="${DOMAIN:-api.shaffedits.com}"
APP_URL="${APP_URL:-https://shaffeditsdev-cell.github.io/Shaff-tracker}"
DIR=/opt/shaff-backend
REPO=https://github.com/shaffeditsdev-cell/Shaff-tracker
BRANCH="${BRANCH:-aws-selfhost}"
# Supabase docker setup pinned to a known version (commit of 2026-12-21)
SUPABASE_COMMIT=8b8c6907480dfefbc8a895654081defb1e579a63
say() { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }

say "Swap (helps on small servers)"
if ! swapon --show | grep -q swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "Packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq docker.io docker-compose-v2 caddy git openssl jq >/dev/null
systemctl enable --now docker >/dev/null

say "Supabase (official docker setup)"
if [ ! -f "$DIR/docker-compose.yml" ]; then
  rm -rf /opt/supabase-src && mkdir -p /opt/supabase-src && cd /opt/supabase-src
  git init -q && git remote add origin https://github.com/supabase/supabase
  git sparse-checkout set docker
  git fetch -q --depth 1 --filter=blob:none origin "$SUPABASE_COMMIT" && git checkout -q FETCH_HEAD && cd /
  mkdir -p "$DIR" && cp -r /opt/supabase-src/docker/. "$DIR/"
  git -C /opt/supabase-src rev-parse --short HEAD > "$DIR/SUPABASE_VERSION"
fi
cd "$DIR"

say "App code (edge functions)"
rm -rf /opt/shaff-tracker && git clone -q --depth 1 -b "$BRANCH" "$REPO" /opt/shaff-tracker
for f in gcal push; do rm -rf "volumes/functions/$f"; cp -r "/opt/shaff-tracker/supabase/functions/$f" volumes/functions/; done

# ---- secrets (.env) ----
rnd() { openssl rand -hex "$1"; }
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() { # role secret
  local now; now=$(date +%s)
  local h p; h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
  p=$(printf '{"role":"%s","iss":"supabase","iat":%s,"exp":%s}' "$1" "$now" $((now + 10*365*24*3600)) | b64url)
  printf '%s.%s.%s' "$h" "$p" "$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$2" -binary | b64url)"
}
setenv() { # KEY VALUE  (replace or append; value may contain any characters except newline)
  local k=$1 v=$2
  if grep -q "^$k=" .env; then KEY="$k" VAL="$v" perl -i -pe 's/^\Q$ENV{KEY}\E=.*/$ENV{KEY}=$ENV{VAL}/' .env; else printf '%s=%s\n' "$k" "$v" >> .env; fi
}
getenv() { grep -m1 "^$1=" .env | cut -d= -f2-; }
ask() { local v; read -r -p "$1: " v; printf '%s' "$v"; }
asks() { local v; read -r -s -p "$1 (typing is hidden): " v; echo >&2; printf '%s' "$v"; }

if [ ! -f .env ]; then
  say "New secrets"
  cp .env.example .env && chmod 600 .env
  JS=$(rnd 32)
  setenv POSTGRES_PASSWORD "$(rnd 24)"
  setenv JWT_SECRET "$JS"
  setenv ANON_KEY "$(jwt anon "$JS")"
  setenv SERVICE_ROLE_KEY "$(jwt service_role "$JS")"
  setenv DASHBOARD_USERNAME shaff
  setenv DASHBOARD_PASSWORD "$(rnd 16)"
  setenv SECRET_KEY_BASE "$(rnd 32)"
  setenv VAULT_ENC_KEY "$(rnd 16)"
  setenv PG_META_CRYPTO_KEY "$(rnd 16)"
  setenv LOGFLARE_PUBLIC_ACCESS_TOKEN "$(rnd 24)"
  setenv LOGFLARE_PRIVATE_ACCESS_TOKEN "$(rnd 24)"
  setenv POOLER_TENANT_ID shaff

  say "Sign-in emails (Google Workspace)"
  FROM=$(ask "Email address that sends sign-in emails (e.g. hi@shaffedits.com)")
  setenv SMTP_HOST smtp.gmail.com; setenv SMTP_PORT 587
  setenv SMTP_USER "$FROM"; setenv SMTP_ADMIN_EMAIL "$FROM"; setenv SMTP_SENDER_NAME "Shaff Edits Tracker"
  setenv SMTP_PASS "$(asks "Google app password for $FROM" | tr -d ' ')"   # needs 2-Step Verification on that account

  say "Google (same values as in the Supabase dashboard today)"
  setenv GOOGLE_CLIENT_ID "$(ask "Google OAuth client ID")"
  setenv GOOGLE_CLIENT_SECRET "$(asks "Google OAuth client secret")"
  setenv VAPID_PRIVATE_KEY "$(asks "VAPID private key (vapid.local.json, privateKey)")"
fi
setenv SITE_URL "$APP_URL/"
setenv ADDITIONAL_REDIRECT_URLS "$APP_URL/login,$APP_URL/owner,$APP_URL/forgot,$APP_URL/gcal,$APP_URL/"
setenv API_EXTERNAL_URL "https://$DOMAIN"
setenv SUPABASE_PUBLIC_URL "https://$DOMAIN"
setenv APP_URL "$APP_URL"
setenv ENABLE_EMAIL_SIGNUP true
setenv FUNCTIONS_VERIFY_JWT false   # push is called by the database; gcal checks the user itself

# Refuse to run with any of Supabase's public demo secrets left in place.
bad=$(while IFS='=' read -r k v; do
  [[ "$k" =~ (SECRET|PASSWORD|KEY|TOKEN) ]] || continue
  [ -n "$v" ] && [ "$(getenv "$k")" = "$v" ] && echo "$k"
done < <(grep -E '^[A-Z_]+=' .env.example)) || true
if [ -n "$bad" ]; then echo "STOP: these still have the public example values: $bad" >&2; exit 1; fi

cat > docker-compose.override.yml <<'YML'
services:
  auth:
    environment:
      GOTRUE_EXTERNAL_GOOGLE_ENABLED: "true"
      GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID}
      GOTRUE_EXTERNAL_GOOGLE_SECRET: ${GOOGLE_CLIENT_SECRET}
      GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI: ${API_EXTERNAL_URL}/auth/v1/callback
  functions:
    environment:
      GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID}
      GOOGLE_CLIENT_SECRET: ${GOOGLE_CLIENT_SECRET}
      APP_URL: ${APP_URL}
      VAPID_PRIVATE_KEY: ${VAPID_PRIVATE_KEY}
YML

say "Start Supabase"
docker compose pull -q
docker compose up -d
# The tracker does not use file storage, realtime or image resizing: stop them to save memory.
docker compose stop storage imgproxy realtime >/dev/null 2>&1 || true

say "HTTPS for $DOMAIN (only the parts the app uses are public; the dashboard is not)"
cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
  @api path /auth/v1/* /rest/v1/* /functions/v1/*
  handle @api {
    reverse_proxy 127.0.0.1:8000
  }
  handle {
    respond "Shaff Edits API" 404
  }
}
CADDY
systemctl reload caddy || systemctl restart caddy

say "Nightly database backup (kept 14 days in /var/backups/shaff)"
mkdir -p /var/backups/shaff && chmod 700 /var/backups/shaff
cat > /etc/cron.daily/shaff-backup <<'CRON'
#!/bin/sh
cd /opt/shaff-backend && docker compose exec -T db pg_dumpall -U supabase_admin | gzip > /var/backups/shaff/db-$(date +%F).sql.gz
find /var/backups/shaff -name 'db-*.sql.gz' -mtime +14 -delete
CRON
chmod 755 /etc/cron.daily/shaff-backup

say "Done"
docker compose ps --format 'table {{.Service}}\t{{.Status}}'
echo
echo "Public (anon) key for src/config.ts:"; getenv ANON_KEY
echo "Studio dashboard: from your PC run  ssh -L 3000:localhost:8000 ubuntu@<server-ip>  then open http://localhost:3000 (user shaff, password: sudo grep DASHBOARD_PASSWORD $DIR/.env)"
