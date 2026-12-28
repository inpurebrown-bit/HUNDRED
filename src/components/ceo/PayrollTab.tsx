'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { isTester } from '@/lib/tester'
import AdvanceBox from './AdvanceBox'
import { qtyText, cnt, isRevMonth } from '@/lib/salesUnit'
import type { AdvanceItem } from './advance'
import { bizDays } from '@/lib/digStats'
import { calcWithholding, calcSalesStructure, resignBizProration, SALES_BASE_PAY, SALES_BASE_RATE, SALES_PAY_MONTH_DAYS, type SalesPayMode, getPromo, PERF_BONUS_MIN_COUNT, OPS_FEE_RATE, OPS_PUTO_RATE, NET_RATE, currentYearMonth, buildSalesContractMap, NEW_PAY_FROM, baseSalesName, calcMonthlySubBonus, calcRefundDeductions, calcDigSalary, calcDigMonth, digLeaveDays, digUnpaidLeaveCount, DIG_BASE_SALARY, DIG_HOURLY_BASE, DIG_DAILY_GOAL, DIG_BONUS_PER_EXTRA } from '@/lib/payrollCalc'
import { v2PayFor, v2PayrollOn, V2_START, PAYROLL_V2_MONTH, V2, teamOf, OPS_V2_FROM, OPS_V2 } from '@/lib/payrollV2'
import { contractWeight } from '@/lib/supplyRules'
import { baseName } from '@/lib/personName'

// ─── 타입 ─────────────────────────────────────────────────

interface OpsFeeDetail { company: string; amount: number; date: string }

interface OpsEmployee {
  name: string
  base_salary: number
  fee_revenue: number
  puto_revenue: number
  performance_bonus: number
  monthly_sub_bonus: number  // 월정기권 5% 보너스 (관리팀장)
  chief?: boolean            // 관리실장 — 2026-12 급여부터 새 보수(총 매출 5% + 뿌토 40% + 기장료 업셀). false 면 종전 계산
  upsell_count?: number      // 기장료 업셀 개수 (1개당 15만원)
  cert_upsell_rev?: number   // 이 담당자가 직접 받은 인증 업셀 금액(그 달) — 20% 지급, 자동 반영
  v2_total?: number          // 새 보수 세전 합계(기본급·성과급·시상금 포함) — 명세서·손익이 읽는다
  fee_details?: OpsFeeDetail[]
  awards: AwardItem[]
  advances?: AdvanceItem[]   // 가불 — 실지급액에서만 뺀다
}

interface AwardItem { reason: string; amount: number }

interface SalesEmployee {
  name: string
  contract_revenue: number
  contract_count: number
  performance_bonus: number
  awards: AwardItem[]
  advances?: AdvanceItem[]   // 가불 — 실지급액에서만 뺀다
  pay_mode?: SalesPayMode   // 이번 달 지급 방식: 'base7'(160만+7%) | 'all'(올인센) — 매달 직접 선택
  base_pay?: number         // 기본급(기본 160만원)
  work_days?: number        // 일할 근무일수(1~30, 비우면 30일)
  resign_date?: string      // 퇴사일 — 입력하면 퇴사월 기본급을 영업일 기준으로 일할
  join_date?: string        // 계약 시작일 — 기본제(160만+7%)를 고를 수 있는 2달 기간 계산
  memo?: string             // 비고(계산 사유)
  team_no?: number          // 영업 몇 팀 (직원관리에서 지정) — 1팀 = 스타트 멤버, 잔금 매출 10% 지급 대상
  start_member?: boolean    // 1팀이면 true (자동)
  v2_total?: number         // 2026-11-16 이후 체결 건(선금·잔금 구조)의 세전 급여 — 자동 계산
  v2?: { newHire: boolean; stipend: number; stipendWorked?: number; stipendOf?: number; stipendBiz?: boolean; startMember: boolean; rotation: boolean; prepayTotal: number; prepayFund: number; rate: number; tierPay: number; balancePay: number; certPay: number; promoWeeks: number; weeklyPromo: number; newHireIncentive: number; total: number; entries?: { company: string; date: string; kind: string; fund: number; cert: number }[] }
}

interface DigEmployee {
  name: string
  approved_count: number  // 해당 월 승인 건수 (자동)
  join_date?: string      // 입사일 (일할계산용)
  resign_date?: string    // 퇴사일 (일할계산용)
  leave_days?: string[]   // 휴무일 (그 달 가장 이른 하루는 유급, 나머지는 무급 → 일할 공제)
  awards: AwardItem[]
  advances?: AdvanceItem[]   // 가불 — 실지급액에서만 뺀다
}

interface OtherCostItem { label: string; amount: number }

interface OtherCosts {
  db_count: number
  db_unit_price: number
  rent: number
  mgmt: number
  sales_fixed: number
  sales_other_items: OtherCostItem[]
  personal_card: number
  personal_rent: number
}

// ─── 계산 ─────────────────────────────────────────────────

function calcOps(e: OpsEmployee, ym?: string, totalRev = 0) {
  // 2026-12 급여부터 관리실장은 새 보수: 기본급 + 총 매출 5% + 소개건 선금 30% + 기장료 업셀 1개당 15만원 (수수료 10%·월정기권 5%는 폐지)
  if (ym && ym >= OPS_V2_FROM && e.chief !== false) {
    const total5  = Math.round(totalRev * OPS_V2.chiefRate)
    const intro   = Math.round(Number(e.puto_revenue) * OPS_V2.introRate)
    const upsell  = Math.round(Number(e.upsell_count || 0)) * OPS_V2.upsellPay
    const certUp  = Math.round(Number(e.cert_upsell_rev || 0) * OPS_V2.certUpsellRate)
    const awardsSum2 = (e.awards || []).reduce((s, a) => s + Number(a.amount || 0), 0)
    const before2 = Number(e.base_salary) + total5 + intro + upsell + certUp + Number(e.performance_bonus) + awardsSum2
    return { v2: true as const, feeInc: 0, putoInc: 0, subBonus: 0, total5, intro, upsell, certUp, awardsSum: awardsSum2, before: before2, after: calcWithholding(before2).after }
  }
  const feeInc   = Math.round(Number(e.fee_revenue)  * OPS_FEE_RATE)
  const putoInc  = Math.round(Number(e.puto_revenue) * OPS_PUTO_RATE)
  const subBonus = 0   // 월정기권 폐지 — 이번 달까지는 본인 수수료 매출 + 뿌토 매출만
  const awardsSum = (e.awards || []).reduce((s, a) => s + Number(a.amount || 0), 0)
  const before   = Number(e.base_salary) + feeInc + putoInc + Number(e.performance_bonus) + subBonus + awardsSum
  const after    = calcWithholding(before).after
  return { v2: false as const, feeInc, putoInc, subBonus, total5: 0, intro: 0, upsell: 0, certUp: 0, awardsSum, before, after }
}

const ym2 = (v: string) => v   // 순환 대상 표시는 2026-12 급여부터 (11월은 옛 건과 섞여 있음)

function calcSales(e: SalesEmployee, ym: string) {
  const perfBonus    = Number(e.performance_bonus)
  const promo        = getPromo(e.contract_count)
  const awardsSum    = (e.awards || []).reduce((s, a) => s + Number(a.amount || 0), 0)
  const st = calcSalesStructure({
    revenue: Number(e.contract_revenue), perfBonus, promo,
    payMode: e.pay_mode, joinDate: e.join_date, basePay: e.base_pay, workDays: e.work_days, yearMonth: ym, resignDate: e.resign_date,
  })
  const v2Total      = Number(e.v2_total || 0)
  const before       = st.main + awardsSum + v2Total
  const after        = calcWithholding(before).after
  return { ...st, contractInc: st.allInc, perfBonus, promo, awardsSum, v2Total, before, after }
}

function calcDig(e: DigEmployee, yearMonth: string) {
  return calcDigMonth(e, yearMonth, bizDays(yearMonth).total)
}

// ─── 유틸 ─────────────────────────────────────────────────

const thisMonth = currentYearMonth
const prevYm = () => { const [y, m] = currentYearMonth().split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7) }
const LIVE_FROM = '2026-11'   // 이 달부터는 저장 사본이 아니라 계약 DB 를 따라간다

/** 영업팀 월 개수·매출의 하나뿐인 계산 — 이번 달·지난달·불러오기가 모두 이것을 쓴다 (환불 차감 포함) */
function salesFromCustomers(customers: any[], ym: string) {
  const salesByName: Record<string, { amount: number; count: number }> = {}
  const details: Record<string, Array<{ company: string; amount: number; weight: number; date: string; refund?: boolean }>> = {}
  for (const [name, v] of Object.entries(buildSalesContractMap(customers, ym))) {
    salesByName[name] = { amount: v.revenue, count: v.count }
    details[name] = v.details
  }
  for (const c of customers) {
    if (c.details?.refund_deduction_month !== ym || v2PayrollOn(c, ym)) continue
    const name = baseSalesName(c.details?.refund_deduction_sales)
    const w = parseFloat(String(c.details?.refund_deduction_weight || 0)) || 0
    if (!name || w <= 0) continue
    const amt = parseFloat(String(c.details?.refund_deduction_amount || 0)) || Math.round(w * 500_000)
    const row = (salesByName[name] ||= { amount: 0, count: 0 })
    row.count = Math.max(0, row.count - w)
    row.amount = Math.max(0, row.amount - amt)
    ;(details[name] ||= []).push({ company: `[환불차감] ${c.details?.refund_company || c.details?.company || c.name || ''}`, amount: -amt, weight: -w, date: ym, refund: true })
  }
  return { salesByName, details }
}
function applySales(list: SalesEmployee[], salesByName: Record<string, { amount: number; count: number }>): SalesEmployee[] {
  return list.map(emp => {
    if (!emp.name) return emp
    const key = Object.keys(salesByName).find(k => k === emp.name || k.includes(emp.name) || emp.name.includes(k))
    if (!key) return { ...emp, contract_revenue: 0, contract_count: 0, performance_bonus: 0 }
    const v = salesByName[key]
    const count = Math.round(v.count * 10) / 10
    return { ...emp, contract_revenue: v.amount, contract_count: count, performance_bonus: count >= 12 ? Math.round(v.amount * 0.05) : 0 }
  })
}
// 큰 금액을 '1.25억' / '1,520만' 으로 (소수점은 둘째 자리까지)
function fmtM2(v: number): string {
  const a = Math.abs(v), sign = v < 0 ? '-' : ''
  return a >= 100_000_000 ? sign + parseFloat((a / 100_000_000).toFixed(2)) + '억' : sign + Math.round(a / 10_000).toLocaleString('ko-KR') + '만'
}

