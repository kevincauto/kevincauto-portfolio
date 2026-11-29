import { parse, type HTMLElement } from 'node-html-parser'

export type ListedFloorPlan = {
  name: string
  beds: number
  baths: number
  sqftMin: number
  sqftMax: number
  imageUrl: string
}

export type FloorPlanUnit = {
  unit: string
  beds: number | null
  baths: number | null
  sqft: number | null
}

function clean(value: string | undefined | null): string {
  return (value || '').replace(/\s+/g, ' ').trim()
}

function comingSoon(value: string): boolean {
  return /coming[- ]soon/i.test(value)
}

function parseBeds(text: string): number | null {
  const match = text.match(/(\d+(?:\.\d+)?)\s*beds?/i)
  if (match) return Math.round(Number(match[1]))
  if (/studio|efficiency/i.test(text)) return 0
  return null
}

function parseBaths(text: string): number | null {
  const match = text.match(/(\d+(?:\.\d+)?)\s*baths?/i)
  if (match) return Number(match[1])
  if (/\bbath\b/i.test(text)) return 1
  return null
}

function splitConcatenatedSqft(digits: string): [number, number] | null {
  const options: [number, number][] = []
  for (let split = 3; split <= 4; split += 1) {
    const rest = digits.length - split
    if (rest < 3 || rest > 4) continue
    const min = Number(digits.slice(0, split))
    const max = Number(digits.slice(split))
    if (min >= 250 && max <= 4000 && max > min && max - min <= 800) options.push([min, max])
  }
  options.sort((a, b) => a[1] - a[0] - (b[1] - b[0]))
  return options[0] || null
}

export function parseSqftRange(text: string): [number, number] | null {
  const normalized = text.replace(/[–—]/g, '-').replace(/,/g, '')
  const ranged = normalized.match(/(\d+)\s*-\s*(\d+)/)
  if (ranged) {
    const min = Number(ranged[1])
    const max = Number(ranged[2])
    if (max >= min) return [min, max]
  }
  const single = normalized.match(/(\d+)\s*sq/i)
  if (!single) return null
  const digits = single[1]
  if (digits.length >= 6 || Number(digits) > 4000) return splitConcatenatedSqft(digits)
  return [Number(digits), Number(digits)]
}

function largestImage(img: HTMLElement): string {
  const src = img.getAttribute('src') || ''
  const candidates: { url: string; width: number }[] = []
  if (src) candidates.push({ url: src, width: Number(img.getAttribute('width')) || 0 })
  for (const part of (img.getAttribute('srcset') || '').split(',')) {
    const match = part.trim().match(/^(\S+)\s+(\d+)w$/i)
    if (match) candidates.push({ url: match[1], width: Number(match[2]) })
  }
  candidates.sort((a, b) => b.width - a.width)
  return candidates[0]?.url || ''
}

export function floorPlanPageUrl(html: string, propertyUrl: string): string | null {
  const hrefs = [...html.matchAll(/href="([^"]+)"/gi)].map((match) => match[1].replace(/&amp;/g, '&'))
  const page = hrefs.find((href) => {
    if (!/floor[-_ ]?plans/i.test(href)) return false
    if (/wp-content|oembed|\.(?:jpe?g|png|webp|svg)(?:$|\?)/i.test(href)) return false
    return /\/property\//.test(href) || href.startsWith('/')
  })
  if (!page) return null
  return new URL(page, propertyUrl).href
}

export function fallbackFloorPlanUrl(propertyUrl: string): string {
  const url = new URL(propertyUrl.endsWith('/') ? propertyUrl : `${propertyUrl}/`)
  const slug = url.pathname.split('/').filter(Boolean).pop() || 'floor-plans'
  return new URL(`${slug}-floor-plans/`, url).href
}

