@echo off
title Printer agenti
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

function PrintJob($job) {
  $copies = [int]$job.copies; if ($copies -lt 1) { $copies = 1 }
  if ($job.kind -eq 'text') {
    $tmp = Join-Path $env:TEMP ("print_$($job.id).txt"); Set-Content $tmp $job.note -Encoding UTF8
    for ($i = 0; $i -lt $copies; $i++) { if ($printer) { Get-Content $tmp | Out-Printer -Name $printer } else { Get-Content $tmp | Out-Printer } }
    return
  }
  $tmp = Join-Path $env:TEMP "print_$($job.id).bin"
  $r = Call @{ action = 'file'; id = $job.id } $tmp
  $ext = [IO.Path]::GetExtension([string]$r.Headers['x-file-path'])
  if ($job.name) { $ext = [IO.Path]::GetExtension($job.name) }
  if (-not $ext) { $ext = '.jpg' }
  $final = [IO.Path]::ChangeExtension($tmp, $ext); Move-Item $tmp $final -Force
  if ($ext -match '^\.(jpg|jpeg|png|bmp|gif)$') { PrintImage $final $copies }
  else { for ($i = 0; $i -lt $copies; $i++) { Start-Process -FilePath $final -Verb Print -WindowStyle Hidden; Start-Sleep 3 } }
}

Write-Host 'Printer agenti ishlayapti. Oynani yopmang.'
while ($true) {
  try {
    $job = ((Call @{ action = 'next' }).Content | ConvertFrom-Json).job
    if (-not $job) { Start-Sleep 2; continue }
    try { PrintJob $job; Call @{ action = 'done'; id = $job.id } | Out-Null; Write-Host "chop etildi #$($job.id)" }
    catch { Write-Host "xato #$($job.id): $_"; Call @{ action = 'fail'; id = $job.id } | Out-Null; Start-Sleep 30 }
  } catch { Write-Host "ulanish xatosi: $_"; Start-Sleep 15 }
}
