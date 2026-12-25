<#
  Registan OS management agent for a computer (Windows build).

  Talks to the same device-sync server function the phone app and the Linux
  build use, so this computer shows up next to them in the CRM's
  "Qurilmalar" tab. One round trip a minute: send a status, receive what the
  centre wants, obey it. A failed request changes nothing; it is retried
  next round.

  Writes status.json right next to index.html, so the kiosk page can ask
  "am I locked?" with a plain fetch -- no local server needed. Unlocking is
  the centre's call alone: this agent has no code path that clears the lock
  locally, matching the phone app's "qulfni faqat CRM ochadi" rule.
#>
param([string]$EnrollCode)

$ErrorActionPreference = 'Stop'
$SyncUrl = 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/device-sync'
$AppDir = $PSScriptRoot  # same folder as index.html, wherever install(-simple).ps1 put it
$StateDir = "$AppDir\state"
$TokenFile = "$StateDir\token"
$MessageFile = "$StateDir\message_id"
$LockFile = "$StateDir\locked"
$StatusFile = "$AppDir\status.json"
$Version = '0.1'

New-Item -ItemType Directory -Force -Path $StateDir | Out-Null

function Invoke-Sync($body) {
    try {
        return Invoke-RestMethod -Uri $SyncUrl -Method Post -Body ($body | ConvertTo-Json -Compress) `
            -ContentType 'application/json' -TimeoutSec 15
    } catch {
        return $null  # offline or the server is down: try again next round
    }
}

function Test-Locked { Test-Path $LockFile }

function Set-Locked([bool]$locked) {
    if ($locked) { New-Item -ItemType File -Force -Path $LockFile | Out-Null }
    elseif (Test-Path $LockFile) { Remove-Item $LockFile -Force }
    (@{ locked = $locked } | ConvertTo-Json -Compress) | Set-Content -Path $StatusFile -NoNewline
}

function Get-BatteryPercent {
    $battery = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue
    if ($battery) { return $battery.EstimatedChargeRemaining } else { return $null }
}

function Invoke-Enroll([string]$code) {
    $answer = Invoke-Sync(@{ action = 'enroll'; code = $code })
    if (-not $answer -or -not $answer.token) { return $false }
    Set-Content -Path $TokenFile -Value $answer.token -NoNewline
    return $true
}

function Invoke-RoundTrip {
    if (-not (Test-Path $TokenFile)) { return }  # not yet enrolled; nothing to send
    $token = (Get-Content $TokenFile -Raw).Trim()
    $answer = Invoke-Sync(@{
        action  = 'sync'
        token   = $token
        battery = Get-BatteryPercent
        version = $Version
        locked  = Test-Locked
        apps    = @()
    })
    if (-not $answer) { return }
    if ($answer.removed) {
        Remove-Item $TokenFile -Force -ErrorAction SilentlyContinue
        Set-Locked $false
        return
    }
    Set-Locked([bool]$answer.lock)
    $lastMessageId = 0
    if (Test-Path $MessageFile) { $lastMessageId = [int](Get-Content $MessageFile -Raw) }
    if ($answer.message -and $answer.message_id -gt $lastMessageId) {
        Set-Content -Path $MessageFile -Value $answer.message_id -NoNewline
        try {
            $notify = New-Object System.Windows.Forms.NotifyIcon
            Add-Type -AssemblyName System.Windows.Forms
            $notify.Icon = [System.Drawing.SystemIcons]::Information
            $notify.Visible = $true
            $notify.ShowBalloonTip(8000, 'Markazdan xabar', $answer.message, 'Info')
        } catch { }
    }
}

if ($EnrollCode) {
    if (Invoke-Enroll $EnrollCode) { Write-Host 'Ulandi.' } else { Write-Host "Kod noto'g'ri yoki eskirgan." }
    exit
}

Set-Locked(Test-Locked)  # status.json matches reality even before the first sync
while ($true) {
    Invoke-RoundTrip
    Start-Sleep -Seconds 60
}
