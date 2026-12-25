' Registan OS Windows shell: this script IS the desktop. Windows runs it
' instead of explorer.exe (see install.ps1), so the user never sees a
' taskbar, Start menu or desktop icons -- only this browser window.
' If Edge crashes or is closed, it is relaunched immediately.
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

edgePaths = Array( _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe", _
    shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\Microsoft\Edge\Application\msedge.exe")

edge = ""
For Each p In edgePaths
    If fso.FileExists(p) Then
        edge = p
        Exit For
    End If
Next

If edge = "" Then
    shell.Popup "Microsoft Edge topilmadi. Registan OS ishga tushmadi.", 0, "Registan OS", 16
    WScript.Quit 1
End If

appDir = shell.ExpandEnvironmentStrings("%SystemDrive%") & "\RegistanOS"
cmd = """" & edge & """ --kiosk ""file:///" & Replace(appDir, "\", "/") & "/index.html"" " & _
      "--kiosk-printing --allow-file-access-from-files " & _
      "--edge-kiosk-type=fullscreen --no-first-run --disable-translate --noerrdialogs --disable-infobars"

Do
    shell.Run cmd, 1, True   ' wait for Edge to exit, then loop
    WScript.Sleep 800
Loop
