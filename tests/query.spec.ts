import { DEFAULT_PROPERTIES, applyQuery, defaultFilters, filtersFromSearchParams, filtersToQuery, summarize, toClientText, type Filters } from '@/lib/galman/query'
import type { UnitRecord } from '@/lib/galman/types'

function unit(overrides: Partial<UnitRecord>): UnitRecord {
  return {
    unitId: '1',
    propertyId: '1',
    unit: 'A1',
    rent: 1500,
    beds: 1,
    baths: 1,
    sqft: 700,
    floorPlan: '1 Bed',
    floorplanDescription: '1 bed, 1 bath, 700 Sq. Ft.',
    availableDate: '2026-12-01',
    maxMoveIn: null,
    description: 'In-unit washer/dryer',
    applyUrl: 'https://example.com',
    slug: 'plymouth-flats',
    propertyName: 'Plymouth Flats',
    address: '349 Chilton Ct',
    city: 'Plymouth Meeting',
    state: 'PA',
    zip: '19462',
    county: 'Montgomery',
    region: 'suburbs',
    lat: 40.1118,
    lng: -75.3241,
    galmanUrl: 'https://galmangroup.com/property/plymouth-flats/',
    laundry: 'none',
    sharedLaundry: false,
    parking: 'unknown',
    parkingNote: '',
    pets: 'yes',
    petsNote: '',
    ...overrides,
  }
}

const units = [
  unit({ unitId: '1', unit: 'A1', rent: 1800, beds: 1, sqft: 700 }),
  unit({
    unitId: '2',
    unit: 'B2',
    rent: 2400,
    beds: 2,
    baths: 2,
    sqft: 1000,
    slug: 'north-lane-apartments',
    propertyName: 'North Lane Apartments',
    city: 'Conshohocken',
    lat: 40.0917,
    lng: -75.2964,
    description: 'Patio',
    availableDate: '2026-11-01',
  }),
  unit({
    unitId: '3',
    unit: 'S1',
    rent: 1300,
    beds: 0,
    sqft: 420,
    region: 'city',
    slug: 'algon-flats',
    propertyName: 'Algon Flats',
    city: 'Philadelphia',
    county: 'Philadelphia',
    lat: 40.05,
    lng: -75.05,
    availableDate: '2027-03-01',
  }),
]

const filters = (overrides: Partial<Filters> = {}): Filters => ({ ...defaultFilters, props: [], favorites: false, ...overrides })

describe('filtersFromSearchParams', () => {
  it('does not treat a missing bedroom filter as studio', () => {
    expect(filtersFromSearchParams(new URLSearchParams()).beds).toEqual([])
    expect(filtersFromSearchParams(new URLSearchParams('beds=0,2')).beds).toEqual([0, 2])
  })

  it('opens on favorites and can show every property', () => {
    expect(filtersFromSearchParams(new URLSearchParams()).favorites).toBe(true)
    expect(filtersFromSearchParams(new URLSearchParams()).props).toEqual([])
    expect(filtersFromSearchParams(new URLSearchParams('fav=0')).favorites).toBe(false)
    expect(filtersFromSearchParams(new URLSearchParams('props=hampton-gardens')).favorites).toBe(false)
    expect(filtersToQuery(defaultFilters)).toBe('')
    expect(filtersToQuery({ ...defaultFilters, favorites: false })).toBe('fav=0')
    expect(filtersFromSearchParams(new URLSearchParams('county=Montgomery,Nope')).counties).toEqual(['Montgomery'])
    expect(filtersToQuery({ ...defaultFilters, favorites: false, counties: ['Bucks'] })).toBe('county=Bucks&fav=0')
  })
})

