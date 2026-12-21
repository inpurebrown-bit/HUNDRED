import { supabaseAdmin } from '@/lib/supabase'

// 발굴팀 승인 건 → 영업팀 공급DB 배정.
// 대표가 퇴근 전에 배정해 두면 "예약"으로 쌓였다가 다음 영업일 아침(RELEASE_HOUR_KST시)에 한꺼번에 해당 사원 DB로 들어간다.
// 긴급배정 건은 즉시 배정한다. 예약 목록은 settings 'dig_assign_queue' 에 보관.
export const RELEASE_HOUR_KST = 9
const QUEUE_KEY = 'dig_assign_queue'

export interface QueueItem { prospect_id: string; assigned_to: string; assigned_to_name: string; release_at: string; queued_by: string; queued_at: string }
export interface Actor { name: string; role: string }

const kstNow = () => new Date(Date.now() + 9 * 3600 * 1000)
const kstIso = () => kstNow().toISOString().replace('Z', '+09:00')

/** 지금 이후 처음 오는 RELEASE_HOUR_KST시 (이미 지났으면 내일) */
export function nextReleaseAt(): string {
  const k = kstNow()
  const day = k.toISOString().slice(0, 10)
  const hh = String(RELEASE_HOUR_KST).padStart(2, '0')
  let target = new Date(`${day}T${hh}:00:00+09:00`)
  if (target.getTime() <= Date.now()) target = new Date(target.getTime() + 24 * 3600 * 1000)
  // 주말에는 넣지 않는다 — 금요일 저녁에 예약하면 월요일 아침에 들어간다
  for (let i = 0; i < 3; i++) {
    const dow = new Date(target.getTime() + 9 * 3600 * 1000).getUTCDay()
    if (dow !== 0 && dow !== 6) break
    target = new Date(target.getTime() + 24 * 3600 * 1000)
  }
  return target.toISOString()
}

export async function loadQueue(): Promise<QueueItem[]> {
  const { data } = await supabaseAdmin.from('settings').select('value').eq('key', QUEUE_KEY).maybeSingle()
  return (data?.value?.items as QueueItem[]) || []
}
async function saveQueue(items: QueueItem[]) {
  await supabaseAdmin.from('settings').upsert({ key: QUEUE_KEY, value: { items } }, { onConflict: 'key' })
}

export async function queueAssign(ids: string[], assigned_to: string, assigned_to_name: string, actor: Actor) {
  const items = await loadQueue()
  const release_at = nextReleaseAt()
  const now = new Date().toISOString()
  const keep = items.filter(i => !ids.includes(i.prospect_id))
  for (const id of ids) keep.push({ prospect_id: id, assigned_to, assigned_to_name, release_at, queued_by: actor.name, queued_at: now })
  await saveQueue(keep)
  return release_at
}

export async function cancelQueue(id: string) {
  const items = await loadQueue()
  await saveQueue(items.filter(i => i.prospect_id !== id))
}

