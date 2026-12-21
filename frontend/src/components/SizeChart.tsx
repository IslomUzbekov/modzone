import { useState } from 'react'
import { Language } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import StoreDialog from './StoreDialog'

export default function SizeChart({ chart, language }: { chart: NonNullable<Product['size_chart']>; language: Language }) {
    const [open, setOpen] = useState(false)
    const ru = language === 'ru'
    const title = ru ? 'Таблица размеров' : 'O‘lchamlar jadvali'
    return <>
        <button type="button" className="store-text-action" aria-haspopup="dialog" onClick={() => setOpen(true)}>{title}</button>
        {open && <StoreDialog title={title} closeLabel={ru ? 'Закрыть' : 'Yopish'} onClose={() => setOpen(false)}>
            <div className="product-size-chart" tabIndex={0} aria-label={title}>
                <table>
                    <caption>{ru ? 'Размеры в сантиметрах' : 'O‘lchamlar santimetrda'}</caption>
                    <thead><tr>{chart.columns.map((column, index) => <th scope="col" key={index}>{column}</th>)}</tr></thead>
                    <tbody>{chart.rows.map((row, index) => <tr key={index}>
                        {row.map((cell, column) => column === 0
                            ? <th scope="row" key={column}>{cell}</th> : <td key={column}>{cell}</td>)}
                    </tr>)}</tbody>
                </table>
            </div>
        </StoreDialog>}
    </>
}
