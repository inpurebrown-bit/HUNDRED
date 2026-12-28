// 알림 1분 점검 — 예약 서비스 없이, 서버로 들어오는 요청(주황이 PC 확인 신호·CRM 열어 둔 화면)에 얹어 돈다.
// settings 의 alarm_state 한 줄로 "1분에 한 번만"과 "같은 알림은 한 번만"을 보장한다.
import webpush from 'web-push'
import { supabaseAdmin } from '@/lib/supabase'
import { readMeta } from '@/lib/eventMeta'

const KEY = 'alarm_state'
let lastMinute = ''

const kst = (ms: number) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' })
const at = (date: string, time: string) => Date.parse(`${date}T${time.slice(0, 5)}:00+09:00`)
/** 알림 시각이 지났고 아직 늦지 않았는가 (점검이 잠깐 끊겨도 15분까지, 그리고 일정 시작 5분 뒤까지는 보낸다) */
const isDue = (now: number, alarmAt: number, start: number) => now >= alarmAt && now < Math.max(alarmAt + 15 * 60_000, start + 5 * 60_000)

interface Due { key: string; date: string; title: string; body: string; who: { name?: string; id?: string; role?: string }; tab: string }

export async function collect(now: number): Promise<Due[]> {
  const today = kst(now).slice(0, 10)
  const tomorrow = kst(now + 86400_000).slice(0, 10)
  const hour = Number(kst(now).slice(11, 13))
  const morning = hour >= 9 && hour < 12
  const due: Due[] = []

  // ① 직접 넣은 일정 (구글 연동 일정 포함)
  const { data: events } = await supabaseAdmin.from('events').select('*').in('start_date', [today, tomorrow])
  for (const e of events || []) {
    const allDay = e.is_allday || !e.start_time
    const { remind, done } = readMeta(e.event_type, allDay)
    if (done || remind < 0) continue
    const who = e.source === 'google' ? { role: 'ceo' } : { name: e.created_by as string }
    if (allDay) {
      if (e.start_date === today && morning) due.push({ key: `ev:${e.id}:${today}`, date: today, title: `📅 오늘 일정: ${e.title}`, body: e.description || '종일 일정', who, tab: 'schedule' })
      continue
    }
    const time = String(e.start_time).slice(0, 5)
    const start = at(e.start_date, time)
    if (!isDue(now, start - remind * 60_000, start)) continue
    const lead = remind === 0 ? '지금' : remind === 1440 ? '내일' : remind >= 60 ? `${remind / 60}시간 뒤` : `${remind}분 뒤`
    due.push({ key: `ev:${e.id}:${e.start_date} ${time}:${remind}`, date: today, title: `⏰ ${lead} · ${e.title}`, body: `${e.start_date === today ? '오늘' : '내일'} ${time}${e.description ? ` · ${e.description}` : ''}`, who, tab: 'schedule' })
  }

  // ② 영업 재통화(5분 전)·미팅(전날 아침, 당일 30분 전)
  const { data: customers } = await supabaseAdmin.from('customers').select('id, name, details')
    .or(`details->>callback_date.eq.${today},details->>follow_up_date.eq.${today},details->>meeting_date.eq.${today},details->>meeting_date.eq.${tomorrow}`)
    .limit(1000)
  for (const c of customers || []) {
    const d = (c.details || {}) as any
    const name = String(d.sales_user_name || '')
    if (!name) continue
    const company = d.company || c.name || '업체'
    const recallDate = d.callback_date || d.follow_up_date
    const recallTime = String(d.callback_time || d.follow_up_time || '').slice(0, 5)
    if (recallDate === today && recallTime) {
      const start = at(today, recallTime)
      if (isDue(now, start - 5 * 60_000, start)) due.push({ key: `rc:${c.id}:${today} ${recallTime}`, date: today, title: '📞 재통화 5분 전', body: `${company} (${recallTime})`, who: { name }, tab: 'schedule' })
    }
    const meetTime = String(d.meeting_time || '').slice(0, 5)
    if (d.meeting_date === tomorrow && morning) due.push({ key: `mt1:${c.id}:${tomorrow}`, date: today, title: '📅 내일 미팅', body: `${company}${meetTime ? ` ${meetTime}` : ''}`, who: { name }, tab: 'schedule' })
    if (d.meeting_date === today && meetTime) {
      const start = at(today, meetTime)
      if (isDue(now, start - 30 * 60_000, start)) due.push({ key: `mt:${c.id}:${today} ${meetTime}`, date: today, title: '📅 30분 뒤 미팅', body: `${company} (${meetTime})`, who: { name }, tab: 'schedule' })
    }
  }

  // ③ 발굴 배정 통화 희망 시각(5분 전)
  const { data: digs } = await supabaseAdmin.from('dig_prospects').select('id, company, assigned_to, preferred_call_time')
    .gte('preferred_call_time', new Date(now - 15 * 60_000).toISOString())
    .lte('preferred_call_time', new Date(now + 6 * 60_000).toISOString())
  for (const p of digs || []) {
    if (!p.assigned_to) continue
    const start = Date.parse(p.preferred_call_time)
    if (isDue(now, start - 5 * 60_000, start)) due.push({ key: `dg:${p.id}:${p.preferred_call_time}`, date: today, title: '📞 발굴 배정 통화 5분 전', body: `${p.company || ''} (${kst(start).slice(11, 16)})`, who: { id: p.assigned_to }, tab: 'schedule' })
  }
  return due
}

