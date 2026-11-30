import { describe, expect, it } from 'vitest'
import { MAX_SHARE_GCN_LENGTH, normalizeShareGcn, SHARE_ID_PATTERN } from './share'
import { parseRoute } from './router'

describe('GCN share validation and routing', () => {
  it('accepts only bounded gcn0 transport strings', () => {
    expect(normalizeShareGcn(' gcn0.ABC_def-123 ')).toBe('gcn0.ABC_def-123')
    expect(normalizeShareGcn('')).toBeNull()
    expect(normalizeShareGcn('gcn1.AAAA')).toBeNull()
    expect(normalizeShareGcn('gcn0.!!!')).toBeNull()
    expect(normalizeShareGcn(`gcn0.${'A'.repeat(MAX_SHARE_GCN_LENGTH)}`)).toBeNull()
  })

  it('routes /s/<id> separately from live /g/<code> rooms', () => {
    expect(parseRoute('/s/0123456789ab')).toMatchObject({ view: 'play', shareId: '0123456789ab', gameCode: null })
    expect(parseRoute('/g/0123456789')).toMatchObject({ view: 'play', gameCode: '0123456789', shareId: null })
    expect(SHARE_ID_PATTERN.test('0123456789ab')).toBe(true)
    expect(SHARE_ID_PATTERN.test('not a share')).toBe(false)
  })
})
