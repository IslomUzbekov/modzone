import { DemoPhoto } from './demo-media'
import type { DemoImage } from './demo-media'
import { BloomIcon } from './bloom-icon'

export function PromoBanner({ variant, title, description, image, eager, action, onAction, opensDialog, tone }: {
  variant: 'large' | 'compact' | 'mini'
  tone?: 'sale'
  title: string
  description?: string
  image?: DemoImage
  eager?: boolean
  action?: string
  onAction?: () => void
  opensDialog?: boolean
}) {
  return <section className="promo-banner" data-promo-variant={variant} data-promo-tone={tone} data-promo-image={Boolean(image) || undefined} aria-label={title}>
    <div className="promo-banner-content">
      <div className="promo-banner-copy">
        {description && <p>{description}</p>}
        <h2>{title}</h2>
      </div>
      {action && onAction && <button type="button" className="promo-banner-action" onClick={onAction}
        aria-haspopup={opensDialog ? 'dialog' : undefined}>
        <span>{action}</span><BloomIcon name="next" />
      </button>}
    </div>
    {onAction && !action && <button type="button" className="promo-banner-hit-area" aria-label={title}
      onClick={onAction} aria-haspopup={opensDialog ? 'dialog' : undefined} />}
    {image && <div className="promo-banner-media" aria-hidden="true">
      <DemoPhoto image={image} eager={eager} />
    </div>}
  </section>
}
