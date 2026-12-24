// 급여 계산 공통 함수 — PayrollTab / PayslipTab / 기타 모두 여기서 import
import { contractWeight } from './supplyRules'
import { getBusinessDaysInMonth, getElapsedBusinessDays } from './businessDays'

// ── 날짜 헬퍼 ─────────────────────────────────────────────
export function currentYearMonth(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7)   // 한국 시각의 이번 달
}

// ── 퇴사 일할 (영업일 기준) ─────────────────────────────
// 퇴사월이면 그 달 1일~퇴사일까지의 영업일 / 그 달 전체 영업일. 퇴사월이 아니면 null.
export function resignBizProration(yearMonth: string, resignDate?: string | null): { worked: number; total: number } | null {
  if (!resignDate || String(resignDate).slice(0, 7) !== yearMonth) return null
  const [yr, mo] = yearMonth.split('-').map(Number)
  const lastDay = new Date(yr, mo, 0).getDate()
  const day = Math.min(lastDay, parseInt(String(resignDate).slice(8, 10), 10) || lastDay)
  const total = getBusinessDaysInMonth(yr, mo - 1)
  if (total <= 0) return null
  return { worked: Math.min(total, getElapsedBusinessDays(yr, mo - 1, day)), total }
}

// ── 프로모션 티어 ──────────────────────────────────────────
export interface PromoTier { minCount: number; label: string; amount: number }

export const PROMO_TIERS: PromoTier[] = [
  { minCount: 15, label: '15건 이상', amount: 250_000 },
  { minCount: 20, label: '20건 이상', amount: 500_000 },
  { minCount: 25, label: '25건 이상', amount: 700_000 },
  { minCount: 30, label: '30건 이상', amount: 1_000_000 },
  { minCount: 35, label: '35건 이상', amount: 1_500_000 },
  { minCount: 40, label: '40건 이상', amount: 2_000_000 },
]

export function getPromo(contractCount: number): number {
  for (let i = PROMO_TIERS.length - 1; i >= 0; i--) {
    if (contractCount >= PROMO_TIERS[i].minCount) return PROMO_TIERS[i].amount
  }
  return 0
}

// ── 성과급 / 세율 / 수수료율 ──────────────────────────────
export const PERF_BONUS_MIN_COUNT = 12   // 건 이상이면 성과급 발생
export const PERF_BONUS_RATE      = 0.05 // 매출의 5%
export const INCOME_TAX_RATE      = 0.03
export const LOCAL_TAX_RATE       = 0.003
export const OPS_FEE_RATE         = 0.10 // 수수료 매출의 10%
export const OPS_PUTO_RATE        = 0.40 // 뿌토 매출의 40%
export const OPS_MONTHLY_SUB_RATE = 0.05 // 월정기권(수수료없음) 계약금의 5% → 관리팀장 보너스
export const NET_RATE             = 0.967 // (참고용) 원천징수 3.3% 후 실수령율 — 계산에는 calcWithholding 사용

// ── 원천징수 (세무사 기준: 10원 미만 절사) ─────────────────
//  소득세     = 세전 지급액 × 3%        → 10원 미만 절사
//  지방소득세 = 소득세 × 10% (0.3%)      → 10원 미만 절사
//  실수령액   = 세전 지급액 − 소득세 − 지방소득세
//  예) 2,975,000원 → 89,250 + 8,920 = 2,876,830원 / 2,023,500원 → 60,700 + 6,070 = 1,956,730원
export function calcWithholding(before: number): { incomeTax: number; localTax: number; tax: number; after: number } {
  const gross = Math.round(Number(before) || 0)
  if (gross <= 0) return { incomeTax: 0, localTax: 0, tax: 0, after: gross }
  // 실수 오차로 10원 단위가 틀어지지 않도록 소수 6자리에서 한 번 맞춘 뒤 절사
  const incomeTax = Math.floor(Math.round(gross * 3 / 100 * 1e6) / 1e6 / 10) * 10
  const localTax  = Math.floor(Math.round(incomeTax * 10 / 100 * 1e6) / 1e6 / 10) * 10
  return { incomeTax, localTax, tax: incomeTax + localTax, after: gross - incomeTax - localTax }
}

