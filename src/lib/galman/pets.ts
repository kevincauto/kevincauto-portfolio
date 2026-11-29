export type PetsPolicy = 'yes' | 'cats' | 'some'

export function petsLabel(policy: PetsPolicy): string {
  if (policy === 'cats') return 'Cats'
  if (policy === 'some') return 'Some'
  return 'Yes'
}
