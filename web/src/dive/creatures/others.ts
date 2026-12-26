import type { Point } from '../geometry'
import { blotches, dots, line, mix, section, step } from './model'
import type { Arm, Creature } from './model'

export const leatherbackTurtle: Creature = {
  body: [
    section(-0.47, 0, 0.004, 0.004), section(-0.42, 0, 0.03, 0.022, 0.016), section(-0.28, 0, 0.12, 0.075, 0.045), section(-0.08, 0, 0.19, 0.112, 0.07),
    section(0.1, 0, 0.2, 0.118, 0.08), section(0.23, 0, 0.15, 0.092, 0.07), section(0.3, 0, 0.082, 0.062, 0.054), section(0.35, 0.004, 0.064, 0.052, 0.05),
    section(0.42, 0.008, 0.062, 0.054, 0.05), section(0.475, 0.002, 0.036, 0.034, 0.032), section(0.5, -0.01, 0.002, 0.002),
  ],
  paint: (x, high) => {
    // Seven ridges run along its back, and it is dotted all over.
    const ridge = high > -0.05 && x < 0.24 ? step(0.8, 1, Math.cos((Math.acos(Math.min(1, high)) / (Math.PI / 2)) * Math.PI * 6)) : 0
    const dotted = dots(x * 52, (Math.acos(-high) / Math.PI) * 26, 0.6, 0.32)
    const skin = mix(mix(mix('#a9a3a0', '#232a30', step(-0.45, -0.1, high)), '#66737b', ridge * 0.6), '#c5cbca', dotted * 0.6)
    return mix(skin, '#0f1316', line(high, 0.05 - (0.5 - x) * 4, 0.1, x, 0.4))
  },
  shine: 0.25,
  rough: 0.25,
  fins: [
    { lead: [[0.27, -0.01, 0.1], [0.33, 0.0, 0.27], [0.25, -0.005, 0.42], [0.09, -0.02, 0.54]], trail: [[0.13, -0.01, 0.14], [0.18, 0, 0.27], [0.14, -0.005, 0.4], [0.09, -0.02, 0.54]], thick: 0.028, pair: true, colour: '#262d33', under: '#59605f', stroke: [-0.05, 0.2, 0] },
    { lead: [[-0.28, -0.012, 0.09], [-0.36, -0.014, 0.17], [-0.47, -0.016, 0.18]], trail: [[-0.4, -0.012, 0.03], [-0.46, -0.014, 0.1], [-0.47, -0.016, 0.18]], thick: 0.018, pair: true, colour: '#262d33', stroke: [0, 0.03, 0] },
  ],
  eye: { at: [0.42, 0.016, 0.058], radius: 0.009 },
  swims: { way: 'up-down', reach: 0.008, stiff: 2, waves: 0.3 },
}

const RED = '#a4513f'
/** Eight arms in a ring, spread like a loose bunch. */
const ARMS = Array.from({ length: 4 }, (_, i): Arm => {
  const angle = ((i + 0.5) / 4) * Math.PI
  const [y, z] = [Math.cos(angle), Math.sin(angle)]
  const at = (x: number, out: number): Point => [x, y * out, z * out + 0.001]
  return { path: [at(0.225, 0.014), at(0.14, 0.022 + 0.004 * i), at(0.03, 0.034 - 0.003 * i), at(-0.1 + 0.02 * i, 0.03 + 0.006 * i)], radius: [0.0095, 0.0065, 0.0015], pair: true, colour: RED }
})

