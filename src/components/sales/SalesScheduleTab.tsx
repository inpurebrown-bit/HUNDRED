'use client'

import Planner, { type AutoItem } from '@/components/shared/Planner'

// ISO datetime → "2026-09-14" + "14:30"
function parseIsoToDateAndTime(iso: string): { date: string; time: string } | null {
  if (!iso) return null
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return null
    const kst = d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' })
    const date = kst.slice(0, 10)
    const time = kst.slice(11, 16)
    return { date, time }
  } catch { return null }
}

// Google Calendar 이벤트 URL 생성
function makeGCalUrl(event: { preferredCallTime: string; company: string; ceoName?: string; phone?: string; memo?: string }): string {
  const isoStr = event.preferredCallTime
  const dt = parseIsoToDateAndTime(isoStr)
  if (!dt) return ''
  // Google Calendar는 UTC 기준 YYYYMMDDTHHmmssZ 포맷
  const start = new Date(isoStr)
  const end   = new Date(start.getTime() + 60 * 60 * 1000) // +1시간
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  const title = encodeURIComponent(`[발굴배정] ${event.company} ${event.ceoName ? '(' + event.ceoName + ')' : ''} 재통화`)
  const detail = encodeURIComponent(`연락처: ${event.phone || '-'}\n${event.memo || ''}`)
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${fmt(start)}/${fmt(end)}&details=${detail}`
}

export default function SalesScheduleTab({ customers, digProspects = [], onChanged }: { customers: any[]; digProspects?: any[]; onChanged?: () => void }) {
  // 재통화·미팅 날짜는 고객 기록에 있으므로, 여기서 고치거나 지우면 고객 기록이 바뀐다
  async function patch(id: string, details: Record<string, string>) {
    const res = await fetch(`/api/customers/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ details }) })
    if (!res.ok) { alert((await res.json().catch(() => ({}))).error || '저장하지 못했습니다'); return }
    onChanged?.()
  }

  const items: AutoItem[] = []
  for (const c of customers) {
    const d = c.details || {}
    const company = d.company || c.name || '—'
    const recallDate = d.callback_date || d.follow_up_date
    if (recallDate) items.push({
      key: `rc-${c.id}`, tag: '재통화', color: 'blue', title: company, date: recallDate, time: d.callback_time || d.follow_up_time || '',
      onMove: (date, time) => patch(c.id, { callback_date: date, follow_up_date: date, callback_time: time, follow_up_time: time }),
      onRemove: () => patch(c.id, { callback_date: '', follow_up_date: '', callback_time: '', follow_up_time: '' }),
    })
    if (d.meeting_date) items.push({
      key: `mt-${c.id}`, tag: '미팅', color: 'violet', title: company, date: d.meeting_date, time: d.meeting_time || '', memo: d.meeting_memo || '',
      onMove: (date, time) => patch(c.id, { meeting_date: date, meeting_time: time }),
      onRemove: () => patch(c.id, { meeting_date: '', meeting_time: '' }),
    })
  }
  // 발굴팀이 잡아 준 통화 희망 시각 (보기 전용)
  for (const p of digProspects) {
    const parsed = p.preferred_call_time && parseIsoToDateAndTime(p.preferred_call_time)
    if (!parsed) continue
    items.push({
      key: `dg-${p.id}`, tag: '발굴배정', color: 'green', title: p.company || '—', date: parsed.date, time: parsed.time,
      memo: [p.ceo_name, p.phone_010].filter(Boolean).join(' · '),
      link: { href: makeGCalUrl({ preferredCallTime: p.preferred_call_time, company: p.company || '—', ceoName: p.ceo_name, phone: p.phone_010, memo: '발굴팀 배정 재통화' }), label: '구글 캘린더에 추가' },
    })
  }

  return <Planner autoItems={items} />
}
