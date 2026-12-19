import { NextRequest, NextResponse } from 'next/server'
import { agentGuard } from '@/lib/agentAuth'
import { supabaseAdmin } from '@/lib/supabase'

// 같은 내용의 알림은 12시간 안에 다시 보내지 않는다 (주황이가 같은 보고를 되풀이해 보내던 문제, 2026-12-19)
const REPEAT_MS = 12 * 60 * 60 * 1000
const norm = (t: string) => t.replace(/[\s0-9:·.,!?~\-]+/g, '').toLowerCase()

// 주황이 상태 알림 → 대표 휴대폰 푸시. 카톡이 죽어 있어도 알 수 있게 카톡이 아닌 경로로 보낸다 (대표 지시 2026-12-16).
// POST { title, body } — 받는 사람은 대표로 고정.
export async function POST(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  const b = await req.json().catch(() => ({}))
  const title = String(b.title || '').trim().slice(0, 80)
  const body = String(b.body || '').trim().slice(0, 300)
  if (!title || !body) return NextResponse.json({ error: 'title, body 필요' }, { status: 400 })
  const sig = norm(title + '|' + body)
  const { data: last } = await supabaseAdmin.from('settings').select('value').eq('key', 'agent_alert_last').maybeSingle()
  const prev: Record<string, number> = (last?.value as any) || {}
  const now = Date.now()
  if (prev[sig] && now - prev[sig] < REPEAT_MS) return NextResponse.json({ ok: true, skipped: 'duplicate' })
  const keep: Record<string, number> = {}
  for (const [k, v] of Object.entries(prev)) if (now - v < REPEAT_MS) keep[k] = v
  keep[sig] = now
  await supabaseAdmin.from('settings').upsert({ key: 'agent_alert_last', value: keep }, { onConflict: 'key' })
  const res = await fetch(new URL('/api/push/notify', req.url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-push-secret': process.env.NEXTAUTH_SECRET || '' },
    body: JSON.stringify({ title, body, url: '/', tag: 'agent-alert-' + Date.now(), target: 'ceo' }),
  })
  if (!res.ok) return NextResponse.json({ error: '푸시 발송 실패 ' + res.status }, { status: 502 })
  return NextResponse.json(await res.json())
}