import { v2PayrollOn, balanceV2On, isNewModel } from './payrollV2'
import { baseName } from './personName'

// ── 실시간 영업팀 계약 집계 ───────────────────────────────
// PayrollTab / PayslipTab 공통 — 인별 계약 매출·개수 한 번만 계산
export interface ContractEntry {
  company: string
  amount:  number  // my_revenue or payment_amount
  weight:  number
  date:    string
  refund?: boolean
}

// 월정기권 계약 보너스 총액 계산 (contract_type === '월정기권' 이고 해당 월에 들어온 것)
export function calcMonthlySubBonus(customers: any[], yearMonth: string): number {
  return 0   // 월정기권 폐지 — 관리팀 보수에서 제외 (이번 달부터 본인 수수료 매출 + 뿌토 매출만)
  const parseMon = (v: any) => parseInt(String(v || '0').replace(/[^0-9]/g, ''), 10) || 0
  let total = 0
  for (const c of customers) {
    if (c.details?.contract_type !== '월정기권') continue
    if (c.status !== 'contracted') continue
    const cm = (c.details?.contract_date || c.created_at || '').slice(0, 7)
    if (cm !== yearMonth) continue
    const rawAmt = parseMon(c.details?.payment_amount)
    // 부가세 제외 금액으로 5% 계산 (부가세 포함 금액 ÷ 1.1)
    const vatExcl = Math.round(rawAmt / 1.1)
    total += Math.round(vatExcl * OPS_MONTHLY_SUB_RATE)
  }
  return total
}

// ── 환불 차감 목록 — 해당 월에 차감될 영업팀원별 건수 + 금액
// 단일 소스: OverviewTabNew / SalesDashboard / PayrollTab 모두 이 함수 사용
export interface RefundDeduction {
  name: string    // refund_deduction_sales (영업팀원 이름)
  weight: number  // refund_deduction_weight (차감 가중치)
  amount: number  // 환불 차감 금액 (원) — customers.details.refund_deduction_amount 또는 weight×500,000
  company: string // 환불 업체명
}

export function calcRefundDeductions(customers: any[], yearMonth: string, opts: { skipV2?: boolean } = {}): RefundDeduction[] {
  const parseMoney = (v: any) => parseInt(String(v || '0').replace(/[^0-9]/g, ''), 10) || 0
  const result: RefundDeduction[] = []
  for (const c of customers) {
    const dedMonth = (c.details?.refund_deduction_month || '').trim()
    if (dedMonth !== yearMonth) continue
    if (opts.skipV2 && v2PayrollOn(c, yearMonth)) continue   // 12월부터 새 구조 건의 해지·정산은 payrollV2 에서 차감
    const name = (c.details?.refund_deduction_sales || '').trim()
    if (!name) continue
    const w = parseFloat(String(c.details?.refund_deduction_weight || 0)) || 0
    if (w <= 0) continue
    const stored  = parseMoney(c.details?.refund_deduction_amount)
    const netPaid = parseMoney(c.details?.net_paid)
    const payAmt  = parseMoney(c.details?.payment_amount)
    const vatIncl = !!c.details?.vat_included
    const baseRev = vatIncl ? Math.round(payAmt / 1.1) : payAmt
    const amount  = stored > 0 ? stored
      : netPaid > 0 ? Math.round(netPaid * w)
      : baseRev > 0 ? Math.round(baseRev * w)
      : Math.round(w * 500_000)
    result.push({
      name,
      weight: w,
      amount,
      company: c.details?.company || c.details?.refund_company || c.name || '',
    })
  }
  return result
}

