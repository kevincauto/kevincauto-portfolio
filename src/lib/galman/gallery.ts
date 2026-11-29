const IMAGE_URL = /https:\/\/galmangroup\.com\/wp-content\/uploads\/[^"'\s>]+\.(?:jpe?g|png|webp)/i

export function galleryPageUrl(html: string, propertyUrl: string): string | null {
  const hrefs = [...html.matchAll(/href="([^"]+)"/gi)].map((match) => match[1].replace(/&amp;/g, '&'))
  const page = hrefs.find((href) => {
    if (!/gallery/i.test(href)) return false
    if (/wp-content|oembed|\.(?:jpe?g|png|webp|svg)(?:$|\?)/i.test(href)) return false
    return /\/property\//.test(href) || href.startsWith('/')
  })
  if (!page) return null
  return new URL(page, propertyUrl).href
}

export function fallbackGalleryUrl(propertyUrl: string): string {
  const url = new URL(propertyUrl.endsWith('/') ? propertyUrl : `${propertyUrl}/`)
  const slug = url.pathname.split('/').filter(Boolean).pop() || 'gallery'
  return new URL(`${slug}-gallery/`, url).href
}

export function galleryImageUrls(html: string): string[] {
  const urls: string[] = []
  for (const match of html.matchAll(/<a\b([^>]*)>/gi)) {
    const attrs = match[1]
    if (!/\b(?:e-gallery-item|elementor-gallery-item)\b/.test(attrs)) continue
    const href = /href="([^"]+)"/i.exec(attrs)
    const image = href?.[1].replace(/&amp;/g, '&').match(IMAGE_URL)
    if (image) urls.push(image[0])
  }
  return [...new Set(urls)]
}

export function galleryFileName(url: string, index: number): string {
  const base = decodeURIComponent(new URL(url).pathname.split('/').pop() || `photo-${index + 1}.jpg`)
  const clean = base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-|-$/g, '') || `photo-${index + 1}.jpg`
  return `${String(index + 1).padStart(2, '0')}-${clean}`
}
