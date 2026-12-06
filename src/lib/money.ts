const nf = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', minimumFractionDigits: 0, maximumFractionDigits: 2 })
export const ils = (n: number) => nf.format(Math.round(n))
export const ils2 = (n: number) => nf2.format(n)
export const netOf = (gross: number, vatRate: number) => Math.round((gross / (1 + vatRate / 100)) * 100) / 100
