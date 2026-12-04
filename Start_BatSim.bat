@echo off
setlocal
title BatSim - Local Website
echo.
echo   BatSim - Local Website
echo   ----------------------
pushd "%~dp0" || (
    echo   Could not open the BatSim project folder.
    pause
    exit /b 1
)

set "BATSIM_PYTHON="
python -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>&1
if not errorlevel 1 set "BATSIM_PYTHON=python"
if not defined BATSIM_PYTHON (
    py -3 -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>&1
    if not errorlevel 1 set "BATSIM_PYTHON=py -3"
)
if not defined BATSIM_PYTHON (
    echo   Python 3.8 or newer was not found. Install Python and make
    echo   either the python or py command available, then try again.
    popd
    pause
    exit /b 1
)

%BATSIM_PYTHON% -c "import sys; from pathlib import Path; source = Path(sys.argv[1]).read_text(encoding='utf-8'); exec(compile(source.split('\n:PYTHON_SOURCE\n', 1)[1], sys.argv[1], 'exec'))" "%~f0"
set "BATSIM_EXIT=%ERRORLEVEL%"
popd
if not "%BATSIM_EXIT%"=="0" pause
exit /b %BATSIM_EXIT%

:PYTHON_SOURCE
from http.client import HTTPConnection, HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import monotonic, sleep
import sys
import webbrowser

HOST = "127.0.0.1"
PORT = 8000


class BatSimServer(ThreadingHTTPServer):
    # On Windows, SO_REUSEADDR can silently share an occupied listening port.
    allow_reuse_address = False


class BatSimHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def url_for(port):
    return f"http://{HOST}:{port}/"


def serves_batsim(port, index):
    connection = HTTPConnection(HOST, port, timeout=0.5)
    try:
        connection.request("GET", "/")
        with connection.getresponse() as response:
            return response.status == 200 and response.read(len(index) + 1) == index
    except (OSError, HTTPException):
        return False
    finally:
        connection.close()


def open_browser(url):
    try:
        if webbrowser.open(url):
            return
    except (OSError, webbrowser.Error):
        pass
    print("  Could not open the browser automatically. Open the URL above.", flush=True)


def announce_when_ready(server, index):
    url = url_for(server.server_port)
    deadline = monotonic() + 8
    while monotonic() < deadline:
        if serves_batsim(server.server_port, index):
            print(f"  Status: Server ready\n  Website: {url}", flush=True)
            print("  Press Ctrl+C or close this window to stop the server.", flush=True)
            open_browser(url)
            return
        sleep(0.1)
    print(f"  Server readiness check timed out at {url}", flush=True)
    print("  Check that index.html is readable, then restart BatSim.", flush=True)
    server.shutdown()


def main():
    try:
        index = Path("index.html").read_bytes()
    except OSError as error:
        print(f"  Could not read the project's index.html: {error}")
        return 1

    preferred_url = url_for(PORT)
    print(f"  Status: Checking {preferred_url}", flush=True)
    if serves_batsim(PORT, index):
        print(f"  Status: BatSim is already running\n  Website: {preferred_url}", flush=True)
        print("  Stop the server from its original command prompt.", flush=True)
        open_browser(preferred_url)
        if sys.stdin and sys.stdin.isatty():
            try:
                input("  Press Enter to close this launcher.")
            except EOFError:
                pass  # Some terminal hosts report a TTY with closed input.
        return 0

    try:
        try:
            server = BatSimServer((HOST, PORT), BatSimHandler)
        except OSError as error:
            # Windows can report an exclusive bind as access denied.
            if getattr(error, "winerror", None) not in (10013, 10048) and error.errno not in (13, 98, 10013, 10048):
                raise
            print(f"  Port {PORT} is unavailable. Selecting a free port.", flush=True)
            server = BatSimServer((HOST, 0), BatSimHandler)

        with server:
            Thread(target=announce_when_ready, args=(server, index), daemon=True).start()
            server.serve_forever()
            return 1  # The readiness check stopped the server.
    except OSError as error:
        print(f"  Could not start the local server: {error}", flush=True)
        return 1


try:
    sys.exit(main())
except KeyboardInterrupt:
    print("\n  BatSim launcher stopped.", flush=True)
