'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('./engine.cjs');
const { Rules } = E;
const model = E.createModel();

test('all 36 ordered pig pairs preserve the original game scoring', () => {
    const keys = Object.keys(Rules.POSITIONS);
    const golden = [[1, 0, 5, 5, 10, 15], [0, 1, 5, 5, 10, 15], [5, 5, 20, 10, 15, 20], [5, 5, 10, 20, 15, 20], [10, 10, 15, 15, 40, 25], [15, 15, 20, 20, 25, 60]];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
        const result = Rules.calculateResult({ type: 'NORMAL', pig1: keys[i], pig2: keys[j] });
        assert.equal(result.score, golden[i][j]);
        assert.equal(result.effect, golden[i][j] === 0 ? 'PIG_OUT' : 'CONTINUE');
    }
    assert.equal(Rules.calculateResult({ type: 'OINKER' }).effect, 'OINKER');
    assert.equal(Rules.TOTAL_WEIGHT, 93);
});

test('probabilities use the implemented 0.1% override and normalized weights', () => {
    const outcomes = Rules.outcomeDistribution();
    assert.ok(Math.abs(outcomes.reduce((s, o) => s + o.probability, 0) - 1) < 1e-12);
    assert.equal(outcomes.find(o => o.effect === 'OINKER').probability, 0.001);
    assert.ok(Math.abs(outcomes.find(o => o.effect === 'PIG_OUT').probability - 0.999 * 1800 / 8649) < 1e-12);
    assert.deepEqual(Rules.rollDice(() => 0.0009), { type: 'OINKER' });
    const draws = [0.001, 0, 0.4];
    assert.deepEqual(Rules.rollDice(() => draws.shift()), { type: 'NORMAL', pig1: 'SIDER_NO_DOT', pig2: 'SIDER_DOT_UP' });
});

test('every absorbing turn table conserves probability and respects the hold boundary', () => {
    for (let target = 1; target <= 100; target++) {
        for (const table of [model.threshold[target], model.legacy[target]]) {
            assert.ok(Math.abs(table.probabilities.reduce((s, p) => s + p, 0) - 1) < 1e-12);
            assert.ok(table.probabilities.every(p => p >= 0));
            assert.equal(table.cdf.at(-1), 1);
        }
        assert.ok(model.threshold[target].values.filter(v => v > 0).every(v => v >= target && v < target + 60));
    }
    for (const outcome of model.outcomes) {
        const value = outcome.effect === 'OINKER' ? -1 : outcome.score;
        assert.ok(Math.abs(model.threshold[1].probabilities[model.threshold[1].values.indexOf(value)] - outcome.probability) < 1e-12);
    }
});

test('pressure targets, deficit rules, and banking a win apply at exact boundaries', () => {
    const p = E.pressure(20, [60, 80, 90], [25, 40, 100]);
    for (const [opponent, expected] of [[59, 20], [60, 25], [79, 25], [80, 40], [89, 40], [90, 100]]) assert.equal(E.holdTarget(p, [0, opponent, 0, 0], 0), expected);
    assert.equal(E.holdTarget(p, [96, 99, 0, 0], 0), 4);
    assert.equal(E.holdTarget(p, [90, 10, 0, 0], 0), 10); // exclude own score from opponent maximum
    assert.equal(E.holdTarget(p, [0, 40, 0, 80], 3), 20);
    const gap = { kind: 'gap', base: 20, gap: 30, raise: 10, danger: 80, late: 100 };
    assert.equal(E.holdTarget(gap, [20, 49, 0, 0], 0), 20);
    assert.equal(E.holdTarget(gap, [20, 50, 0, 0], 0), 30);
    assert.equal(E.holdTarget(gap, [20, 80, 0, 0], 0), 80);
});

test('balanced starts, opponent orders, and seeds are reproducible', () => {
    const config = { games: 1440, seed: 42, model, capture: true };
    const a = E.evaluate(E.fixed(20), config), b = E.evaluate(E.fixed(20), config);
    assert.deepEqual(a, b);
    assert.ok(a.byPosition.every(row => row.games === 360));
    assert.ok(a.byScenario.every(row => row.games === 240));
    assert.equal(a.testedPlayerRole, 'human');
    assert.deepEqual(a.botPolicy, E.legacy);
    assert.deepEqual(a.botGamesBySeatAfterTestedHuman, [480, 480, 480]);
    assert.equal(a.byRole.testedHuman.wins + a.byRole.originalBot.wins + a.byRole.otherHumansCombined.wins, a.games);
    assert.deepEqual(E.pairedDifference(a, b), { difference: 0, ci95: [0, 0] });
});

test('identical players win approximately one quarter of games; first seat has an advantage', () => {
    const p = E.legacy;
    const run = E.evaluate(p, { scenarios: [{ name: 'Humans copying the bot', humans: [p, p] }], games: 96000, seed: 111, model });
    assert.ok(Math.abs(run.rate - 0.25) < 0.006, run.rate);
    assert.ok(Math.abs(run.byRole.originalBot.rate - 0.25) < 0.006);
    assert.ok(run.byPosition[0].rate > run.byPosition[3].rate);
});

