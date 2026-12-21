import { DemoPhoto } from './demo-media'
import type { DemoImage } from './demo-media'
import { Placeholder } from './ui'

export function CategoryCard({ title, onOpen, editorial = false, image, photoLabel = 'Фото' }: {
  title: string
  onOpen: () => void
  editorial?: boolean
  image?: DemoImage
  photoLabel?: string
}) {
  if (!editorial) return <button type="button" className="catalog-category-card" onClick={onOpen}>
    <Placeholder className="catalog-category-photo"><span aria-hidden="true">{photoLabel}</span></Placeholder>
    <strong>{title}</strong>
  </button>

  return <button type="button" className="catalog-masonry-card" onClick={onOpen}>
    <span className="catalog-masonry-media" aria-hidden="true">
      <span>{photoLabel}</span>
      {image && <DemoPhoto image={image} />}
    </span>
    <strong>{title}</strong>
  </button>
}
