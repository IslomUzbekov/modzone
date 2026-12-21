import { totalOf } from './shop'
import type { CheckoutForm, Line } from './shop'

export const paymentOptions = {
  cash: { title: 'Наличными при получении', enabled: true, online: false },
  transfer: { title: 'Банковский перевод', enabled: false, online: false },
}
export type PaymentMethod = keyof typeof paymentOptions
export type PaymentStatus = 'due' | 'pending' | 'paid' | 'refund_pending' | 'refunded'
export const paymentLabels: Record<PaymentStatus, string> = {
  due: 'При получении', pending: 'Ожидает подтверждения', paid: 'Оплачено',
  refund_pending: 'Возврат ожидается', refunded: 'Возврат подтверждён',
}
export type CheckoutDraft = CheckoutForm & { comment: string; payment: PaymentMethod }
export const receptionText = (form: CheckoutDraft) =>
  form.address.trim()

export function orderAmounts(lines: Line[], delivery: number | null) {
  const products = totalOf(lines)
  const discount = lines.reduce((sum, line) =>
    sum + Math.max(0, (line.variant.previousPrice ?? line.variant.price) - line.variant.price) * line.quantity, 0)
  return { subtotal: products + discount, discount, delivery, total: products + (delivery ?? 0) }
}
export const invalidLine = (line: Line) => line.quantity < 1 || line.variant.stock < line.quantity

export type OrderStage = 'placed' | 'confirmed' | 'packing' | 'in_delivery' | 'ready' | 'received' | 'cancelled' | 'refused' | 'failed'
export type OrderEvent = { stage: OrderStage; at: string }
export type CustomerOrder = {
  id?: number; number: string; lines: Line[]; draft: CheckoutDraft; at: string; total?: number | null; fee?: number | null; instructions?: string
  paymentStatus: PaymentStatus; events: OrderEvent[]; review?: string
}
export function orderPath(method: CheckoutForm['method']): OrderStage[] {
  return ['placed', 'confirmed', 'packing', method === 'pickup' ? 'ready' : 'in_delivery', 'received']
}
export function stageTitle(stage: OrderStage, method: CheckoutForm['method']) {
  const labels: Record<OrderStage, string> = {
    placed: 'Заказ оформлен', confirmed: 'Заказ подтверждён', packing: 'Комплектуется',
    in_delivery: 'Передан в доставку', ready: 'Готов к выдаче',
    received: method === 'pickup' ? 'Получен' : 'Заказ получен', cancelled: 'Заказ отменён', refused: 'Отказ при доставке', failed: 'Доставка не удалась',
  }
  return labels[stage]
}
export const currentStage = (order: CustomerOrder) => order.events[order.events.length - 1].stage
export const isActiveOrder = (order: CustomerOrder) => !['received', 'cancelled', 'refused', 'failed'].includes(currentStage(order))
export const dateLabel = (date: string) => new Date(date).toLocaleDateString('ru-RU')
export const timeLabel = (date: string) => new Date(date).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
