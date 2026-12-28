import { NextRequest, NextResponse, after } from 'next/server'
import { runAlarmTick } from '@/lib/alarmTick'
import { supabaseAdmin } from '@/lib/supabase'
import { agentGuard } from '@/lib/agentAuth'
import { getStop } from '@/lib/agentStop'

// 주황이 전용: 작업 대기열 조회. GET /api/agent/jobs?status=requested (기본 requested)
export async function GET(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  after(() => runAlarmTick())   // 일정 알림 1분 점검 (주황이 확인 신호에 얹는다)
  if ((await getStop()).on) return NextResponse.json({ jobs: [], stopped: true, note: '비상 정지 중 — 아무것도 하지 말고 /api/agent/status 가 stopped:false 가 될 때까지 대기' })
  const status = new URL(req.url).searchParams.get('status') || 'requested'
  const { data, error } = await supabaseAdmin.from('agent_jobs')
    .select('id, kind, status, case_id, company, room, requested_by, created_at, updated_at')
    .eq('status', status).not('case_id', 'in', '(cmd,cmd-hb,act)').order('created_at', { ascending: true }).limit(50)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ jobs: data || [] })
}
