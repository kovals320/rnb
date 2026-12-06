// Monthly summary → Excel, with the charts drawn on a canvas and embedded as images. Loaded on demand.
import ExcelJS from 'exceljs'
import { netOf } from './money'

export type SumRow = { team_id: string | null; team_name: string; color: string; jobs_submitted: number; gross: number; net: number; timed_jobs?: number; avg_minutes?: number | null }
export type RevRow = { team_id: string; date: string; amount_gross: number; vat_rate: number }
export type HrsRow = { team_id: string; date: string; timed_jobs: number; work_minutes: number }

const INK = '#2A2320'
const MUTED = '#6B5F57'
const GRID = '#EFE8DF'
const FONT = 'Assistant, Arial, sans-serif'
const ils = (n: number) => '₪' + Math.round(n).toLocaleString('he-IL')

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  const s = 2
  c.width = w * s
  c.height = h * s
  const g = c.getContext('2d')!
  g.scale(s, s)
  g.fillStyle = '#FFFFFF'
  g.fillRect(0, 0, w, h)
  return { c, g }
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}
const toPng = (c: HTMLCanvasElement) => c.toDataURL('image/png').split(',')[1]

// Horizontal bars, one per team, growing right-to-left (Hebrew reading order). Value: revenue incl. VAT.
function teamBars(rows: SumRow[], title: string) {
  const W = 900, rowH = 64, top = 70, H = top + rows.length * rowH + 30
  const { c, g } = canvas(W, H)
  g.direction = 'rtl'
  g.textAlign = 'right'
  g.fillStyle = INK
  g.font = `700 22px ${FONT}`
  g.fillText(title, W - 24, 38)
  const labelW = 150, right = W - 24 - labelW, left = 250
  const max = Math.max(1, ...rows.map((r) => r.gross))
  rows.forEach((r, i) => {
    const y = top + i * rowH
    g.fillStyle = INK
    g.font = `700 18px ${FONT}`
    g.textAlign = 'right'
    g.fillText(`צוות ${r.team_name}`, W - 24, y + 26)
    g.fillStyle = MUTED
    g.font = `400 14px ${FONT}`
    g.fillText(`${r.jobs_submitted} עבודות`, W - 24, y + 46)
    const len = ((right - left) * r.gross) / max
    g.fillStyle = r.color
    if (len > 0) roundRect(g, right - len, y + 10, len, 30, 4)
    g.fillStyle = INK
    g.font = `700 16px ${FONT}`
    g.textAlign = 'right'
    g.fillText(ils(r.gross), right - len - 10, y + 24)
    g.fillStyle = MUTED
    g.font = `400 13px ${FONT}`
    g.fillText(`לפני מע״מ ${ils(r.net)}`, right - len - 10, y + 42)
  })
  return toPng(c)
}

// Stacked daily columns (incl. VAT), one color per team, 2px gaps between segments.
function dailyStack(days: string[], teams: SumRow[], rev: RevRow[], title: string) {
  const W = 900, H = 420, padL = 70, padR = 24, top = 92, bottom = 50
  const { c, g } = canvas(W, H)
  g.direction = 'rtl'
  g.textAlign = 'right'
  g.fillStyle = INK
  g.font = `700 22px ${FONT}`
  g.fillText(title, W - padR, 38)
  // legend (identity is never color alone: names next to swatches)
  let lx = W - padR
  g.font = `400 15px ${FONT}`
  for (const t of teams) {
    g.fillStyle = t.color
    roundRect(g, lx - 14, 56, 14, 14, 3)
    g.fillStyle = INK
    g.fillText(`צוות ${t.team_name}`, lx - 20, 68)
    lx -= g.measureText(`צוות ${t.team_name}`).width + 46
  }
  const totals = days.map((d) => rev.filter((r) => r.date === d).reduce((a, r) => a + r.amount_gross, 0))
  const max = Math.max(1, ...totals)
  const step = Math.pow(10, Math.floor(Math.log10(max)))
  const tick = max / step > 5 ? step * 2 : max / step > 2 ? step : step / 2
  const yMax = Math.ceil(max / tick) * tick
  const plotH = H - top - bottom, plotW = W - padL - padR
  const y = (v: number) => top + plotH - (plotH * v) / yMax
  g.direction = 'ltr'
  g.textAlign = 'right'
  g.font = `400 13px ${FONT}`
  for (let v = 0; v <= yMax + 0.001; v += tick) {
    g.strokeStyle = GRID
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(padL, y(v))
    g.lineTo(W - padR, y(v))
    g.stroke()
    g.fillStyle = MUTED
    g.fillText(ils(v), padL - 8, y(v) + 4)
  }
  const n = days.length
  const slot = plotW / Math.max(n, 1)
  const bw = Math.max(6, Math.min(34, slot * 0.6))
  days.forEach((d, i) => {
    const x = padL + slot * i + (slot - bw) / 2
    let acc = 0
    teams.forEach((t) => {
      const v = rev.filter((r) => r.date === d && r.team_id === t.team_id).reduce((a, r) => a + r.amount_gross, 0)
      if (!v) return
      const y0 = y(acc), y1 = y(acc + v)
      g.fillStyle = t.color
      roundRect(g, x, y1 + 1, bw, Math.max(1, y0 - y1 - 2), 2)
      acc += v
    })
    g.fillStyle = MUTED
    g.textAlign = 'center'
    g.font = `400 12px ${FONT}`
    if (n <= 16 || i % 2 === 0) g.fillText(`${Number(d.slice(8))}.${Number(d.slice(5, 7))}`, x + bw / 2, H - bottom + 20)
  })
  return toPng(c)
}

