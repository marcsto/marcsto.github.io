'use strict';
const Rules = require('../assets/js/pigs-rules.js');
const { holdTarget } = require('./policies.cjs');

const fixed = target => ({ kind: 'fixed', target });
const pressure = (base, cuts, targets) => ({ kind: 'pressure', base, cuts, targets });
const noisy = (target, spread) => ({ kind: 'noisy', target, spread });
const legacy = Object.freeze({ kind: 'legacy' });

// Every game has a tested HUMAN, these two other humans, and the unchanged bot.
// The training mixture is declared before searching. Every table has equal weight.
const TRAINING = [
    { name: 'Careful', humans: [fixed(10), fixed(15)] },
    { name: 'Hold 20', humans: [fixed(20), fixed(20)] },
    { name: 'Bold', humans: [fixed(30), fixed(35)] },
    { name: 'Mixed', humans: [fixed(15), fixed(40)] },
    { name: 'Responsive', humans: [pressure(15, [60, 80], [25, 40]), pressure(25, [60, 85], [35, 50])] },
    { name: 'Inconsistent', humans: [noisy(20, 5), noisy(30, 10)] }
];
const HOLDOUT = [
    { name: 'Unseen fixed targets', humans: [fixed(12), fixed(28)] },
    { name: 'Unseen mixed targets', humans: [fixed(17), fixed(37)] },
    { name: 'Unseen adaptive rules', humans: [pressure(18, [55, 85], [28, 50]), pressure(22, [65, 90], [35, 100])] },
    { name: 'Unseen noisy targets', humans: [noisy(17, 7), noisy(32, 12)] },
    { name: 'Very cautious', humans: [fixed(5), fixed(10)] },
    { name: 'Very aggressive', humans: [fixed(40), fixed(60)] }
];
const PERMUTATIONS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

function hash(value) {
    value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
    value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
    return (value ^ (value >>> 15)) >>> 0;
}
function random(states, index) {
    const value = states[index] = (states[index] + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), value | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
}
function makeRandom(seed) {
    const states = new Uint32Array([seed]);
    return () => random(states, 0);
}

function validatePolicy(policy) {
    const integer = n => Number.isInteger(n) && n >= 1 && n <= 100;
    if (!policy || !['fixed', 'pressure', 'gap', 'noisy', 'legacy'].includes(policy.kind)) throw new Error('Unknown policy');
    if (policy.kind === 'legacy') return;
    if (['fixed', 'noisy'].includes(policy.kind) && !integer(policy.target)) throw new Error('Target must be an integer from 1 to 100');
    if (policy.kind === 'noisy' && !(Number.isInteger(policy.spread) && policy.spread >= 0 && policy.spread < policy.target && policy.target + policy.spread <= 100)) throw new Error('Invalid target spread');
    if (policy.kind === 'gap' && !(integer(policy.base) && integer(policy.gap) && integer(policy.raise) && integer(policy.danger) && integer(policy.late))) throw new Error('Invalid gap policy');
    if (policy.kind === 'pressure') {
        if (!integer(policy.base) || !Array.isArray(policy.cuts) || !Array.isArray(policy.targets) || policy.cuts.length !== policy.targets.length || policy.cuts.length > 3) throw new Error('Use at most three pressure overrides (five rules including banking a win)');
        policy.cuts.forEach((cut, i) => {
            if (!integer(cut) || cut >= 100 || (i && cut <= policy.cuts[i - 1]) || !integer(policy.targets[i]) || policy.targets[i] < (i ? policy.targets[i - 1] : policy.base)) throw new Error('Pressure cutoffs must increase and targets must not decrease');
        });
    }
}

