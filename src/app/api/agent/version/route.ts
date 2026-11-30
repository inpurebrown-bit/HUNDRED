import { NextRequest, NextResponse } from 'next/server'
import { agentGuard } from '@/lib/agentAuth'

// 주황이·핑크 전용(읽기): 지금 서비스 중인 CRM 버전. 어제 아침에 본 version 과 다르면 밤사이 CRM 이 바뀐 것 →
// 관리자 톡방에 "새로고침 후 사용" 안내를 보낸다 (2026-11-30 대표 지시)
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  return NextResponse.json({
    version: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || '',
    changed: (process.env.VERCEL_GIT_COMMIT_MESSAGE || '').split('\n')[0],
  })
}
