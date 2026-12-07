/**
 * Clean inline SVG exercise posture illustrations for the Guided Coach view.
 * Styled to blend seamlessly with the dark workout tracker palette.
 */

const VISUALS = {
  "bench": {
    caption: "Neutral / 30–45° elbows · Stop at bench height",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="28" y="82" width="152" height="10" rx="5" fill="#233344"/>
      <rect x="46" y="92" width="10" height="20" rx="3" fill="#1a2634"/>
      <rect x="150" y="92" width="10" height="20" rx="3" fill="#1a2634"/>
      <circle cx="52" cy="70" r="10" stroke="#4dc6d8" stroke-width="3"/>
      <path d="M64 74 H134" stroke="#4dc6d8" stroke-width="6" stroke-linecap="round"/>
      <path d="M134 74 L158 76 L166 106" stroke="#4dc6d8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M84 72 L84 36" stroke="#78e0b8" stroke-width="5" stroke-linecap="round"/>
      <path d="M104 72 L104 36" stroke="#78e0b8" stroke-width="5" stroke-linecap="round"/>
      <rect x="73" y="28" width="22" height="10" rx="4" fill="#f4b85e"/>
      <rect x="93" y="28" width="22" height="10" rx="4" fill="#f4b85e"/>
      <path d="M84 22 V10 M79 15 L84 10 L89 15" stroke="#78e0b8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="20" y1="80" x2="200" y2="80" stroke="#31c48d" stroke-dasharray="4 4" stroke-opacity="0.45"/>
    </svg>`
  },
  "row": {
    caption: "Chest supported on incline · Pull elbows to hips",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M56 98 L134 52" stroke="#233344" stroke-width="11" stroke-linecap="round"/>
      <path d="M74 88 L74 110 M122 60 L122 110" stroke="#1a2634" stroke-width="7" stroke-linecap="round"/>
      <circle cx="144" cy="36" r="10" stroke="#78bdf4" stroke-width="3"/>
      <path d="M134 44 L80 78 L58 106" stroke="#78bdf4" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M120 54 L106 88" stroke="#78e0b8" stroke-width="5" stroke-linecap="round"/>
      <rect x="96" y="88" width="22" height="10" rx="4" fill="#f4b85e"/>
      <path d="M107 82 V66 M102 71 L107 66 L112 71" stroke="#78e0b8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  },
  "rdl": {
    caption: "Soft knees · Flat back · Stop above heel tingling",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="26" y1="108" x2="194" y2="108" stroke="#2a3846" stroke-width="2"/>
      <circle cx="148" cy="34" r="10" stroke="#d9975f" stroke-width="3"/>
      <path d="M138 40 L92 58" stroke="#d9975f" stroke-width="6" stroke-linecap="round"/>
      <path d="M92 58 L104 82 L98 106" stroke="#d9975f" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M126 46 L124 80" stroke="#78e0b8" stroke-width="5" stroke-linecap="round"/>
      <rect x="112" y="78" width="24" height="10" rx="4" fill="#f4b85e"/>
      <path d="M74 58 H54 M60 53 L54 58 L60 63" stroke="#78e0b8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="94" y1="84" x2="156" y2="84" stroke="#31c48d" stroke-dasharray="4 4" stroke-opacity="0.5"/>
    </svg>`
  },
  "squat": {
    caption: "Slightly wider stance · Toes turned out 15–30°",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="26" y1="108" x2="194" y2="108" stroke="#2a3846" stroke-width="2"/>
      <circle cx="114" cy="30" r="10" stroke="#47d296" stroke-width="3"/>
      <path d="M110 42 L94 74" stroke="#47d296" stroke-width="6" stroke-linecap="round"/>
      <path d="M94 74 L126 78 L120 106" stroke="#47d296" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M108 48 L128 54" stroke="#78e0b8" stroke-width="5" stroke-linecap="round"/>
      <rect x="125" y="45" width="12" height="20" rx="4" fill="#f4b85e"/>
      <path d="M94 86 V100" stroke="#47d296" stroke-dasharray="3 3" stroke-opacity="0.5"/>
    </svg>`
  },
  "founder": {
    caption: "Hip hinge back · Long flat spine · Breathe & hold",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="26" y1="108" x2="194" y2="108" stroke="#2a3846" stroke-width="2"/>
      <circle cx="144" cy="34" r="10" stroke="#f4c56f" stroke-width="3"/>
      <path d="M134 40 L90 60" stroke="#f4c56f" stroke-width="6" stroke-linecap="round"/>
      <path d="M90 60 L102 84 L96 106" stroke="#f4c56f" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M126 44 L164 28" stroke="#78e0b8" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M74 60 H56 M62 55 L56 60 L62 65" stroke="#78e0b8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  },
  "side-plank": {
    caption: "Straight line ear → hip → knee/ankle · Brace ribs",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="22" y1="102" x2="198" y2="102" stroke="#2a3846" stroke-width="2"/>
      <circle cx="58" cy="48" r="10" stroke="#f4c56f" stroke-width="3"/>
      <path d="M68 54 L168 96" stroke="#f4c56f" stroke-width="6" stroke-linecap="round"/>
      <path d="M76 58 L70 98 H94" stroke="#78e0b8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M118 88 V72 M113 77 L118 72 L123 77" stroke="#31c48d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  },
  "hang": {
    caption: "Neutral grip · Feet take 50–70% weight · Gentle decompression",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="56" y1="14" x2="164" y2="14" stroke="#a7b3bc" stroke-width="5" stroke-linecap="round"/>
      <line x1="30" y1="110" x2="190" y2="110" stroke="#2a3846" stroke-width="2"/>
      <path d="M96 16 V42 M124 16 V42" stroke="#78e0b8" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="110" cy="44" r="9" stroke="#5cd6c8" stroke-width="3"/>
      <path d="M110 54 V84" stroke="#5cd6c8" stroke-width="6" stroke-linecap="round"/>
      <path d="M106 84 L98 98 L102 108 M114 84 L122 98 L118 108" stroke="#5cd6c8" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M148 64 V86 M143 80 L148 86 L153 80" stroke="#31c48d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  },
  "glute-bridge": {
    caption: "Toes slightly out · Squeeze glutes 2s at top",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="22" y1="102" x2="198" y2="102" stroke="#2a3846" stroke-width="2"/>
      <circle cx="52" cy="92" r="9" stroke="#5cd6c8" stroke-width="3"/>
      <path d="M64 96 L124 62 L156 100" stroke="#5cd6c8" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M114 54 V38 M109 43 L114 38 L119 43" stroke="#78e0b8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="134" y="68" width="12" height="8" rx="3" fill="#f4b85e" transform="rotate(42 134 68)"/>
    </svg>`
  },
  "band-pull": {
    caption: "Ribs down · Squeeze shoulder blades · Control return",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="110" cy="28" r="10" stroke="#5cd6c8" stroke-width="3"/>
      <path d="M110 40 V88 M104 88 L98 112 M116 88 L122 112" stroke="#5cd6c8" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M56 54 H164" stroke="#f4b85e" stroke-width="4" stroke-linecap="round"/>
      <path d="M110 50 L62 54 M110 50 L158 54" stroke="#78e0b8" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M50 54 H36 M42 49 L36 54 L42 59 M170 54 H184 M178 49 L184 54 L178 59" stroke="#31c48d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  },
  "band-er": {
    caption: "Elbow pinned to ribs · Smooth external rotation · No catching",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="110" cy="28" r="10" stroke="#5cd6c8" stroke-width="3"/>
      <path d="M110 40 V92 M104 92 L98 112 M116 92 L122 112" stroke="#5cd6c8" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M122 50 V72 H158" stroke="#78e0b8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="46" y1="72" x2="158" y2="72" stroke="#f4b85e" stroke-width="3.5" stroke-dasharray="5 3"/>
      <path d="M150 60 C164 60 168 68 168 76" stroke="#31c48d" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`
  },
  "clamshell": {
    caption: "Pelvis quiet · Open top knee against hip band",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="24" y1="102" x2="196" y2="102" stroke="#2a3846" stroke-width="2"/>
      <circle cx="52" cy="86" r="9" stroke="#5cd6c8" stroke-width="3"/>
      <path d="M64 88 H114 L152 98 L128 100" stroke="#5cd6c8" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M114 88 L150 62 L132 96" stroke="#78e0b8" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="138" y1="72" x2="142" y2="94" stroke="#f4b85e" stroke-width="4" stroke-linecap="round"/>
    </svg>`
  },
  "pallof": {
    caption: "Press band straight out · Hold 2s resisting twist",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="122" cy="28" r="10" stroke="#f4c56f" stroke-width="3"/>
      <path d="M122 40 V88 M114 88 L108 112 M130 88 L136 112" stroke="#f4c56f" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M122 56 H166" stroke="#78e0b8" stroke-width="5" stroke-linecap="round"/>
      <line x1="34" y1="56" x2="166" y2="56" stroke="#f4b85e" stroke-width="3.5" stroke-dasharray="5 3"/>
      <rect x="28" y="34" width="8" height="44" rx="3" fill="#233344"/>
    </svg>`
  },
  "calf-raise": {
    caption: "Flat floor · Slow 3s up, 1s pause, 3s down",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="34" y1="106" x2="186" y2="106" stroke="#2a3846" stroke-width="2"/>
      <circle cx="110" cy="24" r="9" stroke="#5cd6c8" stroke-width="3"/>
      <path d="M110 34 V72 M104 72 L104 96 L116 104 M116 72 L116 96 L128 104" stroke="#5cd6c8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M74 96 V76 M69 81 L74 76 L79 81" stroke="#78e0b8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  },
  "bike": {
    caption: "Zone 2 conversational pace · Upright handlebars",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="64" cy="86" r="22" stroke="#7bdc7b" stroke-width="4"/>
      <circle cx="156" cy="86" r="22" stroke="#7bdc7b" stroke-width="4"/>
      <path d="M64 86 L104 86 L132 48 H84 Z" stroke="#4dc6d8" stroke-width="4" stroke-linejoin="round"/>
      <path d="M132 48 L148 34 H164 M84 48 L76 38 H92" stroke="#a7b3bc" stroke-width="4" stroke-linecap="round"/>
    </svg>`
  },
  "vr": {
    caption: "Zone 3–4 cardio · Skip deep lunges/twisting in Phase 1",
    svg: `<svg viewBox="0 0 220 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="64" y="34" width="92" height="44" rx="16" stroke="#d785ef" stroke-width="4"/>
      <path d="M88 78 C96 66 124 66 132 78" stroke="#d785ef" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="94" cy="54" r="7" fill="#78e0b8" fill-opacity="0.35" stroke="#78e0b8" stroke-width="2.5"/>
      <circle cx="126" cy="54" r="7" fill="#78e0b8" fill-opacity="0.35" stroke="#78e0b8" stroke-width="2.5"/>
      <path d="M40 56 H58 M162 56 H180" stroke="#a7b3bc" stroke-width="4" stroke-linecap="round"/>
    </svg>`
  }
};

export function getExerciseVisual(key) {
  return VISUALS[key] || VISUALS["band-pull"];
}
