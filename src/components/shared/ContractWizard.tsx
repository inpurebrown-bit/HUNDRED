'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import HandoverDocs from '@/components/shared/HandoverDocs'

// 계약서(한글 파일) 만들기 — 인콜카드 우측 상단의 "계약서" 버튼에서 연다.
// 카드에 있는 값은 미리 채워 두고, 나머지만 입력하면 헌드레드 서식의 .hwpx 가 내려받아진다.
export interface ContractPrefill {
  company?: string; ceo?: string; address?: string; bizNo?: string
  managerName?: string; managerPhone?: string
  type?: 'fee' | 'nofee'; feePercent?: string
  customerId?: string; opsCaseId?: string
}

// 별지 1 업무 목록 (서버 생성기의 ITEM_ROWS 와 같은 키)
const ITEMS: { key: string; label: string; required?: boolean }[] = [
  { key: 'diag', label: '경영진단 및 자문', required: true },
  { key: 'venture', label: '벤처기업확인' },
  { key: 'lab', label: '기업부설연구소(연구개발전담부서) 설립 신고' },
  { key: 'inno', label: '이노비즈(기술혁신형 중소기업)' },
  { key: 'main', label: '메인비즈(경영혁신형 중소기업)' },
  { key: 'plan', label: '정부지원사업 사업계획서 작성' },
  { key: 'patent', label: '특허 가출원용 자료 작성' },
  { key: 'rnd', label: 'R&D 과제 사업계획서 작성' },
]

const inp = 'w-full border-[1.5px] border-gray-200 rounded-xl px-3 py-2 text-[14px] text-[#0b2140] bg-white outline-none focus:border-[#b8995a]'
const num = (v: string) => parseInt(String(v).replace(/[^0-9]/g, ''), 10) || 0
const fmt = (n: number) => (n ? n.toLocaleString('ko-KR') : '')

