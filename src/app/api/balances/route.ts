import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { isV2Contract, parseMoney, V2_START } from '@/lib/payrollV2'
import { baseName } from '@/lib/personName'

// 잔금 관리 — 계약금액보다 덜 받은 계약을 놓치지 않게: 언제 요청할지, 언제까지 입금하기로 했는지, 이미 지난 것.
// 계약자·관리 담당·대표 세 사람만 본다 (대표 지시 2026-12-08): 대표는 전부, 관리팀은 자기가 맡은 건과 자기가 계약한 건, 영업팀은 자기 계약만. 입금 기록·완납·기한 조정은 대표·관리팀만.
const ENDED = new Set(['환불', 'refunded', '종료'])
const isTerminated = (cases?: any[]) => !!cases?.length && cases.every(c => c.is_refund || ENDED.has(String(c.stage || '')))
function kstToday() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10) }
function addDays(d: string, n: number) { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
function diffDays(a: string, b: string) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000) }
const dateOr = (v: any, fallback = '') => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : fallback)
const money = (v: any) => Math.round(parseFloat(String(v ?? 0).replace(/[^0-9.-]/g, '')) || 0)

const ROLES = ['ceo', 'ops', 'sales']
// 옛 카드에 담당자 대신 직책('관리팀장')이 적힌 건은 담당 미정으로 보고 관리팀 모두에게 보인다
const opsName = (v: any) => { const n = String(v || '').trim(); return n === '관리팀장' ? '' : n }
const isMySale = (c: any, me: any) => {
  const owner = baseName(c.details?.sales_user_name)
  return owner ? owner === baseName(me.name) : !!c.owner_id && (c.owner_id === me.id || c.owner_id === me.name)
}

