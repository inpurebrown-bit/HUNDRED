import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { markConsultingSent } from '@/lib/consultingSent'
import { AGENT_KIND_KEYS, AUTO_COMMENTS, SCRIPT_KINDS, VERSIONED_KINDS, ADMIN_DELIVER_KINDS } from '@/lib/agentKinds'
import { contentLevel } from '@/lib/contentLevel'

// 주황이 작업 대기열 — 관리팀 인콜카드의 '주황이 지시' 탭이 사용 (관리팀·대표만)
//  카톡방 이름은 받지 않는다. 주황이가 대표 이름·사업체명으로 방을 찾아 내용을 확인하고 고른다.
//  CRM 에서 누른 요청은 확인창을 거친 것이라 auto_send: 만들면 승인 없이 바로 보낸다.
export const AGENT_KINDS = AGENT_KIND_KEYS
const ACTIVE = ['requested', 'drafting', 'draft_ready', 'approved', 'sending']

async function guard() {
  const session = await getServerSession(authOptions)
  if (!session) return { err: NextResponse.json({ error: '인증 필요' }, { status: 401 }) }
  const user = session.user as any
  if (!['ops', 'ceo'].includes(user.role)) return { err: NextResponse.json({ error: '권한 없음' }, { status: 403 }) }
  return { user }
}
const noTable = (m?: string) => /agent_jobs|does not exist|schema cache/i.test(m || '')
const TABLE_HINT = 'agent_jobs 테이블이 아직 없습니다. scripts/create-agent-jobs.sql 을 Supabase SQL Editor에서 한 번 실행해 주세요.'

// GET ?case_id=… : 그 업체의 최근 작업 목록
export async function GET(req: NextRequest) {
  const g = await guard(); if (g.err) return g.err
  const caseId = new URL(req.url).searchParams.get('case_id')
  if (!caseId) return NextResponse.json({ error: 'case_id 필요' }, { status: 400 })
  const { data, error } = await supabaseAdmin.from('agent_jobs')
    .select('id, kind, status, room, requested_by, error, draft, created_at, updated_at')
    .eq('case_id', caseId).order('created_at', { ascending: false }).limit(60)
  if (error) return NextResponse.json({ error: noTable(error.message) ? TABLE_HINT : error.message, needSetup: noTable(error.message) }, { status: 500 })
  return NextResponse.json({ jobs: data || [] })
}

