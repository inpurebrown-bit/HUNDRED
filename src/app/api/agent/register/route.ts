import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { agentGuard } from '@/lib/agentAuth'
import { AGENT_KIND_KEYS, AGENT_KIND_LIST, CUSTOMER_DOC_TYPES } from '@/lib/agentKinds'
import { shrinkStored } from '@/lib/pdfShrink'
import { creditFromStored } from '@/lib/creditParse'
import { docFileName, repName } from '@/lib/docName'

export const maxDuration = 60

// 주황이 전용: 올린 파일을 CRM 에 등록한다.
//  body { case_id, path, file_name, kind: 'customer' | 'output', doc_type, job_id? }
//   customer : 고객이 카톡방에 올린 서류 → 고객서류 탭 분류(doc_type ∈ CUSTOMER_DOC_TYPES)에 추가 (이미 같은 파일명이 있으면 건너뜀)
//   output   : 주황이가 만든 결과물 → 주황이 지시 탭 결과물 목록(doc_type = 작업 종류 키)
export async function POST(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  const { case_id, path, file_name, kind, doc_type, job_id, biz_name } = await req.json().catch(() => ({}))
  if (!case_id || !path || !file_name || !kind || !doc_type) return NextResponse.json({ error: 'case_id, path, file_name, kind, doc_type 필요' }, { status: 400 })
  if (!String(path).startsWith(`cases/${case_id}/`)) return NextResponse.json({ error: 'path 가 올바르지 않습니다' }, { status: 400 })
  const { data: oc } = await supabaseAdmin.from('ops_cases').select('id, details, customer_name, customer_id').eq('id', case_id).single()
  if (!oc) return NextResponse.json({ error: '업체(관리팀 카드) 없음' }, { status: 404 })
  const d: any = { ...(oc.details || {}) }

  if (kind === 'customer') {
    // 사업자등록증을 올릴 때 읽은 상호를 함께 보내면 저장한다. 직원이 이미 적은 값은 덮지 않는다
    const readName = doc_type === 'biz_reg' ? String(biz_name || '').trim().slice(0, 60) : ''
    const fillName = !!readName && !d.biz_name
    if (fillName) d.biz_name = readName
    if (!(CUSTOMER_DOC_TYPES as readonly string[]).includes(doc_type)) return NextResponse.json({ error: `doc_type 은 ${CUSTOMER_DOC_TYPES.join(', ')} 중 하나` }, { status: 400 })
    const docs = { ...(d.consulting_docs || {}) }
    const cur = docs[doc_type] || {}
    const files = Array.isArray(cur.files) ? cur.files : (cur.path ? [{ path: cur.path, fileName: cur.fileName || '' }] : [])
    if (files.some((f: any) => f.fileName === file_name)) {
      if (fillName) await supabaseAdmin.from('ops_cases').update({ details: d }).eq('id', case_id)
      return NextResponse.json({ ok: true, skipped: '같은 이름의 파일이 이미 있습니다' })
    }
    // 큰 스캔본 PDF 는 문서 작성 AI 가 못 읽고 끊기므로 올라온 즉시 줄여서 같은 자리에 바꿔 둔다(원본은 orig/ 보관)
    try { await shrinkStored(String(path)) } catch { /* 줄이기 실패해도 등록은 계속 */ }
    docs[doc_type] = { ...cur, none: false, files: [...files, { path, fileName: file_name, by: '주황이' }] }
    d.consulting_docs = docs
    // 채권자변동정보(크레딧포유) PDF 면 여신구분에도 바로 풀어 넣는다 (12/10 대표 지시)
    try { const cr = await creditFromStored(String(path), String(file_name), d.credit_report); if (cr && (!d.credit_report?.reportDate || cr.reportDate >= d.credit_report.reportDate)) d.credit_report = cr } catch { /* 못 읽어도 등록은 계속 */ }
  } else if (kind === 'output') {
    if (!AGENT_KIND_KEYS.includes(doc_type)) return NextResponse.json({ error: '알 수 없는 작업 종류' }, { status: 400 })
    const list = Array.isArray(d.agent_docs) ? d.agent_docs : []
    // 파일 이름은 "자료명_대표자대표님.확장자" — 날짜·업체명을 넣지 않는다 (대표 지시 2026-12-01).
    // 대표자 이름은 서류(사업자등록증) → 인콜일지 → 고객 카드 순
    const lbl = AGENT_KIND_LIST.find(k => k.key === doc_type)?.label || doc_type
    const ext = (String(file_name).split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf'
    const cu = oc.customer_id ? (await supabaseAdmin.from('customers').select('name').eq('id', oc.customer_id).single()).data : null
    const niceFile = docFileName(lbl, repName(d.biz_info?.ceo, d.incall_journal?.representative, cu?.name), ext)
    list.push({ kind: doc_type, label: lbl, path, fileName: niceFile, job_id: job_id || null, at: new Date().toISOString() })
    d.agent_docs = list
  } else return NextResponse.json({ error: 'kind 는 customer 또는 output' }, { status: 400 })

  const { error } = await supabaseAdmin.from('ops_cases').update({ details: d }).eq('id', case_id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
