import os
import sys
import uvicorn

# Under Windows --noconsole, sys.stdout/sys.stderr are None, which crashes uvicorn's logging formatter.
# Log to wvm-backend.log in the working directory (or %TEMP% fallback if $INSTDIR is read-only) so
# startup/DB/network errors are always diagnosable.
def _open_log_stream():
    candidates = [
        os.path.join(os.getcwd(), "wvm-backend.log"),
        os.path.join(os.environ.get("TEMP", os.getcwd()), "wvm-backend.log"),
    ]
    for path in candidates:
        try:
            return open(path, "a", encoding="utf-8", buffering=1)
        except OSError:
            continue
    return open(os.devnull, "w", encoding="utf-8")


if sys.stdout is None or sys.stderr is None:
    _log_fh = _open_log_stream()
    if sys.stdout is None:
        sys.stdout = _log_fh
    if sys.stderr is None:
        sys.stderr = _log_fh

# Ensure PyInstaller frozen app resolves `app.*` cleanly
if getattr(sys, "frozen", False):
    base_dir = getattr(sys, "_MEIPASS", os.path.dirname(sys.executable))
    if base_dir not in sys.path:
        sys.path.insert(0, base_dir)

from app.config import HOST, PORT
from app.main import app


if __name__ == "__main__":
    uvicorn.run(app, host=HOST, port=PORT, log_level="info", use_colors=False)
