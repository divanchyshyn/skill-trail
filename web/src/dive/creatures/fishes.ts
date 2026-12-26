import { blotches, dots, gill, line, mix, sail, section, step, tailHalf } from './model'
import type { Creature, Fin } from './model'

const swims: Creature['swims'] = { way: 'sideways', reach: 0.075, stiff: 1.8, waves: 0.75 }

const breastFin = (x: number, y: number, z: number, long: number, colour: string): Fin => ({
  lead: [[x, y, z], [x - long * 0.45, y - long * 0.05, z + long * 0.38], [x - long, y - long * 0.3, z + long * 0.5]],
  trail: [[x - 0.012, y - long * 0.32, z], [x - long * 0.5, y - long * 0.4, z + long * 0.3], [x - long, y - long * 0.3, z + long * 0.5]],
  thick: 0.006,
  pair: true,
  colour,
  stroke: [0, long * 0.12, long * 0.1],
})

const bellyFin = (x: number, y: number, z: number, long: number, colour: string): Fin => ({
  lead: [[x, y, z], [x - long * 0.35, y - long * 0.5, z + long * 0.2], [x - long * 0.75, y - long * 0.75, z + long * 0.25]],
  trail: [[x - long * 0.4, y, z], [x - long * 0.55, y - long * 0.4, z + long * 0.15], [x - long * 0.75, y - long * 0.75, z + long * 0.25]],
  thick: 0.006,
  pair: true,
  colour,
})

export const cod: Creature = {
  body: [
    section(-0.42, 0, 0.006, 0.024), section(-0.3, 0, 0.02, 0.042), section(-0.12, 0, 0.052, 0.085, 0.08), section(0.08, 0, 0.074, 0.118, 0.112),
    section(0.24, 0, 0.078, 0.102, 0.104), section(0.36, -0.008, 0.066, 0.07, 0.074), section(0.45, -0.02, 0.042, 0.042, 0.04), section(0.488, -0.028, 0.022, 0.02, 0.018),
    section(0.5, -0.03, 0.002, 0.002),
  ],
  paint: (x, high) => {
    const spotted = step(0.5, 0.72, blotches(x * 38, high * 7))
    const skin = mix(mix('#d9d6c8', '#a19a78', step(-0.55, 0.05, high)), '#5f5738', step(0.05, 0.75, high) * 0.7 + spotted * step(-0.3, 0.2, high) * 0.4)
    const lined = mix(skin, '#e6e2d0', 0.8 * line(high, 0.18 + 0.34 * step(-0.05, 0.22, x), 0.13, x, -0.45, 0.28))
    return mix(lined, '#3c3722', Math.max(0.7 * gill(x, high, 0.285), line(high, -0.22 - (0.5 - x) * 2, 0.1, x, 0.432)))
  },
  shine: 0.25,
  rough: 0.3,
  fins: [
    sail([0.2, 0.06], [0.095, 0.11], [0.09, 0.185], '#6b6344'),
    sail([0.04, -0.14], [0.112, 0.072], [-0.06, 0.158], '#6b6344'),
    sail([-0.155, -0.31], [0.068, 0.036], [-0.26, 0.105], '#6b6344'),
    sail([0.0, -0.14], [-0.105, -0.07], [-0.1, -0.15], '#8b8464'),
    sail([-0.155, -0.31], [-0.064, -0.036], [-0.255, -0.1], '#8b8464'),
    { lead: [[-0.4, 0.02, 0], [-0.45, 0.05, 0], [-0.5, 0.078, 0]], trail: [[-0.4, -0.02, 0], [-0.45, -0.05, 0], [-0.485, -0.076, 0]], thick: 0.01, colour: '#6b6344' },
    breastFin(0.24, 0, 0.074, 0.11, '#85805f'),
    bellyFin(0.27, -0.09, 0.03, 0.09, '#a39d82'),
  ],
  // The barbel under its chin.
  arms: [{ path: [[0.462, -0.056, 0], [0.468, -0.075, 0], [0.462, -0.092, 0]], radius: [0.0035, 0.0028, 0.0015], colour: '#b5ad8c' }],
  eye: { at: [0.415, 0.004, 0.05], radius: 0.015, ring: '#94803f' },
  swims,
}

