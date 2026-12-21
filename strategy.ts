// Second-breath breadth rider for the pump.fun 6h paper replay.
//
// Idea: a brand-new bonding curve that many distinct wallets buy into
// and that then breathes -- a shallow dip under its tape high instead
// of a vertical blow-off -- has real demand behind it rather than one
// wallet painting the tape. Buying the reclaim of that high pays the
// top; buying the dip itself, once fresh buys lift price off the dip
// low while sellers stay a minority, keeps the entry honest. We ride
// that second breath with a sized
// stake, bank part of the position into strength, and leave
// mechanically when the tape says the move is over. A weaker version
// of the same signal, traded tiny, paces the 20-coin round-trip
// guardrail so it is met early instead of chased late.
//
// Everything is a pure function of the event tape: no clock, no
// randomness, no network, so the two grading runs agree byte for byte.

import type { Batch, Bot, BotState, OrderInput } from './vendor/makefun-bot.ts';

export interface Params {
  stake: number; // base stake, SOL
  stakeHi: number; // stake when breadth is exceptional, SOL
  paceStake: number; // guardrail pace-trade stake, SOL
  minAgeSlots: number;
  maxAgeSlots: number;
  minBuyers: number; // distinct buyers in the recent window
  hiBuyers: number;
  maxSellShare: number; // seller share of recent distinct wallets
  maxWhaleShare: number; // biggest single buyer share of recent buy SOL
  dipMin: number; // dip below tape high required, fraction
  dipMax: number;
  reclaimBand: number; // price must be back within this of the high
  minRealSol: number; // real SOL reserve band for entries
  maxRealSol: number;
  maxRunup: number; // price / first price cap (skip parabolas)
  stopLoss: number; // fraction below entry price
  trailArm: number; // gain that arms the trailing stop
  trailGap: number; // give-back from peak that exits
  bankAt: number; // gain at which part is banked
  bankFrac: number; // fraction of the position banked
  takeProfit: number;
  maxHoldSlots: number;
  paceBuyers: number;
  paceUntilCoins: number;
  paceDeadlineSlots: number; // slots from first batch to have guardrail done
  slipBps: number;
  maxOpen: number;
  minFresh: number;
  windowSlots: number;
  freshSlots: number;
  dipEntry: boolean; // buy the dip itself instead of the reclaim
  bounceMin: number; // rise off the dip low required in dip mode
}

export const DEFAULT_PARAMS: Params = {
  stake: 0.16,
  stakeHi: 0.3,
  paceStake: 0.013,
  minAgeSlots: 6,
  maxAgeSlots: 900,
  minBuyers: 12,
  hiBuyers: 16,
  maxSellShare: 0.34,
  maxWhaleShare: 0.45,
  dipMin: 0.015,
  dipMax: 0.045,
  reclaimBand: 0.01,
  minRealSol: 1.2,
  maxRealSol: 42,
  maxRunup: 1.8,
  stopLoss: 0.11,
  trailArm: 0.16,
  trailGap: 0.09,
  bankAt: 0.22,
  bankFrac: 0.45,
  takeProfit: 0.65,
  maxHoldSlots: 1400,
  paceBuyers: 6,
  paceUntilCoins: 26,
  paceDeadlineSlots: 38000,
  slipBps: 900,
  maxOpen: 5,
  minFresh: 4,
  windowSlots: 700,
  freshSlots: 60,
  dipEntry: true,
  bounceMin: 0.015,
};

const SOL = 1_000_000_000;
const WINDOW = 48; // recent trades kept per mint

interface TapeTrade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}

interface MintView {
  createdSlot: number | null;
  firstPrice: number;
  highPrice: number;
  dipped: boolean; // price has been dipMin under the high since that high
  dipLow: number; // lowest price since the current high
  lastPrice: number;
  realSol: number;
  trades: TapeTrade[];
  complete: boolean;
}

interface OpenTrade {
  entrySlot: number;
  entryPrice: number;
  peakPrice: number;
  banked: boolean;
  pace: boolean;
}

const priceOf = (vq: bigint, vt: bigint): number =>
  vt === 0n ? 0 : Number(vq) / Number(vt);

