import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { releaseDue, loadQueue } from '@/lib/digAssign'
import { analyzeRecordingUrl } from '@/lib/recordingAnalysis'
import { judgeProspect, reviewComment, reviewOpinion, AUTO_JUDGE, isReviewable, mergeAnalyses } from '@/lib/digReview'
import { playableUrl } from '@/lib/recordingConvert'
import { findPhoneMatches } from '@/lib/phoneDup'

export const maxDuration = 120   // 접수 때 서버가 AI 분석을 다시 돌릴 수 있다

// GET: 목록 조회
// - dig: 본인 것만
// - ceo: 전체 (status 필터 가능)
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })

  const user = session.user as any
  if (user.role !== 'dig' && user.role !== 'ceo' && user.role !== 'sales') {
    return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  }

  try { await releaseDue() } catch {}

  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status') // pending | approved | rejected | assigned | all

  let query = supabaseAdmin
    .from('dig_prospects')
    .select('*')
    .order('created_at', { ascending: false })

  if (user.role === 'dig') {
    query = query.eq('dig_user_id', user.id)
  } else if (user.role === 'sales') {
    // 영업팀: 본인에게 배정된 건만
    query = query.eq('assigned_to', user.id).eq('status', 'assigned')
  }

  if (user.role !== 'sales' && status && status !== 'all') {
    query = query.eq('status', status)
  } else if (!(user.role === 'dig' && searchParams.get('include_canceled') === '1')) {
    // 대표가 삭제한 취소건은 발굴팀 화면에서만 따로 조회한다
    query = query.neq('status', 'canceled')
  }

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const queue = user.role === 'ceo' ? await loadQueue().catch(() => []) : []
  return NextResponse.json({ prospects: data || [], queue })
}

// POST: 신규 가망 등록 (dig 팀만)
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })

  const user = session.user as any
  if (user.role !== 'dig') {
    return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  }

  const body = await req.json()
  const {
    company, ceo_name, phone, phone_010,
    business_age, annual_revenue, industry,
    has_delinquency, credit_score, required_fund, preferred_call_time,
    urgent_assign,
    checklist, memo,
    recording_url: rawRecordingUrl, recording_filename, recording_analysis: rawAnalysis, recordings: rawRecordings, call_note,
  } = body
  // 안전장치: 번호 중복검색을 건너뛰었거나(임시저장 복원 등) 예전 화면에서 들어와도, 이미 DB에 있는 번호는 접수하지 않는다
  if (phone_010) {
    const dup = await findPhoneMatches(String(phone_010))
    if (dup.length) {
      return NextResponse.json({ error: `이미 DB에 있는 번호입니다 (${dup[0].company || dup[0].ceo_name || '기존 업체'}) — 중복으로 접수할 수 없습니다`, matches: dup.slice(0, 5) }, { status: 409 })
    }
  }
  // 안전장치: 화면에서 변환이 안 된 채 넘어온 wav(재생 불가 형식)는 접수 때 서버가 mp3 로 바꿔 저장
  const recording_url = await playableUrl(rawRecordingUrl, 'dig-prospects:submit')
  const recordings = Array.isArray(rawRecordings)
    ? await Promise.all(rawRecordings.map(async (r: any) => ({ ...r, url: await playableUrl(r?.url, 'dig-prospects:submit') })))
    : rawRecordings
  // 통화가 2~3번 나뉜 경우: 첫 녹취는 기존 칸에, 전체 목록은 분석 결과 안에 함께 보관
  let recording_analysis = Array.isArray(recordings) && recordings.length > 1
    ? { ...(rawAnalysis || {}), recordings: recordings.map((r: any) => ({ url: r.url, name: r.name })) }
    : rawAnalysis
  // 분석이 비었거나 예전 기준(v1)으로 넘어온 경우 서버가 녹취를 직접 다시 분석한다
  if (!isReviewable(recording_analysis) && recording_url) {
    const urls = Array.isArray(recordings) && recordings.length > 1 ? recordings.map((r: any) => ({ url: r.url, name: r.name })) : [{ url: recording_url, name: recording_filename }]
    const redone: any[] = []
    for (const r of urls) redone.push(await analyzeRecordingUrl(r.url, r.name))
    // 하나라도 분석에 실패하면 거절·위반을 놓칠 수 있으므로 자동 판정하지 않는다
    const merged = redone.every(Boolean) ? mergeAnalyses(redone) : null
    if (merged) recording_analysis = { ...(recording_analysis || {}), ...merged }
  }

  if (!phone_010) {
    return NextResponse.json({ error: '010 번호는 필수입니다' }, { status: 400 })
  }
  // 체납이 있으면 말소 가능한 건만 접수 (화면을 새로고침하지 않은 예전 화면에서 들어오는 건도 막는다)
  if (has_delinquency && body.delinquency_clearable !== true) {
    return NextResponse.json({ error: '체납이 있는 건은 말소 가능 확인 후에만 접수할 수 있습니다 (화면을 새로고침해 주세요)' }, { status: 400 })
  }

  // 판정: 모두 해당되면 승인 / 애매하면 반려 / 규칙 위반이면 부결 (lib/digReview). 분석을 못 했을 때만 대표 확인(pending)
  const callDate = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  let autoStatus = 'pending'
  let autoComment: string | null = 'AI 분석을 하지 못했습니다 — 대표가 녹취를 직접 듣고 판단합니다'
  if (isReviewable(recording_analysis)) {
    const review = judgeProspect(recording_analysis, callDate, `${company || ''} ${industry || ''}`, user.id)
    if (AUTO_JUDGE) {
      autoStatus = review.result === 'approved' ? 'approved' : 'rejected'
      autoComment = reviewComment(review)
      recording_analysis = { ...recording_analysis, review }
    } else {
      autoComment = reviewOpinion(review)
      recording_analysis = { ...recording_analysis, review_preview: review }
    }
  }

  const { data, error } = await supabaseAdmin
    .from('dig_prospects')
    .insert({
      dig_user_id: user.id,
      dig_user_name: user.name,
      company, ceo_name, phone, phone_010,
      business_age, annual_revenue, industry,
      has_delinquency: !!has_delinquency,
      credit_score, required_fund, preferred_call_time,
      urgent_assign: !!urgent_assign,
      checklist: checklist || {},
      memo,
      recording_url, recording_filename,
      recording_analysis: (call_note && String(call_note).trim())
        ? { ...(recording_analysis || {}), dig_note: String(call_note).trim() }
        : (recording_analysis || null),
      status: autoStatus,
      ceo_comment: autoComment,
      ...(autoStatus === 'approved' ? { approved_at: new Date().toISOString() } : {}),
      call_date: new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10),
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ prospect: data, auto_approved: autoStatus === 'approved', review: AUTO_JUDGE ? recording_analysis?.review || null : null })
}
