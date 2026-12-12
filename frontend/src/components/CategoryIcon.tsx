import { useId } from 'react'
import { useStoreTheme } from '../contexts/StoreTheme'

const illustrations = {
    clothing: ['M28 8c0-5 8-6 8 0 0 3-4 4-4 7l24 13q4 3 1 6H7q-3-3 1-6l24-13Zm-10 26h28l-2 22H20Z', 'M9 30h46M21 42q11 4 22 0M21 49h22', '#b49b8a', '#755746'],
    tee: ['M22 10 13 13 4 26l10 7 6-7v29h24V26l6 7 10-7-9-13-9-3c-2 6-18 6-20 0Z', 'M23 11q9 12 18 0M11 29l8-13m34 13-8-13M21 50h22', '#c68f7f', '#8d584b'],
    shirt: ['M23 8 13 13 5 45l10 4 5-16-1 23h26l-1-23 5 16 10-4-8-32-10-5q-9 4-18 0Z', 'm23 8 9 13-11-5 2-8m18 0-9 13 11-5-2-8M32 21v34m5-25h7v8h-7ZM7 40l10 4m30 0 10-4', '#a4b7cd', '#536b8c'],
    dress: ['M22 5h3l2 10 5 4 5-4 2-10h3l-1 11q8 4 1 13l-2 6q12 16 15 24-6 4-12 1-11 5-22 0-6 3-12-1 3-8 15-24l-2-6q-7-9 1-13Z', 'M23 16q5-1 9 4 4-5 9-4M24 34q8 3 16 0m-14 7-5 19m17-19 5 19', '#dfa7a8', '#9b525d'],
    pants: ['M19 5q13 2 26 0l9 54q-7 3-19 1l-3-33-3 33q-12 2-19-1Z', 'M18 12q14 2 28 0m-22 1q-2 10-8 11m24-11q2 10 8 11M32 13v10m0-14h.1', '#839bb6', '#465e79'],
    hoodie: ['M20 16c-6-7 3-14 12-14s18 7 12 14c8 3 9 9 12 18l5 19-9 3-3-9-1 11H16l-1-11-3 9-9-3 5-19c3-9 4-15 12-18Z', 'M20 16q12 8 24 0M23 9q9-3 18 0l-9 9Zm4 11v13m10-13v13m-17 4-4 12m28-12 4 12m-22-7h12l5 8m-22 0 5-8M17 54h30', '#b7a4c4', '#695474'],
    skirt: ['M17 10q15 3 30 0l2 8 10 33q-7 4-12 3-5 4-11 2-4 4-8 0-6 2-11-2-5 1-12-3l10-33Z', 'M15 18q17 3 34 0M22 21l-5 33m12-32-1 34m7-34 1 34m6-35 5 33', '#aab69a', '#596b4c'],
    coat: ['M23 6 12 12 5 48l10 4 4-18-2 24h30l-2-24 4 18 10-4-7-36-11-6Z', 'm23 6 9 10 9-10m-20 7-3 9 8 4-3 8 9 7 9-7-3-8 8-4-3-9M32 17v41m-7-8 4-4m10 4-4-4m2-6h.1', '#c6ab8f', '#795d45'],
    sneaker: ['M5 43q4-2 9-5l5-18 11 4 6 11 7 3 13 3q5 2 5 8v5H4v-6q0-3 1-5Z', 'M4 48q14 2 27-1l10-2 19 2M19 27l12 3m-14 2 17 3m-17 3 13 2m10 5-6-6', '#a8bbc4', '#4b6a77'],
    shoes: ['M4 39q6-3 10-13l7 3 5 12 8 2v11H4Zm31-11q7-4 12-15l8 3 3 11 3 5v13H39l-4-4Z', 'M4 48h30m5-9h22M13 34l10 4m22-15 12 3', '#c2a48c', '#765843'],
    bag: ['M12 22h40l5 32H7Zm8 0v-6a12 12 0 0 1 24 0v6h-4v-6a8 8 0 1 0-16 0v6Z', 'M12 24q6 14 20 14t20-14M28 36h8v7h-8zM10 49h44', '#c69478', '#774831'],
    accessories: ['M4 26q4-8 15-7 11 1 12 7h2q1-6 12-7 11-1 15 7l-4 12q-3 7-11 7-11-1-12-14h-2q-1 13-12 14-8 0-11-7Z', 'M7 27q8-3 16 1m18 0q8-4 16-1M14 36l7-5m22 5 7-5', '#b49ba8', '#6d5264'],
    extras: ['M18 21v-5a9 9 0 0 1 18 0v5h9l4 29H5l4-29Zm23 13 11-9 8 8-10 11-9-1Z', 'M9 24q5 11 18 11t18-11m-23 9h10v6H22m30-7h.1', '#b6a182', '#6a593e'],
    lingerie: ['M13 6h3v13q10 1 16 12 6-11 16-12V6h3v13q9 5 6 13-2 8-11 8-9 0-14-6-5 6-14 6-9 0-11-8-3-8 6-13Zm-7 38q26 6 52 0v7q-14 3-21 12H27Q20 54 6 51Z', 'M11 24q2 15 10 15m32-15q-2 15-10 15m-16 8q-3 7 5 3 8 4 5-3m-5 3-5 5m5-5 5 5', '#eacfc5', '#8b6561'],
    generic: ['M9 12h46v40H9Zm0 9h46', 'M20 31h24M20 41h16M15 16h.1', '#b3b4aa', '#606354'],
} as const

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
    const filled = family === 'glyph' || family === 'flat' || family === 'lineal-color'
    const outlined = family === 'lineal' || family === 'lineal-color'
    return (
        <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" focusable="false"
            data-family={family} data-category-icon={name}>
            {family === 'glyph' && <mask id={mask} x="0" y="0" width="64" height="64" maskUnits="userSpaceOnUse">
                <rect width="64" height="64" fill="white" />
                <path d={details} fill="none" stroke="black" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </mask>}
            <path d={silhouette} fill={family === 'glyph' ? 'currentColor' : filled ? color : 'none'}
                fillRule="evenodd" stroke={outlined ? 'currentColor' : 'none'} strokeWidth="2.25"
                strokeLinecap="round" strokeLinejoin="round" mask={family === 'glyph' ? 'url(#' + mask + ')' : undefined} />
            {family !== 'glyph' && <path d={details} fill="none" stroke={family === 'lineal' ? 'currentColor' : tone}
                strokeWidth={outlined ? '1.75' : '2.25'} strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
    )
}
