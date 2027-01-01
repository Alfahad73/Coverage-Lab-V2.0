param([ValidateSet('Status','Enable','Disable')][string]$Action='Status')
$ErrorActionPreference='Stop'
$root = Split-Path -Parent $PSScriptRoot
$file = Join-Path ([Environment]::GetFolderPath('Startup')) 'Coverage Lab Local Recorder.lnk'
$control = (Resolve-Path -LiteralPath (Join-Path $root 'control.mjs')).Path
$arguments = '"' + $control + '" start'
$exists = Test-Path -LiteralPath $file
if ($Action -eq 'Status') {
    Write-Output ("Coverage Lab login shortcut enabled = " + $exists)
    return
}
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($file)
if ($exists -and $shortcut.Arguments -ne $arguments) { throw "A different shortcut already exists at this location." }
if ($Action -eq 'Enable') {
    $shortcut.TargetPath = (Get-Command node.exe).Source
    $shortcut.Arguments = $arguments
    $shortcut.WorkingDirectory = $root
    $shortcut.WindowStyle = 7
    $shortcut.Save()
} elseif ($exists) {
    Remove-Item -LiteralPath $file
}