// ── 발굴팀 급여 상수 ──────────────────────────────────────
export const DIG_BASE_SALARY     = 2_100_000  // 기본급 (월)
export const DIG_DAILY_GOAL      = 8          // 무인센 기준
export const DIG_BONUS_PER_EXTRA = 10_000     // 초과 1건당 인센
export const DIG_HOURLY_BASE     = 1_400_000  // 월 기본보수 (월 210만 = 이 금액 + 성실수행수당 70만)

/** 발굴팀 월 급여 계산
 *  @param approvedCount  해당 월 승인 건수
 *  @param workedDays     실제 근무일 (퇴사자용, 없으면 풀월)
 *  @param totalDays      해당 월 영업일 (퇴사자용)
 */
export function calcDigSalary(
  approvedCount: number,
  workedDays?: number,
  totalDays?: number,
  monthBizDays?: number,   // 그 달 영업일 수 — 월 목표 = 영업일 × 일 8건, 초과분부터 1건당 인센
  resigned?: boolean,      // 계약 종료 월 — 성실수행수당(70만)이 없으니 월 기본보수 140만만 영업일로 일할 (10원 미만 절사)
  unpaidDays?: number,     // 무급 휴무일수 — 기본급을 영업일로 나눈 일할 금액을 공제
): { base: number; incentive: number; leaveDeduction: number; total: number; before: number; after: number } {
  const ratio = (workedDays != null && totalDays && totalDays > 0)
    ? workedDays / totalDays : 1
  const base      = resigned
    ? Math.floor(DIG_HOURLY_BASE * ratio / 10) * 10
    : Math.round(DIG_BASE_SALARY * ratio)
  const monthGoal = Math.round((monthBizDays && monthBizDays > 0 ? monthBizDays : 1) * DIG_DAILY_GOAL * ratio)
  const extraCnt  = Math.max(0, approvedCount - monthGoal)
  const incentive = extraCnt * DIG_BONUS_PER_EXTRA
  const unit      = DIG_BASE_SALARY   // 무급 휴무 하루치 = 210만원 ÷ 그 달 영업일 (퇴사월도 동일)
  const leaveDeduction = unpaidDays && unpaidDays > 0 && monthBizDays && monthBizDays > 0
    ? Math.min(base, Math.floor(unit * unpaidDays / monthBizDays / 10) * 10) : 0
  const before    = base - leaveDeduction + incentive
  const after     = calcWithholding(before).after
  return { base, incentive, leaveDeduction, total: before, before, after }
}

// ── 발굴팀 휴무 ─────────────────────────────────────────
// 한 달에 한 번(1일)은 유급 휴무, 그 밖의 휴무는 무급 → 무급일수만큼 일할 공제.
// 날짜를 체크해 두면 그 달 가장 이른 하루를 유급으로 보고 나머지를 무급으로 센다. 주말은 휴무일로 세지 않는다.
export function digLeaveDays(leaves: string[] | undefined, yearMonth: string): string[] {
  const ok = (d: string) => {
    if (String(d).slice(0, 7) !== yearMonth) return false
    const dow = new Date(String(d).slice(0, 10) + 'T00:00:00').getDay()
    return dow !== 0 && dow !== 6
  }
  return [...new Set((leaves || []).map(String).filter(ok))].sort()
}
export function digUnpaidLeaveCount(leaves: string[] | undefined, yearMonth: string): number {
  return Math.max(0, digLeaveDays(leaves, yearMonth).length - 1)
}

