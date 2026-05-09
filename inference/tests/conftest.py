"""Inference test setup.

Adds the inference root to sys.path so `core.*` imports resolve regardless of
where pytest is invoked from.
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
