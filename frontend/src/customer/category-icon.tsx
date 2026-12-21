import type { CSSProperties } from 'react'
import ExistingIcon from '../components/CategoryIcon'
import './category-icon.css'

function illustration(filename: string) {
  return process.env.REACT_APP_LOCAL_LAB_ART === '1' ? '/__lab-art/' + filename : ''
}
const jacket = illustration('apparel-clothes-clothing-svgrepo-com.svg')
const handbag = illustration('purse-lady-accessory-svgrepo-com.svg')
const tee = illustration('casual-clothes-clothing-svgrepo-com.svg')
const polo = illustration('apparel-clothing-fashion-svgrepo-com.svg')
const shirt = illustration('casual-clothing-fashion-svgrepo-com.svg')
const trousers = illustration('apparel-clothing-garment-svgrepo-com.svg')
const jeans = illustration('apparel-clothing-denim-svgrepo-com.svg')
const hoodie = illustration('clothes-clothing-hooded-top-svgrepo-com.svg')
const blazer = illustration('blazer-clothing-outfit-svgrepo-com.svg')
const dress = illustration('dress-clothing-clothes-svgrepo-com.svg')
const skirt = illustration('skirt-clothing-female-svgrepo-com.svg')
const tank = illustration('apparel-clothing-running-svgrepo-com.svg')
const top = illustration('clothing-strappy-top-outfit-svgrepo-com.svg')
const shorts = illustration('apparel-clothing-men-svgrepo-com.svg')
const pajamas = illustration('clothes-nightwear-outfit-svgrepo-com.svg')
const belt = illustration('accessory-apparel-belt-svgrepo-com.svg')
const glasses = illustration('eyeglasses-eyewear-fashion-svgrepo-com.svg')
const jewelry = illustration('necklace-earring-accessory-svgrepo-com.svg')

const shoes = illustration('modzone-shoes.svg')
const sneakers = illustration('modzone-sneakers.svg')
const backpacks = illustration('modzone-backpacks.svg')
const hats = illustration('modzone-hats.svg')
const knitwear = illustration('modzone-knitwear.svg')
const scarves = illustration('modzone-scarves.svg')
const wallets = illustration('modzone-wallets.svg')
const sets = illustration('modzone-sets.svg')


type CategoryTone = 'violet' | 'blue' | 'peach' | 'mint' | 'rose'

const illustrations = {
  clothing: { asset: jacket, tone: 'violet', size: 36 },
  outerwear: { asset: jacket, tone: 'violet', size: 36 },
  accessories: { asset: handbag, tone: 'peach', size: 36 },
  bags: { asset: handbag, tone: 'peach', size: 36 },
  tees: { asset: tee, tone: 'mint', size: 36 },
  polos: { asset: polo, tone: 'mint', size: 36 },
  shirts: { asset: shirt, tone: 'blue', size: 36 },
  trousers: { asset: trousers, tone: 'blue', size: 34 },
  jeans: { asset: jeans, tone: 'blue', size: 34 },
  hoodies: { asset: hoodie, tone: 'violet', size: 36 },
  suits: { asset: blazer, tone: 'rose', size: 36 },
  dresses: { asset: dress, tone: 'rose', size: 35 },
  skirts: { asset: skirt, tone: 'rose', size: 34 },
  sportswear: { asset: tank, tone: 'mint', size: 34 },
  tops: { asset: top, tone: 'mint', size: 35 },
  shorts: { asset: shorts, tone: 'blue', size: 34 },
  loungewear: { asset: pajamas, tone: 'violet', size: 36 },
  belts: { asset: belt, tone: 'peach', size: 34 },
  glasses: { asset: glasses, tone: 'blue', size: 34 },
  jewelry: { asset: jewelry, tone: 'peach', size: 35 },
  shoes: { asset: shoes, tone: 'blue', size: 36 },
  sneakers: { asset: sneakers, tone: 'rose', size: 36 },
  backpacks: { asset: backpacks, tone: 'peach', size: 36 },
  hats: { asset: hats, tone: 'mint', size: 36 },
  knitwear: { asset: knitwear, tone: 'violet', size: 36 },
  scarves: { asset: scarves, tone: 'rose', size: 36 },
  wallets: { asset: wallets, tone: 'peach', size: 36 },
  sets: { asset: sets, tone: 'blue', size: 36 },
} satisfies Record<string, { asset: string; tone: CategoryTone; size: number }>

export type CategoryIconName = keyof typeof illustrations

export function CategoryIcon({ name }: { name: CategoryIconName }) {
  const icon = illustrations[name]
  if (!icon.asset) return <ExistingIcon slug={name} />
  const style = {
    '--category-art-size': `${icon.size}px`,
    maskImage: `url("${icon.asset}")`,
  } as CSSProperties

  return <span aria-hidden="true" className="category-icon" data-category-tone={icon.tone}>
    <span className="category-icon-outline">
      <span className="category-icon-art" style={style} />
    </span>
  </span>
}
