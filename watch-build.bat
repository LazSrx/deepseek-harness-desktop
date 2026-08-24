@echo off
rem ============================================================
rem  Show live progress of the DSH desktop packaging (npm run dist)
rem  Usage:  watch-build.bat
rem  The packaging logs to dist-build.log; this script tails it
rem  and prints the current stage, refreshing every 2 seconds.
rem ============================================================
echo Watching dist-build.log (Ctrl+C to stop)...
echo.
powershell -NoProfile -Command "$last = 0; while ($true) { $lines = Get-Content 'E:\dsh-desktop\dist-build.log' -ErrorAction SilentlyContinue; if ($lines) { $n = $lines.Count; if ($n -gt $last) { $lines | Select-Object -Skip $last | ForEach-Object { Write-Host $_ }; $last = $n } }; $done = Get-ChildItem 'E:\dsh-desktop\release' -Filter '*.exe' -File -ErrorAction SilentlyContinue; if ($done) { Write-Host ''; Write-Host ('BUILD OUTPUT READY: ' + ($done.Name -join ', ')) -ForegroundColor Green; break }; Start-Sleep -Seconds 2 }"
