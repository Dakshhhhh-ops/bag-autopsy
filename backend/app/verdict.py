"""Verdict rules for one token position.

Rules run top to bottom and the first one that decides wins. Every rule that
fires adds a plain-English reason, so the app can show *why*.

Safety rule: a token is only ever BURN on an empty account or a positive dead
signal (indexed, pool reserve under $50, bag worth under $1, no CoinGecko coin
listing, not stable-like). Missing data is never treated as dead; it becomes
REVIEW.
"""
from datetime import datetime, timezone

DEAD_RESERVE_USD = 50.0
DEAD_VALUE_USD = 1.0
CLEAN_IMPACT_PCT = 10.0
RUG_RESERVE_USD = 1000.0
STALE_DAYS = 7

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


def exit_math(v: float | None, reserve: float | None) -> tuple[float | None, float | None]:
    """(exit_value, impact_pct) for selling a bag worth v at spot into a pool holding reserve.

    shortcut: assumes a 50/50 constant-product pool (quote side = R/2); CLMM depth differs. This is now only
    the fallback: with JUP_API_KEY set, the top rows use a real Jupiter quote (positions.build).
    """
    if v is None or reserve is None:
        return v, None
    quote = max(reserve, 0.0) / 2
    if v + quote <= 0:
        return 0.0, None
    return quote * v / (v + quote), v / (v + quote) * 100


def parse_ts(ts) -> datetime | None:
    """A unix-seconds or ISO timestamp as an aware UTC datetime; None when missing or unreadable."""
    try:
        if isinstance(ts, str) and not ts.replace(".", "", 1).isdigit():
            d = datetime.fromisoformat(ts.replace("Z", "+00:00"))
            return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
        return datetime.fromtimestamp(float(ts), timezone.utc)
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def days_since(ts) -> float | None:
    d = parse_ts(ts)
    return None if d is None else max((datetime.now(timezone.utc) - d).total_seconds(), 0.0) / 86400


def health(*, v: float | None, reserve: float | None, impact_pct: float | None, volume_24h: float | None,
           days_since_trade: float | None, info: dict | None) -> tuple[str, list[str]]:
    """(exit_ok | thin_exit | likely_rug | unknown, rug signals). Missing input means unknown, never worse."""
    info = info or {}
    gt = info.get("gt_score")
    try:
        gt = None if gt is None else float(gt)
    except (TypeError, ValueError):
        gt = None
    signals = []
    if info.get("is_honeypot") == "yes":
        signals.append("CoinGecko flags it as a honeypot" + (f" (GT score {gt:.0f})" if gt is not None else ""))
    if reserve is not None and reserve < RUG_RESERVE_USD:
        if days_since_trade is not None and days_since_trade > STALE_DAYS:
            signals.append(f"no trade in {days_since_trade:.0f} days, pool ${reserve:,.0f}")
        if volume_24h == 0:
            signals.append(f"$0 traded in 24h, pool ${reserve:,.0f}")
    if info.get("mint_authority") == "yes" and gt is not None and gt < 20:
        signals.append(f"issuer can still mint, GT score {gt:.0f}")
    if signals:
        return "likely_rug", signals
    if impact_pct is not None and v is not None and volume_24h is not None:
        if impact_pct <= CLEAN_IMPACT_PCT and volume_24h >= v:
            return "exit_ok", []
    if (impact_pct is not None and impact_pct > CLEAN_IMPACT_PCT) or (
            volume_24h is not None and v is not None and volume_24h < v):
        return "thin_exit", []
    return "unknown", []


def _pct(x: float) -> str:
    return "under 0.1%" if x < 0.1 else f"~{x:.1f}%" if x < 10 else f"~{x:.0f}%"


def _usd(x: float) -> str:
    return f"${x:,.2f}" if x < 1000 else f"${x:,.0f}"


def _selling(v: float, r: float | None, impact: str) -> str:
    # price x amount means nothing once the bag dwarfs the pool, so never quote that dollar figure
    if r is not None and v > r:
        return f"bag is bigger than the {_usd(r)} pool can pay; selling it all would move price {impact}"
    return f"selling {_usd(v)} would move price {impact}"


NO_TRADES = "; no trades in the last 24h"
NO_TRADES_STEP = "no trades in the last 24 hours; check again before selling"