/** 승인된 가망 1건을 영업 직원의 공급DB 고객으로 만든다. 이미 배정됐으면 건너뛴다. */
export async function assignProspect(id: string, assigned_to: string, assigned_to_name: string, actor: Actor): Promise<{ ok: boolean; error?: string }> {
  // 먼저 선점 (동시에 두 번 배정되는 것 방지)
  const { data: claimed } = await supabaseAdmin
    .from('dig_prospects')
    .update({ status: 'assigned', assigned_to, assigned_to_name, assigned_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'approved')
    .select('*').maybeSingle()
  if (!claimed) return { ok: false, error: '승인 상태의 가망이 아니거나 이미 배정됨' }
  const prospect: any = claimed
  const revert = async () => { await supabaseAdmin.from('dig_prospects').update({ status: 'approved', assigned_to: null, assigned_to_name: null, assigned_at: null }).eq('id', id) }

  // 통화메모 → 영업 타임라인 / 통화 희망시간 → 영업사원 재통화 일정
  const ra = (prospect.recording_analysis || {}) as any
  const pct = String(prospect.preferred_call_time || '')
  let cbDate = '', cbTime = ''
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(pct.slice(0, 16)) && !/(Z|[+-]\d{2}:?\d{2})$/.test(pct)) {
    cbDate = pct.slice(0, 10); cbTime = pct.slice(11, 16)
  } else if (pct) {
    const d = new Date(pct)
    if (!isNaN(d.getTime())) {
      const kst = d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' })
      cbDate = kst.slice(0, 10); cbTime = kst.slice(11, 16)
    }
  }
  // 타임라인 메모: "통화 희망 + 특이사항" (AI 요약은 넣지 않음)
  const note = String(ra.dig_note || '').trim() || String(prospect.memo || '').trim() || String(prospect.required_fund || '').trim()
  const memoParts: string[] = []
  if (cbDate) memoParts.push(`통화희망 ${cbDate.slice(5).replace('-', '/')} ${cbTime}`)
  if (note) memoParts.push(`특이사항: ${note}`)
  const digTimeline = memoParts.length ? [{ user: prospect.dig_user_name || '발굴', content: memoParts.join('\n'), created_at: kstIso() }] : []
  const at = kstIso()

  const { data: newCustomer, error: custErr } = await supabaseAdmin
    .from('customers')
    .insert({
      name: prospect.ceo_name || '(미입력)',
      phone: prospect.phone_010 || prospect.phone,
      source: 'lead',          // DB CHECK: 'self'|'lead' — 자체공급도 공급파이프라인(공가) 경로
      status: 'active',        // DB CHECK: 'active'|'contracted'
      owner_id: assigned_to,
      call_timeline: digTimeline,
      details: {
        sub_status: 'lead',
        ...(cbDate ? { follow_up_date: cbDate, follow_up_time: cbTime } : {}),
        ...(prospect.urgent_assign ? { urgent_assign: true } : {}),
        supply_source: 'self_supply',   // 자체공급 식별자 (대표 화면 전용)
        reception_date: kstNow().toISOString().slice(0, 10),
        company: prospect.company,
        sales_user_name: assigned_to_name,
        years_in_business: prospect.business_age,
        business_type: prospect.industry,
        revenue_2026: prospect.annual_revenue,
        credit_score: prospect.credit_score,
        tax_delinquency: prospect.memo || (prospect.has_delinquency ? '있음' : '없음'),
        required_funds: prospect.required_fund,
        business_age: prospect.business_age,
        annual_revenue: prospect.annual_revenue,
        industry: prospect.industry,
        has_delinquency: prospect.has_delinquency,
        required_fund: prospect.required_fund,
        dig_prospect_id: prospect.id,
        dig_user_name: prospect.dig_user_name,
        dig_phone_010: prospect.phone_010,
        activity_log: [
          { at, by: actor.name || '대표', role: actor.role, action: 'DB 등록', detail: `담당 ${assigned_to_name}` },
          ...(cbDate ? [{ at, by: actor.name || '대표', role: actor.role, action: '재통화 일정', detail: `${cbDate} ${cbTime}` }] : []),
        ],
      },
    })
    .select()
    .single()
  if (custErr || !newCustomer) { await revert(); return { ok: false, error: custErr?.message || '고객 생성 실패' } }

  await supabaseAdmin.from('dig_prospects').update({ customer_id: newCustomer.id }).eq('id', id)

  // 자체공급 카운트 자동 증가 (supply-config self_supplied)
  const { data: cfgRow } = await supabaseAdmin.from('notices').select('id, content').eq('notice_type', 'supply_config').order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (cfgRow) {
    try {
      const cfg = JSON.parse(cfgRow.content || '{}')
      const people = cfg.people || {}
      const emp = people[assigned_to_name] || { supplied: 0, goal: 30, base: 0, self_supplied: 0 }
      emp.self_supplied = (emp.self_supplied || 0) + 1
      people[assigned_to_name] = emp
      cfg.people = people
      await supabaseAdmin.from('notices').update({ content: JSON.stringify(cfg) }).eq('id', cfgRow.id)
    } catch {}
  }
  return { ok: true }
}

