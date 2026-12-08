'use client'

import { useEffect, useMemo, useState } from 'react'

// 잔금 관리 — 언제 요청할지, 언제까지 입금하기로 했는지, 이미 지난 것이 무엇인지.
type State = 'late' | 'ask' | 'promised' | 'later' | 'done'
interface Item {
  id: string; company: string; ceo: string; ended?: boolean; phone: string; sales: string; ops: string
  contractDate: string; setupDate: string; due: string; dday: number | null
  total: number; prepaid: number; paidExtra: number; remaining: number; done: boolean; doneManual: boolean
  requests: { date: string; note: string; by: string }[]; requestCount: number
  payments: { date: string; amount: number; label: string }[]; note: string
  state: State; promise: string; askOn: string; askAuto: boolean; old: boolean; lateDays: number
  contactBy: string
}

const won = (n: number) => Math.round(n).toLocaleString('ko-KR') + '원'
const man = (n: number) => n >= 100000000 ? parseFloat((n / 100000000).toFixed(2)) + '억' : Math.round(n / 10000).toLocaleString('ko-KR') + '만'
const md = (d: string) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : '-')

const STATES: { key: State; label: string; sub: string; tone: string; badge: string; border: string }[] = [
  { key: 'late',     label: '지난 것',    sub: '약속일·기한이 지남',  tone: 'text-rose-600',    badge: 'bg-rose-100 text-rose-700',       border: 'border-rose-200' },
  { key: 'ask',      label: '요청할 것',  sub: '7일 안에 요청',       tone: 'text-amber-600',   badge: 'bg-amber-100 text-amber-700',     border: 'border-amber-200' },
  { key: 'promised', label: '입금 약속',  sub: '약속일 기다리는 중',  tone: 'text-sky-700',     badge: 'bg-sky-100 text-sky-700',         border: 'border-sky-100' },
  { key: 'later',    label: '예정',       sub: '아직 요청 전',        tone: 'text-[#0b2140]',   badge: 'bg-gray-100 text-gray-500',       border: 'border-gray-100' },
  { key: 'done',     label: '완료',       sub: '더 요청 안 해도 됨',  tone: 'text-emerald-600', badge: 'bg-emerald-100 text-emerald-700', border: 'border-emerald-100' },
]

