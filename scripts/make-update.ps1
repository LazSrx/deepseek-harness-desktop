# ============================================================================
# make-update.ps1 — build a delta update package for the dsh-desktop shell.
#
# Produces, in <OutDir>:
#   latest.json                    version manifest consumed by the client
#   patch-<OldVersion>-<NewVersion>.zip   only the changed/new app files
#
# The `data\` subtree (user data: dsh-home, caches, temp) and reparse points
# (junctions/symlinks) are NEVER part of a patch — updates only touch app
# files, and junction loops cannot hang the walker.
#
# Usage:
#   pwsh -File make-update.ps1 -OldDir <prev-install-or-build> `
#        -NewDir <new-build-dir> -OldVersion 0.1.0 -NewVersion 0.1.1 `
#        -Notes "update notes" -OutDir <feed-folder>
# ============================================================================
param(
  [Parameter(Mandatory = $true)][string]$OldDir,
  [Parameter(Mandatory = $true)][string]$NewDir,
  [Parameter(Mandatory = $true)][string]$OldVersion,
  [Parameter(Mandatory = $true)][string]$NewVersion,
  [string]$Notes = '',
  [Parameter(Mandatory = $true)][string]$OutDir
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function IsDataRel([string]$rel) {
  return $rel -eq 'data' -or $rel -like 'data\*' -or $rel -like 'data/*'
}

function Get-FileIndex([string]$root) {
  $map = @{}
  $stack = New-Object System.Collections.Generic.Stack[string]
  $stack.Push($root)
  while ($stack.Count -gt 0) {
    $dir = $stack.Pop()
    foreach ($item in Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue) {
      if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { continue }
      $rel = $item.FullName.Substring($root.Length).TrimStart('\').TrimStart('/')
      if (IsDataRel $rel) { continue }
      if ($item.PSIsContainer) {
        $stack.Push($item.FullName)
      } else {
        $map[$rel] = @{ Hash = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant(); Size = $item.Length }
      }
    }
  }
  return $map
}

Write-Host "indexing old build ($OldDir) ..."
$old = Get-FileIndex $OldDir
Write-Host "old files: $($old.Count)"
Write-Host "indexing new build ($NewDir) ..."
$new = Get-FileIndex $NewDir
Write-Host "new files: $($new.Count)"

$changed = @()
$removed = @()
foreach ($rel in $new.Keys) {
  if (-not $old.ContainsKey($rel)) { $changed += $rel }
  elseif ($old[$rel].Hash -ne $new[$rel].Hash) { $changed += $rel }
}
foreach ($rel in $old.Keys) { if (-not $new.ContainsKey($rel)) { $removed += $rel } }

Write-Host "changed/new: $($changed.Count) files, removed: $($removed.Count) files"

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$patchName = "patch-$OldVersion-$NewVersion.zip"
$patchPath = Join-Path $OutDir $patchName
if (Test-Path $patchPath) { Remove-Item $patchPath -Force }

$zip = [System.IO.Compression.ZipFile]::Open($patchPath, [System.IO.Compression.ZipArchiveMode]::Create)
foreach ($rel in $changed) {
  $entry = $zip.CreateEntry($rel.Replace('\', '/'), [System.IO.Compression.CompressionLevel]::Optimal)
  $es = $entry.Open()
  $fs = [System.IO.File]::OpenRead((Join-Path $NewDir $rel))
  $fs.CopyTo($es)
  $es.Dispose(); $fs.Dispose()
}
$zip.Dispose()

$patchHash = (Get-FileHash -LiteralPath $patchPath -Algorithm SHA256).Hash.ToLowerInvariant()
$patchSize = (Get-Item -LiteralPath $patchPath).Length

$manifest = @{
  version    = $NewVersion
  releasedAt = (Get-Date).ToUniversalTime().ToString('o')
  notes      = $Notes
  patch      = @{ url = $patchName; size = $patchSize; sha256 = $patchHash }
  removed    = @($removed)
} | ConvertTo-Json -Depth 5

[System.IO.File]::WriteAllText(
  (Join-Path $OutDir 'latest.json'),
  $manifest,
  (New-Object System.Text.UTF8Encoding($false))
)

Write-Host "patch: $patchPath ($([math]::Round($patchSize / 1KB, 1)) KB, $($changed.Count) files)"
Write-Host "manifest: $(Join-Path $OutDir 'latest.json')"
Write-Host "feed ready. Point the client's updateFeed at: $OutDir"