// POST { kind | kinds[], case_id, company } : 작성·발송 요청 등록 (확인창을 거친 요청 → 바로 보냄)
export async function POST(req: NextRequest) {
  const g = await guard(); if (g.err) return g.err
  const body = await req.json().catch(() => ({}))
  const kinds: string[] = Array.isArray(body.kinds) ? body.kinds : body.kind ? [body.kind] : []
  const { case_id, company } = body
  // 고객 방에 말만 보내기 (kind 'msg') — 입력한 글을 주황이가 그 업체 카톡방에 그대로 올린다
  if (body.kind === 'msg') {
    const text = String(body.text || '').replace(/\r/g, '').trim()
    if (!case_id) return NextResponse.json({ error: 'case_id 필요' }, { status: 400 })
    if (!text) return NextResponse.json({ error: '보낼 말을 입력하세요' }, { status: 400 })
    if (text.length > 1000) return NextResponse.json({ error: '1,000자까지 보낼 수 있습니다' }, { status: 400 })
    const same = await supabaseAdmin.from('agent_jobs').select('draft').eq('case_id', case_id).eq('kind', 'msg').in('status', ACTIVE)
    if (same.error) return NextResponse.json({ error: same.error.message }, { status: 500 })
    if ((same.data || []).some((r: any) => r.draft?.comment === text)) return NextResponse.json({ error: '같은 말이 이미 전송 대기 중입니다' }, { status: 409 })
    const { data, error } = await supabaseAdmin.from('agent_jobs')
      .insert({ kind: 'msg', case_id, company: company || '', room: '', requested_by: g.user.name || '', draft: { auto_send: true, source: 'crm_msg', comment: text } })
      .select('id, kind, status, created_at')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ jobs: data }, { status: 201 })
  }
  // mode 'draft' = 만들기만(작성 완료까지) — 전송은 CRM 의 '전송' 버튼(승인)으로 따로. 기본은 만들어서 바로 보냄.
  // 기관 스크립트는 주황이가 고객 방에 보내지 않는다 — 관리팀이 PPT 를 받아 고친 뒤 직접 올린다
  const autoSend = body.mode !== 'draft' && !kinds.some(k => SCRIPT_KINDS.includes(k))
  if (!case_id) return NextResponse.json({ error: 'case_id 필요' }, { status: 400 })
  if (!kinds.length || kinds.some(k => !AGENT_KINDS.includes(k))) return NextResponse.json({ error: '알 수 없는 작업 종류' }, { status: 400 })

  // 기관 스크립트: 작성 완료(확인 대기) 요청이 남아 있으면 정리하고 새로 만든다 — 주황이가 '이미 진행 중'으로 거절하는 것을 막는다
  const scriptKinds = kinds.filter(k => SCRIPT_KINDS.includes(k))
  if (scriptKinds.length) await supabaseAdmin.from('agent_jobs').update({ status: 'canceled', updated_at: new Date().toISOString() }).eq('case_id', case_id).in('kind', scriptKinds).eq('status', 'draft_ready')
  // 사업장 고르기(여러 사업장 업체): { id, name } — id 'all' 은 전체 합산
  const biz = body.biz && body.biz.id ? { id: String(body.biz.id).slice(0, 40), name: String(body.biz.name || '').slice(0, 60) } : null
  const dup = await supabaseAdmin.from('agent_jobs').select('kind').eq('case_id', case_id).in('kind', kinds).in('status', ACTIVE)
  if (dup.error) return NextResponse.json({ error: noTable(dup.error.message) ? TABLE_HINT : dup.error.message, needSetup: noTable(dup.error.message) }, { status: 500 })
  const busy = new Set((dup.data || []).map(r => r.kind))
  // '직접 보냄' 체크된 자료는 주황이가 만들지도 보내지도 않는다
  const manual = await supabaseAdmin.from('agent_jobs').select('kind, draft').eq('case_id', case_id).in('kind', kinds).eq('status', 'sent')
  if (manual.error) return NextResponse.json({ error: manual.error.message }, { status: 500 })
  for (const r of manual.data || []) if ((r.draft as any)?.manual) busy.add(r.kind)
  const todo = kinds.filter(k => !busy.has(k))
  if (!todo.length) return NextResponse.json({ error: '이미 진행 중이거나 직접 보냄으로 체크된 자료입니다' }, { status: 409 })

  // 연간 계획 및 자문 · 경영현황 종합 진단: 내용이 적은 업체(lite) / 많은 업체(rich) 버전 — 사람이 고른 값이 우선, 없으면 CRM 이 자동 판별
  let auto: ReturnType<typeof contentLevel> | null = null
  if (todo.some(k => VERSIONED_KINDS.includes(k))) {
    const oc = await supabaseAdmin.from('ops_cases').select('details, customer_id').eq('id', case_id).single()
    const cu = oc.data?.customer_id ? (await supabaseAdmin.from('customers').select('details').eq('id', oc.data.customer_id).single()).data : null
    auto = contentLevel(oc.data?.details || {}, cu)
  }
  const pickVer = (k: string) => { const v = body.versions?.[k]; return v === 'lite' || v === 'rich' ? v : '' }
  const rows = todo.map(kind => ({ kind, case_id, company: company || '', room: '', requested_by: g.user.name || '', draft: { auto_send: ADMIN_DELIVER_KINDS.includes(kind) ? false : autoSend, ...(ADMIN_DELIVER_KINDS.includes(kind) ? { deliver: 'admin' } : {}), source: 'crm', ...(biz ? { biz } : {}), ...(AUTO_COMMENTS[kind] ? { comment: AUTO_COMMENTS[kind] } : {}), ...(VERSIONED_KINDS.includes(kind) && auto ? { version: pickVer(kind) || auto.level, version_by: pickVer(kind) ? '직원 선택' : '자동 판별', version_reason: pickVer(kind) ? '' : auto.reasons.join(', ') + ' (점수 ' + auto.score + ')' } : {}) } }))
  const { data, error } = await supabaseAdmin.from('agent_jobs').insert(rows).select('id, kind, status, created_at')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ jobs: data, skipped: kinds.filter(k => busy.has(k)) }, { status: 201 })
}

