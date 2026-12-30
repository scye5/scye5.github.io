[CmdletBinding()]
param(
    [switch]$Publish,
    [switch]$AllowEmpty,
    [switch]$Check
)
$ErrorActionPreference = 'Stop'
$flags = @()
if ($Publish) { $flags += '--publish' }
if ($AllowEmpty) { $flags += '--allow-empty' }
if ($Check) { $flags += '--check' }
& node (Join-Path $PSScriptRoot 'publish-notes.mjs') @flags
if ($LASTEXITCODE -ne 0) { throw 'Notes build or publication failed. See the message above.' }
