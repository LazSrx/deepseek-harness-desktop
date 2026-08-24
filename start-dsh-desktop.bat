@echo off
rem ============================================================
rem  DeepSeek Harness Desktop - launcher
rem  Equivalent to:
rem    cd /d E:\dsh-desktop
rem    npm start
rem  Extra args are passed through to electron (e.g. --smoke / --port 4000)
rem ============================================================
cd /d "E:\dsh-desktop"
npm start -- %*
