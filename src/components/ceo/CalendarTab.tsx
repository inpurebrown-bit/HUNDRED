'use client'

import { useState, useEffect } from 'react'
import Planner, { type AutoItem } from '@/components/shared/Planner'

interface GcalEntry {
  id: string
  color: string
  label: string
}

interface MonthlyExpense {
  day: number
  label: string
  amount: number | null
}

const DEFAULT_EXPENSES: MonthlyExpense[] = [
  { day: 1,  label: '아빠한테 카드값 고지하기', amount: null },
  { day: 10, label: '직원 월급',                amount: null },
  { day: 11, label: '소진공 이자(기업)',          amount: -114000 },
  { day: 16, label: '사무실 임대료 납부',         amount: -1045000 },
  { day: 18, label: '서민금 이자(기업)',          amount: -420000 },
  { day: 19, label: '집월세 납부',               amount: -650000 },
  { day: 20, label: '재단 이자(신한)',            amount: -49000 },
  { day: 22, label: '삼성카드결제',              amount: -2500000 },
]

function fmtAmt(amount: number | null): string {
  if (amount === null || amount === undefined) return ''
  return amount.toLocaleString('ko-KR') + '원'
}

const COLORS = [
  { key: 'blue',   bg: 'bg-blue-500',    light: 'bg-blue-100 text-blue-800',       dot: 'bg-blue-500',    hex: '#3b82f6' },
  { key: 'red',    bg: 'bg-red-500',     light: 'bg-red-100 text-red-800',         dot: 'bg-red-500',     hex: '#ef4444' },
  { key: 'green',  bg: 'bg-emerald-500', light: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500', hex: '#10b981' },
  { key: 'amber',  bg: 'bg-amber-400',   light: 'bg-amber-100 text-amber-800',     dot: 'bg-amber-400',   hex: '#f59e0b' },
  { key: 'violet', bg: 'bg-violet-500',  light: 'bg-violet-100 text-violet-800',   dot: 'bg-violet-500',  hex: '#8b5cf6' },
  { key: 'pink',   bg: 'bg-pink-500',    light: 'bg-pink-100 text-pink-800',       dot: 'bg-pink-500',    hex: '#ec4899' },
  { key: 'gray',   bg: 'bg-gray-400',    light: 'bg-gray-100 text-gray-700',       dot: 'bg-gray-400',    hex: '#9ca3af' },
]
function colorHex(c: string) { return COLORS.find(x => x.key === c)?.hex || '#3b82f6' }

export default function CalendarTab() {
  const [showGcal, setShowGcal] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')
  const [reload, setReload] = useState(0)   // 구글 동기화 뒤 일정 화면을 다시 불러온다
  const [apiKey, setApiKey] = useState('')
  const [gcalList, setGcalList] = useState<GcalEntry[]>([{ id: '', color: 'green', label: '회사 캘린더' }])
  const [gcalSaved, setGcalSaved] = useState(false)
  const [monthlyExpenses, setMonthlyExpenses] = useState<MonthlyExpense[]>(DEFAULT_EXPENSES)
  const [showExpenseMgr, setShowExpenseMgr] = useState(false)
  const [expenseForm, setExpenseForm] = useState({ day: '', label: '', amount: '' })
  const [editingExpIdx, setEditingExpIdx] = useState<number | null>(null)

  async function saveExpenses(expenses: MonthlyExpense[]) {
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ _key: 'monthly_expenses', expenses }),
    })
  }

  useEffect(() => {
    async function init() {
      const [gcalData, expData] = await Promise.all([
        fetch('/api/settings').then(r => r.json()),
        fetch('/api/settings?key=monthly_expenses').then(r => r.json()),
      ])
      if (expData.settings?.expenses) setMonthlyExpenses(expData.settings.expenses)
      else saveExpenses(DEFAULT_EXPENSES)
      if (gcalData.settings?.api_key) {
        setApiKey(gcalData.settings.api_key)
        setGcalList(gcalData.settings.calendars || [{ id: '', color: 'green', label: '회사 캘린더' }])
        setGcalSaved(true)
        await fetch('/api/events/gcal')
        setReload(n => n + 1)
      }
    }
    init()
  }, [])

  async function syncGcal() {
    const validCals = gcalList.filter(c => c.id.trim())
    if (!apiKey || validCals.length === 0) return alert('API 키와 캘린더 ID를 입력하세요')
    setSyncing(true)
    setSyncMsg('')
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey, calendars: gcalList }),
    })
    setGcalSaved(true)
    const res = await fetch('/api/events/gcal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calendars: gcalList, api_key: apiKey }),
    })
    const data = await res.json()
    if (res.ok) {
      setSyncMsg(`ok:${data.synced}개 동기화 완료`)
      setReload(n => n + 1)
    } else {
      setSyncMsg(`err:${data.error}`)
    }
    setSyncing(false)
  }

  // 고정 지출: 지난달 ~ 석 달 뒤까지 달력에 올린다
  const kst = new Date(Date.now() + 9 * 3600_000)
  const expenseItems: AutoItem[] = [-1, 0, 1, 2, 3].flatMap(n => {
    const first = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth() + n, 1))
    const ym = first.toISOString().slice(0, 7)
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
    return monthlyExpenses.map((exp, i) => ({
      key: `exp-${ym}-${i}`, tag: '지출', color: 'red',
      title: exp.amount !== null ? `${exp.label} (${fmtAmt(exp.amount)})` : exp.label,
      date: `${ym}-${String(Math.min(exp.day, last)).padStart(2, '0')}`,
    }))
  })

  const tool = (on: boolean) => `text-xs border px-3 py-2 rounded-lg ${on ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300' : 'border-white/20 bg-white/10 text-white/70 hover:bg-white/20'}`

  return (
    <div className="space-y-3">
      {/* Google 캘린더 연동 패널 */}
      {showGcal && (
        <div className="bg-white rounded-xl border border-[#E8E2D4] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-800">Google 캘린더 연동 설정</span>
          </div>
          <div className="bg-blue-50 rounded-lg p-3 text-xs text-blue-700 space-y-1">
            <p className="font-semibold">설정 방법</p>
            <p>1. <a href="https://console.cloud.google.com" target="_blank" rel="noopener" className="underline">Google Cloud Console</a>에서 API 키 발급</p>
            <p>2. Calendar API 활성화</p>
            <p>3. 연동할 캘린더를 <span className="font-semibold">공개(공개 URL 공유)</span>로 설정</p>
            <p>4. 캘린더 ID 입력 (Gmail 주소 또는 캘린더 설정 → 통합 섹션에서 확인)</p>
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block font-medium">Google Calendar API Key</label>
            <input value={apiKey} onChange={e => setApiKey(e.target.value)} type="password"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              placeholder="AIza..." />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs text-gray-500 font-medium">연동할 캘린더</label>
              <button type="button"
                onClick={() => setGcalList(p => [...p, { id: '', color: 'pink', label: '캘린더' }])}
                className="text-xs text-blue-600 bg-blue-50 border border-blue-100 px-3 py-1 rounded-lg hover:bg-blue-100">
                + 캘린더 추가
              </button>
            </div>
            {gcalList.map((cal, i) => (
              <div key={i} className="flex items-center gap-2 bg-gray-50 rounded-lg p-3">
                <input value={cal.label}
                  onChange={e => setGcalList(p => p.map((c, j) => j === i ? { ...c, label: e.target.value } : c))}
                  className="w-20 border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none"
                  placeholder="이름" />
                <input value={cal.id}
                  onChange={e => setGcalList(p => p.map((c, j) => j === i ? { ...c, id: e.target.value } : c))}
                  className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none"
                  placeholder="캘린더 ID (예: yourname@gmail.com)" />
                <div className="flex gap-1">
                  {COLORS.map(c => (
                    <button key={c.key} type="button"
                      onClick={() => setGcalList(p => p.map((ci, j) => j === i ? { ...ci, color: c.key } : ci))}
                      className={`w-5 h-5 rounded-full ${c.bg} transition-transform ${cal.color === c.key ? 'scale-125 ring-2 ring-offset-1 ring-gray-400' : 'hover:scale-110'}`} />
                  ))}
                </div>
                {gcalList.length > 1 && (
                  <button onClick={() => setGcalList(p => p.filter((_, j) => j !== i))}
                    className="text-red-400 hover:text-red-600 text-xs">✕</button>
                )}
              </div>
            ))}
          </div>
          {syncMsg && (
            <p className={`text-sm px-3 py-2 rounded-lg ${syncMsg.startsWith('ok:') ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
              {syncMsg.startsWith('ok:') || syncMsg.startsWith('err:') ? syncMsg.slice(3) : syncMsg}
            </p>
          )}
          <div className="flex justify-end">
            <button onClick={syncGcal} disabled={syncing}
              className="bg-[#1B2A45] hover:bg-[#243552] disabled:opacity-50 text-white px-5 py-2 rounded-lg text-sm font-semibold transition-colors">
              {syncing ? '동기화 중...' : '저장 및 동기화'}
            </button>
          </div>
        </div>
      )}

      {/* 매월 고정 지출 관리 패널 */}
      {showExpenseMgr && (
        <div className="bg-white rounded-xl border border-red-100 p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-800">매월 고정 지출 관리</span>
            <span className="text-[11px] text-gray-400">달력에 빨간색으로 표시됩니다</span>
          </div>

          {/* 목록 */}
          <div className="space-y-1.5">
            {[...monthlyExpenses].sort((a, b) => a.day - b.day).map((exp, listIdx) => {
              const realIdx = monthlyExpenses.findIndex(e => e === exp)
              return editingExpIdx === realIdx ? (
                <div key={realIdx} className="flex items-center gap-2 bg-red-50 rounded-lg p-2.5">
                  <input
                    type="number" min={1} max={31}
                    value={expenseForm.day}
                    onChange={e => setExpenseForm(p => ({ ...p, day: e.target.value }))}
                    className="w-14 border border-red-200 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-2 focus:ring-red-300"
                    placeholder="일" />
                  <input
                    value={expenseForm.label}
                    onChange={e => setExpenseForm(p => ({ ...p, label: e.target.value }))}
                    className="flex-1 border border-red-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-red-300"
                    placeholder="항목명" />
                  <input
                    type="number"
                    value={expenseForm.amount}
                    onChange={e => setExpenseForm(p => ({ ...p, amount: e.target.value }))}
                    className="w-28 border border-red-200 rounded-lg px-2 py-1.5 text-xs text-right focus:outline-none focus:ring-2 focus:ring-red-300"
                    placeholder="금액 (없으면 빈칸)" />
                  <button
                    onClick={() => {
                      const d = parseInt(expenseForm.day)
                      if (!expenseForm.label.trim() || isNaN(d) || d < 1 || d > 31) return
                      const updated = monthlyExpenses.map((e, i) =>
                        i === realIdx ? { day: d, label: expenseForm.label.trim(), amount: expenseForm.amount !== '' ? Number(expenseForm.amount) : null } : e
                      )
                      setMonthlyExpenses(updated)
                      saveExpenses(updated)
                      setEditingExpIdx(null)
                    }}
                    className="text-xs bg-red-500 text-white px-3 py-1.5 rounded-lg hover:bg-red-600">저장</button>
                  <button
                    onClick={() => setEditingExpIdx(null)}
                    className="text-xs text-gray-400 hover:text-gray-600">취소</button>
                </div>
              ) : (
                <div key={realIdx} className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2 group">
                  <span className="text-xs font-bold text-red-500 w-8 text-center">{exp.day}일</span>
                  <span className="flex-1 text-xs text-gray-700">{exp.label}</span>
                  {exp.amount !== null && (
                    <span className="text-xs font-semibold text-red-600">{fmtAmt(exp.amount)}</span>
                  )}
                  <button
                    onClick={() => {
                      setExpenseForm({ day: String(exp.day), label: exp.label, amount: exp.amount !== null ? String(exp.amount) : '' })
                      setEditingExpIdx(realIdx)
                    }}
                    className="text-[10px] text-gray-400 hover:text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity px-1">수정</button>
                  <button
                    onClick={() => {
                      const updated = monthlyExpenses.filter((_, i) => i !== realIdx)
                      setMonthlyExpenses(updated)
                      saveExpenses(updated)
                    }}
                    className="text-[10px] text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity px-1">✕</button>
                </div>
              )
            })}
          </div>

          {/* 추가 폼 */}
          {editingExpIdx === null && (
            <div className="flex items-center gap-2 border-t border-gray-100 pt-3">
              <input
                type="number" min={1} max={31}
                value={editingExpIdx === null ? expenseForm.day : ''}
                onChange={e => setExpenseForm(p => ({ ...p, day: e.target.value }))}
                className="w-14 border border-gray-200 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-2 focus:ring-red-300"
                placeholder="일" />
              <input
                value={editingExpIdx === null ? expenseForm.label : ''}
                onChange={e => setExpenseForm(p => ({ ...p, label: e.target.value }))}
                className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-red-300"
                placeholder="항목명 입력" />
              <input
                type="number"
                value={editingExpIdx === null ? expenseForm.amount : ''}
                onChange={e => setExpenseForm(p => ({ ...p, amount: e.target.value }))}
                className="w-28 border border-gray-200 rounded-lg px-2 py-1.5 text-xs text-right focus:outline-none focus:ring-2 focus:ring-red-300"
                placeholder="금액 (선택)" />
              <button
                onClick={() => {
                  const d = parseInt(expenseForm.day)
                  if (!expenseForm.label.trim() || isNaN(d) || d < 1 || d > 31) return
                  const updated = [...monthlyExpenses, {
                    day: d,
                    label: expenseForm.label.trim(),
                    amount: expenseForm.amount !== '' ? Number(expenseForm.amount) : null,
                  }]
                  setMonthlyExpenses(updated)
                  saveExpenses(updated)
                  setExpenseForm({ day: '', label: '', amount: '' })
                }}
                className="text-xs bg-red-100 text-red-700 border border-red-200 px-3 py-1.5 rounded-lg hover:bg-red-200 font-semibold whitespace-nowrap">
                + 추가
              </button>
            </div>
          )}
        </div>
      )}

      <Planner key={reload} showOwner autoItems={expenseItems} toolbar={
        <>
          <button type="button" onClick={() => setShowExpenseMgr(!showExpenseMgr)} className={tool(showExpenseMgr)}>고정 지출 관리</button>
          <button type="button" onClick={() => setShowGcal(!showGcal)} className={tool(gcalSaved)}>{gcalSaved ? 'Google 연동됨 ✓' : 'Google 캘린더 연동'}</button>
        </>
      } />
    </div>
  )
}
