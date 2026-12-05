# Registan LC - Print agent (Windows, PowerShell 5+)
# Botdan (@Printerglobus) navbatdagi faylni oladi va printerga avtomatik chiqaradi.
# PDF va rasm: SumatraPDF. Word/Excel/PowerPoint: avval PDF ga aylantiriladi (MS Office yoki LibreOffice), keyin SumatraPDF.
# Aylantirish (v2): Word/Excel/PowerPoint -> PDF, PDF -> Word; natija botga qaytariladi.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Log = Join-Path $Here 'agent.log'
$Work = Join-Path $Here 'jobs'
New-Item -ItemType Directory -Force -Path $Work | Out-Null

function Log($msg) {
  $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $msg
  Add-Content -Path $Log -Value $line -Encoding UTF8
  if ((Get-Item $Log).Length -gt 2MB) { Move-Item -Force $Log ($Log + '.old') }
}

# Bitta nusxa ishlashi uchun
$mutex = New-Object System.Threading.Mutex($false, 'Global\RegistanPrintAgent')
if (-not $mutex.WaitOne(0)) { exit 0 }

$cfg = Get-Content (Join-Path $Here 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$Url = $cfg.url
$Headers = @{ 'x-agent-key' = $cfg.key }
$Printer = [string]$cfg.printer

function Find-Sumatra {
  $c = @((Join-Path $Here 'SumatraPDF.exe'), "$env:LOCALAPPDATA\SumatraPDF\SumatraPDF.exe", "$env:ProgramFiles\SumatraPDF\SumatraPDF.exe", "${env:ProgramFiles(x86)}\SumatraPDF\SumatraPDF.exe")
  foreach ($p in $c) { if ($p -and (Test-Path $p)) { return $p } }
  $g = Get-ChildItem -Path $Here -Filter 'SumatraPDF*.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($g) { return $g.FullName }
  return $null
}
function Find-Soffice {
  foreach ($p in @("$env:ProgramFiles\LibreOffice\program\soffice.exe", "${env:ProgramFiles(x86)}\LibreOffice\program\soffice.exe")) { if ($p -and (Test-Path $p)) { return $p } }
  return $null
}
$Sumatra = Find-Sumatra
if (-not $Sumatra) { Log 'XATO: SumatraPDF topilmadi. install.bat ni qayta ishga tushiring.' }

function Api($body) {
  return Invoke-RestMethod -Method Post -Uri $Url -Headers $Headers -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))) -TimeoutSec 60
}

function Release-Com($o) { if ($o) { try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($o) } catch {} } }

# Office faylini PDF ga aylantirish
function Convert-ToPdf($src, $ext) {
  $pdf = [IO.Path]::ChangeExtension($src, '.pdf')
  try {
    if ($ext -in @('doc', 'docx')) {
      $w = New-Object -ComObject Word.Application; $w.Visible = $false; $w.DisplayAlerts = 0
      try { $d = $w.Documents.Open($src, $false, $true); $d.SaveAs([ref]$pdf, [ref]17); $d.Close([ref]$false) } finally { $w.Quit(); Release-Com $w }
    } elseif ($ext -in @('xls', 'xlsx')) {
      $x = New-Object -ComObject Excel.Application; $x.Visible = $false; $x.DisplayAlerts = $false
      try { $wb = $x.Workbooks.Open($src, 0, $true); $wb.ExportAsFixedFormat(0, $pdf); $wb.Close($false) } finally { $x.Quit(); Release-Com $x }
    } elseif ($ext -in @('ppt', 'pptx')) {
      $p = New-Object -ComObject PowerPoint.Application
      try { $pr = $p.Presentations.Open($src, -1, 0, 0); $pr.SaveAs($pdf, 32); $pr.Close() } finally { $p.Quit(); Release-Com $p }
    }
  } catch { Log ("MS Office bilan aylantirib bo'lmadi: " + $_.Exception.Message) }
  if (Test-Path $pdf) { return $pdf }
  $so = Find-Soffice
  if ($so) {
    $dir = Split-Path -Parent $src
    & $so --headless --convert-to pdf --outdir $dir $src | Out-Null
    if (Test-Path $pdf) { return $pdf }
  }
  throw "Word/Excel/PowerPoint faylini PDF ga aylantirib bo'lmadi (MS Office yoki LibreOffice kerak)"
}

# PDF -> Word (MS Word 2013+ yoki LibreOffice)
function Convert-PdfToDocx($src) {
  $out = [IO.Path]::ChangeExtension($src, '.docx')
  try {
    foreach ($v in @('16.0', '15.0')) {
      $k = "HKCU:\Software\Microsoft\Office\$v\Word\Options"
      if (Test-Path $k) { New-ItemProperty -Path $k -Name 'DisableConvertPdfWarning' -Value 1 -PropertyType DWord -Force | Out-Null }
    }
    $w = New-Object -ComObject Word.Application; $w.Visible = $false; $w.DisplayAlerts = 0
    try { $d = $w.Documents.Open($src, $false, $true); $d.SaveAs([ref]$out, [ref]16); $d.Close([ref]$false) } finally { $w.Quit(); Release-Com $w }
  } catch { Log ("MS Word bilan PDF ochib bo'lmadi: " + $_.Exception.Message) }
  if (Test-Path $out) { return $out }
  $so = Find-Soffice
  if ($so) {
    & $so --headless --infilter=writer_pdf_import --convert-to docx --outdir (Split-Path -Parent $src) $src | Out-Null
    if (Test-Path $out) { return $out }
  }
  throw "PDF ni Word ga aylantirib bo'lmadi (MS Word 2013+ yoki LibreOffice kerak)"
}

