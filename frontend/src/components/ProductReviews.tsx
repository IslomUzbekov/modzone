import { FormEvent, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { storefrontRequest } from '../api/storefront'
import { useOptionalAuth } from '../contexts/AuthContext'
import { Language } from '../contexts/LanguageContext'
import { localizedColor } from '../utils/productDisplay'
import Icon from './Icon'
import './ProductReviews.css'

type Photo = { id: number; url: string }
type Review = {
    id: number; author: string; rating: number; text: string; created_at: string
    verified: boolean; size: string; color: string; photos: Photo[]; seller_response: string
    status?: 'pending' | 'published' | 'rejected'
}
type ReviewPage = {
    next: string | null; results: Review[]
    stats: { average: number | null; count: number; distribution: Record<number, number> }
}
type Eligibility = { eligible: boolean; review: Review | null }

export default function ProductReviews({ productId, language }: { productId: number; language: Language }) {
    const auth = useOptionalAuth()
    const { hash } = useLocation()
    const section = useRef<HTMLElement>(null)
    const signedIn = !!auth?.session?.user
    const csrf = auth?.session?.csrf
    const connected = !!auth
    const ru = language === 'ru'
    const tr = (r: string, u: string) => ru ? r : u
    const base = 'products/' + productId + '/reviews/'
    const [page, setPage] = useState<ReviewPage>()
    const [pageNumber, setPageNumber] = useState(1)
    const [reviews, setReviews] = useState<Review[]>([])
    const [own, setOwn] = useState<Eligibility>()
    const [rating, setRating] = useState(0)
    const [text, setText] = useState('')
    const [editing, setEditing] = useState(false)
    const [busy, setBusy] = useState(false)
    const [loadError, setLoadError] = useState(false)
    const [ownError, setOwnError] = useState(false)
    const [actionError, setActionError] = useState(false)
    const [revision, setRevision] = useState(0)

    useEffect(() => {
        if (hash === '#reviews') section.current?.scrollIntoView?.({ block: 'start' })
    }, [hash])

    useEffect(() => {
        if (!connected) return
        let current = true
        setLoadError(false)
        storefrontRequest<ReviewPage>(base + '?lang=' + language + '&page=' + pageNumber).then(data => {
            if (!current) return
            setPage(data)
            setReviews(items => pageNumber === 1 ? data.results : [...items, ...data.results.filter(review =>
                !items.some(item => item.id === review.id))])
        }).catch(() => { if (current) setLoadError(true) })
        return () => { current = false }
    }, [base, connected, language, pageNumber, revision])

    useEffect(() => {
        let current = true
        setOwn(undefined)
        setOwnError(false)
        if (signedIn) storefrontRequest<Eligibility>(base + 'mine/').then(data => {
            if (current) setOwn(data)
        }).catch(() => { if (current) setOwnError(true) })
        return () => { current = false }
    }, [base, signedIn, revision])

    function startEditing() {
        setRating(own?.review?.rating ?? 0)
        setText(own?.review?.text ?? '')
        setEditing(true)
        setActionError(false)
    }

    async function update(path: string, method: 'PUT' | 'DELETE', body?: FormData | { rating: number; text: string }) {
        if (!csrf || busy) return
        setBusy(true)
        setActionError(false)
        try {
            await storefrontRequest(base + path, { csrf, method, body })
            if (path === 'mine/') setEditing(false)
            setPageNumber(1)
            setRevision(value => value + 1)
        } catch {
            setActionError(true)
        } finally {
            setBusy(false)
        }
    }

    function save(event: FormEvent) {
        event.preventDefault()
        if (rating) void update('mine/', 'PUT', { rating, text })
    }

    const stats = page?.stats
    const locale = ru ? 'ru-RU' : 'uz-UZ'
    return <section ref={section} id="reviews" className="product-details__information product-details__reviews">
        <h2>{tr('Отзывы', 'Sharhlar')}</h2>
        {stats?.average != null && <div className="review-stats">
            <strong><Icon name="star" size={17} /> {stats.average.toLocaleString(locale, {
                minimumFractionDigits: 1, maximumFractionDigits: 1,
            })} / 5</strong>
            <span>{tr('Всего отзывов', 'Jami sharhlar')}: {stats.count}</span>
            <div className="review-distribution">
                {[5, 4, 3, 2, 1].map(score => <div key={score}>
                    <span>{score}</span>
                    <meter min={0} max={stats.count} value={stats.distribution[score]}
                        aria-label={tr('Оценка', 'Baho') + ' ' + score} />
                    <span>{stats.distribution[score]}</span>
                </div>)}
            </div>
        </div>}
        {loadError ? <p role="alert">{tr('Не удалось загрузить отзывы.', 'Sharhlarni yuklab bo‘lmadi.')}{' '}
            <button type="button" onClick={() => setRevision(value => value + 1)}>{tr('Повторить', 'Qayta urinish')}</button>
        </p> : !reviews.length && (page || !connected) && <p>{tr('Отзывов пока нет.', 'Hozircha sharhlar yo‘q.')}</p>}

        {ownError && <p role="alert">{tr('Не удалось проверить право на отзыв.', 'Sharh yozish huquqini tekshirib bo‘lmadi.')}{' '}
            <button type="button" onClick={() => setRevision(value => value + 1)}>{tr('Повторить', 'Qayta urinish')}</button>
        </p>}
        {connected && !auth?.loading && !signedIn && <p>{tr('Войдите, чтобы оставить отзыв после получения товара.',
            'Mahsulotni olganingizdan keyin sharh yozish uchun tizimga kiring.')}</p>}
        {own && !own.eligible && <p>{tr('Отзыв доступен после получения этого товара.',
            'Bu mahsulotni olganingizdan keyin sharh yozishingiz mumkin.')}</p>}
        {own?.review && <div className="review-own">
            <strong>{tr('Ваш отзыв', 'Sharhingiz')} · {own.review.rating}/5</strong>
            {own.review.status === 'pending' && <p>{tr('На модерации', 'Tekshiruvda')}</p>}
            {own.review.status === 'rejected' && <p>{tr('Отклонён', 'Rad etilgan')}</p>}
            {own.review.status === 'published' && <p>{tr('Опубликован', 'E’lon qilingan')}</p>}
            {own.review.text && <p>{own.review.text}</p>}
            <div className="review-photos">
                {own.review.photos.map(photo => <div key={photo.id}>
                    <img src={photo.url} alt={tr('Фото из вашего отзыва', 'Sharhingizdagi surat')} />
                    <button type="button" disabled={busy} onClick={() => void update('mine/photos/' + photo.id + '/', 'DELETE')}>
                        {tr('Удалить фото', 'Suratni o‘chirish')}
                    </button>
                </div>)}
            </div>
            {own.eligible && own.review.photos.length < 3 && <label>
                {tr('Добавить фото (JPEG, PNG или WebP до 5 МБ)', 'Surat qo‘shish (JPEG, PNG yoki WebP, 5 MB gacha)')}
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
                    const image = event.target.files?.[0]
                    event.target.value = ''
                    if (!image) return
                    const body = new FormData()
                    body.append('image', image)
                    void update('mine/photos/', 'PUT', body)
                }} />
            </label>}
            <button type="button" disabled={busy} onClick={() => {
                if (window.confirm(tr('Удалить ваш отзыв?', 'Sharhingiz o‘chirilsinmi?'))) void update('mine/', 'DELETE')
            }}>{tr('Удалить отзыв', 'Sharhni o‘chirish')}</button>
        </div>}
        {own?.eligible && !editing && <button className="store-action" type="button" onClick={startEditing} disabled={busy}>
            {own.review ? tr('Изменить отзыв', 'Sharhni tahrirlash') : tr('Оставить отзыв', 'Sharh yozish')}
        </button>}
        {editing && own?.eligible && <form className="review-form" onSubmit={save}>
            <label>{tr('Оценка', 'Baho')}
                <select value={rating || ''} onChange={event => setRating(Number(event.target.value))} required>
                    <option value="">{tr('Выберите оценку', 'Bahoni tanlang')}</option>
                    {[1, 2, 3, 4, 5].map(score => <option key={score} value={score}>{score}</option>)}
                </select>
            </label>
            <label>{tr('Текст отзыва (необязательно)', 'Sharh matni (ixtiyoriy)')}
                <textarea value={text} onChange={event => setText(event.target.value)} maxLength={2000} rows={3} />
            </label>
            <div>
                <button className="store-action" type="submit" disabled={busy || !rating}>{tr('Отправить на модерацию', 'Tekshiruvga yuborish')}</button>
                <button type="button" disabled={busy} onClick={() => setEditing(false)}>{tr('Отмена', 'Bekor qilish')}</button>
            </div>
        </form>}
        {actionError && <p role="alert">{tr('Не удалось сохранить изменения. Проверьте данные и попробуйте снова.',
            'O‘zgarishlar saqlanmadi. Ma’lumotlarni tekshirib, qayta urinib ko‘ring.')}</p>}

        {reviews.map(review => <article className="review-entry" key={review.id}>
            <div><strong>{review.author}</strong> · <time dateTime={review.created_at}>
                {new Date(review.created_at).toLocaleDateString(locale)}
            </time></div>
            <p><Icon name="star" size={15} /> {review.rating}/5
                {review.verified && <> · {tr('Покупка подтверждена', 'Xarid tasdiqlangan')}</>}
            </p>
            {(review.color || review.size) && <p>{[localizedColor(review.color, language), review.size].filter(Boolean).join(' · ')}</p>}
            {review.text && <p>{review.text}</p>}
            {review.photos.length > 0 && <div className="review-photos">
                {review.photos.map(photo => <a key={photo.id} href={photo.url} target="_blank" rel="noopener noreferrer">
                    <img loading="lazy" src={photo.url} alt={tr('Фото из отзыва', 'Sharhdagi surat')} />
                </a>)}
            </div>}
            {review.seller_response && <aside><strong>{tr('Ответ продавца', 'Sotuvchi javobi')}</strong><p>{review.seller_response}</p></aside>}
        </article>)}
        {page?.next && !loadError && <button className="store-action" type="button" onClick={() => {
            setPageNumber(Number(new URL(page.next!, window.location.origin).searchParams.get('page') ?? 2))
        }}>{tr('Показать ещё отзывы', 'Yana sharhlarni ko‘rsatish')}</button>}
    </section>
}
