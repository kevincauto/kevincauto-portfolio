import { fallbackGalleryUrl, galleryFileName, galleryImageUrls, galleryPageUrl } from '@/lib/galman/gallery'
import { zipStore } from '@/lib/zipStore'

const page = `
<a href="/property/montgomery-court/montgomery-court-gallery/">Gallery</a>
<a href="https://galmangroup.com/wp-json/oembed/1.0/embed?url=https%3A%2F%2Fgalmangroup.com%2Fproperty%2Fmontgomery-court%2Fmontgomery-court-gallery%2F">oembed</a>
<a href="https://galmangroup.com/wp-content/uploads/2026/01/montgomery-court-gallery-new10.jpg">raw</a>
`

const gallery = `
<a class="e-gallery-item elementor-gallery-item" href="https://galmangroup.com/wp-content/uploads/2026/01/montgomery-court-gallery-new10.jpg">
<a href="https://galmangroup.com/wp-content/uploads/2026/01/photo%20two.jpg" class="elementor-gallery-item e-gallery-item">
<a class="e-gallery-item" href="https://galmangroup.com/wp-content/uploads/2026/01/montgomery-court-gallery-new10.jpg">
<img src="https://galmangroup.com/wp-content/uploads/2025/12/galman-logo-color.svg" />
<a href="https://galmangroup.com/wp-content/uploads/2025/12/daa-logo.jpg"><img /></a>
`

describe('gallery', () => {
  it('finds the community gallery page and ignores image links', () => {
    expect(galleryPageUrl(page, 'https://galmangroup.com/property/montgomery-court/')).toBe(
      'https://galmangroup.com/property/montgomery-court/montgomery-court-gallery/'
    )
    expect(fallbackGalleryUrl('https://galmangroup.com/property/millstone-village')).toBe(
      'https://galmangroup.com/property/millstone-village/millstone-village-gallery/'
    )
  })

  it('keeps full-size gallery photos and drops logos', () => {
    expect(galleryImageUrls(gallery)).toEqual([
      'https://galmangroup.com/wp-content/uploads/2026/01/montgomery-court-gallery-new10.jpg',
      'https://galmangroup.com/wp-content/uploads/2026/01/photo%20two.jpg',
    ])
    expect(galleryFileName('https://galmangroup.com/wp-content/uploads/2026/01/photo%20two.jpg', 1)).toBe('02-photo-two.jpg')
  })

  it('stores a zip that contains the file bytes', () => {
    const zip = zipStore([{ name: 'montgomery-court/01-kitchen.jpg', data: Buffer.from('jpeg-bytes') }])
    expect(zip.subarray(0, 2).toString()).toBe('PK')
    expect(zip.includes(Buffer.from('montgomery-court/01-kitchen.jpg'))).toBe(true)
    expect(zip.includes(Buffer.from('jpeg-bytes'))).toBe(true)
  })
})
