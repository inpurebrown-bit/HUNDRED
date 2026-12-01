import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { HANDOVER_KEYS, mergeDocs } from '@/lib/handoverDocs'

export const runtime = 'nodejs'
export const maxDuration = 60

// 사업자등록증·계약서 보관 (대표 지시 2026-12-01)
//  영업팀은 계약을 넘기기 전에 고객 카드(customers.details.handover_docs)에 올리고,
//  관리팀 카드가 있으면 바로 고객서류(ops_cases.details.consulting_docs)에도 들어간다.
//  사업자등록증은 올리는 즉시 글자를 읽어 상호·대표자·번호·주소를 돌려준다(계약서 칸 채우기용, 화면에서 고칠 수 있다).
const BUCKET = 'consulting-docs'
const MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite']
const MIME: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const ID = /^[0-9a-f-]{36}$/i

async function who() {
  const session = await getServerSession(authOptions)
  if (!session) return null
  const user = session.user as any
  return ['sales', 'ops', 'ceo'].includes(user.role) ? user : null
}

async function readCertificate(path: string) {
  const key = process.env.GEMINI_API_KEY
  if (!key) return null
  const file = await supabaseAdmin.storage.from(BUCKET).download(path)
  if (!file.data) return null
  const data = Buffer.from(await file.data.arrayBuffer()).toString('base64')
  const mimeType = MIME[path.split('.').pop() || ''] || 'application/pdf'
  const prompt = `첨부는 대한민국 사업자등록증(또는 사업자등록증명)입니다. 문서에 적힌 글자를 그대로 옮겨 JSON 으로만 답하세요.
{"is_certificate": true/false, "company": "상호(법인명)", "ceo": "대표자 성명", "bizNo": "000-00-00000", "address": "사업장 소재지", "corpNo": "법인등록번호", "openDate": "YYYY-MM-DD"}
읽을 수 없거나 문서에 없는 항목은 빈 문자열로 두고 추측하지 마세요. 주민등록번호는 적지 마세요.`
  const genAI = new GoogleGenerativeAI(key)
  for (const name of MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: name, generationConfig: { temperature: 0, responseMimeType: 'application/json' } })
      const r = await model.generateContent([{ inlineData: { data, mimeType } }, prompt])
      const j = JSON.parse(r.response.text())
      if (j.is_certificate === false) return { notCertificate: true }
      const s = (v: unknown) => String(v || '').trim().slice(0, 200)
      return { company: s(j.company), ceo: s(j.ceo), bizNo: s(j.bizNo), address: s(j.address), corpNo: s(j.corpNo), openDate: s(j.openDate) }
    } catch { /* 다음 모델 */ }
  }
  return null
}

export async function GET(req: NextRequest) {
  if (!(await who())) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const customerId = req.nextUrl.searchParams.get('customerId') || ''
  const opsCaseId = req.nextUrl.searchParams.get('opsCaseId') || ''
  let docs: Record<string, any[]> = {}, bizInfo: any = null
  if (ID.test(customerId)) {
    const { data } = await supabaseAdmin.from('customers').select('details').eq('id', customerId).single()
    const d: any = data?.details || {}
    docs = d.handover_docs || {}; bizInfo = d.biz_info || null
  }
  if (ID.test(opsCaseId)) {
    const { data } = await supabaseAdmin.from('ops_cases').select('details').eq('id', opsCaseId).single()
    const d: any = data?.details || {}
    for (const k of HANDOVER_KEYS) if (d.consulting_docs?.[k]?.files?.length) docs = { ...docs, [k]: d.consulting_docs[k].files }
    bizInfo = d.biz_info || bizInfo
  }
  return NextResponse.json({ docs, bizInfo })
}

export async function POST(req: NextRequest) {
  const user = await who()
  if (!user) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  const { action, docType, filename, path } = b
  const customerId = ID.test(b.customerId || '') ? b.customerId as string : ''
  const opsCaseId = ID.test(b.opsCaseId || '') ? b.opsCaseId as string : ''
  if (!HANDOVER_KEYS.includes(docType) || (!customerId && !opsCaseId)) return NextResponse.json({ error: '업체와 서류 종류가 필요합니다' }, { status: 400 })
  const folder = customerId ? `sales/${customerId}/` : `cases/${opsCaseId}/`

  if (action === 'sign') {
    const ext = String(filename || '').split('.').pop()!.toLowerCase()
    if (!MIME[ext]) return NextResponse.json({ error: 'PDF 또는 사진(JPG·PNG) 파일만 올릴 수 있습니다' }, { status: 400 })
    await supabaseAdmin.storage.createBucket(BUCKET, { public: false }).catch(() => {})
    const p = `${folder}${docType}_${Date.now()}.${ext}`
    const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(p)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ path: p, token: data.token })
  }

  if (action === 'remove') {
    // 영업팀이 넘기기 전에 잘못 올린 파일을 빼는 용도. 관리팀 고객서류에서 지우는 것은 고객서류 탭에서 한다
    if (!customerId) return NextResponse.json({ error: '고객서류 탭에서 지워 주세요' }, { status: 400 })
    const { data } = await supabaseAdmin.from('customers').select('details').eq('id', customerId).single()
    const d: any = data?.details || {}
    const list = (d.handover_docs?.[docType] || []).filter((f: any) => f.path !== path)
    const { error } = await supabaseAdmin.from('customers').update({ details: { ...d, handover_docs: { ...(d.handover_docs || {}), [docType]: list } } }).eq('id', customerId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (action !== 'register' || !String(path || '').startsWith(folder)) return NextResponse.json({ error: '잘못된 요청' }, { status: 400 })
  const bizId = opsCaseId && /^b[a-z0-9]{4,}$/.test(String(b.bizId || '')) ? String(b.bizId) : ''   // 추가 사업장 서류
  const entry = { path: String(path), fileName: String(filename || docType).slice(0, 120), by: user.name || '', at: new Date().toISOString(), ...(bizId ? { biz: bizId } : {}) }
  const read: any = docType === 'biz_reg' ? await readCertificate(entry.path) : null
  if (read?.notCertificate) return NextResponse.json({ error: '사업자등록증이 아닌 파일 같습니다. 파일을 확인해 주세요.' }, { status: 400 })
  const info = read && read.company ? read : null

  // 관리팀 카드: 지정한 카드, 또는 이 고객으로 이미 넘어간 카드
  const cases: any[] = []
  if (opsCaseId) cases.push(...((await supabaseAdmin.from('ops_cases').select('id, details').eq('id', opsCaseId)).data || []))
  else cases.push(...((await supabaseAdmin.from('ops_cases').select('id, details').eq('customer_id', customerId)).data || []))
  for (const c of cases) {
    const d: any = c.details || {}
    const { error } = await supabaseAdmin.from('ops_cases').update({ details: { ...d, ...mergeDocs(d, { [docType]: [entry] }, bizId ? null : info) } }).eq('id', c.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }

  if (customerId && !bizId) {
    const { data } = await supabaseAdmin.from('customers').select('details').eq('id', customerId).single()
    const d: any = data?.details || {}
    const next = { ...d, handover_docs: { ...(d.handover_docs || {}), [docType]: [...(d.handover_docs?.[docType] || []), entry] }, ...(info ? { biz_info: info } : {}) }
    const { error } = await supabaseAdmin.from('customers').update({ details: next }).eq('id', customerId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true, file: entry, bizInfo: info })
}
