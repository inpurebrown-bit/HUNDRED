'use client'

import { useEffect, useState } from 'react'

// 주황이 비상 정지 — 누르면 대기·작성·전송 중인 모든 작업을 취소하고 주황이가 새 일을 못 받게 막는다. 다시 누르면 재개.
export default function AgentStopButton({ compact }: { compact?: boolean }) {
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [since, setSince] = useState('')
  useEffect(() => {
    let alive = true
    const load = () => fetch('/api/agent-stop').then(r => r.json()).then(j => {
      if (alive && typeof j.on === 'boolean') {
        setOn(j.on)
        setSince(j.on && j.at ? new Date(j.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '')
      }
    }).catch(() => {})
    load(); const t = setInterval(load, 20000)
    return () => { alive = false; clearInterval(t) }
  }, [])
  if (on === null) return null
  async function toggle() {
    const next = !on
    if (!window.confirm(next ? '주황이를 비상 정지할까요?\n대기·작성·전송 중인 모든 작업이 취소되고, 풀기 전까지 주황이가 새 작업을 받지 않습니다.\n(이미 카톡 창에서 보내는 중인 한 건은 못 막을 수 있습니다)' : '비상 정지를 풀고 주황이를 다시 움직이게 할까요?')) return
    setBusy(true)
    try {
      const r = await fetch('/api/agent-stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: next }) })
      const j = await r.json()
      if (!r.ok) window.alert(j.error || '처리 실패'); else { setOn(!!j.on); if (next) window.alert(`비상 정지했습니다. 취소된 작업 ${j.canceled || 0}건`) }
    } catch { window.alert('네트워크 오류') }
    setBusy(false)
  }
  return (
    <button type="button" onClick={toggle} disabled={busy}
      className={'font-black rounded-lg border disabled:opacity-50 whitespace-nowrap shrink-0 ' + (compact ? 'text-[10.5px] px-2 py-1 ' : 'text-[12px] px-3 py-1.5 ') + (on ? 'bg-rose-600 text-white border-rose-700 animate-pulse' : 'bg-white text-rose-600 border-rose-300 hover:bg-rose-50')}>
      {on ? <>🔓 비상정지 해제<span className="hidden sm:inline"> · 지금 정지 중{since ? ` (${since}~)` : ''}</span></> : <>🛑<span className="hidden sm:inline"> 주황이 비상정지</span><span className="sm:hidden"> 정지</span></>}
    </button>
  )
}
