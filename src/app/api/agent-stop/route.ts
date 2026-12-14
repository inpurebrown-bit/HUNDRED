import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { getStop, setStop } from '@/lib/agentStop'

export const dynamic = 'force-dynamic'

async function who() {
  const session = await getServerSession(authOptions)
  const u: any = session?.user
  if (!u || !['ops', 'ceo'].includes(u.role)) return null
  return u.name || u.role
}

// GET → 지금 비상 정지 상태인지
export async function GET() {
  if (!(await who())) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  return NextResponse.json(await getStop())
}

// POST { on: true|false } — 켜면 대기·작성·전송 중인 모든 작업을 취소하고, 검토 대기 작업은 자동 전송을 끈다
export async function POST(req: NextRequest) {
  const by = await who(); if (!by) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const { on } = await req.json().catch(() => ({}))
  const r = await setStop(!!on, by)
  if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 })
  let canceled = 0
  if (on) {
    const at = new Date().toISOString()
    const c = await supabaseAdmin.from('agent_jobs').update({ status: 'canceled', error: '비상 정지', updated_at: at })
      .in('status', ['requested', 'drafting', 'approved', 'sending']).not('case_id', 'in', '(cmd,cmd-hb,act)').select('id')
    canceled = c.data?.length || 0
    const { data: ready } = await supabaseAdmin.from('agent_jobs').select('id, draft').eq('status', 'draft_ready')
    for (const j of ready || []) if ((j as any).draft?.auto_send) await supabaseAdmin.from('agent_jobs').update({ draft: { ...(j as any).draft, auto_send: false }, updated_at: at }).eq('id', j.id)
  }
  return NextResponse.json({ ...(await getStop()), canceled })
}
