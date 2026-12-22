import { saveStatusText, unsentWarning } from '../status-text'

describe('saveStatusText', () => {
  it('shows a queued save as pending until the outbox has sent it', () => {
    expect(saveStatusText('queued', { state: 'offline', pending: 1 }).text).toBe('Offline, 1 pending')
    expect(saveStatusText('queued', { state: 'idle', pending: 1 }).text).toBe('Offline, 1 pending')
    expect(saveStatusText('queued', { state: 'idle', pending: 0 })).toEqual({ text: 'Saved', tone: 'ok' })
  })

  it('puts a conflict and a failed save before everything else', () => {
    expect(saveStatusText('conflict', { state: 'offline', pending: 1 }).tone).toBe('bad')
    expect(saveStatusText('error', { state: 'idle', pending: 0 }).text).toBe('Save failed')
  })
})

describe('unsentWarning', () => {
  it('names what signing out would lose', () => {
    expect(unsentWarning(1, 0)).toMatch(/^1 unsent change could/)
    expect(unsentWarning(2, 1)).toMatch(/^2 unsent changes and 1 unsent image could/)
  })
})
