import { NextRequest, NextResponse } from 'next/server'
import { agentGuard } from '@/lib/agentAuth'
import { getStop } from '@/lib/agentStop'

// 주황이 전용: 비상 정지 여부. 켜져 있으면(stopped:true) 전송·작성·방 입력을 모두 멈추고 대기한다. 보내기 직전마다, 그리고 30초마다 확인한다.
export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  const s = await getStop()
  return NextResponse.json({ stopped: s.on, since: s.at || null, by: s.by || null })
}
