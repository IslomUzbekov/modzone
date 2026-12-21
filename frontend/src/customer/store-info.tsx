import { useState } from 'react'
import type { Language } from './home'
import { Drawer } from './ui'
import { BloomIcon } from './bloom-icon'

type Localized = Record<Language, string>
type Contacts = Partial<Record<'telegram' | 'instagram' | 'phone' | 'location', Localized>>
export type StoreInfo = {
  about?: Localized; delivery?: Localized; payment?: Localized
  address?: Localized; hours?: Localized; returns?: Localized; terms?: Localized; privacy?: Localized
  contacts: Contacts
}

const store: StoreInfo = { contacts: {} }
export function setStoreInfo(contacts?: { phone?: string; telegram?: string; address?: string; hours?: string; terms?: string }, tagline?: string) {
  const text = (value?: string) => value ? { ru: value, uz: value } : undefined
  store.about = text(tagline)
  store.address = text(contacts?.address)
  store.hours = text(contacts?.hours)
  store.delivery = text(contacts?.terms)
  store.terms = text(contacts?.terms)
  store.contacts = { phone: text(contacts?.phone), telegram: text(contacts?.telegram), location: text(contacts?.address) }
  hasSellerContact = storeContacts('ru').some(link => link.kind !== 'location')
}

const labels = {
  ru: {
    menu: 'Информация о магазине', close: 'Закрыть меню', about: 'О магазине', location: 'Адрес и режим работы',
    delivery: 'Доставка и самовывоз', payment: 'Способы оплаты', returns: 'Обмен и возврат',
    contact: 'Связаться с нами', terms: 'Условия и соглашения',
    phone: 'Позвонить продавцу', map: 'Посмотреть адрес',
  },
  uz: {
    menu: 'Do‘kon haqida ma’lumot', close: 'Menyuni yopish', about: 'Do‘kon haqida', location: 'Manzil va ish vaqti',
    delivery: 'Yetkazib berish va olib ketish', payment: 'To‘lov usullari', returns: 'Almashtirish va qaytarish',
    contact: 'Biz bilan bog‘lanish', terms: 'Shartlar va kelishuvlar',
    phone: 'Sotuvchiga qo‘ng‘iroq qilish', map: 'Manzilni ko‘rish',
  },
}

type Contact = { kind: keyof Contacts; label: string; message: string }

const storeIcons = {
  telegram: 'telegram', instagram: 'instagram', phone: 'phone', location: 'location',
  about: 'store', delivery: 'delivery', payment: 'payment', returns: 'returns', terms: 'orders',
} as const
type IconName = keyof typeof storeIcons

const wireframeIconPaths = {
  telegram: 'M3 11 21 4l-4 16-5-4-3 3 .5-5L17 8l-9 5-5-2Z',
  instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm9 9a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm2-5h.01',
  phone: 'M5 4h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4c0 1-1 1-2 1C10 20 4 14 4 6c0-1 0-2 1-2Z',
  location: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Zm-5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  about: 'M3 10h18M4 10l2-5h12l2 5v10H4Zm5 10v-6h6v6',
  delivery: 'M2 5h13v11H2Zm13 4h4l3 4v3h-7M8 17a2 2 0 1 1-4 0m16 0a2 2 0 1 1-4 0',
  payment: 'M3 6h18v12H3Zm0 4h18M7 15h4',
  returns: 'M9 6 4 11l5 5M4 11h11a4 4 0 0 1 0 8h-3',
  terms: 'M6 3h8l4 4v14H6Zm8 0v5h4M9 12h6m-6 4h6',
}
function WireframeStoreIcon({ name }: { name: IconName }) {
  return <svg className="store-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={wireframeIconPaths[name]} />
  </svg>
}

function StoreIcon({ name, bloom }: { name: IconName; bloom: boolean }) {
  if (!bloom) return <WireframeStoreIcon name={name} />
  return <BloomIcon className="store-icon" name={storeIcons[name]} />
}

