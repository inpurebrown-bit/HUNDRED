import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'

// 환불했던 업체의 재계약 (2026-12-24 대표 지시)
//  · 영업 매출: 새 계약 건을 고객 DB에 만든다 → 영업 급여·매출 화면이 평소 계약처럼 계산
//  · 관리 매출: 케이스의 입금 내역에 담당자 지정으로 넣는다
//  · 관리실장 총 매출 5%는 두 경우 모두 총 매출에 포함돼 자동 반영 (따로 더하지 않는다)
//  · 예전 환불 기록은 refund_history 로 옮겨 남긴다

const num = (v: any) => parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10) || 0
const won = (n: number) => n.toLocaleString('ko-KR')
const REFUNDED = ['환불', 'refunded']
// 새 계약 건으로 넘기지 않는 예전 계약의 돈·진행 기록
const DROP = /^(refund|extra_|cert_upsells|net_paid|activity_log|sub_status|inspection|as_|deposit|tax_invoice|my_revenue|payment_|vat_|contract_date|contract_fee|contract_draft|unpaid|fee_model)/

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  const user = session.user as any
  if (user.role !== 'ceo' && user.role !== 'ops') return NextResponse.json({ error: '권한이 없습니다' }, { status: 403 })

  const { id } = await context.params
  const b = await req.json()
  const type: 'sales' | 'ops' = b.type === 'ops' ? 'ops' : 'sales'
  const paid = num(b.paid)
  const total = Math.max(num(b.contract_fee), paid)
  const vat = b.vat_included !== false
  const date = String(b.date || '')
  if (!paid || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: '입금액과 입금일을 입력해 주세요' }, { status: 400 })

  const { data: person } = await supabaseAdmin.from('users').select('id, name, role').eq('id', b.user_id || '').maybeSingle()
  if (!person || person.role !== type) return NextResponse.json({ error: '매출 담당자를 선택해 주세요' }, { status: 400 })

  const { data: kase } = await supabaseAdmin.from('ops_cases').select('*').eq('id', id).single()
  if (!kase) return NextResponse.json({ error: '업체 없음' }, { status: 404 })
  if (!REFUNDED.includes(kase.stage)) return NextResponse.json({ error: '환불 처리된 업체만 재계약할 수 있습니다' }, { status: 409 })

  const { data: cust } = kase.customer_id
    ? await supabaseAdmin.from('customers').select('*').eq('id', kase.customer_id).maybeSingle()
    : { data: null as any }
  if (type === 'sales' && !cust) return NextResponse.json({ error: '연결된 고객 정보가 없어 영업 매출로 넣을 수 없습니다' }, { status: 409 })

  const supply = vat ? Math.round(paid / 1.1) : paid
  const d: Record<string, any> = { ...(kase.details || {}) }
  const company = d.company || cust?.details?.company || kase.customer_name || ''
  const now = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' })

  // 환불 직전 단계로 되돌린다
  const logs = [...(Array.isArray(kase.timeline) ? kase.timeline : []), ...(Array.isArray(d.activity_log) ? d.activity_log : [])]
  const back = logs
    .map((e: any) => String(e?.content || e?.detail || '').match(/([^\s:]+)\s*→\s*(?:환불|refunded|환불예정)\s*$/)?.[1])
    .filter((s): s is string => !!s && !/환불|refunded/.test(s))
    .pop() || '서류받는중'

  // 예전 환불 기록 보관
  const old: Record<string, any> = {}
  for (const k of Object.keys(d)) if (k.startsWith('refund_') && k !== 'refund_history') { old[k] = d[k]; delete d[k] }
  d.refund_history = [...(d.refund_history || []), old]
  d.recontracts = [...(d.recontracts || []), { date, paid, total, vat_included: vat, type, name: person.name, by: user.name, at: now }]
  d.contract_amount_vat = won(total)
  d.deposit_amount_vat = won(paid)
  d.unpaid_amount = total > paid ? won(total - paid) : ''
  if (type === 'ops') {
    d.payment_entries = [...(d.payment_entries || []), {
      id: `re_${Date.now()}`, date, fee_amount: String(supply), revenue_owner: person.name,
      tax_invoice_requested: vat, label: '재계약',
    }]
  }

  const timeline = [...(Array.isArray(kase.timeline) ? kase.timeline : []), {
    user: '자동기록', created_at: now,
    content: `재계약: 입금 ${won(paid)}원 · ${type === 'sales' ? '영업' : '관리'} 매출 ${person.name} (처리 ${user.name})`,
  }]

  // 영업 매출이면 새 계약 건 생성
  let newCustomerId: string | null = null
  if (type === 'sales') {
    const keep = Object.fromEntries(Object.entries(cust.details || {}).filter(([k]) => !DROP.test(k)))
    const { data: made, error } = await supabaseAdmin.from('customers').insert({
      owner_id: person.id, source: cust.source, source_type: cust.source_type, name: cust.name, phone: cust.phone,
      loan_history: cust.loan_history, memo: cust.memo, status: 'contracted',
      details: {
        ...keep, company, sales_user_name: person.name, contract_date: date,
        contract_fee: won(total), payment_amount: won(paid), vat_included: vat,
        vat_amount: won(paid - supply), my_revenue: won(supply), fee_model: 'v2',
        recontract_of: cust.id,
        activity_log: [{ at: now, by: user.name, role: user.role, action: '재계약 등록', detail: `담당 ${person.name}` }],
      },
    }).select('id').single()
    if (error || !made) return NextResponse.json({ error: error?.message || '계약 생성 실패' }, { status: 500 })
    newCustomerId = made.id
  }

  // 같은 요청이 두 번 들어와도 한 번만 되도록, 아직 환불 상태일 때만 되돌린다
  const { data: updated, error } = await supabaseAdmin.from('ops_cases')
    .update({ stage: back, is_refund: false, is_completed: false, details: d, timeline, ...(newCustomerId ? { customer_id: newCustomerId } : {}) })
    .eq('id', id).in('stage', REFUNDED).select('id')
  if (error || !updated?.length) {
    if (newCustomerId) await supabaseAdmin.from('customers').delete().eq('id', newCustomerId)
    return NextResponse.json({ error: error?.message || '이미 처리된 업체입니다' }, { status: 409 })
  }
  return NextResponse.json({ ok: true, stage: back, supply })
}