export const saithe: Creature = {
  body: [
    section(-0.4, 0, 0.006, 0.02), section(-0.28, 0, 0.02, 0.038), section(-0.1, 0, 0.048, 0.078), section(0.08, 0, 0.064, 0.105),
    section(0.24, 0, 0.066, 0.092), section(0.38, -0.004, 0.05, 0.06), section(0.46, -0.008, 0.028, 0.032, 0.034), section(0.5, -0.012, 0.002, 0.002),
  ],
  paint: (x, high) => {
    const lined = mix(mix(mix('#d3d9d8', '#8d9b9b', step(-0.4, 0.1, high)), '#263630', step(0.1, 0.5, high)), '#dfe5e2', 0.85 * line(high, 0.16, 0.12, x, -0.45, 0.3))
    return mix(lined, '#1d2724', Math.max(0.6 * gill(x, high, 0.3), line(high, 0.1 - (0.5 - x) * 3, 0.12, x, 0.445)))
  },
  shine: 0.55,
  rough: 0.1,
  fins: [
    sail([0.2, 0.09], [0.088, 0.1], [0.115, 0.175], '#2f3e38'),
    sail([0.07, -0.12], [0.1, 0.07], [-0.03, 0.148], '#2f3e38'),
    sail([-0.135, -0.29], [0.064, 0.034], [-0.22, 0.1], '#2f3e38'),
    sail([0.06, -0.12], [-0.1, -0.07], [-0.02, -0.142], '#93a09f'),
    sail([-0.135, -0.29], [-0.062, -0.034], [-0.22, -0.095], '#93a09f'),
    tailHalf(-0.38, -0.44, [-0.5, 0.105], '#2f3e38'),
    tailHalf(-0.38, -0.44, [-0.5, -0.105], '#2f3e38'),
    breastFin(0.24, -0.01, 0.062, 0.1, '#5a6966'),
    bellyFin(0.27, -0.082, 0.024, 0.06, '#b8c1c0'),
  ],
  eye: { at: [0.42, 0.012, 0.038], radius: 0.013, ring: '#8f9a97' },
  swims,
}

export const salmon: Creature = {
  body: [
    section(-0.4, 0, 0.007, 0.034), section(-0.28, 0, 0.02, 0.046), section(-0.1, 0, 0.044, 0.078, 0.08), section(0.08, 0, 0.058, 0.1),
    section(0.24, 0, 0.058, 0.088, 0.09), section(0.38, -0.002, 0.044, 0.056, 0.06), section(0.46, -0.008, 0.026, 0.03, 0.032), section(0.5, -0.012, 0.002, 0.002),
  ],
  paint: (x, high) => {
    const spots = dots(x * 62, high * 8, 0.42) * step(0.05, 0.25, high)
    const lines = Math.max(0.5 * gill(x, high, 0.31), line(high, -(0.5 - x) * 3, 0.1, x, 0.425))
    return mix(mix(mix('#e4e8e8', '#aeb9bd', step(-0.4, 0.15, high)), '#3e5660', step(0.2, 0.62, high)), '#12181b', Math.max(spots, lines))
  },
  shine: 0.85,
  rough: 0.06,
  fins: [
    sail([0.16, 0.0], [0.09, 0.09], [0.06, 0.168], '#46585f'),
    sail([-0.22, -0.25], [0.052, 0.046], [-0.265, 0.075], '#46585f', { thick: 0.01 }),
    sail([-0.14, -0.27], [-0.072, -0.046], [-0.24, -0.12], '#8b989c'),
    tailHalf(-0.38, -0.47, [-0.5, 0.108], '#3a4a51', 0.032),
    tailHalf(-0.38, -0.47, [-0.5, -0.108], '#3a4a51', 0.032),
    breastFin(0.28, -0.055, 0.046, 0.1, '#7c8a8f'),
    bellyFin(0.05, -0.092, 0.022, 0.075, '#9aa7ab'),
  ],
  eye: { at: [0.42, 0.012, 0.035], radius: 0.01, ring: '#a39c78' },
  swims,
}

const FINLETS = [-0.19, -0.222, -0.254, -0.284, -0.312, -0.338, -0.362]

