"""Local-only process utilities for the extended teaching labs."""
from contextlib import contextmanager
import json
from pathlib import Path
import subprocess
import sys
import time
from adapters import request_json

ROOT = Path(__file__).resolve().parent


@contextmanager
def service_process(directory, name='business', fault='none'):
    directory = Path(directory)
    ready = directory / (name + '-ready.json')
    if ready.exists():
        ready.unlink()  # This helper owns only its synthetic readiness artifact.
    process = subprocess.Popen([sys.executable, str(ROOT / 'service.py'), '--db', str(directory / (name + '.sqlite')),
                                '--ready-file', str(ready), '--fault', fault], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        for _ in range(250):
            if ready.exists():
                try:
                    endpoint = json.loads(ready.read_text())['url']
                    request_json(endpoint + '/health')
                    break
                except (OSError, ValueError):
                    if process.poll() is not None:
                        raise RuntimeError('service_failed: ' + process.stderr.read().decode())
            if process.poll() is not None:
                raise RuntimeError('service_failed: ' + process.stderr.read().decode())
            time.sleep(.01)
        else:
            raise RuntimeError('service_readiness_timeout')
        yield process, endpoint
    finally:
        if process.poll() is None:
            process.terminate()
        process.wait(timeout=5)
        process.stderr.close()
