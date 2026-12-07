import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { assignProspect, queueAssign, cancelQueue } from '@/lib/digAssign'
import { analyzeRecordingUrl } from '@/lib/recordingAnalysis'
import { judgeProspect, reviewComment, reviewOpinion, AUTO_JUDGE, isReviewable } from '@/lib/digReview'

export const maxDuration = 120

// PATCH: 상태 변경 (ceo: 승인/거절/배정, dig: 분석 결과 업데이트)
export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })

  const { id } = await context.params
  const user = session.user as any
  const body = await req.json()
  const { action } = body

  if (action === 'clear_urgent') {
    if (user.role !== 'ceo') return NextResponse.json({ error: '권한 없음' }, { status: 403 })
    const { data: pr } = await supabaseAdmin.from('dig_prospects').update({ urgent_assign: false }).eq('id', id).select('customer_id').single()
    if (pr?.customer_id) {
      const { data: cu } = await supabaseAdmin.from('customers').select('details').eq('id', pr.customer_id).single()
      if (cu) await supabaseAdmin.from('customers').update({ details: { ...(cu.details || {}), urgent_assign: false } }).eq('id', pr.customer_id)
    }
    return NextResponse.json({ ok: true })
  }

  // 대표: 녹취 AI 분석이 비어 있는 건을 다시 분석 (상태·배정은 건드리지 않음)
  if (action === 'reanalyze') {
    if (user.role !== 'ceo') return NextResponse.json({ error: '권한 없음' }, { status: 403 })
    const { data: pr } = await supabaseAdmin.from('dig_prospects').select('recording_url, recording_filename, recording_analysis').eq('id', id).maybeSingle()
    if (!pr?.recording_url) return NextResponse.json({ error: '녹취 파일이 없습니다' }, { status: 400 })
    const a = await analyzeRecordingUrl(pr.recording_url, pr.recording_filename || undefined)
    if (!a) return NextResponse.json({ error: 'AI 분석이 계속 실패합니다. 잠시 후 다시 눌러주세요' }, { status: 502 })
    const old = pr.recording_analysis && typeof pr.recording_analysis === 'object' ? pr.recording_analysis : {}
    const { data, error } = await supabaseAdmin.from('dig_prospects').update({ recording_analysis: { ...old, ...a } }).eq('id', id).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ prospect: data })
  }

  // 대표: 심사 화면에서 접수 내용(직원이 잘못 입력한 값) 바로 수정
  if (action === 'edit') {
    if (user.role !== 'ceo') return NextResponse.json({ error: '권한 없음' }, { status: 403 })
    const f = (body.fields || {}) as Record<string, any>
    const allowed = ['company', 'ceo_name', 'phone', 'phone_010', 'business_age', 'annual_revenue', 'industry', 'credit_score', 'required_fund', 'memo', 'preferred_call_time']
    const patch: Record<string, any> = {}
    for (const k of allowed) if (f[k] !== undefined) patch[k] = typeof f[k] === 'string' ? f[k].trim() : f[k]
    if (f.has_delinquency !== undefined) patch.has_delinquency = !!f.has_delinquency
    if (Object.keys(patch).length === 0) return NextResponse.json({ error: '바꿀 내용이 없습니다' }, { status: 400 })
    const { data, error } = await supabaseAdmin.from('dig_prospects').update(patch).eq('id', id).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    // 이미 영업팀에 배정된 건이면 고객 카드에도 같이 반영
    if (data?.customer_id) {
      const { data: cu } = await supabaseAdmin.from('customers').select('details').eq('id', data.customer_id).single()
      if (cu) {
        const det: Record<string, any> = { ...(cu.details || {}) }
        if (patch.company !== undefined) det.company = patch.company
        if (patch.business_age !== undefined) { det.years_in_business = patch.business_age; det.business_age = patch.business_age }
        if (patch.annual_revenue !== undefined) { det.revenue_2026 = patch.annual_revenue; det.annual_revenue = patch.annual_revenue }
        if (patch.industry !== undefined) { det.business_type = patch.industry; det.industry = patch.industry }
        if (patch.credit_score !== undefined) det.credit_score = patch.credit_score
        if (patch.required_fund !== undefined) { det.required_funds = patch.required_fund; det.required_fund = patch.required_fund }
        if (patch.memo !== undefined || patch.has_delinquency !== undefined) {
          det.tax_delinquency = data.memo || (data.has_delinquency ? '있음' : '없음')
          det.has_delinquency = data.has_delinquency
        }
        const top: Record<string, any> = { details: det }
        if (patch.ceo_name !== undefined) top.name = patch.ceo_name
        if (patch.phone_010 !== undefined) top.phone = patch.phone_010
        await supabaseAdmin.from('customers').update(top).eq('id', data.customer_id)
      }
    }
    return NextResponse.json({ prospect: data })
  }

  if (action === 'cancel_queue') {
    if (user.role !== 'ceo') return NextResponse.json({ error: '권한 없음' }, { status: 403 })
    await cancelQueue(id)
    return NextResponse.json({ ok: true })
  }

  if (action === 'approve' || action === 'reject' || action === 'assign') {
    if (user.role !== 'ceo') return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  }

  if (action === 'set_analysis') {
    if (user.role !== 'dig' && user.role !== 'ceo') {
      return NextResponse.json({ error: '권한 없음' }, { status: 403 })
    }
  }

  let updateData: Record<string, any> = {}

  if (action === 'approve') {
    updateData = {
      status: 'approved',
      ceo_comment: body.ceo_comment || null,
      approved_at: new Date().toISOString(),
    }
  } else if (action === 'reject') {
    // 대표가 직접: 반려(재심사 가능) 또는 부결
    const result = body.review === 'reject' ? 'reject' : 'return'
    const reason = String(body.ceo_comment || '').trim()
    const { data: cur } = await supabaseAdmin.from('dig_prospects').select('recording_analysis').eq('id', id).maybeSingle()
    updateData = {
      status: 'rejected',
      ceo_comment: `[${result === 'reject' ? '부결' : '반려'}] ${reason}`,
      recording_analysis: { ...(cur?.recording_analysis || {}), review: { result, reasons: [reason], rule: '대표 판단' } },
    }
  } else if (action === 'assign') {
    // 즉시 배정(now) 또는 다음 영업일 아침 자동 배정 예약(schedule)
    const { assigned_to, assigned_to_name, mode } = body
    if (!assigned_to) return NextResponse.json({ error: '배정 대상 필요' }, { status: 400 })
    if (mode === 'schedule') {
      const at = await queueAssign([id], assigned_to, assigned_to_name || '', { name: user.name, role: user.role })
      return NextResponse.json({ queued: true, release_at: at })
    }
    const r = await assignProspect(id, assigned_to, assigned_to_name || '', { name: user.name, role: user.role })
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 })
    await cancelQueue(id)
    return NextResponse.json({ ok: true })
  } else if (action === 'set_analysis') {
    updateData = {
      recording_analysis: body.analysis,
    }
  } else if (action === 'resubmit') {
    if (user.role !== 'dig' && user.role !== 'ceo') {
      return NextResponse.json({ error: '권한 없음' }, { status: 403 })
    }
    const { data: existing } = await supabaseAdmin
      .from('dig_prospects')
      .select('status, dig_user_id, recording_url, recording_analysis, call_date')
      .eq('id', id)
      .single()
    if (!existing) return NextResponse.json({ error: '가망 없음' }, { status: 404 })
    if (existing.status !== 'rejected') {
      return NextResponse.json({ error: '부결된 가망만 재심사 가능합니다' }, { status: 400 })
    }
    if (user.role === 'dig' && existing.dig_user_id !== user.id) {
      return NextResponse.json({ error: '권한 없음' }, { status: 403 })
    }
    if (existing.recording_analysis?.review?.result === 'reject') {
      return NextResponse.json({ error: '부결(규칙 위반) 건은 재심사할 수 없습니다' }, { status: 400 })
    }
    if (!body.recording_url || body.recording_url === existing.recording_url) {
      return NextResponse.json({ error: '반려 사유를 보완한 새 녹취를 첨부해 주세요' }, { status: 400 })
    }
    let a: any = body.recording_analysis
    if (!isReviewable(a)) a = (await analyzeRecordingUrl(body.recording_url, body.recording_filename || undefined)) || a
    const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
    const judged = isReviewable(a) ? judgeProspect(a, today, '', existing.dig_user_id) : null
    const review = AUTO_JUDGE ? judged : null
    updateData = {
      status: !review ? 'pending' : review.result === 'approved' ? 'approved' : 'rejected',
      ceo_comment: review ? reviewComment(review) : judged ? reviewOpinion(judged) : '재심사 — AI 분석 실패, 대표 확인',
      recording_url: body.recording_url,
      recording_filename: body.recording_filename ?? null,
      recording_analysis: a ? { ...a, ...(review ? { review } : {}), ...(judged && !review ? { review_preview: judged } : {}), previous: existing.recording_analysis?.review || null } : null,
      ...(review?.result === 'approved' ? { approved_at: new Date().toISOString() } : {}),
    }
  } else {
    return NextResponse.json({ error: '알 수 없는 action' }, { status: 400 })
  }

  const { data, error } = await supabaseAdmin
    .from('dig_prospects')
    .update(updateData)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ prospect: data })
}

