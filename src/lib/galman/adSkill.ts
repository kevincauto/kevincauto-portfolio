import communities from '@/data/galmanCommunities.json'
import { bedsPhrase, formatDate, money, type ListedUnit } from '@/lib/galman/query'
import { netEffectiveRent, rentConcession, unitSpecial } from '@/lib/galman/specials'

type CommunityFeature = { text: string; select: boolean }

type CommunityProfile = {
  slug: string
  name: string
  sourceUrl: string
  overview: string
  apartmentFeatures: CommunityFeature[]
  communityFeatures: CommunityFeature[]
  conveniences: string[]
  pets: string[]
  featureNote?: string
}

const bySlug = new Map((communities as CommunityProfile[]).map((community) => [community.slug, community]))

const LEASE_MONTHS = 12
const MARKETPLACE_BLANK = '\u2800'
const MARKETPLACE_RULE = '\u2501'.repeat(18)

function cents(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function bathsPhrase(baths: number | null): string {
  if (baths == null) return 'Unknown. Do not invent a bathroom count.'
  return `${baths} bathroom${baths === 1 ? '' : 's'}`
}

function featureLines(features: CommunityFeature[]): string {
  if (!features.length) return '- None stored. Do not invent apartment or community features.'
  return features
    .map((feature) =>
      feature.select
        ? `- ${feature.text} — select homes only. Do not advertise this unless the unit description confirms it.`
        : `- ${feature.text}`
    )
    .join('\n')
}

function parkingFacts(unit: ListedUnit): string {
  if (unit.parking === 'free') {
    return `Free off-street parking is confirmed. ${unit.parkingNote} You may say this community has free off-street parking. Do not add a parking price.`
  }
  if (unit.parking === 'paid') {
    return `Free off-street parking is not included. ${unit.parkingNote} Do not advertise free parking.`
  }
  return `${unit.parkingNote || 'Free off-street parking is not confirmed.'} Do not call parking free, and do not invent a parking fee.`
}

function laundryFacts(unit: ListedUnit): string {
  if (unit.laundry === 'all') {
    return 'In-unit laundry is advertised for every home at this community, including this unit, even if the unit description does not mention it.'
  }
  if (unit.laundry === 'none') {
    return unit.sharedLaundry
      ? 'Do not advertise in-unit laundry. This community does not provide it. Shared on-site laundry is available.'
      : 'Do not advertise in-unit laundry or on-site laundry. Neither is confirmed for this community.'
  }
  return unit.inUnitLaundry
    ? 'This unit’s description confirms in-unit laundry. Other homes at the community may not have it.'
    : 'This unit’s description does not confirm in-unit laundry. Do not advertise it. Some other homes at the community have it.'
}

function explicitLease(description: string): { label: string; months: number | null } | null {
  if (/month[-\s]to[-\s]month/i.test(description)) return { label: 'month-to-month', months: null }
  const match =
    description.match(/(\d{1,2})\s*[-\s]?\s*months?\s+lease/i) ||
    description.match(/lease(?:\s+term)?\s+(?:of|is|:)\s*(\d{1,2})\s+months?/i)
  if (!match) return null
  const months = Number(match[1])
  if (!Number.isFinite(months) || months < 1 || months > 36) return null
  return { label: `${months}-month lease`, months }
}

function netForTerm(rent: number, description: string, months: number): number | null {
  const concession = rentConcession(description)
  if (!concession) return null
  const paidMonths = months - concession.freeMonths
  if (paidMonths <= 0) return null
  return (rent * paidMonths - concession.dollarsOff) / months
}

function leaseFacts(unit: ListedUnit): string {
  const stated = explicitLease(unit.description)
  if (!stated) {
    return `- Lease term: ${LEASE_MONTHS} months. The listing does not state another term, so advertise a ${LEASE_MONTHS}-month lease.`
  }
  if (stated.months == null) {
    return '- Lease term: the listing says month-to-month. Advertise that term. Do not describe it as a 12-month lease.'
  }
  if (stated.months === LEASE_MONTHS) {
    return `- Lease term: the listing states a ${LEASE_MONTHS}-month lease. Advertise that term.`
  }
  return `- Lease term: the listing states a ${stated.months}-month lease. Advertise that term instead of ${LEASE_MONTHS} months.`
}

function pricingFacts(unit: ListedUnit): string {
  const special = unitSpecial(unit.description)
  const stated = explicitLease(unit.description)
  const termMonths = stated ? stated.months : LEASE_MONTHS
  const concession = termMonths == null ? null : termMonths === LEASE_MONTHS ? netEffectiveRent(unit.rent, unit.description) : netForTerm(unit.rent, unit.description, termMonths)
  const lines = [
    `- Base rent: ${money(unit.rent)} per month. Use this amount in any Marketplace price field.`,
    leaseFacts(unit),
  ]
  if (concession == null) {
    if (termMonths == null) {
      lines.push('- Do not publish a 12-month net effective rent. This listing is month-to-month.')
    } else {
      lines.push('- No free-rent month or dollars off the first month was found.')
    }
    if (special) {
      lines.push(`- Listing note: ${special.label}. ${special.detail}`)
      lines.push('- A reduced rent or free parking is not a rent concession. Do not calculate net effective rent from it.')
    } else if (termMonths != null) {
      lines.push('- Do not mention a special, discount, or net effective rent.')
    }
    return lines.join('\n')
  }
  lines.push(`- Concession, in the listing’s words: ${special?.detail || special?.label}`)
  lines.push(`- Short label: ${special?.label}`)
  lines.push(`- Net effective rent on a ${termMonths}-month lease: ${cents(concession)} per month. Show the base rent, the concession, and this net effective rent, and state the ${termMonths}-month lease.`)
  return lines.join('\n')
}

function unitFacts(unit: ListedUnit, community: CommunityProfile | undefined): string {
  const place = [unit.address, unit.city, unit.state, unit.zip].filter(Boolean).join(', ')
  return [
    '## Unit',
    `- Community name (do not mention this name anywhere in the advertisement): ${unit.propertyName}`,
    `- Address: ${place}`,
    `- County: ${unit.county} County, Pennsylvania`,
    `- Unit number: ${unit.unit || 'Unknown'}`,
    `- Bedrooms: ${bedsPhrase(unit.beds)}`,
    `- Bathrooms: ${bathsPhrase(unit.baths)}`,
    `- Square footage: ${unit.sqft ? `${unit.sqft.toLocaleString()} sq ft` : 'Unknown. Do not invent a square footage.'}`,
    `- Floor plan name: ${unit.floorPlan || 'Unknown'}`,
    `- Available: ${formatDate(unit.availableDate)}`,
    `- Floor level: unknown unless the unit description states it.`,
    `- Renovation status: unknown unless the unit description states it.`,
    '',
    '### Pricing',
    pricingFacts(unit),
    '',
    '### Laundry for this unit',
    laundryFacts(unit),
    '',
    '### Parking',
    parkingFacts(unit),
    '',
    '### Unit description',
    'Treat this as the unit-specific source. It overrides community features when they conflict.',
    '',
    unit.description || 'No unit description was supplied. Do not invent unit features.',
    '',
    '### Applicant qualifications',
    '- Must pass a background check and a credit check.',
    '- No charge-offs, collections, prior evictions, bankruptcies, or felonies.',
    '- Do not state a minimum credit score.',
    `- Gross monthly income of at least 3× the monthly base rent (${money(unit.rent * 3)}). Use the full base rent for this test, not the net effective rent.`,
    '- Include these qualifications in every ad. Do not invent any other screening rule.',
    '',
    '### Not supplied',
    '- Concession expiration date: unknown.',
    '- Upcoming pricing changes: unknown.',
    community ? '' : '- Community amenities were not stored for this complex. Do not invent them.',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
}

function communityFacts(community: CommunityProfile | undefined): string {
  if (!community) return '## Community\n\nNo stored community profile.\n'
  return [
    '## Community',
    `Source: ${community.sourceUrl}`,
    'These notes come from the community website. Travel times and nearby places below are the website’s own claims, not a new measurement. Do not add drive times that are not in this list.',
    '',
    '### Website overview',
    community.overview || 'No overview was stored.',
    '',
    '### Apartment features',
    community.featureNote || 'Features marked “select homes only” apply only when the unit description confirms them.',
    featureLines(community.apartmentFeatures),
    '',
    '### Community amenities',
    featureLines(community.communityFeatures),
    '',
    '### Pets',
    community.pets.length ? community.pets.map((pet) => `- ${pet}`).join('\n') : '- No pet policy was stored. Do not invent one.',
    '',
    '### Location notes published by the community',
    community.conveniences.length ? community.conveniences.map((item) => `- ${item}`).join('\n') : '- None stored.',
  ].join('\n')
}

function oneSkill(unit: ListedUnit): string {
  const community = bySlug.get(unit.slug)
  return `---
name: apartment-marketplace-ad-generator
description: Write one Facebook Marketplace rental ad for this unit using only the confirmed facts in this document. Do not mention the community name.
---

# Confirmed listing facts

Use only the facts in this section, plus the writing rules below. Omit anything marked unknown. Do not invent square footage, bathroom counts, fees, renovation details, availability, or travel times. Applicant qualifications are the background and credit check and the 3× rent requirement stated below. Do not state a minimum credit score.

${unitFacts(unit, community)}

${communityFacts(community)}

${INSTRUCTIONS}`
}

export function toAdSkill(units: ListedUnit[]): string {
  if (!units.length) return ''
  const skills = units.map((unit) => oneSkill(unit))
  if (skills.length === 1) return skills[0]
  return [`This file contains ${skills.length} skills. Feed one skill to the model at a time.`, '', skills.join('\n\n---\n\n')].join('\n')
}

export function adSkillFilename(units: ListedUnit[]): string {
  if (units.length === 1) {
    const unit = units[0]
    const number = (unit.unit || 'unit').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    return `marketplace-ad-${unit.slug}-${number}.md`
  }
  return `marketplace-ads-${new Date().toISOString().slice(0, 10)}.md`
}

const INSTRUCTIONS = `# Apartment Marketplace Ad Generator

## Objective

Write one Facebook Marketplace ad for this unit. It should attract qualified renters, be easy to scan on a phone, and stay specific to this home. Vary the headline, opening, sentence structure, feature order, and call to action from a generic template. Do not trade accuracy for novelty.

Do not mention roommates or divide the rent by the bedroom count. This is a listing for the entire apartment.

Do not mention the apartment community name anywhere in the advertisement, including the headline, opening, amenities, or location. Describe the home by its city, address, and features. If the website overview uses the community name, leave that name out.

## Accuracy

Priority when sources disagree:

1. The unit description and the unit facts above
2. Confirmed rent, concession, and availability above
3. The stored community website notes
4. Nothing else

Do not advertise a select-home feature unless this unit’s description confirms it. Do not advertise in-unit laundry, a patio, a balcony, a private entrance, or a particular flooring unless the facts above confirm it for this unit. Do not advertise a future amenity as available. Do not describe the home as luxury unless the confirmed features support it.

Omit unknown details. Never invent pricing. Use the background check, credit check, and 3× base-rent income requirement in the facts. Do not state a minimum credit score, and do not add any other screening rule.

## Headline

Include the bedroom count, the actual city, and one or two confirmed selling points. One or two emojis are enough. Do not put the community name in the headline or anywhere else in the ad.

## Pricing

Advertise the lease term in the facts. That term is 12 months unless the listing explicitly states another term.

When there is no rent concession, show only the base rent. Do not mention a discount or net effective rent.

When a concession is confirmed, show the base rent, the concession in the listing’s words, and the net effective rent from the facts. Name the lease length next to the net figure. Round money the reader sees to the nearest cent. Waived fees and free parking are not rent concessions.

Always end the pricing portion of the ad with: pricing and availability are subject to change, and additional fees may apply. Do not invent a deadline.

## Formatting

Facebook Marketplace strips ordinary blank lines and does not render Markdown. Format every advertisement as plain text. Insert the characters shown below. Do not write "U+2800", "U+2501", a backslash escape, or the words "blank line" in the ad.

For vertical spacing, put only this character on a line that would otherwise be empty:

${MARKETPLACE_BLANK}

Use that spacer between the headline, introduction, pricing, sections, disclaimer, call to action, and signature blocks. Do not put a spacer between individual features inside one section.

For a section heading, do not use asterisks or any other Markdown. Write the heading in uppercase, with a divider of exactly 18 heavy horizontal lines above it and below it:

${MARKETPLACE_BLANK}
${MARKETPLACE_RULE}
APARTMENT FEATURES
${MARKETPLACE_RULE}
${MARKETPLACE_BLANK}
🛏️ 1 bedroom | 1 bathroom | 700 sq. ft.
🚪 Private entrance
🧺 In-unit washer and dryer
${MARKETPLACE_BLANK}
${MARKETPLACE_RULE}
COMMUNITY AMENITIES
${MARKETPLACE_RULE}
${MARKETPLACE_BLANK}
💪 Fitness center
🎱 Game lounge

That example shows the pattern only. Do not copy its rooms, size, or amenities into an ad unless the confirmed facts include them.

Start each feature, amenity, location note, and qualification with one relevant emoji. Do not use dashes, numbers, asterisks, or bullet characters as list markers. Combine closely related facts on one line when that stays easy to scan. Keep the headline, introduction, price, disclaimer, and call to action as plain sentences, separated with the spacer character. Vary the headline, opening, feature order, and call to action. Keep this spacing and section pattern in every ad.

## Body

Write a short opening of one to three sentences that does not merely repeat the headline.

Then cover these subjects, in an order you may vary. In the advertisement, format them with the dividers and emoji lines above, not with dashes:

- Apartment features confirmed for this unit, including bedrooms, bathrooms, and square footage when known
- Community amenities that are actually confirmed
- Location, using the city, county, and the community’s published location notes. For every ad, consider Conshohocken, King of Prussia, Philadelphia, and the Main Line, and mention them only when geographically reasonable. Other nearby markets, such as Plymouth Meeting, Blue Bell, Wayne, Ardmore, Bryn Mawr, Norristown, Malvern, Phoenixville, West Chester, Collegeville, Ambler, and North Wales, belong only when a renter might actually search them together with this address. Never imply the home is in a town where it is not. Do not add drive times that are not in the facts. Mention a highway or SEPTA station only when the stored location notes support it. Do not call a neighborhood safe. Do not describe the ideal resident by age, family status, religion, or any other protected characteristic. Do not use phrases such as "perfect for young professionals," "ideal for singles," "adults only," "no children," or "perfect for couples."
- Applicant qualifications: a passed background check and credit check, with no charge-offs, collections, prior evictions, bankruptcies, or felonies, and income of at least 3× the monthly base rent. Do not mention a credit score number.
- A call to action inviting a message or a tour. Ask for a move-in date when that fits. Vary the wording.

Skip a section when the facts do not support it.

Avoid repeating stock lines such as "beautifully renovated," "conveniently located," "don't miss out," and "schedule your tour today" in every ad. No hashtags, no keyword stuffing, and no long paragraphs. Aim for about 250 to 400 words, and do not add filler to hit that range.

The community website overview may contain audience language such as "young professionals." Do not copy that into the ad.

## Signature

End every ad with this block. Separate the agent lines, the brokerage lines, and the Equal Housing Opportunity line with the spacer character. Keep the brokerage name and office number at least as prominent as the agent name and cell number. Do not add asterisks or dividers around these lines.

Kevin Cauto | PA Licensed Real Estate Salesperson
Cell: 267-566-5301
${MARKETPLACE_BLANK}
EveryHome Realty, Inc.
Office: 215-699-5555
${MARKETPLACE_BLANK}
Equal Housing Opportunity.

Do not imply that the agent owns or manages the community.

## Output

Return only the finished advertisement, ready to paste into Facebook Marketplace. Section headings are uppercase plain text between two dividers of 18 heavy horizontal lines. Spacer lines contain only the Braille blank character shown above. List lines start with an emoji. Do not use Markdown asterisks, hash headings, dash bullets, or ordinary empty lines. Do not include research notes, citations, calculations, or placeholders.
`
