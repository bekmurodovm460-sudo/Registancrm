' Registan OS Windows shell: this script IS the desktop. Windows runs it
' instead of explorer.exe (see install.ps1), so the user never sees a
' taskbar, Start menu or desktop icons -- only this browser window.
' If Edge crashes or is closed, it is relaunched immediately. If it keeps
' crashing right away (a real problem, not just the user closing it), this
' falls back to the normal Windows desktop on its own, instead of looping
' forever on a blank screen that looks frozen.
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

Sub FallBackToWindows(msg)
    If msg <> "" Then shell.Popup msg, 6, "Registan OS", 48
    shell.Run "explorer.exe", 1, False
    WScript.Quit 1
End Sub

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
    FallBackToWindows "Microsoft Edge topilmadi. Oddiy Windows ochilmoqda."
End If

appDir = shell.ExpandEnvironmentStrings("%SystemDrive%") & "\RegistanOS"
If Not fso.FileExists(appDir & "\index.html") Then
    FallBackToWindows "Registan OS fayllari topilmadi. Oddiy Windows ochilmoqda."
End If

cmd = """" & edge & """ --kiosk ""file:///" & Replace(appDir, "\", "/") & "/index.html"" " & _
      "--kiosk-printing --allow-file-access-from-files " & _
      "--edge-kiosk-type=fullscreen --no-first-run --disable-translate --noerrdialogs --disable-infobars"

fastFailCount = 0
Do
    startedAt = Now
    shell.Run cmd, 1, True   ' wait for Edge to exit, then loop
    If DateDiff("s", startedAt, Now) < 5 Then
        fastFailCount = fastFailCount + 1
    Else
        fastFailCount = 0    ' it ran for a while: that was a normal session, not a crash
    End If
    If fastFailCount >= 3 Then
        FallBackToWindows "Registan OS ketma-ket ishga tushmadi. Oddiy Windows ochilmoqda."
    End If
    WScript.Sleep 800
Loop