// DELETE: CEO는 모든 상태 삭제 가능, dig는 본인 것 pending만 취소 가능
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })

  const { id } = await context.params
  const user = session.user as any
  if (user.role !== 'dig' && user.role !== 'ceo') {
    return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  }

  // 대표 삭제 = 취소건으로 남긴다 (고객이 상담 취소 요청한 경우 발굴팀이 다시 확인할 수 있게). 이미 취소건이면 완전 삭제.
  if (user.role === 'ceo') {
    const { data: cur } = await supabaseAdmin.from('dig_prospects').select('status, recording_analysis').eq('id', id).maybeSingle()
    if (cur && cur.status !== 'canceled') {
      const ra = cur.recording_analysis && typeof cur.recording_analysis === 'object' ? cur.recording_analysis : {}
      const { error: ce } = await supabaseAdmin.from('dig_prospects')
        .update({ status: 'canceled', recording_analysis: { ...ra, canceled_at: new Date().toISOString(), prev_status: cur.status } })
        .eq('id', id)
      if (ce) return NextResponse.json({ error: ce.message }, { status: 500 })
      await cancelQueue(id).catch(() => {})
      return NextResponse.json({ success: true, canceled: true })
    }
  }

  let query = supabaseAdmin.from('dig_prospects').delete().eq('id', id)
  if (user.role === 'dig') {
    query = query.eq('dig_user_id', user.id).eq('status', 'pending') as typeof query
  }
  // CEO는 조건 없이 어떤 상태든 삭제 가능

  const { error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
