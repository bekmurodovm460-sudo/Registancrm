# PrinterGlobus agenti v2 (Windows PowerShell; Python kerak emas)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Drawing
#CONFIG
$url = '__URL__'; $key = '__KEY__'; $printer = ''; $arduinoPort = ''
#ENDCONFIG
$LOG = Join-Path $env:TEMP 'printer-agent.log'
function Log($m, $c = 'Gray') { $l = "$(Get-Date -Format 'HH:mm:ss') $m"; Write-Host $l -ForegroundColor $c; try { Add-Content $LOG $l } catch {} }

# bitta nusxa ishlashi uchun
$mutex = New-Object Threading.Mutex($false, 'Global\PrinterGlobusAgent')
if (-not $mutex.WaitOne(0)) { Log 'Agent allaqachon ishlayapti. Bu oyna yopiladi.' Yellow; Start-Sleep 5; exit 2 }

function Call($body, $out) {
  $p = @{ Uri = $url; Method = 'Post'; Headers = @{ 'x-agent-key' = $key }; ContentType = 'application/json'; Body = ($body | ConvertTo-Json -Compress); UseBasicParsing = $true; TimeoutSec = 60 }
  if ($out) { $p.OutFile = $out; $p.PassThru = $true }
  Invoke-WebRequest @p
}
function CallJson($body) { (Call $body).Content | ConvertFrom-Json }

function PrinterName { if ($printer) { $printer } else { (Get-CimInstance Win32_Printer | Where-Object { $_.Default }).Name } }

function HasDuplex {
  try {
    $p = PrinterName
    $caps = (Get-CimInstance Win32_Printer -Filter ("Name='" + $p.Replace("'", "''") + "'")).Capabilities
    return [bool]($caps -contains 3)
  } catch { return $false }
}
function SetDuplex($on) {
  try {
    $p = PrinterName
    if ($on) { $script:oldDuplex = (Get-PrintConfiguration -PrinterName $p).DuplexingMode; Set-PrintConfiguration -PrinterName $p -DuplexingMode TwoSidedShortEdge }
    elseif ($script:oldDuplex) { Set-PrintConfiguration -PrinterName $p -DuplexingMode $script:oldDuplex; $script:oldDuplex = $null }
  } catch { Log "duplex sozlanmadi: $_" Yellow }
}

