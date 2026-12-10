import { NextRequest, NextResponse } from 'next/server'
import { SCRIPT_RULES, readEdits } from '@/lib/scriptLessons'

// 스크립트 작성 AI(quote-web) 전용: 고정 규칙 + 관리팀 최근 수정 예시 (같은 종류 우선)
//  GET ?kind=jaedan  헤더 x-lessons-token = AGENT_TOKEN
export async function GET(req: NextRequest) {
  const tok = req.headers.get('x-lessons-token') || ''
  if (!process.env.AGENT_TOKEN || tok !== process.env.AGENT_TOKEN) return NextResponse.json({ error: '권한 없음' }, { status: 401 })
  const kind = new URL(req.url).searchParams.get('kind') || ''
  const all = await readEdits()
  const pick = [...all.filter(e => e.kind === kind).slice(-6), ...all.filter(e => e.kind !== kind).slice(-3)]
  const edits = pick.map(e => ({ kind: e.kind, changes: (e.changes || []).slice(0, 12).map((c: any) => ({ where: c.k, before: String(c.before).slice(0, 220), after: String(c.after).slice(0, 220) })) }))
  return NextResponse.json({ rules: SCRIPT_RULES, edits })
}