/** 발굴팀 한 사람의 그 달 급여 — 입사월·퇴사월 일할, 무급 휴무 공제, 시상금까지 (급여 화면·손익·급여명세 공통) */
export function calcDigMonth(
  e: { approved_count: number; join_date?: string; resign_date?: string; leave_days?: string[]; awards?: { amount: number }[] },
  yearMonth: string,
  monthBizDays: number,
) {
  let workedDays: number | undefined
  let totalDays: number | undefined
  const [yr, mo] = yearMonth.split('-').map(Number)
  const daysInMonth = new Date(yr, mo, 0).getDate()
  if (e.join_date && e.join_date.slice(0, 7) === yearMonth) {
    workedDays = daysInMonth - (parseInt(e.join_date.slice(8, 10), 10) || 1) + 1
    totalDays = daysInMonth
  }
  const rb = resignBizProration(yearMonth, e.resign_date)
  if (rb) { workedDays = rb.worked; totalDays = rb.total }
  const base = calcDigSalary(e.approved_count, workedDays, totalDays, monthBizDays, !!rb, digUnpaidLeaveCount(e.leave_days, yearMonth))
  const awardsSum = (e.awards || []).reduce((s, a) => s + Number(a.amount || 0), 0)
  const before = base.before + awardsSum
  const after = calcWithholding(before).after
  return { ...base, awardsSum, before, after, resigned: !!rb }
}

// ── 추가 입금(잔금 등) 갯수 ─────────────────────────────
// 계약월과 다른 달에 들어온 잔금을 "입금한 달의 갯수"로만 가산한다. 매출·계약 건수·계약일은 건드리지 않음.
// 고객 details.extra_counts: [{ date:'YYYY-MM-DD', weight:0.4, label:'잔금 200,000원 입금', amount:200000 }]
export interface ExtraCount { name: string; weight: number; amount: number; company: string; date: string; label: string; customerId: string; v2?: boolean }

export function calcExtraCounts(customers: any[], yearMonth: string, opts: { skipV2?: boolean } = {}): ExtraCount[] {
  const out: ExtraCount[] = []
  for (const c of customers || []) {
    if (opts.skipV2 && balanceV2On(yearMonth)) continue
    const list = c?.details?.extra_counts
    if (!Array.isArray(list)) continue
    for (const e of list) {
      const w = parseFloat(String(e?.weight ?? 0)) || 0
      if (w <= 0) continue
      if (String(e?.date || '').slice(0, 7) !== yearMonth) continue
      if (balanceV2On(yearMonth)) continue   // 12월부터 잔금은 영업 실적(개수·매출)이 아니다 — 급여의 잔금 10%는 payrollV2 가 따로 계산 (대표 지시)
      out.push({
        name: baseSalesName(c.details?.sales_user_name || c.sales_user_name),
        weight: w,
        amount: parseFloat(String(e?.amount ?? 0).replace(/[^0-9.-]/g, '')) || 0,
        company: c.details?.company || c.name || '',
        date: String(e.date),
        label: e.label || '추가 입금',
        customerId: String(c.id || ''),
        v2: balanceV2On(yearMonth),
      })
    }
  }
  return out
}

/**
 * 계약 선금(my_revenue) 외에 영업 매출에 더할 금액. yearMonth 없으면 전체 기간, name 있으면 그 직원 것만.
 * 영업 총매출 = 선금 + 인증 (대표 지시 2026-12-24). 12월 이후 입금한 잔금은 더하지 않는다.
 */
export function extraRevenueSum(customers: any[], yearMonth?: string, name?: string): number {
  let sum = 0
  for (const c of customers || []) {
    const list = Array.isArray(c?.details?.extra_counts) ? c.details.extra_counts : []
    const certs = Array.isArray(c?.details?.cert_upsells) ? c.details.cert_upsells : []
    if (!list.length && !certs.length) continue
    const owner = baseSalesName(c.details?.sales_user_name || c.sales_user_name)
    if (name && !(owner === name || name.includes(owner) || owner.includes(name))) continue
    // 영업이 다시 받아 온 인증 매출 (관리팀이 직접 친 건 'ops' 는 제외)
    for (const u of certs) {
      const d = String(u?.date || '')
      if (u?.by === 'ops' || !balanceV2On(d) || (yearMonth && d.slice(0, 7) !== yearMonth)) continue
      sum += parseFloat(String(u?.amount ?? 0).replace(/[^0-9.-]/g, '')) || 0
    }
    if (isNewModel(c)) continue   // 새 구조 잔금은 영업 실적에 넣지 않는다
    for (const e of list) {
      if (balanceV2On(String(e?.date || ''))) continue
      if (!((parseFloat(String(e?.weight ?? 0)) || 0) > 0)) continue
      if (yearMonth && String(e?.date || '').slice(0, 7) !== yearMonth) continue
      sum += parseFloat(String(e?.amount ?? 0).replace(/[^0-9.-]/g, '')) || 0
    }
  }
  return sum
}