export default function BalanceTab({ isCeo = false, isSales = false }: { isCeo?: boolean; isSales?: boolean }) {
  const [items, setItems] = useState<Item[]>([])
  const [canPay, setCanPay] = useState(false)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [filter, setFilter] = useState<State | 'open'>('open')
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [payAmt, setPayAmt] = useState('')
  const [payVat, setPayVat] = useState(false)
  const [reqNote, setReqNote] = useState('')
  const [promise, setPromise] = useState('')
  const [askOn, setAskOn] = useState('')
  const [view, setView] = useState<'list' | 'time'>('list')
  const [removed, setRemoved] = useState<{ id: string; company: string; ceo?: string; reason: string; date: string }[]>([])
  const [showRemoved, setShowRemoved] = useState(false)
  const [box, setBox] = useState<'open' | 'paid'>('open')   // 받을 잔금 / 받은 잔금
  const [notice, setNotice] = useState('')

  async function load(silent = false) {
    if (!silent) setLoading(true)
    setErr('')
    try {
      const r = await fetch('/api/balances', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || '불러오기 실패')
      setItems(j.items || [])
      setRemoved(j.removed || [])
      setCanPay(!!j.canPay)
    } catch (e: any) { setErr(e.message || '불러오기 실패') }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  async function act(id: string, body: Record<string, any>) {
    setBusy(true)
    const r = await fetch('/api/balances', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...body }) })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { alert(j.error || '저장 실패'); return false }
    await load(true)
    return true
  }

  // 받은 잔금: 입금 기록 하나가 한 줄. 입금 기록 없이 완납 처리한 건도 따로 보여 준다
  const receipts = items.flatMap(i => i.payments.map(p => ({ i, date: p.date, amount: p.amount })))
    .sort((a, b) => b.date.localeCompare(a.date))
  const closed = items.filter(i => i.doneManual && !i.payments.length)
  const receiptMonths = [...new Set(receipts.map(r => r.date.slice(0, 7)))]
  const who = (i: Item) => (i.ceo && i.ceo !== i.company ? i.ceo : '')

  const of = (k: State) => items.filter(i => i.state === k)
  const waiting = items.filter(i => !i.done)
  const shown = useMemo(() => items.filter(i => filter === 'open' ? !i.done : i.state === filter), [items, filter])

  // 일정표: 요청할 날 · 입금 약속일 · 계약상 기한을 날짜순으로
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  const events = waiting.flatMap(i => [
    ...(i.askOn && !i.promise ? [{ date: i.askOn, kind: '요청', tone: 'bg-amber-100 text-amber-700', i }] : []),
    ...(i.promise ? [{ date: i.promise, kind: '입금 약속', tone: 'bg-sky-100 text-sky-700', i }] : []),
    ...(i.due ? [{ date: i.due, kind: '기한', tone: 'bg-rose-100 text-rose-700', i }] : []),
  ]).sort((a, b) => a.date.localeCompare(b.date))
  const months = [...new Set(events.map(e => e.date.slice(0, 7)))]
  const openCard = (i: Item) => { setView('list'); setFilter('open'); setOpen(i.id); setPayAmt(''); setPayVat(false); setReqNote(''); setPromise(i.promise); setAskOn(i.askAuto ? '' : i.askOn) }

  const badge = (i: Item) => {
    const s = STATES.find(x => x.key === i.state)!
    const text = i.state === 'late' ? `${i.lateDays}일 지남`
      : i.state === 'ask' ? (i.askOn < new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10) ? '요청할 때 지남' : `${md(i.askOn)} 요청`)
      : i.state === 'promised' ? `${md(i.promise)} 입금 약속`
      : i.state === 'done' ? '✓ 완료' : i.dday != null ? `기한 D-${i.dday}` : i.old ? '자금 나오면' : '기한 미정'
    return <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${s.badge}`}>{text}</span>
  }

  const dateInput = 'w-full min-w-0 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs bg-white'

  return (
    <div className="space-y-5 max-w-4xl pb-10">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-[26px] font-black text-[#0b2140] leading-tight">잔금 관리</h2>
          <p className="text-[13.5px] text-gray-500 mt-0.5">언제 요청할지 · 언제까지 입금하기로 했는지 · 이미 지난 것{isCeo ? '' : isSales ? ' (내 계약)' : ' (내가 맡은 건)'}</p>
        </div>
        <button onClick={() => load()} className="px-3 py-1.5 text-xs bg-white border border-gray-200 text-gray-600 rounded-xl hover:border-gray-400">새로고침</button>
      </div>

      <div className="grid grid-cols-2 gap-1 bg-gray-100 rounded-2xl p-1">
        {([['open', `받을 잔금 ${waiting.length}건`], ['paid', `받은 잔금 ${receipts.length + closed.length}건`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => { setBox(k); setNotice('') }} className={`py-2.5 rounded-xl text-sm font-black ${box === k ? 'bg-[#0b2140] text-white shadow' : 'text-gray-500 hover:bg-white'}`}>{l}</button>
        ))}
      </div>
      {notice && <p className="text-sm font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">{notice}</p>}

      {box === 'paid' && (
        <div className="space-y-4">
          {err && <p className="text-sm text-rose-600">{err}</p>}
          {loading && <p className="text-center text-gray-400 text-sm py-10">불러오는 중...</p>}
          {!loading && !receipts.length && !closed.length && <div className="bg-white border border-dashed border-gray-200 rounded-2xl p-10 text-center text-sm text-gray-400">아직 받은 잔금 기록이 없습니다.</div>}
          {receiptMonths.map(m => {
            const rows = receipts.filter(r => r.date.startsWith(m))
            return (
              <div key={m} className="bg-white rounded-2xl border border-emerald-100 shadow-sm p-4">
                <p className="font-black text-[#0b2140] mb-1">{Number(m.slice(0, 4))}년 {Number(m.slice(5))}월 <span className="text-emerald-700">· {rows.length}건 {won(rows.reduce((s, r) => s + r.amount, 0))}</span></p>
                <ul className="divide-y divide-gray-50">
                  {rows.map((r, k) => (
                    <li key={k} className="flex items-center gap-2.5 py-2 flex-wrap">
                      <span className="w-12 shrink-0 text-sm font-black tabular-nums text-[#0b2140]">{md(r.date)}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-bold text-[#0b2140] break-words">{r.i.company}{who(r.i) && <span className="font-normal text-gray-500"> · {who(r.i)} 대표</span>}</span>
                        <span className="block text-[11px] text-gray-400">영업 {r.i.sales || '-'} · 관리 {r.i.ops || '배정 전'}</span>
                      </span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${r.i.done ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{r.i.done ? '완납' : `남은 ${man(r.i.remaining)}원`}</span>
                      <span className="text-[14px] font-black tabular-nums text-emerald-700">{won(r.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
          {closed.length > 0 && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
              <p className="font-black text-[#0b2140] mb-1">입금 기록 없이 완납 처리</p>
              <ul className="divide-y divide-gray-50">
                {closed.map(i => (
                  <li key={i.id} className="flex items-center gap-2 py-2 flex-wrap">
                    <span className="flex-1 min-w-0 text-[13px] font-bold text-[#0b2140]">{i.company}{who(i) && <span className="font-normal text-gray-500"> · {who(i)} 대표</span>}</span>
                    {canPay && <button disabled={busy} onClick={() => act(i.id, { action: 'undo' })} className="text-[11px] px-3 py-1 rounded-lg border border-gray-300 text-gray-500 font-bold">되돌리기</button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[11px] text-gray-400">금액은 부가세 별도입니다.</p>
        </div>
      )}

      {box === 'open' && <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {STATES.filter(s => s.key !== 'done').map(s => {
          const list = of(s.key)
          const sum = list.reduce((a, i) => a + i.remaining, 0)
          const on = filter === s.key
          return (
            <button key={s.key} onClick={() => setFilter(on ? 'open' : s.key)}
              className={`text-left bg-white rounded-2xl px-4 py-3 shadow-sm border-2 ${on ? 'border-[#0b2140]' : 'border-transparent'}`}>
              <p className="text-[11px] text-gray-400">{s.label}</p>
              <p className={`text-2xl font-black mt-0.5 ${list.length ? s.tone : 'text-gray-300'}`}>{list.length}건</p>
              <p className="text-[11px] text-gray-400 mt-0.5">{s.key !== 'done' && sum > 0 ? man(sum) + '원' : s.sub}</p>
            </button>
          )
        })}
      </div>

      <div className="flex gap-1.5">
        {([['list', '목록'], ['time', '일정표']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={`px-4 py-1.5 rounded-xl text-xs font-bold ${view === k ? 'bg-[#0b2140] text-white' : 'bg-white border border-gray-200 text-gray-500'}`}>{l}</button>
        ))}
      </div>

      {view === 'time' && (
        <div className="space-y-4">
          {events.length === 0 && <p className="text-sm text-gray-400">잡힌 일정이 없습니다.</p>}
          {months.map(m => (
            <div key={m} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
              <p className="font-black text-[#0b2140] mb-2">{Number(m.slice(0, 4))}년 {Number(m.slice(5))}월</p>
              <ul className="divide-y divide-gray-50">
                {events.filter(e => e.date.startsWith(m)).map((e, k) => (
                  <li key={k}>
                    <button onClick={() => openCard(e.i)} className="w-full flex items-center gap-2.5 py-2 text-left flex-wrap">
                      <span className={`w-12 shrink-0 text-sm font-black tabular-nums ${e.date < today ? 'text-rose-600' : e.date === today ? 'text-amber-600' : 'text-[#0b2140]'}`}>{md(e.date)}</span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${e.tone}`}>{e.kind}{e.date < today ? ' 지남' : e.date === today ? ' 오늘' : ''}</span>
                      <span className="font-bold text-[13px] text-[#0b2140] flex-1 min-w-0 truncate">{e.i.company}{who(e.i) && <span className="font-normal text-gray-500"> · {who(e.i)} 대표</span>}</span>
                      <span className="text-[11px] text-gray-400">영업 {e.i.sales || '-'} · 관리 {e.i.ops || '배정 전'}</span>
                      <span className={`text-[11px] font-bold ${e.i.contactBy ? 'text-emerald-700' : 'text-gray-300'}`}>{e.i.contactBy ? `${e.i.contactBy}팀 연락` : '연락 담당 미정'}</span>
                      <span className="text-[13px] font-black tabular-nums text-[#0b2140]">{man(e.i.remaining)}원</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {view === 'list' && <>
      <p className="text-xs text-gray-500">
        {filter === 'open' ? <>받을 잔금 <b className="text-[#0b2140]">{waiting.length}건 · {won(waiting.reduce((s, i) => s + i.remaining, 0))}</b> (부가세 별도)</>
          : <button onClick={() => setFilter('open')} className="font-bold text-[#a8873f]">← 받을 잔금 전체 보기</button>}
      </p>

      {err && <p className="text-sm text-rose-600">{err}</p>}
      {loading ? <p className="text-center text-gray-400 text-sm py-10">불러오는 중...</p> : shown.length === 0 ? (
        <div className="bg-white border border-dashed border-gray-200 rounded-2xl p-10 text-center text-sm text-gray-400">
          {items.length === 0 ? '받을 잔금이 있는 계약이 없습니다.' : '해당하는 건이 없습니다.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {shown.map(i => {
            const isOpen = open === i.id
            const s = STATES.find(x => x.key === i.state)!
            return (
              <div key={i.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${s.border}`}>
                <button type="button" onClick={() => { setOpen(isOpen ? null : i.id); setPayAmt(''); setPayVat(false); setReqNote(''); setPromise(i.promise); setAskOn(i.askAuto ? '' : i.askOn) }} className="w-full text-left px-4 py-3.5">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#0b2140] truncate">{i.company}{who(i) && <span className="font-normal text-gray-500"> · {who(i)} 대표</span>}</p>
                      <p className="text-[11px] text-gray-400">영업 {i.sales || '-'} · 관리 {i.ops || '배정 전'} · 계약 {md(i.contractDate)}{i.old ? ' · 이전 계약' : ''}</p>
                      {!i.done && <p className={`text-[11px] font-bold ${i.contactBy ? 'text-emerald-700' : 'text-gray-300'}`}>{i.contactBy ? `${i.contactBy}팀이 연락` : '연락 담당 미정'}</p>}
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-gray-400">남은 잔금</p>
                      <p className={`text-xl font-black tabular-nums ${i.done ? 'text-emerald-600' : 'text-[#0b2140]'}`}>{i.done ? '0원' : won(i.remaining)}</p>
                    </div>
                    <div className="shrink-0">{badge(i)}</div>
                  </div>
                  {!i.done && (
                    <div className="grid grid-cols-3 gap-2 mt-2.5 text-center">
                      {[['요청할 날', md(i.askOn)], ['입금 약속일', md(i.promise)], ['계약상 기한', md(i.due)]].map(([l, v]) => (
                        <div key={l} className="bg-gray-50 rounded-lg py-1"><p className="text-[10px] text-gray-400">{l}</p><p className="text-[13px] font-bold text-[#0b2140]">{v}</p></div>
                      ))}
                    </div>
                  )}
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 pt-3 border-t border-gray-50 space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {[['계약금액(VAT 별도)', i.total], ['선금 입금', i.prepaid], ['잔금 입금', i.paidExtra]].map(([l, v]) => (
                        <div key={l as string} className="bg-gray-50 rounded-xl px-2 py-2"><p className="text-[10px] text-gray-400">{l}</p><p className="text-sm font-bold text-[#0b2140] tabular-nums">{won(v as number)}</p></div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-gray-500">
                      <span>업무 세팅 완료일 <b className="text-gray-700">{i.setupDate || '-'}</b></span>
                      <span>잔금 기한 <b className="text-gray-700">{i.due || '-'}</b></span>
                      <span>전화 <b className="text-gray-700">{i.phone || '-'}</b></span>
                    </div>

                    {!i.done && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-gray-500">누가 연락할지</span>
                        {(['영업', '관리'] as const).map(w => (
                          <button key={w} disabled={busy} onClick={() => act(i.id, { action: 'contact', contactBy: i.contactBy === w ? '' : w })}
                            className={`text-[11px] px-3 py-1.5 rounded-lg font-bold border ${i.contactBy === w ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-gray-200 text-gray-500'}`}>{w}팀</button>
                        ))}
                      </div>
                    )}

                    <div>
                      <p className="text-[11px] font-bold text-gray-500 mb-1">잔금 요청 이력 ({i.requestCount}회)</p>
                      {i.requests.length === 0 ? <p className="text-[11px] text-gray-400">아직 요청한 기록이 없습니다.</p> : (
                        <ul className="space-y-0.5">{i.requests.map((r, k) => <li key={k} className="text-[12px] text-gray-600">{r.date} · {r.by || '-'} {r.note && <span className="text-gray-400">— {r.note}</span>}</li>)}</ul>
                      )}
                      {i.payments.length > 0 && <p className="text-[11px] text-emerald-700 mt-1.5">입금: {i.payments.map(p => `${md(p.date)} ${won(p.amount)}`).join(' · ')}</p>}
                    </div>

                    {!i.done && (
                      <div className={`grid gap-3 ${canPay ? 'md:grid-cols-2' : ''}`}>
                        <div className="rounded-xl bg-amber-50/70 border border-amber-100 p-3 space-y-2">
                          <p className="text-[11px] font-bold text-amber-700">📞 요청·약속 관리</p>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="flex flex-col gap-0.5 min-w-0 text-[10px] text-gray-500">입금 약속일<input type="date" value={promise} onChange={e => setPromise(e.target.value)} className={dateInput} /></label>
                            <label className="flex flex-col gap-0.5 min-w-0 text-[10px] text-gray-500">다음 요청할 날<input type="date" value={askOn} onChange={e => setAskOn(e.target.value)} className={dateInput} /></label>
                          </div>
                          <input value={reqNote} onChange={e => setReqNote(e.target.value)} placeholder="통화 메모 (예: 다음 주 입금하겠다고 함)" className={dateInput} />
                          <div className="flex gap-1.5">
                            <button disabled={busy} onClick={async () => { if (await act(i.id, { action: 'request', note: reqNote, promise, askOn })) setReqNote('') }}
                              className="flex-1 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-bold disabled:opacity-50">요청했음 (기록+저장)</button>
                            <button disabled={busy} onClick={() => act(i.id, { action: 'plan', promise, askOn })}
                              className="px-3 rounded-lg border border-amber-300 text-amber-700 text-[11px] font-bold bg-white disabled:opacity-50">날짜만 저장</button>
                          </div>
                        </div>
                        {canPay && (
                          <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3 space-y-2">
                            <p className="text-[11px] font-bold text-emerald-700">💰 잔금 입금됐어요</p>
                            <div className="flex gap-1.5 items-center">
                              <input value={payAmt} inputMode="numeric" onChange={e => setPayAmt(e.target.value.replace(/[^0-9]/g, '') ? Number(e.target.value.replace(/[^0-9]/g, '')).toLocaleString() : '')} placeholder={`남은 ${i.remaining.toLocaleString()}`} className="flex-1 min-w-0 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs text-right bg-white" />
                              <label className="text-[10px] text-gray-500 flex items-center gap-1 shrink-0"><input type="checkbox" checked={payVat} onChange={e => setPayVat(e.target.checked)} />VAT 포함</label>
                            </div>
                            <div className="flex gap-1.5">
                              <button disabled={busy} onClick={async () => { const n = Number(payAmt.replace(/[^0-9]/g, '')); if (n > 0 && await act(i.id, { action: 'payment', amount: n, vatIncluded: payVat })) { setPayAmt(''); setPromise(''); setNotice(`${i.company} ${won(payVat ? Math.round(n / 1.1) : n)} 입금을 "받은 잔금"에 기록했습니다.`) } }}
                                className="flex-1 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-50">입금 기록</button>
                              <button disabled={busy} onClick={() => { setPayAmt(i.remaining.toLocaleString()); setPayVat(false) }} className="px-2.5 rounded-lg border border-emerald-300 text-emerald-700 text-[11px] font-bold bg-white">전액</button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {canPay && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {!i.done
                          ? <button disabled={busy} onClick={() => { if (confirm('남은 금액이 있어도 잔금을 다 정산한 것으로 표시합니다. 완납 처리할까요?')) act(i.id, { action: 'done' }) }} className="text-[11px] px-3 py-1.5 rounded-lg border border-emerald-300 text-emerald-700 font-bold">잔금 정산 끝 (완납 처리)</button>
                          : i.doneManual && <button disabled={busy} onClick={() => act(i.id, { action: 'undo' })} className="text-[11px] px-3 py-1.5 rounded-lg border border-gray-300 text-gray-500 font-bold">완납 표시 되돌리기</button>}
                        <button disabled={busy} onClick={() => { const v = prompt('업무 세팅 완료일 (YYYY-MM-DD) — 이 날부터 90일이 잔금 기한입니다', i.setupDate || ''); if (v !== null) act(i.id, { action: 'edit', setupDate: v.trim(), due: '' }) }} className="text-[11px] px-3 py-1.5 rounded-lg border border-gray-200 text-gray-500">세팅일 수정</button>
                        <button disabled={busy} onClick={() => { const v = prompt('잔금 기한을 직접 정합니다 (YYYY-MM-DD, 서면 합의로 조정한 경우)', i.due || ''); if (v !== null) act(i.id, { action: 'edit', due: v.trim() }) }} className="text-[11px] px-3 py-1.5 rounded-lg border border-gray-200 text-gray-500">기한 조정</button>
                        {isCeo && <button disabled={busy} onClick={() => { const v = prompt(`"${i.company}" 잔금을 목록에서 삭제합니다.\n매출·급여는 바뀌지 않습니다. 사유를 적어 주세요 (예: 이미 받음 / 못 받음)`, ''); if (v !== null) act(i.id, { action: 'remove', reason: v.trim() }) }} className="text-[11px] px-3 py-1.5 rounded-lg border border-rose-300 text-rose-600 font-bold ml-auto">삭제하기</button>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      </>}
      </>}

      {isCeo && removed.length > 0 && (
        <div className="pt-2">
          <button onClick={() => setShowRemoved(v => !v)} className="text-[11px] font-bold text-gray-400">삭제한 잔금 {removed.length}건 {showRemoved ? '접기' : '보기'}</button>
          {showRemoved && (
            <ul className="mt-2 space-y-1">
              {removed.map(r => (
                <li key={r.id} className="flex items-center gap-2 bg-white border border-gray-100 rounded-lg px-3 py-1.5 text-[12px]">
                  <span className="flex-1 min-w-0 truncate text-gray-600">{r.company} {r.ceo && r.ceo !== r.company ? `(${r.ceo})` : ''} <span className="text-gray-400">· {r.date}{r.reason ? ` · ${r.reason}` : ''}</span></span>
                  <button disabled={busy} onClick={() => act(r.id, { action: 'restore' })} className="text-[11px] font-bold text-[#a8873f]">되돌리기</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
