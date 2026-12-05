@echo off
rem ====================================================================
rem  subir_github.bat - sube el paquete Mika-Utilidades a GitHub
rem
rem  Uso:
rem    subir_github.bat [--no-pause] [--dry-run] ["mensaje de commit"]
rem
rem  Sin mensaje pide uno por pantalla; si lo dejas vacio, arma uno
rem  automatico con la fecha y la hora. --dry-run solo muestra que
rem  cambiaria, sin crear commit ni subir nada.
rem ====================================================================
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

set "NOPAUSE="
set "DRY="

:parse_args
if /i "%~1"=="--no-pause" (
    set "NOPAUSE=1"
    shift
    goto :parse_args
)
if /i "%~1"=="--dry-run" (
    set "DRY=1"
    shift
    goto :parse_args
)
if /i "%~1"=="--help" goto :usage
if /i "%~1"=="/?" goto :usage
if /i "%~1"=="-h" goto :usage
set "MSG=%~1"

echo ==========================================
echo   Mika-Utilidades - subir a GitHub
echo ==========================================
echo.

where git >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Git no esta instalado o no esta en el PATH.
    goto :fail
)

git rev-parse --is-inside-work-tree >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Esta carpeta no es un repositorio git.
    goto :fail
)

git remote get-url origin >nul 2>nul
if errorlevel 1 (
    echo [ERROR] No hay un remoto llamado "origin".
    echo         Configuralo con: git remote add origin ^<url^>
    goto :fail
)

for /f "delims=" %%b in ('git rev-parse --abbrev-ref HEAD') do set "BRANCH=%%b"
if "!BRANCH!"=="HEAD" (
    echo [ERROR] La copia esta en detached HEAD.
    echo         Cambia a una rama, por ejemplo: git switch main
    goto :fail
)

for /f "delims=" %%u in ('git remote get-url origin') do set "REMOTE=%%u"
echo Rama:   !BRANCH!
echo Remoto: !REMOTE!
echo.
git status --short
echo.

if not defined MSG (
    set /p "MSG=Mensaje del commit (Enter = automatico): "
)
if not defined MSG (
    set "MSG=Actualizacion automatica %DATE% %TIME%"
)

if defined DRY (
    echo [dry-run] No se crea commit ni se sube nada.
    echo [dry-run] Arriba esta el estado actual del repositorio.
    goto :ok
)

echo [1/3] Preparando cambios...
git add -A
if errorlevel 1 (
    echo [ERROR] Fallo "git add".
    goto :fail
)

git diff --cached --quiet
if not errorlevel 1 (
    echo No hay cambios nuevos para subir.
    echo.
    echo Si solo quieres subir commits ya hechos: git push origin !BRANCH!
    goto :ok
)

echo [2/3] Creando commit: "!MSG!"
git commit -m "!MSG!"
if errorlevel 1 (
    echo [ERROR] No se pudo crear el commit.
    goto :fail
)

echo [3/3] Subiendo a origin/!BRANCH!...
git push origin "!BRANCH!"
if errorlevel 1 (
    echo.
    echo [ERROR] No se pudo subir.
    echo         Si el remoto tiene cambios nuevos, traelos con:
    echo             git pull --rebase origin !BRANCH!
    goto :fail
)

for /f "delims=" %%h in ('git rev-parse --short HEAD') do set "HASH=%%h"
echo.
echo Listo. Paquete subido a GitHub.
echo Repo:   !REMOTE!
echo Commit: !HASH!
goto :ok

:usage
echo Uso: subir_github.bat [--no-pause] [--dry-run] ["mensaje de commit"]
echo.
echo   --no-pause   No espera a que se presione una tecla al terminar.
echo   --dry-run    Muestra el estado y sale sin crear commit ni subir.
echo   "mensaje"    Mensaje del commit. Sin mensaje se pide por pantalla.
set "EXITCODE=0"
goto :done

:ok
set "EXITCODE=0"
goto :done

:fail
set "EXITCODE=1"

:done
echo.
if not defined NOPAUSE pause
endlocal & exit /b %EXITCODE%