export async function GET(_req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  const me = session.user as any
  if (!ROLES.includes(me.role)) return NextResponse.json({ error: '권한 없음' }, { status: 403 })

  let all: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin.from('customers').select('id, name, phone, status, details, owner_id').eq('status', 'contracted').range(from, from + 999)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    all = all.concat(data || [])
    if (!data || data.length < 1000) break
  }

  const prepaidOf = (d: any) => parseMoney(d.net_paid) || (d.vat_included ? Math.round(parseMoney(d.payment_amount) / 1.1) : parseMoney(d.payment_amount))
  const extrasOf = (d: any): any[] => (Array.isArray(d.extra_counts) ? d.extra_counts : [])
  // 새 구조(선금·잔금) 계약은 전부, 그 전 계약은 계약금액에서 덜 받은 돈이 있는 것만
  let targets = all.filter(c => {
    const d = c.details || {}
    const total = parseMoney(d.contract_fee)
    if (total <= 0 || d.is_cancelled) return false
    if (isV2Contract(c)) return true
    const short = total - prepaidOf(d) - extrasOf(d).reduce((s, e) => s + money(e?.amount), 0)
    return short > 0 || extrasOf(d).length > 0 || d.balance_done === true   // 다 받은 옛 건도 '받은 잔금'에 남긴다
  })
  if (me.role === 'sales') targets = targets.filter(c => isMySale(c, me))

  // 관리팀 담당자 (ops_cases)
  const ids = targets.map(c => c.id)
  const opsByCustomer: Record<string, string> = {}
  const casesByCustomer: Record<string, any[]> = {}
  if (ids.length) {
    const { data: cases } = await supabaseAdmin.from('ops_cases').select('customer_id, ops_user_name, details, stage, is_refund').in('customer_id', ids)
    for (const oc of cases || []) (casesByCustomer[oc.customer_id] ||= []).push(oc)
    for (const oc of cases || []) opsByCustomer[oc.customer_id] = opsName(oc.ops_user_name || oc.details?.ops_user_name)
  }

  // 해지가 확정된 업체(관리팀 카드가 모두 환불·종료)는 잔금을 청구하지 않으므로 목록에서 자동으로 뺀다 (대표 지시 2026-12-01). 단계를 되돌리면 다시 나온다
  // 이미 받은 돈이 있는 업체는 '받은 잔금' 기록을 위해 남긴다
  targets = targets.filter(c => !isTerminated(casesByCustomer[c.id]) || extrasOf(c.details || {}).length > 0)

  const today = kstToday()
  const removed = me.role === 'ceo'
    ? targets.filter(c => c.details?.balance_removed).map(c => ({ id: c.id, company: c.details?.company || c.name, ceo: String(c.name || ''), reason: String(c.details?.balance_removed?.reason || ''), date: String(c.details?.balance_removed?.date || '') }))
    : []
  targets = targets.filter(c => !c.details?.balance_removed)
  const items = targets.map(c => {
    const d = c.details || {}
    const total = parseMoney(d.contract_fee)
    const extras = extrasOf(d)
    const extraSum = extras.reduce((s, e) => s + money(e?.amount), 0)
    const prepaid = prepaidOf(d)
    const remaining = Math.max(0, total - prepaid - extraSum)
    const setupDate = String(d.setup_done_date || d.contract_date || '').slice(0, 10)
    const old = !isV2Contract(c)
    // 옛 착수금 잔금은 90일 기한이 없다("자금 나오면 받기"). 직접 정한 기한이 있을 때만 쓰고, 자금이 나온 업체는 '요청할 것'으로
    const released = old && (casesByCustomer[c.id] || []).some(x => parseMoney(x.details?.approval_amount) > 0)
    const due = String(d.balance_due_date || (!old && setupDate ? addDays(setupDate, 90) : '')).slice(0, 10)
    const ended = isTerminated(casesByCustomer[c.id])
    const done = remaining <= 0 || d.balance_done === true || ended
    const reqs: any[] = Array.isArray(d.balance_requests) ? d.balance_requests : []
    const promise = dateOr(d.balance_promise_date)
    const askSet = dateOr(d.balance_ask_date)
    const askOn = askSet || (due ? addDays(due, -14) : released ? today : '')   // 따로 안 정했으면 기한 2주 전
    // late: 약속일(없으면 기한)이 지남 · ask: 7일 안에 요청해야 함 · promised: 약속일 대기 · later: 아직
    const state = done ? 'done'
      : promise ? (promise < today ? 'late' : 'promised')
      : due && due < today ? 'late'
      : askOn && askOn <= addDays(today, 7) ? 'ask' : 'later'
    return {
      id: c.id, company: d.company || c.name, ceo: String(d.representative || c.name || '').replace(/\s*대표(님|이사)?$/, '').trim(), phone: c.phone, sales: String(d.sales_user_name || '').trim(), ops: opsByCustomer[c.id] || '',
      contractDate: String(d.contract_date || '').slice(0, 10), setupDate, due,
      dday: due ? diffDays(due, today) : null,
      total, prepaid, paidExtra: extraSum, remaining, done, doneManual: d.balance_done === true && remaining > 0, ended,
      requests: reqs.slice(-5), requestCount: reqs.length,
      payments: extras.map(e => ({ date: String(e.date || '').slice(0, 10), amount: money(e?.amount), label: e.label || '잔금' })),
      note: String(d.balance_note || ''),
      contactBy: ['영업', '관리'].includes(d.balance_contact_by) ? String(d.balance_contact_by) : '',
      state, promise, askOn, askAuto: !askSet, old,
      lateDays: state === 'late' ? diffDays(today, promise || due) : 0,
    }
  }).filter(it => me.role !== 'ops' || !it.ops || baseName(it.ops) === baseName(me.name) || baseName(it.sales) === baseName(me.name))
  const rank: Record<string, number> = { late: 0, ask: 1, promised: 2, later: 3, done: 4 }
  const keyDate = (it: any) => (it.state === 'ask' ? it.askOn : it.promise || it.due) || '9999'
  items.sort((a, b) => rank[a.state] - rank[b.state] || keyDate(a).localeCompare(keyDate(b)))
  return NextResponse.json({ items, removed, today, since: V2_START, canPay: me.role !== 'sales' })
}

