import type { Category, Product } from './shop'
export let demoStore: string | undefined
export function setStoreVariant(value?: string) { demoStore = value }
export const stage09CategoryBranches: Record<string, string[]> = {}
export const footwearBranches: { id: string; name: string; group: Category; matches: string[] }[] = []
export const demoCollections: { id: string; ru: string; uz: string; products: string[] }[] = []
export type DemoCollectionId = string
export function collectionContains(item: Product, id?: string) {
  return !id || demoCollections.some(collection => collection.id === id && collection.products.includes(item.id))
}