export const bluefinTuna: Creature = {
  body: [
    section(-0.42, 0, 0.012, 0.01), section(-0.36, 0, 0.02, 0.02), section(-0.24, 0, 0.048, 0.062), section(-0.06, 0, 0.09, 0.118),
    section(0.1, 0, 0.108, 0.14), section(0.24, 0, 0.1, 0.122, 0.126), section(0.38, -0.004, 0.066, 0.076, 0.082), section(0.46, -0.014, 0.034, 0.036, 0.04), section(0.5, -0.024, 0.002, 0.002),
  ],
  paint: (x, high) => mix(mix(mix('#dfe4e7', '#a3b0ba', step(-0.6, 0.15, high)), '#14233c', step(0.2, 0.5, high)), '#1c2838', Math.max(0.6 * gill(x, high, 0.285, 0.7), line(high, -(0.5 - x) * 3.4, 0.1, x, 0.42))),
  shine: 0.95,
  rough: 0.05,
  fins: [
    sail([0.21, 0.02], [0.122, 0.13], [0.16, 0.2], '#22324a'),
    { ...sail([0.0, -0.1], [0.13, 0.1], [-0.13, 0.24], '#5d5a3c'), trail: [[-0.1, 0.1, 0], [-0.08, 0.16, 0], [-0.13, 0.24, 0]] },
    { ...sail([-0.05, -0.14], [-0.115, -0.09], [-0.17, -0.22], '#8f8a5a'), trail: [[-0.14, -0.09, 0], [-0.12, -0.14, 0], [-0.17, -0.22, 0]] },
    ...FINLETS.flatMap((x) => [1, -1].map((up) => sail([x, x - 0.014], [up * (0.092 + (x + 0.19) * 0.42), up * (0.086 + (x + 0.19) * 0.42)], [x - 0.026, up * (0.112 + (x + 0.19) * 0.42)], '#c8a02c', { thick: 0.005 }))),
    // Like a new moon.
    ...[1, -1].map((up): Fin => ({ lead: [[-0.4, up * 0.008, 0], [-0.44, up * 0.075, 0], [-0.5, up * 0.155, 0]], trail: [[-0.435, 0, 0], [-0.455, up * 0.06, 0], [-0.5, up * 0.155, 0]], thick: 0.014, colour: '#1b2a42' })),
    { ...breastFin(0.25, -0.01, 0.094, 0.18, '#24344c'), stroke: [0, 0.008, 0] },
    bellyFin(0.24, -0.118, 0.02, 0.08, '#7e8b96'),
  ],
  eye: { at: [0.41, 0.012, 0.055], radius: 0.013, ring: '#8d989e' },
  // Only the tail moves; the rest is stiff, and fast.
  swims: { way: 'sideways', reach: 0.07, stiff: 3, waves: 0.5 },
}

const sharkSwims: Creature['swims'] = { way: 'sideways', reach: 0.09, stiff: 1.5, waves: 0.85 }

export const greenlandShark: Creature = {
  body: [
    section(-0.4, 0.022, 0.012, 0.018), section(-0.3, 0.012, 0.028, 0.034), section(-0.16, 0.004, 0.06, 0.066, 0.068), section(0.02, 0, 0.088, 0.09, 0.094),
    section(0.2, 0, 0.098, 0.094, 0.098), section(0.34, 0, 0.086, 0.076, 0.082), section(0.43, 0, 0.06, 0.054, 0.056), section(0.48, 0, 0.034, 0.03, 0.03), section(0.5, 0, 0.002, 0.002),
  ],
  paint: (x, high) => {
    // Gill slits, five in a row.
    const slits = x > 0.218 && x < 0.292 && Math.abs(high + 0.2) < 0.28 ? step(0.55, 0.95, Math.cos((x - 0.225) * 420)) : 0
    return mix(mix('#6b6660', '#544f4a', 0.5 * step(-0.2, 0.6, high) + 0.6 * blotches(x * 26, high * 5)), '#2a2725', Math.max(slits * 0.8, 0.7 * line(high, -0.62, 0.06, x, 0.38, 0.46)))
  },
  shine: 0.12,
  rough: 0.5,
  fins: [
    sail([0.0, -0.085], [0.086, 0.076], [-0.075, 0.128], '#57524d', { thick: 0.016 }),
    sail([-0.22, -0.28], [0.056, 0.046], [-0.285, 0.082], '#57524d', { thick: 0.012 }),
    { lead: [[-0.38, 0.038, 0], [-0.44, 0.095, 0], [-0.5, 0.155, 0]], trail: [[-0.42, 0.004, 0], [-0.455, 0.055, 0], [-0.5, 0.155, 0]], thick: 0.014, colour: '#57524d' },
    { lead: [[-0.375, 0.008, 0], [-0.4, -0.03, 0], [-0.425, -0.072, 0]], trail: [[-0.425, 0.024, 0], [-0.432, -0.02, 0], [-0.425, -0.072, 0]], thick: 0.012, colour: '#57524d' },
    { ...breastFin(0.2, -0.05, 0.08, 0.13, '#5f5a54'), thick: 0.014 },
    bellyFin(-0.19, -0.056, 0.03, 0.07, '#5f5a54'),
  ],
  eye: { at: [0.42, 0.014, 0.057], radius: 0.005 },
  swims: sharkSwims,
}

