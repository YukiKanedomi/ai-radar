#!/bin/bash
# AI レーダーの「お試し」を毎週1本（Mac の launchd: com.kanedomi.ai-radar-tameshi。土曜 10:10）。中身は maishuu.mjs
# 止める: launchctl bootout gui/501/com.kanedomi.ai-radar-tameshi（休ませるだけなら、空のファイル scripts/tameshi/STOP を置く）
REPO="$HOME/Project/ai-radar"; LOG="$REPO/scripts/tameshi.log"; ALERTS="$HOME/Project/bridge/knowledge/job-alerts.md"
set -u
export PATH="$HOME/.venvs/claude/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin" LANG=ja_JP.UTF-8 TZ=Asia/Tokyo
TOKEN_FILE="$HOME/.claude-jobs/oauth-token.txt"   # 無人の仕事用の鍵。この仕事の中だけで使う
[ -f "$TOKEN_FILE" ] && export CLAUDE_CODE_OAUTH_TOKEN="$(tr -d '\r\n' < "$TOKEN_FILE")"
cd "$REPO" || exit 1
printf '==== %s START ====\n' "$(date '+%Y-%m-%d %H:%M:%S')" >>"$LOG"
# 作っているあいだ、Mac が自分から眠らないようにする（終われば元に戻る）
caffeinate -i node scripts/tameshi/maishuu.mjs "$@" >>"$LOG" 2>&1; RC=$?
if [ $RC -ne 0 ]; then
  WHY="$(grep '\[お試し\]' "$LOG" | tail -1 | cut -c1-300 | sed 's/^[0-9:]* \[お試し\] //')"
  if [ -s "$ALERTS" ] && [ -n "$(tail -c1 "$ALERTS")" ]; then printf '\n' >>"$ALERTS"; fi
  case " $* " in *" --dry "*) ;; *) printf -- '- %s | AIRadarTameshi | exit=%s | 今週のお試しが出ていない: %s（scripts/tameshi.log）\n' "$(date '+%Y-%m-%d %H:%M')" "$RC" "$WHY" >>"$ALERTS";; esac
fi
printf '==== %s END (exit=%s) ====\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$RC" >>"$LOG"; exit "$RC"