# PDF ni jim chop etish: SumatraPDF bo'lsa u bilan (ishonchli), bo'lmasa kompyuterdagi standart dastur bilan
$sumatra = @("$env:ProgramFiles\SumatraPDF\SumatraPDF.exe", "${env:ProgramFiles(x86)}\SumatraPDF\SumatraPDF.exe", "$env:LOCALAPPDATA\SumatraPDF\SumatraPDF.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
function PrintFile($path, $times, $duplex) {
  if ($duplex) { SetDuplex $true }
  try {
    for ($i = 0; $i -lt $times; $i++) {
      if ($sumatra -and $path -match '\.pdf$') {
        $a = @('-silent'); if ($printer) { $a += @('-print-to', $printer) } else { $a += '-print-to-default' }; $a += $path
        Start-Process -FilePath $sumatra -ArgumentList $a -Wait -WindowStyle Hidden
      } else {
        Start-Process -FilePath $path -Verb Print -WindowStyle Hidden
        if ($times -gt 1) { Start-Sleep 3 }
      }
    }
    if ($duplex) { Start-Sleep 12 }
  } finally { if ($duplex) { SetDuplex $false } }
}

function PrintImage($file, $copies) {
  $script:img = [System.Drawing.Image]::FromFile($file)
  try {
    $pd = New-Object System.Drawing.Printing.PrintDocument
    if ($printer) { $pd.PrinterSettings.PrinterName = $printer }
    $pd.PrinterSettings.Copies = [int16]$copies
    $pd.add_PrintPage({
      param($s, $e)
      $b = $e.MarginBounds
      $k = [Math]::Min($b.Width / $script:img.Width, $b.Height / $script:img.Height)
      $w = [int]($script:img.Width * $k); $h = [int]($script:img.Height * $k)
      $e.Graphics.DrawImage($script:img, $b.X + [int](($b.Width - $w) / 2), $b.Y, $w, $h)
      $e.HasMorePages = $false
    })
    $pd.Print()
  } finally { $script:img.Dispose() }
}

function WordToPdf($file) {
  $w = $null
  try {
    $w = New-Object -ComObject Word.Application
    $w.Visible = $false; $w.DisplayAlerts = 0
    $d = $w.Documents.Open($file, $false, $true)
    $pdf = [IO.Path]::ChangeExtension($file, 'pdf')
    $d.ExportAsFixedFormat($pdf, 17); $d.Close($false)
    return $pdf
  } finally { if ($w) { try { $w.Quit() } catch {}; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($w) } }
}
function PptToPdf($file) {
  $a = $null
  try {
    $a = New-Object -ComObject PowerPoint.Application
    $p = $a.Presentations.Open($file, -1, 0, 0)
    $pdf = [IO.Path]::ChangeExtension($file, 'pdf')
    $p.SaveAs($pdf, 32); $p.Close()
    return $pdf
  } finally { if ($a) { try { $a.Quit() } catch {}; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($a) } }
}

# 🤖 Arduino qo'l: "FLIP" yuboriladi, "DONE" kutiladi (qog'ozni aylantirib qo'yadi)
function ArduinoFlip {
  if (-not $arduinoPort) { return $false }
  $sp = $null
  try {
    $sp = New-Object IO.Ports.SerialPort $arduinoPort, 9600
    $sp.NewLine = "`n"; $sp.ReadTimeout = 1000; $sp.DtrEnable = $true
    $sp.Open(); Start-Sleep 2
    $sp.WriteLine('FLIP'); Log 'Arduino: FLIP yuborildi' Cyan
    $end = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $end) {
      try { if ($sp.ReadLine().Trim() -eq 'DONE') { Log 'Arduino: DONE' Green; return $true } } catch [TimeoutException] {}
    }
    Log 'Arduino javob bermadi' Yellow; return $false
  } catch { Log "Arduino xatosi: $_" Yellow; return $false }
  finally { if ($sp -and $sp.IsOpen) { $sp.Close() } }
}

function Fetch($job, $part) {
  $tmp = Join-Path $env:TEMP "pg_$($job.id)_$part.bin"
  $r = Call @{ action = 'file'; id = $job.id; part = $part } $tmp
  $ext = [IO.Path]::GetExtension([string]$r.Headers['x-file-path'])
  if ($job.name) { $ext = [IO.Path]::GetExtension($job.name) }
  if (-not $ext) { $ext = '.jpg' }
  $ext = $ext.ToLower()
  $final = [IO.Path]::ChangeExtension($tmp, $ext); Move-Item $tmp $final -Force
  return @{ path = $final; ext = $ext }
}

# Qo'lda (yoki Arduino) ikki tomonlama kitobcha: 1-tomon -> aylantirish -> 2-tomon
function PrintManualDuplex($job) {
  $f = Fetch $job 'raw'; $b64 = $null
  if ($f.ext -match '^\.(docx?|pptx?)$') {
    $pdf = if ($f.ext -match 'ppt') { PptToPdf $f.path } else { WordToPdf $f.path }
    $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($pdf))
  }
  function Part($p) {
    $out = Join-Path $env:TEMP "pg_$($job.id)_$p.pdf"
    if ($b64) { Call @{ action = 'process'; id = $job.id; pdf = $b64; part = $p } $out | Out-Null }
    else { Call @{ action = 'file'; id = $job.id; part = $p } $out | Out-Null }
    return $out
  }
  PrintFile (Part 'front') 1 $false
  Start-Sleep 8
  if (-not (ArduinoFlip)) {
    Call @{ action = 'flip'; id = $job.id } | Out-Null
    Log "#$($job.id): 1-tomon chiqdi, botdagi tugmani kutyapman..." Cyan
    while (-not (CallJson @{ action = 'flipwait'; id = $job.id }).ready) { }
  }
  PrintFile (Part 'back') 1 $false
}

