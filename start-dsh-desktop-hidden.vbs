' ============================================================
'  DeepSeek Harness Desktop - hidden console launcher
'  Used by the desktop shortcut: runs start-dsh-desktop.bat
'  with window style 0 (hidden), so no black console window
'  appears when the app starts.
' ============================================================
Set sh = CreateObject("WScript.Shell")
sh.Run """E:\dsh-desktop\start-dsh-desktop.bat""", 0, False
