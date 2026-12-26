import { blotches, flukes, line, mix, sail, section, step } from './model'
import type { Creature } from './model'

const swims: Creature['swims'] = { way: 'up-down', reach: 0.085, stiff: 2.2, waves: 0.55 }

export const harbourPorpoise: Creature = {
  body: [
    section(-0.45, 0, 0.004, 0.008), section(-0.38, 0, 0.011, 0.026), section(-0.24, 0, 0.036, 0.055), section(-0.06, 0, 0.074, 0.086),
    section(0.12, 0, 0.092, 0.1), section(0.28, 0, 0.086, 0.088), section(0.38, -0.004, 0.07, 0.07), section(0.45, -0.012, 0.048, 0.046, 0.042),
    section(0.485, -0.018, 0.028, 0.026, 0.024), section(0.5, -0.022, 0.002, 0.002),
  ],
  // A dark line runs from its short mouth to the flipper.
  paint: (x, high) => mix(mix(mix('#dfe3e1', '#87929a', step(-0.45, 0, high)), '#3a4149', step(0, 0.4, high)), '#2c3238', Math.max(line(high, -0.12 + (0.5 - x) * 2, 0.1, x, 0.44), 0.6 * line(high, -0.5 + (x - 0.27) * 1.6, 0.1, x, 0.27, 0.42))),
  shine: 0.35,
  rough: 0.12,
  fins: [
    sail([0.05, -0.08], [0.085, 0.07], [-0.045, 0.165], '#343b42', { thick: 0.016 }),
    { lead: [[0.29, -0.055, 0.06], [0.25, -0.085, 0.115], [0.19, -0.1, 0.15]], trail: [[0.21, -0.06, 0.06], [0.195, -0.085, 0.11], [0.19, -0.1, 0.15]], pair: true, colour: '#3a4149', stroke: [0, 0.012, 0] },
    flukes(-0.4, 0.125, '#343b42'),
  ],
  eye: { at: [0.4, 0.004, 0.062], radius: 0.006 },
  swims,
}

/** White under the chin and along the belly, with a branch up each side, a patch behind the eye and a grey saddle. */
function orcaPaint(x: number, high: number): ReturnType<typeof mix> {
  const patch = 1 - step(0.8, 1.1, Math.hypot((x - 0.345) / 0.052, (high - 0.3 - (x - 0.345) * 1.6) / 0.15))
  const chin = step(0.02, 0.2, x) * (1 - step(-0.42, -0.3, high))
  const belly = step(-0.3, -0.24, x) * (1 - step(-0.78, -0.68, high))
  const branch = step(-0.31, -0.27, x) * (1 - step(-0.13, -0.05, x)) * (1 - step(-0.28, -0.16, high + 2.2 * Math.max(0, x + 0.18)))
  const saddle = step(-0.2, -0.15, x) * (1 - step(-0.07, -0.02, x)) * step(0.42, 0.62, high)
  return mix(mix(mix('#101317', '#6f7a82', saddle * 0.8), '#e9eceb', Math.max(patch, chin, belly, branch)), '#101317', line(high, -0.42 + (0.5 - x) * 0.6, 0.06, x, 0.4))
}

export const orca: Creature = {
  body: [
    section(-0.46, 0, 0.004, 0.01), section(-0.38, 0, 0.014, 0.034), section(-0.24, 0, 0.046, 0.066), section(-0.06, 0, 0.086, 0.1),
    section(0.12, 0, 0.106, 0.115, 0.118), section(0.27, 0, 0.1, 0.105, 0.106), section(0.38, -0.004, 0.078, 0.08, 0.078),
    section(0.45, -0.012, 0.052, 0.054, 0.046), section(0.485, -0.02, 0.03, 0.03, 0.024), section(0.5, -0.024, 0.002, 0.002),
  ],
  paint: orcaPaint,
  shine: 0.45,
  rough: 0.08,
  fins: [
    sail([0.09, -0.07], [0.1, 0.085], [-0.015, 0.31], '#0f1215', { thick: 0.024 }),
    { lead: [[0.29, -0.06, 0.075], [0.27, -0.12, 0.155], [0.2, -0.165, 0.205], [0.14, -0.17, 0.2]], trail: [[0.17, -0.07, 0.075], [0.115, -0.115, 0.13], [0.11, -0.15, 0.17], [0.14, -0.17, 0.2]], pair: true, thick: 0.022, colour: '#101317', stroke: [0, 0.02, 0] },
    flukes(-0.41, 0.15, '#101317', '#dfe3e3'),
  ],
  eye: { at: [0.405, -0.004, 0.069], radius: 0.005 },
  swims,
}

