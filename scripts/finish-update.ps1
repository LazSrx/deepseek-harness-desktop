# ============================================================================
# finish-update.ps1 — finish the v0.1.0 -> v0.1.1 update rollout:
#   1. sanity-check old vs new build (file counts + big-file hashes)
#   2. build patch-0.1.0-0.1.1.zip (resources\app.asar only) + latest.json
#   3. self-test: extract the patch and compare the asar hash
#   4. upgrade the green-version install in place (replace its app.asar)
#   5. redeploy the updated full zip to the two target locations
# ============================================================================
$ErrorActionPreference = 'Stop'
$OldDir = 'E:\new_ds_desktop\DeepSeek Harness Desktop 0.1.0 (绿色版)'
$NewDir = 'E:\dsh-desktop\build-new-v0.1.1'
$OutDir = 'E:\dsh-desktop\updates'
$NewAsar = Join-Path $NewDir 'resources\app.asar'
$UpdatedZip = 'E:\dsh-desktop\DeepSeek Harness Desktop 0.1.0 (绿色版)-updated.zip'
$Targets = @(
  'E:\new_ds_desktop\DeepSeek Harness Desktop 0.1.0 (绿色版).zip',
  'E:\dsh-desktop\DeepSeek Harness Desktop 0.1.0 (绿色版).zip'
)

function Count-Files([string]$root) {
  $n = 0
  $stack = New-Object System.Collections.Generic.Stack[string]
  $stack.Push($root)
  while ($stack.Count -gt 0) {
    $dir = $stack.Pop()
    foreach ($item in Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue) {
      if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { continue }
      $rel = $item.FullName.Substring($root.Length).TrimStart('\').TrimStart('/')
      if ($rel -eq 'data' -or $rel -like 'data\*' -or $rel -like 'data/*') { continue }
      if ($item.PSIsContainer) { $stack.Push($item.FullName) } else { $n++ }
    }
  }
  return $n
}

Write-Host '== 1. sanity check =='
$oldCount = Count-Files $OldDir
$newCount = Count-Files $NewDir
Write-Host "old app files: $oldCount, new app files: $newCount"
if ($oldCount -ne $newCount) { Write-Host 'WARNING: file counts differ — investigate before shipping!' }
$big = @('DeepSeek Harness Desktop.exe', 'DSHTest.exe', 'resources\dsh-runtime\node\node.exe', 'icudtl.dat', 'resources.pak', 'chrome_200_percent.pak')
foreach ($f in $big) {
  $h1 = (Get-FileHash (Join-Path $OldDir $f) -Algorithm SHA256).Hash
  $h2 = (Get-FileHash (Join-Path $NewDir $f) -Algorithm SHA256).Hash
  if ($h1 -eq $h2) { Write-Host "OK   $f" } else { Write-Host "DIFF $f" }
}

Write-Host '== 2. build patch + manifest =='
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$patchPath = Join-Path $OutDir 'patch-0.1.0-0.1.1.zip'
if (Test-Path $patchPath) { Remove-Item $patchPath -Force }
$zip = [System.IO.Compression.ZipFile]::Open($patchPath, [System.IO.Compression.ZipArchiveMode]::Create)
$entry = $zip.CreateEntry('resources/app.asar', [System.IO.Compression.CompressionLevel]::Optimal)
$es = $entry.Open()
$fs = [System.IO.File]::OpenRead($NewAsar)
$fs.CopyTo($es)
$es.Dispose(); $fs.Dispose()
$zip.Dispose()
$patchHash = (Get-FileHash $patchPath -Algorithm SHA256).Hash.ToLowerInvariant()
$patchSize = (Get-Item $patchPath).Length
$manifest = @{
  version    = '0.1.1'
  releasedAt = (Get-Date).ToUniversalTime().ToString('o')
  notes      = 'Added built-in delta updater: one-click download, verify, auto-restart (Codex/Trae style).'
  patch      = @{ url = 'patch-0.1.0-0.1.1.zip'; size = $patchSize; sha256 = $patchHash }
  removed    = @()
} | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path $OutDir 'latest.json'), $manifest, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "patch: $patchPath ($([math]::Round($patchSize / 1KB, 1)) KB)"

Write-Host '== 3. self-test: extract patch and compare =='
$testDir = Join-Path $OutDir '_test'
if (Test-Path $testDir) { Remove-Item $testDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $testDir | Out-Null
& 'C:\Windows\System32\tar.exe' -xf $patchPath -C $testDir
if ($LASTEXITCODE -ne 0) { throw 'patch extraction failed' }
$extracted = Join-Path $testDir 'resources\app.asar'
$hNew = (Get-FileHash $NewAsar -Algorithm SHA256).Hash
$hExt = (Get-FileHash $extracted -Algorithm SHA256).Hash
if ($hNew -eq $hExt) { Write-Host 'OK: patch extracts to the exact new asar' } else { throw 'patch content mismatch!' }
Remove-Item $testDir -Recurse -Force

Write-Host '== 4. upgrade green-version install in place =='
$greenAsar = Join-Path $OldDir 'resources\app.asar'
Copy-Item $NewAsar $greenAsar -Force
Write-Host "green folder asar updated: $((Get-Item $greenAsar).Length) bytes"

Write-Host '== 5. redeploy updated full zip =='
foreach ($t in $Targets) {
  Copy-Item $UpdatedZip $t -Force
  Write-Host "deployed: $t ($([math]::Round((Get-Item $t).Length / 1MB, 1)) MB)"
}

Write-Host '== done =='
Get-ChildItem $OutDir | Select-Object Name, Length, LastWriteTime | Format-Table -AutoSize