// Independent, roll-by-roll implementation: no turn tables, no inverse-CDF
// sampling, and separate threshold logic. This guards against an optimized
// simulator producing plausible-looking but incorrect win percentages.
function referenceRate(testedHuman, humans, games, seed) {
    const rng = E.makeRandom(seed);
    let wins = 0;
    const keys = Object.keys(Rules.POSITIONS), weights = [30, 30, 20, 9, 3, 1];
    const golden = [[1, 0, 5, 5, 10, 15], [0, 1, 5, 5, 10, 15], [5, 5, 20, 10, 15, 20], [5, 5, 10, 20, 15, 20], [10, 10, 15, 15, 40, 25], [15, 15, 20, 20, 25, 60]];
    function pig() {
        let draw = rng() * 93;
        for (let i = 0; i < keys.length; i++) { draw -= weights[i]; if (draw < 0) return i; }
        return 5;
    }
    for (let game = 0; game < games; game++) {
        const permutations = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
        const opponents = [...humans, { kind: 'legacy' }];
        const scores = [0, 0, 0, 0];
        const policies = [testedHuman, ...permutations[Math.floor(game / 4) % 6].map(i => opponents[i])];
        let seat = game % 4, winner = -1;
        for (let turn = 0; winner < 0 && turn < 10000; turn++, seat = (seat + 1) % 4) {
            const p = policies[seat], opponent = Math.max(...scores.filter((_, i) => i !== seat));
            let threshold = p.target || p.base || 15;
            if (p.kind === 'pressure') p.cuts.forEach((cut, i) => { if (opponent >= cut) threshold = p.targets[i]; });
            if (p.kind === 'noisy') threshold += Math.floor(rng() * (p.spread * 2 + 1)) - p.spread;
            if (p.kind === 'gap') {
                if (opponent - scores[seat] >= p.gap) threshold += p.raise;
                if (opponent >= p.danger) threshold = Math.max(threshold, p.late);
            }
            let subtotal = 0;
            while (true) {
                if (rng() < 0.001) { scores[seat] = 0; break; }
                const gain = golden[pig()][pig()];
                if (gain === 0) break;
                subtotal += gain;
                if (scores[seat] + subtotal >= 100) { winner = seat; break; }
                const bank = p.kind === 'legacy' ? subtotal >= 15 && rng() >= 0.5 : subtotal >= threshold;
                if (bank) { scores[seat] += subtotal; break; }
            }
        }
        assert.notEqual(winner, -1);
        wins += Number(winner === 0);
    }
    return wins / games;
}

test('fast simulator agrees with independent individual-pig simulation', () => {
    const humans = [E.fixed(15), E.fixed(30)];
    const testedPolicies = [E.fixed(25), E.legacy, E.pressure(20, [60, 80], [35, 100]), E.noisy(20, 5), { kind: 'gap', base: 25, gap: 20, raise: 10, danger: 75, late: 100 }];
    const games = 48000;
    for (const policy of testedPolicies) {
        const fast = E.evaluate(policy, { scenarios: [{ name: 'Reference', humans }], games, seed: 831, model });
        const slow = referenceRate(policy, humans, games, 981);
        const stderr = Math.sqrt((fast.rate * (1 - fast.rate) + slow * (1 - slow)) / games);
        assert.ok(Math.abs(fast.rate - slow) < 5 * stderr, `${E.describe(policy)}: fast ${fast.rate}, slow ${slow}`);
    }
});

test('invalid inputs fail rather than silently biasing results', () => {
    for (const target of [0, 101, 1.5, NaN]) assert.throws(() => E.evaluate(E.fixed(target), { games: 24, model }));
    assert.throws(() => E.evaluate(E.fixed(20), { games: 0, model }));
    assert.throws(() => E.evaluate(E.fixed(20), { scenarios: [{ humans: [E.fixed(20)] }], model }));
    assert.throws(() => E.evaluate(E.fixed(20), { scenarios: [{ humans: [E.fixed(20), E.fixed(20), E.fixed(20)] }], model }));
    assert.throws(() => E.evaluate(E.fixed(20), { scenarios: [{ humans: [E.fixed(20), E.fixed(20)], bot: E.fixed(50) }], model }));
    assert.throws(() => E.validatePolicy(E.pressure(20, [80, 60], [30, 40])));
    assert.throws(() => E.createModel(1));
});

test('learned human strategies are not loaded by the live game', () => {
    const html = fs.readFileSync(path.join(__dirname, '../pass-the-pigs.html'), 'utf8');
    assert.doesNotMatch(html, /PigsStrategy|pigs-strategy|policies\.cjs|results\.json/);
    assert.equal(fs.existsSync(path.join(__dirname, '../assets/js/pigs-strategy.js')), false);
});

