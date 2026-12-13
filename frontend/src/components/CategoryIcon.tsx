import { useId } from 'react'
import { useStoreTheme } from '../contexts/StoreTheme'

const illustrations = {
    clothing: ['M28 8c0-5 8-6 8 0 0 3-4 4-4 7l24 13q4 3 1 6H7q-3-3 1-6l24-13Zm-10 26h28l-2 22H20Z', 'M9 30h46M21 42q11 4 22 0M21 49h22', '#b49b8a', '#755746'],
    tee: ['M22 10 13 13 4 26l10 7 6-7v29h24V26l6 7 10-7-9-13-9-3c-2 6-18 6-20 0Z', 'M23 11q9 12 18 0M11 29l8-13m34 13-8-13M21 50h22', '#c68f7f', '#8d584b'],
    shirt: ['M23 8 13 13 5 45l10 4 5-16-1 23h26l-1-23 5 16 10-4-8-32-10-5q-9 4-18 0Z', 'm23 8 9 13-11-5 2-8m18 0-9 13 11-5-2-8M32 21v34m5-25h7v8h-7ZM7 40l10 4m30 0 10-4', '#a4b7cd', '#536b8c'],
    dress: ['M22 14 20.5 5q-.2-2 2-2 1.5 0 2 2l2 8c2 .5 4 2.2 5.5 4.1 1.6-1.9 3.6-3.6 5.6-4.1l2-8q.5-2 2-2 2.1 0 1.9 2L42 14q5.1 3.5 1.5 10.7-2.7 4-3.2 8.1 7.8 10.3 14.6 26-3.3 3.7-12 2.3-10.9 5.2-21.8 0-8.7 1.4-12-2.3 6.8-15.7 14.6-26-.5-4.1-3.2-8.1Q17 17.5 22 14Z', 'M22 14q3.6-2.8 8.1 1.3l1.9 1.8 1.9-1.8q4.5-4.1 8.1-1.3M23.7 32.8q8.3 2.1 16.6 0M24 35.9q8 2.1 16 0m-13 6q-3.5 8.2-5.9 19.2m15.9-19.2q3.5 8.2 5.9 19.2', '#dcaaa9', '#ad7372'],
    pants: ['M21 4q11 1.2 22 0 1.5 0 1.7 2l.8 4.8q2.4 6 3.7 12.7l5.1 35q-1 2.8-17.8 2.1-1.4-.1-1.5-1.8L32 25.6l-3 33.2q-.1 1.7-1.5 1.8-16.8.7-17.8-2.1l5.1-35q1.3-6.7 3.7-12.7l.8-4.8q.2-2 1.7-2Z', 'M18.5 10.8Q32 13 45.5 10.8m-20 .8q-1.6 8.4-9.2 10M38.5 11.6q1.6 8.4 9.2 10M32 12v9m0-13.4h.05', '#8da1ba', '#586e88'],
    hoodie: ['M16 17C12 10 22 2.5 32 2.5S52 10 48 17q7 4 9.6 16.2L62 52q.6 3-2 4.2l.7 3.4q-3.8 2.4-8.2 1.4L51 56.7l-2.8-3-.6 7.2q0 1.5-2 1.8H18.4q-2-.3-2-1.8l-.6-7.2-2.8 3-1.5 4.3q-4.4 1-8.2-1.4l.7-3.4Q1.4 55 2 52l4.4-18.8Q9 21 16 17Z', 'M16 17q6.6 5 16 3.8Q41.4 22 48 17M21 10.8q11-4.1 22 0L32 20.6Zm5.8 10.8v12m10.4-12v12M16 29.5l-.7 20q-.1 4.6-2.3 7.2M48 29.5l.7 20q.1 4.6 2.3 7.2M20 52l5-8h14l5 8M16.8 57.6h30.4M4 56.2l7.8 2m48.2-2-7.8 2', '#bba7c5', '#806989'],
    skirt: ['M18.4 11q13.6 1.9 27.2 0 1-.1 1.3 1.6l.9 5Q54 27 60.5 49.2q-.3 2.6-8.6 4.1-4.5 4.1-11.1 2.5-2.7 2.9-8.8 2.6-6.1.3-8.8-2.6-6.6 1.6-11.1-2.5-8.3-1.5-8.6-4.1Q10 27 16.2 17.6l.9-5q.3-1.7 1.3-1.6Z', 'M16.2 17.6q15.8 2.6 31.6 0M22 18.8q-6.2 15-9.9 34.5m16.7-30.8-5.6 33.3m12-33.3 5.6 33.3m1.2-37q6.2 15 9.9 34.5', '#adba9d', '#728267'],
    coat: ['M23 6 12 12 5 48l10 4 4-18-2 24h30l-2-24 4 18 10-4-7-36-11-6Z', 'm23 6 9 10 9-10m-20 7-3 9 8 4-3 8 9 7 9-7-3-8 8-4-3-9M32 17v41m-7-8 4-4m10 4-4-4m2-6h.1', '#c6ab8f', '#795d45'],
    sneaker: ['M5 43q4-2 9-5l5-18 11 4 6 11 7 3 13 3q5 2 5 8v5H4v-6q0-3 1-5Z', 'M4 48q14 2 27-1l10-2 19 2M19 27l12 3m-14 2 17 3m-17 3 13 2m10 5-6-6', '#a8bbc4', '#4b6a77'],
    shoes: ['M4 39q6-3 10-13l7 3 5 12 8 2v11H4Zm31-11q7-4 12-15l8 3 3 11 3 5v13H39l-4-4Z', 'M4 48h30m5-9h22M13 34l10 4m22-15 12 3', '#c2a48c', '#765843'],
    bag: ['M12 22h40l5 32H7Zm8 0v-6a12 12 0 0 1 24 0v6h-4v-6a8 8 0 1 0-16 0v6Z', 'M12 24q6 14 20 14t20-14M28 36h8v7h-8zM10 49h44', '#c69478', '#774831'],
    accessories: ['M4 26q4-8 15-7 11 1 12 7h2q1-6 12-7 11-1 15 7l-4 12q-3 7-11 7-11-1-12-14h-2q-1 13-12 14-8 0-11-7Z', 'M7 27q8-3 16 1m18 0q8-4 16-1M14 36l7-5m22 5 7-5', '#b49ba8', '#6d5264'],
    extras: ['M18 21v-5a9 9 0 0 1 18 0v5h9l4 29H5l4-29Zm23 13 11-9 8 8-10 11-9-1Z', 'M9 24q5 11 18 11t18-11m-23 9h10v6H22m30-7h.1', '#b6a182', '#6a593e'],
    lingerie: ['M12 20V7q.1-2.4 2.2-2.4 2 0 2.1 2.5v12.1q8.8 1 15.7 11.3 6.9-10.3 15.7-11.3V7.1q.1-2.5 2.1-2.5 2.1 0 2.2 2.4v13q6 4.5 5.6 10.8-.6 7.7-8.7 8.8-9.6 1.1-16.9-7-7.3 8.1-16.9 7-8.1-1.1-8.7-8.8Q6 24.5 12 20ZM9.2 45q11.8 1.5 22.8 1.8 11-.3 22.8-1.8l.9 6.9q-13.1 4.6-19.4 13h-8.6q-6.3-8.4-19.4-13Z', 'M12 20q1.9-1.3 4.3-.8m31.4 0q2.4-.5 4.3.8M9.7 25.7q1.1 10.2 8.9 13.5m35.7-13.5q-1.1 10.2-8.9 13.5M32 48q-5.4-3.8-5.2-.1.6 2.4 5.2.1m0 0q5.4-3.8 5.2-.1-.6 2.4-5.2.1m0 0-4 4.1m4-4.1 4 4.1', '#e2c9bd', '#aa8f83'],
    generic: ['M9 12h46v40H9Zm0 9h46', 'M20 31h24M20 41h16M15 16h.1', '#b3b4aa', '#606354'],
} as const