def _stable_like(price: float | None, symbol: str | None) -> bool:
    return (price is not None and 0.97 <= price <= 1.03) or "USD" in (symbol or "").upper()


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
    impact_pct: float | None = None,
    volume_24h_usd: float | None = None,
    health: str = "unknown",
    rug_signals: list[str] | None = None,
    coin_id: str | None = None,
    price_usd: float | None = None,
    symbol: str | None = None,
    decimals: int | None = None,
    amount: float | None = None,
) -> tuple[str, list[str], str | None]:
    """Return (verdict, reasons, next_step) for one position. First matching rule wins.

    market_checked: CoinGecko actually answered for this mint. False means the
    lookup failed or no key is set, so "not indexed" cannot be concluded.
    """
    v, r, vol = value_uncapped_usd, reserve_usd, volume_24h_usd
    if health == "exit_ok" and None in (v, r, vol, impact_pct):
        health = "unknown"  # exit_ok must be backed by numbers
    if frozen:
        # A frozen account can be neither transferred, burned nor closed.
        return "REVIEW", ["Frozen by issuer"], "Nothing can be done from this wallet; often a blacklist or scam."

    if int(raw_amount) == 0:
        return "BURN", ["Empty account: close it to reclaim its rent deposit"], "Close it to get the rent back"

    # Majors are protected before any market check: missing or odd data must never burn USDC.
    if is_major(mint):
        reasons = [f"Major token ({MAJOR_MINTS[mint]})"]
        if unrealized_pnl_usd is not None and unrealized_pnl_usd <= -100:
            reasons.append(f"Down {_usd(-unrealized_pnl_usd)} vs your buys; majors are never auto-sold")
        return "KEEP", reasons, None

    if not market_checked:
        return "REVIEW", ["Market data unavailable right now, so no call is made"], "Refresh in a minute"

    if not indexed:
        if decimals == 0 and amount == 1:
            return "REVIEW", ["Looks like an NFT or LP position, not a coin"], "withdraw it in the DEX that issued it"
        return "REVIEW", ["Not indexed by CoinGecko; unknown tokens are never auto-burned"], None

    if r is not None and r < DEAD_RESERVE_USD:
        if v is not None and v < DEAD_VALUE_USD and coin_id is None and not _stable_like(price_usd, symbol):
            return "BURN", [f"Pool reserve ${r:,.2f}",
                            f"Bag worth ${v:,.2f}; closing returns ~0.002 SOL rent"], "Burn it and close the account"
        worth = f", bag worth {_usd(v)}" if v is not None else ""
        return "REVIEW", [f"Thin exit: pool reserve ${r:,.2f}{worth}"], "check the issuer's redeem or bridge page"

    impact = _pct(impact_pct) if impact_pct is not None else None
    if health == "likely_rug":
        signal = (rug_signals or ["rug signals"])[0]
        if impact_pct is not None and impact_pct <= CLEAN_IMPACT_PCT and v is not None and v >= 1:
            return "SELL", [f"Rug signals: {signal}", f"Exit now costs {impact} price impact"], \
                "sell now while a buyer is left"
        return "REVIEW", [f"Likely rug: {signal}"] + ([f"Selling would cost {impact}"] if impact else []), \
            "sell in parts if a buyer is left; it is never auto-burned"

    if unrealized_pnl_usd is None:
        if health == "exit_ok":
            bag = f"bag bigger than the {_usd(r)} pool" if v > r else f"{_usd(v)} into {_usd(r)} pool"
            return "REVIEW", [f"Exit possible: {bag}, {impact} impact; "
                              f"{_usd(vol)} traded in 24h"], "decide hold or sell; cost not on record"
        if health == "thin_exit":
            moves = _selling(v, r, impact) if impact and v is not None else "exit is thin"
            if vol == 0:  # nobody traded: there may be no buyer to sell parts to
                return "REVIEW", [f"Thin exit: {moves}{NO_TRADES}"], NO_TRADES_STEP
            traded = f"; only {_usd(vol)} traded in 24h" if vol is not None else ""
            return "REVIEW", [f"Thin exit: {moves}{traded}"], "sell in parts"
        return "REVIEW", ["Cost basis unknown, so profit or loss cannot be judged", "Market depth unknown"], None

    thin = [f"Thin exit: selling would cost {impact}"] if health == "thin_exit" and impact else []
    if unrealized_pnl_usd >= 0.01:
        return "KEEP", [f"In profit by ${unrealized_pnl_usd:,.2f}"] + thin, None
    if unrealized_pnl_usd > -0.01:
        # A loss that rounds to $0.00 is not a reason to sell.
        return "KEEP", ["About break-even"] + thin, None

    loss = f"At a loss of ${-unrealized_pnl_usd:,.2f}"
    if health == "exit_ok":
        return "SELL", [loss, f"Exit {impact} impact, {_usd(vol)} 24h volume"], "sell; the pool can take it"
    more = f"; selling would cost {impact} more" if impact else "; market depth unknown"
    if health == "thin_exit" and vol == 0:
        return "REVIEW", [loss + more + NO_TRADES], NO_TRADES_STEP
    return "REVIEW", [loss + more], "sell in parts" if health == "thin_exit" else "check the pool before selling"
