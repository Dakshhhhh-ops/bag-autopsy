import asyncio

import pytest

from app import coingecko, main


@pytest.fixture(autouse=True)
def _fresh_shared_state(monkeypatch):
    # The pooled client and in-flight builds are module state; each test gets its own (mock transport, event loop).
    monkeypatch.setattr(main, "_client", None)
    monkeypatch.setattr(main, "_inflight", {})
    # asyncio primitives bind to the event loop that first waits on them; TestClient runs a loop per request.
    monkeypatch.setattr(coingecko, "_sem", asyncio.Semaphore(24))