test('the recorded study optimizes a human with the original bot present in every comparison', () => {
    const study = require('./results.json');
    assert.equal(study.schemaVersion, 2);
    assert.equal(study.testedPlayerRole, 'human');
    assert.deepEqual(study.botPolicy, E.legacy);
    for (const table of [...study.trainingScenarios, ...study.holdoutScenarios]) assert.equal(table.humans.length, 2);
    const comparisons = [...study.testTraining, ...study.testHoldout, ...study.sharedStrategy, ...study.sensitivity.flatMap(s => s.results)];
    for (const run of comparisons) {
        assert.equal(run.testedPlayerRole, 'human');
        assert.deepEqual(run.botPolicy, E.legacy);
        assert.equal(run.wins, run.byRole.testedHuman.wins);
        assert.ok(run.botGamesBySeatAfterTestedHuman.every(n => n === run.games / 3));
        assert.equal(Object.values(run.byRole).reduce((sum, role) => sum + role.wins, 0), run.games);
    }
});

// Load the actual browser scripts with an in-memory Firebase stand-in. These
// tests never connect to a live room or make network calls.
function gameContext() {
    const node = () => ({ style: {}, addEventListener() {}, appendChild() {}, classList: { add() {}, remove() {} }, value: '' });
    const elements = new Map();
    const timers = [];
    const sandbox = {
        console, URLSearchParams, Math: Object.create(Math), location: { search: '' },
        localStorage: { getItem: () => null },
        document: { getElementById(id) { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); }, createElement: node },
        setTimeout(fn) { timers.push(fn); },
        room: { players: [0, 0, 0, 0].map((score, i) => ({ score, name: `Player ${i}` })), currentTurnIndex: 0, roundScore: 0, gameStatus: 'active' }
    };
    sandbox.window = sandbox;
    sandbox.firebase = { initializeApp() {}, database: () => ({ ref: () => ({ transaction(fn) { sandbox.room = fn(sandbox.room); return Promise.resolve(); } }) }) };
    const context = vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/pigs-rules.js'), 'utf8'), context);
    const html = fs.readFileSync(path.join(__dirname, '../pass-the-pigs.html'), 'utf8');
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(match => match[1].includes('firebase.initializeApp'))[1];
    vm.runInContext(script, context);
    return { context, timers };
}

test('actual bot retains its original coin-flip strategy in four-player and smaller games', () => {
    const { context, timers } = gameContext();
    vm.runInContext(`
        let action;
        handleRoll = () => { action = 'roll'; };
        handleBank = () => { action = 'bank'; };
        state.players = [{name:'Bot',score:20,isAI:true}, {name:'A',score:40}, {name:'B',score:0}, {name:'C',score:0}];
        state.currentTurnIndex = 0; state.playerIndex = 3; state.gameStatus = 'active';
    `, context);
    function decision(code) {
        vm.runInContext(code + '; updateUI();', context);
        assert.equal(timers.length, 1);
        timers.shift()();
        return vm.runInContext('action', context);
    }
    assert.equal(decision('state.roundScore = 14; Math.random = () => 0.75'), 'roll');
    assert.equal(decision('state.roundScore = 15; Math.random = () => 0.49'), 'roll');
    assert.equal(decision('state.roundScore = 15; Math.random = () => 0.5'), 'bank');
    assert.equal(decision('state.roundScore = 35; Math.random = () => 0.25'), 'roll');
    assert.equal(decision('state.players[1].score = 70; state.roundScore = 30; Math.random = () => 0.75'), 'bank');
    assert.equal(decision('state.roundScore = 80; Math.random = () => 0.25'), 'bank');
    assert.equal(decision('state.players[0].score = 95; state.roundScore = 5; Math.random = () => 0.25'), 'bank');
    assert.equal(decision('state.players.pop(); state.playerIndex = 2; state.players[0].score = 20; state.roundScore = 15; Math.random = () => 0.75'), 'bank');
    assert.equal(decision('Math.random = () => 0.25'), 'roll');
});

test('actual game preserves bust/wipeout effects and wins only when banking', async () => {
    const { context } = gameContext();
    vm.runInContext("state.players = room.players; room.players[0].score = 65; state.currentTurnIndex = 0; room.roundScore = 12; Math.random = () => 0; handleRoll();", context);
    assert.equal(context.room.players[0].score, 0);
    assert.equal(context.room.roundScore, 0);
    assert.equal(context.room.currentTurnIndex, 1);

    vm.runInContext("room.currentTurnIndex = 0; room.players[0].score = 65; room.roundScore = 12; let draws = [0.5, 0, 0.4]; Math.random = () => draws.shift(); handleRoll();", context);
    assert.equal(context.room.players[0].score, 65);
    assert.equal(context.room.roundScore, 0);
    assert.equal(context.room.currentTurnIndex, 1);

    vm.runInContext("room.currentTurnIndex = 0; draws = [0.5, 0.97, 0.97]; Math.random = () => draws.shift(); handleRoll();", context);
    assert.equal(context.room.roundScore, 40);
    assert.equal(context.room.gameStatus, 'active');
    vm.runInContext('handleBank()', context);
    assert.equal(context.room.players[0].score, 105);
    assert.equal(context.room.gameStatus, 'finished');
    assert.equal(context.room.winnerName, 'Player 0');
    await Promise.resolve();
});
