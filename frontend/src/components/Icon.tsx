import { useStoreTheme } from '../contexts/StoreTheme'

const paths = {
    house: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z M9 21v-7h6v7',
    grid: 'M5 3h5v7H3V5a2 2 0 0 1 2-2z M14 3h5a2 2 0 0 1 2 2v5h-7z M14 14h7v5a2 2 0 0 1-2 2h-5z M3 14h7v7H5a2 2 0 0 1-2-2z',
    search: 'M21 21l-4.35-4.35 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
    bag: 'M6 7h12a2 2 0 0 1 2 2l1 10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2L4 9a2 2 0 0 1 2-2z M8 10V7a4 4 0 0 1 8 0v3',
    receipt: 'M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-2-1-2 1-3-1-3 1-2-1-2 1z M9 9h6 M9 13h6 M9 17h3',
    heart: 'M12 20 4.7 13a4.8 4.8 0 0 1 6.8-6.8l.5.5.5-.5a4.8 4.8 0 0 1 6.8 6.8L12 20Z',
    user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    sun: 'M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5 19 19 M19 5l-1.5 1.5 M6.5 17.5 5 19 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    moon: 'M20.9 14.5A9 9 0 0 1 9.5 3.1a9 9 0 1 0 11.4 11.4Z',
    filters: 'M4 6h5 M13 6h7 M4 12h9 M17 12h3 M4 18h3 M11 18h9 M9 3v6 M17 9v6 M7 15v6',
    sort: 'M8 20V4m-4 4 4-4 4 4 M16 4v16m-4-4 4 4 4-4',
    back: 'M19 12H5m7 7-7-7 7-7',
    right: 'm9 18 6-6-6-6',
    left: 'm15 18-6-6 6-6',
    down: 'm6 9 6 6 6-6',
    close: 'm6 6 12 12 M18 6 6 18',
    plus: 'M12 5v14 M5 12h14',
    minus: 'M5 12h14',
    trash: 'M3 6h18 M8 6V3h8v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
    check: 'm5 12 4 4L19 6',
    info: 'M12 11v5 M12 8h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
    truck: 'M2 5h13v12H2z M15 9h4l3 4v4h-7 M7 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z M21 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
    package: 'm3 7 9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10 M7.5 5l9 4',
    pin: 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    settings: 'M4 7h16 M4 17h16 M8 4v6 M16 14v6',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',
    discount: 'M4 4h8l8 8-8 8-8-8ZM8 8h.1m2 7 5-5m-5 0h.1m4.9 5h.1',
    star: 'm12 3 2.75 5.6 6.2.9-4.5 4.4 1.05 6.2L12 17.2l-5.5 2.9 1.05-6.2L3.05 9.5l6.2-.9Z',
    reviews: 'M4 4h16v13H9l-5 4Zm4 5h8m-8 4h5',
    availability: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l3 3 5-6',
    payment: 'M3 5h18v14H3Zm0 5h18m-14 5h4',
    phone: 'm5 3 4 1 1 5-3 2q2 4 6 6l2-3 5 1 1 4-2 2A17 17 0 0 1 3 5Z',
    menu: 'M4 6h16M4 12h16M4 18h16',
    more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
    warning: 'm12 3 10 18H2Zm0 6v5m0 3h.1',
    error: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9l6 6m0-6-6 6',
    logout: 'M10 17l5-5-5-5 M15 12H3 M14 3h6a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-6',
} as const

export type IconName = keyof typeof paths

// Closed forms share the same silhouette in every family. Open symbols stay strokes.
const solids: Partial<Record<IconName, string>> = {
    house: 'M3 10 12 3l9 7v10H3zm7 3v7h4v-7z',
    grid: 'M3 3h7v7H3zm11 0h7v7h-7zm0 11h7v7h-7zM3 14h7v7H3z',
    heart: paths.heart,
    bag: 'M8 7V6a4 4 0 1 1 8 0v1h3l2 14H3L5 7zm2 0h4V6a2 2 0 1 0-4 0z',
    user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21v-2a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v2Z',
    receipt: 'M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-2-1-2 1-3-1-3 1-2-1-2 1zm4 5v2h6V8zm0 4v2h6v-2zm0 4v2h4v-2z',
    pin: 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM9 19h6a3 3 0 0 1-6 0Z',
    moon: paths.moon,
    star: paths.star,
    phone: paths.phone,
    payment: 'M3 5h18v14H3Zm0 4v2h18V9zm4 5v2h4v-2z',
    search: 'M19 10a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-3 0a6 6 0 1 0-12 0 6 6 0 0 0 12 0Zm.4 5L23 21.6 21.6 23 15 16.4Z',
    discount: 'M4 4h8l8 8-8 8-8-8Zm4 3a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm3 10 6-6-1-1-6 6Z',
    reviews: 'M4 4h16v13H9l-5 4Zm4 4v2h8V8Zm0 4v2h5v-2Z',
    truck: 'M2 5h13v4h4l3 4v5h-3a3 3 0 0 1-6 0H9a3 3 0 0 1-6 0H2Zm13 6v3h5l-2-3Z',
    package: 'm3 7 9-4 9 4v10l-9 4-9-4Zm1.5 1 6.75 3v8h1.5v-8l6.75-3-.5-1-7 3-7-3Z',
    trash: 'M6 8h12l-1 13H7ZM3 5h5V3h8v2h5v2H3zm6 5 .5 8H11l-.5-8zm4.5 0-.5 8h1.5l.5-8z',
    warning: 'm12 3 10 18H2Zm-1 6v6h2V9zm0 8v2h2v-2z',
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-11-1v6h2v-6zm0-4v2h2V7Z',
    availability: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 11l-1 1 4 4 6-7-1-1-5 6Z',
    error: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 8 8 9l3 3-3 3 1 1 3-3 3 3 1-1-3-3 3-3-1-1-3 3Z',
}

export default function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
    const { design } = useStoreTheme()
    const family = design.icons
    const shape = solids[name]
    const solid = shape && (family === 'glyph' || family === 'flat')
    const tint = 'color-mix(in srgb, currentColor 72%, var(--accent, currentColor))'
    return (
        <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24"
            data-family={family} fill="none" stroke="currentColor" strokeWidth={family === 'lineal' ? 1.7 : 2}
            strokeLinecap="round" strokeLinejoin="round">
            {solid ? <path d={shape} fill={family === 'glyph' ? 'currentColor' : tint} fillRule="evenodd" stroke="none" />
                : <path d={paths[name]} fill={shape && family === 'lineal-color'
                    ? 'color-mix(in srgb, var(--accent, currentColor) 24%, transparent)' : 'none'} />}
        </svg>
    )
}
