#Requires -RunAsAdministrator
<#
  Registan OS (Windows) o'rnatuvchisi.

  Nima qiladi: shu kompyuterda Windows'ning oddiy ish stoli (explorer.exe)
  o'rniga Registan OS'ni qo'yadi, va unga avtomatik kiradigan alohida
  "Registan" hisobini yaratadi. Natijada kompyuter yoqilganda to'g'ridan
  to'g'ri Registan OS ochiladi -- Taskbar, Start menyu, ish stoli umuman
  ko'rinmaydi.

  MUHIM: bu butun kompyuterga ta'sir qiladi (har qanday hisobga explorer.exe
  o'rniga shu ochiladi). Faqat shu maqsadga ajratilgan (sinov) kompyuterda
  ishlating -- shaxsiy, ko'p kishi ishlatadigan kompyuterda emas.

  Ortga qaytarish uchun: uninstall.ps1 ni ishga tushiring.
#>
$ErrorActionPreference = 'Stop'

$AppDir = "$env:SystemDrive\RegistanOS"
$WinlogonKey = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
$BackupFile = "$AppDir\original-shell.txt"
$PoliciesSystem = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$PoliciesExplorer = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer'

$edgeFound = (Test-Path "$env:ProgramFiles(x86)\Microsoft\Edge\Application\msedge.exe") -or
             (Test-Path "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")
if (-not $edgeFound) {
    Write-Host "Microsoft Edge topilmadi. Avval uni o'rnating, keyin qayta urinib ko'ring." -ForegroundColor Red
    exit 1
}

Write-Host "== 1/6: Registan OS fayllari ko'chirilmoqda ($AppDir) ==" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
Copy-Item "$PSScriptRoot\..\desktop\index.html" -Destination $AppDir -Force
Copy-Item "$PSScriptRoot\registan-shell.vbs" -Destination $AppDir -Force
Copy-Item "$PSScriptRoot\agent.ps1" -Destination $AppDir -Force

Write-Host "== 2/6: 'Registan' hisobi tayyorlanmoqda ==" -ForegroundColor Cyan
$existing = Get-LocalUser -Name 'Registan' -ErrorAction SilentlyContinue
if ($existing) {
    $password = Read-Host "Registan hisobi uchun parol" -AsSecureString
} else {
    $plain = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 14 | ForEach-Object { [char]$_ })
    $password = ConvertTo-SecureString $plain -AsPlainText -Force
    New-LocalUser -Name 'Registan' -Password $password -PasswordNeverExpires -UserMayNotChangePassword | Out-Null
    Add-LocalGroupMember -Group 'Users' -Member 'Registan' -ErrorAction SilentlyContinue
    Write-Host "Yaratilgan parol (buni saqlab qo'ying, qayta ko'rsatilmaydi): $plain" -ForegroundColor Yellow
}
# Agent (runs as the Registan account) needs to write its own state/status files here.
icacls $AppDir /grant 'Registan:(OI)(CI)M' | Out-Null
$plainForLogon = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password))

Write-Host "== 3/6: Avtomatik kirish sozlanmoqda ==" -ForegroundColor Cyan
Set-ItemProperty $WinlogonKey 'AutoAdminLogon' -Value '1'
Set-ItemProperty $WinlogonKey 'DefaultUserName' -Value 'Registan'
Set-ItemProperty $WinlogonKey 'DefaultPassword' -Value $plainForLogon
Set-ItemProperty $WinlogonKey 'DefaultDomainName' -Value $env:COMPUTERNAME

Write-Host "== 4/6: Ish stoli Registan OS bilan almashtirilmoqda ==" -ForegroundColor Cyan
$current = (Get-ItemProperty $WinlogonKey -Name Shell -ErrorAction SilentlyContinue).Shell
if (-not (Test-Path $BackupFile)) {
    if (-not $current) { $current = 'explorer.exe' }
    Set-Content -Path $BackupFile -Value $current
}
Set-ItemProperty $WinlogonKey 'Shell' -Value "wscript.exe `"$AppDir\registan-shell.vbs`""

Write-Host "== 5/6: Chiqish yo'llari cheklanmoqda ==" -ForegroundColor Cyan
New-Item -Path $PoliciesSystem -Force | Out-Null
New-Item -Path $PoliciesExplorer -Force | Out-Null
Set-ItemProperty $PoliciesSystem 'DisableTaskMgr' -Value 1 -Type DWord
Set-ItemProperty $PoliciesSystem 'DisableLockWorkstation' -Value 1 -Type DWord
Set-ItemProperty $PoliciesSystem 'DisableChangePassword' -Value 1 -Type DWord
Set-ItemProperty $PoliciesSystem 'HideFastUserSwitching' -Value 1 -Type DWord
Set-ItemProperty $PoliciesSystem 'NoLogoff' -Value 1 -Type DWord
Set-ItemProperty $PoliciesExplorer 'NoWinKeys' -Value 1 -Type DWord

Write-Host "== 6/6: Markazga ulanish agenti (CRM nazorati) yoqilmoqda ==" -ForegroundColor Cyan
$taskAction = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-WindowStyle Hidden -ExecutionPolicy Bypass -File `"$AppDir\agent.ps1`""
$taskTrigger = New-ScheduledTaskTrigger -AtLogOn -User 'Registan'
$taskSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 0)
Register-ScheduledTask -TaskName 'RegistanOSAgent' -Action $taskAction -Trigger $taskTrigger `
    -Settings $taskSettings -RunLevel Limited -User 'Registan' -Force | Out-Null

$code = Read-Host "`nCRM'dan ('📱💻 Qurilmalar' bo'limi, '➕ Kompyuter qo'shish') olingan ULASH KODINI kiriting"
& powershell.exe -ExecutionPolicy Bypass -File "$AppDir\agent.ps1" -EnrollCode $code

Write-Host "`nO'rnatish tugadi. Kompyuterni qayta ishga tushiring -- Registan OS avtomatik ochiladi." -ForegroundColor Green
Write-Host "Ortga qaytarish kerak bo'lsa: uninstall.ps1 ni (administrator sifatida) ishga tushiring." -ForegroundColor Green
Write-Host "Favqulodda holatda: Xavfsiz rejimda (Safe Mode) kirib, shu papkadagi uninstall.ps1'ni ishga tushirish mumkin." -ForegroundColor DarkYellow
