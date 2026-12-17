import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { featuresOf, sharedWeight, WEIGHTS } from '../../../src/shared/bosses/mechanicsFeatures.js'

const MECHANIC = ['style', 'social', 'prayerSwitching', 'prayerStyles', 'complexity',
  'movement', 'positioning', 'specialAttacks', 'gearSwitching', 'length']
const CATEGORY = ['wilderness', 'rewardGp', 'rewardExtra', 'slayerTask']

describe('featuresOf: positive presence only', () => {
  it('emits nothing for false / null / empty values', () => {
    const f = featuresOf({ prayerSwitching: false, skilling: false, wilderness: false, style: null, prayerStyles: [] })
    expect(f.size).toBe(0)
  })

  it('shared negatives/absence never create similarity', () => {
    const a = { prayerSwitching: false, wilderness: false, rewardGp: false, slayerTask: false, skilling: false, style: null, prayerStyles: [], rewardExtra: [] }
    const b = { prayerSwitching: false, wilderness: false, rewardGp: false, slayerTask: false, skilling: false, social: null, length: '' }
    expect(sharedWeight(featuresOf(a), featuresOf(b))).toBe(0)
    expect(sharedWeight(featuresOf(a), featuresOf({}))).toBe(0)
    expect(sharedWeight(featuresOf({}), featuresOf({}))).toBe(0)
  })

  it('shared positive works; different enum values share nothing', () => {
    const a = featuresOf({ style: 'mixed' })
    const b = featuresOf({ style: 'mixed' })
    expect(a.has('style:mixed')).toBe(true)
    expect(sharedWeight(a, b)).toBeGreaterThan(0)
    expect(sharedWeight(a, featuresOf({ style: 'ranged' }))).toBe(0)
  })

  it('null / undefined / missing are identical', () => {
    const x = featuresOf({ style: null })
    const y = featuresOf({ style: undefined })
    const z = featuresOf({})
    expect([...x]).toEqual([...z])
    expect([...y]).toEqual([...z])
    expect(z.size).toBe(0)
  })

  it('handles arrays', () => {
    const two = featuresOf({ prayerStyles: ['magic', 'missiles'] })
    expect([...two.keys()].sort()).toEqual(['prayerStyle:magic', 'prayerStyle:missiles'])
    const one = featuresOf({ prayerStyles: ['magic'] })
    expect(sharedWeight(one, two)).toBe(WEIGHTS.prayerStyles)
    expect(featuresOf({ prayerStyles: [] }).size).toBe(0)
  })

  it('empty-string enums emit nothing', () => {
    expect(featuresOf({ style: '', social: '', length: '', complexity: '' }).size).toBe(0)
  })

  it('non-strict-true booleans do not emit', () => {
    expect(featuresOf({ prayerSwitching: 1, wilderness: 'true' }).size).toBe(0)
    expect(featuresOf(null).size).toBe(0)
    expect(featuresOf(undefined).size).toBe(0)
  })
})

describe('weighting', () => {
  it('every mechanic axis outweighs every category axis', () => {
    const minMech = Math.min(...MECHANIC.map(k => WEIGHTS[k]))
    const maxCat = Math.max(...CATEGORY.map(k => WEIGHTS[k]))
    expect(minMech).toBeGreaterThan(maxCat)
    for (const w of Object.values(WEIGHTS)) expect(w).toBeGreaterThan(0)
  })

  it('shared mechanic axis beats shared category axis', () => {
    const mech = sharedWeight(featuresOf({ style: 'mixed' }), featuresOf({ style: 'mixed' }))
    const cat = sharedWeight(featuresOf({ wilderness: true }), featuresOf({ wilderness: true }))
    expect(mech).toBeGreaterThan(cat)
    const rew = sharedWeight(featuresOf({ rewardGp: true, slayerTask: true }), featuresOf({ rewardGp: true, slayerTask: true }))
    expect(mech).toBeGreaterThan(WEIGHTS.rewardGp)
    expect(rew).toBe(WEIGHTS.rewardGp + WEIGHTS.slayerTask)
  })
})

describe('purity', () => {
  it('is deterministic and does not mutate input', () => {
    const view = { style: 'mixed', prayerStyles: ['magic'], wilderness: true }
    const snap = JSON.stringify(view)
    const a = featuresOf(view)
    const b = featuresOf(view)
    expect([...a]).toEqual([...b])
    expect(JSON.stringify(view)).toBe(snap)
  })

  it('imports nothing from data/ or playstyle/', () => {
    const src = readFileSync(new URL('../../../src/shared/bosses/mechanicsFeatures.js', import.meta.url), 'utf8')
    expect(src).not.toMatch(/^\s*import\b/m)
    expect(src).not.toMatch(/\/data\//)
    expect(src).not.toMatch(/\/playstyle\//)
  })
})
