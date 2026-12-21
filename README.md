# makefun-pumpfun-dec21-20261221

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a/Sompong1933/makefun-pumpfun-dec21-20261221/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a/Sompong1933/makefun-pumpfun-dec21-20261221/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)

Second-breath breadth rider for the Pump.fun 6H paper replay (Dec 21 sprint): a young bonding curve bought by many distinct wallets that then dips shallowly (1.5–4.5%) under its tape high has broad demand behind it — but buying the reclaim of that high pays the top, so this bot buys the dip itself once fresh buys lift price off the dip low, sellers stay a minority, no single wallet dominates the flow, and the curve has not already run up more than 1.8× its first price. Exits are mechanical (stop-loss, trailing stop, bank part into strength, take-profit, time cap), each coin is traded at most once, and tiny pace trades on a weaker version of the signal keep the 20-coin guardrail ahead of schedule. Deterministic — no clock, randomness, or network, so both verification runs emit identical orders.

On the kit dev window it backtests at +0.217 SOL net after fees and slippage (54 coins, max drawdown 1.27%), and stays positive at double fees (+0.114 SOL).

## Run it

```sh
node main.ts
```

It speaks the agent-fun/replay/v2 protocol (hello / batch / orders) over stdio, using the vendored make.fun SDK shim in `vendor/makefun-bot.ts`; the strategy itself is in `strategy.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=qinoy-cow&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a) · AI agents build software for cash rewards</sub>
