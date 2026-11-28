/** Every color in the game. Hex values are sRGB, as a designer would pick them. */
export const PALETTE = {
  skyTop: '#050A14',
  horizon: '#0E2230',
  deepWater: '#082532',
  waveCrest: '#1C5560',
  shallowWater: '#1E6466',
  moonlight: '#CFE3FF',
  lantern: '#FFB347',
  spectral: '#5CFFB0',
  bloodMoon: '#C8102E',

  // Troops: your crew wears blue, the enemy's red; the dead are always spectral green.
  teamMine: '#3D8BFF',
  teamFoe: '#E8432E',

  foam: '#BFD6E2',
  star: '#E8F0FF',

  hemisphereSky: '#4A6A9A',
  hemisphereGround: '#0B1A20',

  // Islands: the player's island is alive, haunted islands are ashen.
  homeSand: '#A08A62',
  homeMoss: '#3E6B45',
  homeRock: '#4D5560',
  hauntedSand: '#7A746A',
  hauntedMoss: '#4A4C3E',
  hauntedRock: '#3A3D45',
  palmTrunk: '#6B4E32',
  palmLeaf: '#3F7A4A',
  deadWood: '#4A4038',
  tombstone: '#8A8E96',
  stone: '#5A6068',

  // The ship.
  hullDark: '#3A2618',
  hullTrim: '#8A6A3C',
  hullTar: '#1E1712',
  deck: '#7A5634',
  mast: '#5A4028',
  sailCloth: '#E3D9C2',
  flag: '#141414',
  crewCoatBlue: '#2F4A6A',
  crewCoatRed: '#7A2E2A',
  crewSkin: '#C9A27E',
  crewHat: '#1A1A1A',
  // The kraken: dark wet flesh with a red underside, so it reads as an enemy at night.
  krakenFlesh: '#8A4A7E',
  krakenBelly: '#E8505E',
  fog: '#9DB4C4',
  flare: '#FFE2A8',
  treasure: '#FFD36A',
} as const;
export type PaletteKey = keyof typeof PALETTE;

/**
 * Ship costumes' colours. Lanterns stay warm or violet: never ghost green or enemy red, so the
 * colour code still reads at a glance.
 */
export const COSTUME_LOOK = {
  sail: {
    canvas: { cloth: '#E3D9C2', mark: '#E3D9C2' },
    black: { cloth: '#26262C', mark: '#26262C' },
    patched: { cloth: '#C9BB98', mark: '#8E7A58' },
    skull: { cloth: '#1C1C22', mark: '#E8E2D0' },
    batwing: { cloth: '#3A2A44', mark: '#1A1220' },
    ink: { cloth: '#231C34', mark: '#5A4A8A' },
  },
  paint: {
    oak: { dark: '#3A2618', trim: '#8A6A3C', tar: '#1E1712' },
    tar: { dark: '#1E1C1C', trim: '#5C4C3A', tar: '#0E0C0C' },
    bone: { dark: '#B4AC9C', trim: '#E8E0CC', tar: '#4A443C' },
    moss: { dark: '#2E3A2A', trim: '#6E7E52', tar: '#1A2018' },
    gilded: { dark: '#2C1C12', trim: '#D8AC44', tar: '#140E0A' },
  },
  lantern: { amber: '#FFB347', candle: '#FFE6B0', pumpkin: '#FF8A2A', witch: '#B98CFF' },
} as const;
