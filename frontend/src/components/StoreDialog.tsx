import { ReactNode, useEffect, useId, useRef } from 'react'
import Icon from './Icon'

export default function StoreDialog({ title, closeLabel, onClose, children }: {
    title: string; closeLabel: string; onClose: () => void; children: ReactNode
}) {
    const label = useId()
    const dragStart = useRef<number | undefined>(undefined)
    const dialog = useRef<HTMLDialogElement>(null)

    useEffect(() => {
        const panel = dialog.current
        if (!panel) return
        const trigger = document.activeElement
        if (typeof panel.showModal === 'function') panel.showModal()
        else panel.setAttribute('open', '')
        const first = panel.querySelector<HTMLElement>('[data-initial-focus]') ?? panel.querySelector('button')
        first?.focus()
        return () => {
            if (panel.open && typeof panel.close === 'function') panel.close()
            else panel.removeAttribute('open')
            if (trigger instanceof HTMLElement) trigger.focus()
        }
    }, [])

    return (
        <dialog ref={dialog} className="store-dialog" aria-labelledby={label} aria-modal="true"
            onCancel={(event) => { event.preventDefault(); onClose() }}
            onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }}
            onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
            <div className="store-dialog__body">
                <header className="store-dialog__header">
                    <button type="button" className="store-dialog__handle" aria-label={closeLabel} onClick={onClose}
                        onPointerDown={(event) => {
                            dragStart.current = event.clientY
                            event.currentTarget.setPointerCapture?.(event.pointerId)
                        }}
                        onPointerCancel={() => { dragStart.current = undefined }}
                        onPointerUp={(event) => {
                            if (dragStart.current !== undefined && event.clientY - dragStart.current > 45) onClose()
                            dragStart.current = undefined
                        }}><Icon name="close" /></button>
                    <h2 id={label}>{title}</h2>
                </header>
                <div className="store-dialog__content">{children}</div>
            </div>
        </dialog>
    )
}
