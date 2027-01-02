[CmdletBinding()]
param(
    [switch]$Publish,
    [switch]$AllowEmpty,
    [switch]$Check,
    [switch]$Pick,
    [string[]]$AddNote,
    [string[]]$RemoveNote,
    [switch]$List
)
$ErrorActionPreference = 'Stop'
$flags = @()
if ($Pick) {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    try {
        $dialog.InitialDirectory = 'D:\notes'
        $dialog.Filter = 'Markdown (*.md)|*.md'
        $dialog.Multiselect = $true
        $dialog.Title = 'Select public notes for Blog'
        if ($dialog.ShowDialog() -ne 'OK') { return }
        $AddNote = @($AddNote) + $dialog.FileNames
    } finally { $dialog.Dispose() }
}
foreach ($file in $AddNote) {
    if ($file) { $flags += '--add=' + (Resolve-Path -LiteralPath $file).Path }
}
foreach ($file in $RemoveNote) {
    $flags += '--remove=' + $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($file)
}
if ($List) { $flags += '--list' }
if ($Publish) { $flags += '--publish' }
if ($AllowEmpty) { $flags += '--allow-empty' }
if ($Check) { $flags += '--check' }
& node (Join-Path $PSScriptRoot 'publish-notes.mjs') @flags
if ($LASTEXITCODE -ne 0) { throw 'Notes build or publication failed. See the message above.' }