// 같은 사람이 직함 붙은 이름('손제후 수석팀장')과 이름만('손제후')으로 입력된 계약을 한 사람으로 묶는다
export const baseSalesName = (n: any) => baseName(n)

export function buildSalesContractMap(
  customers: any[],
  yearMonth: string,
): Record<string, { revenue: number; count: number; details: ContractEntry[] }> {
  const parseMon = (v: any) => parseInt(String(v || '0').replace(/[^0-9]/g, ''), 10) || 0
  const map: Record<string, { revenue: number; count: number; details: ContractEntry[] }> = {}
  for (const c of customers) {
    if (c.status !== 'contracted') continue
    const cm = (c.details?.contract_date || c.created_at || '').slice(0, 7)
    if (cm !== yearMonth) continue
    if (v2PayrollOn(c, cm)) continue   // 12월부터 체결 건은 payrollV2 (선금·잔금 구조)에서 계산 — 11월까지는 선금 매출을 개수로 치환
    const name = baseSalesName(c.details?.sales_user_name || c.sales_user_name)
    if (!name) continue
    const rev = parseMon(c.details?.my_revenue) || parseMon(c.details?.payment_amount)
    const w   = contractWeight(c.details?.payment_amount, c.details?.vat_included)
    if (!map[name]) map[name] = { revenue: 0, count: 0, details: [] }
    map[name].revenue += rev
    map[name].count   += w > 0 ? w : 1
    map[name].details.push({
      company: c.details?.company || c.company || c.name || '(업체명 없음)',
      amount:  rev,
      weight:  w > 0 ? w : 1,
      date:    c.details?.contract_date || c.created_at || '',
    })
  }
  // 잔금 등 추가 입금분 — 갯수와 매출을 입금한 달에 가산
  for (const ex of calcExtraCounts(customers, yearMonth, { skipV2: true })) {
    if (!ex.name) continue
    if (!map[ex.name]) map[ex.name] = { revenue: 0, count: 0, details: [] }
    map[ex.name].count += ex.weight
    map[ex.name].revenue += ex.amount
    map[ex.name].details.push({ company: `${ex.company} (${ex.label})`, amount: ex.amount, weight: ex.weight, date: ex.date })
  }
  return map
}

// ── 영업팀 급여 구조 ─────────────────────────────────────
// 올인센: 매출 25% + 성과급(12개↑ 5%) + 프로모션
// 기본급+7%: 기본급 160만원(일할 가능) + 매출 7%  (성과급·프로모션 미적용)
// 방식은 매달 지급 때 직접 선택(저장은 그 달 기록에만, 다음 달로 이어지지 않음). 미선택이면 올인센으로 표시
// 시상금·제수당은 어느 방식이든 별도 가산
export const SALES_BASE_PAY       = 1_600_000
export const SALES_BASE_RATE      = 0.07
export const SALES_ALLIN_RATE     = 0.25
export const SALES_PAY_MONTH_DAYS = 30            // 일할계산 기준일수(고정 30일)

export type SalesPayMode = 'base7' | 'all'

