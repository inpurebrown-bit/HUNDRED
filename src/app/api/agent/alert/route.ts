import { NextRequest, NextResponse } from 'next/server'
import { agentGuard } from '@/lib/agentAuth'

// 주황이 상태 알림 → 대표 휴대폰 푸시. 카톡이 죽어 있어도 알 수 있게 카톡이 아닌 경로로 보낸다 (대표 지시 2026-12-16).
// POST { title, body } — 받는 사람은 대표로 고정.
export async function POST(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  const b = await req.json().catch(() => ({}))
  const title = String(b.title || '').trim().slice(0, 80)
  const body = String(b.body || '').trim().slice(0, 300)
  if (!title || !body) return NextResponse.json({ error: 'title, body 필요' }, { status: 400 })
  const res = await fetch(new URL('/api/push/notify', req.url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-push-secret': process.env.NEXTAUTH_SECRET || '' },
    body: JSON.stringify({ title, body, url: '/', tag: 'agent-alert-' + Date.now(), target: 'ceo' }),
  })
  if (!res.ok) return NextResponse.json({ error: '푸시 발송 실패 ' + res.status }, { status: 502 })
  return NextResponse.json(await res.json())
}
