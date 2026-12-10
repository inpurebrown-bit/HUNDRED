import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { creditFromStored } from '@/lib/creditParse'

export const maxDuration = 60

// 고객서류 탭에 올린 PDF 가 채권자변동정보(크레딧포유)면 여신구분 값으로 읽어 돌려준다 (저장은 화면이 한 번에)
//  body { path, fileName, prev?, force? } → { report | null }
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  if (!['ops', 'ceo'].includes((session.user as any).role)) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const { path, fileName, prev, force } = await req.json().catch(() => ({}))
  if (!path || !String(path).startsWith('cases/')) return NextResponse.json({ error: 'path 필요' }, { status: 400 })
  try {
    return NextResponse.json({ report: await creditFromStored(String(path), String(fileName || ''), prev, !!force) })
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }) }
}
