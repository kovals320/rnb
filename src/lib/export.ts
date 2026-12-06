// Builds the Excel export. Loaded on demand (exceljs is large).
import ExcelJS from 'exceljs'
import { supabase, type Status } from './supabase'
import { dayName } from './dates'

type Row = {
  id: string
  date: string
  status: Status
  notes: string | null
  submitted_at: string | null
  client: { name: string; address: string | null } | null
  team: { name: string; color: string } | null
  submitter: { display_name: string } | null
  workers: { worker: { display_name: string } | null }[]
  tasks: { kind: 'fixed' | 'extra'; title: string; done: boolean }[]
}

const STATUS: Record<Status, string> = { pending: 'ממתין', in_progress: 'בעבודה', submitted: 'הוגש' }

async function fetchJobs(from: string, to: string): Promise<Row[]> {
  const out: Row[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabase
      .from('rnb_assignments')
      .select('id,date,status,notes,submitted_at,client:rnb_clients(name,address),team:rnb_teams(name,color),submitter:rnb_profiles!rnb_assignments_submitted_by_fkey(display_name),workers:rnb_assignment_workers(worker:rnb_profiles(display_name)),tasks:rnb_assignment_tasks(kind,title,done)')
      .gte('date', from)
      .lte('date', to)
      .order('date')
      .order('created_at')
      .range(i, i + 999)
    if (error) throw error
    out.push(...((data as unknown as Row[]) ?? []))
    if (!data || data.length < 1000) return out
  }
}

function argb(hex: string) {
  return 'FF' + hex.replace('#', '').toUpperCase()
}

function styleHeader(ws: ExcelJS.Worksheet) {
  const h = ws.getRow(1)
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2A2320' } }
  h.alignment = { vertical: 'middle' }
  h.height = 22
  ws.views = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }]
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } }
}

