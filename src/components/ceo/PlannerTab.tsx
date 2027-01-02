'use client'

import { useEffect, useRef, useState } from 'react'
import { DEFAULT_ASM, calcPlan, planHire, type Assumptions, type Stats, type Team, type HirePlan } from '@/lib/plannerCalc'
import type { MonthPnl } from '@/lib/pnlCalc'

// ─────────────────────────────────────────────────────────────
// 플래너 — ① 제후 매출이 이만큼이면 윤지 매출·인건비·내 손익
//          ② 상황별 표
//          ③ 2차 영업팀 · 1차 발굴팀을 언제 뽑나
// 관리 매출 비율·기타 지출·발굴 승인 수는 월 정산 기록에서, 대출 납부액은 개인재무에서 가져온다.
// ─────────────────────────────────────────────────────────────

interface Saved {
  asm?: Partial<Assumptions>; simRev?: number
  salesN?: number; digN?: number | null; leader?: boolean; cash?: number
  addSales?: number; addDig?: number
  over?: Partial<Stats>
}

const sign = (v: number) => (v < 0 ? '−' : '')
const man = (v: number) => {
  const a = Math.abs(Math.round(v))
  if (a >= 100000000) return sign(v) + parseFloat((a / 100000000).toFixed(2)) + '억'
  return sign(v) + Math.round(a / 10000).toLocaleString() + '만'
}
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0)
const tone = (v: number) => (v >= 0 ? 'text-emerald-600' : 'text-rose-600')
const ymAfter = (months: number) => {
  const d = new Date(Date.now() + 9 * 3600 * 1000)
  const t = d.getUTCFullYear() * 12 + d.getUTCMonth() + months
  return `${Math.floor(t / 12)}년 ${(t % 12) + 1}월`
}

