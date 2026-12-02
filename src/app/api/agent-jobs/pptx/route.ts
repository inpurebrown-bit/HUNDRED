import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { docFromPdf, buildScriptPptx } from '@/lib/scriptPptx'

// 기관 스크립트 PPT 받기 — 주황이가 만든 PDF 안의 문서 원본으로 고칠 수 있는 PPT 를 만들어 준다 (관리팀·대표만)
export const runtime = 'nodejs'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const user = session?.user as any
  if (!user || !['ops', 'ceo'].includes(user.role)) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const u = new URL(req.url)
  const path = u.searchParams.get('path') || '', caseId = u.searchParams.get('case_id') || ''
  if (!path || !caseId || !path.includes(caseId)) return NextResponse.json({ error: '잘못된 요청' }, { status: 400 })
  const dl = await supabaseAdmin.storage.from('consulting-docs').download(path)
  if (dl.error || !dl.data) return NextResponse.json({ error: '파일을 찾을 수 없습니다' }, { status: 404 })
  try {
    const doc = await docFromPdf(Buffer.from(await dl.data.arrayBuffer()))
    if (!doc) return NextResponse.json({ error: 'PPT 원본이 들어 있지 않은 옛 파일입니다. 만들기를 다시 눌러 주세요' }, { status: 422 })
    const buf = await buildScriptPptx(doc)
    const name = (u.searchParams.get('name') || 'script.pptx').replace(/[\/:*?"<>|]/g, '_')
    return new NextResponse(new Uint8Array(buf), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(name), 'Cache-Control': 'no-store' } })
  } catch (e: any) {
    return NextResponse.json({ error: 'PPT 만들기 실패: ' + String(e?.message || e).slice(0, 160) }, { status: 500 })
  }
}
