import properties from '@/data/galmanProperties.json'
import { fallbackGalleryUrl, galleryFileName, galleryImageUrls, galleryPageUrl } from '@/lib/galman/gallery'
import {
  fallbackFloorPlanUrl,
  floorPlanFileName,
  floorPlanPageUrl,
  floorPlansFromGalman,
  floorPlansFromOnsite,
  matchFloorPlan,
  type FloorPlanUnit,
} from '@/lib/galman/floorPlans'
import type { GalmanProperty } from '@/lib/galman/types'
import { onsiteListingUrl } from '@/lib/onsite/listingUrl'
import { zipStore } from '@/lib/zipStore'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

const directory = properties as GalmanProperty[]
const MAX_COMMUNITIES = 8
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  Accept: 'text/html,image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
}

async function fetchBuffer(url: string): Promise<{ ok: boolean; status: number; body: Buffer; type: string }> {
  let lastStatus = 0
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetch(url, { signal: controller.signal, headers: HEADERS, cache: 'no-store' })
      lastStatus = response.status
      if ((response.status === 403 || response.status === 429) && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 800))
        continue
      }
      const body = Buffer.from(await response.arrayBuffer())
      return { ok: response.ok, status: response.status, body, type: response.headers.get('content-type') || '' }
    } catch {
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 800))
    } finally {
      clearTimeout(timer)
    }
  }
  return { ok: false, status: lastStatus, body: Buffer.alloc(0), type: '' }
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await fn(items[index], index)
    }
  }
  const workers = Math.min(limit, items.length)
  if (workers > 0) await Promise.all(Array.from({ length: workers }, () => worker()))
  return results
}

async function pageText(url: string): Promise<string | null> {
  const response = await fetchBuffer(url)
  return response.ok ? response.body.toString('utf8') : null
}

async function imageBuffer(url: string): Promise<Buffer | null> {
  const image = await fetchBuffer(url)
  const typeOk = image.type.startsWith('image/') || image.type === 'application/octet-stream' || image.type === ''
  if (!image.ok || image.body.length < 1000 || !typeOk) return null
  return image.body
}

type PhotoUnit = FloorPlanUnit & { slug: string }

function readUnits(body: { slugs?: unknown; units?: unknown }): PhotoUnit[] | null {
  if (Array.isArray(body.units)) {
    const units: PhotoUnit[] = []
    for (const entry of body.units) {
      if (!entry || typeof entry !== 'object') return null
      const record = entry as Record<string, unknown>
      if (typeof record.slug !== 'string') return null
      const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
      units.push({
        slug: record.slug,
        unit: typeof record.unit === 'string' ? record.unit : '',
        beds: number(record.beds),
        baths: number(record.baths),
        sqft: number(record.sqft),
      })
    }
    return units
  }
  if (Array.isArray(body.slugs) && body.slugs.every((slug) => typeof slug === 'string')) {
    return body.slugs.map((slug) => ({ slug, unit: '', beds: null, baths: null, sqft: null }))
  }
  return null
}

function unitLabel(unit: PhotoUnit): string {
  const size = [
    unit.beds == null ? null : unit.beds === 0 ? 'studio' : `${unit.beds} bed`,
    unit.baths == null ? null : `${unit.baths} bath`,
    unit.sqft == null ? null : `${unit.sqft} sq ft`,
  ].filter(Boolean)
  return `${unit.unit || 'Unit'}${size.length ? ` (${size.join(', ')})` : ''}`
}

function zipName(slugs: string[]): string {
  if (slugs.length === 1) return `${slugs[0]}-photos.zip`
  return `galman-photos-${new Date().toISOString().slice(0, 10)}.zip`
}

export async function POST(request: Request) {
  let units: PhotoUnit[] | null
  try {
    units = readUnits(await request.json())
  } catch {
    return Response.json({ error: 'Choose a community first.' }, { status: 400 })
  }
  if (!units?.length) return Response.json({ error: 'Choose a community first.' }, { status: 400 })
  const unique = [...new Set(units.map((unit) => unit.slug))]
  if (unique.length > MAX_COMMUNITIES) {
    return Response.json({ error: `Select units from ${MAX_COMMUNITIES} communities or fewer.` }, { status: 400 })
  }

  const chosen = unique.map((slug) => directory.find((property) => property.slug === slug))
  if (chosen.some((property) => !property)) {
    return Response.json({ error: 'That community is not in the directory.' }, { status: 400 })
  }
  const communities = chosen as GalmanProperty[]

  const files: { name: string; data: Buffer }[] = []
  const missing: string[] = []
  const unmatched: string[] = []
  let photoCount = 0
  let floorPlanCount = 0

  for (const property of communities) {
    const propertyHtml = await pageText(property.url)
    const galleryLink = propertyHtml ? galleryPageUrl(propertyHtml, property.url) : null
    const galleryFallback = fallbackGalleryUrl(property.url)
    const planLink = propertyHtml ? floorPlanPageUrl(propertyHtml, property.url) : null
    const planFallback = fallbackFloorPlanUrl(property.url)
    const [galleryHtml, planHtml, onsitePages] = await Promise.all([
      pageText(galleryLink || galleryFallback),
      pageText(planLink || planFallback),
      Promise.all(property.onsiteIds.map((id) => pageText(onsiteListingUrl(id)))),
    ])
    const gallerySource =
      galleryHtml && galleryImageUrls(galleryHtml).length
        ? galleryHtml
        : galleryLink && galleryLink !== galleryFallback
          ? await pageText(galleryFallback)
          : galleryHtml
    const urls = gallerySource ? galleryImageUrls(gallerySource) : []
    const folder = communities.length > 1 ? `${property.slug}/` : ''
    const photos = await mapPool(urls, 4, async (url, index) => {
      const data = await imageBuffer(url)
      return data ? { name: `${folder}${galleryFileName(url, index)}`, data } : null
    })
    const saved = photos.filter((photo): photo is { name: string; data: Buffer } => photo != null)
    if (!saved.length) missing.push(property.name)
    else {
      files.push(...saved)
      photoCount += saved.length
    }

    const onsitePlans = onsitePages.flatMap((html) => (html ? floorPlansFromOnsite(html) : []))
    const galmanPlans = planHtml ? floorPlansFromGalman(planHtml) : []
    const seen = new Set<string>()
    for (const unit of units.filter((entry) => entry.slug === property.slug)) {
      const plan = matchFloorPlan(unit, onsitePlans, galmanPlans)
      if (!plan) {
        unmatched.push(unitLabel(unit))
        continue
      }
      const name = `${folder}${floorPlanFileName(unit, plan.imageUrl)}`
      if (seen.has(name)) continue
      seen.add(name)
      const data = await imageBuffer(plan.imageUrl)
      if (!data) {
        unmatched.push(unitLabel(unit))
        continue
      }
      files.push({ name, data })
      floorPlanCount += 1
    }
  }

  if (!files.length) {
    return Response.json({ error: `No gallery photos found for ${missing.join(', ') || 'the selected communities'}.` }, { status: 404 })
  }

  const zip = zipStore(files)
  const filename = zipName(unique)
  return new Response(new Uint8Array(zip), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Gallery-Count': String(photoCount),
      'X-Gallery-Missing': encodeURIComponent(missing.join(', ')),
      'X-Floor-Plan-Count': String(floorPlanCount),
      'X-Floor-Plan-Missing': encodeURIComponent(unmatched.join(', ')),
    },
  })
}
