# AI Katsuyo Radar - daily morning issue launcher (headless, subscription auth)
# Invoked daily 07:15 by Windows Task Scheduler (task: AIRadarDaily). Runs `claude -p`
# which collects candidates via scripts/collect.mjs, writes a new issue into
# data/issues.json and git pushes (GitHub Pages auto-deploys).
# Exit codes: 0 ok / 2 auth failure (no retry) / 3 claude failed / 4 no issue for today /
#             5 issue written but not live on the public site (deploy re-run twice) / 9 launcher error. Non-zero -> one line appended to bridge\knowledge\job-alerts.md.
#             Failures other than auth are retried once after 10 min inside this script.
# Stop:  Unregister-ScheduledTask -TaskName 'AIRadarDaily' -Confirm:$false
# NOTE: keep THIS file ASCII-only (PS 5.1 misreads BOM-less UTF-8 with Japanese).
#       The Japanese prompt lives in daily-collect-prompt.txt, read back as UTF-8 below.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$repo       = 'C:\Users\kanedomi\Desktop\Claude\ai-radar'
$log        = Join-Path $repo 'scripts\run-daily.log'
$promptFile = Join-Path $repo 'scripts\daily-collect-prompt.txt'
$alerts     = 'C:\Users\kanedomi\Desktop\Claude\bridge\knowledge\job-alerts.md'
Set-Location $repo
# Long-lived token for unattended jobs (claude setup-token). Kept outside repos; set for this job process only.
$tokenFile = Join-Path $env:USERPROFILE '.claude-jobs\oauth-token.txt'
if (Test-Path $tokenFile) { $env:CLAUDE_CODE_OAUTH_TOKEN = (Get-Content $tokenFile -Raw).Trim() }

function Log($msg) { "$(Get-Date -Format 'HH:mm:ss') $msg" | Out-File -FilePath $log -Append -Encoding utf8 }
function Alert($code, $reason) {
  # append one line, UTF-8 without BOM (the file is BOM-less); add a newline first if the file lacks one
  try {
    $utf8 = New-Object System.Text.UTF8Encoding $false
    $line = "- $(Get-Date -Format 'yyyy-MM-dd HH:mm') | AIRadarDaily | exit=$code | $reason"
    $text = [System.IO.File]::ReadAllText($alerts, $utf8)
    if ($text.Length -gt 0 -and -not $text.EndsWith("`n")) { $line = "`n" + $line }
    [System.IO.File]::AppendAllText($alerts, $line + "`n", $utf8)
  } catch { Log "alert append failed: $($_.Exception.Message)" }
}
function Invoke-Claude($text) {
  # EAP=Continue only around claude: under Stop, PS 5.1 turns any stderr line (e.g. the 11/05
  # "this sign-in ends ..." warning) into a terminating error and the job died after START.
  $ErrorActionPreference = 'Continue'
  $out = $text | & claude -p --model opus --permission-mode acceptEdits `
    --allowedTools 'WebSearch' 'WebFetch' 'Read' 'Write' 'Edit' 'Bash(node:*)' 'Bash(git:*)' 'Bash(curl:*)' `
    --output-format text 2>&1 | Out-String
  $code = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  if ($null -eq $code) { $code = -1 }
  $out | Out-File -FilePath $log -Append -Encoding utf8
  Log "claude exit=$code"
  return @{ code = $code; out = $out }
}
function Test-TodayIssue($day) {
  # validate.mjs guarantees meta.currentIssue == date of the newest issue
  $json = Get-Content -Raw -Encoding UTF8 (Join-Path $repo 'data\issues.json')
  return ($json -match ('"currentIssue"\s*:\s*"' + $day + '"'))
}
function Confirm-Published($day, $rounds = 3, $polls = 8) {
  # 2026-11-24: issue 123 was pushed but the Pages deploy failed on GitHub's side ("Deployment failed,
  #   try again later"), so the site kept showing yesterday's issue and nobody noticed until the afternoon.
  # Poll the public data (30s x $polls per round). Between rounds, start the deploy workflow again.
  for ($round = 1; $round -le $rounds; $round++) {
    for ($i = 1; $i -le $polls; $i++) {
      try {
        $live = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 -Uri "https://yukikanedomi.github.io/ai-radar/data/issues.json?t=$(Get-Random)").Content
        if ($live -match ('"currentIssue"\s*:\s*"' + $day + '"')) { Log "published: live site shows $day (round $round)"; return $true }
      } catch { Log "publish check: $($_.Exception.Message -replace '\s+', ' ')" }
      Start-Sleep -Seconds 30
    }
    if ($round -lt $rounds) {
      Log "not live after round $round -> gh workflow run deploy.yml"
      $ErrorActionPreference = 'Continue'
      try { (& gh workflow run deploy.yml --ref main 2>&1 | Out-String).Trim() | Out-File -FilePath $log -Append -Encoding utf8 } catch { Log "gh failed: $($_.Exception.Message)" }
      $ErrorActionPreference = 'Stop'
    }
  }
  return $false
}

