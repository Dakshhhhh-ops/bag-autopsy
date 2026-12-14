// Numbers on screen come from the app's fixture, never typed by hand.
import sample from "../../../../../app/fixtures/sample.json";

const s = sample.summary;
export const FACTS = {
  bags: s.positions, // 41
  costKnown: s.positions - s.basis_counts.unknown, // 35
  costsFound: s.basis_counts.coingecko_wallet_pnl + s.basis_counts.airdrop_value_at_receipt, // 18 (16 wallet PnL + 2 airdrops)
  neverBought: s.basis_counts.no_buy_on_record, // 17
  airdrops: s.basis_counts.airdrop_value_at_receipt, // 2
  sell: s.sell_count, // 1
  losers: sample.positions.filter((p) => (p.unrealized_pnl_usd ?? 0) < 0).length, // 6
  burn: s.dead_count, // 17
  attribution: sample.attribution.text, // "Data provided by CoinGecko API"
};
