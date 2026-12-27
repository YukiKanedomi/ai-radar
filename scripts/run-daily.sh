#!/bin/bash
# AI 活用レーダーの毎朝の号（Mac の launchd: com.kanedomi.ai-radar。毎朝 07:15）。PC の run-daily.ps1 の移しかえ（2026-12-27）
# claude -p が候補を集めて data/issues.json に号を書き、push する。公開されたのを確かめてから、さわれる連載（scripts/serial/yoru.mjs）を 1 回呼ぶ
# 終了コード: 0=正常 / 2=認証の失敗（やり直さない） / 3=claude の失敗 / 4=今日の号が無い / 5=書いたが公開ページに出ない。0 と 2 のほかは 10 分後に 1 回やり直す
# 止める: launchctl bootout gui/501/com.kanedomi.ai-radar（連載だけ止めるなら、空のファイル scripts/serial/STOP を置く）
REPO="$HOME/Project/ai-radar"; LOG="$REPO/scripts/run-daily.log"; TASK="AIRadarDaily"
# --effort high は本人の設定（settings.json）と同じ。書かないと medium になる。Agent を止めるのは、Agent が使えると WebFetch が外れるため。2026-12-27 に確かめた
set -u
export PATH="$HOME/.venvs/claude/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin" LANG=ja_JP.UTF-8
ALERTS="$HOME/Project/bridge/knowledge/job-alerts.md"
AUTH_RE='Failed to authenticate|OAuth session expired|not logged in|Please run /login'
TOKEN_FILE="$HOME/.claude-jobs/oauth-token.txt"   # 無人の仕事用の鍵。この仕事の中だけで使う
[ -f "$TOKEN_FILE" ] && export CLAUDE_CODE_OAUTH_TOKEN="$(tr -d '\r\n' < "$TOKEN_FILE")"
cd "$REPO" || exit 1
log() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" >>"$LOG"; }
alert() {
  if [ -s "$ALERTS" ] && [ -n "$(tail -c1 "$ALERTS")" ]; then printf '\n' >>"$ALERTS"; fi
  printf -- '- %s | %s | exit=%s | %s\n' "$(date '+%Y-%m-%d %H:%M')" "$TASK" "$1" "$2" >>"$ALERTS"
}
finish() { printf '==== %s END (exit=%s) ====\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >>"$LOG"; exit "$1"; }
OUT="$(mktemp)"; trap 'rm -f "$OUT"' EXIT
TODAY="$(date +%F)"
printf '==== %s START ====\n' "$(date '+%Y-%m-%d %H:%M:%S')" >>"$LOG"
export TZ=Asia/Tokyo; TODAY="$(date +%F)"
WD=(日曜日 月曜日 火曜日 水曜日 木曜日 金曜日 土曜日); DOW="${WD[$(date +%w)]}"
find scripts/out -mindepth 1 -maxdepth 1 -mtime +30 -exec rm -rf {} +   # scripts/out は git に入らない試し物置き場。30 日より古い物を片付ける
PROMPT="$(cat scripts/daily-collect-prompt.txt)"; PROMPT="${PROMPT//'{{TODAY}}'/$TODAY}"; PROMPT="${PROMPT//'{{DOW}}'/$DOW}"
log "today=$TODAY ($DOW)"
CUR="\"currentIssue\"[[:space:]]*:[[:space:]]*\"$TODAY\""
for a in 1 2; do
  printf '%s' "$PROMPT" | claude -p --model opus --effort high --permission-mode acceptEdits \
    --allowedTools 'WebSearch' 'WebFetch' 'Read' 'Write' 'Edit' 'Bash(node:*)' 'Bash(git:*)' 'Bash(curl:*)' --disallowedTools 'Agent' 'Bash(git add -A*)' 'Bash(git add .)' 'Bash(git commit -a*)' --output-format text >"$OUT" 2>&1
  RC=$?; cat "$OUT" >>"$LOG"; log "claude exit=$RC"
  if grep -Eq "$AUTH_RE" "$OUT"; then CODE=2; WHY="claude の認証の失敗（鍵の作り直しが要る）"; break
  elif [ $RC -ne 0 ]; then CODE=3; WHY="claude の失敗 exit=${RC}（$a 回目）"
  elif ! grep -Eq "$CUR" data/issues.json; then CODE=4; WHY="$TODAY の号が data/issues.json に無い（$a 回目）"
  else CODE=0; break; fi
  if [ $a -eq 1 ]; then log "失敗: $WHY → 10 分後にやり直す"; sleep 600; fi
done
# 3 日つづけて候補が取れない源を知らせる（そのあとは 7 日ごと）
node -e 'const s=JSON.parse(require("fs").readFileSync("data/status.json","utf8")).silent||[];for(const x of s)if(x.days===3||x.days%7===0)console.log(`${x.source} の候補が ${x.days} 日つづけて 0 件（scripts/collect.mjs）`)' 2>>"$LOG" | while IFS= read -r l; do alert source "$l"; done
if [ $CODE -eq 0 ]; then
  live=; for r in 1 2 3; do
    for i in 1 2 3 4 5 6 7 8; do
      if curl -fsS --max-time 20 "https://yukikanedomi.github.io/ai-radar/data/issues.json?t=$RANDOM" 2>>"$LOG" | grep -Eq "$CUR"; then live=1; log "公開を確かめた: ${TODAY}（$r 周目）"; break 2; fi
      sleep 30
    done
    if [ $r -lt 3 ]; then log "まだ出ない → 公開の処理をもう一度頼む"; gh workflow run deploy.yml --ref main >>"$LOG" 2>&1; fi
  done
  [ -z "$live" ] && { CODE=5; WHY="$TODAY の号は書いたが、公開ページに出ない（gh run list を見る）"; }
fi
if [ $CODE -eq 0 ]; then
  # カセットの絵（Codex が描く。3 分ほど、長くて 15 分）。描けなくても号は出ていて、画面はジャンルの絵を代わりに出す
  python3 scripts/pics/pics.py --date "$TODAY" --push >>"$LOG" 2>&1; P=$?; log "pics exit=$P"
  [ $P -ne 0 ] && alert pics "きょうの号に、絵が描けていない記事がある（scripts/run-daily.log と scripts/out/pics。あとから描くなら scripts/pics/pics.py --date $TODAY --push）"
  node scripts/serial/yoru.mjs --date "$TODAY" >>"$LOG" 2>&1; S=$?; log "serial exit=$S"
  [ $S -ne 0 ] && alert serial "きょうの連載の回が出ていない（scripts/run-daily.log と scripts/out/yoru）"
else log "失敗: $WHY"; alert $CODE "$WHY"; fi
finish $CODE
