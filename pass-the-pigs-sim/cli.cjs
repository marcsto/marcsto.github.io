#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const E = require('./engine.cjs');
const { search, writeResults } = require('./search.cjs');

const HELP = `Pass the Pigs strategy simulator (Node 18+, no dependencies)

  node pass-the-pigs-sim/cli.cjs search [--quick] [--seed 20261104] [--out path.json]
      [--humans 15,30 | --tables path.json]
  node pass-the-pigs-sim/cli.cjs evaluate [--humans 15,30] [--games 100000] [--seed 42]
      [--policy path.json | --target 25] [--tables path.json] [--oinker 0.001] [--out path.json]

Every game has the tested human, two other humans, and the original bot.
The bot always reaches 15 then flips a coin, banking immediately to win.
search tunes at most five memorable HUMAN rules, freezes the policy on validation,
then tests on independent seeds and unseen opponents. --quick is a smoke run.
evaluate defaults to the learned policy in results.json. --policy accepts a
policy object or a results file with a selected policy. --humans accepts two
fixed thresholds for the other humans. --tables accepts a JSON array of named
tables, each with two human policies (fixed, pressure, gap, noisy, or legacy).
The original bot is added automatically. Omit both to use all six
diverse training tables. Custom searches require --out to preserve the study.
`;
function main() {
    const [command, ...args] = process.argv.slice(2);
    if (!command || command === '--help' || command === 'help') { console.log(HELP); return; }
    const options = {};
    const allowed = command === 'search' ? ['quick', 'seed', 'out', 'humans', 'tables'] : ['humans', 'tables', 'games', 'seed', 'policy', 'target', 'oinker', 'out'];
    for (let i = 0; i < args.length; i++) {
        const name = args[i].replace(/^--/, '');
        if (!args[i].startsWith('--') || !allowed.includes(name)) throw new Error(`Unknown option: ${args[i]}`);
        if (name === 'quick') options.quick = true;
        else if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Missing value for --${name}`);
        else options[name] = args[++i];
    }
    const seed = Number(options.seed ?? 20261104);
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be a uint32 integer');
    if (options.humans && options.tables) throw new Error('Choose either --humans or --tables');
    const scenarios = options.tables ? JSON.parse(fs.readFileSync(options.tables, 'utf8')) : options.humans ? [{ name: `Humans hold ${options.humans}`, humans: options.humans.split(',').map(n => E.fixed(Number(n))) }] : E.TRAINING;
    if (command === 'search') {
        if ((options.humans || options.tables) && !options.out) throw new Error('Use --out for a custom search so the original study is preserved');
        const result = search({ quick: options.quick, seed, scenarios });
        const output = path.resolve(options.out || path.join(__dirname, options.quick ? 'quick-results.json' : 'results.json'));
        writeResults(result, output);
        console.log(`Saved ${result.gamesSimulated.toLocaleString()} simulated games to ${output}`);
    } else if (command === 'evaluate') {
        if (options.policy && options.target) throw new Error('Choose either --policy or --target');
        let policy;
        if (options.target) policy = E.fixed(Number(options.target));
        else {
            const data = JSON.parse(fs.readFileSync(options.policy || path.join(__dirname, 'results.json'), 'utf8'));
            policy = data.selected || data;
        }
        const result = E.evaluate(policy, { scenarios, games: Number(options.games || 100000), seed, model: E.createModel(Number(options.oinker ?? 0.001)) });
        console.log(E.describe(policy));
        console.log(JSON.stringify(result, null, 2));
        if (options.out) writeResults(result, path.resolve(options.out));
    } else throw new Error(`Unknown command: ${command}`);
}
try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