export async function buildSummaryExport(month: string, monthLabel: string, rows: SumRow[], rev: RevRow[], hrs: HrsRow[] = []): Promise<File> {
  await document.fonts.ready
  const teams = rows.filter((r) => r.team_id)
  const days = [...new Set(rev.map((r) => r.date))].sort()
  const allDays = [...new Set([...days, ...hrs.map((h) => h.date)])].sort()
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Rose&Bloom'

  const ws = wb.addWorksheet('סיכום חודשי', { views: [{ rightToLeft: true, showGridLines: false }] })
  ws.columns = [{ width: 18 }, { width: 14 }, { width: 17 }, { width: 17 }, { width: 18 }, { width: 16 }]
  ws.mergeCells('A1:E1')
  ws.getCell('A1').value = `סיכום חודשי · ${monthLabel}`
  ws.getCell('A1').font = { bold: true, size: 16 }
  const head = ws.getRow(3)
  head.values = ['צוות', 'עבודות שהוגשו', 'הכנסה כולל מע״מ', 'הכנסה לפני מע״מ', 'ממוצע לעבודה (לפני מע״מ)', 'זמן עבודה ממוצע (דק׳)']
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  head.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2A2320' } }))
  let r = 4
  for (const t of teams) {
    const row = ws.getRow(r++)
    row.values = [`צוות ${t.team_name}`, t.jobs_submitted, t.gross, t.net, t.jobs_submitted ? t.net / t.jobs_submitted : null, t.avg_minutes != null ? Math.round(Number(t.avg_minutes)) : null]
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + t.color.slice(1).toUpperCase() } }
    row.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  }
  if (teams.length > 1) {
    const sum = (k: 'jobs_submitted' | 'gross' | 'net') => teams.reduce((a, t) => a + t[k], 0)
    const row = ws.getRow(r++)
    row.values = ['סה״כ כל הצוותים', sum('jobs_submitted'), sum('gross'), sum('net'), sum('jobs_submitted') ? sum('net') / sum('jobs_submitted') : null]
    row.font = { bold: true }
    row.eachCell((c) => (c.border = { top: { style: 'thin' } }))
  }
  for (let i = 4; i < r; i++) for (const col of [3, 4, 5]) ws.getRow(i).getCell(col).numFmt = '₪#,##0'
  const noTeam = rows.find((x) => !x.team_id)
  if (noTeam && noTeam.jobs_submitted > 0) {
    ws.getRow(r + 1).getCell(1).value = `עוד ${noTeam.jobs_submitted} עבודות שהוגשו בלי צוות לא נספרו.`
    ws.getRow(r + 1).getCell(1).font = { italic: true, color: { argb: 'FF6B5F57' } }
    r++
  }

  // charts as images under the table
  let at = r + 2
  if (teams.length) {
    const img = wb.addImage({ base64: teamBars(teams, `הכנסה לפי צוות · ${monthLabel}`), extension: 'png' })
    const h = 70 + teams.length * 64 + 30
    ws.addImage(img, { tl: { col: 0, row: at }, ext: { width: 640, height: Math.round((h * 640) / 900) } })
    at += Math.ceil((h * 640) / 900 / 20) + 2
  }
  if (days.length && teams.length) {
    const img = wb.addImage({ base64: dailyStack(days, teams, rev, `הכנסה יומית כולל מע״מ · ${monthLabel}`), extension: 'png' })
    ws.addImage(img, { tl: { col: 0, row: at }, ext: { width: 640, height: Math.round((420 * 640) / 900) } })
  }

  // daily table
  const ds = wb.addWorksheet('לפי ימים', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] })
  ds.columns = [{ header: 'תאריך', key: 'date', width: 12 }, ...teams.flatMap((t) => [
    { header: `${t.team_name} כולל מע״מ`, key: `g_${t.team_id}`, width: 16 },
    { header: `${t.team_name} לפני מע״מ`, key: `n_${t.team_id}`, width: 16 },
    { header: `${t.team_name} שעות נטו`, key: `h_${t.team_id}`, width: 14 },
  ]), { header: 'סה״כ כולל מע״מ', key: 'tg', width: 16 }, { header: 'סה״כ לפני מע״מ', key: 'tn', width: 16 }]
  for (const d of allDays) {
    const o: Record<string, unknown> = { date: new Date(d + 'T00:00:00Z') }
    let tg = 0, tn = 0
    for (const t of teams) {
      const x = rev.find((v) => v.date === d && v.team_id === t.team_id)
      const h = hrs.find((v) => v.date === d && v.team_id === t.team_id)
      if (h) o[`h_${t.team_id}`] = Math.round((h.work_minutes / 60) * 100) / 100
      if (x) {
        const n = netOf(x.amount_gross, x.vat_rate)
        o[`g_${t.team_id}`] = x.amount_gross
        o[`n_${t.team_id}`] = n
        tg += x.amount_gross
        tn += n
      }
    }
    o.tg = tg
    o.tn = tn
    ds.addRow(o)
  }
  ds.getColumn('date').numFmt = 'dd/mm/yyyy'
  ds.columns.forEach((c, i) => i > 0 && (c.numFmt = String(c.key).startsWith('h_') ? '0.00' : '₪#,##0.00'))
  const h1 = ds.getRow(1)
  h1.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  h1.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2A2320' } }))

  const buf = await wb.xlsx.writeBuffer()
  return new File([buf], `RoseBloom-summary-${month}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