function won(n: number) {
  if (!n) return '-'
  return n.toLocaleString('ko-KR') + '원'
}
function fmtInput(n: number) {
  if (!n) return ''
  return n.toLocaleString('ko-KR')
}
function parseInput(s: string) {
  return parseInt(s.replace(/[^0-9]/g, ''), 10) || 0
}
function nowTimestamp() {
  const d = new Date()
  const mm  = String(d.getMonth() + 1).padStart(2, '0')
  const dd  = String(d.getDate()).padStart(2, '0')
  const hh  = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${mm}/${dd} ${hh}:${min}`
}

function defaultOps(): OpsEmployee {
  return { name: '', base_salary: 0, fee_revenue: 0, puto_revenue: 0, performance_bonus: 0, monthly_sub_bonus: 0, awards: [] }
}
function defaultSales(): SalesEmployee {
  return { name: '', contract_revenue: 0, contract_count: 0, performance_bonus: 0, awards: [] }
}
function defaultDig(): DigEmployee {
  return { name: '', approved_count: 0, awards: [] }
}
function defaultCosts(): OtherCosts {
  return { db_count: 0, db_unit_price: 40000, rent: 650000, mgmt: 400000, sales_fixed: 820000, sales_other_items: [],
           personal_card: 3_000_000, personal_rent: 650_000 }
}

// ─── PayRow 헬퍼 ─────────────────────────────────────────

function PayRow({
  label, value, editable, onEdit, autoTag, bold, colorClass, sub,
}: {
  label: string; value: number
  editable?: boolean; onEdit?: (v: string) => void
  autoTag?: boolean; bold?: boolean
  colorClass?: string; sub?: string
}) {
  const valColor = colorClass || (bold ? 'text-gray-800' : 'text-gray-700')
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-gray-50 last:border-0">
      <div className="flex items-center gap-1 min-w-0">
        <span className={`text-xs leading-tight ${bold ? 'font-semibold text-gray-700' : 'text-gray-400'} truncate`}>
          {label}
        </span>
        {autoTag && <span className="shrink-0 text-[9px] bg-blue-50 text-blue-400 border border-blue-100 px-1 rounded">자동</span>}
      </div>
      <div className="flex items-center gap-1 shrink-0 ml-2">
        {sub && <span className="text-[9px] text-gray-300">{sub}</span>}
        {editable && onEdit ? (
          <input
            type="text"
            inputMode="numeric"
            value={fmtInput(value)}
            onChange={e => onEdit(e.target.value)}
            placeholder="0"
            className="w-28 text-right text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-400 text-gray-700"
          />
        ) : (
          <span className={`text-xs font-semibold ${valColor}`}>{won(value)}</span>
        )}
      </div>
    </div>
  )
}

// ─── 관리팀 직원 카드 ─────────────────────────────────────

function OpsCard({
  emp, idx, ym, totalRev, onChange, onRemove, onAddAward, onUpdateAward, onRemoveAward, onAdvance,
}: {
  emp: OpsEmployee; idx: number; ym: string; totalRev: number
  onChange: (i: number, f: keyof OpsEmployee, v: string) => void
  onRemove: (i: number) => void
  onAddAward: (i: number) => void
  onUpdateAward: (ei: number, ai: number, f: keyof AwardItem, v: string) => void
  onRemoveAward: (ei: number, ai: number) => void
  onAdvance: (i: number, v: AdvanceItem[]) => void
}) {
  const c = calcOps(emp, ym, totalRev)
  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
      {/* 헤더 */}
      <div className="bg-gradient-to-r from-[#1B2A45] to-[#2d4a7a] px-4 py-3">
        <div className="flex items-center justify-between">
          <input
            type="text" value={emp.name}
            onChange={e => onChange(idx, 'name', e.target.value)}
            placeholder="직원명"
            className="bg-transparent text-white font-bold text-sm placeholder-white/40 border-none outline-none w-full"
          />
          <button onClick={() => onRemove(idx)} className="text-white/30 hover:text-white/70 text-sm ml-2 shrink-0">✕</button>
        </div>
        {/* 공제전/공제후 인라인 */}
        <div className="flex items-center gap-3 mt-1.5">
          <span className="text-[10px] text-white/50">공제전 <span className="text-white/80 font-semibold">{c.before > 0 ? c.before.toLocaleString('ko-KR') + '원' : '-'}</span></span>
          <span className="text-white/20 text-[10px]">→</span>
          <span className="text-[10px] text-white/50">공제후 <span className="text-emerald-300 font-bold">{c.after > 0 ? c.after.toLocaleString('ko-KR') + '원' : '-'}</span></span>
        </div>
      </div>
      {/* 항목 */}
      <div className="px-4 py-3 space-y-0">
        <PayRow label="기본급" value={emp.base_salary} editable onEdit={v => onChange(idx, 'base_salary', v)} />
        {c.v2 ? (
          <>
            <div className="mt-1 mb-0.5 rounded-lg bg-emerald-50 border border-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-700">새 보수 (2026-12~) · 관리실장</div>
            <PayRow label={`총 매출 5% (회사 총 매출 ${Math.round(totalRev).toLocaleString('ko-KR')}원)`} value={c.total5} autoTag />
            <PayRow label="뿌토 매출(VAT제외)" value={emp.puto_revenue} autoTag />
            <PayRow label={`뿌토(소개건) 인센(${Math.round(OPS_V2.introRate * 100)}%)`} value={c.intro} />
            <PayRow label={`직접 인증 업셀 20% (업셀 ${Number(emp.cert_upsell_rev || 0).toLocaleString('ko-KR')}원)`} value={c.certUp} autoTag />
            <div className="flex items-center justify-between py-1.5 border-b border-gray-50">
              <span className="text-xs text-gray-400">기장료 업셀 <span className="text-[9px] text-gray-300">(1개당 15만원)</span></span>
              <div className="flex items-center gap-2">
                <input type="number" min={0} value={emp.upsell_count || 0} onChange={e => onChange(idx, 'upsell_count', e.target.value)}
                  className="w-16 text-right text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-emerald-300" />
                <span className="text-xs font-semibold text-gray-700 w-24 text-right">{c.upsell > 0 ? c.upsell.toLocaleString('ko-KR') + '원' : '-'}</span>
              </div>
            </div>
          </>
        ) : (
          <>
            <PayRow label="수수료매출(VAT제외)" value={emp.fee_revenue} autoTag />
            <PayRow label="수수료인센(10%)" value={c.feeInc} />
            <PayRow label="뿌토매출(VAT제외)" value={emp.puto_revenue} autoTag />
            <PayRow label="뿌토인센(40%)" value={c.putoInc} />
          </>
        )}
        <PayRow label="성과급" value={emp.performance_bonus} editable onEdit={v => onChange(idx, 'performance_bonus', v)} />
        {c.subBonus > 0 && (
          <PayRow label="월정기권보너스(5%)" value={c.subBonus} autoTag colorClass="text-violet-600" />
        )}
        {/* 시상금 */}
        <div className="py-1.5 border-b border-gray-50">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">시상금</span>
            <div className="flex items-center gap-2">
              <button onClick={() => onAddAward(idx)}
                className="text-[10px] text-[#1B2A45] border border-[#1B2A45]/30 rounded px-1.5 py-0.5 hover:bg-[#1B2A45]/10">
                + 추가
              </button>
              <span className="text-xs font-semibold text-gray-700">
                {c.awardsSum > 0 ? c.awardsSum.toLocaleString('ko-KR') + '원' : '-'}
              </span>
            </div>
          </div>
          {(emp.awards || []).map((aw, ai) => (
            <div key={ai} className="flex items-center gap-1.5 mt-1.5">
              <input type="text" value={aw.reason} placeholder="사유"
                onChange={e => onUpdateAward(idx, ai, 'reason', e.target.value)}
                className="flex-1 min-w-0 text-[11px] border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-300 text-gray-600" />
              <input type="text" inputMode="numeric" value={fmtInput(aw.amount)} placeholder="금액"
                onChange={e => onUpdateAward(idx, ai, 'amount', e.target.value)}
                className="w-24 text-right text-[11px] border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-300 text-gray-600" />
              <button onClick={() => onRemoveAward(idx, ai)} className="text-red-300 hover:text-red-500 text-xs">✕</button>
            </div>
          ))}
        </div>
        <AdvanceBox list={emp.advances} after={c.after} yearMonth={ym || ''} onChange={v => onAdvance(idx, v)} />
      </div>
    </div>
  )
}

// ─── 영업팀 직원 카드 ─────────────────────────────────────

function SalesCard({
  emp, idx, yearMonth, onChange, onPatch, onRemove, onAddAward, onUpdateAward, onRemoveAward, onAdvance,
}: {
  emp: SalesEmployee; idx: number; yearMonth: string
  onChange: (i: number, f: keyof Omit<SalesEmployee, 'awards'>, v: string) => void
  onPatch: (i: number, patch: Partial<SalesEmployee>) => void
  onRemove: (i: number) => void
  onAddAward: (i: number) => void
  onUpdateAward: (ei: number, ai: number, f: keyof AwardItem, v: string) => void
  onRemoveAward: (ei: number, ai: number) => void
  onAdvance: (i: number, v: AdvanceItem[]) => void
}) {
  const c = calcSales(emp, yearMonth)
  const resignedNow = !!emp.resign_date && emp.resign_date.slice(0, 7) === yearMonth
  const [showResign, setShowResign] = useState(false)
  // 11월까지는 개수 방식 안에서, 12월부터는 새 구조 안에서 신입 방식을 고른다
  const v2Choice = yearMonth >= '2026-12' && !!emp.v2?.newHire
  const canPick = c.eligible || v2Choice
  const pickBase = v2Choice ? emp.v2!.stipend + emp.v2!.newHireIncentive + emp.v2!.weeklyPromo : c.baseTotal
  const pickAll = v2Choice ? emp.v2!.tierPay + emp.v2!.balancePay + emp.v2!.certPay + emp.v2!.weeklyPromo : c.allTotal
  const picked: SalesPayMode = emp.pay_mode || (pickBase > pickAll ? 'base7' : 'all')
  const has12 = emp.contract_count >= PERF_BONUS_MIN_COUNT
  const fmtN = (n: number) => parseFloat(n.toFixed(2))
  const promoLabel = emp.contract_count > 0 ? `${fmtN(emp.contract_count)}개` : '갯수 미정'
  const isBase7 = c.chosen === 'base7'
  const prorated = c.days < c.totalDays
  const man = (n: number) => n.toLocaleString('ko-KR')

  const modeBtn = (mode: SalesPayMode, label: string, amount: number, active: boolean, disabled = false) => (
    <button key={mode} disabled={disabled} onClick={() => onPatch(idx, { pay_mode: mode })}
      title={label + ' 방식으로 이번 달 지급'}
      className={`flex-1 rounded-lg px-2 py-1.5 text-left transition-colors border ${disabled ? 'opacity-40 cursor-not-allowed ' : ''}${active ? 'bg-white text-[#8a6d2b] border-white shadow' : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20'}`}>
      <span className="block text-[10px] font-semibold leading-tight">{label}{active ? ' ✓' : ''}</span>
      <span className="block text-[11px] font-black leading-tight">{amount > 0 ? man(amount) + '원' : '-'}</span>
    </button>
  )

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
      {/* 헤더 */}
      <div className="bg-gradient-to-r from-[#C5A258] to-[#d4b56a] px-4 py-3">
        <div className="flex items-center justify-between">
          <input
            type="text" value={emp.name}
            onChange={e => onChange(idx, 'name', e.target.value)}
            placeholder="사원명"
            className="bg-transparent text-white font-bold text-sm placeholder-white/40 border-none outline-none min-w-0 w-24"
          />
          <span className="text-[10px] font-bold bg-white/90 text-[#8a6d2b] rounded-full px-2 py-0.5 shrink-0">{emp.team_no ?? 1}팀</span>
          {resignedNow && (
            <button type="button" onClick={() => setShowResign(v => !v)} className="ml-1.5 text-[10px] font-bold bg-rose-600 text-white rounded-full px-2 py-0.5 shrink-0">퇴사 {emp.resign_date!.slice(5).replace('-', '/')} {showResign ? '▲' : '▼'}</button>
          )}
          <span className="flex-1" />
          <button onClick={() => onRemove(idx)} className="text-white/30 hover:text-white/70 text-sm ml-2 shrink-0">✕</button>
        </div>
        {/* 공제전/공제후 인라인 */}
        <div className="flex items-center gap-3 mt-1.5">
          <span className="text-[10px] text-white/60">공제전 <span className="text-white/90 font-semibold">{c.before > 0 ? c.before.toLocaleString('ko-KR') + '원' : '-'}</span></span>
          <span className="text-white/30 text-[10px]">→</span>
          <span className="text-[10px] text-white/60">공제후 <span className="text-yellow-100 font-bold">{c.after > 0 ? c.after.toLocaleString('ko-KR') + '원' : '-'}</span></span>
        </div>
        {/* 지급 방식: 신입 첫 1개월에만 고른다. 그 뒤는 올인센 */}
        {canPick && (
          <>
            <div className="flex gap-1.5 mt-2">
              {modeBtn('base7', yearMonth >= NEW_PAY_FROM ? '150만+5%' : '160만+7%', pickBase, picked === 'base7')}
              {modeBtn('all', '올인센', pickAll, picked === 'all')}
            </div>
            <p className="text-[10px] text-white/80 mt-1">신입 첫 1개월 · 안 고르면 높은 쪽</p>
          </>
        )}
      </div>
      {/* 항목 */}
      <div className="px-4 py-3 space-y-0">
        {resignedNow && showResign && (
          <div className="mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1">
            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-gray-500">퇴사일</span>
              <input type="date" value={emp.resign_date || ''} onChange={e => onPatch(idx, { resign_date: e.target.value || undefined })}
                className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white text-gray-700" />
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-gray-500">근무일수 (일할)</span>
              <span className="text-xs font-bold text-gray-700">{c.days} / {c.totalDays}{c.resignBiz ? ' 영업일' : '일'}</span>
            </div>
          </div>
        )}
        <PayRow label="계약금매출(VAT제외)" value={emp.contract_revenue} autoTag />

        {isBase7 ? (
          <>
            <PayRow label={prorated ? `업무정착비·기본급 ${man(c.basePay)}원 일할(${c.days}/${c.totalDays}일${c.resignBiz ? ' 영업일' : ''})` : `기본급(${man(c.basePay)}원)`} value={c.baseProrated} />
            <PayRow label={`매출인센(${Math.round(c.baseRate * 100)}%)`} value={c.revInc} />
            <div className="py-1 text-[10px] text-gray-300 border-b border-gray-50">성과급·프로모션은 올인센 방식에서만 적용됩니다</div>
          </>
        ) : yearMonth >= PAYROLL_V2_MONTH && !c.contractInc && !emp.performance_bonus && !c.promo ? null : (
          <>
            <PayRow label="계약금인센(25%)" value={c.contractInc} />
            <PayRow
              label={has12 ? '성과급(+5% ✓ 12개↑)' : '성과급(+5%, 12개↑)'}
              value={emp.performance_bonus}
              editable
              autoTag={has12}
              onEdit={v => onChange(idx, 'performance_bonus', v)}
              colorClass={has12 ? 'text-violet-600' : undefined}
            />
            <PayRow
              label={`프로모션(${promoLabel})`}
              value={c.promo}
              sub={c.promo > 0 ? '' : '15/20/25/30/35/40개 기준'}
            />
          </>
        )}

        {/* 새 구조(2026-11-16 이후 체결 건) — 선금·잔금 */}
        {emp.v2 && (emp.v2.total > 0 || emp.v2.newHire || emp.v2.rotation) && (
          <div className="mt-2 mb-1 rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2">
            <p className="text-[10px] font-bold text-emerald-700 mb-1">새 구조 ({V2_START.slice(5).replace('-', '/')} 이후 체결 건 · 잔금은 옛 계약 포함){emp.v2.newHire ? ' · 신입 첫 1개월' : ''}</p>
            {emp.v2.newHire && (
              <>
                <PayRow label={`업무정착비(일할${emp.v2.stipendOf ? ` ${emp.v2.stipendWorked}/${emp.v2.stipendOf}${emp.v2.stipendBiz ? ' 영업일' : '일'}` : ''})`} value={emp.v2.stipend} />
                <PayRow label={`입금 매출 인센(${Math.round(V2.newHireRate * 100)}% 고정)`} value={emp.v2.newHireIncentive} />
                <div className="py-1 text-[10px] text-gray-400 border-b border-gray-50">아래 기본 구조가 더 높으면 높은 쪽으로 지급합니다</div>
              </>
            )}
            <PayRow label={`선금 구간 인센(${man(emp.v2.prepayFund)}원 × ${Math.round(emp.v2.rate * 100)}%)`} value={emp.v2.tierPay} />
            <PayRow label={emp.start_member ? `잔금 인센(스타트 멤버 ${Math.round(V2.balanceRate * 100)}%)` : '잔금 인센(스타트 멤버만)'} value={emp.v2.balancePay} />
            <PayRow label="인증사업 인센(20% 고정)" value={emp.v2.certPay} />
            <PayRow label={`주 프로모션(${emp.v2.promoWeeks}주, 주 400만 이상)`} value={emp.v2.weeklyPromo} />
            {emp.v2.rotation && ym2(yearMonth) >= '2026-12' && (
              <div className="mt-1 rounded-lg bg-rose-50 border border-rose-200 px-2 py-1 text-[10px] font-bold text-rose-600">⚠ 월 선금 매출 {man(emp.v2.prepayTotal)}원 — 500만원 미만이면 순환(정리) 대상</div>
            )}
            <PayRow label="새 구조 합계" value={emp.v2.total} bold />
          </div>
        )}
        {/* 시상금 */}
        <div className="py-1.5 border-b border-gray-50">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">시상금</span>
            <div className="flex items-center gap-2">
              <button onClick={() => onAddAward(idx)}
                className="text-[10px] text-[#C5A258] border border-[#C5A258]/30 rounded px-1.5 py-0.5 hover:bg-[#C5A258]/10">
                + 추가
              </button>
              <span className="text-xs font-semibold text-gray-700">
                {c.awardsSum > 0 ? c.awardsSum.toLocaleString('ko-KR') + '원' : '-'}
              </span>
            </div>
          </div>
          {(emp.awards || []).map((aw, ai) => (
            <div key={ai} className="flex items-center gap-1.5 mt-1.5">
              <input type="text" value={aw.reason} placeholder="사유"
                onChange={e => onUpdateAward(idx, ai, 'reason', e.target.value)}
                className="flex-1 min-w-0 text-[11px] border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-amber-300 text-gray-600" />
              <input type="text" inputMode="numeric" value={fmtInput(aw.amount)} placeholder="금액"
                onChange={e => onUpdateAward(idx, ai, 'amount', e.target.value)}
                className="w-24 text-right text-[11px] border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-amber-300 text-gray-600" />
              <button onClick={() => onRemoveAward(idx, ai)} className="text-red-300 hover:text-red-500 text-xs">✕</button>
            </div>
          ))}
        </div>
        <AdvanceBox list={emp.advances} after={c.after} yearMonth={yearMonth} onChange={v => onAdvance(idx, v)} />

        {/* 비고: 이렇게 계산된 이유 */}
        <div className="pt-2">
          <label className="text-xs text-gray-400 block mb-1">비고 <span className="text-[9px] text-gray-300">(계산 사유 · 급여명세서에도 표시)</span></label>
          <textarea value={emp.memo || ''} rows={2}
            onChange={e => onPatch(idx, { memo: e.target.value })}
            placeholder="예) 12/7 입사, 신입 첫 1개월 방식"
            className="w-full text-[11px] border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-amber-300 text-gray-600 resize-none" />
        </div>
      </div>
    </div>
  )
}

