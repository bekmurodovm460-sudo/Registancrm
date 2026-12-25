#Requires -RunAsAdministrator
<#
  install.ps1 qilgan hamma o'zgarishni ortga qaytaradi: ish stoli odatdagidek
  explorer.exe bo'ladi, avtomatik kirish o'chadi, cheklovlar olib tashlanadi.
  "Registan" hisobi va C:\RegistanOS papkasi ham o'chiriladi.
#>
$ErrorActionPreference = 'Stop'

$AppDir = "$env:SystemDrive\RegistanOS"
$WinlogonKey = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
$BackupFile = "$AppDir\original-shell.txt"
$PoliciesSystem = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$PoliciesExplorer = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer'

Write-Host "== Ish stoli tiklanmoqda ==" -ForegroundColor Cyan
$original = if (Test-Path $BackupFile) { Get-Content $BackupFile -Raw } else { 'explorer.exe' }
Set-ItemProperty $WinlogonKey 'Shell' -Value $original.Trim()

Write-Host "== Avtomatik kirish o'chirilmoqda ==" -ForegroundColor Cyan
Set-ItemProperty $WinlogonKey 'AutoAdminLogon' -Value '0'
Remove-ItemProperty $WinlogonKey 'DefaultPassword' -ErrorAction SilentlyContinue

Write-Host "== Cheklovlar olib tashlanmoqda ==" -ForegroundColor Cyan
foreach ($name in 'DisableTaskMgr','DisableLockWorkstation','DisableChangePassword','HideFastUserSwitching','NoLogoff') {
    Remove-ItemProperty $PoliciesSystem $name -ErrorAction SilentlyContinue
}
Remove-ItemProperty $PoliciesExplorer 'NoWinKeys' -ErrorAction SilentlyContinue

Write-Host "== Markazga ulanish agenti o'chirilmoqda ==" -ForegroundColor Cyan
Unregister-ScheduledTask -TaskName 'RegistanOSAgent' -Confirm:$false -ErrorAction SilentlyContinue

Write-Host "== 'Registan' hisobi va fayllar o'chirilmoqda ==" -ForegroundColor Cyan
Remove-LocalUser -Name 'Registan' -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $AppDir -ErrorAction SilentlyContinue

Write-Host "`nTugadi. Kompyuterni qayta ishga tushiring -- Windows odatdagidek ochiladi." -ForegroundColor Green