# 2026-10-15: the prompt goes in via stdin. PS 5.1 splits a native argument at a space inside
#   embedded double quotes, which silently cut the prompt mid-instruction (ai-radar 10/12, weekend 10/02).
$OutputEncoding = New-Object System.Text.UTF8Encoding $false
"==== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') START ====" | Out-File -FilePath $log -Append -Encoding utf8
$exitCode = 9
$reason   = 'launcher stopped before claude ran'
try {
  # scripts/out is gitignored scratch: drop entries older than 30 days
  Get-ChildItem (Join-Path $repo 'scripts\out') | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

  # 2026-10-19/20: the model misjudged today's date. Fix it here (JST) and hand it over in the prompt.
  $jst    = [System.TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, 'Tokyo Standard Time')
  $today  = $jst.ToString('yyyy-MM-dd')
  $dow    = $jst.ToString('dddd', [System.Globalization.CultureInfo]'ja-JP')
  $prompt = (Get-Content -Raw -Encoding UTF8 $promptFile).Replace('{{TODAY}}', $today).Replace('{{DOW}}', $dow)
  Log "today=$today (JST)"

  for ($attempt = 1; $attempt -le 2; $attempt++) {
    $r = Invoke-Claude $prompt
    if ($r.out -match 'Failed to authenticate|OAuth session expired|not logged in|Please run /login') {
      $exitCode = 2; $reason = 'claude auth failure (run claude setup-token / re-login)'; break
    } elseif ($r.code -ne 0) {
      $exitCode = 3; $reason = "claude exited $($r.code) (attempt $attempt)"
    } elseif (-not (Test-TodayIssue $today)) {
      $exitCode = 4; $reason = "no issue for $today in data/issues.json (attempt $attempt)"
    } else {
      $exitCode = 0; break
    }
    if ($attempt -eq 1) { Log "FAILED: $reason -> retry in 10 min"; Start-Sleep -Seconds 600 }
  }
  # 2026-12-22: Reddit returned nothing for a month and nobody noticed. collect.mjs lists sources with
  #   3+ empty days in data/status.json; add one alert line on day 3 and then once a week.
  try {
    $st = Get-Content -Raw -Encoding UTF8 (Join-Path $repo 'data\status.json') | ConvertFrom-Json
    foreach ($s in $st.silent) { if ($s.days -eq 3 -or $s.days % 7 -eq 0) { Alert 'source' "no candidates from $($s.source) for $($s.days) days (scripts/collect.mjs)" } }
  } catch { Log "status check failed: $($_.Exception.Message)" }
  if ($exitCode -eq 0 -and -not (Confirm-Published $today)) {
    $exitCode = 5; $reason = "issue $today is written but the public site does not show it (push or Pages deploy failed; see gh run list)"
  }
  # 2026-12-25: the touchable serial (serial.js). Only after today's issue is live; never changes the issue's exit code.
  #   yoru.mjs makes one episode with a tool-less claude, tests it in a browser without network, commits serial/ files by name,
  #   and checks the public page. It stops itself by about 08:20. To stop it for good: create an empty file scripts\serial\STOP
  if ($exitCode -eq 0) {
    $ErrorActionPreference = 'Continue'
    $sout = & node scripts/serial/yoru.mjs --date $today 2>&1 | Out-String
    $scode = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    $sout | Out-File -FilePath $log -Append -Encoding utf8
    Log "serial exit=$scode"
    if ($scode -ne 0) { Alert 'serial' "no new episode of the serial today (see scripts/run-daily.log and scripts/out/yoru)" }
  }
} catch {
  $exitCode = 9; $reason = "launcher error: $($_.Exception.Message -replace '\s+', ' ')"
  Log $reason
} finally {
  if ($exitCode -ne 0) { Log "FAILED: $reason"; Alert $exitCode $reason }
  "==== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') END (exit=$exitCode) ====" | Out-File -FilePath $log -Append -Encoding utf8
}
exit $exitCode
