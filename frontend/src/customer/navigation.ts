import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CatalogScope } from './catalog-model'
import type { ProfileSection } from './account'

export type Tab = 'home' | 'catalog' | 'favorites' | 'cart' | 'profile'
export type Panel = 'filters' | 'sort' | 'categories' | 'store'
export type View =
  | { page: Exclude<Tab, 'catalog'> }
  | { page: 'catalog'; scope: CatalogScope; direct?: boolean }
  | { page: 'product'; id: string; from: Tab; variantId?: string }
  | { page: 'checkout' }
  | { page: 'confirmation' | 'order' | 'tracking'; number: string }
  | { page: 'history' | 'settings' }
  | { page: 'profile-info'; section: ProfileSection }

type Entry = { session: string; key: string; depth: number; view: View; panel?: Panel }
export function useNavigation(initialView: View = { page: 'home' }) {
  const [entry, setEntry] = useState<Entry>(() => ({
    session: crypto.randomUUID(), key: crypto.randomUUID(), depth: 0, view: initialView,
  }))
  const initial = useRef(entry)
  const positions = useRef(new Map<string, number>())
  const content = useRef<HTMLElement>(null)
  useEffect(() => {
    if (window.history.state?.session !== initial.current.session) window.history.replaceState(initial.current, '')
    function restore(event: PopStateEvent) {
      if (event.state?.session === initial.current.session) setEntry(event.state as Entry)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  useLayoutEffect(() => {
    if (!content.current) return
    content.current.scrollTop = positions.current.get(entry.key) ?? 0
    const heading = content.current.querySelector('h1') ?? content.current.parentElement?.querySelector('header h1')
    heading?.focus({ preventScroll: true })
  }, [entry.key])

  function rememberScroll() {
    positions.current.set(entry.key, content.current?.scrollTop ?? 0)
  }

  function move(view: View, replace = false) {
    rememberScroll()
    const next = { session: entry.session, view, key: crypto.randomUUID(), depth: entry.depth + (replace ? 0 : 1) }
    const url = new URL(window.location.href)
    if (view.page === 'product') url.searchParams.set('product', view.id)
    else url.searchParams.delete('product')
    if (replace) window.history.replaceState(next, '', url)
    else window.history.pushState(next, '', url)
    setEntry(next)
  }

  function back() {
    if (entry.depth) window.history.back()
    else move({ page: 'home' }, true)
  }

  function openPanel(panel: Panel) {
    const next = { ...entry, panel, depth: entry.depth + 1 }
    window.history.pushState(next, '')
    setEntry(next)
  }

  return { entry, content, move, back, openPanel, rememberScroll }
}