/** 시각이 된 예약 배정을 실제로 넣는다 (cron 과 고객·가망 조회 때 함께 호출) */
export async function releaseDue(): Promise<number> {
  const items = await loadQueue()
  if (!items.length) return 0
  const now = Date.now()
  const due = items.filter(i => Date.parse(i.release_at) <= now)
  if (!due.length) return 0
  // 같은 항목을 다른 요청이 동시에 처리하지 않게 먼저 목록에서 뺀다 (assignProspect 도 중복을 막는다)
  await saveQueue(items.filter(i => Date.parse(i.release_at) > now))
  let n = 0
  for (const i of due) {
    const r = await assignProspect(i.prospect_id, i.assigned_to, i.assigned_to_name, { name: i.queued_by || '대표', role: 'ceo' })
    if (r.ok) n++
  }
  return n
}

// ── 대표가 승인·배정을 놓친 건 자동 처리 ──
// 접수한 날의 다음 날 오전 RELEASE_HOUR_KST시(주말이면 월요일)까지 대표가 배정하지 않은 "승인" 가망은
// 손제후·김현수에게 반반 자동 배정한다 (12/09~, 아래 autoAssignOverdue).
// 심사 대기(AI 분석 실패) 건은 자동 승인하지 않는다 — 모든 항목이 확인되어야 승인 (2026-11-30)
export const AUTO_ASSIGN_TO_NAME = '손제후'

/** 가망 접수 시각 기준 자동 배정 마감 시각 (ms) */
export function autoDeadline(createdAtIso: string): number {
  const created = new Date(Date.parse(createdAtIso) + 9 * 3600 * 1000)   // KST 로 본 접수 시각
  const day = created.toISOString().slice(0, 10)
  let t = new Date(`${day}T${String(RELEASE_HOUR_KST).padStart(2, '0')}:00:00+09:00`).getTime() + 24 * 3600 * 1000
  for (let i = 0; i < 3; i++) {
    const dow = new Date(t + 9 * 3600 * 1000).getUTCDay()
    if (dow !== 0 && dow !== 6) break
    t += 24 * 3600 * 1000
  }
  return t
}

// 2026-12-09~ 손제후·김현수 두 명이 반반 나눠 받는다. 홀수면 손제후가 한 건 더. 통화 희망 시간이 겹치지 않게 갈라 준다.
export const AUTO_ASSIGN_SECOND_NAME = '김현수'
const OVERLAP_MIN = 30   // 이 시간(분) 안에 다른 통화가 있으면 "겹친다"고 본다

/** "2026-12-10T11:00" 같은 통화 희망 시각 → KST 기준 분 단위 숫자 (없으면 null) */
function callMinutes(pct: string | null | undefined): number | null {
  const s = String(pct || '')
  if (!s) return null
  let date = '', time = ''
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s.slice(0, 16)) && !/(Z|[+-]\d{2}:?\d{2})$/.test(s)) { date = s.slice(0, 10); time = s.slice(11, 16) }
  else { const d = new Date(s); if (isNaN(d.getTime())) return null; const k = d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }); date = k.slice(0, 10); time = k.slice(11, 16) }
  const t = Date.parse(`${date}T${time}:00Z`)
  return isNaN(t) ? null : Math.round(t / 60000)
}

