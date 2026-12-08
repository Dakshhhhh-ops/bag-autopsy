import os

import httpx

TOKEN_PROGRAMS = {
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA": "spl-token",
    "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb": "token-2022",
}


def rpc_url(network: str) -> str:
    if network == "devnet":
        return os.getenv("DEVNET_RPC_URL", "https://api.devnet.solana.com")
    return os.getenv("RPC_URL", "https://api.mainnet-beta.solana.com")


async def token_accounts(client: httpx.AsyncClient, wallet: str, network: str) -> list[dict]:
    """All SPL and Token-2022 accounts owned by wallet, flattened."""
    out = []
    for program_id, label in TOKEN_PROGRAMS.items():
        r = await client.post(rpc_url(network), json={
            "jsonrpc": "2.0", "id": 1, "method": "getTokenAccountsByOwner",
            "params": [wallet, {"programId": program_id}, {"encoding": "jsonParsed"}],
        })
        r.raise_for_status()
        body = r.json()
        if "error" in body:
            raise RuntimeError(f"RPC error: {body['error']}")
        for acc in body["result"]["value"]:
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
    return out
