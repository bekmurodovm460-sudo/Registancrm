# Registan PC agenti (Windows 10/11, PowerShell 5.1).
# Ochiq ishlaydi: soat yonida belgisi turadi va kuzatuv borligi haqida ogohlantiradi (monitor.ps1).
# Faqat tayyor buyruqlar: qulflash, qayta yoqish, o'chirish, bekor qilish, xabar. Ixtiyoriy kod bajarmaydi.
param([string]$Code, [string]$Name = $env:COMPUTERNAME)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Url = 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/pc-agent'
$Dir = Join-Path $env:LOCALAPPDATA 'RegistanAgent'
$Cfg = Join-Path $Dir 'config.json'

function Call($body) {
    $bytes = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))
    Invoke-RestMethod -Uri $Url -Method Post -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 8
}

if ($Code) {
    $os = (Get-CimInstance Win32_OperatingSystem).Caption
    $r = Call @{ action = 'enroll'; code = $Code; name = $Name; os = $os; user = $env:USERNAME }
    New-Item -ItemType Directory -Force $Dir | Out-Null
    # Token shu Windows foydalanuvchisi uchun shifrlab saqlanadi (DPAPI)
    $enc = ConvertTo-SecureString $r.token -AsPlainText -Force | ConvertFrom-SecureString
    @{ id = $r.id; token = $enc } | ConvertTo-Json | Set-Content $Cfg -Encoding UTF8
    Write-Host "Ulandi: $Name"
    return
}

if (-not (Test-Path $Cfg)) { Write-Host 'Avval ornatish.bat ni ishga tushiring.'; return }
$first = $false
$mutex = New-Object Threading.Mutex($true, 'RegistanPcAgent', [ref]$first)
if (-not $first) { return }

$c = Get-Content $Cfg -Raw | ConvertFrom-Json
$sec = ConvertTo-SecureString $c.token
$token = (New-Object Management.Automation.PSCredential('x', $sec)).GetNetworkCredential().Password

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$tray = New-Object Windows.Forms.NotifyIcon
$tray.Icon = [Drawing.SystemIcons]::Shield
$tray.Text = 'Registan: bu kompyuter nazorat qilinadi'
$tray.Visible = $true

function Notify($text) { $tray.ShowBalloonTip(10000, 'Administrator', $text, 'Info') }

function Run($cmd) {
    switch ($cmd.kind) {
        'lock'     { Notify 'Kompyuter qulflanmoqda'; & rundll32.exe user32.dll,LockWorkStation }
        'restart'  { & shutdown.exe /r /t 60 /c 'Administrator: 1 daqiqadan keyin qayta yoqiladi. Ishingizni saqlang.' }
        'shutdown' { & shutdown.exe /s /t 60 /c 'Administrator: 1 daqiqadan keyin o''chadi. Ishingizni saqlang.' }
        'cancel'   { & shutdown.exe /a; Notify 'O''chirish bekor qilindi' }
        'message'  {
            $f = New-Object Windows.Forms.Form
            $f.Text = 'Administrator xabari'; $f.Size = '460,240'; $f.StartPosition = 'CenterScreen'; $f.TopMost = $true
            $l = New-Object Windows.Forms.Label
            $l.Text = [string]$cmd.payload; $l.Dock = 'Fill'; $l.Padding = 16; $l.Font = New-Object Drawing.Font('Segoe UI', 13)
            $f.Controls.Add($l); $f.Show(); $f.Activate()
        }
        default    { throw "Noma'lum buyruq: $($cmd.kind)" }
    }
    if ($cmd.kind -in 'restart', 'shutdown', 'cancel' -and $LASTEXITCODE -ne 0) { throw "shutdown.exe xatosi: $LASTEXITCODE" }
}

. (Join-Path $PSScriptRoot 'monitor.ps1')
$StateFile = Join-Path $Dir 'state.json'
$state = @{}
if (Test-Path $StateFile) { (Get-Content $StateFile -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $state[$_.Name] = $_.Value } }
$queue = New-Object Collections.ArrayList
$script:tick = 0

function Watch {
    $events = @(Get-SiteEvents $state (Get-HistoryFiles)) + @(Get-AppEvents) +
              @(Get-DownloadEvents $state (Join-Path $env:USERPROFILE 'Downloads'))
    foreach ($e in $events) { if ($queue.Count -lt 2000) { [void]$queue.Add($e) } }
    $state | ConvertTo-Json | Set-Content $StateFile -Encoding UTF8
    if ($queue.Count) {
        $n = [Math]::Min(100, $queue.Count)
        Call @{ action = 'log'; id = $c.id; token = $token; user = $env:USERNAME; events = @($queue.GetRange(0, $n)) } | Out-Null
        $queue.RemoveRange(0, $n)
    }
}

$timer = New-Object Windows.Forms.Timer
$timer.Interval = 10000
$timer.Add_Tick({
    try {
        $r = Call @{ action = 'poll'; id = $c.id; token = $token; user = $env:USERNAME }
        foreach ($cmd in $r.commands) {
            $ok = $true; $res = 'ok'
            try { Run $cmd } catch { $ok = $false; $res = "$_" }
            Call @{ action = 'report'; id = $c.id; token = $token; command = $cmd.id; ok = $ok; result = $res } | Out-Null
        }
    } catch { }  # internet yo'q: keyingi urinishda
    if (++$script:tick % 3 -eq 0) { try { Watch } catch { } }  # har 30 soniyada
})
$timer.Start()
Notify 'Bu kompyuter nazorat qilinadi: ochilgan saytlar, dasturlar va yuklangan fayllar qayd etiladi.'
[Windows.Forms.Application]::Run()