export function storeContacts(language: Language, contacts = store.contacts): Contact[] {
  const words = labels[language]
  const links: { kind: keyof Contacts; label: string }[] = [
    { kind: 'telegram', label: 'Telegram' },
    { kind: 'instagram', label: 'Instagram' },
    { kind: 'phone', label: words.phone },
    { kind: 'location', label: words.map },
  ]
  return links.flatMap(link => {
    const message = contacts[link.kind]?.[language]?.trim()
    return message ? [{ ...link, message }] : []
  })
}

export let hasSellerContact = storeContacts('ru').some(link => link.kind !== 'location')
export const storeMenuLabel = (language: Language) => labels[language].menu

export function StoreContactLinks({ language, bloom = false, includeLocation = true, contacts = store.contacts }: {
  language: Language; bloom?: boolean; includeLocation?: boolean; contacts?: Contacts
}) {
  const [active, setActive] = useState<keyof Contacts>()
  const links = storeContacts(language, contacts).filter(link => includeLocation || link.kind !== 'location')
  if (!links.length) return null
  const selected = links.find(link => link.kind === active)
  return <div className="store-contact-actions">
    <div className="store-contact-links" role="group" aria-label={labels[language].contact}>
      {links.map(link => <button type="button" key={link.kind} aria-label={link.label} title={link.label} aria-pressed={selected?.kind === link.kind}
        onClick={() => setActive(current => current === link.kind ? undefined : link.kind)}>
        <StoreIcon bloom={bloom} name={link.kind} />
      </button>)}
    </div>
    <p className="muted store-contact-status" role="status">{selected?.message}</p>
  </div>
}

type InfoSection = 'about' | 'location' | 'delivery' | 'payment' | 'returns' | 'contact' | 'terms'

function sectionText(section: InfoSection, language: Language, config: StoreInfo): string[] {
  switch (section) {
    case 'location': return [config.address?.[language], config.hours?.[language]].filter((line): line is string => Boolean(line))
    case 'terms': return [config.terms?.[language], config.privacy?.[language]].filter((line): line is string => Boolean(line))
    case 'contact': return []
    default: {
      const text = config[section]?.[language]?.trim()
      return text ? [text] : []
    }
  }
}

export function StoreInformation({ section, language = 'ru', bloom = false, config = store }: { section: InfoSection; language?: Language; bloom?: boolean; config?: StoreInfo }) {
  if (section === 'contact') return <StoreContactLinks bloom={bloom} language={language} contacts={config.contacts} includeLocation={false} />
  if (section === 'location') return <>
    {sectionText(section, language, config).map(line => <p key={line}>{line}</p>)}
    {!sectionText(section, language, config).length && config.contacts.location?.[language] &&
      <p>{config.contacts.location[language]}</p>}
  </>
  return <>{sectionText(section, language, config).map(line => <p key={line}>{line}</p>)}</>
}

export function StoreDrawer({ language, onClose, bloom = false, config = store }: { language: Language; onClose: () => void; bloom?: boolean; config?: StoreInfo }) {
  const words = labels[language]
  const links = storeContacts(language, config.contacts)
  const sections: InfoSection[] = ['about', 'location', 'delivery', 'payment', 'returns', 'contact', 'terms']
  const visible = sections.filter(section => section === 'contact' ? links.some(link => link.kind !== 'location') :
    sectionText(section, language, config).length > 0 || (section === 'location' && links.some(link => link.kind === 'location')))
  return <Drawer bloom={bloom} title={words.menu} side="left" onClose={onClose} closeLabel={words.close} lang={language}>
    <div className="drawer-content store-drawer-list">
      {visible.map(section => <details key={section}>
        <summary><StoreIcon bloom={bloom} name={section === 'contact' ? 'phone' : section} /><span>{words[section]}</span></summary>
        <StoreInformation bloom={bloom} section={section} language={language} config={config} />
      </details>)}
    </div>
  </Drawer>
}