// Exact absorbing turn distributions. Positive rolls always add at least one,
// so probability flows forward through at most 100 subtotal states.
// Outcomes: -1 = wipe all banked points; 0 = lose this turn; positive = bank.
function turnDistribution(outcomes, remaining, threshold, continuation = 0) {
    const ceiling = continuation ? remaining : Math.min(remaining, threshold);
    const live = new Float64Array(ceiling);
    const banked = new Float64Array(ceiling + 60);
    live[0] = 1;
    let pigOut = 0, oinker = 0;
    for (let subtotal = 0; subtotal < ceiling; subtotal++) {
        for (const outcome of outcomes) {
            const probability = live[subtotal] * outcome.probability;
            if (outcome.effect === 'OINKER') oinker += probability;
            else if (outcome.effect === 'PIG_OUT') pigOut += probability;
            else {
                const next = subtotal + outcome.score;
                const stop = next >= remaining ? 1 : next >= threshold ? 1 - continuation : 0;
                banked[next] += probability * stop;
                if (stop < 1) live[next] += probability * (1 - stop);
            }
        }
    }
    const values = [-1, 0];
    const probabilities = [oinker, pigOut];
    for (let i = 1; i < banked.length; i++) if (banked[i] > 0) { values.push(i); probabilities.push(banked[i]); }
    const cdf = [];
    let cumulative = 0;
    for (const p of probabilities) { cumulative += p; cdf.push(cumulative); }
    if (Math.abs(cumulative - 1) > 1e-10) throw new Error(`Turn distribution lost probability: ${cumulative}`);
    cdf[cdf.length - 1] = 1;
    return { values, probabilities, cdf };
}
function sampleTurn(table, draw) {
    let low = 0, high = table.cdf.length - 1;
    while (low < high) {
        const mid = (low + high) >>> 1;
        if (draw < table.cdf[mid]) high = mid;
        else low = mid + 1;
    }
    return table.values[low];
}
function createModel(oinkerProbability = Rules.OINKER_PROBABILITY) {
    const outcomes = Rules.outcomeDistribution(oinkerProbability);
    const threshold = [null], legacyTables = [null];
    for (let t = 1; t <= 100; t++) {
        threshold.push(turnDistribution(outcomes, 100, t));
        legacyTables.push(turnDistribution(outcomes, t, 15, 0.5));
    }
    return { outcomes, threshold, legacy: legacyTables, oinkerProbability };
}

function wilson(wins, n) {
    if (n === 0) return null;
    const z = 1.959963984540054, p = wins / n, d = 1 + z * z / n;
    const center = (p + z * z / (2 * n)) / d;
    const radius = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
    return [center - radius, center + radius];
}
function summarize(wins, games) { return { wins, games, rate: games ? wins / games : null, ci95: wilson(wins, games) }; }

function validateRun(policy, scenarios, games, seed) {
    validatePolicy(policy);
    if (!Number.isInteger(games) || games < 1) throw new Error('Games must be a positive integer');
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be a uint32 integer');
    if (!Array.isArray(scenarios) || scenarios.length === 0) throw new Error('At least one table is required');
    for (const scenario of scenarios) {
        if (!Array.isArray(scenario.humans) || scenario.humans.length !== 2) throw new Error('Exactly two other human policies are required; the original bot is added automatically');
        if (Object.hasOwn(scenario, 'bot')) throw new Error('The bot always uses its original strategy and cannot be overridden');
        scenario.humans.forEach(validatePolicy);
    }
}