// PATCH { id, action: 'cancel' | 'approve' } : 취소 / 검토 후 승인(자동 발송이 아닌 옛 요청용)
export async function PATCH(req: NextRequest) {
  const g = await guard(); if (g.err) return g.err
  const req_body = await req.json()
  const { id, action, case_id, kind, company, on } = req_body
  const body_path = (b: any) => b?.path
  // 직접 보냄 체크·해제: 담당자가 직접 보낸 자료는 '보냄' 기록을 남겨 자동 발송·재발송을 막는다
  if (action === 'manual') {
    if (!case_id || !AGENT_KINDS.includes(kind)) return NextResponse.json({ error: '잘못된 요청' }, { status: 400 })
    const { data: rows, error: e0 } = await supabaseAdmin.from('agent_jobs').select('id, status, draft').eq('case_id', case_id).eq('kind', kind)
    if (e0) return NextResponse.json({ error: e0.message }, { status: 500 })
    const mine = (rows || []).filter((r: any) => r.draft?.manual)
    const at = new Date().toISOString()
    let r: { error: { message: string } | null } = { error: null }
    if (on) {
      const active = (rows || []).filter((x: any) => ACTIVE.includes(x.status)).map(x => x.id)
      if (active.length) r = await supabaseAdmin.from('agent_jobs').update({ status: 'canceled', updated_at: at }).in('id', active)
      if (!r.error && !mine.length) r = await supabaseAdmin.from('agent_jobs').insert({ kind, case_id, company: company || '', room: '직접 전송', status: 'sent', requested_by: g.user.name || '', draft: { manual: true, source: 'manual', auto_send: false }, updated_at: at })
    } else if (mine.length) {
      r = await supabaseAdmin.from('agent_jobs').delete().in('id', mine.map(x => x.id))
    }
    if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 })
    if (on) await markConsultingSent(case_id, kind)
    return NextResponse.json({ ok: true })
  }
  // 만들어진 자료 삭제 { action:'delete_docs', case_id, kind? | path? | paths? } — 파일·목록을 지우고, 끝난(중지·실패·작성 완료) 요청 기록도 치운다. 작성 중이면 먼저 중지해야 한다.
  if (action === 'delete_docs') {
    const paths: string[] = Array.isArray(req_body.paths) ? req_body.paths : req_body.path ? [req_body.path] : []
    if (!case_id || (!kind && !paths.length)) return NextResponse.json({ error: '잘못된 요청' }, { status: 400 })
    const { data: row, error: e1 } = await supabaseAdmin.from('ops_cases').select('details').eq('id', case_id).single()
    if (e1 || !row) return NextResponse.json({ error: e1?.message || '업체를 찾을 수 없습니다' }, { status: 404 })
    const det: any = row.details || {}
    const docs: any[] = Array.isArray(det.agent_docs) ? det.agent_docs : []
    const gone = docs.filter(o => (paths.length ? paths.includes(o.path) : o.kind === kind))
    const keep = docs.filter(o => !gone.includes(o))
    const kinds = Array.from(new Set(kind ? [kind] : gone.map(o => o.kind))).filter(Boolean)
    if (kinds.length) {
      const live = await supabaseAdmin.from('agent_jobs').select('id').eq('case_id', case_id).in('kind', kinds).in('status', ['requested', 'drafting', 'approved', 'sending'])
      if ((live.data || []).length) return NextResponse.json({ error: '작성·전송 중인 작업이 있습니다. 먼저 중지해 주세요' }, { status: 409 })
    }
    if (gone.length) {
      const rm = await supabaseAdmin.storage.from('consulting-docs').remove(gone.map(o => o.path).filter(Boolean))
      if (rm.error) return NextResponse.json({ error: rm.error.message }, { status: 500 })
      const up = await supabaseAdmin.from('ops_cases').update({ details: { ...det, agent_docs: keep } }).eq('id', case_id)
      if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 })
    }
    // 보냄 완료 기록(sent)은 남긴다 — 자동 발송·재발송 판단에 쓰인다. 같은 종류 자료가 더 남아 있으면 요청 기록도 그대로 둔다
    for (const k of kinds) { if (!keep.some(o => o.kind === k)) await supabaseAdmin.from('agent_jobs').delete().eq('case_id', case_id).eq('kind', k).in('status', ['canceled', 'failed', 'draft_ready']) }
    return NextResponse.json({ ok: true, docs: keep, removed: gone.length })
  }
  if (!id || !['cancel', 'approve'].includes(action)) return NextResponse.json({ error: '잘못된 요청' }, { status: 400 })
  const { data: job } = await supabaseAdmin.from('agent_jobs').select('status, kind').eq('id', id).single()
  const adminKind = !!job && ADMIN_DELIVER_KINDS.includes((job as any).kind)
  if (!job) return NextResponse.json({ error: '작업 없음' }, { status: 404 })
  if (action === 'cancel') {
    if (!['requested', 'drafting', 'draft_ready', 'approved', 'sending'].includes(job.status)) return NextResponse.json({ error: '이미 끝난 작업입니다' }, { status: 409 })
  } else if (job.status !== 'draft_ready' && !(adminKind && job.status === 'posted')) {
    return NextResponse.json({ error: '작성 완료 상태에서만 전송할 수 있습니다' }, { status: 409 })
  }
  // 2026-12-21 막음: 주황이 PC 규칙은 'approved = 고객방에 보내기' 라서, 관리팀방 올리기가 고객방 전송으로 나간 사고가 있었다. 주황이 쪽이 관리팀방 올리기를 알아듣게 고치기 전까지 막는다.
  if (action === 'approve' && adminKind) return NextResponse.json({ error: '관리팀방 올리기는 잠시 막아 두었습니다. 지금 누르면 주황이가 고객 방에 보낼 수 있습니다. 만들어진 자료를 내려받아 직접 전달해 주세요.' }, { status: 409 })
  const status = action === 'cancel' ? 'canceled' : 'approved'
  const { error } = await supabaseAdmin.from('agent_jobs').update({ status, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, status })
}
