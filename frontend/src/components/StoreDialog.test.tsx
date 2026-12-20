import '@testing-library/jest-dom'
import { act, fireEvent, render, screen } from '@testing-library/react'
import StoreDialog from './StoreDialog'

function pointer(target: Element, type: string, clientX: number, clientY: number) {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.assign(event, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX, clientY })
    fireEvent(target, event)
}

function drawer() {
    const onClose = jest.fn()
    const choose = jest.fn()
    render(<StoreDialog title="Сортировка" closeLabel="Закрыть панель" onClose={onClose} presentation="drawer">
        <button type="button" onClick={choose}>По рейтингу</button>
    </StoreDialog>)
    return { onClose, choose, panel: screen.getByRole('dialog'), option: screen.getByText('По рейтингу') }
}

beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

test('tracks a right swipe from the content, dismisses, and suppresses the release click', () => {
    const { panel, option, choose, onClose } = drawer()
    pointer(option, 'pointerdown', 40, 80)
    pointer(option, 'pointermove', 91, 84)
    expect(panel).toHaveAttribute('data-dragging', 'true')
    expect(panel.style.getPropertyValue('--drawer-offset')).toBe('51px')
    pointer(option, 'pointerup', 142, 84)
    fireEvent.click(option, { detail: 1 })
    expect(choose).not.toHaveBeenCalled()
    expect(panel).toHaveAttribute('data-closing', 'true')
    act(() => jest.advanceTimersByTime(180))
    expect(onClose).toHaveBeenCalledTimes(1)
})

test('returns short and cancelled drags and leaves a vertical gesture to scrolling', () => {
    const { panel, option, onClose } = drawer()
    pointer(option, 'pointerdown', 40, 80)
    pointer(option, 'pointermove', 75, 83)
    expect(panel).toHaveAttribute('data-dragging', 'true')
    pointer(option, 'pointerup', 75, 83)
    expect(panel).not.toHaveAttribute('data-dragging')
    expect(panel.style.getPropertyValue('--drawer-offset')).toBe('')
    pointer(option, 'pointerdown', 40, 80)
    pointer(option, 'pointermove', 55, 112)
    pointer(option, 'pointermove', 150, 118)
    expect(panel).not.toHaveAttribute('data-dragging')
    pointer(option, 'pointerup', 150, 118)
    pointer(option, 'pointerdown', 40, 82)
    pointer(option, 'pointermove', 129, 84)
    pointer(option, 'pointercancel', 129, 84)
    expect(panel.style.getPropertyValue('--drawer-offset')).toBe('')
    expect(panel).not.toHaveAttribute('data-closing')
    act(() => jest.runOnlyPendingTimers())
    expect(onClose).not.toHaveBeenCalled()
})

test.each(['backdrop', 'back button', 'close button'])('dismisses through %s', method => {
    const { panel, onClose } = drawer()
    if (method === 'backdrop') fireEvent.click(panel)
    else if (method === 'back button') fireEvent(panel, new Event('cancel', { cancelable: true }))
    else fireEvent.click(screen.getByRole('button', { name: 'Закрыть панель' }))
    act(() => jest.advanceTimersByTime(180))
    expect(onClose).toHaveBeenCalledTimes(1)
})