function PrintJob($job) {
  $copies = [int]$job.copies; if ($copies -lt 1) { $copies = 1 }
  if ($job.kind -eq 'text') {
    $tmp = Join-Path $env:TEMP "pg_$($job.id).txt"; Set-Content $tmp $job.note -Encoding UTF8
    for ($i = 0; $i -lt $copies; $i++) { if ($printer) { Get-Content $tmp | Out-Printer -Name $printer } else { Get-Content $tmp | Out-Printer } }
    return
  }
  if ($job.layout -eq 4) { if (HasDuplex) { Log 'Printer ikki tomonlama: avtomatik' Cyan; $job.layout = 3 } else { PrintManualDuplex $job; return } }
  $f = Fetch $job 'all'
  if ($f.ext -match '^\.(jpg|jpeg|png|bmp|gif)$') { PrintImage $f.path $copies; return }
  if ($f.ext -match '^\.(docx?|pptx?)$') {
    $pdf = $null
    try { $pdf = if ($f.ext -match 'ppt') { PptToPdf $f.path } else { WordToPdf $f.path } } catch { Log "Office PDF qila olmadi, oddiy usul: $_" Yellow }
    if ($pdf) {
      $proc = Join-Path $env:TEMP "pg_$($job.id)_p.pdf"
      Call @{ action = 'process'; id = $job.id; pdf = [Convert]::ToBase64String([IO.File]::ReadAllBytes($pdf)) } $proc | Out-Null
      PrintFile $proc 1 ($job.layout -eq 3); return
    }
    PrintFile $f.path $copies $false; return
  }
  PrintFile $f.path $copies ($job.layout -eq 3 -and $f.ext -eq '.pdf')
}

# ---- ishga tushirish tekshiruvi ----
Log '=== PrinterGlobus agenti v2 ===' Green
try { [void](CallJson @{ action = 'next_check' }); Log 'Server: ulandi (kalit togri)' Green }
catch { Log "Server bilan aloqa yoki kalit xato: $_" Red }
Log ("Printer: " + (PrinterName)) Cyan
Log ("Ikki tomonlama: " + $(if (HasDuplex) { 'bor' } else { 'yoq (qolda rejim)' })) Cyan
Log ("PDF dasturi: " + $(if ($sumatra) { 'SumatraPDF' } else { 'standart (Adobe/Edge)' })) Cyan
Log ("Word: " + $(if (Test-Path 'HKLM:\SOFTWARE\Classes\Word.Application') { 'bor' } else { 'topilmadi' }) + ' | PowerPoint: ' + $(if (Test-Path 'HKLM:\SOFTWARE\Classes\PowerPoint.Application') { 'bor' } else { 'topilmadi' })) Cyan
Log ("Arduino: " + $(if ($arduinoPort) { $arduinoPort } else { 'ulanmagan' })) Cyan
Log 'Oynani yopmang. Kutyapman...' Green

$fails = 0
while ($true) {
  try {
    $job = (CallJson @{ action = 'next' }).job
    $fails = 0
    if (-not $job) { Start-Sleep 1; continue }
    Log "#$($job.id) boshlandi: $($job.teacher) — $($job.name)" Yellow
    try {
      PrintJob $job
      [void](Call @{ action = 'done'; id = $job.id }); Log "chop etildi #$($job.id)" Green
    } catch {
      Log "xato #$($job.id): $_" Red
      [void](Call @{ action = 'fail'; id = $job.id }); Start-Sleep 30
    } finally { Get-ChildItem $env:TEMP -Filter "pg_$($job.id)_*" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue }
  } catch {
    $fails++; $wait = [Math]::Min(60, 5 * $fails)
    Log "ulanish xatosi ($fails): $_ — $wait s dan keyin qayta" Red; Start-Sleep $wait
  }
}
