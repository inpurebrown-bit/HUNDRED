import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { docFromPdf } from '@/lib/scriptPptx'
import { logScriptEdit } from '@/lib/scriptLessons'

// 기관 스크립트 내용 수정 — GET: PDF 에 실린 문서 원본을 돌려준다 / POST: 고친 내용으로 같은 디자인의 새 PDF 를 만들어 저장한다 (관리팀·대표만)
export const runtime = 'nodejs'
export const maxDuration = 90
const BUCKET = 'consulting-docs'
const SITE = 'https://ismweb.vercel.app'

async function guard() {
  const session = await getServerSession(authOptions)
  const user = session?.user as any
  if (!user || !['ops', 'ceo'].includes(user.role)) return null
  return user
}

export async function GET(req: NextRequest) {
  if (!(await guard())) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const u = new URL(req.url)
  const path = u.searchParams.get('path') || '', caseId = u.searchParams.get('case_id') || ''
  if (!path || !caseId || !path.includes(caseId)) return NextResponse.json({ error: '잘못된 요청' }, { status: 400 })
  const dl = await supabaseAdmin.storage.from(BUCKET).download(path)
  if (dl.error || !dl.data) return NextResponse.json({ error: '파일을 찾을 수 없습니다' }, { status: 404 })
  const doc = await docFromPdf(Buffer.from(await dl.data.arrayBuffer())).catch(() => null)
  if (!doc) return NextResponse.json({ error: '내용 수정 원본이 들어 있지 않은 옛 파일입니다. 만들기를 다시 눌러 주세요' }, { status: 422 })
  return NextResponse.json({ doc })
}

export async function POST(req: NextRequest) {
  if (!(await guard())) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  const { case_id: caseId, doc, kind, label, fileName } = body
  if (!caseId || !doc || !Array.isArray(doc.sections) || !kind) return NextResponse.json({ error: '잘못된 요청' }, { status: 400 })
  const r = await fetch(SITE + '/api/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-qw-user': 'hc-001' }, body: JSON.stringify({ doc }) })
  if (!r.ok || !/pdf/.test(r.headers.get('content-type') || '')) {
    const j = await r.json().catch(() => ({}))
    return NextResponse.json({ error: j.error || 'PDF 만들기 실패(' + r.status + ')' }, { status: 502 })
  }
  const buf = Buffer.from(await r.arrayBuffer())
  const path = `cases/${caseId}/${kind}_${Date.now()}.pdf`
  const up = await supabaseAdmin.storage.from(BUCKET).upload(path, buf, { contentType: 'application/pdf', upsert: true })
  if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 })
  const { data: row, error } = await supabaseAdmin.from('ops_cases').select('details').eq('id', caseId).single()
  if (error || !row) return NextResponse.json({ error: error?.message || '업체를 찾을 수 없습니다' }, { status: 404 })
  const det: any = row.details || {}
  const docs: any[] = Array.isArray(det.agent_docs) ? det.agent_docs : []
  // 무엇을 고쳤는지 기록해 다음 스크립트 작성에 반영한다 (12/10 대표 지시)
  try {
    const prev = docs.filter(x => x.kind === kind).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]
    const dl = prev ? await supabaseAdmin.storage.from(BUCKET).download(prev.path) : null
    const before = dl?.data ? await docFromPdf(Buffer.from(await dl.data.arrayBuffer())).catch(() => null) : null
    await logScriptEdit(kind, det.biz_name || '', before, doc)
  } catch { /* 기록 실패해도 저장은 계속 */ }
  docs.push({ kind, label: label || '', path, fileName: fileName || 'script.pdf', at: new Date().toISOString(), edited: true })
  const upd = await supabaseAdmin.from('ops_cases').update({ details: { ...det, agent_docs: docs } }).eq('id', caseId)
  if (upd.error) return NextResponse.json({ error: upd.error.message }, { status: 500 })
  return NextResponse.json({ ok: true, docs })
}
