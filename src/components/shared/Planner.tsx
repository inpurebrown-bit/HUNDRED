'use client'

// 대표·영업·관리·발굴이 같이 쓰는 일정 화면: 추가·수정·삭제·완료·미루기 + 알림 점검
import { useState, useEffect, useCallback, FormEvent, ReactNode } from 'react'
import { readMeta } from '@/lib/eventMeta'
import { registerPush } from '@/lib/pushClient'

/** 다른 화면 자료에서 자동으로 올라오는 일정(재통화·미팅 등)과 고정 지출 */
export interface AutoItem {
  key: string; tag: string; title: string; date: string; time?: string; memo?: string; color?: string; link?: { href: string; label: string }
  onMove?: (date: string, time: string) => Promise<void>   // 있으면 수정·미루기 가능
  onRemove?: () => Promise<void>                           // 있으면 지우기 가능
}
interface Ev { id: string; title: string; start_date: string; end_date: string; start_time: string | null; end_time: string | null; description: string; color: string; is_allday: boolean; source: string; created_by: string; event_type: string | null; gcal_label?: string }
interface Item { key: string; title: string; date: string; end: string; time: string; endTime: string; memo: string; color: string; done: boolean; remind: number; owner: string; ev?: Ev; auto?: AutoItem }

const COLORS: Record<string, string> = { blue: '#3b82f6', red: '#ef4444', green: '#10b981', amber: '#f59e0b', violet: '#8b5cf6', pink: '#ec4899', gray: '#9ca3af' }
const hex = (c: string) => COLORS[c] || COLORS.blue
const DOW = ['일', '월', '화', '수', '목', '금', '토']
const kstDay = (offset = 0) => new Date(Date.now() + 9 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10)
const label = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}(${DOW[new Date(d + 'T00:00:00Z').getUTCDay()]})`
const blank = (date: string) => ({ id: '', title: '', start_date: date, end_date: date, start_time: '', end_time: '', description: '', color: 'blue', remind: 10 })
const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const inputCls = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-400'
const btnCls = 'text-xs font-semibold border border-gray-200 rounded-lg px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 shrink-0'

export default function Planner({ autoItems = [], toolbar, showOwner = false }: { autoItems?: AutoItem[]; toolbar?: ReactNode; showOwner?: boolean }) {
  const today = kstDay()
  const [events, setEvents] = useState<Ev[]>([])
  const [me, setMe] = useState('')
  const [loading, setLoading] = useState(true)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState(today)
  const [form, setForm] = useState<ReturnType<typeof blank> | null>(null)
  const [moving, setMoving] = useState<{ item: AutoItem; date: string; time: string } | null>(null)
  const [quick, setQuick] = useState({ title: '', date: today, time: '' })
  const [who, setWho] = useState<'all' | 'mine' | 'staff'>('mine')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch(`/api/events?from=${kstDay(-180)}`)
    const data = await res.json()
    setEvents(data.events || []); setMe(data.me || ''); setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  /** 저장·삭제 공통: 실패하면 이유를 보여주고, 성공하면 다시 불러온다 */
  async function run(fn: () => Promise<Response | void>) {
    if (busy) return false
    setBusy(true)
    try {
      const res = await fn()
      if (res && !res.ok) { alert((await res.json().catch(() => ({}))).error || '저장하지 못했습니다'); return false }
      await load(); return true
    } catch { alert('저장하지 못했습니다. 인터넷 연결을 확인해 주세요.'); return false }
    finally { setBusy(false) }
  }

  const items: Item[] = [
    ...events.map(e => {
      const allDay = e.is_allday || !e.start_time
      const meta = readMeta(e.event_type, allDay)
      return { key: e.id, title: e.title, date: e.start_date, end: e.end_date || e.start_date, time: allDay ? '' : String(e.start_time).slice(0, 5), endTime: e.end_time ? e.end_time.slice(0, 5) : '', memo: e.description || '', color: e.color, done: meta.done, remind: meta.remind, owner: e.source === 'google' ? '' : e.created_by, ev: e }
    }),
    ...autoItems.map(a => ({ key: a.key, title: a.title, date: a.date, end: a.date, time: a.time?.slice(0, 5) || '', endTime: '', memo: a.memo || '', color: a.color || 'violet', done: false, remind: -1, owner: '', auto: a })),
  ]
    .filter(i => !showOwner || who === 'all' || !i.owner || (who === 'mine' ? i.owner === me : i.owner !== me))
    .sort((a, b) => (a.date + (a.time || '00:00')).localeCompare(b.date + (b.time || '00:00')))

  const onDay = (d: string) => items.filter(i => i.date <= d && i.end >= d)
  const groups: { title: string; tone: string; list: Item[] }[] = [
    { title: '놓친 일정 (최근 7일)', tone: 'text-red-600', list: items.filter(i => !i.done && i.end < today && i.end >= addDays(today, -7) && i.auto?.tag !== '지출') },
    { title: `오늘 ${label(today)}`, tone: 'text-[#1B2A45]', list: onDay(today) },
    { title: `내일 ${label(addDays(today, 1))}`, tone: 'text-[#1B2A45]', list: onDay(addDays(today, 1)).filter(i => i.date > today) },
    { title: '이번 주 (7일 안)', tone: 'text-gray-500', list: items.filter(i => i.date > addDays(today, 1) && i.date <= addDays(today, 7)) },
  ]

  async function addQuick(e: FormEvent) {
    e.preventDefault()
    if (!quick.title.trim()) return
    if (await run(() => fetch('/api/events', json('POST', { title: quick.title, start_date: quick.date, start_time: quick.time, is_allday: !quick.time })))) {
      setSelected(quick.date); setMonth(quick.date.slice(0, 7)); setQuick(q => ({ ...q, title: '', time: '' }))
    }
  }
  async function saveForm(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    const body = { ...form, is_allday: !form.start_time, remind: !form.start_time && form.remind > 0 ? 0 : form.remind }
    if (await run(() => fetch('/api/events', json(form.id ? 'PATCH' : 'POST', body)))) { setSelected(form.start_date); setForm(null) }
  }
  const edit = (i: Item) => {
    if (i.auto) return setMoving({ item: i.auto, date: i.date, time: i.time })
    setForm({ id: i.ev!.id, title: i.title, start_date: i.date, end_date: i.end, start_time: i.time, end_time: i.endTime, description: i.memo, color: i.color, remind: i.remind })
  }
  const toggleDone = (i: Item) => run(() => fetch('/api/events', json('PATCH', { id: i.ev!.id, done: !i.done })))
  const postpone = (i: Item) => {
    const next = addDays(i.date < today ? today : i.date, i.date < today ? 0 : 1)
    if (i.auto) return run(async () => { await i.auto!.onMove!(next, i.time) })
    const span = Math.round((Date.parse(i.end) - Date.parse(i.date)) / 86400_000)
    return run(() => fetch('/api/events', json('PATCH', { id: i.ev!.id, start_date: next, end_date: addDays(next, span), done: false })))
  }
  const remove = (i: Item) => {
    if (!confirm(`'${i.title}' 일정을 ${i.auto ? '지울까요? (고객 기록의 날짜가 비워집니다)' : '삭제할까요?'}`)) return
    if (i.auto) return run(async () => { await i.auto!.onRemove!() })
    return run(() => fetch('/api/events', json('DELETE', { id: i.ev!.id })))
  }

  function Row({ i, showDate }: { i: Item; showDate?: boolean }) {
    const mineEv = !!i.ev && i.ev.source === 'local'
    return (
      <div className="flex items-start gap-2.5 px-3 py-2.5 border-b border-gray-50 last:border-0">
        {mineEv
          ? <input type="checkbox" checked={i.done} onChange={() => toggleDone(i)} title="완료" className="mt-0.5 w-4 h-4 shrink-0 accent-emerald-600 cursor-pointer" />
          : <span className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 mx-[3px]" style={{ background: hex(i.color) }} />}
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold break-words ${i.done ? 'line-through text-gray-300' : 'text-gray-800'}`} style={mineEv && !i.done ? { borderLeft: `3px solid ${hex(i.color)}`, paddingLeft: 6 } : undefined}>{i.title}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            {showDate && `${label(i.date)} `}{i.time ? `${i.time}${i.endTime ? `~${i.endTime}` : ''}` : '종일'}
            {i.auto && ` · ${i.auto.tag}`}{i.ev?.source === 'google' && ' · 구글'}{showOwner && i.owner && i.owner !== me && ` · ${i.owner}`}
            {mineEv && !i.done && i.remind >= 0 && ' · 🔔'}{i.memo && ` · ${i.memo}`}
          </p>
          {i.auto?.link && <a href={i.auto.link.href} target="_blank" rel="noopener noreferrer" className="text-[11px] text-blue-600 font-semibold hover:underline">{i.auto.link.label}</a>}
          <div className="flex gap-1.5 mt-1.5 flex-wrap">
            {(mineEv || i.auto?.onMove) && <button type="button" className={btnCls} onClick={() => edit(i)}>수정</button>}
            {(mineEv || i.auto?.onMove) && !i.done && <button type="button" className={btnCls} onClick={() => postpone(i)}>{i.date < today ? '오늘로' : '하루 미루기'}</button>}
            {(mineEv || i.auto?.onRemove) && <button type="button" className={`${btnCls} !text-red-500 !border-red-100`} onClick={() => remove(i)}>삭제</button>}
          </div>
        </div>
      </div>
    )
  }

  const [y, m] = month.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const moveMonth = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7))

  return (
    <div className="space-y-3 pb-8">
      <div className="bg-[#1B2A45] rounded-xl px-4 py-3 flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-white font-black text-base">일정관리</h2>
        <div className="flex gap-2 flex-wrap items-center">
          {toolbar}
          <button type="button" onClick={() => setForm(blank(selected))} className="text-xs bg-white text-[#1B2A45] font-bold px-3 py-2 rounded-lg">+ 일정 추가</button>
        </div>
      </div>

      <form onSubmit={addQuick} className="bg-white rounded-xl border border-[#E8E2D4] p-3 flex gap-2 flex-wrap">
        <input value={quick.title} onChange={e => setQuick(q => ({ ...q, title: e.target.value }))} placeholder="할 일을 적고 Enter — 예: 사장님께 서류 요청" className={`${inputCls} flex-1 min-w-[180px]`} />
        <input type="date" required value={quick.date} onChange={e => setQuick(q => ({ ...q, date: e.target.value }))} className={`${inputCls} !w-auto`} />
        <input type="time" value={quick.time} onChange={e => setQuick(q => ({ ...q, time: e.target.value }))} className={`${inputCls} !w-auto`} title="시간을 넣으면 10분 전에 알립니다" />
        <button type="submit" disabled={busy || !quick.title.trim()} className="text-sm font-bold bg-[#1B2A45] text-white rounded-lg px-4 disabled:opacity-40">넣기</button>
      </form>

      <AlarmCheck onTest={load} />

      {showOwner && (
        <div className="flex gap-1.5">
          {([['mine', '내 일정'], ['staff', '직원 일정'], ['all', '전체']] as const).map(([k, t]) => (
            <button type="button" key={k} onClick={() => setWho(k)} className={`text-xs font-semibold rounded-full px-3 py-1.5 border ${who === k ? 'bg-[#1B2A45] text-white border-[#1B2A45]' : 'bg-white text-gray-500 border-gray-200'}`}>{t}</button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-3 items-start">
        <div className="space-y-3">
          {loading && <div className="bg-white rounded-xl border border-[#E8E2D4] p-6 text-center text-sm text-gray-400">불러오는 중...</div>}
          {!loading && groups.map((g, gi) => (g.list.length > 0 || gi === 1) && (
            <div key={g.title} className="bg-white rounded-xl border border-[#E8E2D4] overflow-hidden">
              <p className={`px-3 py-2 text-xs font-black border-b border-gray-100 ${g.tone}`}>{g.title} · {g.list.length}건</p>
              {g.list.length === 0 ? <p className="px-3 py-4 text-xs text-gray-400 text-center">오늘 일정이 없습니다</p> : g.list.map(i => <div key={i.key}>{Row({ i, showDate: gi === 0 || gi === 3 })}</div>)}
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-[#E8E2D4] overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-gray-100">
              <button type="button" onClick={() => moveMonth(-1)} className="w-8 h-8 rounded-lg hover:bg-gray-100 text-gray-500">‹</button>
              <button type="button" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today) }} className="font-bold text-sm text-[#1B2A45]">{y}년 {m}월</button>
              <button type="button" onClick={() => moveMonth(1)} className="w-8 h-8 rounded-lg hover:bg-gray-100 text-gray-500">›</button>
            </div>
            <div className="grid grid-cols-7">
              {DOW.map((d, i) => <div key={d} className={`text-center text-[11px] font-bold py-1.5 border-b border-gray-100 ${i === 0 ? 'text-red-400' : i === 6 ? 'text-blue-400' : 'text-gray-400'}`}>{d}</div>)}
              {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} className="border-b border-r border-gray-50 min-h-[70px]" />)}
              {Array.from({ length: days }).map((_, idx) => {
                const d = `${month}-${String(idx + 1).padStart(2, '0')}`
                const list = onDay(d)
                return (
                  <button type="button" key={d} onClick={() => { setSelected(d); setQuick(q => ({ ...q, date: d })) }} onDoubleClick={() => setForm(blank(d))}
                    className={`border-b border-r border-gray-50 p-1 text-left align-top min-h-[70px] min-w-0 flex flex-col items-stretch ${d === selected ? 'bg-blue-50 ring-1 ring-inset ring-blue-300' : 'hover:bg-gray-50'}`}>
                    <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${d === today ? 'bg-[#1B2A45] text-white' : 'text-gray-700'}`}>{idx + 1}</span>
                    {list.slice(0, 3).map(i => <span key={i.key} className={`block text-[10px] leading-tight truncate border-l-[3px] pl-1 mt-0.5 ${i.done ? 'line-through text-gray-300' : 'text-gray-700'}`} style={{ borderColor: hex(i.color) }}>{i.title}</span>)}
                    {list.length > 3 && <span className="text-[9px] text-gray-400">+{list.length - 3}건</span>}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#E8E2D4] overflow-hidden">
            <div className="px-3 py-2 border-b border-gray-100 flex items-center justify-between">
              <p className="text-xs font-black text-[#1B2A45]">{label(selected)} · {onDay(selected).length}건</p>
              <button type="button" className={btnCls} onClick={() => setForm(blank(selected))}>+ 이 날 추가</button>
            </div>
            {onDay(selected).length === 0 ? <p className="px-3 py-4 text-xs text-gray-400 text-center">일정이 없습니다</p> : onDay(selected).map(i => <div key={i.key}>{Row({ i })}</div>)}
          </div>
        </div>
      </div>

      {form && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setForm(null)}>
          <form onSubmit={saveForm} onClick={e => e.stopPropagation()} className="bg-white rounded-2xl w-full max-w-md p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-gray-900">{form.id ? '일정 수정' : '새 일정'}</h3>
            <input required autoFocus value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="일정 제목" className={inputCls} />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-gray-500">날짜<input type="date" required value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value, end_date: e.target.value })} className={inputCls} /></label>
              <label className="text-xs text-gray-500">끝나는 날<input type="date" value={form.end_date} min={form.start_date} onChange={e => setForm({ ...form, end_date: e.target.value })} className={inputCls} /></label>
              <label className="text-xs text-gray-500">시작 시간 (비우면 종일)<input type="time" value={form.start_time} onChange={e => setForm({ ...form, start_time: e.target.value })} className={inputCls} /></label>
              <label className="text-xs text-gray-500">끝 시간<input type="time" value={form.end_time} onChange={e => setForm({ ...form, end_time: e.target.value })} className={inputCls} /></label>
            </div>
            <label className="text-xs text-gray-500 block">알림
              <select value={form.start_time ? form.remind : form.remind < 0 ? -1 : 0} onChange={e => setForm({ ...form, remind: Number(e.target.value) })} className={inputCls}>
                <option value={-1}>알림 끔</option>
                {form.start_time
                  ? <><option value={0}>시작 시각에</option><option value={10}>10분 전</option><option value={30}>30분 전</option><option value={60}>1시간 전</option><option value={1440}>하루 전 같은 시각</option></>
                  : <option value={0}>그날 아침 9시</option>}
              </select>
            </label>
            <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} placeholder="메모 (장소, 준비물 등)" className={inputCls} />
            <div className="flex gap-2">
              {Object.entries(COLORS).map(([k, v]) => <button type="button" key={k} aria-label={k} onClick={() => setForm({ ...form, color: k })} className={`w-7 h-7 rounded-full ${form.color === k ? 'ring-2 ring-offset-2 ring-gray-500' : ''}`} style={{ background: v }} />)}
            </div>
            <div className="flex gap-2 pt-1">
              {form.id && <button type="button" className="text-sm text-red-500 border border-red-100 rounded-lg px-4" onClick={async () => { if (confirm('이 일정을 삭제할까요?') && await run(() => fetch('/api/events', json('DELETE', { id: form.id })))) setForm(null) }}>삭제</button>}
              <button type="button" onClick={() => setForm(null)} className="flex-1 border border-gray-200 text-gray-600 py-2 rounded-lg text-sm">취소</button>
              <button type="submit" disabled={busy} className="flex-1 bg-[#1B2A45] text-white py-2 rounded-lg text-sm font-bold disabled:opacity-50">저장</button>
            </div>
          </form>
        </div>
      )}

      {moving && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setMoving(null)}>
          <form onClick={e => e.stopPropagation()} className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-3"
            onSubmit={async e => { e.preventDefault(); if (await run(async () => { await moving.item.onMove!(moving.date, moving.time) })) setMoving(null) }}>
            <h3 className="font-bold text-gray-900">{moving.item.title} · {moving.item.tag} 날짜 변경</h3>
            <input type="date" required value={moving.date} onChange={e => setMoving({ ...moving, date: e.target.value })} className={inputCls} />
            <input type="time" value={moving.time} onChange={e => setMoving({ ...moving, time: e.target.value })} className={inputCls} />
            <div className="flex gap-2">
              <button type="button" onClick={() => setMoving(null)} className="flex-1 border border-gray-200 text-gray-600 py-2 rounded-lg text-sm">취소</button>
              <button type="submit" disabled={busy} className="flex-1 bg-[#1B2A45] text-white py-2 rounded-lg text-sm font-bold">저장</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

/** 알림이 이 기기에서 실제로 울리는지 확인하는 칸 */
function AlarmCheck({ onTest }: { onTest: () => void }) {
  const [state, setState] = useState<{ permission: string; here: boolean; lastRun: string; devices: number } | null>(null)
  const [msg, setMsg] = useState('')

  const check = useCallback(async () => {
    const supported = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator
    const reg = supported ? await navigator.serviceWorker.getRegistration() : undefined
    const here = !!(await reg?.pushManager.getSubscription()) && Notification.permission === 'granted'
    const res = await fetch('/api/push/tick').then(r => r.json()).catch(() => ({}))
    setState({ permission: supported ? Notification.permission : 'unsupported', here, lastRun: res.lastRun || '', devices: res.devices || 0 })
  }, [])
  useEffect(() => { check() }, [check])

  async function turnOn() {
    const r = await registerPush(true)
    setMsg(r === 'ok' ? '이 기기를 알림에 등록했습니다.' : r === 'denied' ? '알림이 차단돼 있습니다. 주소창 왼쪽 자물쇠 → 알림 → 허용으로 바꿔 주세요.' : r === 'unsupported' ? '이 브라우저는 알림을 지원하지 않습니다. 아이폰은 Safari에서 "홈 화면에 추가"한 뒤 그 아이콘으로 열어야 합니다.' : '등록하지 못했습니다. 새로고침 후 다시 눌러 주세요.')
    check()
  }
  async function testNow() {
    setMsg('보내는 중...')
    await registerPush(true)
    const res = await fetch('/api/push/test', { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    setMsg(res.ok && data.sent > 0 ? `${data.sent}대에 보냈습니다. 몇 초 안에 알림이 안 뜨면 휴대폰·PC 설정에서 브라우저 알림이 켜져 있는지 확인해 주세요.` : data.error || '보낼 수 있는 기기가 없습니다. 먼저 "이 기기 알림 켜기"를 눌러 주세요.')
    check()
  }
  async function testLater() {
    await registerPush(true)
    const t = new Date(Date.now() + 9 * 3600_000 + 2 * 60_000).toISOString()
    const res = await fetch('/api/events', json('POST', { title: '알람 점검', start_date: t.slice(0, 10), start_time: t.slice(11, 16), is_allday: false, remind: 0, color: 'amber' }))
    setMsg(res.ok ? `${t.slice(11, 16)}에 "알람 점검" 알림이 울려야 합니다. 화면을 닫고 기다려 보세요. 확인한 뒤 일정은 삭제하면 됩니다.` : '점검 일정을 만들지 못했습니다.')
    onTest()
  }

  const stale = state ? !state.lastRun || Date.now() - Date.parse(state.lastRun.replace(' ', 'T') + ':00+09:00') > 5 * 60_000 : false
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs font-bold text-amber-900">
          🔔 알람 점검 — {!state ? '확인 중...' : state.here ? '이 기기 알림 켜짐' : '이 기기는 알림이 꺼져 있습니다'}
          {state && <span className="font-normal text-amber-700"> · 등록 기기 {state.devices}대 · 서버 점검 {state.lastRun ? state.lastRun.slice(5) : '기록 없음'}{stale ? ' (멈춤)' : ''}</span>}
        </p>
        <div className="flex gap-1.5 flex-wrap">
          {state && !state.here && <button type="button" onClick={turnOn} className={`${btnCls} !bg-amber-500 !text-white !border-amber-500`}>이 기기 알림 켜기</button>}
          <button type="button" onClick={testNow} className={btnCls}>지금 울려보기</button>
          <button type="button" onClick={testLater} className={btnCls}>2분 뒤 예약 점검</button>
        </div>
      </div>
      {msg && <p className="text-[11px] text-amber-900">{msg}</p>}
    </div>
  )
}
