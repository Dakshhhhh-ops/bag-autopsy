"""Verdict rules for one token position.

Rules run top to bottom and the first one that decides wins. Every rule that
fires adds a plain-English reason, so the app can show *why*.

Safety rule: a token is only ever BURN on a positive dead signal (indexed by
CoinGecko with a pool reserve under $50) or an empty account. Missing data is
never treated as dead; it becomes REVIEW.
"""

DEAD_RESERVE_USD = 50.0
SELLABLE_RESERVE_USD = 1000.0

# Well-known majors by mint: always KEEP, never suggested for sale or burn.
MAJOR_MINTS = {
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v": "USDC",
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB": "USDT",
    "So11111111111111111111111111111111111111112": "Wrapped SOL",
    "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So": "mSOL",
    "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn": "JitoSOL",
    "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1": "bSOL",
    "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN": "JUP",
    "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263": "BONK",
    "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm": "WIF",
    "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL": "JTO",
    "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3": "PYTH",
    "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": "RAY",
    "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3": "SKR",
    "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": "PYUSD",
    "7vfCXTUXx5WJV5JADk17DBJ4ksgau7utNKj4b963voxs": "WETH (Wormhole)",
    "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij": "cbBTC",
}


def is_major(mint: str) -> bool:
    return mint in MAJOR_MINTS


def decide(
    *,
    mint: str,
    raw_amount: str,
    frozen: bool,
    market_checked: bool,
    indexed: bool,
    reserve_usd: float | None,
    unrealized_pnl_usd: float | None,
    value_uncapped_usd: float | None = None,
) -> tuple[str, list[str]]:
    """Return (verdict, reasons) for one position.

    market_checked: CoinGecko actually answered for this mint. False means the
    lookup failed or no key is set, so "not indexed" cannot be concluded.
    """
    if frozen:
        # A frozen account can be neither transferred, burned nor closed.
        return "REVIEW", ["Frozen by issuer"]

    if int(raw_amount) == 0:
        return "BURN", ["Empty account: close it to reclaim its rent deposit"]

    # Majors are protected before any market check: missing or odd data must never burn USDC.
    if is_major(mint):
        return "KEEP", [f"Major token ({MAJOR_MINTS[mint]})"]

    if not market_checked:
        return "REVIEW", ["Market data unavailable right now, so no call is made"]

    if not indexed:
        return "REVIEW", ["Not indexed by CoinGecko; unknown tokens are never auto-burned"]

    if reserve_usd is not None and reserve_usd < DEAD_RESERVE_USD:
        return "BURN", [f"Pool reserve is ${reserve_usd:,.2f}, under ${DEAD_RESERVE_USD:.0f}: no real market left"]

    if unrealized_pnl_usd is None:
        return "REVIEW", ["Cost basis unknown, so profit or loss cannot be judged"]

    if unrealized_pnl_usd >= 0.01:
        return "KEEP", [f"In profit by ${unrealized_pnl_usd:,.2f}"]
    if unrealized_pnl_usd > -0.01:
        # A loss that rounds to $0.00 is not a reason to sell.
        return "KEEP", ["About break-even"]

    if reserve_usd is not None and reserve_usd >= SELLABLE_RESERVE_USD:
        if value_uncapped_usd is not None and value_uncapped_usd > reserve_usd / 2:
            depth = f"Pool reserve ${reserve_usd:,.0f} is thin next to this bag: check the price impact before selling"
        else:
            depth = f"Pool reserve ${reserve_usd:,.0f} is deep enough to exit"
        return "SELL", [f"At a loss of ${-unrealized_pnl_usd:,.2f}", depth]

    return "REVIEW", [f"At a loss of ${-unrealized_pnl_usd:,.2f} but the pool is too thin to sell cleanly"]