export const spinyDogfish: Creature = {
  body: [
    section(-0.36, 0.008, 0.008, 0.012), section(-0.24, 0.004, 0.02, 0.024), section(-0.08, 0, 0.042, 0.046, 0.05), section(0.08, 0, 0.058, 0.058, 0.068),
    section(0.22, 0, 0.062, 0.056, 0.064), section(0.34, 0, 0.056, 0.044, 0.046), section(0.44, 0, 0.036, 0.026, 0.026), section(0.49, 0, 0.012, 0.01), section(0.5, 0, 0.002, 0.002),
  ],
  paint: (x, high) => {
    const spots = dots(x * 30, high * 4, 0.42, 0.24) * step(0.02, 0.1, high) * (1 - step(0.75, 0.9, high))
    const slits = x > 0.245 && x < 0.302 && Math.abs(high + 0.15) < 0.26 ? step(0.5, 0.95, Math.cos((x - 0.25) * 520)) : 0
    return mix(mix(mix('#dcdedb', '#636c72', step(-0.4, 0, high)), '#e8ebe8', spots), '#2f363a', Math.max(slits * 0.75, 0.6 * line(high, -0.7, 0.06, x, 0.39, 0.44)))
  },
  shine: 0.25,
  rough: 0.15,
  fins: [
    sail([0.1, 0.02], [0.054, 0.05], [0.04, 0.106], '#545d63', { thick: 0.01 }),
    sail([-0.17, -0.225], [0.03, 0.026], [-0.215, 0.066], '#545d63', { thick: 0.009 }),
    { lead: [[-0.34, 0.016, 0], [-0.42, 0.055, 0], [-0.5, 0.085, 0]], trail: [[-0.37, -0.004, 0], [-0.43, 0.022, 0], [-0.5, 0.085, 0]], thick: 0.009, colour: '#545d63' },
    { lead: [[-0.335, 0, 0], [-0.36, -0.035, 0], [-0.385, -0.06, 0]], trail: [[-0.38, 0.006, 0], [-0.39, -0.028, 0], [-0.385, -0.06, 0]], thick: 0.008, colour: '#545d63' },
    { ...breastFin(0.24, -0.035, 0.05, 0.12, '#5d666c'), thick: 0.01 },
    bellyFin(-0.06, -0.042, 0.02, 0.055, '#8b9396'),
  ],
  // The spines in front of both back fins.
  arms: [
    { path: [[0.106, 0.05, 0], [0.094, 0.07, 0], [0.08, 0.086, 0]], radius: [0.003, 0.002, 0.0008], colour: '#c9ccc8' },
    { path: [[-0.166, 0.026, 0], [-0.178, 0.042, 0], [-0.192, 0.056, 0]], radius: [0.003, 0.002, 0.0008], colour: '#c9ccc8' },
  ],
  eye: { at: [0.415, 0.008, 0.043], radius: 0.01, ring: '#8ba08b' },
  swims: sharkSwims,
}

export const grenadier: Creature = {
  body: [
    section(-0.5, 0, 0.001, 0.002), section(-0.32, 0, 0.01, 0.026, 0.024), section(-0.1, 0, 0.028, 0.056, 0.052), section(0.1, 0, 0.05, 0.08, 0.076),
    section(0.25, 0, 0.066, 0.09, 0.084), section(0.36, 0, 0.062, 0.07, 0.066), section(0.44, 0.002, 0.044, 0.044, 0.044), section(0.485, 0.008, 0.018, 0.018), section(0.5, 0.012, 0.002, 0.002),
  ],
  paint: (x, high) => mix(mix('#857a78', '#5d5352', step(-0.3, 0.5, high)), '#3c3433', Math.max(0.45 * blotches(x * 45, high * 9) + 0.3 * step(0.28, 0.4, x), gill(x, high, 0.29), line(high, -0.75, 0.08, x, 0.39, 0.46))),
  shine: 0.2,
  rough: 0.35,
  fins: [
    sail([0.26, 0.19], [0.082, 0.082], [0.2, 0.165], '#4a4140'),
    { lead: [[0.08, -0.07, 0], [-0.1, -0.085, 0], [-0.3, -0.055, 0], [-0.49, -0.008, 0]], trail: [[0.06, -0.06, 0], [-0.1, -0.04, 0], [-0.3, -0.018, 0], [-0.49, -0.006, 0]], thick: 0.006, colour: '#4a4140' },
    { lead: [[0.08, 0.078, 0], [-0.1, 0.066, 0], [-0.3, 0.036, 0], [-0.49, 0.006, 0]], trail: [[0.06, 0.07, 0], [-0.1, 0.048, 0], [-0.3, 0.02, 0], [-0.49, 0.004, 0]], thick: 0.005, colour: '#4a4140' },
    breastFin(0.23, 0.01, 0.06, 0.1, '#4a4140'),
    bellyFin(0.25, -0.078, 0.02, 0.08, '#4a4140'),
  ],
  arms: [{ path: [[0.43, -0.036, 0], [0.436, -0.052, 0], [0.43, -0.068, 0]], radius: [0.003, 0.0024, 0.001], colour: '#8a7f7c' }],
  eye: { at: [0.415, 0.018, 0.045], radius: 0.018, ring: '#6f7f92' },
  swims: { way: 'sideways', reach: 0.09, stiff: 1.3, waves: 1.1 },
}

