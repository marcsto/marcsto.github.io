# Pass the Pigs: a strategy for humans

Every simulated game has **one human whose strategy we are testing, two other humans with varied strategies, and the unchanged original bot**. The objective is to maximize the tested human's chance of winning.

The live bot retains its original behavior: roll below a turn subtotal of 15; at 15 or above, flip a coin after each successful roll to decide whether to roll or bank; always bank when that wins. Human strategy code is confined to this offline simulator and is not loaded by the game.

## Recommended human strategy

The revised search selected these **four rules**, applied in order:

1. **Bank immediately if that wins:** banked score + this turn's points is at least 100.
2. **If any opponent has banked 70 or more, keep rolling until you can win.** This includes the bot.
3. **Otherwise, if the leading opponent is at least 20 ahead of your banked score, hold at 35.**
4. **Otherwise, hold at 25.**

“Hold at” means bank as soon as the turn subtotal reaches or exceeds the target. Use only **banked scores** when measuring the deficit, not your current unbanked turn subtotal. For example, with 80 banked, take the win at 20 this turn regardless of the usual target.

The numerical rules happen to match the earlier recommendation. They were selected again after correcting the setup to keep the bot fixed and optimize one human. This is the best policy found in the searched rule families for the declared opponent mixture, not a proof of a universal optimum.

## Revised results

The recorded run used seed `20261104` and **38,136,960 match simulations** across search, validation, evaluation, and sensitivity checks. Each final comparison below uses 576,000 fresh games per tested-human strategy. The six human-opponent tables, four starting positions, and all six orders of the two other humans and the bot receive equal weight. Training and testing use different seeds.

Every percentage in this table is the **tested human's** win rate. The original bot remains one of that human's opponents in every row.

| Tested human's strategy | Familiar human styles, fresh games | Unseen human styles, fresh games |
| --- | ---: | ---: |
| Learned four rules | **35.72%** | **36.43%** |
| Best fixed target found: 32 | 32.57% | 33.44% |
| Hold 25 | 29.53% | 30.70% |
| Hold 20 | 25.08% | 26.61% |
| Human copying the original bot's coin-flip rules | 23.93% | 25.31% |

The learned human policy's unseen-opponent win rate has an approximate 95% Wilson interval of **36.31–36.56%**. Its advantage over holding 32 is **2.99 percentage points**, with a paired 95% interval of **2.90–3.08 points**. The intervals measure simulation noise, not uncertainty about how real humans play.

| Other two humans, with the original bot always present | Tested human's win rate |
| --- | ---: |
| Fixed targets 12 and 28 | 36.35% |
| Fixed targets 17 and 37 | 34.10% |
| Two new adaptive policies | 31.67% |
| Two new noisy target policies | 34.64% |
| Very cautious: 5 and 10 | 50.73% |
| Very aggressive: 40 and 60 | 31.11% |

Across these unseen tables, the tested human won 36.43%, the unchanged bot won **21.32%**, and the other two humans won 42.25% combined. A “human copying the bot” benchmark is a human policy comparison; it does not replace or modify the actual bot.

When **all three humans use the learned rule**, the tested human won **28.09%** and the original bot won **15.38%**. The other two humans won the remaining 56.53%. Human win rates are approximately equal after seat balancing; a 25% expectation would be inappropriate here because the bot follows a different strategy. If the tested human instead held at 32 against those same two adaptive humans and original bot, that human won 25.47%.

Sensitivity checks also favored the frozen learned policy over holding 32 when the Oinker probability was changed to zero (36.66% versus 33.67%) and to 0.5% (35.73% versus 32.91%). These are hypothetical probability changes, not changes to the actual game's rules or bot.

## Why increase the target?

Maximizing points per turn differs from being the first of four people to reach 100. Exact turn calculations give a point-maximizing fixed target of **24** from a banked score of zero, averaging 10.393 points per turn. Holding at 25 gives almost the same average, 10.392. But the best fixed target found for winning these games was **32**.

Near the finish, banking a safe amount can give opponents time to win before your next turn. The search therefore favors a switch to going for the win. The 70-point cutoff is empirical for this model, and the deficit rule helps decide when to take more risk earlier.

For fewer things to remember, a three-rule alternative is “bank a win; if an opponent has 70, go for the win; otherwise hold 30.” It scored **35.40% on validation**, versus 35.74% for the selected four-rule policy. That is a small simplicity tradeoff. The main independent-test results above are for the four-rule policy.

## Run it

Requires Node.js 18 or newer. No packages, server, Firebase access, or network connection are needed. Run from the repo root:

```sh
# Tests, including an independent roll-by-roll simulator and original bot behavior.
node --test pass-the-pigs-sim/test.cjs

# Reproduce the revised study and write results.json.
node pass-the-pigs-sim/cli.cjs search

# A smaller smoke run, saved separately; not a final study.
node pass-the-pigs-sim/cli.cjs search --quick

# Test your human strategy against two humans holding at 15 and 30.
# The original bot is automatically the fourth player.
node pass-the-pigs-sim/cli.cjs evaluate --humans 15,30 --games 100000 --seed 42

# Compare yourself holding at 25 against the same opponents and random streams.
node pass-the-pigs-sim/cli.cjs evaluate --humans 15,30 --target 25 --games 100000 --seed 42

# Optimize your human strategy specifically for this table.
node pass-the-pigs-sim/cli.cjs search --humans 15,30 --out my-table-results.json

# Specify two human opponents with adaptive or inconsistent strategies.
node pass-the-pigs-sim/cli.cjs evaluate --tables pass-the-pigs-sim/example-tables.json
node pass-the-pigs-sim/cli.cjs search --tables pass-the-pigs-sim/example-tables.json --out my-adaptive-table.json

# Evaluate the human policy from a custom search.
node pass-the-pigs-sim/cli.cjs evaluate --policy my-table-results.json --humans 15,30
```