// 요청 기록 / 요청일·약속일 정하기 (전 팀)  ·  입금 기록 / 완납 / 세팅일·기한 수정 (대표·관리팀)
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  const me = session.user as any
  if (!ROLES.includes(me.role)) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  const id = String(body.id || '')
  const action = String(body.action || '')
  if (!id) return NextResponse.json({ error: '고객이 필요합니다' }, { status: 400 })
  const { data: c } = await supabaseAdmin.from('customers').select('id, details, owner_id').eq('id', id).single()
  if (!c) return NextResponse.json({ error: '고객 없음' }, { status: 404 })
  if (me.role === 'ops') {
    const { data: oc } = await supabaseAdmin.from('ops_cases').select('ops_user_name, details').eq('customer_id', id)
    const names = (oc || []).map(x => baseName(opsName(x.ops_user_name || x.details?.ops_user_name))).filter(Boolean)
    const mine = !names.length || names.includes(baseName(me.name)) || isMySale(c, me)
    if (!mine) return NextResponse.json({ error: '내가 맡은 건이 아닙니다' }, { status: 403 })
  }
  if (me.role === 'sales') {
    if (!isMySale(c, me)) return NextResponse.json({ error: '내 계약이 아닙니다' }, { status: 403 })
    if (!['request', 'plan', 'contact'].includes(action)) return NextResponse.json({ error: '입금 기록·완납·기한 조정은 관리팀이나 대표가 합니다' }, { status: 403 })
  }
  const d: any = { ...(c.details || {}) }
  const today = kstToday()
  // 약속일·다음 요청일은 보낸 경우에만 바꾼다(빈 값이면 지움)
  const setPlan = () => {
    if (body.promise !== undefined) d.balance_promise_date = dateOr(body.promise)
    if (body.askOn !== undefined) d.balance_ask_date = dateOr(body.askOn)
  }

  if (action === 'request') {
    const reqs = Array.isArray(d.balance_requests) ? d.balance_requests : []
    const promise = dateOr(body.promise)
    const note = [String(body.note || '').slice(0, 200), promise ? `입금 약속 ${promise}` : ''].filter(Boolean).join(' · ')
    d.balance_requests = [...reqs, { date: dateOr(body.date, today), note, by: me.name || '' }]
    setPlan()
  } else if (action === 'plan') {
    setPlan()
  } else if (action === 'contact') {
    d.balance_contact_by = ['영업', '관리'].includes(body.contactBy) ? body.contactBy : ''
  } else if (action === 'remove' || action === 'restore') {
    // 이미 받은 옛 건·못 받는 건을 잔금 목록에서 뺀다. 매출·급여에는 아무것도 더하거나 빼지 않는다
    if (me.role !== 'ceo') return NextResponse.json({ error: '삭제는 대표만 합니다' }, { status: 403 })
    if (action === 'remove') d.balance_removed = { date: today, reason: String(body.reason || '').slice(0, 100), by: me.name || '' }
    else delete d.balance_removed
  } else if (action === 'payment') {
    let amt = Math.round(Number(body.amount) || 0)
    if (amt <= 0) return NextResponse.json({ error: '입금액을 입력하세요' }, { status: 400 })
    if (body.vatIncluded) amt = Math.round(amt / 1.1)
    const list = Array.isArray(d.extra_counts) ? d.extra_counts : []
    // 급여·매출이 읽는 기록 형식 (weight: 입금액 10만원당 0.2 — 새 구조 급여는 금액만 쓴다)
    list.push({ date: dateOr(body.date, today), weight: Math.max(0.01, Math.round(amt / 100000 * 0.2 * 100) / 100), amount: amt, label: String(body.label || '잔금') })
    d.extra_counts = list
    d.balance_promise_date = ''   // 약속분이 들어왔으니 남은 금액은 다시 약속을 잡는다
  } else if (action === 'done') {
    d.balance_done = true
  } else if (action === 'undo') {
    d.balance_done = false
  } else if (action === 'edit') {
    if (body.setupDate !== undefined) d.setup_done_date = dateOr(body.setupDate)
    if (body.due !== undefined) d.balance_due_date = dateOr(body.due)
    if (body.note !== undefined) d.balance_note = String(body.note || '').slice(0, 300)
  } else {
    return NextResponse.json({ error: '알 수 없는 동작' }, { status: 400 })
  }
  const { error } = await supabaseAdmin.from('customers').update({ details: d }).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