function Stepper({ label, value, onChange, min = 0 }: { label: string; value: number; onChange: (v: number) => void; min?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-[12px] text-gray-500">{label}</span>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} className="w-7 h-7 rounded-lg bg-gray-100 font-bold text-[#0b2140]">−</button>
      <b className="w-7 text-center text-[#0b2140] tabular-nums">{value}</b>
      <button type="button" onClick={() => onChange(Math.min(30, value + 1))} className="w-7 h-7 rounded-lg bg-gray-100 font-bold text-[#0b2140]">+</button>
      <span className="text-[12px] text-gray-500">명</span>
    </span>
  )
}

function NumInput({ value, onChange, unit, scale = 1 }: { value: number; onChange: (v: number) => void; unit: string; scale?: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <input inputMode="numeric" value={value ? Math.round(value / scale).toLocaleString() : ''} placeholder="0"
        onChange={e => onChange((parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0) * scale)}
        className="w-24 border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-right tabular-nums focus:outline-none" />
      <span className="text-[11px] text-gray-400 w-8">{unit}</span>
    </span>
  )
}

function Head({ no, title, sub, color }: { no: string; title: string; sub?: string; color: string }) {
  return (
    <div className="flex items-center gap-3 mb-4">
      <span className="w-9 h-9 rounded-xl text-white text-base font-black flex items-center justify-center shrink-0" style={{ background: color }}>{no}</span>
      <div>
        <h3 className="text-[17px] font-black text-[#0b2140] leading-tight">{title}</h3>
        {sub && <p className="text-[12px] text-gray-500 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

export default function PlannerTab() {
  const [loading, setLoading] = useState(true)
  const [months, setMonths] = useState<MonthPnl[]>([])
  const [digApproved, setDigApproved] = useState<number[]>([])
  const [loan, setLoan] = useState(0)
  const [heads, setHeads] = useState({ dig: 1 })

  const [asm, setAsm] = useState<Assumptions>({ ...DEFAULT_ASM })
  const [simRev, setSimRev] = useState(8_000_000)
  const [salesN, setSalesN] = useState(1)
  const [digN, setDigN] = useState<number | null>(null)
  const [leader, setLeader] = useState(false)
  const [cash, setCash] = useState(0)
  const [addSales, setAddSales] = useState(2)
  const [addDig, setAddDig] = useState(1)
  const [over, setOver] = useState<Partial<Stats>>({})
  const [showAsm, setShowAsm] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const loaded = useRef(false)

  useEffect(() => {
    let dead = false
    const get = (u: string) => fetch(u, { cache: 'no-store' }).then(r => r.json()).catch(() => null)
    Promise.all([get('/api/analytics/pnl'), get('/api/personal-finance'), get('/api/planner/settings')]).then(async ([pnl, pf, st]) => {
      const ms: MonthPnl[] = pnl?.months || []
      const done = ms.filter(m => m.ym < (pnl?.currentMonth || '') && m.quality === 'ok')
      // 발굴 1명이 한 달에 실제로 승인받은 DB — 최근 3개월, 적응 중(월 60건 미만)인 기록은 뺀다
      const recs = await Promise.all(done.slice(-3).map(m => get(`/api/payroll?year_month=${m.ym}`)))
      if (dead) return
      const approved: number[] = []
      for (const r of recs) for (const d of (r?.record?.employees?.dig_employees || [])) {
        const c = Number(d?.approved_count) || 0
        if (c >= 60 && !d?.resign_date) approved.push(c)
      }
      setDigApproved(approved)
      setMonths(done)
      setHeads({ dig: done.length ? done[done.length - 1].headcount.dig : 1 })
      const emp = pf?.record?.employees
      const loans: any[] = Array.isArray(emp?.loans) ? emp.loans : []
      const m = String(emp?.phaseLabels?.[0] || '').match(/(\d{2,4})\s*년\s*(\d{1,2})\s*월/)
      const now = new Date(Date.now() + 9 * 3600 * 1000)
      const inPhase1 = !m || now.getUTCFullYear() * 12 + now.getUTCMonth() + 1 <= (Number(m[1]) < 100 ? 2000 + Number(m[1]) : Number(m[1])) * 12 + Number(m[2])
      setLoan(loans.reduce((s, l) => s + (Number(inPhase1 || l.p2_same ? l.p1_monthly : l.p2_monthly) || 0), 0))
      const v: Saved | null = st?.value || null
      if (v) {
        if (v.asm) setAsm(a => {
          const next = { ...a }
          for (const k of Object.keys(next) as (keyof Assumptions)[]) if (typeof v.asm![k] === 'number') next[k] = v.asm![k] as number
          return next
        })
        if (typeof v.simRev === 'number') setSimRev(v.simRev)
        if (typeof v.salesN === 'number') setSalesN(v.salesN)
        if (typeof v.digN === 'number') setDigN(v.digN)
        if (typeof v.leader === 'boolean') setLeader(v.leader)
        if (typeof v.cash === 'number') setCash(v.cash)
        if (typeof v.addSales === 'number') setAddSales(v.addSales)
        if (typeof v.addDig === 'number') setAddDig(v.addDig)
        if (v.over) setOver(v.over)
      }
      loaded.current = true
      setLoading(false)
    })
    return () => { dead = true }
  }, [])

  useEffect(() => {
    if (!loaded.current) return
    const t = setTimeout(() => {
      const value: Saved = { asm, simRev, salesN, digN, leader, cash, addSales, addDig, over }
      fetch('/api/planner/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value }) })
        .then(r => setSaveMsg(r.ok ? '자동 저장됨' : '저장 실패')).catch(() => setSaveMsg('저장 실패'))
    }, 900)
    return () => clearTimeout(t)
  }, [asm, simRev, salesN, digN, leader, cash, addSales, addDig, over])

  if (loading) return <div className="text-center py-16 text-gray-400 text-sm">불러오는 중...</div>

  // ── 통계 (최근 6개월 마감분) ──
  const six = months.slice(-6)
  const sumS = six.reduce((s, m) => s + m.salesRev, 0)
  const auto: Stats = {
    opsRatio: sumS > 0 ? six.reduce((s, m) => s + m.opsRev, 0) / sumS : 0.6,
    office: months.length ? months[months.length - 1].costs.rent + months[months.length - 1].costs.mgmt : 1050000,
    etc: Math.round(avg(six.map(m => m.costs.fixed + m.costs.extra))),
    loan,
    digPer: digApproved.length ? Math.round(avg(digApproved)) : 130,
  }
  const stats: Stats = { ...auto, ...over }
  const salesAvg3 = Math.round(avg(months.slice(-3).map(m => m.salesRev)) / 100000) * 100000
  const team: Team = { jehu: simRev, sales: Math.max(1, salesN), dig: digN ?? heads.dig, leader }
  const p = calcPlan(asm, stats, team)
  const others = team.sales - 1
  const setA = (k: keyof Assumptions, v: number) => setAsm(a => ({ ...a, [k]: v }))
  const card = 'bg-white rounded-2xl border border-gray-200 p-4 md:p-6 shadow-sm'

  const flow: { l: string; v: number; note: string; strong?: boolean }[] = [
    { l: '영업 매출', v: p.salesRev, note: others > 0 ? `제후 ${man(simRev)} + 다른 영업 ${others}명 × ${man(asm.newSalesRev)}` : '제후 선금 매출' },
    { l: '윤지 매출 (관리)', v: p.opsRev, note: `영업 매출 × ${Math.round(stats.opsRatio * 100)}% (최근 6개월 비율)` },
    { l: '총 매출', v: p.rev, note: '', strong: true },
    { l: '영업 인센', v: -p.salesPay, note: `제후 ${Math.round(p.jehuRate * 100)}% 구간` },
    { l: '윤지 급여', v: -p.opsPay, note: `기본 ${man(asm.opsBase)} + 총 매출 ${Math.round(asm.chiefRate * 1000) / 10}%` },
    { l: '발굴 급여', v: -p.digPay, note: `${team.dig}명 × ${man(asm.digBase)}` },
    ...(team.leader ? [{ l: '영업팀장', v: -p.leaderPay, note: `기본 ${man(asm.leaderBase)} + 팀 매출 ${Math.round(asm.leaderRate * 100)}%` }] : []),
    { l: 'DB 구입', v: -p.dbCost, note: p.dbCost > 0 ? `필요 ${p.dbNeed}건 − 발굴 ${p.dbSupply}건` : `발굴 ${p.dbSupply}건으로 충분 (필요 ${p.dbNeed}건)` },
    { l: '임대·관리비', v: -p.office, note: '' },
    { l: '고정·기타 지출', v: -p.etc, note: '최근 6개월 월 평균' },
    { l: '세금', v: -p.tax, note: `매출의 ${Math.round(asm.taxRate * 100)}%` },
    { l: '회사 손익', v: p.company, note: '', strong: true },
    { l: '내 개인 지출', v: -p.personal, note: `카드 ${man(asm.card)} · 월세 ${man(asm.living)} · 대출 ${man(stats.loan + asm.extraInterest)}` },
    { l: '내 손익', v: p.mine, note: '', strong: true },
    { l: '결혼·확장 모으기', v: -p.goals, note: `${man(asm.marry)} + ${man(asm.expand)}` },
    { l: '다 떼고 남는 돈', v: p.final, note: '', strong: true },
  ]

  const levels = Array.from(new Set([300, 500, 800, 1000, 1500, 2000, 2500, Math.round(simRev / 10000)])).sort((a, b) => a - b)

  // ── 채용 ──
  const digHire = planHire(asm, stats, team, 'dig', addDig, cash, 2)
  const salesHire = planHire(asm, stats, team, 'sales', addSales, cash, 1)
  // 발굴 DB 로 감당되는 영업 인원 (5% 모자란 정도는 감당으로 본다)
  const coverSales = asm.dbPerSales > 0 ? Math.floor(team.dig * stats.digPer * 1.05 / asm.dbPerSales) : 0
  const digShort = team.sales > coverSales
  const digLater = team.sales + addSales > coverSales
  const order = digShort
    ? `지금 인원에도 DB가 모자랍니다. 발굴을 먼저 뽑으세요.`
    : digLater
      ? `지금 발굴 ${team.dig}명으로는 영업 ${coverSales}명까지 DB가 됩니다. 영업 ${coverSales + 1}명째를 뽑을 때 발굴을 같이 늘리세요.`
      : `지금 발굴 ${team.dig}명이 영업 ${coverSales}명분 DB를 만듭니다. 영업팀을 먼저 뽑고, 영업이 ${coverSales}명을 넘을 때 발굴을 늘리세요.`

  // wait: 지금은 필요가 없는 채용 (DB 가 남는데 발굴을 늘리는 경우) — 금액 조건 대신 언제 필요한지를 보여준다
  const hireCard = (title: string, color: string, h: HirePlan, n: number, setN: (v: number) => void, extra: string, wait = '') => {
    const ok = h.canAfford && h.monthsToFund === 0
    const soon = h.canAfford && h.monthsToFund != null && h.monthsToFund > 0
    const verdict = wait ? wait : ok ? '지금 뽑아도 됩니다' : soon ? `${ymAfter(h.monthsToFund!)}쯤 뽑으세요` : '아직 이릅니다'
    return (
      <div className="rounded-2xl border-2 p-4" style={{ borderColor: color }}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-base font-black" style={{ color }}>{title}</h4>
          <Stepper label="뽑는 인원" value={n} onChange={setN} min={1} />
        </div>
        <p className={`text-2xl font-black mt-3 ${wait ? 'text-amber-600' : ok ? 'text-emerald-600' : soon ? 'text-amber-600' : 'text-rose-600'}`}>{verdict}</p>
        <ul className="mt-3 space-y-1.5 text-[13px] text-gray-600">
          {!wait && <li>뽑는 조건: 제후 매출 <b className="text-[#0b2140]">{h.needJehu == null ? '계산 불가' : `월 ${man(h.needJehu)} 이상`}</b> 이 3개월 평균으로 나올 때 (지금 가정 {man(simRev)})</li>}
          <li>미리 모아 둘 돈 <b className="text-[#0b2140]">{man(h.fund)}</b> · 자리 잡기 전 월 {man(h.ramp)} 추가 지출</li>
          <li>자리 잡으면 내 손익 <b className={tone(h.gain)}>{h.gain >= 0 ? '+' : ''}{man(h.gain)}</b> / 월 (→ {man(h.after.mine)})</li>
          <li className="text-gray-500">{extra}</li>
        </ul>
      </div>
    )
  }

  const statRows: [keyof Stats, string, string, number][] = [
    ['opsRatio', '영업 매출 대비 윤지 매출', '%', 0.01], ['etc', '고정·기타 지출 (월)', '만원', 10000], ['office', '임대·관리비 (월)', '만원', 10000],
    ['loan', '대출 월 납부', '만원', 10000], ['digPer', '발굴 1명 월 승인 DB', '건', 1],
  ]
  const asmRows: [keyof Assumptions, string, string, number][] = [
    ['opsBase', '윤지 기본급', '만원', 10000], ['digBase', '발굴 1명 월 급여', '만원', 10000], ['newSalesRev', '새 영업 1명 월 선금 매출', '만원', 10000],
    ['dbPerSales', '영업 1명 월 DB 사용', '건', 1], ['dbPrice', 'DB 1건 구입가', '원', 1], ['setupPerHead', '1명당 책상·PC', '만원', 10000],
    ['card', '카드값', '만원', 10000], ['living', '월세', '만원', 10000], ['extraInterest', '기타 이자·할부', '만원', 10000],
    ['marry', '결혼 모을돈 (월)', '만원', 10000], ['expand', '사무실 확장 모을돈 (월)', '만원', 10000],
    ['chiefRate', '윤지 총 매출 인센', '%', 0.01], ['taxRate', '세금 (매출 대비)', '%', 0.01],
    ['leaderBase', '영업팀장 기본급', '만원', 10000], ['leaderRate', '영업팀장 팀 매출 인센', '%', 0.01],
  ]

  return (
    <div className="space-y-5 pb-10">
      <section className={card}>
        <div className="flex items-start justify-between gap-2">
          <Head no="1" color="#0b2140" title="제후가 이만큼 하면 내 손익은?" sub="한 달 기준 · 줄마다 위에서 아래로 계산됩니다" />
          <span className="text-[10px] text-gray-400 shrink-0">{saveMsg}</span>
        </div>
        <div className="rounded-2xl bg-[#0b2140]/[.04] p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-bold text-[#0b2140]">제후 월 선금 매출</span>
            <button type="button" onClick={() => setSimRev(n => Math.max(0, n - 500000))} className="w-10 h-10 rounded-xl bg-white border border-gray-200 text-xl font-bold">−</button>
            <input inputMode="numeric" value={Math.round(simRev / 10000).toLocaleString()} onChange={e => setSimRev((parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0) * 10000)}
              className="w-28 h-10 rounded-xl border border-gray-200 bg-white text-center text-xl font-black text-[#0b2140] tabular-nums focus:outline-none" />
            <button type="button" onClick={() => setSimRev(n => Math.min(100000000, n + 500000))} className="w-10 h-10 rounded-xl bg-white border border-gray-200 text-xl font-bold">+</button>
            <span className="text-sm text-gray-500">만원</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {[500, 800, 1000, 1500, 2000].map(v => (
              <button key={v} type="button" onClick={() => setSimRev(v * 10000)} className={`px-3 py-1 rounded-full text-[12px] font-bold border ${simRev === v * 10000 ? 'bg-[#0b2140] text-white border-[#0b2140]' : 'bg-white text-gray-500 border-gray-200'}`}>{v.toLocaleString()}만</button>
            ))}
            {salesAvg3 > 0 && <button type="button" onClick={() => setSimRev(salesAvg3)} className="px-3 py-1 rounded-full text-[12px] font-bold border bg-white text-[#a8873f] border-[#b8995a]/40">최근 3개월 영업 전체 평균 {man(salesAvg3)}</button>}
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-3">
            <Stepper label="영업 (제후 포함)" value={team.sales} onChange={setSalesN} min={1} />
            <Stepper label="발굴" value={team.dig} onChange={setDigN} />
            <label className="flex items-center gap-1.5 text-[12px] text-gray-600"><input type="checkbox" checked={leader} onChange={e => setLeader(e.target.checked)} className="accent-[#0b2140]" />영업팀장 보수 넣기</label>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 mt-4">
          {[{ l: '회사 손익', v: p.company }, { l: '내 손익', v: p.mine }, { l: '모으고 남는 돈', v: p.final }].map(k => (
            <div key={k.l} className={`rounded-2xl border p-3 text-center ${k.v >= 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
              <p className="text-[12px] text-gray-500">{k.l}</p>
              <p className={`text-xl md:text-3xl font-black tabular-nums mt-0.5 ${tone(k.v)}`}>{man(k.v)}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 rounded-xl border border-gray-100 overflow-hidden">
          {flow.map(r => (
            <div key={r.l} className={`flex items-center justify-between gap-3 px-3 py-2 border-b border-gray-50 last:border-0 ${r.strong ? 'bg-gray-50' : ''}`}>
              <div className="min-w-0">
                <span className={`text-[13px] ${r.strong ? 'font-black text-[#0b2140]' : 'text-gray-600'}`}>{r.l}</span>
                {r.note && <span className="block md:inline md:ml-2 text-[11px] text-gray-400">{r.note}</span>}
              </div>
              <span className={`tabular-nums shrink-0 text-[14px] ${r.strong ? 'font-black ' + tone(r.v) : r.v < 0 ? 'text-gray-500' : 'font-bold text-[#0b2140]'}`}>{man(r.v)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={card}>
        <Head no="2" color="#a8873f" title="이런 상황엔 이렇게 됩니다" sub="줄을 누르면 위 계산이 그 금액으로 바뀝니다 · 인원은 위에서 고른 그대로" />
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-[12px] md:text-[13px] tabular-nums">
            <thead><tr className="text-gray-400 text-[11px] border-b border-gray-100">
              {['제후 매출', '윤지 매출', '인건비', '회사 손익', '내 손익', '모으고 남는 돈'].map((h, i) => <th key={h} className={`font-medium py-2 px-1 md:px-2 ${i ? 'text-right' : 'text-left'} ${i === 2 || i === 3 ? 'hidden sm:table-cell' : ''}`}>{h}</th>)}
            </tr></thead>
            <tbody>
              {levels.map(n => {
                const r = calcPlan(asm, stats, { ...team, jehu: n * 10000 })
                return (
                  <tr key={n} onClick={() => setSimRev(n * 10000)} className={`cursor-pointer border-b border-gray-50 hover:bg-gray-50 ${n * 10000 === simRev ? 'bg-[#b8995a]/15 font-bold' : ''}`}>
                    <td className="py-2 px-2 text-[#0b2140]">{n.toLocaleString()}만</td>
                    <td className="text-right px-2">{man(r.opsRev)}</td>
                    <td className="text-right px-2 hidden sm:table-cell">{man(r.pay)}</td>
                    <td className={`text-right px-2 hidden sm:table-cell ${tone(r.company)}`}>{man(r.company)}</td>
                    <td className={`text-right px-2 font-bold ${tone(r.mine)}`}>{man(r.mine)}</td>
                    <td className={`text-right px-2 ${tone(r.final)}`}>{man(r.final)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={card}>
        <Head no="3" color="#12805c" title="언제 뽑아야 하나" sub="위에서 고른 제후 매출·현재 인원 기준" />
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-[14px] font-bold text-[#0b2140]">👉 {order}</div>
        <div className="flex items-center gap-2 mt-3 text-[12px] text-gray-600">채용에 쓸 수 있게 모아 둔 돈 <NumInput value={cash} onChange={setCash} unit="만원" scale={10000} /></div>
        <div className="grid md:grid-cols-2 gap-3 mt-3">
          {hireCard('2차 영업팀', '#0b2140', salesHire, addSales, setAddSales, `새 영업 1명이 월 ${man(asm.newSalesRev)} 한다고 가정. 500만 미만이면 순환(정리) 대상입니다.`)}
          {hireCard('1차 발굴팀', '#a8873f', digHire, addDig, setAddDig,
            digHire.gain > 0 ? 'DB 구입이 줄어드는 효과까지 넣은 금액입니다.' : '지금은 DB가 남아서, 발굴만 늘리면 급여만 나갑니다.',
            digHire.gain > 0 ? '' : `영업 ${coverSales + 1}명째 뽑을 때`)}
        </div>
        <p className="text-[11px] text-gray-400 mt-3 leading-relaxed">"지금 뽑아도 됨"은 새 사람이 매출을 못 내는 동안(영업 1개월 · 발굴 2개월)에도 내 손익이 적자가 안 되고, 그 돈이 모여 있을 때입니다. 모을 돈(결혼·확장)은 잠시 채용 자금으로 돌린다고 봅니다. 영업 잔금 인센·프로모션·성과급은 빼고 계산한 어림값입니다.</p>
      </section>

      <section className={card}>
        <button type="button" onClick={() => setShowAsm(v => !v)} className="w-full flex items-center justify-between">
          <span className="text-sm font-bold text-[#0b2140]">계산에 쓰는 값 (고치면 자동 저장)</span>
          <span className="text-xs text-gray-400">{showAsm ? '▲' : '▼'}</span>
        </button>
        {showAsm && (
          <div className="mt-4 space-y-4 text-[12px]">
            <div>
              <p className="text-[11px] font-bold text-gray-400 mb-2">CRM 기록에서 자동 (고치면 그 값으로)</p>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
                {statRows.map(([k, l, u, sc]) => (
                  <label key={k} className="flex items-center justify-between gap-3"><span className="text-gray-600">{l}</span>
                    <NumInput value={stats[k]} unit={u} scale={sc} onChange={v => setOver(o => ({ ...o, [k]: v }))} /></label>
                ))}
              </div>
              {Object.keys(over).length > 0 && <button type="button" onClick={() => setOver({})} className="mt-2 text-[11px] text-gray-400 underline">기록에서 자동으로 되돌리기</button>}
            </div>
            <div>
              <p className="text-[11px] font-bold text-gray-400 mb-2">정한 값</p>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
                {asmRows.map(([k, l, u, sc]) => (
                  <label key={k} className="flex items-center justify-between gap-3"><span className="text-gray-600">{l}</span>
                    <NumInput value={asm[k]} unit={u} scale={sc} onChange={v => setA(k, v)} /></label>
                ))}
              </div>
              <button type="button" onClick={() => setAsm({ ...DEFAULT_ASM })} className="mt-2 text-[11px] text-gray-400 underline">기본값으로 되돌리기</button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
