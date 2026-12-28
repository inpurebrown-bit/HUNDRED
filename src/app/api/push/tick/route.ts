import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { runAlarmTick, lastAlarmRun } from '@/lib/alarmTick'

export async function POST() {
  if (!(await getServerSession(authOptions))) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  return NextResponse.json(await runAlarmTick())
}

// 알림 점검 화면용: 서버가 마지막으로 점검한 시각, 내 계정에 등록된 기기 수
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  const user = session.user as any
  const { data } = await supabaseAdmin.from('push_subscriptions').select('endpoint').eq('user_id', user.id)
  return NextResponse.json({ lastRun: await lastAlarmRun(), devices: data?.length || 0 })
}
