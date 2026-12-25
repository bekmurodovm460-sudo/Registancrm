<#
  Registan OS (Windows) -- xavfsiz, oddiy o'rnatish.

  Bu administrator huquqi, Windows qobig'ini (explorer.exe) almashtirish yoki
  reestr orqali avtomatik kirishni talab qilmaydi. Shunchaki: Registan OS
  foydalanuvchi tizimga kirganda avtomatik, to'liq ekranda ochiladigan qilib
  sozlanadi (Startup papkasi orqali). Windows odatdagidek ishlayveradi --
  qotib qolish xavfi yo'q.

  Ortga qaytarish: uninstall-simple.ps1
#>
$ErrorActionPreference = 'Stop'

$AppDir = "$env:LOCALAPPDATA\RegistanOS"
$StartupDir = [Environment]::GetFolderPath('Startup')
$ShortcutPath = "$StartupDir\Registan OS.lnk"

Write-Host "== 1/3: Registan OS fayllari ko'chirilmoqda ($AppDir) ==" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
Copy-Item "$PSScriptRoot\..\desktop\index.html" -Destination $AppDir -Force
Copy-Item "$PSScriptRoot\registan-kiosk.bat" -Destination $AppDir -Force
Copy-Item "$PSScriptRoot\agent.ps1" -Destination $AppDir -Force

Write-Host "== 2/3: Tizimga kirganda avtomatik ochilishi sozlanmoqda ==" -ForegroundColor Cyan
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($ShortcutPath)
$shortcut.TargetPath = "$AppDir\registan-kiosk.bat"
$shortcut.WorkingDirectory = $AppDir
$shortcut.WindowStyle = 7  # minimized console window behind Edge
$shortcut.Save()

Write-Host "== 3/3: Markazga ulanish agenti (CRM nazorati) yoqilmoqda ==" -ForegroundColor Cyan
$taskAction = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-WindowStyle Hidden -ExecutionPolicy Bypass -File `"$AppDir\agent.ps1`""
$taskTrigger = New-ScheduledTaskTrigger -AtLogOn
$taskSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 0)
Register-ScheduledTask -TaskName 'RegistanOSAgent' -Action $taskAction -Trigger $taskTrigger `
    -Settings $taskSettings -Force | Out-Null

$code = Read-Host "`nCRM'dan ('📱💻 Qurilmalar' bo'limi, '➕ Kompyuter qo'shish') olingan ULASH KODINI kiriting"
& powershell.exe -ExecutionPolicy Bypass -File "$AppDir\agent.ps1" -EnrollCode $code

Write-Host "`nTayyor. Tizimdan chiqib qayta kiring (yoki kompyuterni qayta ishga tushiring) --" -ForegroundColor Green
Write-Host "Registan OS avtomatik, to'liq ekranda ochiladi." -ForegroundColor Green
Write-Host "Ortga qaytarish: uninstall-simple.ps1 ni ishga tushiring." -ForegroundColor Green
