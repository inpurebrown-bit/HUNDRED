import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { AUTO_KINDS, AUTO_COMMENTS } from '@/lib/agentKinds'
import { isBusinessDay } from '@/lib/businessDays'

export const maxDuration = 60

// 계약 후 2·3·4일차에 고정 자료 3종(재무제표 핵심 가이드 / 절세요령 / 정부지원금·인증 로드맵)을 주황이가 자동으로 보내게 작업을 만든다.
// 매일 오후 2~3시(KST) 사이 실행(vercel.json crons, UTC 05시). 대표 지시 2026-11-30. 몇 번 불러도 안전하다.
// 일차는 영업일 기준(대표 지시 2026-12-07): 주말·공휴일에는 만들지 않고, 하루 하나씩 순서대로. 앞 자료가 안 나갔으면 다음 것을 만들지 않는다.
const kstDay = (t = Date.now()) => new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10)
const toLocal = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d) }
/** 계약일 다음 날부터 오늘까지의 영업일 수 (2일차 = 1) */
function bizSince(from: string, to: string) {
  let n = 0
  for (const d = toLocal(from); n < 30;) {
    d.setDate(d.getDate() + 1)
    if (d > toLocal(to)) break
    if (isBusinessDay(d)) n++
  }
  return n
}
const NEW_ROOM_FROM = '2026-11-30'   // 그 전 계약(기존 방)에는 일차 자료를 보내지 않는다
const SKIP_STAGE = /환불|해지|종료|완료|completed|refunded/   // absorbed(흡수완료)는 제외하지 않는다 — 흡수 후에도 2·3·4일차 자료가 나가야 한다 (2026-12-21)

export async function GET() {
  const today = kstDay()
  if (!isBusinessDay(toLocal(today))) return NextResponse.json({ date: today, made: [], note: '영업일 아님' })
  let cases: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin.from('ops_cases').select('id, customer_id, customer_name, stage').range(from, from + 999)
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
  const made: string[] = []
  for (const c of cases) {
    if (SKIP_STAGE.test(String(c.stage || ''))) continue
    const cd = contract[c.customer_id] || ''
    if (cd < NEW_ROOM_FROM || cd >= today) continue
    const ex = await supabaseAdmin.from('agent_jobs').select('kind, status, draft, result, updated_at').eq('case_id', c.id).in('kind', AUTO_KINDS.map(a => a.key))
    if (ex.error) continue
    const jobs = (ex.data || []).filter(j => !j.draft?.rescheduled)
    const next = AUTO_KINDS.find(a => !jobs.some(j => j.kind === a.key))
    if (!next || bizSince(cd, today) < next.day - 1) continue
    // 앞 자료가 아직 안 나감 — 단, 같은 자료가 이미 나갔으면(재시도로 전송 완료) 예전 실패·취소 기록은 막지 않는다 (12/21 또래오래 4일차가 2일차 실패 기록 때문에 계속 안 나가던 문제)
    if (jobs.some(j => !['sent', 'canceled'].includes(j.status) && !jobs.some(o => o.kind === j.kind && o.status === 'sent'))) continue
    if (jobs.some(j => j.status === 'sent' && kstDay(Date.parse(j.result?.sent_at || j.updated_at)) === today)) continue   // 하루 하나
    const kind = next.key
    const { error } = await supabaseAdmin.from('agent_jobs').insert({ kind, case_id: c.id, company: company[c.customer_id] || c.customer_name || '', room: '', requested_by: '자동 발송(계약 후)', draft: { comment: AUTO_COMMENTS[kind], auto_send: true, source: 'schedule' } })
    if (!error) made.push(`${company[c.customer_id] || c.customer_name}:${kind}`)
  }
  return NextResponse.json({ date: today, made })
}