// 정관(2026-11~): 신입 첫 1개월만 '업무정착비 150만원 + 입금 매출 5%' 를 고를 수 있고, 그 뒤는 인센제(올인센). 그 전 달은 옛 규정(160만+7%, 2달)
export const NEW_PAY_FROM = '2026-11'
export const NEW_HIRE_BASE = 1_500_000
export const NEW_HIRE_RATE = 0.05
/** 그 달에 입사 후 첫 1개월이 걸쳐 있는가 */
export function inFirstMonth(joinDate: string | null | undefined, yearMonth: string | undefined): boolean {
  if (!joinDate || !yearMonth || !/^\d{4}-\d{2}-\d{2}/.test(joinDate)) return false
  const [y, m, d] = joinDate.slice(0, 10).split('-').map(Number)
  const last = new Date(Date.UTC(y, m, d - 1)).toISOString().slice(0, 7)
  return yearMonth >= joinDate.slice(0, 7) && yearMonth <= last
}

export function calcSalesStructure(p: {
  revenue: number; perfBonus: number; promo: number
  payMode?: SalesPayMode; basePay?: number; workDays?: number | null; yearMonth?: string; resignDate?: string | null
  joinDate?: string | null   // 계약 시작일 — 기본제는 시작 후 2달까지만 선택 가능, 그 뒤는 인센제(올인센) 고정
}) {
  const revenue   = Number(p.revenue) || 0
  const allInc    = Math.round(revenue * SALES_ALLIN_RATE)
  const allTotal  = allInc + (Number(p.perfBonus) || 0) + (Number(p.promo) || 0)
  const isNewRule = (p.yearMonth || '') >= NEW_PAY_FROM
  const custom    = Number(p.basePay) > 0 && !(isNewRule && Number(p.basePay) === SALES_BASE_PAY) ? Number(p.basePay) : 0
  const basePay   = custom || (isNewRule ? NEW_HIRE_BASE : SALES_BASE_PAY)
  const baseRate  = isNewRule ? NEW_HIRE_RATE : SALES_BASE_RATE
  // 퇴사월이면 영업일 기준(근무한 영업일 ÷ 그 달 영업일), 그 밖에는 30일 기준 (새 규정의 입사월은 시작일부터 일할)
  const resign    = p.yearMonth ? resignBizProration(p.yearMonth, p.resignDate) : null
  const totalDays = resign ? resign.total : SALES_PAY_MONTH_DAYS
  const joinDays  = isNewRule && p.joinDate && p.joinDate.slice(0, 7) === p.yearMonth ? 31 - (Number(p.joinDate.slice(8, 10)) || 1) : SALES_PAY_MONTH_DAYS
  const days      = resign ? resign.worked : Math.min(SALES_PAY_MONTH_DAYS, Math.max(1, Math.round(Number(p.workDays) || joinDays)))
  const baseProrated = Math.round(basePay * days / totalDays)
  const revInc    = Math.round(revenue * baseRate)
  const baseTotal = baseProrated + revInc
  const lockedAll = (() => {
    // 새 규정: 첫 1개월이 아니면 올인센. 12월 급여부터 신입 정착비는 새 구조(선금·잔금) 계산이 맡는다
    if (isNewRule) return (p.yearMonth || '') >= '2026-12' || !inFirstMonth(p.joinDate, p.yearMonth)
    if (!p.joinDate || !p.yearMonth) return false
    const end = new Date(p.joinDate + 'T00:00:00'); end.setMonth(end.getMonth() + 2)
    return new Date(p.yearMonth + '-01T00:00:00').getTime() >= end.getTime()
  })()
  const mode: SalesPayMode | undefined = lockedAll ? 'all' : p.payMode
  const selected = mode === 'base7' || mode === 'all'
  // 고르지 않았으면 새 규정은 높은 쪽(정관), 옛 규정은 올인센
  const chosen: SalesPayMode = mode || (isNewRule && baseTotal > allTotal ? 'base7' : 'all')
  return {
    allInc, allTotal, basePay, days, totalDays, resignBiz: !!resign, baseProrated, revInc, baseTotal,
    selected, configured: chosen, chosen, main: chosen === 'base7' ? baseTotal : allTotal,
    eligible: !lockedAll, baseRate,
  }
}