const flatPanels: Partial<Record<keyof typeof illustrations, readonly [string, string]>> = {
    dress: ['M24 33q8 2 16 0v4q-8 2-16 0z', '#a56d6a'],
    pants: ['M20 4q12 1 24 0l1.5 6.8q-13.5 2.2-27 0z', '#657d98'],
    hoodie: ['M21 10.8q11-4.1 22 0L32 20.6Zm-3.8 47h29.6v4H17.2Z', '#9b84ab'],
    skirt: ['M18.4 11q13.6 1.9 27.2 0l2.2 6.6q-15.8 2.6-31.6 0z', '#87977b'],
    lingerie: ['M9.7 25.7q1.1 10.2 8.9 13.5Q11 38 8 34Zm44.6 0q-1.1 10.2-8.9 13.5Q53 38 56 34Z', '#c0a79b'],
}

type CategoryIconName = keyof typeof illustrations
const subjects = new Map<string, CategoryIconName>([
    ['clothing', 'clothing'], ['footwear', 'shoes'], ['extras', 'extras'], ['tee', 'tee'],
    ['shirt', 'shirt'], ['dress', 'dress'], ['pants', 'pants'], ['sweat', 'hoodie'],
    ['coat', 'coat'], ['skirt', 'skirt'], ['shoe', 'sneaker'], ['bag', 'bag'], ['acc', 'accessories'],
    ['hoodie', 'hoodie'], ['lingerie', 'lingerie'], ['trousers', 'pants'], ['jeans', 'pants'],
    ['t-shirts', 'tee'], ['dresses', 'dress'], ['skirts', 'skirt'], ['handbags', 'bag'],
    ['sunglasses', 'accessories'], ['shoes', 'shoes'], ['sneakers', 'sneaker'],
])

export function categoryIconName(slug?: string): CategoryIconName {
    return subjects.get(slug?.replace(/^modzone-demo-/, '') ?? '') ?? 'generic'
}

export default function CategoryIcon({ slug }: { slug?: string }) {
    const { design } = useStoreTheme()
    const mask = useId()
    const family = design.icons
    const name = categoryIconName(slug)
    const [silhouette, details, color, tone] = illustrations[name]
    const panel = flatPanels[name]
    const filled = family === 'glyph' || family === 'flat' || family === 'lineal-color'
    const outlined = family === 'lineal' || family === 'lineal-color'
    return (
        <svg width="64" height="64" viewBox="0 0 64 67" aria-hidden="true" focusable="false"
            data-family={family} data-category-icon={name}>
            {family === 'glyph' && <mask id={mask} x="0" y="0" width="64" height="67" maskUnits="userSpaceOnUse">
                <rect width="64" height="67" fill="white" />
                <path d={details} fill="none" stroke="black" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </mask>}
            <path d={silhouette} fill={family === 'glyph' ? 'currentColor' : filled ? color : 'none'}
                fillRule="evenodd" stroke={outlined ? 'currentColor' : 'none'} strokeWidth="2.05"
                strokeLinecap="round" strokeLinejoin="round" mask={family === 'glyph' ? 'url(#' + mask + ')' : undefined} />
            {family === 'flat' && panel && <path d={panel[0]} fill={panel[1]} />}
            {family !== 'glyph' && <path d={details} fill="none" stroke={outlined ? 'currentColor' : tone}
                strokeWidth={outlined ? '1.75' : '1.65'} strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
    )
}
