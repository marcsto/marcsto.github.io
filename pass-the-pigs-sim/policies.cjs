'use strict';

// Candidate human policies belong only to the offline simulator. The live bot
// keeps its original reach-15-then-flip-a-coin behavior.
function holdTarget(policy, scores, seat, draw = 0.5) {
    const remaining = 100 - scores[seat];
    let target;
    if (policy.kind === 'fixed' || policy.kind === 'legacy') target = policy.target || 15;
    else if (policy.kind === 'noisy') target = policy.target + Math.floor(draw * (2 * policy.spread + 1)) - policy.spread;
    else {
        let leader = 0;
        for (let i = 0; i < scores.length; i++) if (i !== seat) leader = Math.max(leader, scores[i]);
        target = policy.base;
        if (policy.kind === 'pressure') {
            for (let i = 0; i < policy.cuts.length; i++) if (leader >= policy.cuts[i]) target = policy.targets[i];
        } else if (policy.kind === 'gap') {
            if (leader - scores[seat] >= policy.gap) target += policy.raise;
            if (leader >= policy.danger) target = Math.max(target, policy.late);
        }
    }
    return Math.min(target, remaining);
}

module.exports = { holdTarget };
