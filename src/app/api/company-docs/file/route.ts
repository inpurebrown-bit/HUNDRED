import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { BUCKET } from '@/lib/docs/store'

// 보관함 파일을 "한글 파일명" 으로 열어 준다 — 저장소 주소로 바로 열면 저장·인쇄할 때 v7_1796043640508_0.pdf 같은 내부 이름이 나온다
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  if ((session.user as any).role !== 'ceo') return NextResponse.json({ error: '권한 없음' }, { status: 403 })

  const sp = req.nextUrl.searchParams
  const path = String(sp.get('path') || '')
  const name = String(sp.get('name') || '').replace(/[\r\n"\\/]/g, ' ').trim() || 'file'
  if (!path.startsWith('files/') || path.includes('..')) return NextResponse.json({ error: '잘못된 경로' }, { status: 400 })

  const { data, error } = await supabaseAdmin.storage.from(BUCKET).download(path)
  if (error || !data) return NextResponse.json({ error: error?.message || '파일을 찾을 수 없습니다' }, { status: 404 })

  const ext = (name.split('.').pop() || '').toLowerCase()
  const mime = ext === 'pdf' ? 'application/pdf' : 'application/octet-stream'
  const disp = ext === 'pdf' ? 'inline' : 'attachment'
  return new NextResponse(new Uint8Array(await data.arrayBuffer()), {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `${disp}; filename="file.${ext || 'bin'}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'private, no-store',
    },
  })
}