export const humpback: Creature = {
  body: [
    section(-0.45, 0.01, 0.005, 0.012), section(-0.38, 0.01, 0.014, 0.03), section(-0.25, 0.008, 0.045, 0.055, 0.058), section(-0.08, 0.002, 0.085, 0.085, 0.1),
    section(0.1, 0, 0.11, 0.09, 0.125, 2.2), section(0.26, 0, 0.112, 0.082, 0.13, 2.3), section(0.38, 0.004, 0.09, 0.056, 0.1, 2.3),
    section(0.46, 0.012, 0.055, 0.03, 0.06, 2.3), section(0.49, 0.016, 0.03, 0.016, 0.03), section(0.5, 0.018, 0.002, 0.002),
  ],
  paint: (x, high) => {
    // Folds in the throat, from the chin to the navel.
    const folds = step(-0.02, 0.08, x) * (1 - step(-0.4, -0.22, high))
    const fold = 0.5 + 0.5 * Math.cos(Math.acos(Math.max(-1, Math.min(1, high))) * 36)
    const skin = mix(mix('#272d33', '#39424a', blotches(x * 24, high * 4)), '#aab3b4', folds * (0.25 + 0.6 * fold))
    // The mouth is as long as the head and turns down in front of the eye.
    return mix(skin, '#14181b', line(high, 0.12 - 2.6 * (0.5 - x) * (0.5 - x) - 3 * Math.max(0, 0.37 - x), 0.05, x, 0.335))
  },
  shine: 0.3,
  rough: 0.3,
  fins: [
    sail([-0.08, -0.23], [0.082, 0.056], [-0.175, 0.105], '#242a30', { thick: 0.024 }),
    { lead: [[0.23, -0.06, 0.09], [0.2, -0.1, 0.2], [0.11, -0.14, 0.31], [-0.01, -0.165, 0.38]], trail: [[0.14, -0.065, 0.09], [0.115, -0.1, 0.19], [0.05, -0.14, 0.29], [-0.01, -0.165, 0.38]], pair: true, thick: 0.02, colour: '#7f8a8e', under: '#dde2e1', stroke: [0, 0.06, 0] },
    flukes(-0.41, 0.17, '#272d33', '#c9cfce'),
  ],
  eye: { at: [0.335, -0.022, 0.1], radius: 0.005 },
  knobs: [0.47, 0.44, 0.405, 0.37, 0.33].flatMap((x, i) => [
    { at: [x, 0.03 + (0.47 - x) * 0.28, 0], radius: 0.0055 },
    { at: [x - 0.012, 0.022 + (0.47 - x) * 0.24, 0.022 + i * 0.007], radius: 0.005 },
  ]),
  swims,
}

