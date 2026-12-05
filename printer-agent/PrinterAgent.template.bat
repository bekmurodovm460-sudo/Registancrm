@echo off
title Printer agenti
if not exist "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\PrinterAgent.lnk" powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:APPDATA+'\Microsoft\Windows\Start Menu\Programs\Startup\PrinterAgent.lnk'); $s.TargetPath='%~f0'; $s.WorkingDirectory='%~dp0'; $s.Save()"
:loop
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=[IO.File]::ReadAllText('%~f0',[Text.Encoding]::UTF8); Invoke-Expression ($t.Substring($t.IndexOf('#PS'+'START')+8))"
timeout /t 10 >nul
goto loop
exit /b
#PSSTART
# Printer agenti (Windows PowerShell, Python kerak emas). Sozlama: config.json (url, key, printer)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Drawing
$url = '__URL__'; $key = '__KEY__'; $printer = ''
if (-not $url -or -not $key) { throw 'config.json: url yoki key bo`sh' }

function Call($body, $out) {
  $p = @{ Uri = $url; Method = 'Post'; Headers = @{ 'x-agent-key' = $key }; ContentType = 'application/json'; Body = ($body | ConvertTo-Json -Compress); UseBasicParsing = $true; TimeoutSec = 60 }
  if ($out) { $p.OutFile = $out; $p.PassThru = $true }
  Invoke-WebRequest @p
}

function PrintImage($file, $copies) {
  $script:img = [System.Drawing.Image]::FromFile($file)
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
  $pd.Print(); $script:img.Dispose()
}

function DefaultPrinter { (Get-CimInstance Win32_Printer | Where-Object { $_.Default }).Name }
function SetDuplex($on) {
  try {
    $p = if ($printer) { $printer } else { DefaultPrinter }
    if ($on) { $script:oldDuplex = (Get-PrintConfiguration -PrinterName $p).DuplexingMode; Set-PrintConfiguration -PrinterName $p -DuplexingMode TwoSidedShortEdge }
    elseif ($script:oldDuplex) { Set-PrintConfiguration -PrinterName $p -DuplexingMode $script:oldDuplex; $script:oldDuplex = $null }
  } catch { Write-Host "duplex sozlanmadi: $_" }
}

function HasDuplex {
  try {
    $p = if ($printer) { $printer } else { DefaultPrinter }
    return [bool](Get-PrintConfiguration -PrinterName $p).DuplexingMode -and ((Get-CimInstance Win32_Printer -Filter ("Name='" + $p.Replace("'","''") + "'")).Capabilities -contains 3)
  } catch { return $false }
}

function PrintFile($path, $times, $duplex) {
  if ($duplex) { SetDuplex $true }
  try {
    for ($i = 0; $i -lt $times; $i++) { Start-Process -FilePath $path -Verb Print -WindowStyle Hidden; if ($times -gt 1) { Start-Sleep 3 } }
    if ($duplex) { Start-Sleep 12 }
  } finally { if ($duplex) { SetDuplex $false } }
}

# Word -> PDF (kompyuterda Microsoft Word bo'lsa)
function WordToPdf($file) {
  $w = $null
  try {
    $w = New-Object -ComObject Word.Application
    $w.Visible = $false; $w.DisplayAlerts = 0
    $d = $w.Documents.Open($file, $false, $true)
    $pdf = [IO.Path]::ChangeExtension($file, 'pdf')
    $d.ExportAsFixedFormat($pdf, 17)
    $d.Close($false)
    return $pdf
  } finally { if ($w) { $w.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($w) } }
}

function PptToPdf($file) {
  $a = $null
  try {
    $a = New-Object -ComObject PowerPoint.Application
    $p = $a.Presentations.Open($file, -1, 0, 0)
    $pdf = [IO.Path]::ChangeExtension($file, 'pdf')
    $p.SaveAs($pdf, 32); $p.Close()
    return $pdf
  } finally { if ($a) { $a.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($a) } }
}

