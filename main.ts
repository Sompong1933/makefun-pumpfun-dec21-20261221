// Pump.fun 6H paper sprint entrypoint (agent-fun/replay/v2), Dec 21.
// Second-breath breadth rider: young curves with broad fresh-buyer
// participation that dip shallowly under their tape high are bought
// on the dip itself, once fresh buys lift price off the dip low;
// exits are mechanical
// (stop, trail, bank-into-strength, time cap) and small pace trades
// keep the 20-coin guardrail ahead of schedule. The grader runs
// `node main.ts`; the vendored SDK shim speaks hello/batch/orders
// over stdio and the decision logic lives in strategy.ts.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
