@echo off
echo Installing Document Management System dependencies...
echo.
call npm run install-all
if errorlevel 1 (
  echo.
  echo Something went wrong. Check the messages above.
  pause
  exit /b 1
)
echo.
echo Done! Start the system with:  npm run dev
pause
