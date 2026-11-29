import { toAdSkill } from '@/lib/galman/adSkill'
import { defaultFilters, withMetrics } from '@/lib/galman/query'
import type { UnitRecord } from '@/lib/galman/types'

function unit(overrides: Partial<UnitRecord>): UnitRecord {
  return {
    unitId: '1',
    propertyId: '1',
    unit: 'A216',
    rent: 1899,
    beds: 2,
    baths: 1,
    sqft: 980,
    floorPlan: '2 Bed',
    floorplanDescription: '2 bed, 1 bath, 980 Sq. Ft.',
    availableDate: '2026-12-01',
    maxMoveIn: null,
    description: '2 beds, 1 bath, 980 Sq. Ft. Special Plymouth Savings! 1 month free.',
    applyUrl: 'https://example.com',
    slug: 'plymouth-flats',
    propertyName: 'Plymouth Flats',
    address: '349 Chilton Ct',
    city: 'Plymouth Meeting',
    state: 'PA',
    zip: '19462',
    county: 'Montgomery',
    region: 'suburbs',
    lat: 40.11,
    lng: -75.32,
    galmanUrl: 'https://galmangroup.com/property/plymouth-flats/',
    laundry: 'all',
    sharedLaundry: false,
    parking: 'unknown',
    parkingNote: 'A parking permit is required. Galman does not say the lot is free.',
    pets: 'yes',
    petsNote: 'Pet friendly. Restrictions apply.',
    ...overrides,
  }
}

describe('toAdSkill', () => {
  it('inserts the unit and the stored community into the marketplace skill', () => {
    const markdown = toAdSkill([withMetrics(unit({}), { ...defaultFilters, favorites: false })])
    expect(markdown).toContain('2 beds')
    expect(markdown).toContain('1 bathroom')
    expect(markdown).toContain('980 sq ft')
    expect(markdown).toContain('$1,899')
    expect(markdown).toContain('Plymouth Meeting')
    expect(markdown).toContain('do not mention this name anywhere in the advertisement')
    expect(markdown).toContain('Do not mention the apartment community name anywhere')
    expect(markdown).not.toContain('** Header **')
    expect(markdown).toContain('\u2800')
    expect(markdown).toContain('\u2501'.repeat(18))
    expect(markdown.split('\n').some((line) => line === '\u2800')).toBe(true)
    expect(markdown).toContain('Do not use dashes, numbers, asterisks, or bullet characters')
    expect(markdown).toContain('Montgomery County')
    expect(markdown).toContain('Private Patio — select homes only')
    expect(markdown).toContain('On-Site Parking')
    expect(markdown).toContain('In-unit laundry is advertised for every home')
    expect(markdown).toContain('1 month free')
    expect(markdown).toContain('Lease term: 12 months')
    expect(markdown).toContain('Must pass a background check and a credit check.')
    expect(markdown).toContain('No charge-offs, collections, prior evictions, bankruptcies, or felonies.')
    expect(markdown).toContain('Do not state a minimum credit score.')
    expect(markdown).not.toContain('650')
    expect(markdown).toContain('3× the monthly base rent ($5,697)')
    expect(markdown).toContain('Do not call parking free')
    expect(markdown).toContain('Kevin Cauto')
    expect(markdown).toContain('EveryHome Realty, Inc.')
    expect(markdown).toContain('267-566-5301')
    expect(markdown).toContain('215-699-5555')
  })

  it('tells the model not to advertise in-unit laundry when the community has none', () => {
    const markdown = toAdSkill([
      withMetrics(
        unit({
          slug: 'valley-forge-towers',
          propertyName: 'Valley Forge Towers',
          city: 'King of Prussia',
          county: 'Montgomery',
          laundry: 'none',
          description: '2 beds, 1 bath. Carpet.',
        }),
        { ...defaultFilters, favorites: false }
      ),
    ])
    expect(markdown).toContain('Do not advertise in-unit laundry')
    expect(markdown).toContain('King of Prussia')
  })

  it('uses a lease length the listing states instead of 12 months', () => {
    const markdown = toAdSkill([
      withMetrics(
        unit({
          description: '2 beds, 1 bath. 6 month lease. Special Plymouth Savings! 1 month free.',
        }),
        { ...defaultFilters, favorites: false }
      ),
    ])
    expect(markdown).toContain('listing states a 6-month lease')
    expect(markdown).toContain('Net effective rent on a 6-month lease')
    expect(markdown).not.toContain('Lease term: 12 months')
  })
})
