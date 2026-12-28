import { NextRequest, NextResponse } from 'next/server'
import { runAlarmTick } from '@/lib/alarmTick'

/** 외부 예약 서비스가 불러도 되는 입구 — 실제 일은 lib/alarmTick.ts (x-cron-secret 필요) */
export async function GET(req: NextRequest) {
  if (req.headers.get('x-cron-secret') !== process.env.NEXTAUTH_SECRET) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  return NextResponse.json(await runAlarmTick())
}
