// Procedural archipelago definition + the height function shared by the
// mesh builder, the collision checks and the minimap.
import { fbm } from './noise'

export interface IslandDef {
  x: number
  z: number
  r: number
  peak: number
  seed: number
  /** Optional secondary hill centre (local offset + radius + height). */
  bump?: { dx: number; dz: number; r: number; h: number }
}

export const ISLANDS: IslandDef[] = [
  { x: 0, z: 0, r: 850, peak: 95, seed: 3, bump: { dx: 300, dz: 330, r: 420, h: 150 } },
  { x: -1900, z: -1100, r: 620, peak: 150, seed: 11 },
  { x: 2000, z: -1400, r: 520, peak: 120, seed: 23 },
  { x: -2100, z: 1500, r: 470, peak: 95, seed: 31 },
  { x: 2500, z: 1500, r: 400, peak: 75, seed: 41 },
  { x: 1300, z: 2200, r: 320, peak: 60, seed: 53 },
  { x: -1000, z: 2400, r: 300, peak: 55, seed: 61 },
  { x: 3200, z: -200, r: 340, peak: 70, seed: 71 },
  { x: 1100, z: 520, r: 140, peak: 24, seed: 83 }, // lighthouse islet
  { x: -2900, z: 300, r: 260, peak: 50, seed: 97 },
  { x: 600, z: -2600, r: 300, peak: 60, seed: 101 },
]

export const MAIN_ISLAND = 0
export const LIGHTHOUSE_ISLET = 8

export const RUNWAY = {
  cx: -150,
  cz: -150,
  length: 600,
  width: 40,
  y: 8, // tarmac surface height
  heading: 0, // along +X / -X
}

export const LIGHTHOUSE_POS = { x: 1100, z: 520 }

/** 0 outside, 1 inside the flat runway pad. */
export function runwayMask(x: number, z: number): number {
  const dx = Math.abs(x - RUNWAY.cx) - RUNWAY.length / 2
  const dz = Math.abs(z - RUNWAY.cz) - RUNWAY.width / 2
  const d = Math.max(dx, dz)
  const t = Math.min(1, Math.max(0, 1 - d / 140))
  return t * t * (3 - 2 * t)
}

export function onRunway(x: number, z: number, margin = 0): boolean {
  return (
    Math.abs(x - RUNWAY.cx) <= RUNWAY.length / 2 + margin &&
    Math.abs(z - RUNWAY.cz) <= RUNWAY.width / 2 + margin
  )
}

/** Terrain height in metres relative to sea level (negative = under water). */
export function terrainHeight(x: number, z: number): number {
  let h = -6
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.r
    if (d >= 1.35) continue
    const falloff = Math.pow(Math.max(0, 1 - d * d), 1.35)
    const n = fbm(x * 0.0042 + isl.seed, z * 0.0042, isl.seed, 4)
    let hi = falloff * isl.peak * (0.35 + 1.1 * n) - 5 * Math.min(1, d)
    if (isl.bump) {
      const bd = Math.hypot(x - (isl.x + isl.bump.dx), z - (isl.z + isl.bump.dz)) / isl.bump.r
      if (bd < 1) hi += Math.pow(1 - bd * bd, 2) * isl.bump.h
    }
    if (hi > h) h = hi
  }
  const m = runwayMask(x, z)
  if (m > 0) h = h * (1 - m) + RUNWAY.y * m
  return h
}
