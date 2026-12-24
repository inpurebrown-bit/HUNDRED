'use client'

// 환불 업체 재계약 — 입금액과 매출 담당자(영업/관리)를 골라 등록 (api/ops-cases/[id]/recontract)
import { useEffect, useState } from 'react'

const comma = (v: string) => { const n = v.replace(/[^0-9]/g, ''); return n ? Number(n).toLocaleString('ko-KR') : '' }

export default function RecontractBox({ caseId, company, defaultFee }: { caseId: string; company: string; defaultFee?: string }) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<'sales' | 'ops'>('sales')
  const [people, setPeople] = useState<{ id: string; name: string }[]>([])
  const [userId, setUserId] = useState('')
  const [paid, setPaid] = useState('')
  const [fee, setFee] = useState(comma(defaultFee || ''))
  const [vat, setVat] = useState(true)
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let dead = false
    setPeople([]); setUserId('')
    fetch(`/api/users?role=${type}`).then(r => r.json()).then(j => { if (!dead) setPeople(j.users || []) }).catch(() => {})
    return () => { dead = true }
  }, [open, type])

  async function submit() {
    const who = people.find(p => p.id === userId)
    if (!who || !paid) { alert('입금액과 매출 담당자를 입력해 주세요'); return }
    const supply = vat ? Math.round(Number(paid.replace(/,/g, '')) / 1.1) : Number(paid.replace(/,/g, ''))
    if (!confirm(`[재계약 등록]\n\n업체: ${company}\n입금: ${paid}원 (${date})\n${type === 'sales' ? '영업' : '관리'} 매출: ${who.name} ${supply.toLocaleString('ko-KR')}원 (부가세 제외)\n\n등록할까요?`)) return
    setBusy(true)
    try {
      const res = await fetch(`/api/ops-cases/${caseId}/recontract`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, user_id: userId, paid, contract_fee: fee, vat_included: vat, date }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { alert(j.error || '저장 실패'); setBusy(false); return }
      alert('재계약 등록 완료')
      window.location.reload()
    } catch { alert('네트워크 오류'); setBusy(false) }
  }

  const input = 'w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs bg-white'
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)}
      className="w-full py-2.5 rounded-xl bg-[#0b2140] hover:bg-[#1B2A45] text-white text-xs font-bold">
      재계약 (환불 후 다시 입금)
    </button>
  )
  return (
    <div className="border border-[#0b2140]/30 rounded-xl p-3 space-y-2 bg-[#f7f9fc]">
      <p className="text-xs font-bold text-[#0b2140]">재계약 등록</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-gray-500">입금액
          <input className={input} inputMode="numeric" value={paid} onChange={e => setPaid(comma(e.target.value))} />
        </label>
        <label className="text-[11px] text-gray-500">총 계약금
          <input className={input} inputMode="numeric" value={fee} onChange={e => setFee(comma(e.target.value))} />
        </label>
        <label className="text-[11px] text-gray-500">입금일
          <input type="date" className={input} value={date} onChange={e => setDate(e.target.value)} />
        </label>
        <label className="flex items-end gap-1.5 text-[11px] text-gray-600 pb-2">
          <input type="checkbox" checked={vat} onChange={e => setVat(e.target.checked)} />부가세 포함 금액
        </label>
      </div>
      <div className="flex gap-1.5">
        {(['sales', 'ops'] as const).map(t => (
          <button key={t} type="button" onClick={() => setType(t)}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold border ${type === t ? 'bg-[#0b2140] text-white border-[#0b2140]' : 'bg-white text-gray-500 border-gray-200'}`}>
            {t === 'sales' ? '영업 매출' : '관리팀 매출'}
          </button>
        ))}
      </div>
      <select className={input} value={userId} onChange={e => setUserId(e.target.value)}>
        <option value="">누구 매출로 잡을지 선택</option>
        {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <p className="text-[10px] text-gray-400">관리실장 총 매출 5%는 어느 쪽을 골라도 자동으로 들어갑니다.</p>
      <div className="flex gap-1.5">
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 rounded-lg bg-gray-200 text-gray-700 text-xs font-bold">취소</button>
        <button type="button" onClick={submit} disabled={busy} className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold">
          {busy ? '저장 중…' : '재계약 등록'}
        </button>
      </div>
    </div>
  )
}