/** It swims with the point of its body first and its arms behind. */
export const giantSquid: Creature = {
  body: [
    section(0.205, 0, 0.012, 0.012), section(0.235, 0, 0.026, 0.024), section(0.262, 0, 0.026, 0.023), section(0.272, 0, 0.034, 0.032),
    section(0.33, 0, 0.04, 0.038), section(0.4, 0, 0.034, 0.032), section(0.46, 0, 0.017, 0.016), section(0.5, 0, 0.001, 0.001),
  ],
  paint: (x, high) => mix(mix('#c58a74', RED, step(-0.6, 0.3, high)), '#6f2a22', 0.55 * blotches(x * 130, high * 9)),
  shine: 0.45,
  rough: 0.3,
  fins: [
    { lead: [[0.488, 0, 0.004], [0.468, 0, 0.045], [0.425, 0, 0.062]], trail: [[0.378, 0, 0.026], [0.385, 0, 0.05], [0.425, 0, 0.062]], thick: 0.007, pair: true, colour: RED, stroke: [0, 0.02, 0] },
  ],
  arms: [
    ...ARMS,
    // The two long ones, with a club at the end.
    { path: [[0.22, -0.004, 0.008], [0.05, -0.02, 0.016], [-0.18, -0.012, 0.03], [-0.36, -0.026, 0.022]], radius: [0.005, 0.0035, 0.003], pair: true, colour: '#b5654f' },
    { path: [[-0.35, -0.026, 0.023], [-0.4, -0.029, 0.021], [-0.45, -0.03, 0.02], [-0.5, -0.028, 0.02]], radius: [0.003, 0.009, 0.0015], pair: true, colour: '#c07a62' },
  ],
  eye: { at: [0.245, 0.0, 0.0235], radius: 0.0085, ring: '#c9bda0' },
  swims: { way: 'up-down', reach: 0.035, stiff: 1.5, waves: 0.8 },
}

const PINK = '#d99c86'
/** The web hangs between eight arms like an umbrella, and it swims with the two fins on its head. */
export const dumboOctopus: Creature = {
  body: [
    section(-0.3, 0, 0.002, 0.002), section(-0.297, 0, 0.12, 0.11), section(-0.285, 0, 0.215, 0.2), section(-0.24, 0, 0.25, 0.23), section(-0.14, 0, 0.225, 0.205), section(0, 0, 0.165, 0.155),
    section(0.08, 0, 0.158, 0.15), section(0.16, 0.004, 0.172, 0.162), section(0.27, 0.006, 0.175, 0.165), section(0.38, 0.006, 0.145, 0.138),
    section(0.46, 0.004, 0.085, 0.08), section(0.49, 0.003, 0.04, 0.038), section(0.5, 0.002, 0.002, 0.002),
  ],
  paint: (x, high) => {
    // The arms show through the web as darker folds.
    const around = Math.acos(Math.max(-1, Math.min(1, high))) / Math.PI
    const folds = (1 - step(-0.05, 0.08, x)) * (0.5 + 0.5 * Math.cos(around * Math.PI * 8))
    return mix(mix('#f0c4ae', PINK, 0.5 * step(-0.6, 0.6, high) + 0.4 * blotches(x * 22, high * 5)), '#a8604f', 0.55 * folds + 0.35 * (1 - step(-0.28, -0.2, x)))
  },
  shine: 0.3,
  rough: 0.2,
  fins: [
    { lead: [[0.37, 0.05, 0.12], [0.395, 0.11, 0.24], [0.365, 0.16, 0.34], [0.29, 0.18, 0.385]], trail: [[0.2, 0.05, 0.15], [0.165, 0.1, 0.24], [0.2, 0.15, 0.34], [0.29, 0.18, 0.385]], thick: 0.04, pair: true, colour: PINK, stroke: [0.03, -0.24, 0.03] },
  ],
  arms: Array.from({ length: 4 }, (_, i): Arm => {
    const angle = ((i + 0.5) / 4) * Math.PI
    const at = (x: number, out: number): Point => [x, Math.cos(angle) * out * 0.92, Math.sin(angle) * out + 0.001]
    return { path: [at(-0.04, 0.165), at(-0.2, 0.238), at(-0.34, 0.226), at(-0.45, 0.16), at(-0.5 + 0.03 * (i % 2), 0.09)], radius: [0.012, 0.02, 0.005], pair: true, colour: '#c47f6b' }
  }),
  eye: { at: [0.1, 0.02, 0.142], radius: 0.032, ring: '#5b4a4a' },
  swims: { way: 'up-down', reach: 0.05, stiff: 1.3, waves: 0.5 },
}
