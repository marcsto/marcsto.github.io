'use strict';
const fs = require('node:fs');
const path = require('node:path');
const E = require('./engine.cjs');

function key(policy) { return JSON.stringify(policy); }
function ruleCount(policy) { return policy.kind === 'fixed' ? 2 : policy.kind === 'pressure' ? 2 + policy.cuts.length : 4; }
function unique(policies) { return [...new Map(policies.map(p => [key(p), p])).values()]; }
function candidates(seed) {
    const rng = E.makeRandom(seed), choose = list => list[Math.floor(rng() * list.length)];
    const bases = [10, 15, 20, 25, 30];
    const targets = [10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 80, 100];
    const cuts = [40, 50, 60, 70, 80, 90, 95];
    const policies = Array.from({ length: 60 }, (_, i) => E.fixed(i + 1));
    // All one-override policies on this grid, plus sampled two/three-override
    // and deficit rules. Search space and randomness are fully reproducible.
    for (const base of bases) for (const cut of cuts) for (const target of targets) {
        if (target > base) policies.push(E.pressure(base, [cut], [target]));
    }
    for (let i = 0; i < 2200; i++) {
        const base = choose(bases), n = 2 + (i % 2);
        const selectedCuts = [];
        while (selectedCuts.length < n) { const cut = choose(cuts); if (!selectedCuts.includes(cut)) selectedCuts.push(cut); }
        selectedCuts.sort((a, b) => a - b);
        const selectedTargets = Array.from({ length: n }, () => choose(targets.filter(t => t > base))).sort((a, b) => a - b);
        policies.push(E.pressure(base, selectedCuts, selectedTargets));
    }
    for (let i = 0; i < 350; i++) policies.push({ kind: 'gap', base: choose(bases), gap: choose([10, 20, 30, 40]), raise: choose([5, 10, 15, 20]), danger: choose([60, 70, 80, 90, 95]), late: choose([30, 40, 50, 60, 100]) });
    return unique(policies);
}
function neighbors(policy) {
    const result = [policy];
    if (policy.kind === 'pressure') {
        const variants = [['base', null], ...policy.cuts.map((_, i) => ['cuts', i]), ...policy.targets.map((_, i) => ['targets', i])];
        for (const [field, index] of variants) for (const delta of [-5, 5]) {
            const p = JSON.parse(JSON.stringify(policy));
            if (index === null) p[field] += delta; else p[field][index] += delta;
            try { E.validatePolicy(p); result.push(p); } catch { /* Outside the family. */ }
        }
        // Remove a redundant/low-value override to explicitly reward simplicity.
        for (let i = 0; i < policy.cuts.length; i++) result.push(E.pressure(policy.base, policy.cuts.filter((_, j) => i !== j), policy.targets.filter((_, j) => i !== j)));
    }
    if (policy.kind === 'gap') for (const field of ['base', 'gap', 'raise', 'danger', 'late']) for (const delta of [-5, 5]) {
        const p = { ...policy, [field]: policy[field] + delta };
        try { E.validatePolicy(p); result.push(p); } catch { /* Outside the family. */ }
    }
    return result;
}

