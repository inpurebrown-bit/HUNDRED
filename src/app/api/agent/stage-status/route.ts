import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { agentGuard } from '@/lib/agentAuth'
import { DIAG_STAGE_GROUPS } from '@/lib/agentKinds'
import { isBusinessDay } from '@/lib/businessDays'

export const maxDuration = 60

// 주황이 전용: 계약 후 3단계 자료(연간 계획 및 자문 / 경영현황 종합 진단 / 회사소개서)의 기한이 지났는데 안 나간 업체 목록. (대표 지시 2026-12-14)
//  GET  → { overdue: [{ case_id, company, stage, due, days_over, kinds, room }] }  주황이는 관리팀방에 "김윤지 실장님, ○○ 연간 계획 및 자문이 아직 안 올라갔습니다" 식으로 알린다.
//  POST { case_id, stage, note? } → 주황이가 고객 톡방에서 그 자료가 이미 올라간 것을 확인했을 때 '직접 보냄'으로 기록(다음부터 알리지 않는다)
//  기한: 연간 계획 및 자문 = 계약 후 4일차(영업일) 안 · 경영현황 종합 진단 = 계약 후 2주 · 회사소개서 = 계약 후 한 달
const NEW_FROM = '2026-11-30'
const SKIP_STAGE = /환불|해지|종료|완료|completed|refunded/   // absorbed(흡수완료)는 제외하지 않는다 — 흡수 후에도 2·3·4일차 자료가 나가야 한다 (2026-12-21)
const kst = (t = Date.now()) => new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10)
const toLocal = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d) }
function bizSince(from: string, to: string) {
  let n = 0
  for (const d = toLocal(from); n < 60;) { d.setDate(d.getDate() + 1); if (d > toLocal(to)) break; if (isBusinessDay(d)) n++ }
  return n
}
const addDays = (ymd: string, n: number) => { const d = toLocal(ymd); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
const calDays = (from: string, to: string) => Math.round((toLocal(to).getTime() - toLocal(from).getTime()) / 86400000)

// 단계별 기한 판정 → 기한을 넘긴 일수(0 이하면 아직 기한 안)
function overBy(stage: string, cd: string, today: string): { due: string; over: number } {
  if (stage === '연간 계획 및 자문') { const n = bizSince(cd, today); return { due: '계약 후 4일차', over: n - 3 } }
  if (stage.startsWith('경영현황')) { const due = addDays(cd, 14); return { due, over: calDays(due, today) } }
  const due = addDays(cd, 30); return { due, over: calDays(due, today) }
}

export async function GET(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  const today = kst()
  let cases: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin.from('ops_cases').select('id, customer_id, customer_name, stage, details').range(from, from + 999)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    cases = cases.concat(data || [])
    if (!data || data.length < 1000) break
  }
  const ids = [...new Set(cases.map(c => c.customer_id).filter(Boolean))]
  const contract: Record<string, string> = {}, company: Record<string, string> = {}
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabaseAdmin.from('customers').select('id, name, details').in('id', ids.slice(i, i + 200))
    for (const c of data || []) { contract[c.id] = String(c.details?.contract_date || '').slice(0, 10); company[c.id] = c.details?.company || c.name || '' }
  }
  const allKinds = DIAG_STAGE_GROUPS.flatMap(s => s.kinds)
  const overdue: any[] = []
  const awaiting: any[] = []   // 관리팀방에는 올렸지만 고객 방에 올라간 것이 아직 확인 안 된 자료
  for (const c of cases) {
    if (SKIP_STAGE.test(String(c.stage || ''))) continue
    const cd = contract[c.customer_id] || ''
    if (cd < NEW_FROM || cd > today) continue
    const { data: jobs } = await supabaseAdmin.from('agent_jobs').select('id, kind, status, updated_at, result').eq('case_id', c.id).in('kind', allKinds)
    for (const st of DIAG_STAGE_GROUPS) {
      if ((jobs || []).some(j => st.kinds.includes(j.kind) && j.status === 'sent')) continue
      const posted = (jobs || []).filter(j => st.kinds.includes(j.kind) && j.status === 'posted')
      for (const p of posted) {
        const docs = (Array.isArray(c.details?.agent_docs) ? c.details.agent_docs : []).filter((o: any) => o.kind === p.kind)
        awaiting.push({ job_id: p.id, case_id: c.id, company: company[c.customer_id] || c.customer_name || '', stage: st.name, kind: p.kind, files: docs.map((o: any) => o.fileName || o.name || String(o.path || '').split('/').pop()), posted_at: p.result?.posted_at || p.updated_at, room: c.details?.kakao_room || '' })
      }
      const { due, over } = overBy(st.name, cd, today)
      if (over < 0 || (st.name !== '연간 계획 및 자문' && over < 1) || (st.name === '연간 계획 및 자문' && over < 0)) continue
      overdue.push({ case_id: c.id, company: company[c.customer_id] || c.customer_name || '', stage: st.name, due, days_over: Math.max(over, 0), contract_date: cd, kinds: st.kinds, room: c.details?.kakao_room || '', ops_user: c.details?.ops_user_name || '' })
    }
  }
  return NextResponse.json({ date: today, overdue, awaiting_delivery: awaiting })
}

export async function POST(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  const { case_id, stage, note, job_id } = await req.json().catch(() => ({}))
  const st = DIAG_STAGE_GROUPS.find(s => s.name === stage)
  if (!case_id || !st) return NextResponse.json({ error: 'case_id, stage(' + DIAG_STAGE_GROUPS.map(s => s.name).join(' / ') + ') 필요' }, { status: 400 })
  const kind = st.kinds[0]
  const at = new Date().toISOString()
  // 관리팀방에 올려 둔(posted) 자료를 고객 방에서 확인했으면 그 작업을 교부(sent)로 바꾼다 — 환불·정산이 이 시각을 쓴다
  const pj = await supabaseAdmin.from('agent_jobs').select('id, draft, result').eq('case_id', case_id).in('kind', st.kinds).eq('status', 'posted').order('updated_at', { ascending: false })
  const target = (pj.data || []).find((j: any) => !job_id || j.id === job_id) || null
  if (target) {
    const up = await supabaseAdmin.from('agent_jobs').update({ status: 'sent', updated_at: at, result: { ...(target.result || {}), sent_at: at, delivered_by: '관리팀(방 확인)', note: String(note || '').slice(0, 300) } }).eq('id', target.id)
    if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 })
    return NextResponse.json({ ok: true, delivered_job: target.id })
  }
  const ex = await supabaseAdmin.from('agent_jobs').select('id').eq('case_id', case_id).eq('kind', kind).eq('status', 'sent')
  if ((ex.data || []).length) return NextResponse.json({ ok: true, skipped: '이미 기록되어 있습니다' })
  const { error } = await supabaseAdmin.from('agent_jobs').insert({ kind, case_id, company: '', room: '직접 전송', status: 'sent', requested_by: '주황이(방 확인)', draft: { manual: true, source: 'room_detected', auto_send: false, note: String(note || '').slice(0, 200) }, updated_at: at })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