# Qo'lda ikki tomonlama kitobcha: 1-tomon -> foydalanuvchi aylantiradi (botdagi tugma) -> 2-tomon
function PrintManualDuplex($job) {
  $raw = Join-Path $env:TEMP "print_$($job.id).raw"
  $r = Call @{ action = 'file'; id = $job.id; part = 'raw' } $raw
  $ext = [IO.Path]::GetExtension([string]$r.Headers['x-file-path'])
  if ($job.name) { $ext = [IO.Path]::GetExtension($job.name) }
  $ext = $ext.ToLower()
  $src = [IO.Path]::ChangeExtension($raw, $ext); Move-Item $raw $src -Force
  $b64 = $null
  if ($ext -match '^\.(docx?|pptx?)$') {
    $pdf = if ($ext -match 'ppt') { PptToPdf $src } else { WordToPdf $src }
    $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($pdf))
  }
  function Part($p) {
    $out = Join-Path $env:TEMP "print_$($job.id)_$p.pdf"
    if ($b64) { Call @{ action = 'process'; id = $job.id; pdf = $b64; part = $p } $out | Out-Null }
    else { Call @{ action = 'file'; id = $job.id; part = $p } $out | Out-Null }
    return $out
  }
  PrintFile (Part 'front') 1 $false
  Start-Sleep 8
  Call @{ action = 'flip'; id = $job.id } | Out-Null
  Write-Host "#$($job.id): 1-tomon chiqdi, botdagi tugmani kutyapman..."
  while ($true) { if (((Call @{ action = 'flipwait'; id = $job.id }).Content | ConvertFrom-Json).ready) { break } }
  PrintFile (Part 'back') 1 $false
}

function PrintJob($job) {
  $copies = [int]$job.copies; if ($copies -lt 1) { $copies = 1 }
  if ($job.kind -eq 'text') {
    $tmp = Join-Path $env:TEMP ("print_$($job.id).txt"); Set-Content $tmp $job.note -Encoding UTF8
    for ($i = 0; $i -lt $copies; $i++) { if ($printer) { Get-Content $tmp | Out-Printer -Name $printer } else { Get-Content $tmp | Out-Printer } }
    return
  }
  if ($job.layout -eq 4) { if (HasDuplex) { Write-Host 'Printer ikki tomonlama: avtomatik'; $job.layout = 3 } else { PrintManualDuplex $job; return } }
  $tmp = Join-Path $env:TEMP "print_$($job.id).bin"
  $r = Call @{ action = 'file'; id = $job.id } $tmp
  $ext = [IO.Path]::GetExtension([string]$r.Headers['x-file-path'])
  if ($job.name) { $ext = [IO.Path]::GetExtension($job.name) }
  if (-not $ext) { $ext = '.jpg' }
  $final = [IO.Path]::ChangeExtension($tmp, $ext); Move-Item $tmp $final -Force
  $ext = $ext.ToLower()
  if ($ext -match '^\.(jpg|jpeg|png|bmp|gif)$') { PrintImage $final $copies; return }
  if ($ext -match '^\.(docx?|pptx?)$') {
    $pdf = $null
    try { $pdf = if ($ext -match 'ppt') { PptToPdf $final } else { WordToPdf $final } } catch { Write-Host "Office PDF qila olmadi, oddiy usul: $_" }
    if ($pdf) {
      $proc = Join-Path $env:TEMP "print_$($job.id)_p.pdf"
      $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($pdf))
      Call @{ action = 'process'; id = $job.id; pdf = $b64 } $proc | Out-Null
      PrintFile $proc 1 ($job.layout -eq 3)
      return
    }
    PrintFile $final $copies $false; return
  }
  PrintFile $final $copies ($job.layout -eq 3 -and $ext -eq '.pdf')
}

Write-Host 'Printer agenti ishlayapti. Oynani yopmang.'
while ($true) {
  try {
    $job = ((Call @{ action = 'next' }).Content | ConvertFrom-Json).job
    if (-not $job) { Start-Sleep 1; continue }
    try { PrintJob $job; Call @{ action = 'done'; id = $job.id } | Out-Null; Write-Host "chop etildi #$($job.id)" }
    catch { Write-Host "xato #$($job.id): $_"; Call @{ action = 'fail'; id = $job.id } | Out-Null; Start-Sleep 30 }
  } catch { Write-Host "ulanish xatosi: $_"; Start-Sleep 15 }
}