export default function ContractWizard({ prefill, onClose, onDone, onDocs }: { prefill: ContractPrefill; onClose: () => void; onDone?: () => void; onDocs?: () => void }) {
  const { data: session } = useSession()
  const isCeo = (session?.user as any)?.role === 'ceo'
  // 계약은 1년 관리비(선금·잔금) 한 가지뿐 — 선금+잔금이 착수금. 세무기장(제휴)을 쓰면 선금 50만원은 납부된 것으로 갈음한다
  const type = 'v2' as const
  const [bookkeeping, setBookkeeping] = useState(false)
  const [total, setTotal] = useState('')   // 총 착수금(부가세 별도) — 선금 + 잔금
  const [prepay, setPrepay] = useState('')
  const [balance, setBalance] = useState('')
  const [company, setCompany] = useState(prefill.company || '')
  const [ceo, setCeo] = useState(prefill.ceo || '')
  const [address, setAddress] = useState(prefill.address || '')
  const [bizNo, setBizNo] = useState(prefill.bizNo || '')
  const [managerName, setManagerName] = useState(prefill.managerName || '')
  const [managerPhone, setManagerPhone] = useState(prefill.managerPhone || '')
  const [date, setDate] = useState(new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10))
  const [on, setOn] = useState<Record<string, boolean>>({})
  const [amt, setAmt] = useState<Record<string, string>>({})
  const [defaults, setDefaults] = useState<Record<string, number>>({})   // 대표가 정한 기본 금액 (체크하면 이 값이 채워진다)
  const [postCare, setPostCare] = useState(false)
  const [postPct, setPostPct] = useState('')
  const [pLine, setPLine] = useState(false)
  const [clauses, setClauses] = useState('')
  const [blankMode, setBlankMode] = useState(false)   // 공계약서: 입력 없이 선금·잔금 서식만 PDF 로 (미팅용)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  // 이 카드에서 지난번에 만든 계약서의 입력 내용 — 있으면 그대로 다시 채운다 (고쳐서 다시 뽑을 수 있게)
  const [draftNote, setDraftNote] = useState('')
  const downOnBackdrop = useRef(false)   // 글자를 드래그하다 바깥에서 놓아도 창이 닫히지 않게 — 처음 누른 곳이 바깥일 때만 닫는다
  const hasDraft = useRef(false)   // 지난번 입력이 있으면 그 담당자를 그대로 쓴다
  useEffect(() => {
    const q = new URLSearchParams()
    if (prefill.customerId) q.set('customerId', prefill.customerId)
    if (prefill.opsCaseId) q.set('opsCaseId', prefill.opsCaseId)
    if (!q.toString()) return
    fetch('/api/contract/generate?' + q.toString()).then(r => r.json()).then(j => {
      const d = j?.draft
      if (!d) return
      if (d.type === 'v2') { setBookkeeping(!!d.bookkeeping); setPrepay(d.prepay ? fmt(Number(d.prepay)) : ''); setBalance(d.balance ? fmt(Number(d.balance)) : ''); setTotal(fmt((Number(d.prepay) || 0) + (Number(d.balance) || 0))) }
      const c = d.client || {}
      setCompany(c.company || ''); setCeo(c.ceo || ''); setAddress(c.address || ''); setBizNo(c.bizNo || '')
      setManagerName(c.managerName || ''); setManagerPhone(c.managerPhone || '')
      if (d.contractDate) setDate(d.contractDate)
      const o: Record<string, boolean> = {}, a: Record<string, string> = {}
      for (const [k, v] of Object.entries(d.items || {}) as [string, any][]) { o[k] = !!v?.on; a[k] = v?.on && v.amount ? fmt(Number(v.amount)) : '' }
      setOn(o); setAmt(a)
      setPostCare(!!d.postCare?.on); setPostPct(d.postCare?.percent ? String(d.postCare.percent) : '')
      setPLine(!!d.pLine); setClauses((d.extraClauses || []).join('\n'))
      hasDraft.current = true
      setDraftNote(`지난번에 입력한 내용을 그대로 불러왔습니다 (${d.savedBy || ''} · ${d.savedAt ? new Date(d.savedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}). 고친 뒤 다시 생성하세요.`)
    }).catch(() => {})
  }, [prefill.customerId, prefill.opsCaseId])

  // 사업자등록증에서 읽은 값. 방금 올린 것(fresh)은 칸을 덮어 쓰고, 예전에 읽어 둔 것은 지난 계약서 입력이 없을 때만 채운다
  function applyBiz(info: { company?: string; ceo?: string; bizNo?: string; address?: string }, fresh: boolean) {
    if (!fresh && hasDraft.current) return
    if (info.company) setCompany(info.company)
    if (info.ceo) setCeo(info.ceo)
    if (info.address) setAddress(info.address)
    const n = String(info.bizNo || '').replace(/[^0-9]/g, '')
    if (n.length === 10) setBizNo(n.slice(0, 3) + '-' + n.slice(3, 5) + '-' + n.slice(5))
  }

  // 대표가 정한 기본 금액, 마지막에 쓴 담당자 연락처
  useEffect(() => {
    fetch('/api/contract/settings').then(r => r.json()).then(j => {
      setDefaults(j?.settings?.itemAmounts || {})
    }).catch(() => {})
    // 처음 만들 때 담당자는 지금 로그인한 본인(이름·연락처). 다른 사람 계약서를 만들어 줄 때는 직접 고치면 된다
    fetch('/api/profile').then(r => r.json()).then(j => {
      const pr = j?.profile
      if (!pr || hasDraft.current) return
      if (pr.name) setManagerName(pr.name)
      if (pr.phone) setManagerPhone(pr.phone)
    }).catch(() => {})
    try { if (!prefill.managerPhone) { const v = localStorage.getItem('contract_manager_phone'); if (v) setManagerPhone(v) } } catch { /* 저장값 없음 */ }
  }, [prefill.managerPhone])

  // 업무를 켜면 기본 금액, 끄면 금액을 비운다
  function toggleItem(key: string, checked: boolean) {
    setOn(p => ({ ...p, [key]: checked }))
    setAmt(p => ({ ...p, [key]: checked ? fmt(Number(defaults[key]) || 0) : '' }))
  }

  const prepayN = bookkeeping ? 500000 : num(prepay)
  const balanceN = num(balance)
  const totalN = num(total)
  const sum = prepayN + balanceN                       // 착수금(공급가) = 선금 + 잔금
  // 총 착수금을 넣고 선금(또는 잔금)을 넣으면 나머지 칸은 자동으로 채운다
  const rest = (t: number, part: number) => (t > part ? fmt(t - part) : '')
  function onTotal(v: string) { const t = num(v); setTotal(fmt(t)); const p = bookkeeping ? 500000 : num(prepay); if (p) setBalance(rest(t, p)) }
  function onPrepay(v: string) { const p = num(v); setPrepay(fmt(p)); if (totalN) setBalance(rest(totalN, p)) }
  function onBalance(v: string) { const b = num(v); setBalance(fmt(b)); if (totalN && !bookkeeping) setPrepay(rest(totalN, b)) }
  function onBookkeeping(v: boolean) { setBookkeeping(v); const p = v ? 500000 : num(prepay); if (totalN && p) setBalance(rest(totalN, p)) }
  const othersSum = useMemo(() => ITEMS.reduce((t, it) => t + (!it.required && on[it.key] ? num(amt[it.key] || '') : 0), 0), [on, amt])
  const diagAmt = Math.max(0, sum - othersSum)           // 경영진단 및 자문 = 착수금에서 다른 업무를 뺀 나머지
  const vat = Math.round(sum * 0.1)

  // 계약서에 들어가는 값은 모두 입력해야 만들 수 있다 — 빠진 항목을 실시간으로 보여준다
  const digits = (v: string) => v.replace(/[^0-9]/g, '')
  const bizOk = digits(bizNo).length === 10
  const phoneOk = digits(managerPhone).length >= 9
  const missing = useMemo(() => {
    const m: string[] = []
    if (totalN <= 0) m.push('총 착수금')
    if (prepayN <= 0) m.push('선금')
    if (totalN > 0 && prepayN > 0 && sum !== totalN) m.push('선금+잔금이 총 착수금과 다름')
    if (othersSum > sum) m.push('선금+잔금이 다른 업무 금액 합계보다 작음')
    if (!company.trim()) m.push('업체명')
    if (!ceo.trim()) m.push('대표자명')
    if (!bizOk) m.push('사업자등록번호(10자리)')
    if (!address.trim()) m.push('사업장 주소')
    if (!managerName.trim()) m.push('우리 담당자')
    if (!phoneOk) m.push('담당자 연락처')
    if (!date) m.push('계약일')
    for (const it of ITEMS) if (!it.required && on[it.key] && !num(amt[it.key] || '')) m.push(it.label + ' 금액')
    if (postCare && !postPct.trim()) m.push('사후관리 %')
    return m
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalN, prepayN, sum, othersSum, company, ceo, bizNo, address, managerName, managerPhone, date, on, amt, postCare, postPct])
  const okCls = (ok: boolean) => inp + (ok ? ' !border-emerald-300' : ' !border-red-300 bg-red-50/50')
  const lab = (t: string, ok: boolean, hint?: string) => (
    <span className="text-[11.5px] text-gray-500 font-semibold">{t} {ok ? <span className="text-emerald-600">✓</span> : <span className="text-red-500">필수</span>}{hint ? <span className="font-normal text-gray-400"> {hint}</span> : null}</span>
  )

  // 공계약서 — 업체·금액·날짜를 모두 비운 서식. 미팅에서 손으로 쓰며 설명할 때 쓴다
  async function makeBlank(noBalance: boolean) {
    setErr(''); setMsg('')
    setBusy(true)
    try {
      const r = await fetch('/api/contract/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, blank: true, noBalance, format: 'pdf', customerId: prefill.customerId, opsCaseId: prefill.opsCaseId }),
      })
      if (!r.ok) { const j = await r.json().catch(() => ({})); setErr(j.error || '공계약서를 만들지 못했습니다.'); return }
      const blob = await r.blob()
      const m = (r.headers.get('Content-Disposition') || '').match(/filename\*=UTF-8''([^;]+)/)
      const name = m ? decodeURIComponent(m[1]) : '공계약서.pdf'
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      setMsg(`"${name}" 파일이 내려받아졌습니다. 출력해서 미팅에 쓰세요.`)
      onDone?.()
    } catch { setErr('네트워크 오류로 공계약서를 만들지 못했습니다.') }
    finally { setBusy(false) }
  }

  async function make(format: 'pdf' | 'hwpx' = 'pdf') {
    setErr(''); setMsg('')
    if (prepayN <= 0) { setErr('선금을 입력해 주세요.'); return }
    if (!company.trim()) { setErr('업체명을 입력해 주세요.'); return }
    if (!ceo.trim()) { setErr('대표자명을 입력해 주세요.'); return }
    if (!address.trim()) { setErr('사업장 주소를 입력해 주세요.'); return }
    if (missing.length) { setErr('입력이 안 된 항목이 있습니다: ' + missing.join(', ')); return }
    for (const it of ITEMS) if (!it.required && on[it.key] && !num(amt[it.key] || '')) { setErr(`"${it.label}"을 체크했으면 금액을 입력해 주세요. (안 하는 업무는 체크를 해제하세요)`); return }
    if (postCare && !postPct.trim()) { setErr('과제 선정 이후 사후관리는 교부 지원금의 몇 %인지 입력해 주세요.'); return }
    setBusy(true)
    try {
      const items = Object.fromEntries(ITEMS.map(it => [it.key, { on: !!(it.required || on[it.key]), amount: it.required ? diagAmt : num(amt[it.key] || '') }]))
      const r = await fetch('/api/contract/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type, prepay: prepayN, balance: balanceN, bookkeeping, contractDate: date,
          client: { company: company.trim(), ceo: ceo.trim(), address: address.trim(), bizNo: bizNo.trim(), managerName: managerName.trim(), managerPhone: managerPhone.trim() },
          items, postCare: { on: postCare, percent: postPct.trim() }, pLine,
          extraClauses: clauses.split('\n').map(s => s.trim()).filter(Boolean),
          customerId: prefill.customerId, opsCaseId: prefill.opsCaseId, format,
        }),
      })
      if (!r.ok) { const j = await r.json().catch(() => ({})); setErr(j.error || '계약서를 만들지 못했습니다.'); return }
      const blob = await r.blob()
      const cd = r.headers.get('Content-Disposition') || ''
      const m = cd.match(/filename\*=UTF-8''([^;]+)/)
      const name = m ? decodeURIComponent(m[1]) : `계약서_${company}.${format}`
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      try { if (managerPhone.trim()) localStorage.setItem('contract_manager_phone', managerPhone.trim()) } catch { /* 저장 불가 */ }
      setMsg(`"${name}" 파일이 내려받아졌습니다. 내용을 확인한 뒤 모두싸인에 올려 주세요. (타임스탬프에 기록됨 · 입력한 내용은 저장되어 다시 열면 그대로 나옵니다)`)
      onDone?.()
    } catch { setErr('네트워크 오류로 계약서를 만들지 못했습니다.') }
    finally { setBusy(false) }
  }

  const chip = (active: boolean) => `px-4 py-2.5 rounded-xl text-[14px] font-bold border-2 transition-colors ${active ? 'bg-[#0b2140] text-white border-[#0b2140]' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`
  const sec = 'text-[12.5px] font-black text-[#0b2140] mb-2 flex items-center gap-2'
  const step = (n: number) => <span className="w-5 h-5 rounded-full bg-[#b8995a] text-white text-[11px] font-black inline-flex items-center justify-center">{n}</span>

  return (
    <div className="fixed inset-0 z-[400] bg-black/60 flex items-center justify-center p-3" onMouseDown={e => { downOnBackdrop.current = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && downOnBackdrop.current) onClose(); downOnBackdrop.current = false }}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[94vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between bg-gradient-to-br from-[#0e2446] to-[#0a1b36] shrink-0">
          <div>
            <p className="text-[10px] tracking-[0.25em] text-[#C5A258] font-semibold">CONTRACT</p>
            <h2 className="text-white font-bold text-base">계약서 만들기 (PDF)</h2>
          </div>
          <button onClick={onClose} className="text-white/60 hover:text-white text-lg">✕</button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          <div className="flex gap-2 rounded-2xl bg-gray-100 p-1">
            <button type="button" onClick={() => setBlankMode(false)} className={`flex-1 py-2 rounded-xl text-[13px] font-bold transition-colors ${!blankMode ? 'bg-white text-[#0b2140] shadow' : 'text-gray-500'}`}>업체 정보 넣어서 만들기</button>
            <button type="button" onClick={() => setBlankMode(true)} className={`flex-1 py-2 rounded-xl text-[13px] font-bold transition-colors ${blankMode ? 'bg-white text-[#0b2140] shadow' : 'text-gray-500'}`}>공계약서 (빈 서식 · 미팅용)</button>
          </div>
          {blankMode && <p className="text-[12.5px] text-gray-500 -mt-2">업체명·금액·날짜가 모두 빈칸인 계약서입니다. 아래 버튼에서 잔금 있는 버전 또는 없는 버전을 골라 받으세요.</p>}
          {!blankMode && <div>
            <p className={sec}>{step(1)} 계약 구분 <span className="font-normal text-gray-400">(계약은 모두 선금·잔금 방식입니다)</span></p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={chip(!bookkeeping)} onClick={() => onBookkeeping(false)}>선금 + 잔금</button>
              <button type="button" className={chip(bookkeeping)} onClick={() => onBookkeeping(true)}>세무기장 이용 (선금 50만원 갈음) + 잔금</button>
            </div>
            {bookkeeping && <p className="text-[12px] text-gray-500 mt-1.5">세무기장을 제휴 업체로 옮기면 선금 50만원은 납부된 것으로 처리됩니다. 고객에게는 잔금만 받으면 됩니다.</p>}
          </div>}

          {!blankMode && <>
          <div>
            <p className={sec}>{step(2)} 업체 정보 <span className="font-normal text-gray-400">(사업자등록증을 넣으면 채워집니다 · 달라진 내용은 고치세요)</span></p>
            {(prefill.customerId || prefill.opsCaseId) && (
              <div className="mb-3"><HandoverDocs customerId={prefill.customerId} opsCaseId={prefill.opsCaseId} only={['biz_reg']} onRead={applyBiz} onUploaded={onDocs} /></div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2">{lab('업체명', !!company.trim())}<input className={okCls(!!company.trim())} value={company} onChange={e => setCompany(e.target.value)} /></label>
              <label>{lab('대표자명', !!ceo.trim())}<input className={okCls(!!ceo.trim())} value={ceo} onChange={e => setCeo(e.target.value)} /></label>
              <label>{lab('사업자등록번호', bizOk, bizNo && !bizOk ? '(숫자 10자리)' : '')}<input className={okCls(bizOk)} inputMode="numeric" value={bizNo} onChange={e => { const d = digits(e.target.value).slice(0, 10); setBizNo(d.length > 5 ? d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5) : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d) }} placeholder="000-00-00000" /></label>
              <label className="col-span-2">{lab('사업장 주소', !!address.trim())}<input className={okCls(!!address.trim())} value={address} onChange={e => setAddress(e.target.value)} placeholder="사업자등록증에 적힌 주소" /></label>
              <label>{lab('우리 담당자', !!managerName.trim(), '(기본: 나)')}<input className={okCls(!!managerName.trim())} value={managerName} onChange={e => setManagerName(e.target.value)} /></label>
              <label>{lab('담당자 연락처', phoneOk)}<input className={okCls(phoneOk)} inputMode="tel" value={managerPhone} onChange={e => setManagerPhone(e.target.value)} placeholder="010-0000-0000" /></label>
              <label>{lab('계약일', !!date, '(오늘 · 수정 가능)')}<input type="date" className={okCls(!!date)} value={date} onChange={e => setDate(e.target.value)} /></label>
            </div>
          </div>

          <div>
            <p className={sec}>{step(3)} 착수금 · 선금 · 잔금 <span className="font-normal text-gray-400">(총 착수금과 선금을 넣으면 잔금은 자동 계산)</span></p>
            <div className="grid grid-cols-3 gap-2 mb-2">
              <label>{lab('총 착수금', totalN > 0, '(부가세 별도)')}<input className={okCls(totalN > 0)} inputMode="numeric" value={total} onChange={e => onTotal(e.target.value)} placeholder="예) 2,000,000" /></label>
              <label>{lab('선금', prepayN > 0)}<input className={okCls(prepayN > 0)} inputMode="numeric" disabled={bookkeeping} value={bookkeeping ? '500,000' : prepay} onChange={e => onPrepay(e.target.value)} placeholder="예) 500,000" /></label>
              <label>{lab('잔금', true, '(90일 이내)')}<input className={inp} inputMode="numeric" value={balance} onChange={e => onBalance(e.target.value)} placeholder="없으면 비움" /></label>
            </div>
            <div className="rounded-xl bg-[#0b2140] text-white px-4 py-3 text-[13.5px] tabular-nums mb-3">착수금 <b className="text-[#e8c97a]">{sum.toLocaleString('ko-KR')}</b>원 <span className="text-white/60">(선금 {prepayN.toLocaleString('ko-KR')} + 잔금 {balanceN.toLocaleString('ko-KR')}) · 부가세 {vat.toLocaleString('ko-KR')}원 별도 → 총 {(sum + vat).toLocaleString('ko-KR')}원</span></div>
            {sum > 0 && <p className="text-[12px] text-gray-500 mb-3 leading-relaxed">계약서 특약에 자동으로 들어갑니다: &ldquo;{balanceN > 0 ? (bookkeeping ? `세무기장 서비스를 이용하므로 선금 ${prepayN.toLocaleString('ko-KR')}원은 납부된 것으로 처리하고, 나머지 잔금 ${balanceN.toLocaleString('ko-KR')}원은 계약 체결일로부터 90일 이내에 지급` : `선금 ${prepayN.toLocaleString('ko-KR')}원만 먼저 받고, 나머지 잔금 ${balanceN.toLocaleString('ko-KR')}원은 계약 체결일로부터 90일 이내에 지급`) : `착수금 ${sum.toLocaleString('ko-KR')}원은 계약 체결 시 선금으로 전액 지급`}&rdquo;</p>}
            <p className={sec}>수행 업무 <span className="font-normal text-gray-400">(경영진단 및 자문은 착수금에서 다른 업무를 뺀 금액으로 자동 계산됩니다)</span></p>
            <div className="rounded-2xl border border-gray-100 divide-y divide-gray-50">
              {ITEMS.map(it => {
                const checked = !!(it.required || on[it.key])
                return (
                  <div key={it.key} className="flex items-center gap-3 px-3 py-2">
                    <input type="checkbox" checked={checked} disabled={it.required} onChange={e => toggleItem(it.key, e.target.checked)} className="w-4 h-4" />
                    <span className={`flex-1 text-[13.5px] ${checked ? 'font-bold text-[#0b2140]' : 'text-gray-400 line-through'}`}>{it.label}</span>
                    <div className="flex items-center gap-1 w-40">
                      <input disabled={!checked || !!it.required} value={it.required ? fmt(diagAmt) : (amt[it.key] || '')} onChange={e => setAmt(p => ({ ...p, [it.key]: fmt(num(e.target.value)) }))} inputMode="numeric" placeholder="금액" className={'w-full text-right tabular-nums border-[1.5px] rounded-lg px-2 py-1.5 text-[13.5px] outline-none focus:border-[#b8995a] disabled:bg-gray-50 disabled:text-gray-300 ' + (checked && !num(amt[it.key] || '') ? 'border-red-300 bg-red-50/50' : 'border-gray-200')} />
                      <span className="text-[12px] text-gray-400">원</span>
                    </div>
                  </div>
                )
              })}
              <div className="flex items-center gap-3 px-3 py-2">
                <input type="checkbox" checked={postCare} onChange={e => { setPostCare(e.target.checked); if (!e.target.checked) setPostPct('') }} className="w-4 h-4" />
                <span className={`flex-1 text-[13.5px] ${postCare ? 'font-bold text-[#0b2140]' : 'text-gray-400 line-through'}`}>과제 선정 이후 사후관리 <span className="font-normal text-gray-400">(P라인·사후관리 계약에만 체크 — 일반 계약은 체크하지 마세요)</span></span>
                <div className="flex items-center gap-1 w-40 justify-end text-[13px] text-gray-500">교부 지원금의 <input disabled={!postCare} value={postPct} onChange={e => setPostPct(e.target.value.replace(/[^0-9.]/g, ''))} className={'w-12 text-center border-[1.5px] rounded-lg px-1 py-1.5 outline-none focus:border-[#b8995a] disabled:bg-gray-50 ' + (postCare && !postPct.trim() ? 'border-red-300 bg-red-50/50' : 'border-gray-200')} /> %</div>
              </div>
              <div className="flex items-center gap-3 px-3 py-2">
                <input type="checkbox" checked={pLine} onChange={e => setPLine(e.target.checked)} className="w-4 h-4" />
                <span className={`flex-1 text-[13.5px] ${pLine ? 'font-bold text-[#0b2140]' : 'text-gray-400 line-through'}`}>P라인(프리미엄) <span className="font-normal text-gray-400">사업계획서·접수 지원·사후관리</span></span>
              </div>
            </div>
            <p className="text-[12.5px] text-gray-500 mt-2 tabular-nums">합계 <b>{sum.toLocaleString('ko-KR')}</b>원 + 부가세 {vat.toLocaleString('ko-KR')}원 = <b className="text-[#0b2140]">착수금 {(sum + vat).toLocaleString('ko-KR')}원</b> <span className="text-gray-400">(P라인·사후관리는 합계에 넣지 않습니다)</span></p>
          </div>

          <div>
            <p className={sec}>{step(4)} 추가 특약 <span className="font-normal text-gray-400">(없으면 비워 두세요 · 한 줄에 하나)</span></p>
            <textarea value={clauses} onChange={e => setClauses(e.target.value)} rows={3} placeholder="예) 착수금은 계약일로부터 3일 이내에 입금한다." className="w-full border-[1.5px] border-gray-200 rounded-xl px-3 py-2 text-[13.5px] outline-none focus:border-[#b8995a] resize-none" />
          </div>
          </>}

          {draftNote && <p className="text-[12.5px] font-semibold text-sky-700 bg-sky-50 rounded-xl px-3 py-2">{draftNote}</p>}
          {err && <p className="text-[13px] font-bold text-[#b3261e] bg-[#fde7e3] rounded-xl px-3 py-2">{err}</p>}
          {msg && <p className="text-[13px] font-bold text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">{msg}</p>}
        </div>

        {!blankMode && missing.length > 0 && <p className="px-5 pt-3 text-[12.5px] font-bold text-[#b3261e] shrink-0">입력이 안 된 항목 {missing.length}개: {missing.join(' · ')}</p>}
        <div className="px-5 py-4 border-t border-gray-100 flex gap-2 shrink-0">
          <button onClick={onClose} className="flex-1 border border-gray-200 text-gray-600 py-3 rounded-xl text-sm font-semibold hover:bg-gray-50">닫기</button>
          {blankMode ? <>
            <button onClick={() => makeBlank(false)} disabled={busy} className="flex-[1.5] bg-gradient-to-r from-[#0b2140] to-[#4a5a9a] text-white py-3 rounded-xl text-sm font-bold disabled:opacity-50">{busy ? '만드는 중…' : '잔금 있는 버전'}</button>
            <button onClick={() => makeBlank(true)} disabled={busy} className="flex-[1.5] bg-gradient-to-r from-[#8a6d2f] to-[#b8995a] text-white py-3 rounded-xl text-sm font-bold disabled:opacity-50">{busy ? '만드는 중…' : '잔금 없는 버전'}</button>
          </> : <>
          {isCeo && <button onClick={() => make('hwpx')} disabled={busy || missing.length > 0} className="px-3 border border-gray-200 text-gray-500 py-3 rounded-xl text-[12px] font-semibold hover:bg-gray-50 disabled:opacity-50">한글 파일(대표)</button>}
          <button onClick={() => make('pdf')} disabled={busy || missing.length > 0} className="flex-[2] bg-gradient-to-r from-[#0b2140] to-[#4a5a9a] text-white py-3 rounded-xl text-sm font-bold disabled:opacity-50">{busy ? '만드는 중…' : missing.length ? '입력을 모두 채우면 생성할 수 있어요' : '계약서 생성 (PDF 다운로드)'}</button>
          </>}
        </div>
      </div>
    </div>
  )
}
