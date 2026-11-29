import properties from '@/data/galmanProperties.json'
import { fallbackGalleryUrl, galleryFileName, galleryImageUrls, galleryPageUrl } from '@/lib/galman/gallery'
import type { GalmanProperty } from '@/lib/galman/types'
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

async function galleryHtml(propertyUrl: string): Promise<string | null> {
  const property = await fetchBuffer(propertyUrl)
  if (!property.ok) return null
  const html = property.body.toString('utf8')
  const linked = galleryPageUrl(html, propertyUrl)
  const fallback = fallbackGalleryUrl(propertyUrl)
  const galleryUrl = linked || fallback
  const gallery = await fetchBuffer(galleryUrl)
  if (gallery.ok && galleryImageUrls(gallery.body.toString('utf8')).length) return gallery.body.toString('utf8')
  if (linked && linked !== fallback) {
    const second = await fetchBuffer(fallback)
    if (second.ok) return second.body.toString('utf8')
  }
  return gallery.ok ? gallery.body.toString('utf8') : null
}

function zipName(slugs: string[]): string {
  if (slugs.length === 1) return `${slugs[0]}-photos.zip`
  return `galman-photos-${new Date().toISOString().slice(0, 10)}.zip`
}

export async function POST(request: Request) {
  let slugs: unknown
  try {
    const body = await request.json()
    slugs = body?.slugs
  } catch {
    return Response.json({ error: 'Choose a community first.' }, { status: 400 })
  }
  if (!Array.isArray(slugs) || slugs.some((slug) => typeof slug !== 'string')) {
    return Response.json({ error: 'Choose a community first.' }, { status: 400 })
  }
  const unique = [...new Set(slugs)]
  if (!unique.length) return Response.json({ error: 'Choose a community first.' }, { status: 400 })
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

  for (const property of communities) {
    const html = await galleryHtml(property.url)
    const urls = html ? galleryImageUrls(html) : []
    if (!urls.length) {
      missing.push(property.name)
      continue
    }
    const photos = await mapPool(urls, 4, async (url, index) => {
      const image = await fetchBuffer(url)
      const typeOk = image.type.startsWith('image/') || image.type === 'application/octet-stream' || image.type === ''
      if (!image.ok || image.body.length < 1000 || !typeOk) return null
      const folder = communities.length > 1 ? `${property.slug}/` : ''
      return { name: `${folder}${galleryFileName(url, index)}`, data: image.body }
    })
    const saved = photos.filter((photo): photo is { name: string; data: Buffer } => photo != null)
    if (!saved.length) missing.push(property.name)
    else files.push(...saved)
  }

  if (!files.length) {
    return Response.json({ error: `No gallery photos found for ${missing.join(', ')}.` }, { status: 404 })
  }

  const zip = zipStore(files)
  const filename = zipName(unique)
  return new Response(new Uint8Array(zip), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Gallery-Count': String(files.length),
      'X-Gallery-Missing': encodeURIComponent(missing.join(', ')),
    },
  })
}
