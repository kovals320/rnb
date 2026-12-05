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
  const [jobs, { data: clients }, { data: ctasks }] = await Promise.all([
    fetchJobs(from, to),
    supabase.from('rnb_clients').select('id,name,address,phone,active').order('name'),
    supabase.from('rnb_client_tasks').select('client_id'),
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
  ]
  const by = new Map<string, { color: string | null; jobs: number; sub: number }>()
  for (const j of jobs) {
    const k = j.team?.name ?? 'ללא צוות'
    const e = by.get(k) ?? { color: j.team?.color ?? null, jobs: 0, sub: 0 }
    e.jobs++
    if (j.status === 'submitted') e.sub++
    by.set(k, e)
  }
  for (const [k, e] of [...by.entries()].sort((a, b) => b[1].jobs - a[1].jobs)) {
    const r = ts.addRow({ team: k, jobs: e.jobs, sub: e.sub, open: e.jobs - e.sub })
    if (e.color) {
      r.getCell('team').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(e.color) } }
      r.getCell('team').font = { bold: true, color: { argb: 'FFFFFFFF' } }
    }
  }
  const tot = ts.addRow({ team: 'סה״כ', jobs: jobs.length, sub: jobs.filter((j) => j.status === 'submitted').length, open: jobs.filter((j) => j.status !== 'submitted').length })
  tot.font = { bold: true }
  styleHeader(ts)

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