// ─── 발굴팀 직원 카드 ─────────────────────────────────────

// 발굴팀 휴무일 설정 — 날짜를 체크해 두면 그 달 가장 이른 하루는 유급, 나머지는 무급으로 월급에서 일할 공제
function DigLeaveRow({ emp, idx, yearMonth, onLeave }: { emp: DigEmployee; idx: number; yearMonth: string; onLeave: (i: number, days: string[]) => void }) {
  const [pick, setPick] = useState('')
  const days = digLeaveDays(emp.leave_days, yearMonth)
  const all = emp.leave_days || []
  const DOW = ['일', '월', '화', '수', '목', '금', '토']
  const label = (d: string) => `${d.slice(5).replace('-', '/')}(${DOW[new Date(d + 'T00:00:00').getDay()]})`
  function add() {
    if (!pick) return
    if (pick.slice(0, 7) !== yearMonth) { alert(yearMonth + ' 날짜만 넣을 수 있습니다'); return }
    const dow = new Date(pick + 'T00:00:00').getDay()
    if (dow === 0 || dow === 6) { alert('주말은 휴무일로 세지 않습니다'); return }
    if (!all.includes(pick)) onLeave(idx, [...all, pick].sort())
    setPick('')
  }
  return (
    <div className="py-2 border-b border-gray-50">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-gray-400">휴무일 <span className="text-[9px] text-gray-300">(한 달 첫 휴무 1일은 유급, 나머지 무급)</span></span>
        <div className="flex items-center gap-1.5">
          <input type="date" value={pick} min={yearMonth + '-01'} max={yearMonth + '-31'} onChange={e => setPick(e.target.value)}
            className="text-[11px] border border-gray-200 rounded-lg px-2 py-1 text-gray-600" />
          <button type="button" onClick={add} className="text-[10px] text-orange-600 border border-orange-300/50 rounded px-1.5 py-1 hover:bg-orange-50">+ 추가</button>
        </div>
      </div>
      {days.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {days.map((d, i) => (
            <span key={d} className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${i === 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-600 border border-red-200'}`}>
              {label(d)} · {i === 0 ? '유급' : '무급'}
              <button type="button" onClick={() => onLeave(idx, all.filter(x => x !== d))} className="opacity-60 hover:opacity-100">✕</button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function DigCard({
  emp, idx, yearMonth, onChange, onLeave, onRemove, onAddAward, onUpdateAward, onRemoveAward, onAdvance,
}: {
  emp: DigEmployee; idx: number; yearMonth: string
  onLeave: (i: number, days: string[]) => void
  onChange: (i: number, f: keyof DigEmployee, v: string) => void
  onRemove: (i: number) => void
  onAddAward: (i: number) => void
  onUpdateAward: (ei: number, ai: number, f: keyof AwardItem, v: string) => void
  onRemoveAward: (ei: number, ai: number) => void
  onAdvance: (i: number, v: AdvanceItem[]) => void
}) {
  const c = calcDig(emp, yearMonth)
  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="bg-gradient-to-r from-orange-600 to-orange-500 px-4 py-3">
        <div className="flex items-center justify-between">
          <input
            type="text" value={emp.name}
            onChange={e => onChange(idx, 'name', e.target.value)}
            placeholder="직원명"
            className="bg-transparent text-white font-bold text-sm placeholder-white/40 border-none outline-none w-full"
          />
          <button onClick={() => onRemove(idx)} className="text-white/30 hover:text-white/70 text-sm ml-2 shrink-0">✕</button>
        </div>
        <div className="flex items-center gap-3 mt-1.5">
          <span className="text-[10px] text-white/50">공제전 <span className="text-white/80 font-semibold">{c.before > 0 ? c.before.toLocaleString('ko-KR') + '원' : '-'}</span></span>
          <span className="text-white/20 text-[10px]">→</span>
          <span className="text-[10px] text-white/50">공제후 <span className="text-yellow-200 font-bold">{c.after > 0 ? c.after.toLocaleString('ko-KR') + '원' : '-'}</span></span>
        </div>
      </div>
      <div className="px-4 py-3 space-y-0">
        <PayRow label={emp.resign_date && emp.resign_date.slice(0, 7) === yearMonth
          ? `월 기본보수 ${DIG_HOURLY_BASE.toLocaleString('ko-KR')}원 일할 (종료 ${emp.resign_date.slice(5).replace('-', '/')}, 성실수행수당 제외)`
          : `기본급 (${DIG_BASE_SALARY.toLocaleString('ko-KR')}원)`} value={c.base} autoTag />
        {c.leaveDeduction > 0 && (
          <PayRow label={`무급 휴무 공제 (기본급 ÷ 영업일 × ${digUnpaidLeaveCount(emp.leave_days, yearMonth)}일)`} value={-c.leaveDeduction} colorClass="text-red-500" />
        )}
        <DigLeaveRow emp={emp} idx={idx} yearMonth={yearMonth} onLeave={onLeave} />
        <div className="flex items-center justify-between py-1.5 border-b border-gray-50">
          <span className="text-xs text-gray-400">이달 승인 건수</span>
          <input
            type="text" inputMode="numeric" value={emp.approved_count || ''}
            onChange={e => onChange(idx, 'approved_count', e.target.value)}
            placeholder="0"
            className="w-20 text-right text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-orange-400 text-gray-700"
          />
        </div>
        <PayRow
          label={`인센 (월 목표 ${bizDays(yearMonth).total * DIG_DAILY_GOAL}건 초과 ×${DIG_BONUS_PER_EXTRA.toLocaleString()}원)`}
          value={c.incentive}
          colorClass={c.incentive > 0 ? 'text-orange-600' : undefined}
        />
        {/* 시상금 */}
        <div className="py-1.5 border-b border-gray-50">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">시상금</span>
            <div className="flex items-center gap-2">
              <button onClick={() => onAddAward(idx)}
                className="text-[10px] text-orange-600 border border-orange-300/50 rounded px-1.5 py-0.5 hover:bg-orange-50">
                + 추가
              </button>
              <span className="text-xs font-semibold text-gray-700">
                {c.awardsSum > 0 ? c.awardsSum.toLocaleString('ko-KR') + '원' : '-'}
              </span>
            </div>
          </div>
          {(emp.awards || []).map((aw, ai) => (
            <div key={ai} className="flex items-center gap-1.5 mt-1.5">
              <input type="text" value={aw.reason} placeholder="사유"
                onChange={e => onUpdateAward(idx, ai, 'reason', e.target.value)}
                className="flex-1 min-w-0 text-[11px] border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-orange-300 text-gray-600" />
              <input type="text" inputMode="numeric" value={fmtInput(aw.amount)} placeholder="금액"
                onChange={e => onUpdateAward(idx, ai, 'amount', e.target.value)}
                className="w-24 text-right text-[11px] border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-orange-300 text-gray-600" />
              <button onClick={() => onRemoveAward(idx, ai)} className="text-red-300 hover:text-red-500 text-xs">✕</button>
            </div>
          ))}
        </div>
        <AdvanceBox list={emp.advances} after={c.after} yearMonth={yearMonth} onChange={v => onAdvance(idx, v)} />
      </div>
    </div>
  )
}

// ─── 메인 컴포넌트 ────────────────────────────────────────

export default function PayrollTab() {
  const [yearMonth, setYearMonth] = useState(thisMonth())
  const [loading, setLoading]         = useState(false)
  const [autoLoading, setAutoLoading] = useState(false)
  const [saving, setSaving]           = useState(false)
  const [msg, setMsg]                 = useState('')
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  const [opsEmps, setOpsEmps] = useState<OpsEmployee[]>([
    { ...defaultOps(), name: '김윤지', base_salary: 1_500_000 },
  ])
  const [salesEmps, setSalesEmps] = useState<SalesEmployee[]>([])
  const [digEmps, setDigEmps] = useState<DigEmployee[]>([])
  const [costs, setCosts]     = useState<OtherCosts>(defaultCosts())
  const [revTotals, setRevTotals] = useState<{ sales: number; ops: number; opsContract: number } | null>(null)
  const [perPersonSupply, setPerPersonSupply] = useState<{ name: string; count: number }[]>([])
  const [salesContractMap, setSalesContractMap] = useState<Record<string, Array<{ company: string; amount: number; weight: number; date: string }>>>({})
  // 관리팀 전체 수수료 입금 내역 (이름 매칭 무관 — 아코디언 표시용)
  const [opsAllFeeEntries, setOpsAllFeeEntries] = useState<Array<OpsFeeDetail & { ops_user_name: string }>>([])

  // 개인재무에서 자동 산출 (대출이자 + 구독료)
  // DB 미저장 시 PersonalFinanceTab DEFAULT_LOANS + DEFAULT_SUBS 합계를 기본값으로 사용
  const PF_FALLBACK_LOANS = 583_000   // 49000 + 114000 + 420000
  const PF_FALLBACK_SUBS  = 208_153   // DEFAULT_SUBS 16개 합산
  const [pfFixed, setPfFixed] = useState<{ loans: number; subs: number }>({ loans: PF_FALLBACK_LOANS, subs: PF_FALLBACK_SUBS })

  useEffect(() => {
    fetch('/api/personal-finance')
      .then(r => r.json())
      .then(d => {
        const pf = d.record?.employees
        if (!pf) {
          // DB에 저장된 기록 없음 → 기본값 유지
          setPfFixed({ loans: PF_FALLBACK_LOANS, subs: PF_FALLBACK_SUBS })
          return
        }
        const loans = (pf.loans || []).reduce((s: number, l: any) => s + Number(l.p1_monthly || 0), 0)
        const subs  = (pf.subs  || []).reduce((s: number, sub: any) => s + Number(sub.monthly_amount || 0), 0)
        // 저장된 목록이 있으면 그 합계를 그대로 쓴다 (구독을 다 지워 0원이 돼도 옛 기본값으로 되돌리지 않는다)
        setPfFixed({ loans: Array.isArray(pf.loans) ? loans : PF_FALLBACK_LOANS, subs: Array.isArray(pf.subs) ? subs : PF_FALLBACK_SUBS })
      })
      .catch(() => {
        setPfFixed({ loans: PF_FALLBACK_LOANS, subs: PF_FALLBACK_SUBS })
      })
  }, [])

  // 자동저장 디바운스
  const saveTimer   = useRef<ReturnType<typeof setTimeout> | null>(null)
  const didInitLoad = useRef(false)
  // handleLoad와 prevMonthLoad 간 race condition 방지 토큰
  const loadToken   = useRef(0)
  // 사용자가 직접 편집(시상금·직원·비용 등)했는지 — false인 자동저장은 서버가 기존 시상금/직원/기타비용을 보존
  const editedRef   = useRef(false)
  // 월 전환 자동저장용 — 이전 월과 그 당시 state 기억
  const prevMonthRef = useRef(yearMonth)
  const prevStateRef = useRef<{ ops: OpsEmployee[]; sales: SalesEmployee[]; costs: OtherCosts; rev: typeof revTotals }>({
    ops: opsEmps, sales: salesEmps, costs, rev: revTotals,
  })

  // ── 저장 (내부용, 특정 month 지정 가능) ──────────────────
  async function doSave(
    ops: OpsEmployee[],
    sales: SalesEmployee[],
    c: OtherCosts,
    rev: { sales: number; ops: number; opsContract: number } | null,
    ym?: string,
    dig?: DigEmployee[],
  ) {
    await fetch('/api/payroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        year_month: ym ?? yearMonth,
        employees: { ops_employees: ops, sales_employees: sales, dig_employees: dig ?? digEmps, other_costs: c, revenue_totals: rev },
        memo: '',
        edited: editedRef.current,
      }),
    })
  }

  // ── 자동저장 (state 변경 시 디바운스) ────────────────────
  useEffect(() => {
    // 항상 최신 state를 prevStateRef에 기록 (월 전환 자동저장에 사용)
    prevStateRef.current = { ops: opsEmps, sales: salesEmps, costs, rev: revTotals }
    if (!didInitLoad.current) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      doSave(opsEmps, salesEmps, costs, revTotals, undefined, digEmps)
    }, 1500)
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [opsEmps, salesEmps, digEmps, costs, revTotals]) // eslint-disable-line

  // ── 이번 달(새 구조 전환 전 달) 선금·잔금 방식 매출 — 개수 방식과 나란히 보여 주기 위해 ──
  const [v2Rev, setV2Rev] = useState<any>(null)
  useEffect(() => {
    setV2Rev(null)
    if (yearMonth >= OPS_V2_FROM || yearMonth < '2026-11') return
    let dead = false
    ;(async () => {
      try {
        const d = await (await fetch('/api/revenue')).json()
        const row = (d?.v2?.monthly || []).find((m: any) => m.month === yearMonth)
        if (!dead) setV2Rev(row || { prepayFund: 0, prepayCert: 0, balanceFund: 0, balanceCert: 0, total: 0, contracts: 0 })
      } catch {}
    })()
    return () => { dead = true }
  }, [yearMonth, revTotals]) // eslint-disable-line

  // ── 관리팀 직접 인증 업셀 금액 자동 반영 (담당자 이름 기준) ──
  useEffect(() => {
    if (yearMonth < OPS_V2_FROM) return
    let dead = false
    ;(async () => {
      try {
        const d = await (await fetch('/api/revenue')).json()
        const m: Record<string, number> = d?.v2?.opsUpsell?.[yearMonth] || {}
        if (dead) return
        setOpsEmps(prev => {
          let changed = false
          const next = prev.map(e => {
            const want = e.name ? (m[e.name.trim()] || 0) : 0
            if (Number(e.cert_upsell_rev || 0) === want) return e
            changed = true
            return { ...e, cert_upsell_rev: want }
          })
          return changed ? next : prev
        })
      } catch {}
    })()
    return () => { dead = true }
  }, [yearMonth, opsEmps.length]) // eslint-disable-line

  // ── 관리실장 새 보수 합계를 기록에 남긴다 (2026-12 급여부터) ──
  useEffect(() => {
    if (yearMonth < OPS_V2_FROM) return
    const totalRev = (revTotals?.sales || 0) + (revTotals?.ops || 0) + (revTotals?.opsContract || 0)
    setOpsEmps(prev => {
      let changed = false
      const next = prev.map(e => {
        if (!e.name) return e
        const c = calcOps(e, yearMonth, totalRev)
        const want = c.v2 ? c.before : undefined
        if ((e.v2_total ?? undefined) === want) return e
        changed = true
        return { ...e, v2_total: want }
      })
      return changed ? next : prev
    })
  }, [yearMonth, opsEmps, revTotals]) // eslint-disable-line

  // ── 새 구조(2026-11-16 이후 체결 건) 자동 계산 — 고객 DB 의 선금·잔금·인증사업 금액으로 영업 사원별 급여를 구한다 ──
  const v2CustRef = useRef<{ ym: string; list: any[] } | null>(null)
  const teamsRef = useRef<{ name: string; team_no: number }[] | null>(null)
  useEffect(() => {
    if (yearMonth < PAYROLL_V2_MONTH) return          // 시행(2026-11) 이전 달에는 새 구조 건이 없다
    if (!salesEmps.some(e => e.name)) return
    let dead = false
    ;(async () => {
      try {
        let list = v2CustRef.current?.ym === yearMonth ? v2CustRef.current.list : null
        if (!list) {
          const j = await (await fetch('/api/customers?scope=payroll')).json()
          list = j.customers || []
          v2CustRef.current = { ym: yearMonth, list: list! }
        }
        if (!teamsRef.current) {
          try { teamsRef.current = ((await (await fetch('/api/staff-teams')).json()).teams || []).map((t: any) => ({ name: t.name, team_no: t.team_no })) } catch { teamsRef.current = [] }
        }
        if (dead) return
        const teams = teamsRef.current || []
        setSalesEmps(prev => {
          let changed = false
          const next = prev.map(e => {
            if (!e.name) return e
            const tn = teamOf(teams, e.name)
            const sm = tn === 1
            const r = v2PayFor(list!, yearMonth, e.name, e.join_date, sm, e.pay_mode, e.resign_date)
            const nv = { newHire: r.newHire, stipend: r.stipend, stipendWorked: r.stipendWorked, stipendOf: r.stipendOf, stipendBiz: r.stipendBiz, startMember: r.startMember, rotation: r.rotation, prepayTotal: r.prepayTotal, prepayFund: r.prepayFund, rate: r.rate, tierPay: r.tierPay, balancePay: r.balancePay, certPay: r.certPay, promoWeeks: r.promoWeeks, weeklyPromo: r.weeklyPromo, newHireIncentive: r.newHireIncentive, total: r.total, entries: r.entries }
            if (e.team_no === tn && !!e.start_member === sm && Number(e.v2_total || 0) === r.total && JSON.stringify(e.v2 || null) === JSON.stringify(r.total > 0 || r.newHire || (r.rotation && yearMonth >= '2026-12') ? nv : null)) return e
            changed = true
            return { ...e, team_no: tn, start_member: sm, v2_total: r.total, v2: r.total > 0 || r.newHire || (r.rotation && yearMonth >= '2026-12') ? nv : undefined }
          })
          return changed ? next : prev
        })
      } catch { /* 새 구조 계산 실패해도 옛 계산은 그대로 */ }
    })()
    return () => { dead = true }
  }, [yearMonth, salesEmps]) // eslint-disable-line

  // ── 입사일(직원 정보, 없으면 계정 만든 날)과 팀 번호를 카드에 채운다 ──
  const staffRef = useRef<Promise<{ join: Record<string, string>; team: Record<string, number> }> | null>(null)
  useEffect(() => {
    if (!salesEmps.some(e => e.name && (!e.join_date || e.team_no === undefined))) return
    let dead = false
    staffRef.current ||= (async () => {
      const get = async (url: string) => { try { const r = await fetch(url); return r.ok ? await r.json() : {} } catch { return {} } }
      const [u, ps, tm] = await Promise.all([get('/api/users?role=sales'), get('/api/payslip-settings'), get('/api/staff-teams')])
      const join: Record<string, string> = {}, team: Record<string, number> = {}
      for (const x of (u.users || [])) if (x.name && x.created_at) join[x.name] = String(x.created_at).slice(0, 10)
      for (const x of (ps.settings?.employees || [])) if (x.name && x.join_date) join[x.name] = String(x.join_date).slice(0, 10)
      for (const x of (tm.teams || [])) if (x.name) team[x.name] = x.team_no
      return { join, team }
    })()
    staffRef.current.then(m => {
      if (dead) return
      setSalesEmps(prev => {
        let changed = false
        const next = prev.map(e => {
          const join = !e.join_date ? m.join[e.name] : undefined
          const team = e.team_no === undefined ? m.team[e.name] ?? 1 : undefined
          if (!e.name || (!join && team === undefined)) return e
          changed = true
          return { ...e, ...(join ? { join_date: join } : {}), ...(team !== undefined ? { team_no: team } : {}) }
        })
        return changed ? next : prev
      })
    })
    return () => { dead = true }
  }, [salesEmps]) // eslint-disable-line

  // ── 과거 월 계약 목록만 로드 (집계된 계약 표시용, salesEmps/doSave 건드리지 않음) ──
  // 저장된 contract_count(이미 환수 반영된 값)는 그대로 두고 지급명세 목록만 채움
  async function loadPastContractMap(ym: string) {
    try {
      const custRes = await fetch('/api/customers?scope=payroll')
      const custJson = await custRes.json()
      const liveMap = buildSalesContractMap(custJson.customers || [], ym)
      const details: Record<string, Array<{ company: string; amount: number; weight: number; date: string; refund?: boolean }>> = {}
      for (const [name, v] of Object.entries(liveMap)) {
        details[name] = v.details
      }
      // 환수 차감 표시 (목록에만 표시, count 재계산 안 함 — 저장된 값이 이미 반영된 값)
      ;(custJson.customers || []).forEach((c: any) => {
        const dedMonth = c.details?.refund_deduction_month
        if (dedMonth !== ym) return
        if (v2PayrollOn(c, ym)) return
        const name = baseSalesName(c.details?.refund_deduction_sales)
        if (!name) return
        const w = parseFloat(String(c.details?.refund_deduction_weight || 0)) || 0
        if (w <= 0) return
        const deductAmt = parseFloat(String(c.details?.refund_deduction_amount || 0)) || Math.round(w * 500_000)
        if (!details[name]) details[name] = []
        details[name].push({ company: `[환불차감] ${c.details?.refund_company || c.details?.company || c.name || ''}`, amount: -deductAmt, weight: -w, date: dedMonth, refund: true })
      })
      setSalesContractMap(details)
    } catch { /* 목록 로드 실패해도 계속 */ }
  }

  // ── 과거 월 관리팀 입금 내역(하단 표시용만, 저장값은 건드리지 않음) ──
  async function loadPastOpsEntries(ym: string) {
    try {
      const rv = await (await fetch(`/api/revenue?year_month=${ym}`)).json()
      setOpsAllFeeEntries((rv.thisMonthOps || []).map((e: any) => ({
        company: e.company || '', amount: e.amount || 0, date: e.date || '',
        ops_user_name: (e.ops_user_name || '').trim(),
      })))
    } catch { /* 표시용이므로 실패해도 계속 */ }
  }

  // ── 전월 불러오기: 고객 DB 실시간 집계 (이달이 아닐 때 사용) ─────────────
  const prevMonthLoad = useCallback(async () => {
    ++loadToken.current  // handleLoad가 진행 중이면 결과 무시하도록 토큰 무효화
    setAutoLoading(true)
    setMsg('')
    try {
      const [custRes, prRes, revRes] = await Promise.all([
        fetch('/api/customers?scope=payroll'),
        fetch(`/api/payrate?year_month=${yearMonth}`),
        fetch(`/api/revenue?year_month=${yearMonth}`),   // 해당 월 ops 수수료 복구용
      ])
      const [custJson, prData, revData] = await Promise.all([custRes.json(), prRes.json(), revRes.json()])

      // 영업팀 — 고객 DB에서 해당 월 계약 집계
      const live = salesFromCustomers(custJson.customers || [], yearMonth)
      setSalesContractMap(live.details)
      const newSalesEmps = applySales(salesEmps, live.salesByName)
      setSalesEmps(newSalesEmps)

      // 관리팀 — revenue API에서 해당 월 ops 수수료·뿌토 집계 (ops_cases 기반 정확한 이력)
      const opsEntriesForMonth: any[] = revData.thisMonthOps || []
      const opsPutoForMonth: any[]    = revData.thisMonthOpsContracts || []
      const opsFeeByName: Record<string, number>  = {}
      const opsPutoByName: Record<string, number> = {}
      const opsFeeDetailsByName: Record<string, OpsFeeDetail[]> = {}
      for (const e of opsEntriesForMonth) {
        // creator_role이 'ops' 또는 레거시(owner 없음, '')인 경우만 개인 급여 귀속
        // 'ceo'/'unknown' 등은 회사 매출에만 포함, 개인 귀속 제외
        const cr = (e as any).creator_role
        if (cr !== '' && cr !== 'ops') continue
        const name = (e.ops_user_name || '').trim()
        if (!name) continue
        opsFeeByName[name] = (opsFeeByName[name] || 0) + (e.amount || 0)
        if (!opsFeeDetailsByName[name]) opsFeeDetailsByName[name] = []
        opsFeeDetailsByName[name].push({ company: e.company || '', amount: e.amount || 0, date: e.date || '' })
      }
      for (const e of opsPutoForMonth) {
        const name = (e.ops_user_name || '').trim()
        if (!name) continue
        opsPutoByName[name] = (opsPutoByName[name] || 0) + (e.amount || 0)
      }
      const monthlySubBonusPrev = calcMonthlySubBonus(custJson.customers || [], yearMonth)
      const refundDeductions = calcRefundDeductions(custJson.customers || [], yearMonth)
      const newRevTotals = {
        sales:       Math.max(0, (revData.thisMonthSales || []).reduce((s: number, e: any) => s + (e.amount || 0), 0)),
        ops:         opsEntriesForMonth.reduce((s: number, e: any) => s + (e.amount || 0), 0),
        opsContract: opsPutoForMonth.reduce((s: number, e: any) => s + (e.amount || 0), 0),
      }
      setRevTotals(newRevTotals)
      const newOpsEmpsPrev = opsEmps.map(emp => {
        if (!emp.name) return emp
        const fKey = Object.keys(opsFeeByName).find(k => k === emp.name || k.includes(emp.name) || emp.name.includes(k))
        const pKey = Object.keys(opsPutoByName).find(k => k === emp.name || k.includes(emp.name) || emp.name.includes(k))
        const dKey = Object.keys(opsFeeDetailsByName).find(k => k === emp.name || k.includes(emp.name) || emp.name.includes(k))
        return {
          ...emp,
          fee_revenue:       fKey ? opsFeeByName[fKey]  : 0,
          puto_revenue:      pKey ? opsPutoByName[pKey] : 0,
          monthly_sub_bonus: emp.name.includes('윤지') ? monthlySubBonusPrev : 0,
          fee_details:       dKey ? opsFeeDetailsByName[dKey] : [],
        }
      })
      setOpsEmps(newOpsEmpsPrev)
      // 전체 ops 수수료 내역 저장 (아코디언 표시용)
      setOpsAllFeeEntries(
        opsEntriesForMonth.map((e: any) => ({
          company: e.company || '', amount: e.amount || 0, date: e.date || '',
          ops_user_name: (e.ops_user_name || '').trim(),
        }))
      )

      // payrate에서 인별 공급수 로드
      let prevTotalSupply = 0
      try {
        if (prData.record?.employee_details) {
          const details = prData.record.employee_details as any[]
          const perPerson = details
            .filter((e: any) => e.name && !isTester(e.name))
            .map((e: any) => {
              const fromDaily = e.daily_supplies
                ? Object.values(e.daily_supplies).reduce((ss: number, v: any) => ss + Number(v || 0), 0)
                : 0
              return { name: String(e.name), count: fromDaily > 0 ? fromDaily : Number(e.supply_count || 0) }
            })
          prevTotalSupply = perPerson.reduce((s: number, p: { count: number }) => s + p.count, 0)
          setPerPersonSupply(perPerson)
          if (prevTotalSupply > 0) setCosts(p => ({ ...p, db_count: prevTotalSupply }))
        }
      } catch { /* payrate 실패해도 계속 */ }

      // 저장 — db_count는 payrate 실계산값 사용 (stale costs 사용 금지)
      const savedCosts = prevTotalSupply > 0
        ? { ...costs, db_count: prevTotalSupply }
        : costs
      await doSave(newOpsEmpsPrev, newSalesEmps, savedCosts, newRevTotals)

      const ts = nowTimestamp()
      setLastUpdated(ts)
      setMsg('불러오기 완료')
    } catch {
      setMsg('불러오기 실패')
    } finally {
      setAutoLoading(false)
    }
  }, [yearMonth, salesEmps, opsEmps, costs, revTotals]) // eslint-disable-line

  // ── 자동 반영 ─────────────────────────────────────────────
  // baseOps/baseSales/baseCosts: handleLoad에서 호출 시 새로 로드한 값 전달 (stale closure 방지)
  const autoLoad = useCallback(async (
    baseOps?: OpsEmployee[],
    baseSales?: SalesEmployee[],
    baseCosts?: OtherCosts,
    baseDig?: DigEmployee[]
  ) => {
    const currentOps   = baseOps   || opsEmps
    const currentSales = baseSales || salesEmps
    const currentCosts = baseCosts || costs
    // 방금 불러온 발굴팀 명단을 우선 사용 (예전 state로 덮어써서 직원이 사라지던 문제 방지)
    const currentDig   = baseDig   || digEmps
    setAutoLoading(true)
    setMsg('')
    try {
      const res  = await fetch('/api/revenue')
      const data = await res.json()

      const salesEntries: any[]    = data.thisMonthSales    || []
      const opsEntries: any[]      = data.thisMonthOps      || []
      const contractEntries: any[] = data.thisMonthOpsContracts || []

      const newRevTotals = {
        sales:       salesEntries.reduce((s: number, e: any) => s + (e.amount || 0), 0),
        ops:         opsEntries.reduce((s: number, e: any) => s + (e.amount || 0), 0),
        opsContract: contractEntries.reduce((s: number, e: any) => s + (e.amount || 0), 0),
      }

      setRevTotals(newRevTotals)

      // 영업팀 — 고객 DB 계약 기준(지난달·불러오기와 같은 계산)
      const custAll = await (await fetch('/api/customers?scope=payroll')).json()
      if (!Array.isArray(custAll.customers)) throw new Error('고객 목록 없음')   // 못 읽었으면 0 으로 덮어쓰지 않는다
      const live = salesFromCustomers(custAll.customers, yearMonth)
      setSalesContractMap(live.details)
      const newSalesEmps = applySales(currentSales, live.salesByName)
      setSalesEmps(newSalesEmps)

      // 관리팀 — 급여 귀속: role='ops' 계정 케이스만 개인 귀속 (대표 케이스 제외)
      const opsFeeByName: Record<string, number>  = {}
      const opsPutoByName: Record<string, number> = {}
      const opsFeeDetailsByName: Record<string, OpsFeeDetail[]> = {}
      for (const e of opsEntries) {
        // creator_role이 'ops' 또는 레거시(owner 없음, '')인 경우만 개인 급여 귀속
        const cr = (e as any).creator_role
        if (cr !== '' && cr !== 'ops') continue
        const name = (e.ops_user_name || '').trim()
        if (!name) continue
        opsFeeByName[name] = (opsFeeByName[name] || 0) + (e.amount || 0)
        if (!opsFeeDetailsByName[name]) opsFeeDetailsByName[name] = []
        opsFeeDetailsByName[name].push({ company: e.company || '', amount: e.amount || 0, date: e.date || '' })
      }
      for (const e of contractEntries) {
        const name = (e.ops_user_name || '').trim()
        if (!name) continue
        opsPutoByName[name] = (opsPutoByName[name] || 0) + (e.amount || 0)
      }
      // 월정기권 보너스 — 고객 DB에서 이번달 월정기권 계약 집계
      let monthlySubBonusTotal = 0
      try {
        const custRes2 = await fetch('/api/customers?scope=payroll')
        const custJson2 = await custRes2.json()
        monthlySubBonusTotal = calcMonthlySubBonus(custJson2.customers || [], yearMonth)
      } catch { /* 계속 */ }
      const newOpsEmps = currentOps.map(emp => {
        if (!emp.name) return emp
        const key  = Object.keys(opsFeeByName).find(k => k === emp.name || k.includes(emp.name) || emp.name.includes(k))
        const pKey = Object.keys(opsPutoByName).find(k => k === emp.name || k.includes(emp.name) || emp.name.includes(k))
        const dKey = Object.keys(opsFeeDetailsByName).find(k => k === emp.name || k.includes(emp.name) || emp.name.includes(k))
        const isYunji = emp.name.includes('윤지')
        return {
          ...emp,
          fee_revenue:       key  ? opsFeeByName[key]   : 0,
          puto_revenue:      pKey ? opsPutoByName[pKey]  : 0,
          monthly_sub_bonus: isYunji ? monthlySubBonusTotal : 0,
          fee_details:       dKey ? opsFeeDetailsByName[dKey] : [],
        }
      })
      setOpsEmps(newOpsEmps)
      // 전체 ops 수수료 내역 저장 (아코디언 표시용)
      setOpsAllFeeEntries(
        opsEntries.map((e: any) => ({
          company: e.company || '', amount: e.amount || 0, date: e.date || '',
          ops_user_name: (e.ops_user_name || '').trim(),
        }))
      )

      // DB 공급 갯수 자동 반영
      let newCosts = currentCosts
      try {
        const prRes  = await fetch(`/api/payrate?year_month=${yearMonth}`)
        const prData = await prRes.json()
        if (prData.record?.employee_details) {
          const details = prData.record.employee_details as any[]
          const perPerson = details
            .filter((e: any) => e.name && !isTester(e.name))
            .map((e: any) => {
              const fromDaily = e.daily_supplies
                ? Object.values(e.daily_supplies).reduce((ss: number, v: any) => ss + Number(v || 0), 0)
                : 0
              return { name: String(e.name), count: fromDaily > 0 ? fromDaily : Number(e.supply_count || 0) }
            })
          const totalSupply = perPerson.reduce((s: number, p: { count: number }) => s + p.count, 0)
          if (totalSupply > 0) {
            newCosts = { ...currentCosts, db_count: totalSupply }
            setCosts(newCosts)
            setPerPersonSupply(perPerson)
          }
        }
      } catch {
        // payrate 실패해도 revenue 반영은 성공
      }

      // 발굴팀 승인 건수 자동 반영
      let newDigEmps = currentDig
      try {
        const digRes  = await fetch(`/api/dig-prospects?year_month=${yearMonth}`)
        const digJson = await digRes.json()
        const digProspects: any[] = digJson.prospects || digJson.data || []
        const monthKey = yearMonth
        const countByUser: Record<string, number> = {}
        for (const p of digProspects) {
          if ((p.status === 'approved' || p.status === 'assigned') && (p.call_date || '').startsWith(monthKey)) {
            const uid = String(p.user_id || '')
            const uname = (p.user_name || p.dig_user_name || '').trim()
            const key = uname || uid
            if (key) countByUser[key] = (countByUser[key] || 0) + 1
          }
        }
        newDigEmps = currentDig.map(e => {
          if (!e.name) return e
          const key = Object.keys(countByUser).find(k => k === e.name || k.includes(e.name) || e.name.includes(k))
          return key ? { ...e, approved_count: countByUser[key] } : e
        })
        // 신규로 들어온 발굴팀 직원(계정이 있거나 이번 달 승인 건이 있는데 명단에 없는 사람)은 자동으로 추가
        try {
          const ur = await fetch('/api/users?role=dig')
          const uj = ur.ok ? await ur.json() : { users: [] }
          const names = new Set<string>([...(uj.users || []).map((u: any) => String(u.name || '').trim()), ...Object.keys(countByUser)])
          for (const nm of names) {
            if (!nm || isTester(nm)) continue
            if (newDigEmps.some(e => e.name && (e.name === nm || nm.includes(e.name) || e.name.includes(nm)))) continue
            newDigEmps = [...newDigEmps, { ...defaultDig(), name: nm, approved_count: countByUser[nm] || 0 }]
          }
        } catch { /* 명단 조회 실패해도 계속 */ }
        setDigEmps(newDigEmps)
      } catch { /* 발굴팀 로드 실패해도 계속 */ }

      // 직원관리에서 퇴사 처리한 사람의 퇴사일을 급여에도 반영 → 퇴사월 일할이 자동으로 굳는다
      let finalSales = newSalesEmps
      try {
        const psRes = await fetch('/api/payslip-settings')
        const psEmps: any[] = psRes.ok ? ((await psRes.json()).settings?.employees || []) : []
        const resignOf = (name: string) => {
          const hit = psEmps.find(p => p.resign_date && p.name && (p.name === name || name.includes(p.name) || p.name.includes(name)))
          return hit ? String(hit.resign_date) : ''
        }
        finalSales = newSalesEmps.map(e => { const d = e.name && !e.resign_date ? resignOf(e.name) : ''; return d ? { ...e, resign_date: d } : e })
        newDigEmps = newDigEmps.map(e => { const d = e.name && !e.resign_date ? resignOf(e.name) : ''; return d ? { ...e, resign_date: d } : e })
        setSalesEmps(finalSales); setDigEmps(newDigEmps)
      } catch { /* 퇴사일 동기화 실패해도 계속 */ }

      // 자동저장
      await doSave(newOpsEmps, finalSales, newCosts, newRevTotals, undefined, newDigEmps)

      const ts = nowTimestamp()
      setLastUpdated(ts)
      setMsg('자동 반영 완료')
    } catch {
      setMsg('자동 로드 실패')
    } finally {
      setAutoLoading(false)
    }
  }, [yearMonth, opsEmps, salesEmps, costs, digEmps]) // eslint-disable-line

  // ── 불러오기 ──────────────────────────────────────────────
  async function handleLoad() {
    const token = ++loadToken.current
    setLoading(true)
    setMsg('')
    didInitLoad.current = false
    editedRef.current = false
    const [res, prRes] = await Promise.all([
      fetch(`/api/payroll?year_month=${yearMonth}`),
      fetch(`/api/payrate?year_month=${yearMonth}`),
    ])
    const json = await res.json()
    // payrate 에서 인별 공급수 로드
    let payrateTotalSupply = 0
    try {
      const prData = await prRes.json()
      if (prData.record?.employee_details) {
        const details = prData.record.employee_details as any[]
        const perPerson = details
          .filter((e: any) => e.name && !isTester(e.name))
          .map((e: any) => {
            const fromDaily = e.daily_supplies
              ? Object.values(e.daily_supplies).reduce((ss: number, v: any) => ss + Number(v || 0), 0)
              : 0
            return { name: String(e.name), count: fromDaily > 0 ? fromDaily : Number(e.supply_count || 0) }
          })
        payrateTotalSupply = perPerson.reduce((s: number, p: { count: number }) => s + p.count, 0)
        setPerPersonSupply(perPerson)
      } else {
        setPerPersonSupply([])
      }
    } catch { setPerPersonSupply([]) }

    // prevMonthLoad가 먼저 실행된 경우 handleLoad 결과 무시 (race condition 방지)
    if (token !== loadToken.current) { setLoading(false); return }

    if (json.record?.employees) {
      const d = json.record.employees
      // 새로 로드한 값을 변수에 먼저 저장 — autoLoad에 직접 전달해 stale closure 방지
      const freshOps   = d.ops_employees  || opsEmps
      const freshSales = d.sales_employees || salesEmps
      const freshDig   = d.dig_employees  || []
      const rawCosts   = d.other_costs ? { ...defaultCosts(), ...d.other_costs } : costs
      // payrate 실계산값이 있으면 db_count를 실계산값으로 덮어씀 (저장값과 배지가 항상 일치)
      const freshCosts = payrateTotalSupply > 0
        ? { ...rawCosts, db_count: payrateTotalSupply }
        : rawCosts
      setOpsEmps(freshOps)
      setSalesEmps(freshSales)
      setDigEmps(freshDig)
      setCosts(freshCosts)
      if (d.revenue_totals) setRevTotals(d.revenue_totals)
      // 현재 월이면 저장된 레코드 로드 후 자동으로 최신 계약 데이터 반영
      if (yearMonth === thisMonth()) {
        setMsg('불러오기 완료 — 최신 계약 자동 반영 중…')
        await autoLoad(freshOps, freshSales, freshCosts, freshDig)
      } else {
        setMsg('불러오기 완료')
        if (yearMonth === prevYm() && yearMonth >= LIVE_FROM) {
          try {
            const cj = await (await fetch('/api/customers?scope=payroll')).json()
            if (token === loadToken.current && Array.isArray(cj.customers)) {
              const live = salesFromCustomers(cj.customers, yearMonth)
              setSalesContractMap(live.details)
              const synced = applySales(freshSales, live.salesByName)
              if (JSON.stringify(synced) !== JSON.stringify(freshSales)) {
                setSalesEmps(synced)
                await doSave(freshOps, synced, freshCosts, d.revenue_totals || null, yearMonth, freshDig)
                setMsg('불러오기 완료 — 계약 내역에 맞춰 갱신했습니다')
              }
            }
          } catch { setMsg('불러오기 완료 (계약 내역 대조는 실패)') }
        } else {
          await loadPastContractMap(yearMonth)
        }
        await loadPastOpsEntries(yearMonth)
      }
    } else {
      // 새 달: 직원 명단·기본급만 이어받고 매출·시상금·성과급은 비운 상태로 시작
      const rOps   = opsEmps.map(e => ({ ...e, fee_revenue: 0, puto_revenue: 0, performance_bonus: 0, monthly_sub_bonus: 0, awards: [], advances: [], fee_details: [] }))
      const rSales = salesEmps.map(e => ({ ...e, contract_revenue: 0, contract_count: 0, performance_bonus: 0, awards: [], advances: [], pay_mode: undefined, work_days: undefined, memo: '' }))
      const rDig   = digEmps.map(e => ({ ...e, approved_count: 0, awards: [], advances: [], leave_days: [] }))
      setOpsEmps(rOps); setSalesEmps(rSales); setDigEmps(rDig)
      if (yearMonth === thisMonth()) await autoLoad(rOps, rSales, costs, rDig)
      else {
        setMsg('저장된 데이터 없음')
        await loadPastContractMap(yearMonth)
        await loadPastOpsEntries(yearMonth)
      }
    }
    didInitLoad.current = true
    setLoading(false)
  }

  useEffect(() => {
    const prev = prevMonthRef.current
    prevMonthRef.current = yearMonth

    // 월이 실제로 바뀌었고 이전 달 데이터가 로드된 상태라면 → 이전 달 데이터 자동저장
    if (prev !== yearMonth && didInitLoad.current) {
      const s = prevStateRef.current
      doSave(s.ops, s.sales, s.costs, s.rev, prev).catch(() => {})
    }

    handleLoad()
  }, [yearMonth]) // eslint-disable-line

  // ── 업데이트 헬퍼 ─────────────────────────────────────────
  function updateOps(i: number, f: keyof OpsEmployee, v: string) {
    setOpsEmps(prev => { const n = [...prev]; n[i] = { ...n[i], [f]: f === 'name' ? v : parseInput(v) }; return n })
  }
  function removeOps(i: number) { setOpsEmps(prev => prev.filter((_, j) => j !== i)) }

  function updateSales(i: number, f: keyof Omit<SalesEmployee, 'awards'>, v: string) {
    setSalesEmps(prev => { const n = [...prev]; n[i] = { ...n[i], [f]: f === 'name' ? v : parseInput(v) }; return n })
  }
  function patchSales(i: number, patch: Partial<SalesEmployee>) {
    editedRef.current = true
    setSalesEmps(prev => { const n = [...prev]; n[i] = { ...n[i], ...patch }; return n })
  }
  function removeSales(i: number) { setSalesEmps(prev => prev.filter((_, j) => j !== i)) }
  function addAward(ei: number) {
    setSalesEmps(prev => { const n = [...prev]; n[ei] = { ...n[ei], awards: [...(n[ei].awards || []), { reason: '', amount: 0 }] }; return n })
  }
  function updateAward(ei: number, ai: number, f: keyof AwardItem, v: string) {
    setSalesEmps(prev => {
      const n = [...prev]; const aw = [...(n[ei].awards || [])]
      aw[ai] = { ...aw[ai], [f]: f === 'amount' ? parseInput(v) : v }
      n[ei] = { ...n[ei], awards: aw }; return n
    })
  }
  function removeAward(ei: number, ai: number) {
    setSalesEmps(prev => { const n = [...prev]; n[ei] = { ...n[ei], awards: n[ei].awards.filter((_, j) => j !== ai) }; return n })
  }

  function addOpsAward(ei: number) {
    setOpsEmps(prev => { const n = [...prev]; n[ei] = { ...n[ei], awards: [...(n[ei].awards || []), { reason: '', amount: 0 }] }; return n })
  }
  function updateOpsAward(ei: number, ai: number, f: keyof AwardItem, v: string) {
    setOpsEmps(prev => {
      const n = [...prev]; const aw = [...(n[ei].awards || [])]
      aw[ai] = { ...aw[ai], [f]: f === 'amount' ? parseInput(v) : v }
      n[ei] = { ...n[ei], awards: aw }; return n
    })
  }
  function removeOpsAward(ei: number, ai: number) {
    setOpsEmps(prev => { const n = [...prev]; n[ei] = { ...n[ei], awards: n[ei].awards.filter((_, j) => j !== ai) }; return n })
  }

  function updateDig(i: number, f: keyof DigEmployee, v: string) {
    setDigEmps(prev => { const n = [...prev]; n[i] = { ...n[i], [f]: f === 'name' ? v : (f === 'approved_count' ? (parseInt(v.replace(/[^0-9]/g, ''), 10) || 0) : v) }; return n })
  }
  function updateDigLeave(i: number, days: string[]) { setDigEmps(prev => { const n = [...prev]; n[i] = { ...n[i], leave_days: days }; return n }) }
  function removeDig(i: number) { setDigEmps(prev => prev.filter((_, j) => j !== i)) }
  function addDigAward(ei: number) {
    setDigEmps(prev => { const n = [...prev]; n[ei] = { ...n[ei], awards: [...(n[ei].awards || []), { reason: '', amount: 0 }] }; return n })
  }
  function updateDigAward(ei: number, ai: number, f: keyof AwardItem, v: string) {
    setDigEmps(prev => {
      const n = [...prev]; const aw = [...(n[ei].awards || [])]
      aw[ai] = { ...aw[ai], [f]: f === 'amount' ? parseInput(v) : v }
      n[ei] = { ...n[ei], awards: aw }; return n
    })
  }
  function removeDigAward(ei: number, ai: number) {
    setDigEmps(prev => { const n = [...prev]; n[ei] = { ...n[ei], awards: n[ei].awards.filter((_, j) => j !== ai) }; return n })
  }

  // ── 손익 집계 ─────────────────────────────────────────────
  const opsCalcs   = opsEmps.map(e => calcOps(e, yearMonth, (revTotals?.sales || 0) + (revTotals?.ops || 0) + (revTotals?.opsContract || 0)))
  const salesCalcs = salesEmps.map(e => calcSales(e, yearMonth))
  const digCalcs   = digEmps.map(e => calcDig(e, yearMonth))

  const opsTotalBefore   = opsCalcs.reduce((s, c) => s + c.before, 0)
  const opsTotalAfter    = opsCalcs.reduce((s, c) => s + c.after,  0)
  const salesTotalBefore = salesCalcs.reduce((s, c) => s + c.before, 0)
  const salesTotalAfter  = salesCalcs.reduce((s, c) => s + c.after,  0)
  const digTotalBefore   = digCalcs.reduce((s, c) => s + c.before, 0)
  const digTotalAfter    = digCalcs.reduce((s, c) => s + c.after,  0)
  const laborCost = opsTotalBefore + salesTotalBefore + digTotalBefore

  const autoSalesFixed = pfFixed.loans + pfFixed.subs

  const totalRevenue  = (revTotals?.sales || 0) + (revTotals?.ops || 0) + (revTotals?.opsContract || 0)
  const tax           = Math.round(totalRevenue * 0.10)
  const dbCost        = Number(costs.db_count) * Number(costs.db_unit_price)
  const otherItemsSum = (costs.sales_other_items || []).reduce((s, i) => s + Number(i.amount || 0), 0)
  const otherTotal    = dbCost + Number(costs.rent) + Number(costs.mgmt) + autoSalesFixed + otherItemsSum
  const netProfit     = totalRevenue - tax - laborCost - otherTotal
  const realTakeHome  = netProfit - Number(costs.personal_card) - Number(costs.personal_rent)

  const isCurrentMonth = yearMonth === thisMonth()

  const namedOps   = opsEmps.filter(e => e.name.trim())
  const namedSales = salesEmps.filter(e => e.name.trim())
  const namedDig   = digEmps.filter(e => e.name.trim())

  return (
    <div className="space-y-6 pb-10 max-w-[1500px] mx-auto"
      onChangeCapture={() => { editedRef.current = true }}
      onClickCapture={e => { const t = (e.target as HTMLElement).closest('button'); if (t && /추가|✕|×|삭제/.test(t.textContent || '')) editedRef.current = true }}>

      {/* ── 헤더 바 ── */}
      <div className="flex items-center gap-3 flex-wrap">
        <input type="month" value={yearMonth} onChange={e => setYearMonth(e.target.value)}
          className="border-[1.5px] border-gray-200 rounded-2xl px-4 py-2.5 text-[15px] font-semibold focus:outline-none focus:border-[#b8995a] bg-white" />

        <button
          onClick={isCurrentMonth ? () => autoLoad() : prevMonthLoad}
          disabled={autoLoading}
          className="flex items-center gap-1.5 bg-white hover:bg-gray-50 disabled:opacity-40 text-[#0b2140] border-[1.5px] border-gray-200 px-4 py-2.5 rounded-2xl text-[14px] font-bold transition-colors">
          {autoLoading ? '반영 중...' : isCurrentMonth ? '이달 매출 자동 반영' : '불러오기'}
        </button>

        <button
          onClick={async () => {
            setSaving(true)
            setMsg('')
            editedRef.current = true   // 직접 누른 저장은 화면 값 그대로 확정
            try {
              await doSave(opsEmps, salesEmps, costs, revTotals)
              setMsg('저장 완료')
            } catch { setMsg('저장 실패') }
            finally { setSaving(false) }
          }}
          disabled={saving}
          className="flex items-center gap-1.5 bg-gradient-to-r from-[#0b2140] to-[#4a5a9a] hover:-translate-y-0.5 disabled:opacity-40 text-white px-6 py-2.5 rounded-2xl text-[14px] font-bold shadow-[0_10px_22px_-10px_rgba(11,33,64,.7)] transition-all">
          {saving ? '저장 중...' : '저장하기'}
        </button>

        {loading && <span className="text-xs text-blue-500 animate-pulse">불러오는 중...</span>}

        {msg && (
          <div className="flex items-center gap-2">
            <span className={`text-xs font-medium ${msg.includes('완료') ? 'text-emerald-600' : msg.includes('실패') ? 'text-red-500' : 'text-gray-500'}`}>
              {msg}
            </span>
            {lastUpdated && msg.includes('완료') && (
              <span className="text-[10px] text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                {lastUpdated} 기준
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── 핵심 요약 ── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-3xl p-5 bg-white border border-gray-100 shadow-sm">
          <p className="text-[14px] text-gray-500 font-semibold">총 매출</p>
          <p className="text-[28px] leading-tight font-black text-[#0b2140] tabular-nums mt-1">{totalRevenue > 0 ? fmtM2(totalRevenue) : '—'}</p>
          <p className="text-[12.5px] text-gray-400 tabular-nums">{totalRevenue > 0 ? totalRevenue.toLocaleString('ko-KR') + '원' : ''}</p>
        </div>
        <div className="rounded-3xl p-5 bg-white border border-gray-100 shadow-sm">
          <p className="text-[14px] text-gray-500 font-semibold">총 비용 <span className="font-normal text-gray-400">(세금적립·인건비·운영비)</span></p>
          <p className="text-[28px] leading-tight font-black text-red-500 tabular-nums mt-1">{totalRevenue > 0 ? fmtM2(tax + laborCost + otherTotal) : '—'}</p>
          <p className="text-[12.5px] text-gray-400 tabular-nums">{totalRevenue > 0 ? (tax + laborCost + otherTotal).toLocaleString('ko-KR') + '원' : ''}</p>
        </div>
        <div className="rounded-3xl p-5 bg-white border border-gray-100 shadow-sm">
          <p className="text-[14px] text-gray-500 font-semibold">직원 인건비 <span className="font-normal text-gray-400">(총)</span></p>
          <p className="text-[28px] leading-tight font-black text-orange-600 tabular-nums mt-1">{laborCost > 0 ? fmtM2(laborCost) : '—'}</p>
          <p className="text-[12.5px] text-gray-400 tabular-nums">{laborCost > 0 ? laborCost.toLocaleString('ko-KR') + '원' + (totalRevenue > 0 ? ` · 매출의 ${((laborCost / totalRevenue) * 100).toFixed(1)}%` : '') : ''}</p>
        </div>
        <div className={`rounded-3xl p-5 border shadow-sm ${netProfit >= 0 ? 'bg-emerald-50 border-emerald-100' : 'bg-red-50 border-red-100'}`}>
          <p className={`text-[14px] font-semibold ${netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>순이익</p>
          <p className={`text-[28px] leading-tight font-black tabular-nums mt-1 ${netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{totalRevenue > 0 ? fmtM2(netProfit) : '—'}</p>
          <p className="text-[12.5px] text-gray-500">{totalRevenue > 0 ? `이익률 ${((netProfit / totalRevenue) * 100).toFixed(1)}%` : ''}</p>
        </div>
        <div className="rounded-3xl p-5 text-white bg-gradient-to-br from-[#10203a] to-[#0a1424] shadow-sm">
          <p className="text-[14px] text-white/65 font-semibold">대표 실수령 <span className="font-normal text-white/45">(개인지출 뺀 뒤)</span></p>
          <p className={`text-[28px] leading-tight font-black tabular-nums mt-1 ${realTakeHome >= 0 ? 'text-[#E8D080]' : 'text-[#ff9b9b]'}`}>{totalRevenue > 0 ? fmtM2(realTakeHome) : '—'}</p>
          <p className="text-[12.5px] text-white/45 tabular-nums">{totalRevenue > 0 ? realTakeHome.toLocaleString('ko-KR') + '원' : ''}</p>
        </div>
      </div>

      {/* ── 팀별 급여 (영업팀 · 관리팀 · 발굴팀) ── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">

        {/* 영업팀 */}
        <div className="min-w-0 space-y-3 bg-white rounded-3xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-[18px] font-black text-[#0b2140]">영업팀</h3>
            {namedSales.length > 0 && (
              <div className="flex items-center gap-2 text-[13px] text-gray-500">
                <span>전 <span className="font-bold text-blue-600">{salesTotalBefore.toLocaleString('ko-KR')}원</span></span>
                <span className="text-gray-300">|</span>
                <span>후 <span className="font-bold text-[#C5A258]">{salesTotalAfter.toLocaleString('ko-KR')}원</span></span>
              </div>
            )}
          </div>

          {salesEmps.map((emp, i) => {
            const empName = emp.name.trim()
            const matched = empName
              ? Object.keys(salesContractMap).find(k => k === empName || k.includes(empName) || empName.includes(k))
              : undefined
            const contracts: Array<{ company: string; amount: number; weight: number; date: string }> = matched ? salesContractMap[matched] : []
            return (
              <div key={i}>
                <SalesCard onAdvance={(i, v) => { editedRef.current = true; setSalesEmps(prev => prev.map((x, j) => (j === i ? { ...x, advances: v } : x))) }}
              emp={emp} idx={i} yearMonth={yearMonth}
                  onChange={updateSales} onPatch={patchSales} onRemove={removeSales}
                  onAddAward={addAward} onUpdateAward={updateAward} onRemoveAward={removeAward} />
                {empName && (emp.v2?.entries?.length ?? 0) > 0 && (
                  <details open className="mt-1 bg-emerald-50 border border-emerald-100 rounded-xl overflow-hidden">
                    <summary className="px-3 py-1.5 text-[10px] font-semibold text-emerald-700 cursor-pointer select-none">
                      새 구조 매출 내역 {emp.v2!.entries!.length}건 — 선금 {(emp.v2!.prepayFund || 0).toLocaleString('ko-KR')}원 · 구간 {Math.round((emp.v2!.rate || 0) * 100)}%
                    </summary>
                    <div className="px-3 pb-2">
                      <div className="grid grid-cols-[52px_1fr_46px_70px_70px] gap-x-2 text-[9px] text-gray-400 border-b border-emerald-100 py-0.5"><span>날짜</span><span>업체</span><span>구분</span><span className="text-right">자금 매출</span><span className="text-right">인증 매출</span></div>
                      {[...emp.v2!.entries!].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((e, ei) => (
                        <div key={ei} className={`grid grid-cols-[52px_1fr_46px_70px_70px] gap-x-2 text-[10px] py-0.5 border-b last:border-0 ${e.kind === '환불차감' ? 'border-rose-100 text-rose-600' : 'border-emerald-100 text-gray-700'}`}>
                          <span className="text-gray-400">{String(e.date).slice(5, 10)}</span>
                          <span className="truncate font-medium">{e.company}</span>
                          <span className={e.kind === '잔금' ? 'text-sky-600' : e.kind === '환불차감' ? 'text-rose-600' : 'text-emerald-600'}>{e.kind === '환불차감' ? '해지차감' : e.kind}</span>
                          <span className="text-right tabular-nums">{e.fund ? e.fund.toLocaleString('ko-KR') : '—'}</span>
                          <span className="text-right tabular-nums">{e.cert ? e.cert.toLocaleString('ko-KR') : '—'}</span>
                        </div>
                      ))}
                      <p className="text-[9px] text-gray-400 mt-1">선금 = 계약일이 이 달인 건의 입금(부가세 제외), 잔금 = 이 달에 들어온 추가 입금. 구간 인센은 선금(자금)만, 인증은 고정 20%.</p>
                    </div>
                  </details>
                )}
                {empName && (
                  <details className="mt-1 bg-amber-50 border border-amber-100 rounded-xl overflow-hidden">
                    <summary className="px-3 py-1.5 text-[10px] font-semibold text-amber-700 cursor-pointer select-none">
                      집계된 계약 {contracts.length}건 ({isRevMonth(yearMonth) ? '매출 ' : ''}{qtyText(contracts.reduce((s, c) => s + c.weight, 0), yearMonth)}{cnt(yearMonth, '개')}) — 클릭해서 확인
                    </summary>
                    <div className="px-3 pb-2 space-y-0.5">
                      {contracts.length === 0 ? (
                        <p className="text-[10px] text-gray-400 py-1">자동반영 후 목록이 표시됩니다</p>
                      ) : [...contracts].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((c, ci) => (
                        <div key={ci} className={`flex items-center justify-between text-[10px] py-0.5 border-b last:border-0 ${(c as any).refund ? 'border-rose-100 bg-rose-50/50' : 'border-amber-100'}`}>
                          <span className={`font-medium ${(c as any).refund ? 'text-rose-600' : 'text-gray-700'}`}>{c.company}</span>
                          <div className="flex items-center gap-3 text-gray-400">
                            <span>{c.date.slice(0, 10)}</span>
                            <span className={`font-semibold ${(c as any).refund ? 'text-rose-600' : 'text-amber-600'}`}>{isRevMonth(yearMonth) ? '매출 ' : ''}{qtyText(Number(c.weight), yearMonth)}{cnt(yearMonth, '개')}</span>
                            {(c as any).refund
                              ? <span className="text-rose-600 font-semibold">{c.amount !== 0 ? c.amount.toLocaleString('ko-KR') + '원' : '—'}</span>
                              : <span>{c.amount > 0 ? c.amount.toLocaleString('ko-KR') + '원' : '—'}</span>
                            }
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )
          })}

          <button onClick={() => setSalesEmps(prev => [...prev, defaultSales()])}
            className="w-full py-2 border border-dashed border-gray-300 rounded-xl text-xs text-gray-400 hover:border-[#C5A258]/60 hover:text-[#C5A258]/80 transition-colors">
            + 직원 추가
          </button>
        </div>

        {/* 관리팀 */}
        <div className="min-w-0 space-y-3 bg-white rounded-3xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-[18px] font-black text-[#0b2140]">관리팀</h3>
            {namedOps.length > 0 && (
              <div className="flex items-center gap-2 text-[13px] text-gray-500">
                <span>전 <span className="font-bold text-blue-600">{opsTotalBefore.toLocaleString('ko-KR')}원</span></span>
                <span className="text-gray-300">|</span>
                <span>후 <span className="font-bold text-[#1B2A45]">{opsTotalAfter.toLocaleString('ko-KR')}원</span></span>
              </div>
            )}
          </div>

          {opsEmps.map((emp, i) => (
            <OpsCard onAdvance={(i, v) => { editedRef.current = true; setOpsEmps(prev => prev.map((x, j) => (j === i ? { ...x, advances: v } : x))) }}
              key={i} emp={emp} idx={i} ym={yearMonth} totalRev={(revTotals?.sales || 0) + (revTotals?.ops || 0) + (revTotals?.opsContract || 0)} onChange={updateOps} onRemove={removeOps}
              onAddAward={addOpsAward} onUpdateAward={updateOpsAward} onRemoveAward={removeOpsAward} />
          ))}

          {/* 수수료 입금 내역 — 직원별 아코디언 */}
          {opsAllFeeEntries.length > 0 && (() => {
            // 직원별 그룹핑
            const grouped: Record<string, Array<OpsFeeDetail & { ops_user_name: string }>> = {}
            for (const e of opsAllFeeEntries) {
              const key = e.ops_user_name || '(이름 없음)'
              if (!grouped[key]) grouped[key] = []
              grouped[key].push(e)
            }
            return (
              <div className="mt-1 space-y-1">
                {Object.entries(grouped).map(([empName, entries]) => (
                  <details key={empName} className="bg-sky-50 border border-sky-100 rounded-xl overflow-hidden">
                    <summary className="px-3 py-1.5 text-[10px] font-semibold text-sky-700 cursor-pointer select-none flex items-center justify-between">
                      <span>{empName} — {entries.length}건</span>
                      <span className="font-bold text-sky-600">{entries.reduce((s, e) => s + e.amount, 0).toLocaleString('ko-KR')}원</span>
                    </summary>
                    <div className="px-3 pb-2 space-y-0.5">
                      {entries
                        .slice()
                        .sort((a, b) => (a.date > b.date ? -1 : 1))
                        .map((e, ci) => (
                          <div key={ci} className="flex items-center justify-between text-[10px] py-0.5 border-b last:border-0 border-sky-100">
                            <span className="font-medium text-gray-700 truncate max-w-[150px]">{e.company}</span>
                            <div className="flex items-center gap-3 text-gray-400 shrink-0 ml-1">
                              <span>{e.date.slice(0, 10)}</span>
                              <span className="font-semibold text-sky-600">{e.amount.toLocaleString('ko-KR')}원</span>
                            </div>
                          </div>
                        ))}
                    </div>
                  </details>
                ))}
              </div>
            )
          })()}

          <button onClick={() => setOpsEmps(prev => [...prev, defaultOps()])}
            className="w-full py-2 border border-dashed border-gray-300 rounded-xl text-xs text-gray-400 hover:border-[#1B2A45]/40 hover:text-[#1B2A45]/60 transition-colors">
            + 직원 추가
          </button>
        </div>

        {/* 발굴팀 */}
        <div className="min-w-0 space-y-3 bg-white rounded-3xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-[18px] font-black text-[#0b2140]">발굴팀</h3>
            {namedDig.length > 0 && (
              <div className="flex items-center gap-2 text-[13px] text-gray-500">
                <span>전 <span className="font-bold text-blue-600">{digTotalBefore.toLocaleString('ko-KR')}원</span></span>
                <span className="text-gray-300">|</span>
                <span>후 <span className="font-bold text-orange-600">{digTotalAfter.toLocaleString('ko-KR')}원</span></span>
              </div>
            )}
          </div>

          {digEmps.map((emp, i) => (
            <DigCard onAdvance={(i, v) => { editedRef.current = true; setDigEmps(prev => prev.map((x, j) => (j === i ? { ...x, advances: v } : x))) }}
              key={i} emp={emp} idx={i} yearMonth={yearMonth} onChange={updateDig} onLeave={updateDigLeave} onRemove={removeDig}
              onAddAward={addDigAward} onUpdateAward={updateDigAward} onRemoveAward={removeDigAward} />
          ))}

          <button onClick={() => setDigEmps(prev => [...prev, defaultDig()])}
            className="w-full py-2 border border-dashed border-gray-300 rounded-xl text-xs text-gray-400 hover:border-orange-400/60 hover:text-orange-500/80 transition-colors">
            + 직원 추가
          </button>
        </div>
      </div>

      {/* ── 회사 손익 요약 ── */}
      <div className="bg-white rounded-2xl border border-[#E8E2D4] overflow-hidden">

        {/* 헤더 */}
        <div className="px-5 py-4 border-b border-[#E8E2D4] flex items-center justify-between bg-gradient-to-r from-[#1B2A45]/4 to-transparent">
          <h3 className="text-[17px] font-black text-[#0b2140]">비용 입력 · 상세 손익</h3>
          {revTotals && (
            <span className="text-[10px] bg-emerald-50 text-emerald-600 border border-emerald-100 px-2 py-0.5 rounded-full">매출 자동 반영됨</span>
          )}
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">

          {/* 좌: 매출 + 비용 입력 */}
          <div className="space-y-4">

            {/* 매출 내역 */}
            <div className="bg-[#1B2A45]/3 rounded-xl p-4 space-y-2">
              <p className="text-[10px] font-bold text-[#1B2A45]/40 uppercase tracking-widest mb-2">매출 내역</p>
              <SumRow label="영업팀 계약 매출" value={revTotals?.sales || 0} />
              <SumRow label="관리팀 수수료 매출" value={revTotals?.ops || 0} />
              <SumRow label="관리팀 뿌토 매출" value={revTotals?.opsContract || 0} />
              <div className="border-t border-[#1B2A45]/10 pt-2">
                <SumRow label="총 매출" value={totalRevenue} bold />
              </div>
            </div>

            {/* 이번 달만: 개수 방식 vs 선금·잔금 방식 */}
            {v2Rev && (
              <div className="rounded-xl p-4 space-y-2 border border-emerald-200 bg-emerald-50/60">
                <p className="text-[10px] font-bold text-emerald-700 tracking-widest mb-1">{yearMonth.slice(5)}월 한시 · 두 방식 비교</p>
                <p className="text-[10px] text-gray-500 leading-snug">급여는 이번 달까지 <b>개수 방식</b>(선금 매출을 10만 원당 0.2개로 치환)으로 나가고, 다음 달부터 아래 <b>선금·잔금 매출</b> 기준 새 구조로 계산됩니다.</p>
                <SumRow label="개수 방식 · 영업 계약 매출" value={revTotals?.sales || 0} />
                <SumRow label="개수 방식 · 영업팀 합계 개수" value={Math.round(salesEmps.reduce((s2, e) => s2 + Number(e.contract_count || 0), 0) * 10) / 10} unit="개" />
                <div className="border-t border-emerald-200 pt-2 space-y-2">
                  <SumRow label={`선금·잔금 방식 · 새 계약 선금 (${v2Rev.contracts}건)`} value={(v2Rev.prepayFund || 0) + (v2Rev.prepayCert || 0)} />
                  <SumRow label="선금·잔금 방식 · 잔금 입금" value={(v2Rev.balanceFund || 0) + (v2Rev.balanceCert || 0)} />
                  <SumRow label="선금·잔금 방식 · 합계" value={v2Rev.total || 0} bold />
                </div>
              </div>
            )}

            {/* 운영비 입력 */}
            <div className="space-y-1">
              <p className="text-[10px] font-bold text-[#1B2A45]/40 uppercase tracking-widest mb-2">운영비</p>

              {/* DB — 갯수 잠금, 단가만 편집 */}
              <div className="py-2 border-b border-gray-50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-gray-500 shrink-0">DB 공급비용</span>
                  <div className="flex items-center gap-1 text-xs shrink-0 flex-wrap justify-end">
                    <span className="flex items-center gap-1 bg-gray-100 text-gray-500 rounded px-1.5 py-1 font-mono whitespace-nowrap">
                      <span className="font-bold text-gray-700">{costs.db_count}</span>개
                    </span>
                    <span className="text-gray-300">×</span>
                    <div className="flex items-center gap-0.5 whitespace-nowrap">
                      <input type="text" inputMode="numeric" value={fmtInput(costs.db_unit_price)} placeholder="40,000"
                        onChange={e => setCosts(p => ({ ...p, db_unit_price: parseInput(e.target.value) }))}
                        className="w-18 text-center border border-gray-200 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-blue-400" />
                      <span className="text-gray-400 ml-0.5">원</span>
                    </div>
                    <span className="font-bold text-gray-700 whitespace-nowrap">{dbCost > 0 ? '= ' + dbCost.toLocaleString('ko-KR') + '원' : '-'}</span>
                  </div>
                </div>
                {/* 인별 공급수 */}
                {perPersonSupply.length > 0 && (
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    {perPersonSupply.filter(p => p.count > 0).map(p => (
                      <span key={p.name} className="text-[10px] bg-sky-50 text-sky-700 border border-sky-100 rounded-full px-2 py-0.5 font-medium">
                        {baseName(p.name)} {parseFloat(p.count.toFixed(2))}개
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 임대료 / 관리비 */}
              {([
                ['rent', '임대료',  costs.rent],
                ['mgmt', '관리비',  costs.mgmt],
              ] as [keyof OtherCosts, string, number][]).map(([key, label, val]) => (
                <div key={key} className="flex items-center justify-between py-2 border-b border-gray-50">
                  <span className="text-xs text-gray-500">{label}</span>
                  <input type="text" inputMode="numeric" value={fmtInput(val)} placeholder="0"
                    onChange={e => setCosts(p => ({ ...p, [key]: parseInput(e.target.value) }))}
                    className="w-28 text-right border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400" />
                </div>
              ))}

              {/* 영업 고정비용 — 자동 (대출이자 + 구독료) */}
              <div className="py-2 border-b border-gray-50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-gray-500">영업 고정비용</span>
                    <span className="text-[9px] bg-violet-50 text-violet-500 border border-violet-100 px-1.5 py-0.5 rounded font-bold">자동</span>
                  </div>
                  <span className="text-xs font-bold text-gray-700">{autoSalesFixed > 0 ? autoSalesFixed.toLocaleString('ko-KR') + '원' : '-'}</span>
                </div>
                {autoSalesFixed > 0 && (
                  <div className="flex items-center gap-3 mt-1 pl-1">
                    <span className="text-[10px] text-gray-400">대출이자 {pfFixed.loans.toLocaleString('ko-KR')}원</span>
                    <span className="text-gray-200 text-[10px]">+</span>
                    <span className="text-[10px] text-gray-400">구독료 {pfFixed.subs.toLocaleString('ko-KR')}원</span>
                  </div>
                )}
              </div>

              {/* 영업 기타비용 */}
              <div className="pt-1">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs text-gray-500">영업 기타비용</span>
                  <button onClick={() => setCosts(p => ({ ...p, sales_other_items: [...(p.sales_other_items || []), { label: '', amount: 0 }] }))}
                    className="text-[10px] text-blue-500 border border-blue-200 rounded-full px-2 py-0.5 hover:bg-blue-50 transition-colors">+ 추가</button>
                </div>
                {(costs.sales_other_items || []).map((item, i) => (
                  <div key={i} className="flex items-center gap-2 mb-1.5">
                    <input type="text" value={item.label} placeholder="항목명 (예: 알바비)"
                      onChange={e => { const arr = [...costs.sales_other_items]; arr[i] = { ...arr[i], label: e.target.value }; setCosts(p => ({ ...p, sales_other_items: arr })) }}
                      className="flex-1 min-w-0 border border-gray-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-300" />
                    <input type="text" inputMode="numeric" value={fmtInput(item.amount)} placeholder="금액"
                      onChange={e => { const arr = [...costs.sales_other_items]; arr[i] = { ...arr[i], amount: parseInput(e.target.value) }; setCosts(p => ({ ...p, sales_other_items: arr })) }}
                      className="w-24 text-right border border-gray-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-300" />
                    <button onClick={() => setCosts(p => ({ ...p, sales_other_items: p.sales_other_items.filter((_, j) => j !== i) }))}
                      className="text-red-300 hover:text-red-500 text-xs shrink-0">✕</button>
                  </div>
                ))}
                {(costs.sales_other_items || []).length === 0 && (
                  <p className="text-[11px] text-gray-300 pl-1">없음</p>
                )}
              </div>
            </div>
          </div>

          {/* 우: 비용 요약 + 인건비 */}
          <div className="flex flex-col gap-3">

            {/* 비용 내역 */}
            <div className="bg-gray-50 rounded-xl p-4 space-y-2">
              <p className="text-[10px] font-bold text-[#1B2A45]/40 uppercase tracking-widest mb-2">매입 내역</p>
              <SumRow label="세금 (10%)"        value={tax}           negative />
              <SumRow label="인건비 (세전)"      value={laborCost}     negative />
              <SumRow label="DB 비용"            value={dbCost}        negative />
              <SumRow label="임대료"             value={costs.rent}    negative />
              <SumRow label="관리비"             value={costs.mgmt}    negative />
              <SumRow label="고정비용(대출+구독)" value={autoSalesFixed} negative />
              {(costs.sales_other_items || []).map((item, i) => (
                <SumRow key={i} label={item.label || '기타'} value={item.amount} negative />
              ))}
              <div className="border-t border-gray-200 pt-2">
                <SumRow label="총 매입" value={totalRevenue > 0 ? tax + laborCost + otherTotal : 0} negative bold />
              </div>
            </div>

            {/* 대표 실수령 */}
            <div className={`rounded-xl border overflow-hidden ${realTakeHome >= 0 ? 'border-emerald-100' : 'border-red-100'}`}>
              <div className={`px-4 py-2 flex items-center justify-between ${realTakeHome >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
                <span className="text-xs font-bold text-gray-500">대표 실수령</span>
                <span className="text-[10px] text-gray-400">순이익에서 개인지출 차감</span>
              </div>
              <div className="bg-white px-4 py-3 space-y-2">
                {/* 개인카드 */}
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">개인 카드값</span>
                  <div className="flex items-center gap-1.5">
                    <input type="text" inputMode="numeric" value={fmtInput(costs.personal_card)} placeholder="0"
                      onChange={e => setCosts(p => ({ ...p, personal_card: parseInput(e.target.value) }))}
                      className="w-24 text-right border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-rose-300" />
                    <span className="text-[10px] text-red-400 font-medium">-</span>
                  </div>
                </div>
                {/* 개인 월세 */}
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">개인 월세</span>
                  <div className="flex items-center gap-1.5">
                    <input type="text" inputMode="numeric" value={fmtInput(costs.personal_rent)} placeholder="0"
                      onChange={e => setCosts(p => ({ ...p, personal_rent: parseInput(e.target.value) }))}
                      className="w-24 text-right border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-rose-300" />
                    <span className="text-[10px] text-red-400 font-medium">-</span>
                  </div>
                </div>
                {/* 실수령 */}
                <div className={`border-t pt-2 flex items-center justify-between ${realTakeHome >= 0 ? 'border-emerald-100' : 'border-red-100'}`}>
                  <span className="text-xs font-bold text-gray-600">실제 남는 금액</span>
                  <span className={`text-lg font-black ${realTakeHome >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {totalRevenue > 0 ? realTakeHome.toLocaleString('ko-KR') + '원' : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── SumRow 헬퍼 ─────────────────────────────────────────

function SumRow({ label, value, bold, negative, unit }: { label: string; value: number; bold?: boolean; negative?: boolean; unit?: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className={`text-xs ${bold ? 'font-bold text-[#1B2A45]' : 'text-gray-500'}`}>{label}</span>
      <span className={`text-xs font-semibold ${bold ? 'text-[#1B2A45] text-sm' : negative && value > 0 ? 'text-red-500' : 'text-gray-700'}`}>
        {value > 0 ? (negative ? '-' : '') + value.toLocaleString('ko-KR') + (unit || '원') : '-'}
      </span>
    </div>
  )
}
