export const colorSwatches: Record<string, { uz: string; gray: string; color?: string }> = {
  Белый: { uz: 'Oq', gray: '#fff' },
  Графитовый: { uz: 'Grafit', gray: '#444' },
  Песочный: { uz: 'Qumrang', gray: '#c6c6c6', color: '#c9ad86' },
  Чёрный: { uz: 'Qora', gray: '#222' },
  Серый: { uz: 'Kulrang', gray: '#888' },
  Синий: { uz: 'Ko‘k', gray: '#666', color: '#355784' },
  Зелёный: { uz: 'Yashil', gray: '#999', color: '#729875' },
  Коричневый: { uz: 'Jigarrang', gray: '#555', color: '#754830' },
  Красный: { uz: 'Qizil', gray: '#777', color: '#b63e4b' },
}
// Fixture ratings are for the wireframe. No review service is connected.
export const demoRatings: Record<string, number> = {}
export const demoProductStatuses: Partial<Record<string, 'new' | 'top'>> = {}
export const demoReviews: { id: string; ru: string; uz: string; date: string; stars: number; author?: string }[] = []
export const demoPopularity: Partial<Record<string, number>> = {}
