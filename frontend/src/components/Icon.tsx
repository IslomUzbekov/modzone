const paths = {
    house: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z M9 21v-7h6v7',
    grid: 'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z',
    search: 'M21 21l-4.35-4.35 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
    bag: 'M5 7h14l2 13H3z M8 10V6a4 4 0 0 1 8 0v4',
    receipt: 'M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-2-1-2 1-3-1-3 1-2-1-2 1z M9 9h6 M9 13h6 M9 17h3',
    user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    sun: 'M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5 19 19 M19 5l-1.5 1.5 M6.5 17.5 5 19 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    moon: 'M20.9 14.5A9 9 0 0 1 9.5 3.1a9 9 0 1 0 11.4 11.4Z',
    filters: 'M4 6h5 M13 6h7 M4 12h9 M17 12h3 M4 18h3 M11 18h9 M9 3v6 M17 9v6 M7 15v6',
    sort: 'M8 20V4m-4 4 4-4 4 4 M16 4v16m-4-4 4 4 4-4',
    back: 'M19 12H5m7 7-7-7 7-7',
    right: 'm9 18 6-6-6-6',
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
    logout: 'M10 17l5-5-5-5 M15 12H3 M14 3h6a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-6',
} as const

export type IconName = keyof typeof paths

export default function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
    return (
        <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d={paths[name]} />
        </svg>
    )
}