export function floorPlansFromOnsite(html: string): ListedFloorPlan[] {
  const plans: ListedFloorPlan[] = []
  for (const block of parse(html).querySelectorAll('.floor_plan')) {
    const name = clean(block.querySelector('.floor_plan_name')?.text)
    const size = clean(block.querySelector('.floor_plan_size')?.text)
    const link = block.querySelector('a.floor_plan_image')
    const imageUrl = link?.getAttribute('href') || ''
    const beds = parseBeds(size)
    const baths = parseBaths(size)
    const sqft = size.match(/([\d,]+)\s*sq\.?\s*ft/i)
    const exact = sqft ? Number(sqft[1].replace(/,/g, '')) : null
    if (!imageUrl || comingSoon(imageUrl) || beds == null || baths == null || exact == null) continue
    plans.push({ name, beds, baths, sqftMin: exact, sqftMax: exact, imageUrl })
  }
  return plans
}

export function floorPlansFromGalman(html: string): ListedFloorPlan[] {
  const plans: ListedFloorPlan[] = []
  for (const item of parse(html).querySelectorAll('.jet-listing-grid__item')) {
    const bits = item.querySelectorAll('.elementor-icon-list-text').map((node) => clean(node.text))
    const bedsText = bits.find((text) => /bed/i.test(text)) || ''
    const bathsText = bits.find((text) => /bath/i.test(text)) || ''
    const sqftText = bits.find((text) => /sq/i.test(text)) || ''
    const img = item.querySelector('img')
    if (!bedsText || !bathsText || !sqftText || !img) continue
    const imageUrl = largestImage(img)
    const beds = parseBeds(bedsText)
    const baths = parseBaths(bathsText)
    const range = parseSqftRange(sqftText)
    if (!imageUrl || comingSoon(`${imageUrl} ${img.getAttribute('alt') || ''}`) || beds == null || baths == null || !range) continue
    plans.push({
      name: clean(item.querySelector('h3')?.text),
      beds,
      baths,
      sqftMin: range[0],
      sqftMax: range[1],
      imageUrl,
    })
  }
  return plans
}

function imageBedCount(url: string): number | null {
  const name = decodeURIComponent(url).toLowerCase()
  const match = name.match(/(\d)\s*[-_]?\s*(?:bdrms?|bed(?:room)?s?|br)(?:[a-z](?![a-z]))?(?![a-z])/)
  if (match) return Number(match[1])
  if (/studio/.test(name)) return 0
  return null
}

function imageFits(plan: ListedFloorPlan, beds: number): boolean {
  const stated = imageBedCount(plan.imageUrl)
  return stated == null || stated === beds
}

export function matchFloorPlan(unit: FloorPlanUnit, onsite: ListedFloorPlan[], galman: ListedFloorPlan[]): ListedFloorPlan | null {
  if (unit.beds == null || unit.baths == null || unit.sqft == null) return null
  const sameSize = (plan: ListedFloorPlan) => plan.beds === unit.beds && plan.baths === unit.baths && imageFits(plan, unit.beds as number)
  const exact = onsite.find((plan) => sameSize(plan) && plan.sqftMin === unit.sqft && plan.sqftMax === unit.sqft)
  if (exact) return exact
  const ranges = galman
    .filter((plan) => sameSize(plan) && unit.sqft != null && unit.sqft >= plan.sqftMin && unit.sqft <= plan.sqftMax)
    .sort((a, b) => a.sqftMax - a.sqftMin - (b.sqftMax - b.sqftMin))
  return ranges[0] || null
}

export function floorPlanFileName(unit: FloorPlanUnit, imageUrl: string): string {
  const number = (unit.unit || 'unit').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unit'
  const beds = unit.beds == null ? 'beds' : unit.beds === 0 ? 'studio' : `${unit.beds}bed`
  const baths = unit.baths == null ? 'bath' : `${String(unit.baths).replace('.', '-')}bath`
  const sqft = unit.sqft == null ? 'sqft' : `${unit.sqft}sqft`
  const extension = new URL(imageUrl).pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || 'jpg'
  return `floor-plan-${number}-${beds}-${baths}-${sqft}.${extension}`
}
