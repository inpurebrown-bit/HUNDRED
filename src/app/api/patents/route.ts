import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { baseName } from '@/lib/personName'
import { buildPatents } from '@/lib/proposal/generate'
import { nowKstIso } from '@/lib/activityLog'

export const runtime = 'nodejs'
export const maxDuration = 120

// 업체별 추천 특허 — customers.details.patent_ideas. 영업 제안서와 관리팀 카드가 같이 본다
const KEYS = ['company', 'business_type', 'real_work', 'years_in_business', 'employee_count', 'patent', 'revenue_2024', 'revenue_2025', 'revenue_2026', 'solution', 'required_funds', 'call_memo', 'result_memo', 'special_note', 'machine_docs', 'corp_type']

async function load(id0: string) {
  let id = id0
  if (id0.startsWith('case:')) {   // 관리팀 카드 → 연결된 영업 인콜카드 찾기
    const { data: oc } = await supabaseAdmin.from('ops_cases').select('customer_id, phone, customer_name').eq('id', id0.slice(5)).single()
    id = oc?.customer_id || ''
    if (!id && oc?.phone) {
      const p = String(oc.phone).replace(/[^0-9]/g, '')
      const r = await supabaseAdmin.from('customers').select('id').or(`phone.eq.${oc.phone},phone.eq.${p}`).limit(1)
      id = r.data?.[0]?.id || ''
    }
  }
  const session = await getServerSession(authOptions)
  if (!session) return { error: '로그인이 필요합니다', status: 401 as const }
  const me = session.user as any
  if (!['sales', 'ops', 'ceo'].includes(me.role)) return { error: '권한이 없습니다', status: 403 as const }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: '고객 카드가 필요합니다', status: 400 as const }
  const { data: c } = await supabaseAdmin.from('customers').select('id, owner_id, details, call_timeline, memo').eq('id', id).single()
  if (!c) return { error: '고객 카드가 없습니다', status: 404 as const }
  const d: any = c.details || {}
  const owner = baseName(d.sales_user_name)
  const mine = owner ? owner === baseName(me.name) : !!c.owner_id && (c.owner_id === me.id || c.owner_id === me.name)
  if (me.role === 'sales' && !mine) return { error: '담당 고객만 볼 수 있습니다', status: 403 as const }
  return { me, c, d }
}

export async function GET(req: NextRequest) {
  const r = await load(req.nextUrl.searchParams.get('customerId') || '')
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ patents: r.d.patent_ideas || null })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const r = await load(String(b.customerId || ''))
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  const { me, c, d } = r
  try {
    const incall: Record<string, any> = {}
    const filled = (v: any) => v !== undefined && v !== null && String(v).trim() !== ''
    for (const k of KEYS) if (filled(d[k])) incall[k] = d[k]
    incall.통화기록 = [...(c.call_timeline || [])].slice(-12).map((e: any) => e.content).filter(Boolean)
    if (c.memo) incall.메모 = c.memo
    // 관리팀이 적은 인콜일지·진행기록도 함께
    const { data: cases } = await supabaseAdmin.from('ops_cases').select('details, timeline').eq('customer_id', c.id)
    for (const oc of cases || []) {
      for (const [k, v] of Object.entries<any>(oc.details?.incall_journal || {})) if (KEYS.includes(k) && filled(v)) incall[k] = v
      incall.관리팀_진행기록 = (oc.timeline || []).slice(-15).map((e: any) => e.content).filter(Boolean)
    }
    const made = await buildPatents({ incall, summary: d.proposal?.summary, item: d.proposal?.data?.item })
    const patents = { ...made, savedAt: nowKstIso(), by: me.name || '' }
    // 만드는 동안 카드가 바뀌었을 수 있어 저장 직전에 다시 읽는다
    const { data: cur } = await supabaseAdmin.from('customers').select('details').eq('id', c.id).single()
    const det: any = cur?.details || {}
    const proposal = det.proposal ? { ...det.proposal, data: { ...det.proposal.data, patents: patents.list } } : undefined
    const { error } = await supabaseAdmin.from('customers').update({ details: { ...det, patent_ideas: patents, ...(proposal ? { proposal } : {}) } }).eq('id', c.id)
    if (error) throw new Error(error.message)
    return NextResponse.json({ patents })
  } catch (e: any) {
    console.error('patents', e?.message)
    return NextResponse.json({ error: '만들지 못했습니다. 잠시 후 다시 눌러 주세요.' }, { status: 500 })
  }
}