export function createStrategy(p: Params): Bot {
  const views = new Map<string, MintView>();
  const open = new Map<string, OpenTrade>();
  const boughtCoins = new Set<string>();
  const pendingBuy = new Set<string>();
  const pendingSell = new Set<string>();
  let firstSlot: number | null = null;

  function view(mint: string): MintView {
    let v = views.get(mint);
    if (!v) {
      v = {
        createdSlot: null,
        firstPrice: 0,
        highPrice: 0,
        dipped: false,
        dipLow: 0,
        lastPrice: 0,
        realSol: 0,
        trades: [],
        complete: false,
      };
      views.set(mint, v);
    }
    return v;
  }

  function ingest(batch: Batch): void {
    for (const ev of batch.events) {
      if (ev.event === 'CreateEvent') {
        const v = view(ev.mint);
        v.createdSlot = ev.slot;
        const px = priceOf(BigInt(ev.virtual_quote_reserves), BigInt(ev.virtual_token_reserves));
        if (px > 0 && v.firstPrice === 0) v.firstPrice = px;
        if (px > v.highPrice) v.highPrice = px;
        v.lastPrice = px || v.lastPrice;
      } else if (ev.event === 'TradeEvent') {
        const v = view(ev.mint);
        const px = priceOf(BigInt(ev.virtual_quote_reserves), BigInt(ev.virtual_token_reserves));
        if (px > 0) {
          if (v.firstPrice === 0) v.firstPrice = px;
          if (px >= v.highPrice) {
            // A fresh high only counts as a reclaim if a dip preceded it;
            // keep the flag until an entry or a deeper breakdown uses it.
            v.highPrice = px;
            v.dipLow = px;
          } else {
            if (v.dipLow === 0 || px < v.dipLow) v.dipLow = px;
            if (px <= v.highPrice * (1 - p.dipMin)) v.dipped = true;
          }
          v.lastPrice = px;
        }
        v.realSol = Number(BigInt(ev.real_quote_reserves)) / SOL;
        v.trades.push({
          slot: ev.slot,
          buy: ev.is_buy,
          sol: Number(BigInt(ev.quote_amount)) / SOL,
          user: ev.user,
          price: px,
        });
        if (v.trades.length > WINDOW) v.trades.splice(0, v.trades.length - WINDOW);
      } else if (ev.event === 'CompleteEvent') {
        view(ev.mint).complete = true;
      }
    }
    for (const fill of batch.fills) {
      if (fill.side === 'buy') pendingBuy.delete(fill.mint);
      else pendingSell.delete(fill.mint);
      if (fill.status === 'filled' && fill.side === 'buy') boughtCoins.add(fill.mint);
    }
  }

  interface Signal {
    mint: string;
    score: number;
    pace: boolean;
  }

  function signal(mint: string, v: MintView, slot: number, pace: boolean): Signal | null {
    if (v.complete || v.createdSlot === null || v.lastPrice <= 0) return null;
    const age = slot - v.createdSlot;
    if (age < p.minAgeSlots || age > p.maxAgeSlots) return null;
    if (v.realSol < p.minRealSol || v.realSol > p.maxRealSol) return null;
    if (v.firstPrice > 0 && v.lastPrice / v.firstPrice > p.maxRunup) return null;
    if (!v.dipped) return null;
    const dip = 1 - v.lastPrice / v.highPrice;
    if (p.dipEntry) {
      if (dip < p.dipMin || dip > p.dipMax) return null;
      if (v.dipLow > 0 && v.lastPrice < v.dipLow * (1 + p.bounceMin)) return null;
    } else {
      if (dip > p.dipMax || dip < -p.reclaimBand) return null;
      if (v.lastPrice < v.highPrice * (1 - p.reclaimBand)) return null;
    }

    const buyers = new Map<string, number>();
    const sellers = new Set<string>();
    let buySol = 0;
    let sellSol = 0;
    let freshBuys = 0;
    for (const t of v.trades) {
      if (slot - t.slot > p.windowSlots) continue;
      if (t.buy) {
        buyers.set(t.user, (buyers.get(t.user) ?? 0) + t.sol);
        buySol += t.sol;
        if (slot - t.slot <= p.freshSlots) freshBuys++;
      } else {
        sellers.add(t.user);
        sellSol += t.sol;
      }
    }
    const needBuyers = pace ? p.paceBuyers : p.minBuyers;
    if (buyers.size < needBuyers) return null;
    const wallets = buyers.size + sellers.size;
    if (wallets > 0 && sellers.size / wallets > p.maxSellShare) return null;
    if (buySol <= 0 || sellSol > buySol * 0.55) return null;
    let whale = 0;
    for (const s of buyers.values()) if (s > whale) whale = s;
    if (whale / buySol > p.maxWhaleShare) return null;
    if (freshBuys < p.minFresh) return null;

    const breadth = Math.min(buyers.size / p.hiBuyers, 1.4);
    const flow = buySol / (buySol + sellSol + 1e-9);
    const score = breadth * 2 + flow + freshBuys * 0.05 - dip * 2;
    return { mint, score, pace };
  }

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      if (firstSlot === null) firstSlot = batch.slot;
      ingest(batch);
      const orders: OrderInput[] = [];
      const slot = batch.slot;

      // --- exits first: free slots and cash before considering entries
      for (const [mint, pos] of state.positions) {
        const v = views.get(mint);
        const trade = open.get(mint);
        if (!v || v.lastPrice <= 0 || pendingSell.has(mint)) continue;
        if (!trade) {
          open.set(mint, {
            entrySlot: slot,
            entryPrice: v.lastPrice,
            peakPrice: v.lastPrice,
            banked: false,
            pace: false,
          });
          continue;
        }
        if (v.lastPrice > trade.peakPrice) trade.peakPrice = v.lastPrice;
        const gain = v.lastPrice / trade.entryPrice - 1;
        const held = slot - trade.entrySlot;
        const giveBack = 1 - v.lastPrice / trade.peakPrice;
        const peakGain = trade.peakPrice / trade.entryPrice - 1;

        let sellFrac = 0;
        if (v.complete) sellFrac = 1;
        else if (gain <= -p.stopLoss) sellFrac = 1;
        else if (gain >= p.takeProfit) sellFrac = 1;
        else if (peakGain >= p.trailArm && giveBack >= p.trailGap) sellFrac = 1;
        else if (held >= p.maxHoldSlots) sellFrac = 1;
        else if (!trade.banked && gain >= p.bankAt) sellFrac = p.bankFrac;

        if (sellFrac > 0) {
          const tokens = sellFrac >= 1
            ? pos.token_amount
            : (pos.token_amount * BigInt(Math.round(sellFrac * 1000))) / 1000n;
          if (tokens > 0n) {
            orders.push({
              side: 'sell',
              mint,
              token_amount: tokens,
              max_slippage_bps: p.slipBps,
            });
            pendingSell.add(mint);
            if (sellFrac >= 1) open.delete(mint);
            else trade.banked = true;
          }
        }
      }
      // forget trades whose position is gone (flattened/completed)
      for (const mint of [...open.keys()]) {
        if (!state.positions.has(mint) && !pendingBuy.has(mint)) open.delete(mint);
      }

      // --- entries
      const committed = state.committedPositionCount();
      const room = Math.min(state.hello.caps.max_open_positions, p.maxOpen) - committed;
      if (room <= 0 || orders.length >= state.hello.caps.max_orders_per_batch) return orders;

      const elapsed = slot - (firstSlot ?? slot);
      const paceNeeded =
        boughtCoins.size < p.paceUntilCoins && elapsed > p.paceDeadlineSlots * 0.25;
      const signals: Signal[] = [];
      for (const [mint, v] of views) {
        if (state.positions.has(mint) || pendingBuy.has(mint) || open.has(mint) || boughtCoins.has(mint)) continue;
        const s = signal(mint, v, slot, false) ??
          (paceNeeded && !boughtCoins.has(mint) ? signal(mint, v, slot, true) : null);
        if (s) signals.push(s);
      }
      signals.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));

      let freeCash = state.freeCashLamports();
      let placed = 0;
      for (const s of signals) {
        if (placed >= room || orders.length >= state.hello.caps.max_orders_per_batch) break;
        const v = views.get(s.mint)!;
        const buyers = new Set(v.trades.filter((t) => t.buy).map((t) => t.user)).size;
        let stakeSol = s.pace ? p.paceStake : buyers >= p.hiBuyers ? p.stakeHi : p.stake;
        if (!s.pace && paceNeeded && boughtCoins.size < 20) stakeSol = Math.max(stakeSol, p.stake);
        let lamports = BigInt(Math.round(stakeSol * SOL));
        const cap = (state.maxBuyLamports(s.mint) * 95n) / 100n;
        if (lamports > cap) lamports = cap;
        if (lamports > freeCash / 2n) lamports = freeCash / 2n;
        if (lamports < 11_000_000n) continue; // guardrail round trip is 0.01 SOL
        orders.push({
          side: 'buy',
          mint: s.mint,
          quote_lamports: lamports,
          max_slippage_bps: p.slipBps,
        });
        pendingBuy.add(s.mint);
        open.set(s.mint, {
          entrySlot: slot,
          entryPrice: v.lastPrice,
          peakPrice: v.lastPrice,
          banked: false,
          pace: s.pace,
        });
        v.dipped = false;
        freeCash -= lamports;
        placed++;
      }
      return orders;
    },
  };
}
