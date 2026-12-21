import { useState } from 'react'
import { products } from './shop'
import type { Category } from './shop'

export type DemoImage = { src: string; position?: string }

export function productDemoGallery(productId: string, color: string): DemoImage[] {
  const item = products.find(product => product.id === productId)
  const photos = item?.photos?.[color] ?? item?.photos?.[''] ?? []
  return (photos.length ? photos : item?.image ? [item.image] : []).map(src => ({ src }))
}
export function productDemoPhoto(productId: string, color: string) {
  return productDemoGallery(productId, color)[0]
}
export const homeBannerPhotos: Partial<Record<'everyday' | 'newest' | 'category', DemoImage>> = {}
export const directionBannerPhotos: Partial<Record<string, DemoImage>> = {}
export const categoryPhotos: Partial<Record<string, DemoImage>> = {}
export function categoryDemoPhoto(direction: string | undefined, category: string, group?: Category) {
  return categoryPhotos[(direction ?? '') + ':' + category] ?? categoryPhotos[category] ?? (group ? categoryPhotos[group] : undefined)
}

export function DemoPhoto({ image, eager = false, alt = '' }: { image: DemoImage; eager?: boolean; alt?: string }) {
  const [loadedSource, setLoadedSource] = useState<string>()
  const loaded = loadedSource === image.src
  return <img className="demo-photo" src={image.src} alt={alt} aria-hidden={!loaded || !alt || undefined}
    loading={eager ? 'eager' : 'lazy'} decoding="async" style={{ objectPosition: image.position }}
    data-loaded={loaded || undefined} onLoad={() => setLoadedSource(image.src)} onError={() => setLoadedSource(undefined)} />
}