export const sunfish: Creature = {
  body: [
    section(-0.5, 0, 0.002, 0.05), section(-0.47, 0, 0.01, 0.15), section(-0.41, 0, 0.018, 0.205), section(-0.28, 0, 0.05, 0.262),
    section(-0.08, 0, 0.1, 0.292), section(0.14, 0, 0.128, 0.288), section(0.32, 0, 0.114, 0.232), section(0.43, 0, 0.078, 0.158), section(0.485, 0, 0.036, 0.08), section(0.5, 0, 0.003, 0.03),
  ],
  paint: (x, high) => {
    const clavus = 1 - step(-0.43, -0.4, x)
    // It hardly has a gill opening: a small dark hole in front of the fin.
    const hole = 1 - step(0.7, 1.1, Math.hypot((x - 0.225) / 0.012, (high - 0.02) / 0.07))
    return mix(mix(mix('#c3cacb', '#7d898f', step(-0.5, 0.6, high) * 0.8 + 0.5 * blotches(x * 15, high * 5)), '#6a757b', clavus * 0.6), '#30383c', Math.max(hole, step(0.488, 0.494, x)))
  },
  shine: 0.3,
  rough: 0.45,
  fins: [
    { lead: [[-0.08, 0.27, 0], [-0.17, 0.46, 0], [-0.25, 0.6, 0]], trail: [[-0.28, 0.24, 0], [-0.295, 0.42, 0], [-0.25, 0.6, 0]], thick: 0.03, colour: '#6f7b81', stroke: [0, 0, 0.13] },
    { lead: [[-0.08, -0.27, 0], [-0.17, -0.45, 0], [-0.26, -0.58, 0]], trail: [[-0.28, -0.24, 0], [-0.295, -0.42, 0], [-0.26, -0.58, 0]], thick: 0.03, colour: '#6f7b81', stroke: [0, 0, 0.13] },
    { ...breastFin(0.2, 0.0, 0.122, 0.1, '#6f7b81'), thick: 0.01 },
  ],
  eye: { at: [0.4, 0.045, 0.086], radius: 0.018, ring: '#848f90' },
  swims: { way: 'sideways', reach: 0.018, stiff: 2, waves: 0.3 },
}

export const pelicanEel: Creature = {
  body: [
    section(-0.5, 0, 0.0015, 0.002), section(-0.25, 0, 0.004, 0.006), section(0, 0, 0.008, 0.012), section(0.2, 0, 0.013, 0.019, 0.021),
    section(0.29, 0, 0.02, 0.026, 0.036), section(0.35, 0, 0.026, 0.026, 0.052), section(0.43, 0.002, 0.024, 0.02, 0.046), section(0.485, 0.008, 0.012, 0.01, 0.02), section(0.5, 0.012, 0.001, 0.001),
  ],
  // Black, with a small lamp of its own at the end of the tail.
  paint: (x, high) => mix(mix(mix('#6a5c54', '#40362f', step(-0.4, 0.4, high)), '#ff7d9c', 1 - step(-0.5, -0.475, x)), '#0c0a09', line(high, 0.2 - (0.5 - x) * 1.4, 0.09, x, 0.315)),
  shine: 0.35,
  rough: 0.2,
  fins: [
    { lead: [[0.22, 0.018, 0], [0, 0.03, 0], [-0.3, 0.02, 0], [-0.48, 0.003, 0]], trail: [[0.2, 0.014, 0], [0, 0.01, 0], [-0.3, 0.004, 0], [-0.48, 0.002, 0]], thick: 0.003, colour: '#5a4c44' },
    { lead: [[0.18, -0.018, 0], [0, -0.028, 0], [-0.3, -0.018, 0], [-0.48, -0.003, 0]], trail: [[0.16, -0.014, 0], [0, -0.01, 0], [-0.3, -0.004, 0], [-0.48, -0.002, 0]], thick: 0.003, colour: '#5a4c44' },
  ],
  eye: { at: [0.475, 0.012, 0.012], radius: 0.004 },
  swims: { way: 'sideways', reach: 0.085, stiff: 0.9, waves: 1.5 },
}
