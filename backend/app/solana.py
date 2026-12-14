import asyncio
import logging
import os

import httpx

from . import net

log = logging.getLogger("bag-autopsy.rpc")

PUBLIC_MAINNET = "https://api.mainnet-beta.solana.com"
TOKEN_PROGRAMS = {
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA": "spl-token",
    "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb": "token-2022",
}


def rpc_url(network: str) -> str:
    if network == "devnet":
        return os.getenv("DEVNET_RPC_URL", "https://api.devnet.solana.com")
    return os.getenv("RPC_URL", PUBLIC_MAINNET)


def fallback_url(network: str) -> str | None:
    """A second mainnet RPC, tried once when the primary fails; None when it would be the same URL."""
    if network != "mainnet":
        return None
    url = os.getenv("RPC_FALLBACK_URL", PUBLIC_MAINNET).strip()
    return url if url and url != rpc_url(network) else None


async def token_accounts(client: httpx.AsyncClient, wallet: str, network: str) -> tuple[list[dict], list[str]]:
    """(All SPL and Token-2022 accounts owned by wallet, flattened; warnings for anything skipped).

    One failed program call or unparseable account keeps the rest; only every call failing raises."""
    results = await asyncio.gather(*(_program(client, wallet, network, pid, label)
                                     for pid, label in TOKEN_PROGRAMS.items()))  # both programs at once, order kept
    out, warnings = [], []
    for accounts, warns in results:
        out += accounts or []
        warnings += warns
    if all(accounts is None for accounts, _ in results):
        raise RuntimeError("RPC failed for every token program")
    return out, warnings


async def _program(client: httpx.AsyncClient, wallet: str, network: str, program_id: str,
                   label: str) -> tuple[list[dict] | None, list[str]]:
    """(accounts, warnings) for one token program; accounts is None if the call failed."""
    values = None
    for i, url in enumerate(u for u in (rpc_url(network), fallback_url(network)) if u):
        if i:
            log.warning("rpc fallback used", extra={"program": label})
        try:
            r = await net.request(client, "POST", url, json={
                "jsonrpc": "2.0", "id": 1, "method": "getTokenAccountsByOwner",
                "params": [wallet, {"programId": program_id}, {"encoding": "jsonParsed"}],
            })
            r.raise_for_status()
            body = r.json()
            if "error" in body:
                raise RuntimeError(f"RPC error: {body['error']}")
            values = body["result"]["value"]
            break
        except (httpx.HTTPError, RuntimeError, ValueError, KeyError, TypeError) as e:
            log.warning("token accounts call failed", extra={"program": label, "error": net.redact(repr(e))})
    if values is None:
        return None, [f"Could not read {label} accounts from Solana RPC; they are missing from this report."]
    out, bad = [], 0
    for acc in values:
        try:
            out.append(_account(acc, label, wallet))
        except (KeyError, TypeError, ValueError):  # e.g. base64 data instead of jsonParsed
            bad += 1
    if bad:
        log.warning("unparsed token accounts skipped", extra={"program": label, "count": bad})
        return out, [f"{bad} {label} accounts could not be read and are missing from this report."]
    return out, []


def _account(acc: dict, label: str, wallet: str) -> dict:
    info = acc["account"]["data"]["parsed"]["info"]
    amt = info["tokenAmount"]
    return {
        "mint": info["mint"],
        "token_program": label,
        "token_account": acc["pubkey"],
        "raw_amount": amt["amount"],
        "decimals": amt["decimals"],
        "amount": int(amt["amount"]) / 10 ** amt["decimals"],
        "frozen": info.get("state") == "frozen",
        "lamports": acc["account"]["lamports"],
        "is_native": bool(info.get("isNative")),
        "close_blocked_reason": close_blocked_reason(info, wallet),
    }


def close_blocked_reason(info: dict, wallet: str) -> str | None:
    """Why the wallet could not close this account even when empty, or None."""
    close_auth = info.get("closeAuthority")
    if close_auth and close_auth != wallet:
        return "Close authority belongs to another account"
    for ext in info.get("extensions") or []:
        name, state = ext.get("extension"), ext.get("state") or {}
        if name == "transferFeeAmount" and int(state.get("withheldAmount") or 0) > 0:
            return "Withheld transfer fees must be harvested before closing"
        if name == "confidentialTransferAccount":
            return "Confidential transfer account: balances must be emptied and the extension cleared first"
    return None
