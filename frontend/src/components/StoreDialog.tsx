import { PointerEvent, ReactNode, useEffect, useId, useRef, useState } from 'react'
import Icon from './Icon'

export default function StoreDialog({ title, closeLabel, onClose, children, presentation = "sheet" }: {
    title: string; closeLabel: string; onClose: () => void; children: ReactNode; presentation?: "sheet" | "drawer"
}) {
    const label = useId()
    const dragStart = useRef<number | undefined>(undefined)
    const swipe = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null)
    const suppressClick = useRef(false)
    const drawer = presentation === 'drawer'
    const [closing, setClosing] = useState(false)
    const timer = useRef<number | undefined>(undefined)
    const dismiss = () => {
        if (!drawer || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) onClose()
        else if (timer.current === undefined) {
            setClosing(true)
            timer.current = window.setTimeout(onClose, 180)
        }
    }
    const dialog = useRef<HTMLDialogElement>(null)

    function restore(panel: HTMLDialogElement) {
        delete panel.dataset.dragging
        panel.style.removeProperty('--drawer-offset')
    }

    function startSwipe(event: PointerEvent<HTMLDialogElement>) {
        if (!drawer || closing || swipe.current || event.isPrimary === false) return
        suppressClick.current = false
        if (event.pointerType === 'mouse') return
        if (event.target === event.currentTarget || !(event.target instanceof Element) ||
            event.target.closest('input, select, textarea, [contenteditable]')) return
        swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false }
    }

    function moveSwipe(event: PointerEvent<HTMLDialogElement>) {
        const press = swipe.current
        if (!press || press.id !== event.pointerId || closing) return
        const dx = event.clientX - press.x
        const dy = Math.abs(event.clientY - press.y)
        if (!press.dragging) {
            if (dx <= -10 || (dy >= 10 && dy >= dx)) {
                swipe.current = null
                return
            }
            if (dx < 10 || dx < dy * 1.35) return
            press.dragging = true
            suppressClick.current = true
            event.currentTarget.dataset.dragging = 'true'
            event.currentTarget.setPointerCapture?.(event.pointerId)
        }
        event.currentTarget.style.setProperty('--drawer-offset', Math.max(0, dx) + 'px')
    }

    function endSwipe(event: PointerEvent<HTMLDialogElement>, cancelled = false) {
        const press = swipe.current
        if (!press || press.id !== event.pointerId) return
        swipe.current = null
        const panel = event.currentTarget
        const dx = event.clientX - press.x
        const threshold = Math.max(72, Math.min(120, panel.clientWidth * .24))
        const dy = Math.abs(event.clientY - press.y)
        if (!cancelled && press.dragging && dx >= threshold && dx > dy * 1.15) {
            delete panel.dataset.dragging
            dismiss()
        } else restore(panel)
    }

    useEffect(() => {
        const panel = dialog.current
        if (!panel) return
        const trigger = document.activeElement
        if (typeof panel.showModal === 'function') panel.showModal()
        else panel.setAttribute('open', '')
        const first = panel.querySelector<HTMLElement>('[data-initial-focus]') ?? panel.querySelector('button')
        first?.focus()
        return () => {
            window.clearTimeout(timer.current)
            if (panel.open && typeof panel.close === 'function') panel.close()
            else panel.removeAttribute('open')
            if (trigger instanceof HTMLElement) trigger.focus()
        }
    }, [])

    return (
        <dialog ref={dialog} className={drawer ? "store-dialog catalog-drawer" : "store-dialog"} data-closing={closing || undefined} aria-labelledby={label} aria-modal="true"
            onPointerDown={startSwipe} onPointerMove={moveSwipe} onPointerUp={(event) => endSwipe(event)}
            onPointerCancel={(event) => endSwipe(event, true)} onLostPointerCapture={(event) => endSwipe(event, true)}
            onClickCapture={(event) => {
                if (drawer && suppressClick.current && event.detail > 0) {
                    suppressClick.current = false
                    event.stopPropagation()
                    event.preventDefault()
                }
            }}
            onCancel={(event) => { event.preventDefault(); dismiss() }}
            onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); dismiss() } }}
            onClick={(event) => { if (event.target === event.currentTarget) dismiss() }}>
            <div className="store-dialog__body">
                <header className="store-dialog__header">
                    <button type="button" className="store-dialog__handle" aria-label={closeLabel} onClick={dismiss}
                        onPointerDown={(event) => {
                            if (drawer) return
                            dragStart.current = event.clientY
                            event.currentTarget.setPointerCapture?.(event.pointerId)
                        }}
                        onPointerCancel={() => { dragStart.current = undefined }}
                        onPointerUp={(event) => {
                            if (!drawer && dragStart.current !== undefined && event.clientY - dragStart.current > 45) dismiss()
                            dragStart.current = undefined
                        }}><Icon name="close" /></button>
                    <h2 id={label}>{title}</h2>
                </header>
                <div className="store-dialog__content">{children}</div>
            </div>
        </dialog>
    )
}
