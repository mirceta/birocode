' Starts the desk mirror with no window, detached from whoever launched it.
Set sh = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.Run """" & dir & "\bin\run\DeskMirror.exe""", 0, False
