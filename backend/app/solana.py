import logging
import os

import httpx

from . import net

log = logging.getLogger("bag-autopsy.rpc")

TOKEN_PROGRAMS = {
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA": "spl-token",
    "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb": "token-2022",
}


def rpc_url(network: str) -> str:
    if network == "devnet":
        return os.getenv("DEVNET_RPC_URL", "https://api.devnet.solana.com")
    return os.getenv("RPC_URL", "https://api.mainnet-beta.solana.com")


async def token_accounts(client: httpx.AsyncClient, wallet: str, network: str) -> tuple[list[dict], list[str]]:
    """(All SPL and Token-2022 accounts owned by wallet, flattened; programs that failed).

    One failed program call keeps the other's accounts; only both failing raises."""
    out, failed = [], []
    for program_id, label in TOKEN_PROGRAMS.items():
        try:
            r = await net.request(client, "POST", rpc_url(network), json={
                "jsonrpc": "2.0", "id": 1, "method": "getTokenAccountsByOwner",
                "params": [wallet, {"programId": program_id}, {"encoding": "jsonParsed"}],
            })
            r.raise_for_status()
            body = r.json()
            if "error" in body:
                raise RuntimeError(f"RPC error: {body['error']}")
            values = body["result"]["value"]
        except (httpx.HTTPError, RuntimeError, ValueError, KeyError) as e:
            log.warning("token accounts call failed", extra={"program": label, "error": repr(e)})
            failed.append(label)
            continue
        for acc in values:
            info = acc["account"]["data"]["parsed"]["info"]
            amt = info["tokenAmount"]
            out.append({
                "mint": info["mint"],
                "token_program": label,
                "token_account": acc["pubkey"],
                "raw_amount": amt["amount"],
                "decimals": amt["decimals"],
                "amount": int(amt["amount"]) / 10 ** amt["decimals"],
                "frozen": info.get("state") == "frozen",
                "lamports": acc["account"]["lamports"],
            })
    if len(failed) == len(TOKEN_PROGRAMS):
        raise RuntimeError("RPC failed for every token program")
    return out, failed
