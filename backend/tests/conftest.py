import asyncio

import pytest

from app import coingecko, jupiter, main


@pytest.fixture(autouse=True)
def _fresh_shared_state(monkeypatch):
    # The pooled client and in-flight builds are module state; each test gets its own (mock transport, event loop).
    monkeypatch.setattr(main, "_client", None)
    monkeypatch.setattr(main, "_inflight", {})
    # asyncio primitives bind to the event loop that first waits on them; TestClient runs a loop per request.
    monkeypatch.setattr(coingecko, "_sem", asyncio.Semaphore(24))
    monkeypatch.setattr(jupiter, "_sem", asyncio.Semaphore(1))
    monkeypatch.setattr(jupiter, "GAP_S", 0)
    monkeypatch.delenv("JUP_API_KEY", raising=False)  # quotes are off unless a test sets a key