export async function buildExport(from: string, to: string): Promise<{ file: File; jobs: number }> {
  const [jobs, { data: clients }, { data: ctasks }, { data: revRows }] = await Promise.all([
    fetchJobs(from, to),
    supabase.from('rnb_clients').select('id,name,address,phone,active').order('name'),
    supabase.from('rnb_client_tasks').select('client_id'),
    supabase.from('rnb_team_revenue').select('date,amount_gross,vat_rate,team:rnb_teams(name,color)').gte('date', from).lte('date', to).order('date'),
  ])

  const wb = new ExcelJS.Workbook()
  wb.creator = 'Rose&Bloom'
  wb.created = new Date()

  // Jobs
  const ws = wb.addWorksheet('עבודות')
  ws.columns = [
    { header: 'תאריך', key: 'date', width: 12 },
    { header: 'יום', key: 'day', width: 8 },
    { header: 'לקוח', key: 'client', width: 22 },
    { header: 'כתובת', key: 'address', width: 28 },
    { header: 'צוות', key: 'team', width: 10 },
    { header: 'עובדים', key: 'workers', width: 34 },
    { header: 'סטטוס', key: 'status', width: 9 },
    { header: 'בוצעו', key: 'done', width: 8 },
    { header: 'סה״כ משימות', key: 'total', width: 11 },
    { header: 'משימות נוספות', key: 'extra', width: 30 },
    { header: 'לא בוצעו', key: 'missed', width: 34 },
    { header: 'הוגש על ידי', key: 'by', width: 16 },
    { header: 'זמן הגשה', key: 'at', width: 17 },
    { header: 'הערות', key: 'notes', width: 40 },
  ]
  for (const j of jobs) {
    const r = ws.addRow({
      date: new Date(j.date + 'T00:00:00Z'),
      day: dayName(j.date),
      client: j.client?.name ?? '',
      address: j.client?.address ?? '',
      team: j.team?.name ?? '',
      workers: j.workers.map((w) => w.worker?.display_name).filter(Boolean).join(', '),
      status: STATUS[j.status],
      done: j.tasks.filter((t) => t.done).length,
      total: j.tasks.length,
      extra: j.tasks.filter((t) => t.kind === 'extra').map((t) => t.title).join(', '),
      missed: j.status === 'submitted' ? j.tasks.filter((t) => !t.done).map((t) => t.title).join(', ') : '',
      by: j.submitter?.display_name ?? '',
      at: j.submitted_at ? new Date(j.submitted_at) : null,
      notes: j.notes ?? '',
    })
    if (j.team) r.getCell('team').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(j.team.color) } }
    if (j.team) r.getCell('team').font = { bold: true, color: { argb: 'FFFFFFFF' } }
    r.getCell('notes').alignment = { wrapText: true, vertical: 'top' }
  }
  ws.getColumn('date').numFmt = 'dd/mm/yyyy'
  ws.getColumn('at').numFmt = 'dd/mm/yyyy hh:mm'
  styleHeader(ws)

  // Team summary
  const ts = wb.addWorksheet('סיכום צוותים')
  ts.columns = [
    { header: 'צוות', key: 'team', width: 14 },
    { header: 'עבודות', key: 'jobs', width: 10 },
    { header: 'הוגשו', key: 'sub', width: 10 },
    { header: 'לא הוגשו', key: 'open', width: 10 },
    { header: 'הכנסה כולל מע״מ', key: 'gross', width: 16 },
    { header: 'הכנסה לפני מע״מ', key: 'net', width: 16 },
  ]
  type RevRow = { date: string; amount_gross: number; vat_rate: number; team: { name: string; color: string } | null }
  const revs = ((revRows as unknown as RevRow[]) ?? []).map((r) => ({ ...r, gross: Number(r.amount_gross), net: Math.round((Number(r.amount_gross) / (1 + Number(r.vat_rate) / 100)) * 100) / 100 }))
  const revBy = new Map<string, { gross: number; net: number; color: string | null }>()
  for (const r of revs) {
    const k = r.team?.name ?? 'ללא צוות'
    const e = revBy.get(k) ?? { gross: 0, net: 0, color: r.team?.color ?? null }
    e.gross += r.gross
    e.net += r.net
    revBy.set(k, e)
  }
  const by = new Map<string, { color: string | null; jobs: number; sub: number }>()
  for (const [k, e] of revBy) if (!by.has(k)) by.set(k, { color: e.color, jobs: 0, sub: 0 })
  for (const j of jobs) {
    const k = j.team?.name ?? 'ללא צוות'
    const e = by.get(k) ?? { color: j.team?.color ?? null, jobs: 0, sub: 0 }
    e.jobs++
    if (j.status === 'submitted') e.sub++
    by.set(k, e)
  }
  for (const [k, e] of [...by.entries()].sort((a, b) => b[1].jobs - a[1].jobs)) {
    const r = ts.addRow({ team: k, jobs: e.jobs, sub: e.sub, open: e.jobs - e.sub, gross: revBy.get(k)?.gross ?? 0, net: revBy.get(k)?.net ?? 0 })
    if (e.color) {
      r.getCell('team').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(e.color) } }
      r.getCell('team').font = { bold: true, color: { argb: 'FFFFFFFF' } }
    }
  }
  const tot = ts.addRow({ team: 'סה״כ', jobs: jobs.length, sub: jobs.filter((j) => j.status === 'submitted').length, open: jobs.filter((j) => j.status !== 'submitted').length, gross: revs.reduce((a, r) => a + r.gross, 0), net: revs.reduce((a, r) => a + r.net, 0) })
  tot.font = { bold: true }
  ts.getColumn('gross').numFmt = '₪#,##0.00'
  ts.getColumn('net').numFmt = '₪#,##0.00'
  styleHeader(ts)

  // Daily revenue
  const rs = wb.addWorksheet('הכנסות יומיות')
  rs.columns = [
    { header: 'תאריך', key: 'date', width: 12 },
    { header: 'יום', key: 'day', width: 8 },
    { header: 'צוות', key: 'team', width: 12 },
    { header: 'כולל מע״מ', key: 'gross', width: 14 },
    { header: 'לפני מע״מ', key: 'net', width: 14 },
    { header: 'שיעור מע״מ', key: 'vat', width: 11 },
  ]
  for (const r of revs) {
    const row = rs.addRow({ date: new Date(r.date + 'T00:00:00Z'), day: dayName(r.date), team: r.team?.name ?? '', gross: r.gross, net: r.net, vat: Number(r.vat_rate) / 100 })
    if (r.team) {
      row.getCell('team').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(r.team.color) } }
      row.getCell('team').font = { bold: true, color: { argb: 'FFFFFFFF' } }
    }
  }
  rs.getColumn('date').numFmt = 'dd/mm/yyyy'
  rs.getColumn('gross').numFmt = '₪#,##0.00'
  rs.getColumn('net').numFmt = '₪#,##0.00'
  rs.getColumn('vat').numFmt = '0%'
  styleHeader(rs)

  // Clients
  const cs = wb.addWorksheet('לקוחות')
  cs.columns = [
    { header: 'לקוח', key: 'name', width: 24 },
    { header: 'כתובת', key: 'address', width: 30 },
    { header: 'טלפון', key: 'phone', width: 15 },
    { header: 'פעיל', key: 'active', width: 7 },
    { header: 'משימות קבועות', key: 'tasks', width: 13 },
    { header: 'ביקורים בתקופה', key: 'visits', width: 14 },
  ]
  const nTasks: Record<string, number> = {}
  ctasks?.forEach((t) => (nTasks[t.client_id] = (nTasks[t.client_id] || 0) + 1))
  const nVisits: Record<string, number> = {}
  jobs.forEach((j) => j.client && (nVisits[j.client.name] = (nVisits[j.client.name] || 0) + 1))
  for (const c of clients ?? []) cs.addRow({ name: c.name, address: c.address ?? '', phone: c.phone ?? '', active: c.active ? 'כן' : 'לא', tasks: nTasks[c.id] || 0, visits: nVisits[c.name] || 0 })
  styleHeader(cs)

  const buf = await wb.xlsx.writeBuffer()
  const file = new File([buf], `RoseBloom-${from}-to-${to}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  return { file, jobs: jobs.length }
}
