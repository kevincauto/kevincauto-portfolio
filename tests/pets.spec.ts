import { petsLabel } from '@/lib/galman/pets'

describe('petsLabel', () => {
  it('distinguishes communities that allow pets, cats only, and select homes', () => {
    expect(petsLabel('yes')).toBe('Yes')
    expect(petsLabel('cats')).toBe('Cats')
    expect(petsLabel('some')).toBe('Some')
  })
})
