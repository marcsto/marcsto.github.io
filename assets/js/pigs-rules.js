/* Shared by the multiplayer game and the offline strategy simulator. */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.PigsRules = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
    'use strict';
    const WINNING_SCORE = 100;
    const OINKER_PROBABILITY = 0.001;
    const POSITIONS = Object.freeze({
        SIDER_NO_DOT: { name: 'Sider (No Dot)', value: 0, weight: 30, img: 'images/pigs/sider.png' },
        SIDER_DOT_UP: { name: 'Sider (Dot Up)', value: 0, weight: 30, img: 'images/pigs/sider_dot.png' },
        RAZORBACK: { name: 'Razorback', value: 5, weight: 20, img: 'images/pigs/razorback.png' },
        TROTTER: { name: 'Trotter', value: 5, weight: 9, img: 'images/pigs/trotter.png' },
        SNOUT: { name: 'Snout', value: 10, weight: 3, img: 'images/pigs/snout.png' },
        JOWLER: { name: 'Leaning Jowler', value: 15, weight: 1, img: 'images/pigs/leaning_jowler.png' }
    });
    const TOTAL_WEIGHT = Object.values(POSITIONS).reduce((sum, position) => sum + position.weight, 0);

    function getPigPosition(random = Math.random) {
        const draw = random() * TOTAL_WEIGHT;
        let cumulative = 0;
        for (const [key, position] of Object.entries(POSITIONS)) {
            cumulative += position.weight;
            if (draw < cumulative) return key;
        }
        return 'JOWLER';
    }

    function rollDice(random = Math.random) {
        if (random() < OINKER_PROBABILITY) return { type: 'OINKER' };
        return { type: 'NORMAL', pig1: getPigPosition(random), pig2: getPigPosition(random) };
    }

    function calculateResult(roll) {
        if (roll.type === 'OINKER') {
            return { score: 0, text: "Makin' Bacon! (Touching Pigs)", effect: 'OINKER' };
        }
        const p1 = POSITIONS[roll.pig1];
        const p2 = POSITIONS[roll.pig2];
        const side1 = roll.pig1.startsWith('SIDER_');
        const side2 = roll.pig2.startsWith('SIDER_');
        if (side1 && side2) {
            return roll.pig1 === roll.pig2
                ? { score: 1, text: 'Sider Point! (Double Sider)', effect: 'CONTINUE' }
                : { score: 0, text: 'PIG OUT! (Mixed Siders)', effect: 'PIG_OUT' };
        }
        if (roll.pig1 === roll.pig2) {
            return { score: (p1.value + p2.value) * 2, text: `Double ${p1.name}!`, effect: 'CONTINUE' };
        }
        return { score: p1.value + p2.value, text: `${p1.name} + ${p2.name}`, effect: 'CONTINUE' };
    }

    // Enumerate all 36 ordered pig pairs, plus the independent Oinker override.
    function outcomeDistribution(oinkerProbability = OINKER_PROBABILITY) {
        if (!(oinkerProbability >= 0 && oinkerProbability < 1)) throw new RangeError('Invalid Oinker probability');
        const outcomes = new Map([['OINKER:0', { effect: 'OINKER', score: 0, probability: oinkerProbability }]]);
        for (const [pig1, p1] of Object.entries(POSITIONS)) {
            for (const [pig2, p2] of Object.entries(POSITIONS)) {
                const result = calculateResult({ type: 'NORMAL', pig1, pig2 });
                const key = `${result.effect}:${result.score}`;
                if (!outcomes.has(key)) outcomes.set(key, { effect: result.effect, score: result.score, probability: 0 });
                outcomes.get(key).probability += (1 - oinkerProbability) * p1.weight * p2.weight / TOTAL_WEIGHT ** 2;
            }
        }
        return [...outcomes.values()];
    }
    return { WINNING_SCORE, OINKER_PROBABILITY, POSITIONS, TOTAL_WEIGHT, getPigPosition, rollDice, calculateResult, outcomeDistribution };
});
