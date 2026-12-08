@echo off
title LifeLink Blood - Dev Server
cd /d "%~dp0"
echo Starting LifeLink Blood (Backend API + React Web App)...
echo Once started, open http://localhost:5173 in your browser.
echo Keep this window open while using the app. Press Ctrl+C to stop.
npm.cmd run dev
pause