function Print-File($path, $job) {
  if (-not $Sumatra) { $script:Sumatra = Find-Sumatra }
  if (-not $Sumatra) { throw 'SumatraPDF topilmadi' }
  $copies = [Math]::Max(1, [int]$job.copies)
  $set = "${copies}x," + $(if ($job.duplex) { 'duplexlong' } else { 'simplex' }) + ',' + $(if ($job.color) { 'color' } else { 'monochrome' }) + ',fit'
  $argv = @()
  if ($Printer) { $argv += @('-print-to', $Printer) } else { $argv += '-print-to-default' }
  $argv += @('-print-settings', $set, '-silent', '-exit-when-done', $path)
  $p = Start-Process -FilePath $Sumatra -ArgumentList ($argv | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -PassThru -WindowStyle Hidden
  $null = $p.Handle
  if (-not $p.WaitForExit(300000)) { try { $p.Kill() } catch {}; throw 'Chop etish 5 daqiqada tugamadi' }
  if ($p.ExitCode -ne 0) { throw "SumatraPDF xato kodi: $($p.ExitCode)" }
}

function Get-JobFile($job) {
  $ext = ([string]$job.ext).ToLower()
  $safe = ($job.name -replace '[\\/:*?"<>|]', '_')
  if (-not $safe.ToLower().EndsWith('.' + $ext)) { $safe = "$safe.$ext" }
  $file = Join-Path $Work ("{0}_{1}" -f $job.id, $safe)
  Invoke-WebRequest -Method Post -Uri $Url -Headers $Headers -ContentType 'application/json' -Body (@{ action = 'file'; id = $job.id; v = 2 } | ConvertTo-Json -Compress) -OutFile $file -UseBasicParsing -TimeoutSec 120
  return $file
}

function Do-Convert($job) {
  $ext = ([string]$job.ext).ToLower()
  $file = Get-JobFile $job
  if ($job.to -eq 'pdf') { $out = Convert-ToPdf $file $ext }
  elseif ($job.to -eq 'docx') { $out = Convert-PdfToDocx $file }
  else { throw "Noma'lum format: $($job.to)" }
  $u = $Url + '?action=result&id=' + $job.id + '&ext=' + $job.to
  $r = Invoke-RestMethod -Method Post -Uri $u -Headers $Headers -ContentType 'application/octet-stream' -InFile $out -TimeoutSec 180
  if (-not $r.ok) { throw 'Natijani botga yuborib bo''lmadi' }
}

function Do-Job($job) {
  $ext = ([string]$job.ext).ToLower()
  $file = Get-JobFile $job
  if ($ext -in @('doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx')) {
    $file = Convert-ToPdf $file $ext
    # Sahifa burchagiga so'rov raqamini (#id) qo'yish - server bajaradi
    try {
      $st = [IO.Path]::ChangeExtension($file, '.st.pdf')
      Invoke-WebRequest -Method Post -Uri ($Url + '?action=stamp&id=' + $job.id) -Headers $Headers -ContentType 'application/pdf' -InFile $file -OutFile $st -UseBasicParsing -TimeoutSec 120
      if ((Test-Path $st) -and (Get-Item $st).Length -gt 0) { $file = $st }
    } catch { Log ("Raqam qo'yib bo'lmadi: " + $_.Exception.Message) }
  }
  Print-File $file $job
}

Log "Agent ishga tushdi. Printer: $(if ($Printer) { $Printer } else { 'asosiy (default)' })"
$fails = 0
while ($true) {
  try {
    $r = Api @{ action = 'next'; v = 2 }
    $fails = 0
    if ($r.job) {
      $job = $r.job
      if ($job.mode -eq 'convert') {
        Log ("#{0} {1} -> {2} aylantirilmoqda" -f $job.id, $job.name, $job.to)
        try { Do-Convert $job; Log ("#{0} aylantirildi" -f $job.id) }
        catch {
          $err = $_.Exception.Message
          Log ("#{0} XATO: {1}" -f $job.id, $err)
          try { [void](Api @{ action = 'fail'; id = $job.id; error = $err }) } catch {}
        }
        continue
      }
      Log ("#{0} {1} - {2} nusxa, {3}" -f $job.id, $job.name, $job.copies, $(if ($job.duplex) { 'ikki tomonlama' } else { 'bir tomonlama' }))
      try {
        Do-Job $job
        [void](Api @{ action = 'done'; id = $job.id })
        Log ("#{0} tayyor" -f $job.id)
      } catch {
        $err = $_.Exception.Message
        Log ("#{0} XATO: {1}" -f $job.id, $err)
        try { [void](Api @{ action = 'fail'; id = $job.id; error = $err }) } catch {}
      }
      Get-ChildItem $Work -File | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-2) } | Remove-Item -Force -ErrorAction SilentlyContinue
      continue
    }
    Start-Sleep -Seconds 5
  } catch {
    $fails++
    if ($fails -le 3 -or $fails % 60 -eq 0) { Log ("Server bilan aloqa yo'q: " + $_.Exception.Message) }
    Start-Sleep -Seconds ([Math]::Min(60, 5 * $fails))
  }
}
