import { NextResponse } from 'next/server'

// 지금 서비스 중인 CRM 버전 — 켜 둔 화면이 예전 버전인지 확인하는 데만 쓴다 (민감 정보 없음)
export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json(
    { version: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || 'local' },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
