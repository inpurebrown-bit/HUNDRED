import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { baseName } from '@/lib/personName'
import { mimeFromName } from '@/lib/recordingAnalysis'
import { buildProposal, buildPatents, summarizeRecording } from '@/lib/proposal/generate'
import { normalizeProposal } from '@/lib/proposal/types'
import { withLog, nowKstIso } from '@/lib/activityLog'

export const runtime = 'nodejs'
export const maxDuration = 300

// 영업 제안서: 녹취 올리기 → 정리(summarize) → 만들기(generate) → 고쳐 저장(save). 결과는 customers.details.proposal
const BUCKET = 'consulting-docs'
const AUDIO = ['mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac', 'mp4']
const INCALL_KEYS = ['company', 'region', 'business_type', 'real_work', 'years_in_business', 'founded_date', 'employee_count', 'insured_count', 'patent', 'revenue_2023', 'revenue_2024', 'revenue_2025', 'revenue_2026', 'annual_revenue', 'loan_kibo', 'loan_shinbo', 'loan_jaedan', 'loan_jinjong', 'loan_sojin', 'loan_other', 'loan_total', 'credit_kcb', 'credit_nice', 'tax_status', 'has_delinquency', 'assets', 'required_funds', 'solution', 'call_memo', 'result_memo', 'special_note', 'machine_docs', 'corp_type']

async function load(id: string) {
  const session = await getServerSession(authOptions)
  if (!session) return { error: '로그인이 필요합니다', status: 401 as const }
  const me = session.user as any
  if (!['sales', 'ceo'].includes(me.role)) return { error: '권한이 없습니다', status: 403 as const }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: '고객 카드가 필요합니다', status: 400 as const }
  const { data: c } = await supabaseAdmin.from('customers').select('id, name, owner_id, details, call_timeline, memo').eq('id', id).single()
  if (!c) return { error: '고객 카드가 없습니다', status: 404 as const }
  const d: any = c.details || {}
  const owner = baseName(d.sales_user_name)
  const mine = owner ? owner === baseName(me.name) : !!c.owner_id && (c.owner_id === me.id || c.owner_id === me.name)
  if (me.role === 'sales' && !mine) return { error: '담당 고객만 만들 수 있습니다', status: 403 as const }
  return { me, c, d }
}

export async function GET(req: NextRequest) {
  const r = await load(req.nextUrl.searchParams.get('customerId') || '')
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  const prof = (await supabaseAdmin.from('users').select('name, phone').eq('id', r.me.id).maybeSingle()).data as any
  return NextResponse.json({ proposal: r.d.proposal || null, manager: r.me.name || prof?.name || '', managerPhone: prof?.phone || '' })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const r = await load(String(b.customerId || ''))
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  const { me, c, d } = r
  const folder = `sales/${c.id}/`
  try {
    if (b.action === 'sign') {
      const ext = String(b.filename || '').split('.').pop()!.toLowerCase()
      if (!AUDIO.includes(ext)) return NextResponse.json({ error: '녹취 파일(m4a·mp3·wav·aac)만 올릴 수 있습니다' }, { status: 400 })
      await supabaseAdmin.storage.createBucket(BUCKET, { public: false }).catch(() => {})
      const path = `${folder}rec_${Date.now()}.${ext}`
      const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path)
      if (error) throw new Error(error.message)
      return NextResponse.json({ path, token: data.token })
    }

    if (b.action === 'summarize') {
      const path = String(b.path || '')
      if (!path.startsWith(`${folder}rec_`)) return NextResponse.json({ error: '파일 경로가 올바르지 않습니다' }, { status: 400 })
      const file = await supabaseAdmin.storage.from(BUCKET).download(path)
      if (!file.data) throw new Error('올린 녹취를 찾지 못했습니다')
      const summary = await summarizeRecording(Buffer.from(await file.data.arrayBuffer()), mimeFromName(path), path.split('/').pop()!)
      await supabaseAdmin.storage.from(BUCKET).remove([path])   // 녹취 원본은 정리 뒤 지운다
      return NextResponse.json({ summary })
    }

    if (b.action === 'generate') {
      const incall: Record<string, any> = {}
      for (const k of INCALL_KEYS) if (d[k] !== undefined && d[k] !== null && String(d[k]).trim() !== '') incall[k] = d[k]
      incall.통화기록 = [...(c.call_timeline || [])].slice(-12).map((e: any) => e.content).filter(Boolean)
      if (c.memo) incall.메모 = c.memo
      const company = String(d.company || c.name || '').trim()
      const data = await buildProposal({ incall, summary: b.summary || d.proposal?.summary, memo: String(b.memo || '').slice(0, 3000), company, ceo: String(c.name || ''), industry: String(d.business_type || d.industry || '') })
      // 특허 목록: 새로 만든 제안서 아이템에 맞춰 다시 뽑는다. 실패하면 있던 목록을 쓴다
      let patents = d.patent_ideas
      try {
        const p = await buildPatents({ incall, summary: b.summary || d.proposal?.summary, item: data.item })
        patents = { ...p, savedAt: nowKstIso(), by: me.name || '' }
      } catch (e: any) { console.error('patents', e?.message) }
      data.patents = patents?.list || []
      const fee = { prepay: Number(b.fee?.prepay) || 0, balance: Number(b.fee?.balance) || 0 }
      const proposal = { data, fee, summary: b.summary || d.proposal?.summary || null, savedAt: nowKstIso(), by: me.name || '' }
      await save(c.id, proposal, me, '제안서 생성', patents)
      return NextResponse.json({ proposal })
    }

    if (b.action === 'save') {
      if (!d.proposal) return NextResponse.json({ error: '저장할 제안서가 없습니다' }, { status: 400 })
      const data = normalizeProposal(b.data, d.proposal.data)
      data.company = String(b.data?.company || d.proposal.data.company).slice(0, 60)
      data.ceo = String(b.data?.ceo || d.proposal.data.ceo).slice(0, 30)
      const proposal = { ...d.proposal, data, fee: { prepay: Number(b.fee?.prepay) || 0, balance: Number(b.fee?.balance) || 0 }, savedAt: nowKstIso(), by: me.name || '' }
      await save(c.id, proposal, me, '제안서 수정')
      return NextResponse.json({ proposal })
    }
    return NextResponse.json({ error: '알 수 없는 요청' }, { status: 400 })
  } catch (e: any) {
    console.error('proposal', b.action, e?.message)
    return NextResponse.json({ error: '만들지 못했습니다: ' + String(e?.message || '').slice(0, 120) }, { status: 500 })
  }
}

// 만드는 동안 카드가 바뀌었을 수 있어 저장 직전에 다시 읽는다
async function save(id: string, proposal: any, me: any, action: string, patents?: any) {
  const { data } = await supabaseAdmin.from('customers').select('details').eq('id', id).single()
  const cur: any = data?.details || {}
  const next = { ...withLog(cur, cur, [{ at: nowKstIso(), by: me.name || '—', role: me.role, action }]), proposal, ...(patents ? { patent_ideas: patents } : {}) }
  const { error } = await supabaseAdmin.from('customers').update({ details: next }).eq('id', id)
  if (error) throw new Error(error.message)
}