async function send(list: Due[]): Promise<number> {
  webpush.setVapidDetails(process.env.VAPID_MAILTO!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!)
  const { data: subs } = await supabaseAdmin.from('push_subscriptions').select('user_id, user_name, user_role, endpoint, subscription')
  const dead: string[] = []
  let sent = 0
  for (const a of list) {
    const mine = (subs || []).filter(s => (a.who.id && s.user_id === a.who.id) || (a.who.name && s.user_name === a.who.name) || (a.who.role && s.user_role === a.who.role))
    await Promise.all(mine.map(async s => {
      const role = s.user_role === 'ceo' ? 'ceo' : s.user_role
      const url = `/dashboard/${role}?t=${role === 'ceo' ? 'calendar' : a.tab}`
      try { await webpush.sendNotification(s.subscription, JSON.stringify({ title: a.title, body: a.body, url, tag: a.key })); sent++ }
      catch (err: any) { if (err.statusCode === 410 || err.statusCode === 404) dead.push(s.endpoint) }
    }))
  }
  if (dead.length) await supabaseAdmin.from('push_subscriptions').delete().in('endpoint', dead)
  return sent
}

export async function runAlarmTick(): Promise<{ ran: boolean; due?: number; sent?: number }> {
  try {
    const now = Date.now()
    const minute = kst(now).slice(0, 16)
    if (lastMinute === minute) return { ran: false }
    lastMinute = minute

    let { data: row } = await supabaseAdmin.from('settings').select('value').eq('key', KEY).maybeSingle()
    if (!row) {
      await supabaseAdmin.from('settings').upsert({ key: KEY, value: { at: '', sent: {} } }, { onConflict: 'key', ignoreDuplicates: true })
      row = { value: { at: '', sent: {} } }
    }
    const state = (row.value || {}) as { at?: string; sent?: Record<string, string> }
    if (state.at === minute) return { ran: false }

    const keep = kst(now - 2 * 86400_000).slice(0, 10)
    const sentMap = Object.fromEntries(Object.entries(state.sent || {}).filter(([, d]) => d >= keep))
    const due = (await collect(now)).filter(a => !sentMap[a.key])
    for (const a of due) sentMap[a.key] = a.date

    // 먼저 "보냈음"을 적고 보낸다 — 동시에 여러 서버가 돌아도 한 곳만 통과한다
    const { data: won } = await supabaseAdmin.from('settings').update({ value: { at: minute, sent: sentMap } })
      .eq('key', KEY).eq('value->>at', state.at || '').select('key')
    if (!won?.length) return { ran: false }

    return { ran: true, due: due.length, sent: due.length ? await send(due) : 0 }
  } catch (e) {
    console.error('[alarmTick]', e)
    return { ran: false }
  }
}

export async function lastAlarmRun(): Promise<string> {
  const { data } = await supabaseAdmin.from('settings').select('value').eq('key', KEY).maybeSingle()
  return String((data?.value as any)?.at || '')
}