function evaluate(policy, { scenarios = TRAINING, games = 10000, seed = 1, model = createModel(), capture = false } = {}) {
    validateRun(policy, scenarios, games, seed);
    const wins = new Uint32Array(scenarios.length), counts = new Uint32Array(scenarios.length);
    const seatWins = new Uint32Array(4), seatGames = new Uint32Array(4);
    const botSeatGames = new Uint32Array(3);
    const indicators = capture ? new Uint8Array(games) : null;
    const scores = new Int16Array(4), states = new Uint32Array(8), policies = new Array(4);
    let totalWins = 0, totalTurns = 0, botWins = 0;
    for (let game = 0; game < games; game++) {
        const scenarioIndex = Math.floor(game / 24) % scenarios.length;
        const scenario = scenarios[scenarioIndex];
        const permutation = PERMUTATIONS[Math.floor(game / 4) % 6];
        policies[0] = policy;
        let botSeat;
        for (let i = 1; i < 4; i++) {
            const opponentIndex = permutation[i - 1];
            policies[i] = opponentIndex === 2 ? legacy : scenario.humans[opponentIndex];
            if (opponentIndex === 2) botSeat = i;
        }
        botSeatGames[botSeat - 1]++;
        const gameSeed = hash(seed ^ Math.imul(game + 1, 0x9e3779b9));
        for (let i = 0; i < 8; i++) states[i] = hash(gameSeed ^ Math.imul(i + 1, 0x85ebca6b));
        scores.fill(0);
        let seat = game % 4;
        const testedHumanPosition = (4 - seat) % 4;
        let winner = -1;
        for (let turn = 0; turn < 10000; turn++) {
            totalTurns++;
            const actor = policies[seat];
            const target = holdTarget(actor, scores, seat, actor.kind === 'noisy' ? random(states, seat + 4) : 0.5);
            const table = actor.kind === 'legacy' ? model.legacy[100 - scores[seat]] : model.threshold[target];
            const result = sampleTurn(table, random(states, seat));
            if (result < 0) scores[seat] = 0;
            else scores[seat] += result;
            if (scores[seat] >= 100) { winner = seat; break; }
            seat = (seat + 1) % 4;
        }
        if (winner < 0) throw new Error('Game exceeded the turn cap; it is not silently counted as a loss');
        const won = Number(winner === 0);
        botWins += Number(winner === botSeat);
        totalWins += won;
        wins[scenarioIndex] += won;
        counts[scenarioIndex]++;
        seatWins[testedHumanPosition] += won;
        seatGames[testedHumanPosition]++;
        if (capture) indicators[game] = won;
    }
    return {
        ...summarize(totalWins, games), policy, seed, meanTurns: totalTurns / games,
        testedPlayerRole: 'human', botPolicy: legacy,
        byRole: {
            testedHuman: summarize(totalWins, games),
            originalBot: summarize(botWins, games),
            otherHumansCombined: summarize(games - totalWins - botWins, games)
        },
        botGamesBySeatAfterTestedHuman: Array.from(botSeatGames),
        byScenario: scenarios.map((scenario, i) => ({ name: scenario.name, ...summarize(wins[i], counts[i]) })),
        byPosition: Array.from(seatWins, (w, i) => ({ position: i + 1, ...summarize(w, seatGames[i]) })),
        ...(capture ? { indicators } : {})
    };
}

// Paired confidence interval: both policies see the same per-player, per-turn
// uniforms, seats, and humans. Decisions never consume the outcome stream.
function pairedDifference(first, second) {
    if (!first.indicators || !second.indicators || first.games < 2 || first.games !== second.games || first.seed !== second.seed) throw new Error('Paired runs need at least two matching games, seeds, and captured outcomes');
    let sum = 0, sumSquares = 0;
    for (let i = 0; i < first.games; i++) {
        const d = first.indicators[i] - second.indicators[i];
        sum += d; sumSquares += d * d;
    }
    const n = first.games, mean = sum / n;
    const se = Math.sqrt(Math.max(0, (sumSquares - sum * sum / n) / (n - 1)) / n);
    return { difference: mean, ci95: [mean - 1.959963984540054 * se, mean + 1.959963984540054 * se] };
}
function describe(policy) {
    if (policy.kind === 'fixed') return `Hold ${policy.target}`;
    if (policy.kind === 'legacy') return 'Reach 15 then flip a coin (original bot rules)';
    if (policy.kind === 'noisy') return `Hold ${policy.target} ± ${policy.spread} each turn`;
    if (policy.kind === 'gap') return `Hold ${policy.base}; +${policy.raise} when behind ${policy.gap}; at opponent ${policy.danger}, hold at least ${policy.late}`;
    return `Hold ${policy.base}` + policy.cuts.map((cut, i) => `; opponent ${cut} → ${policy.targets[i] === 100 ? 'go for win' : policy.targets[i]}`).join('');
}

module.exports = { Rules, fixed, pressure, noisy, legacy, TRAINING, HOLDOUT, hash, makeRandom, validatePolicy, holdTarget, turnDistribution, sampleTurn, createModel, wilson, evaluate, pairedDifference, describe };
