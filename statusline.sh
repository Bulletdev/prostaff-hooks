#!/usr/bin/env bash
# Outputs ProStaff domain badge for Claude Code statusline
# Configure in ~/.claude/settings.json: "statusCommand": "/path/to/statusline.sh"

FLAG_FILE="${HOME}/.claude/.ps-domain"

[[ -f "$FLAG_FILE" ]] || exit 0

domain=$(head -c 32 "$FLAG_FILE" 2>/dev/null | tr -dc 'a-z_')

case "$domain" in
  ai)        echo "[PS:AI]"        ;;
  auth)      echo "[PS:AUTH]"      ;;
  analytics) echo "[PS:ANALYTICS]" ;;
  scouting)  echo "[PS:SCOUTING]"  ;;
  matches)   echo "[PS:MATCHES]"   ;;
  players)   echo "[PS:PLAYERS]"   ;;
  infra)     echo "[PS:INFRA]"     ;;
  testing)   echo "[PS:TEST]"      ;;
  general)   echo "[PS:PROSTAFF]"  ;;
  *)         exit 0                ;;
esac
