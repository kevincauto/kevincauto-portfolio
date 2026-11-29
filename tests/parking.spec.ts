import { parkingLabel } from '@/lib/galman/parking'

describe('parkingLabel', () => {
  it('shows free, paid, and unknown off-street parking', () => {
    expect(parkingLabel('free')).toBe('Free')
    expect(parkingLabel('paid')).toBe('Paid')
    expect(parkingLabel('unknown')).toBe('—')
  })
})