export const spermWhale: Creature = {
  body: [
    section(-0.45, 0, 0.005, 0.01), section(-0.38, 0, 0.014, 0.028), section(-0.27, 0, 0.042, 0.055, 0.052), section(-0.12, 0, 0.076, 0.08),
    section(0.05, 0, 0.094, 0.094, 0.098, 2.2), section(0.2, 0.004, 0.09, 0.094, 0.084, 2.7), section(0.36, 0.01, 0.082, 0.092, 0.07, 3.2),
    section(0.47, 0.014, 0.07, 0.084, 0.058, 3.4), section(0.492, 0.016, 0.056, 0.07, 0.046, 3), section(0.5, 0.018, 0.002, 0.002),
  ],
  paint: (x, high) => {
    const wrinkled = (1 - step(0.12, 0.22, x)) * blotches(x * 95 + 2 * blotches(x * 20, high * 4), high * 2.2)
    const scars = x > 0.2 && blotches(x * 60 + high * 20, high * 14 - x * 30) > 0.9 ? 0.25 : 0
    return mix(mix(mix('#504e4c', '#353434', wrinkled * 0.8), '#8b8a85', scars), '#b9b5ab', step(0.2, 0.26, x) * (1 - step(-0.82, -0.62, high)))
  },
  shine: 0.25,
  rough: 0.35,
  fins: [
    sail([-0.07, -0.21], [0.078, 0.058], [-0.15, 0.108], '#403f3e', { thick: 0.034 }),
    { lead: [[0.2, -0.06, 0.075], [0.18, -0.09, 0.12], [0.13, -0.105, 0.145]], trail: [[0.13, -0.06, 0.075], [0.105, -0.085, 0.11], [0.13, -0.105, 0.145]], pair: true, thick: 0.02, colour: '#444341', stroke: [0, 0.012, 0] },
    flukes(-0.41, 0.15, '#424140'),
  ],
  // A thin lower jaw, white around the mouth.
  arms: [{ path: [[0.17, -0.07, 0], [0.24, -0.088, 0], [0.34, -0.082, 0], [0.44, -0.066, 0]], radius: [0.022, 0.012, 0.006], colour: '#a9a59b' }],
  eye: { at: [0.215, -0.042, 0.086], radius: 0.004 },
  knobs: [-0.215, -0.25, -0.285, -0.315].map((x) => ({ at: [x, 0.062 + (x + 0.215) * 0.28, 0], radius: 0.008 })),
  swims,
}

export const bottlenoseWhale: Creature = {
  body: [
    section(-0.46, 0, 0.004, 0.009), section(-0.38, 0, 0.013, 0.024), section(-0.26, 0, 0.042, 0.05), section(-0.08, 0, 0.076, 0.078),
    section(0.1, 0, 0.086, 0.086, 0.09), section(0.28, 0, 0.078, 0.082, 0.084), section(0.38, 0, 0.066, 0.078, 0.072), section(0.425, -0.004, 0.054, 0.068, 0.054),
    section(0.445, -0.014, 0.036, 0.044, 0.034), section(0.455, -0.03, 0.024, 0.022, 0.018), section(0.488, -0.034, 0.015, 0.012), section(0.5, -0.034, 0.002, 0.002),
  ],
  paint: (x, high) => {
    const skin = mix(mix('#b7ad9a', '#6a6256', step(-0.8, 0.1, high)), '#c0b7a5', 0.75 * step(0.33, 0.44, x) + 0.25 * step(0.6, 0.85, blotches(x * 40, high * 5)))
    return mix(skin, '#4b443a', line(high, -0.05 - (0.5 - x) * 3.5, 0.12, x, 0.42))
  },
  shine: 0.3,
  rough: 0.25,
  fins: [
    sail([-0.13, -0.21], [0.072, 0.056], [-0.215, 0.125], '#5b5449', { thick: 0.018 }),
    { lead: [[0.3, -0.055, 0.058], [0.265, -0.085, 0.095], [0.22, -0.1, 0.115]], trail: [[0.245, -0.058, 0.058], [0.225, -0.08, 0.09], [0.22, -0.1, 0.115]], pair: true, colour: '#5b5449', stroke: [0, 0.01, 0] },
    flukes(-0.415, 0.125, '#5b5449'),
  ],
  eye: { at: [0.375, -0.014, 0.066], radius: 0.005 },
  swims,
}