`--humans` now takes **two** thresholds, for the other humans. Three thresholds are rejected rather than silently leaving out the bot. Searches only write a result artifact; they never change the live bot. The selected human recommendation is stored in `results.json`.

For exact balance with custom game counts, use a multiple of `24 × number of tables`. Other counts work but can be unevenly balanced across tables and seats.

## Human policy models

`--tables` accepts an array of `{ "name": "...", "humans": [policy, policy] }` objects. Each table contains exactly two other-human policies. The original bot is added automatically and cannot be overridden. All policies bank immediately when they can win.

| Kind | Example | Behavior |
| --- | --- | --- |
| `fixed` | `{ "kind": "fixed", "target": 20 }` | Hold at 20. |
| `pressure` | `{ "kind": "pressure", "base": 20, "cuts": [60, 80], "targets": [30, 100] }` | Hold at 20; if any opponent has 60, hold at 30; at 80, go for the win. |
| `gap` | `{ "kind": "gap", "base": 25, "gap": 20, "raise": 10, "danger": 70, "late": 100 }` | Raise the base target when behind; apply the late-game minimum at the danger score. |
| `noisy` | `{ "kind": "noisy", "target": 25, "spread": 5 }` | Draw a uniform integer target from 20–30 once per turn. |
| `legacy` | `{ "kind": "legacy" }` | A human copying the bot: reach 15, then bank with 50% probability after each successful roll. |

Default training pairs are cautious (10/15), hold-20 (20/20), bold (30/35), mixed (15/40), two responsive policies, and two noisy policies. Exact training and unseen pairs are in `engine.cjs` and the result artifact. Tables receive equal weight. Simulated humans do not learn or change between games. Adaptive humans look at all other players' banked scores, including the bot's.

## Rules and implementation

The source of truth is this repo's game. Shared scoring is in `../assets/js/pigs-rules.js`; candidate human decisions are in the simulator-only `policies.cjs`.

- Each pig has relative weights **30, 30, 20, 9, 3, 1**, totaling 93, for the two siders, razorback, trotter, snout, and leaning jowler.
- Pigs are independent after the Oinker override. Opposite siders lose the turn subtotal; matching siders score 1. Matching special positions score four times their single-pig value; mixed positions add their values.
- An independent **0.1%** Oinker override clears the player's entire banked score and ends the turn. The original “0.5%” comment disagreed with the code's `0.001`; the simulator follows the code.
- First to **bank at least 100** wins immediately. There is no final equal-turn round, exact-100 requirement, or additional physical-game penalty absent from the repo.

The simulator enumerates all 36 ordered pig pairs plus the override and computes exact absorbing turn distributions. A turn ends by banking, pigging out, or wiping the score. The original bot's coin-flip decisions are included in its own exact distributions. Complete games sample these distributions, avoiding the cost of repeatedly rolling individual pigs. This reduction is exact for the supported policies.

Every game has separate seeded outcome and decision streams for each player. Compared human policies reuse per-player, per-turn uniforms, even if their decisions lead to different turn lengths. The starter rotates, and the two other humans and the bot occupy all six orders. A 10,000-turn guard throws rather than silently counting an unfinished game as a loss.

Results identify the tested player as a human, record the fixed bot policy, count wins by role, and report the bot's placement counts. Tests compare the fast simulator against an independent individual-pig implementation with the bot present, and exercise the live game's original coin-flip behavior.

## Search and evaluation

1. Screen 2,730 human-policy candidates: fixed targets 1–60, every one-override policy on the declared coarse grid, sampled two/three-override policies, and sampled deficit policies. Each uses at most five rules, including banking a win.
2. Rescore a shortlist with fresh seeds; refine nearby parameters in increments of five and try removing pressure overrides.
3. Validate 18 finalists on 288,000 games each. Prefer fewer rules if within 0.2 percentage points of the best validation score. Freeze the human policy here.
4. Evaluate frozen choices on 576,000 fresh games each against familiar and unseen human pairs, two humans using the learned rule, and alternate Oinker probabilities. **The original bot stays fixed in every test.** Test outcomes do not select the policy.

The raw [results.json](results.json) is schema version 2 and replaces the earlier bot-optimization study. It contains seeds, candidate counts, role definitions, probabilities, validation results, per-seat results, confidence intervals, and paired differences. Confidence intervals are approximate; the balanced opponent mixture is not a sample of real human behavior.

The search is not exhaustive over every five-rule strategy or every score-dependent policy. Its rules use the highest opponent score without distinguishing the bot from a human. It does not infer habits during play, use turn order in decisions, or compute an equilibrium. Different people, physical pig probabilities, or house rules can change the best human strategy.
