import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

os.environ.setdefault("PRISMA_BINARY_CACHE_DIR", str(ROOT_DIR / ".prisma-cache"))

from backend.authentication.binding_authentication import app

__all__ = ["app"]
