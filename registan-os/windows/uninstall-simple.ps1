<#
  install-simple.ps1 qilgan hamma narsani ortga qaytaradi.
#>
$ErrorActionPreference = 'Stop'

$AppDir = "$env:LOCALAPPDATA\RegistanOS"
$StartupDir = [Environment]::GetFolderPath('Startup')
$ShortcutPath = "$StartupDir\Registan OS.lnk"

Write-Host "== Avtomatik ochilish o'chirilmoqda ==" -ForegroundColor Cyan
Remove-Item $ShortcutPath -Force -ErrorAction SilentlyContinue

Write-Host "== Markazga ulanish agenti o'chirilmoqda ==" -ForegroundColor Cyan
Unregister-ScheduledTask -TaskName 'RegistanOSAgent' -Confirm:$false -ErrorAction SilentlyContinue

Write-Host "== Fayllar o'chirilmoqda ==" -ForegroundColor Cyan
Remove-Item -Recurse -Force $AppDir -ErrorAction SilentlyContinue

Write-Host "`nTugadi. Registan OS endi avtomatik ochilmaydi." -ForegroundColor Green