describe('applyQuery', () => {
  it('filters by price, bedrooms, keyword, and radius', () => {
    const priced = applyQuery(units, filters({ max: 2000, beds: [1] }))
    expect(priced.map((unit) => unit.unit)).toEqual(['A1'])

    const washer = applyQuery(units, filters({ q: 'washer/dryer' }))
    expect(washer.map((unit) => unit.unit).sort()).toEqual(['A1', 'S1'])

    const near = applyQuery(units, filters({ lat: 40.1118, lng: -75.3241, radius: 1, near: 'Plymouth Meeting' }))
    expect(near.map((unit) => unit.unit)).toEqual(['A1'])
    expect(near[0].distance).not.toBeNull()
    expect(near[0].distance as number).toBeLessThan(0.2)
  })

  it('filters by county', () => {
    const bucks = applyQuery(
      [...units, unit({ unitId: 'edge', unit: 'Y1', slug: 'the-edge-at-yardley', county: 'Bucks', city: 'Yardley' })],
      filters({ counties: ['Bucks'] })
    )
    expect(bucks.map((item) => item.unit)).toEqual(['Y1'])
  })

  it('divides rent by bedroom count and leaves studios blank', () => {
    const listed = applyQuery(units, filters())
    const byUnit = Object.fromEntries(listed.map((item) => [item.unit, item.pricePerBedroom]))
    expect(byUnit.A1).toBe(1800)
    expect(byUnit.B2).toBe(1200)
    expect(byUnit.S1).toBeNull()

    const sorted = applyQuery(units, filters({ sort: 'ppb', dir: 'asc' }))
    expect(sorted.map((item) => item.unit)).toEqual(['B2', 'A1', 'S1'])
  })

  it('keeps in-unit laundry when a complex promises it, and only matching units when it varies', () => {
    const listed = applyQuery(
      [
        unit({ unitId: 'edge', unit: 'E1', description: 'Quartz counters', laundry: 'all' }),
        unit({ unitId: 'court-yes', unit: 'D22', description: 'Luxury upgrade with washer and dryer.', laundry: 'unit', sharedLaundry: true }),
        unit({ unitId: 'court-no', unit: 'A1b', description: 'Classic carpet and dishwasher.', laundry: 'unit', sharedLaundry: true }),
        unit({ unitId: 'hampton', unit: 'H1', description: 'Washer & Dryer', laundry: 'none' }),
      ],
      filters({ laundry: true })
    )
    expect(listed.map((item) => item.unit).sort()).toEqual(['D22', 'E1'])
    expect(listed.every((item) => item.inUnitLaundry)).toBe(true)
  })

  it('divides net effective rent by the bedroom count', () => {
    const listed = applyQuery(
      [unit({ unitId: 'two', unit: 'B2', rent: 1800, beds: 2, description: 'special Holiday Savings! One Month FREE!' })],
      filters()
    )
    expect(listed[0].netEffective).toBeCloseTo(1650)
    expect(listed[0].netPerBedroom).toBeCloseTo(825)

    const fullPrice = applyQuery([unit({ unitId: 'full', unit: 'F1', rent: 1500, beds: 2, description: 'Carpet' })], filters())
    expect(fullPrice[0].netEffective).toBe(1500)
    expect(fullPrice[0].netPerBedroom).toBe(750)

    const studio = applyQuery([unit({ unitId: 'studio', unit: 'S', rent: 1100, beds: 0, description: 'Studio' })], filters())
    expect(studio[0].netEffective).toBe(1100)
    expect(studio[0].netPerBedroom).toBe(1100)
  })

  it('limits favorites to the saved complexes', () => {
    const listed = applyQuery(units, filters({ favorites: true }))
    expect(listed.map((item) => item.slug).sort()).toEqual(['north-lane-apartments', 'plymouth-flats'])
    expect(DEFAULT_PROPERTIES).toContain('plymouth-flats')
    expect(DEFAULT_PROPERTIES).not.toContain('algon-flats')
    expect(DEFAULT_PROPERTIES).not.toContain('rock-hill-apartments')
  })

  it('sorts by price per foot with missing values last', () => {
    const withUnknown = [...units, unit({ unitId: '4', unit: 'Z9', rent: 900, sqft: null, beds: 1 })]
    const sorted = applyQuery(withUnknown, filters({ sort: 'ppsf', dir: 'asc' }))
    expect(sorted.at(-1)?.unit).toBe('Z9')
    expect(sorted[0].pricePerSqft).toBeLessThan(sorted[1].pricePerSqft as number)
  })

  it('copies a short text a client can read', () => {
    const nextYear = new Date().getFullYear() + 1
    const listed = applyQuery(
      [
        unit({
          unitId: 'c',
          unit: 'C01',
          rent: 1470,
          beds: 1,
          slug: 'rock-hill-apartments',
          propertyName: 'Rock Hill Apartments',
          address: '209 Rock St',
          city: 'Philadelphia',
          neighborhood: 'Manayunk',
          availableDate: '2020-01-01',
          description: 'special Holiday Savings! One Month FREE!',
          galmanUrl: 'https://galmangroup.com/property/rock-hill-apartments/',
        }),
        unit({
          unitId: 'f',
          unit: 'F01',
          rent: 1655,
          beds: 2,
          slug: 'rock-hill-apartments',
          propertyName: 'Rock Hill Apartments',
          address: '209 Rock St',
          city: 'Philadelphia',
          neighborhood: 'Manayunk',
          availableDate: `${nextYear}-01-03`,
          description: 'Updated kitchen with a long description that should stay out of the text.',
          galmanUrl: 'https://galmangroup.com/property/rock-hill-apartments/',
        }),
      ],
      filters()
    )

    expect(toClientText(listed, filters())).toBe(`Rock Hill Apartments — Manayunk
209 Rock St
1 bed, $1,470, available now, 1 month free
2 beds, $1,655, available Jan 3, ${nextYear}
https://galmangroup.com/property/rock-hill-apartments/`)
  })

  it('keeps pets and free parking in the client text when those filters are on', () => {
    const listed = applyQuery(
      [
        unit({ pets: 'yes', parking: 'free', laundry: 'all', description: 'Quartz counters' }),
        unit({ unitId: '2', unit: 'B2', pets: 'cats', parking: 'paid', laundry: 'none', description: 'Patio' }),
      ],
      filters({ pets: true, freeParking: true, laundry: true })
    )
    expect(listed.map((item) => item.unit)).toEqual(['A1'])
    expect(toClientText(listed, filters({ pets: true, freeParking: true, laundry: true }))).toContain(
      'In-unit laundry, pets welcome, free parking'
    )
    expect(toClientText(listed, filters())).not.toContain('pets welcome')
  })

  it('summarizes the median and the cheapest unit of each size', () => {
    const summary = summarize(applyQuery(units, filters()))
    expect(summary.count).toBe(3)
    expect(summary.properties).toBe(3)
    expect(summary.median).toBe(1800)
    expect(summary.studio).toBe(1300)
    expect(summary.one).toBe(1800)
    expect(summary.two).toBe(2400)
    expect(summary.three).toBeNull()
  })
})