function search({ quick = false, seed = 20261104, scenarios = E.TRAINING, log = console.log } = {}) {
    const model = E.createModel();
    let gamesSimulated = 0;
    const stages = [];
    function rank(policies, games, stageSeed, name) {
        log(`${name}: ${policies.length} candidates × ${games.toLocaleString()} games`);
        const ranked = policies.map(policy => E.evaluate(policy, { scenarios, games, seed: stageSeed, model }));
        gamesSimulated += policies.length * games;
        ranked.sort((a, b) => b.rate - a.rate || ruleCount(a.policy) - ruleCount(b.policy));
        stages.push({ name, gamesPerPolicy: games, seed: stageSeed, candidates: policies.length, leaders: ranked.slice(0, 10).map(({ policy, rate, ci95 }) => ({ policy, rate, ci95 })) });
        log(`  ${(100 * ranked[0].rate).toFixed(2)}%: ${E.describe(ranked[0].policy)}`);
        return ranked;
    }
    const all = candidates(E.hash(seed));
    const screen = rank(all, quick ? 576 : 2880, E.hash(seed + 1), 'Coarse search');
    const bestFixed = screen.filter(row => row.policy.kind === 'fixed').slice(0, 12);
    const middle = rank(unique([...screen.slice(0, 100).map(r => r.policy), ...bestFixed.map(r => r.policy)]), quick ? 2880 : 17280, E.hash(seed + 2), 'Fresh-seed shortlist');
    const refined = rank(unique([...middle.slice(0, 12).flatMap(r => neighbors(r.policy)), ...bestFixed.map(r => r.policy)]), quick ? 5760 : 34560, E.hash(seed + 3), 'Local refinement');
    const finalists = unique([
        ...refined.slice(0, 12).map(r => r.policy),
        ...[2, 3, 4, 5].flatMap(n => refined.filter(r => ruleCount(r.policy) === n).slice(0, 2).map(r => r.policy)),
        ...refined.filter(r => r.policy.kind === 'fixed').slice(0, 4).map(r => r.policy)
    ]);
    const validation = rank(finalists, quick ? 14400 : 288000, E.hash(seed + 4), 'Validation / freeze policy');
    // Predeclared tolerance: prefer fewer rules when validation is within 0.2
    // percentage points of the leader. Do not choose using test results.
    const chosen = validation.filter(r => r.rate >= validation[0].rate - 0.002)
        .sort((a, b) => ruleCount(a.policy) - ruleCount(b.policy) || b.rate - a.rate)[0];
    const fixedWinner = validation.filter(r => r.policy.kind === 'fixed')[0];
    log(`Frozen human policy (${ruleCount(chosen.policy)} rules): ${E.describe(chosen.policy)}`);
    const comparisons = [
        { name: 'Learned human rule', policy: chosen.policy },
        { name: 'Best fixed target', policy: fixedWinner.policy },
        { name: 'Hold 20', policy: E.fixed(20) },
        { name: 'Hold 25', policy: E.fixed(25) },
        { name: 'Earlier recommendation', policy: { kind: 'gap', base: 25, gap: 20, raise: 10, danger: 70, late: 100 } },
        { name: 'Human copying the original bot', policy: E.legacy }
    ];
    const testGames = quick ? 28800 : 576000;
    function test(scenarios, testSeed, name, testModel = model) {
        log(`${name}: ${testGames.toLocaleString()} fresh games per strategy`);
        const runs = comparisons.map(({ policy }) => E.evaluate(policy, { scenarios, games: testGames, seed: testSeed, model: testModel, capture: true }));
        gamesSimulated += runs.length * testGames;
        return runs.map(({ indicators, ...run }, i) => ({ name: comparisons[i].name, ...run, learnedAdvantage: E.pairedDifference(runs[0], runs[i]) }));
    }
    const testTraining = test(scenarios, E.hash(seed + 5), 'Independent test / familiar opponent styles');
    const testHoldout = test(E.HOLDOUT, E.hash(seed + 6), 'Independent test / unseen opponent styles');
    const sharedStrategy = test([{ name: 'Both other humans use the learned rule', humans: [chosen.policy, chosen.policy] }], E.hash(seed + 7), 'All humans use learned rule / original bot stays fixed');
    const sensitivity = [0, 0.005].map(p => ({ oinkerProbability: p, results: test(E.HOLDOUT, E.hash(seed + 8), `Sensitivity / Oinker ${p}`, E.createModel(p)) }));
    const economics = [0, 50, 90].map(score => {
        const candidates = Array.from({ length: 100 - score }, (_, i) => {
            const target = i + 1, table = model.threshold[target];
            const expectedGain = table.values.reduce((sum, value, j) => sum + (value < 0 ? -score : value) * table.probabilities[j], 0);
            return { target, expectedGain };
        });
        candidates.sort((a, b) => b.expectedGain - a.expectedGain);
        return { bankedScore: score, ...candidates[0] };
    });
    return {
        schemaVersion: 2, seed, quick, objective: 'Maximize the tested human win probability against two varied humans and the unchanged original bot, equally weighting the training tables',
        testedPlayerRole: 'human', botPolicy: E.legacy,
        selectionTolerance: 0.002, gamesSimulated, ruleCount: ruleCount(chosen.policy),
        selected: chosen.policy, bestFixed: fixedWinner.policy,
        rules: { winningScore: 100, oinkerProbability: model.oinkerProbability, weights: Object.fromEntries(Object.entries(E.Rules.POSITIONS).map(([k, v]) => [k, v.weight])), outcomes: model.outcomes },
        trainingScenarios: scenarios, holdoutScenarios: E.HOLDOUT, stages, validation,
        testTraining, testHoldout, sharedStrategy, sensitivity, economics
    };
}

function writeResults(result, output) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
}
module.exports = { candidates, neighbors, ruleCount, search, writeResults };
