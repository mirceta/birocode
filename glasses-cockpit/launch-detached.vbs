' Launches the glasses cockpit (serve.mjs, port 5332) detached and hidden, so it survives the
' shell that started it. Resolves its own folder, so it works from any checkout.
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = here
sh.Run "node """ & here & "\serve.mjs""", 0, False