export async function autoAssignOverdue(onlyIds?: string[]): Promise<{ approved: number; assigned: number; failed: number; to: string; split?: Record<string, number> }> {
  const out: { approved: number; assigned: number; failed: number; to: string; split: Record<string, number> } = { approved: 0, assigned: 0, failed: 0, to: AUTO_ASSIGN_TO_NAME, split: {} }
  const { data: us } = await supabaseAdmin.from('users').select('id, name, blocked').eq('role', 'sales').in('name', [AUTO_ASSIGN_TO_NAME, AUTO_ASSIGN_SECOND_NAME])
  const boss = (us || []).find(u => u.name === AUTO_ASSIGN_TO_NAME)
  if (!boss?.id) return out
  const second = (us || []).find(u => u.name === AUTO_ASSIGN_SECOND_NAME && !(u as any).blocked)
  const people = second ? [boss, second] : [boss]
  if (second) out.to = `${boss.name}·${second.name}`

  const queued = new Set((await loadQueue()).map(i => i.prospect_id))   // 이미 예약 배정된 건은 예약 시각에 들어간다
  // 대표 지시 2026-12-21: 반려(보완하면 인정) 건은 대표가 확인 못 해도 마감 시각이 지나면 승인 처리해 배정한다. 부결·심사 대기는 그대로 둔다.
  {
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
    const { data: ret } = await supabaseAdmin.from('dig_prospects').select('id, created_at, recording_analysis, ceo_comment').eq('status', 'rejected').is('customer_id', null).gte('created_at', since)
    for (const p of ret || []) {
      const ra: any = p.recording_analysis || {}
      if (ra?.review?.result !== 'return' || autoDeadline(p.created_at) > Date.now()) continue
      if (onlyIds?.length && !onlyIds.includes(p.id)) continue
      const { data: ok } = await supabaseAdmin.from('dig_prospects').update({ status: 'approved', approved_at: new Date().toISOString(), ceo_comment: ((p.ceo_comment || '') + ' [자동 승인: 반려 건 다음날 배정]').trim(), recording_analysis: { ...ra, auto_approved_from_return: new Date().toISOString() } }).eq('id', p.id).eq('status', 'rejected').select('id').maybeSingle()
      if (ok) out.approved++
    }
  }
  let q = supabaseAdmin.from('dig_prospects').select('id, status, created_at, preferred_call_time').eq('status', 'approved').is('customer_id', null)
  if (onlyIds?.length) q = q.in('id', onlyIds)
  const { data: rows } = await q
  const now = Date.now()
  const due = (rows || []).filter(p => !queued.has(p.id) && autoDeadline(p.created_at) <= now)
    .sort((a, b) => (callMinutes(a.preferred_call_time) ?? 9e12) - (callMinutes(b.preferred_call_time) ?? 9e12))
  if (!due.length) return out

  // 각자 이미 잡혀 있는 재통화 일정 (오늘 이후) — 새로 들어올 건과 겹치면 피한다
  const busy: Record<string, number[]> = {}
  for (const u of people) busy[u.id] = []
  if (people.length > 1) {
    const today = new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10)
    const { data: cs } = await supabaseAdmin.from('customers').select('owner_id, details').in('owner_id', people.map(u => u.id)).gte('details->>follow_up_date', today).limit(3000)
    for (const c of cs || []) {
      const d: any = c.details || {}
      const m = callMinutes(d.follow_up_date && d.follow_up_time ? `${d.follow_up_date}T${String(d.follow_up_time).slice(0, 5)}` : '')
      if (m != null && busy[c.owner_id]) busy[c.owner_id].push(m)
    }
  }
  // 반반 (홀수면 첫째=손제후가 더)
  const quota: Record<string, number> = {}, got: Record<string, number> = {}
  people.forEach((u, i) => { quota[u.id] = i === 0 ? Math.ceil(due.length / people.length) : Math.floor(due.length / people.length); got[u.id] = 0 })
  if (people.length === 1) quota[boss.id] = due.length

  for (const p of due) {
    const m = callMinutes(p.preferred_call_time)
    const clash = (uid: string) => (m == null ? 0 : busy[uid].filter(x => Math.abs(x - m) < OVERLAP_MIN).length)
    const open = people.filter(u => got[u.id] < quota[u.id])
    const pick = (open.length ? open : people).slice().sort((a, b) => clash(a.id) - clash(b.id) || got[a.id] - got[b.id] || (a === boss ? -1 : 1))[0]
    const r = await assignProspect(p.id, pick.id, pick.name, { name: '자동배정', role: 'system' })
    if (r.ok) { out.assigned++; got[pick.id]++; if (m != null) busy[pick.id].push(m); out.split[pick.name] = (out.split[pick.name] || 0) + 1 } else out.failed++
  }
  return out
}
