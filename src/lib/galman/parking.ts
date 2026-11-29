export type ParkingPolicy = 'free' | 'paid' | 'unknown'

export function parkingLabel(policy: ParkingPolicy): string {
  if (policy === 'free') return 'Free'
  if (policy === 'paid') return 'Paid'
  return '—'
}
