#!/usr/bin/env bash
# Outputs ProStaff domain badge for Claude Code statusline
# Configure em settings.json:
#   "statusLine": { "type": "command", "command": "/path/to/statusline.sh" }
#
# A chave e statusLine, nao statusCommand: com o nome errado o badge nunca
# aparecia. O session_id chega no JSON de stdin e escopa o dominio por sessao.

set -uo pipefail

payload=$(cat 2>/dev/null || true)

session_id=$(printf '%s' "$payload" \
  | sed -n 's/.*"session_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' \
  | head -n1 \
  | tr -dc 'A-Za-z0-9_-')

[[ -n "$session_id" ]] || exit 0

FLAG_FILE="${HOME}/.claude/ps-domain/session-${session_id}"
[[ -f "$FLAG_FILE" ]] || exit 0

domain=$(head -c 32 "$FLAG_FILE" 2>/dev/null | tr -dc 'a-z_')

case "$domain" in
  ai)        echo "[PS:AI]"        ;;
  auth)      echo "[PS:AUTH]"      ;;
  analytics) echo "[PS:ANALYTICS]" ;;
  scouting)  echo "[PS:SCOUTING]"  ;;
  matches)   echo "[PS:MATCHES]"   ;;
  players)   echo "[PS:PLAYERS]"   ;;
  messaging) echo "[PS:MESSAGING]" ;;
  infra)     echo "[PS:INFRA]"     ;;
  testing)   echo "[PS:TEST]"      ;;
  general)   echo "[PS:PROSTAFF]"  ;;
  *)         exit 0                ;;
esac
