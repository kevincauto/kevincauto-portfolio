/**
 * Pull community copy and amenity lists from cached Galman property pages.
 *
 *   node scripts/extract-galman-communities.mjs
 *
 * Reads /tmp/galman-sync/*.html written by sync-galman-properties.mjs.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cacheDir = '/tmp/galman-sync'
const propertiesFile = path.join(root, 'src/data/galmanProperties.json')
const outFile = path.join(root, 'src/data/galmanCommunities.json')

function decode(value) {
  return value
    .replace(/&#8217;|&#x2019;|&#8216;/g, "'")
    .replace(/&#8220;|&#8221;|&#x201c;|&#x201d;/g, '"')
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/g, '–')
    .replace(/&#038;|&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function features(html, heading) {
  const found = new RegExp(`<h[23][^>]*>\\s*${heading}\\s*</h[23]>`, 'i').exec(html)
  if (!found) return { items: [], note: '' }
  const nextHeading = html.slice(found.index + found[0].length).search(/<h[123][^>]*>/i)
  const region = html.slice(found.index, nextHeading === -1 ? found.index + 20000 : found.index + found[0].length + nextHeading)
  const list = region.match(/<ul>([\s\S]*?)<\/ul>/i)
  const rawItems = list
    ? [...list[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((item) => decode(item[1]))
    : [...region.matchAll(/jet-listing-dynamic-field__content"[^>]*>([\s\S]*?)<\/div>/gi)].map((item) => decode(item[1]))
  const anyStar = rawItems.some((text) => /\*/.test(text))
  const blanketSelect = /available in select homes/i.test(region) && rawItems.length > 0 && !anyStar
  return {
    items: rawItems
      .map((raw) => {
        const select = /\*|select\b|some (?:homes|residences|apartments)|available in select/i.test(raw)
        return { text: raw.replace(/\*+/g, '').replace(/\s+/g, ' ').trim(), select }
      })
      .filter((item) => item.text),
    note: blanketSelect
      ? 'The community page says some apartment features are available only in select homes, but it does not mark which lines. Advertise an apartment feature only when this unit’s description confirms it.'
      : '',
  }
}

function firstFeatures(html, headings) {
  for (const heading of headings) {
    const found = features(html, heading)
    if (found.items.length) return found
  }
  return { items: [], note: '' }
}

function overview(html) {
  const paragraphs = [
    ...[...html.matchAll(/<div class="et_pb_text_inner"><p>([\s\S]*?)<\/p>/gi)],
    ...[...html.matchAll(/<p>([\s\S]*?)<\/p>/gi)],
  ].map((match) => decode(match[1]))
  return (
    paragraphs.find((text) => text.length > 120 && !/learn more about our apartment community/i.test(text) && !/join the waitlist/i.test(text)) ||
    ''
  )
}

async function loadHtml(url) {
  const file = `${Buffer.from(url.endsWith('/') ? url : `${url}/`).toString('base64url')}.html`
  if (files.includes(file)) return readFile(path.join(cacheDir, file), 'utf8')
  console.log(`fetch ${url}`)
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      Accept: 'text/html',
    },
  })
  const html = await response.text()
  if (!response.ok || html.length < 8000) return ''
  await writeFile(path.join(cacheDir, file), html)
  files.push(file)
  return html
}

const properties = JSON.parse(await readFile(propertiesFile, 'utf8'))
const files = await readdir(cacheDir)
const communities = []
const missing = []

for (const property of properties) {
  const url = property.url.replace(/\/$/, '')
  let html = await loadHtml(`${url}/`)
  if (!html) {
    missing.push(property.slug)
    continue
  }
  let amenityHtml = ''
  let apartment = firstFeatures(html, ['Apartment Features'])
  let community = firstFeatures(html, ['Community Features'])
  let conveniences = firstFeatures(html, ['Conveniences', 'Location', 'Neighborhood', 'Around the Neighborhood']).items.map((item) => item.text)
  if (!apartment.items.length) {
    const link = html.match(/href="([^"]*amenities\/)"/i)
    if (link) {
      amenityHtml = await loadHtml(new URL(link[1], property.url).href)
      if (amenityHtml) {
        apartment = firstFeatures(amenityHtml, ['Apartment Features'])
        community = firstFeatures(amenityHtml, ['Community Features'])
        const extraPlaces = firstFeatures(amenityHtml, ['Conveniences', 'Location', 'Neighborhood']).items.map((item) => item.text)
        if (extraPlaces.length) conveniences = extraPlaces
        if (!conveniences.length) {
          const place = [...amenityHtml.matchAll(/<p>([\s\S]*?)<\/p>/gi)]
            .map((match) => decode(match[1]))
            .find((text) => text.length > 120 && /located|minutes|road|trail|shopping/i.test(text))
          if (place) conveniences = [place]
        }
      }
    }
  }
  const apartmentFeatures = apartment.items
  const communityFeatures = community.items
  const petHeading = firstFeatures(amenityHtml || html, ['A Pet-friendly community', 'Pet Policy', 'Pets']).items
  const petItems = petHeading.length
    ? petHeading
    : [...apartmentFeatures, ...communityFeatures].filter((item) => /\bpets?\b|\bdogs?\b|\bcats?\b/i.test(item.text))
  const pets = [...new Map(petItems.map((item) => [item.text, item.select ? `${item.text} (select homes)` : item.text])).values()]
  communities.push({
    slug: property.slug,
    name: property.name,
    sourceUrl: property.url,
    overview: overview(html),
    apartmentFeatures,
    communityFeatures,
    conveniences,
    pets,
    ...(apartment.note ? { featureNote: apartment.note } : {}),
  })
}

communities.sort((left, right) => left.name.localeCompare(right.name))
await writeFile(outFile, `${JSON.stringify(communities, null, 2)}\n`)
const thin = communities.filter((community) => !community.overview || !community.apartmentFeatures.length)
console.log(`wrote ${communities.length} communities`)
if (missing.length) console.log('missing cache', missing.join(', '))
if (thin.length) console.log('thin', thin.map((community) => community.slug).join(', '))
