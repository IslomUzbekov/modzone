import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const [root, store] = process.argv.slice(2)
if (!['multi', 'women', 'men', 'footwear', 'accessories'].includes(store)) throw new Error('Unknown store')
const require = createRequire(join(root, 'package.json'))
const ts = require('typescript')
global.window = { location: { search: '?store=' + store } }
const compile = (module, filename) => {
  const raw = readFileSync(filename, 'utf8')
    .replaceAll('import.meta.env.DEV', 'true')
    .replaceAll('import.meta.env.BASE_URL', "'/'")
  module._compile(ts.transpileModule(raw, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  }, fileName: filename }).outputText, filename)
}
require.extensions['.ts'] = compile
require.extensions['.tsx'] = compile

const shop = require('./src/shop.ts')
const { storeCatalog } = require('./src/catalog-model.ts')
const { demoCollections, collectionContains } = require('./src/stage09-config.ts')
const { makeDemoOrders } = require('./src/stage09-orders.ts')
const { demoReviews } = require('./src/product-preview.ts')
const { productDemoGallery, homeBannerPhotos, directionBannerPhotos, categoryDemoPhoto } = require('./src/demo-media.tsx')
const { productSizeChart } = require('./src/product-size-reference.ts')
const products = shop.products.map(item => ({
  ...item, titleUz: shop.productTitle(item, 'uz'), chart: productSizeChart(item),
  galleries: Object.fromEntries([...new Set(item.variants.map(variant => variant.color))].map(color => [
    color, productDemoGallery(item.id, color),
  ])),
}))
process.stdout.write(JSON.stringify({
  products, directions: storeCatalog.filter(direction => direction.enabled).map(direction => ({
    ...direction, image: directionBannerPhotos[direction.id]?.src,
    categories: direction.categories.map(category => ({
      ...category, image: categoryDemoPhoto(direction.id, category.id)?.src,
    })),
  })),
  collections: demoCollections.map(({ id, ru, uz }) => ({
    id, ru, uz, products: products.filter(item => collectionContains(item, id)).map(item => item.id),
  })),
  orders: makeDemoOrders().map(order => ({ ...order, lines: order.lines.map(line => ({
    item: line.item.id, variant: line.variant.id, quantity: line.quantity,
  })) })),
  reviews: demoReviews.filter(review => products.some(item => item.id === review.id)),
  banners: homeBannerPhotos,
}))
