'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { bizDays } from '@/lib/digStats'
import { advanceSum, type AdvanceItem } from './advance'
import { calcSalesStructure, SALES_PAY_MONTH_DAYS, type SalesPayMode, getPromo, PROMO_TIERS, PERF_BONUS_MIN_COUNT, PERF_BONUS_RATE, INCOME_TAX_RATE, LOCAL_TAX_RATE, calcWithholding, calcDigMonth, digLeaveDays, OPS_FEE_RATE, OPS_PUTO_RATE, currentYearMonth, buildSalesContractMap, calcRefundDeductions, DIG_BASE_SALARY, DIG_DAILY_GOAL, DIG_BONUS_PER_EXTRA } from '@/lib/payrollCalc'
import { v2PayFor, V2, isStartMember } from '@/lib/payrollV2'

// ─── 타입 ─────────────────────────────────────────────────

interface EmpPersonal {
  id: string
  name: string
  resident_id: string
  address: string
  phone: string
  bank_account: string
  bank_name: string
  team: 'ops' | 'sales' | 'dig'
  user_id?: string
  resign_date?: string   // 직원관리 퇴사 처리 시 기록됨
}

interface AwardItem { reason: string; amount: number }
interface AllowanceDetail { name: string; amount: number }

interface EmpFinancial {
  // 영업팀
  contract_revenue: number
  contract_count: number
  performance_bonus: number  // 12건+ → 5%
  promo: number              // 승급프로모션
  awards: AwardItem[]
  // 영업팀 급여 방식
  sales_pay_mode?: SalesPayMode
  sales_join_date?: string
  sales_base_pay?: number
  work_days?: number
  resign_date?: string
  v2_total?: number          // 2026-11-16 이후 체결 건(선금·잔금 구조) 급여 — 급여 화면에서 자동 계산
  ops_v2_total?: number      // 관리실장 새 보수 세전 합계(2026-12~) — 있으면 종전 계산 대신 사용
  v2?: { newHire: boolean; stipend: number; stipendWorked?: number; stipendOf?: number; stipendBiz?: boolean; startMember: boolean; rotation: boolean; prepayTotal: number; prepayFund: number; rate: number; tierPay: number; balancePay: number; certPay: number; promoWeeks: number; weeklyPromo: number; newHireIncentive: number; total: number }
  // 관리팀
  base_salary: number
  fee_revenue: number
  puto_revenue: number
  ops_performance_bonus: number
  monthly_sub_bonus: number  // 월정기권 5% 보너스
  // 발굴팀 휴무 (급여 화면에서 정한 휴무일 → 무급 공제)
  dig_leave_days?: string[]
  dig_leave_deduction?: number
  dig_incentive?: number       // 발굴팀 인센 — 급여 화면과 같은 calcDigMonth 결과 (월 목표 = 영업일 × 8건, 초과분 × 1만원)
  dig_month_goal?: number      // 그 달 목표 건수
  dig_resigned?: boolean
  // 공통
  allowance_details: AllowanceDetail[]
  deduction: number
  refund_companies: string
  advances?: AdvanceItem[]   // 가불 — 실지급액에서만 뺀다
  memo?: string              // 비고(계산 사유)
}

const DEFAULT_FINANCIAL: EmpFinancial = {
  contract_revenue: 0,
  contract_count: 0,
  performance_bonus: 0,
  promo: 0,
  awards: [],
  base_salary: 0,
  fee_revenue: 0,
  puto_revenue: 0,
  ops_performance_bonus: 0,
  monthly_sub_bonus: 0,
  allowance_details: [],
  deduction: 0,
  refund_companies: '',
}

const COMPANY = {
  business_number: '533-36-01551',
  phone: '010-9806-4095',
  address: '서울특별시 구로구 디지털로 243, 911호',
  ceo_name: '백승협',
}

// 승급프로모션 (PayrollTab과 동일)

const thisMonth = currentYearMonth

function newEmp(): EmpPersonal {
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(),
    name: '', resident_id: '', address: '', phone: '',
    bank_account: '', bank_name: '카카오뱅크', team: 'sales',
  }
}

function fmt(n: number): string { return Math.round(n).toLocaleString('ko-KR') }

// ─── 지급내역서 문서 ──────────────────────────────────────

function PayslipDocument({ emp, financial, yearMonth }: {
  emp: EmpPersonal; financial: EmpFinancial; yearMonth: string
}) {
  const [year, month] = yearMonth.split('-')
  const title = `${year}년 ${Number(month)}월 용역비 지급내역서`
  const today = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' })
  const maskedResidentId = emp.resident_id
    ? emp.resident_id.replace(/^(\d{6})-?(\d{1})\d{6}$/, '$1-$2******')
    : ''

  const tdL = 'px-4 py-2.5 text-[13px] font-semibold text-[#0b2140] border-b border-gray-100 whitespace-nowrap align-top'
  const tdV = 'px-3 py-2.5 text-[12px] text-gray-500 border-b border-gray-100 align-top'
  const tdN = 'px-4 py-2.5 text-[13.5px] text-right tabular-nums text-[#0b2140] border-b border-gray-100 align-top'

  const refundNames = financial.refund_companies?.trim()
    ? financial.refund_companies.split('|').map(s => s.trim()).filter(Boolean)
    : []

  // ── 영업팀 계산 ──
  const salesCalc = (() => {
    const perfBonus   = Number(financial.performance_bonus)
    const promo       = Number(financial.promo)
    const awardsSum   = (financial.awards || []).reduce((s, a) => s + Number(a.amount || 0), 0)
    const allowSum    = (financial.allowance_details || []).reduce((s, a) => s + Number(a.amount || 0), 0)
    const st = calcSalesStructure({
      revenue: financial.contract_revenue, perfBonus, promo,
      payMode: financial.sales_pay_mode, joinDate: financial.sales_join_date, basePay: financial.sales_base_pay, workDays: financial.work_days, yearMonth, resignDate: financial.resign_date,
    })
    const contractInc = st.allInc
    const v2Total     = Number(financial.v2_total || 0)
    const subtotal    = st.main + awardsSum + allowSum + v2Total
    const beforeTax   = subtotal - financial.deduction
    const { incomeTax, localTax, after: actualPay } = calcWithholding(beforeTax)
    return { ...st, contractInc, perfBonus, promo, awardsSum, allowSum, v2Total, subtotal, beforeTax, incomeTax, localTax, actualPay }
  })()

  // ── 관리팀 계산 ──
  const opsCalc = (() => {
    const feeInc    = Math.round(Number(financial.fee_revenue) * OPS_FEE_RATE)
    const putoInc   = Math.round(Number(financial.puto_revenue) * OPS_PUTO_RATE)
    const subBonus  = 0   // 월정기권 폐지
    const awardsSum = (financial.awards || []).reduce((s, a) => s + Number(a.amount || 0), 0)
    const allowSum  = (financial.allowance_details || []).reduce((s, a) => s + Number(a.amount || 0), 0)
    const opsV2     = financial.ops_v2_total != null
    const subtotal  = opsV2 ? Number(financial.ops_v2_total) + allowSum : Number(financial.base_salary) + feeInc + putoInc + Number(financial.ops_performance_bonus) + subBonus + awardsSum + allowSum
    const beforeTax = subtotal - financial.deduction
    const { incomeTax, localTax, after: actualPay } = calcWithholding(beforeTax)
    return { opsV2, feeInc: opsV2 ? 0 : feeInc, putoInc: opsV2 ? 0 : putoInc, subBonus: opsV2 ? 0 : subBonus, awardsSum, allowSum, subtotal, beforeTax, incomeTax, localTax, actualPay }
  })()

  // ── 발굴팀 계산 ──
  const digCalc = (() => {
    const base      = Number(financial.base_salary) || DIG_BASE_SALARY
    const approved  = Number(financial.contract_count) || 0
    // 월 목표(영업일 × 8건)를 넘긴 개수부터 1건당 1만원 — 급여 화면(calcDigMonth)과 같은 값을 쓴다. 값이 없으면 같은 기준으로 직접 계산
    const goal      = Number(financial.dig_month_goal) || bizDays(yearMonth).total * DIG_DAILY_GOAL
    const extraCnt  = Math.max(0, approved - goal)
    const incentive = financial.dig_incentive != null ? Number(financial.dig_incentive) : extraCnt * DIG_BONUS_PER_EXTRA
    const allowSum  = (financial.allowance_details || []).reduce((s, a) => s + Number(a.amount || 0), 0)
    const leaveDed  = Number(financial.dig_leave_deduction) || 0
    const subtotal  = base + incentive + allowSum - leaveDed
    const beforeTax = subtotal - financial.deduction
    const { incomeTax, localTax, after: actualPay } = calcWithholding(beforeTax)
    return { base, incentive, extraCnt, goal, allowSum, leaveDed, subtotal, beforeTax, incomeTax, localTax, actualPay }
  })()

  const isSales = emp.team === 'sales'
  const isDig   = emp.team === 'dig'
  const { beforeTax, incomeTax, localTax, actualPay } = isSales ? salesCalc : isDig ? digCalc : opsCalc
  const advances = advanceSum(financial.advances)

  return (
    <div
      id="payslip-print"
      className="bg-white text-gray-900 relative overflow-hidden"
      style={{ fontFamily: "'Pretendard Variable', Pretendard, 'Malgun Gothic', sans-serif", minWidth: 580, maxWidth: 780, margin: '0 auto', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } as React.CSSProperties}
    >
      {/* 위쪽 포인트 줄 */}
      <div style={{ height: 8, background: 'linear-gradient(90deg,#0b2140,#b8995a,#e6d4a3)' }} />

      {/* 로고 워터마크 */}
      <div className="absolute inset-0 pointer-events-none select-none z-0" style={{ backgroundImage: "url('/brand/logo-watermark.webp')", backgroundRepeat: 'no-repeat', backgroundPosition: 'center 55%', backgroundSize: '62%', opacity: 0.55 }} />

      <div className="relative z-10 px-9 pt-8 pb-7">
        {/* 머리말 */}
        <div className="flex items-start justify-between gap-6 pb-5 border-b-2 border-[#0b2140]">
          <div>
            <img src="/brand/logo-full.webp" alt="HUNDRED Consulting" style={{ height: 64, width: 'auto' }} />
            <p className="text-[11px] text-gray-500 mt-2 leading-relaxed">
              헌드레드 컨설팅 · 사업자 {COMPANY.business_number}<br />
              대표 {COMPANY.ceo_name} · {COMPANY.phone}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] tracking-[0.35em] text-[#a8873f] font-bold">PAYMENT STATEMENT</p>
            <h1 className="text-[21px] whitespace-nowrap font-black text-[#0b2140] leading-tight mt-1">{title}</h1>
            <p className="text-[12px] text-gray-500 mt-2">기준월 <b className="text-[#0b2140]">{yearMonth}</b> · {isSales ? '영업팀' : isDig ? '발굴팀' : '관리팀'}</p>
            <p className="text-[12px] text-gray-400">작성일 {today}</p>
          </div>
        </div>

        {/* 수급자 정보 */}
        <div className="mt-5 rounded-2xl bg-[#f6f7fb] border border-[#e4e7ee] px-5 py-4 grid grid-cols-2 gap-x-8 gap-y-3 text-[12.5px]">
          {[
            ['성명', emp.name || '-'],
            ['주민등록번호', maskedResidentId || '-'],
            ['전화번호', emp.phone || '-'],
            [`계좌 (${emp.bank_name})`, emp.bank_account || '-'],
          ].map(([k, v]) => (
            <div key={k as string} className="flex items-baseline gap-3">
              <span className="w-24 shrink-0 text-gray-500">{k}</span>
              <span className="font-bold text-[#0b2140]">{v}</span>
            </div>
          ))}
          <div className="col-span-2 flex items-baseline gap-3">
            <span className="w-24 shrink-0 text-gray-500">주소</span>
            <span className="font-bold text-[#0b2140]">{emp.address || '-'}</span>
          </div>
        </div>

        {/* 핵심 금액 */}
        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-[#e4e7ee] px-4 py-3.5">
            <p className="text-[11.5px] text-gray-500 font-semibold">공제 전 지급 총액</p>
            <p className="text-[19px] font-black text-[#0b2140] tabular-nums mt-0.5">{fmt(beforeTax)}원</p>
          </div>
          <div className="rounded-2xl border border-[#e4e7ee] px-4 py-3.5">
            <p className="text-[11.5px] text-gray-500 font-semibold">원천세 합계</p>
            <p className="text-[19px] font-black text-red-600 tabular-nums mt-0.5">-{fmt(incomeTax + localTax)}원</p>
          </div>
          <div className="rounded-2xl px-4 py-3.5 text-white" style={{ background: 'linear-gradient(135deg,#0e2446,#0a1b36)' }}>
            <p className="text-[11.5px] text-white/65 font-semibold">실지급액</p>
            <p className="text-[21px] font-black tabular-nums mt-0.5" style={{ color: '#E8D080' }}>{fmt(actualPay - advances)}원</p>
            {advances > 0 && <p className="text-[10.5px] text-white/60">가불 {fmt(advances)}원 뺀 금액</p>}
          </div>
        </div>

      {/* 용역비 지급 내역 */}
      <p className="mt-6 mb-2 text-[14px] font-black text-[#0b2140]">용역비 지급 내역</p>
      <table className="border-collapse w-full mb-4 rounded-2xl overflow-hidden" style={{ borderSpacing: 0 }}>
        <thead>
          <tr style={{ background: '#0b2140' }}>
            <th className="px-4 py-2.5 text-left text-[12px] font-bold text-white w-[30%]">항목</th>
            <th className="px-3 py-2.5 text-left text-[12px] font-bold text-white">내용</th>
            <th className="px-4 py-2.5 text-right text-[12px] font-bold text-white w-[26%]">금액 (원)</th>
          </tr>
        </thead>
        <tbody>
          {isDig ? (
            <>
              {/* 발굴팀 */}
              <tr>
                <td className={tdL}>① 기본급</td>
                <td className={tdV}>{financial.dig_resigned ? '월 기본보수 1,400,000원 영업일 일할 (계약 종료 월, 성실수행수당 제외)' : `${DIG_BASE_SALARY.toLocaleString('ko-KR')}원 (월)`}</td>
                <td className={tdN}>{fmt(digCalc.base)}</td>
              </tr>
              {(financial.dig_leave_days || []).length > 0 && (
                <tr>
                  <td className={tdL}>휴무</td>
                  <td className={tdV}>
                    {(financial.dig_leave_days || []).map((d, i) => `${d.slice(5).replace('-', '/')}(${i === 0 ? '유급' : '무급'})`).join(', ')}
                  </td>
                  <td className={tdN}>-</td>
                </tr>
              )}
              {digCalc.leaveDed > 0 && (
                <tr>
                  <td className={tdL}>무급 휴무 공제</td>
                  <td className={tdV}>기본급 ÷ 이달 영업일 × {Math.max(0, (financial.dig_leave_days || []).length - 1)}일</td>
                  <td className={tdN + ' text-red-600 font-semibold'}>-{fmt(digCalc.leaveDed)}</td>
                </tr>
              )}
              <tr>
                <td className={tdL}>② 인센티브</td>
                <td className={tdV}>
                  {financial.contract_count > 0
                    ? `${financial.contract_count}건 (월 목표 ${digCalc.goal}건 초과 ${digCalc.extraCnt}건 × ${DIG_BONUS_PER_EXTRA.toLocaleString()}원)`
                    : `월 목표(영업일 × ${DIG_DAILY_GOAL}건) 초과분 × ${DIG_BONUS_PER_EXTRA.toLocaleString()}원`}
                </td>
                <td className={tdN + (digCalc.incentive > 0 ? ' text-orange-700 font-semibold' : '')}>
                  {digCalc.incentive > 0 ? fmt(digCalc.incentive) : '-'}
                </td>
              </tr>
              {(financial.allowance_details || []).map((a, i) => (
                <tr key={i}>
                  <td className={tdL}>제수당</td>
                  <td className={tdV}>{a.name || '-'}</td>
                  <td className={tdN}>{fmt(a.amount)}</td>
                </tr>
              ))}
            </>
          ) : isSales ? (
            <>
              {/* 영업팀 */}
              <tr>
                <td className={tdL}>이달 매출</td>
                <td className={tdV}></td>
                <td className={tdN}>{fmt(financial.contract_revenue)}</td>
              </tr>
              {salesCalc.chosen === 'base7' ? (
                <>
                  <tr>
                    <td className={tdL}>① 기본급{salesCalc.days < salesCalc.totalDays ? ' (일할)' : ''}</td>
                    <td className={tdV}>
                      {fmt(salesCalc.basePay)}원{salesCalc.days < salesCalc.totalDays
                        ? ` ÷ ${salesCalc.totalDays}일${salesCalc.resignBiz ? '(영업일)' : ''} × ${salesCalc.days}일 업무`
                        : ''}
                    </td>
                    <td className={tdN}>{fmt(salesCalc.baseProrated)}</td>
                  </tr>
                  <tr>
                    <td className={tdL}>② 매출 인센 (7%)</td>
                    <td className={tdV}>{fmt(financial.contract_revenue)} × 7%</td>
                    <td className={tdN}>{fmt(salesCalc.revInc)}</td>
                  </tr>
                </>
              ) : yearMonth >= '2026-12' && !salesCalc.contractInc && !salesCalc.perfBonus && !salesCalc.promo ? null : (
                <>
                  <tr>
                    <td className={tdL}>① 용역비 (25%)</td>
                    <td className={tdV}>{fmt(financial.contract_revenue)} × 25%</td>
                    <td className={tdN}>{fmt(salesCalc.contractInc)}</td>
                  </tr>
                  <tr>
                    <td className={tdL}>② 성과급{financial.contract_count >= PERF_BONUS_MIN_COUNT ? ' (5%)' : ''}</td>
                    <td className={tdV}>
                      {financial.contract_count > 0 && (
                        <span className={financial.contract_count >= PERF_BONUS_MIN_COUNT ? 'text-blue-700 font-medium' : 'text-gray-500'}>
                          {financial.contract_count}건 {financial.contract_count >= PERF_BONUS_MIN_COUNT ? '— 5% 자동지급' : '— 12건 미만'}
                        </span>
                      )}
                    </td>
                    <td className={tdN + (salesCalc.perfBonus > 0 ? ' text-blue-700 font-semibold' : '')}>
                      {salesCalc.perfBonus > 0 ? fmt(salesCalc.perfBonus) : '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className={tdL}>③ 프로모션</td>
                    <td className={tdV}>
                      {financial.contract_count >= 15
                        ? <span className="text-emerald-700 font-medium">{financial.contract_count}건 구간</span>
                        : <span className="text-gray-400">15건 미만</span>}
                    </td>
                    <td className={tdN + (salesCalc.promo > 0 ? ' text-emerald-700 font-semibold' : '')}>
                      {salesCalc.promo > 0 ? fmt(salesCalc.promo) : '-'}
                    </td>
                  </tr>
                </>
              )}
              {salesCalc.v2Total > 0 && financial.v2 && (
                <tr>
                  <td className={tdL}>새 구조 인센</td>
                  <td className={tdV}>
                    {financial.v2.newHire
                      ? `신입 업무정착비 ${fmt(financial.v2.stipend)}${financial.v2.stipendBiz ? `(영업일 ${financial.v2.stipendWorked}/${financial.v2.stipendOf} 일할)` : ''} + 입금 매출 ${Math.round(V2.newHireRate * 100)}% ${fmt(financial.v2.newHireIncentive)} (기본 구조가 더 높으면 높은 쪽)`
                      : [`선금 ${fmt(financial.v2.prepayFund)} × ${Math.round(financial.v2.rate * 100)}%`, financial.v2.balancePay > 0 ? `잔금(스타트 멤버) ${Math.round(V2.balanceRate * 100)}% ${fmt(financial.v2.balancePay)}` : '', financial.v2.certPay > 0 ? `인증사업 20% ${fmt(financial.v2.certPay)}` : '', financial.v2.weeklyPromo > 0 ? `주 프로모션 ${financial.v2.promoWeeks}주 ${fmt(financial.v2.weeklyPromo)}` : ''].filter(Boolean).join(' · ')}
                    <span className="block text-[10px] text-gray-400">2026.11.16 이후 체결 건</span>
                  </td>
                  <td className={tdN + ' text-emerald-700 font-semibold'}>{fmt(salesCalc.v2Total)}</td>
                </tr>
              )}
              <tr>
                <td className={tdL}>{salesCalc.chosen === 'base7' ? '③' : '④'} 시상금</td>
                <td className={tdV}>
                  {(financial.awards || []).length > 0
                    ? (financial.awards || []).map(a => a.reason || '-').join(', ')
                    : '-'}
                </td>
                <td className={tdN + (salesCalc.awardsSum > 0 ? ' text-amber-700 font-semibold' : '')}>
                  {salesCalc.awardsSum > 0 ? fmt(salesCalc.awardsSum) : '-'}
                </td>
              </tr>
              {(financial.allowance_details || []).map((a, i) => (
                <tr key={i}>
                  <td className={tdL}>제수당</td>
                  <td className={tdV}>{a.name || '-'}</td>
                  <td className={tdN}>{fmt(a.amount)}</td>
                </tr>
              ))}
            </>
          ) : (
            <>
              {/* 관리팀 */}
              <tr>
                <td className={tdL}>① 기본급</td>
                <td className={tdV}></td>
                <td className={tdN}>{financial.base_salary > 0 ? fmt(financial.base_salary) : '-'}</td>
              </tr>
              <tr>
                <td className={tdL}>② 수수료 인센(10%)</td>
                <td className={tdV}>수수료매출(VAT제외) {fmt(financial.fee_revenue)} × 10%</td>
                <td className={tdN}>{opsCalc.feeInc > 0 ? fmt(opsCalc.feeInc) : '-'}</td>
              </tr>
              <tr>
                <td className={tdL}>③ 뿌토 인센(40%)</td>
                <td className={tdV}>뿌토매출(VAT제외) {fmt(financial.puto_revenue)} × 40%</td>
                <td className={tdN}>{opsCalc.putoInc > 0 ? fmt(opsCalc.putoInc) : '-'}</td>
              </tr>
              <tr>
                <td className={tdL}>④ 성과급</td>
                <td className={tdV}></td>
                <td className={tdN}>{financial.ops_performance_bonus > 0 ? fmt(financial.ops_performance_bonus) : '-'}</td>
              </tr>
              <tr>
                <td className={tdL}>⑤ 시상금</td>
                <td className={tdV}>
                  {(financial.awards || []).length > 0
                    ? (financial.awards || []).map(a => a.reason || '-').join(', ')
                    : '-'}
                </td>
                <td className={tdN + (opsCalc.awardsSum > 0 ? ' text-amber-700 font-semibold' : '')}>
                  {opsCalc.awardsSum > 0 ? fmt(opsCalc.awardsSum) : '-'}
                </td>
              </tr>
              {opsCalc.subBonus > 0 && (
                <tr>
                  <td className={tdL}>⑥ 월정기권보너스</td>
                  <td className={tdV}>월정기권 계약금 × 5%</td>
                  <td className={tdN}>{fmt(opsCalc.subBonus)}</td>
                </tr>
              )}
              {(financial.allowance_details || []).map((a, i) => (
                <tr key={i}>
                  <td className={tdL}>제수당</td>
                  <td className={tdV}>{a.name || '-'}</td>
                  <td className={tdN}>{fmt(a.amount)}</td>
                </tr>
              ))}
            </>
          )}

          {/* 소계 */}
          <tr style={{ background: '#f6f7fb' }}>
            <td className={tdL}>소계</td>
            <td className={tdV}></td>
            <td className={tdN + ' font-black'}>{fmt(isDig ? digCalc.subtotal : isSales ? salesCalc.subtotal : opsCalc.subtotal)}</td>
          </tr>

          {/* 환수금 */}
          <tr>
            <td className={tdL + ' text-red-700'}>환수금</td>
            <td className={tdV + ' text-red-600'}>{refundNames.length > 0 ? refundNames.join(', ') : '-'}</td>
            <td className={tdN + ' text-red-700'}>{financial.deduction > 0 ? `-${fmt(financial.deduction)}` : '-'}</td>
          </tr>

          {/* 공제 전 총액 */}
          <tr style={{ background: '#eef1f8' }}>
            <td colSpan={2} className="px-4 py-3 text-[13px] font-black text-[#0b2140] border-b border-gray-100">공제 전 지급 총액</td>
            <td className="px-4 py-3 text-[15px] font-black text-[#0b2140] text-right tabular-nums border-b border-gray-100">{fmt(beforeTax)}</td>
          </tr>

          {/* 원천세 */}
          <tr>
            <td className={tdL}>원천세 — 소득세 3.0%</td>
            <td className={tdV}>{fmt(beforeTax)} × 3.0% (10원 미만 절사)</td>
            <td className={tdN + ' text-red-600'}>-{fmt(incomeTax)}</td>
          </tr>
          <tr>
            <td className={tdL}>원천세 — 지방소득세 0.3%</td>
            <td className={tdV}>소득세 {fmt(incomeTax)} × 10% = 0.3% (10원 미만 절사)</td>
            <td className={tdN + ' text-red-600'}>-{fmt(localTax)}</td>
          </tr>
          <tr style={{ background: '#f6f7fb' }}>
            <td className={tdL}>원천세 합계</td>
            <td className={tdV}></td>
            <td className={tdN + ' text-red-600 font-black'}>-{fmt(incomeTax + localTax)}</td>
          </tr>

          {/* 가불 */}
          {advances > 0 && (
            <tr>
              <td className={tdL + ' text-red-700'}>가불 공제</td>
              <td className={tdV + ' text-red-600'}>
                {(financial.advances || []).filter(a => a.amount > 0).map((a, i) => (
                  <div key={i}>{a.date.slice(5).replace('-', '/')} {a.memo || '가불'} {fmt(a.amount)}원</div>
                ))}
              </td>
              <td className={tdN + ' text-red-700 font-semibold'}>-{fmt(advances)}</td>
            </tr>
          )}

          {/* 실지급액 */}
          <tr style={{ background: 'linear-gradient(135deg,#0e2446,#0a1b36)' }}>
            <td colSpan={2} className="px-4 py-3.5 text-[14px] font-black text-white">실지급액</td>
            <td className="px-4 py-3.5 text-[18px] font-black text-right tabular-nums" style={{ color: '#E8D080' }}>{fmt(actualPay - advances)}원</td>
          </tr>
        </tbody>
      </table>

      {financial.memo?.trim() && (
        <div className="mb-4 rounded-2xl bg-[#fbf8f0] border border-[#b8995a]/30 px-5 py-3.5 text-[12.5px]">
          <p className="font-black text-[#a8873f] mb-1">비고</p>
          <p className="whitespace-pre-wrap text-gray-700 leading-relaxed">{financial.memo}</p>
        </div>
      )}

      {/* 승급프로모션 안내 (영업팀만) */}
      {isSales && yearMonth < '2026-12' && (() => {
        const row1 = PROMO_TIERS.slice(0, 3)
        const row2 = PROMO_TIERS.slice(3)
        return (
          <table className="border-collapse text-xs w-full mb-3">
            <thead>
              <tr>
                <th colSpan={3} className="border border-gray-200 px-2 py-1 bg-gray-100 text-center font-bold">
                  프로모션 구간 안내
                </th>
              </tr>
              <tr>
                {row1.map(t => (
                  <th key={t.label}
                    className={`border border-gray-200 px-2 py-1 text-center text-[10px] font-medium w-1/3 ${
                      financial.contract_count > 0 && getPromo(financial.contract_count) === t.amount
                        ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-50 text-gray-500'
                    }`}>
                    {t.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {row1.map(t => (
                  <td key={t.amount}
                    className={`border border-gray-200 px-2 py-1 text-center text-[10px] ${
                      financial.contract_count > 0 && getPromo(financial.contract_count) === t.amount
                        ? 'bg-emerald-50 font-bold text-emerald-700' : 'text-gray-500'
                    }`}>
                    {(t.amount / 10000).toFixed(0)}만원
                  </td>
                ))}
              </tr>
              <tr>
                {row2.map(t => (
                  <th key={t.label}
                    className={`border border-gray-200 px-2 py-1 text-center text-[10px] font-medium ${
                      financial.contract_count > 0 && getPromo(financial.contract_count) === t.amount
                        ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-50 text-gray-500'
                    }`}>
                    {t.label}
                  </th>
                ))}
              </tr>
              <tr>
                {row2.map(t => (
                  <td key={t.amount}
                    className={`border border-gray-200 px-2 py-1 text-center text-[10px] ${
                      financial.contract_count > 0 && getPromo(financial.contract_count) === t.amount
                        ? 'bg-emerald-50 font-bold text-emerald-700' : 'text-gray-500'
                    }`}>
                    {(t.amount / 10000).toFixed(0)}만원
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        )
      })()}

      {/* 수급자 확인 */}
      <div className="mt-5 pt-4 border-t border-gray-200 text-[12px] text-gray-500 flex items-end justify-between gap-6">
        <div className="leading-relaxed">
          <p className="font-bold text-[#0b2140] mb-1">수급자 확인</p>
          <p>{emp.name || '—'} · {maskedResidentId || '—'}</p>
          <p>{emp.bank_name} {emp.bank_account || '—'}</p>
        </div>
        <div className="text-right">
          <p className="text-[13px] text-[#0b2140] font-semibold">귀하의 노고에 진심으로 감사드립니다.</p>
          <p className="text-[12px] text-[#a8873f] font-bold mt-0.5">헌드레드 컨설팅</p>
        </div>
      </div>
      </div>
    </div>
  )
}

// ─── 메인 컴포넌트 ─────────────────────────────────────────

export default function PayslipTab() {
  const [yearMonth, setYearMonth]   = useState<string>(thisMonth())
  const [employees, setEmployees]   = useState<EmpPersonal[]>([])
  // 퇴사한 달이 지나면 목록에서 뺀다 (퇴사한 달까지는 마지막 명세서 때문에 보인다) — 12/10 대표 지시
  const listEmps = employees.filter(e => !e.resign_date || e.resign_date.slice(0, 7) >= yearMonth)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [financials, setFinancials] = useState<Record<string, EmpFinancial>>({})
  const [saving, setSaving]         = useState(false)
  const [loading, setLoading]       = useState(false)
  const [msg, setMsg]               = useState('')
  const [editMode, setEditMode]     = useState(false)
  const [userPicker, setUserPicker] = useState<{ id: string; name: string; role: string }[] | null>(null)
  const [pickerQuery, setPickerQuery] = useState('')
  // 월/직원 선택 시 자동 불러오기 제어
  const loadedMonthRef = useRef('')                       // 자동 불러오기를 마친 월
  const loadSeq        = useRef(0)                        // 빠르게 월을 바꿀 때 이전 응답이 덮어쓰지 않도록
  const attemptedRef   = useRef<Set<string>>(new Set())   // 이번 월에 이미 불러오기를 시도한 직원

  // 직원 개인정보 로드
  useEffect(() => {
    fetch('/api/payslip-settings')
      .then(r => r.json())
      .then(j => { if (j.settings?.employees) setEmployees(j.settings.employees) })
      .catch(() => {})
  }, [])

  const selectedEmp = employees.find(e => e.id === selectedId) || null
  const currentFin: EmpFinancial = selectedId
    ? (financials[selectedId] || { ...DEFAULT_FINANCIAL })
    : { ...DEFAULT_FINANCIAL }

  function updateSelectedEmp(field: keyof EmpPersonal, value: string) {
    if (!selectedId) return
    setEmployees(prev => prev.map(e => e.id === selectedId ? { ...e, [field]: value } : e))
  }

  function updateFin(patch: Partial<EmpFinancial>) {
    if (!selectedId) return
    setFinancials(prev => ({
      ...prev,
      [selectedId]: { ...(prev[selectedId] || DEFAULT_FINANCIAL), ...patch },
    }))
  }

  const handleSave = useCallback(async () => {
    setSaving(true); setMsg('')
    try {
      const res = await fetch('/api/payslip-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employees }),
      })
      const json = await res.json()
      setMsg(json.settings ? '저장 완료' : '저장 실패')
    } catch { setMsg('저장 실패') }
    finally { setSaving(false) }
  }, [employees])

  // 급여계산기(payroll) 에서 자동 불러오기
  // 이번 달: 실시간 고객 DB 우선 / 과거 달: 저장된 payroll 확정값 우선 (환수 차감 등 이미 반영된 값)
  async function handleLoad() {
    const myToken = ++loadSeq.current
    setLoading(true); setMsg('')
    try {
      const [payRes, custRes, refundRes] = await Promise.all([
        fetch(`/api/payroll?year_month=${yearMonth}`),
        fetch('/api/customers?scope=payroll'),
        fetch(`/api/ops-cases?refund_month=${yearMonth}`),
      ])
      const [json, custJson, refundJson] = await Promise.all([payRes.json(), custRes.json(), refundRes.json()])

      const emps = json.record?.employees
      const opsList: any[] = emps?.ops_employees || []

      // ── 해당 월 계약 실시간 집계 (buildSalesContractMap — payrollCalc.ts 단일 구현) ──
      const liveMap    = buildSalesContractMap(custJson.customers || [], yearMonth)
      // customers 테이블 기반 weight 차감 (refund_deduction_weight 있는 active 케이스 포함)
      const custDeductions = calcRefundDeductions(custJson.customers || [], yearMonth, { skipV2: true })
      const liveByName = Object.fromEntries(
        Object.entries(liveMap).map(([k, v]) => {
          const myDeds = custDeductions.filter(d => d.name === k || k.includes(d.name) || d.name.includes(k))
          const dedAmt = myDeds.reduce((s, d) => s + d.amount, 0)
          const dedCnt = myDeds.reduce((s, d) => s + d.weight, 0)
          return [k, { revenue: Math.max(0, v.revenue - dedAmt), count: Math.max(0, v.count - dedCnt) }]
        })
      )

      const isCurrentMon = yearMonth === thisMonth()
      let teamList: { name: string; team_no: number }[] = []
      try { teamList = ((await (await fetch('/api/staff-teams')).json()).teams || []).map((t: any) => ({ name: t.name, team_no: t.team_no })) } catch { /* 팀 정보 없으면 1팀으로 본다 */ }
      // 과거 월에 savedMatch를 사용한 영업팀 직원 ID 집합 (환불 재적용 방지용)
      const pastSavedEmpIds = new Set<string>()

      const updates: Record<string, Partial<EmpFinancial>> = {}
      for (const emp of employees) {
        const nameMatch = (a: string, b: string) =>
          a === b || a.includes(b) || b.includes(a)

        if (emp.team === 'sales') {
          const liveKey    = Object.keys(liveByName).find(k => nameMatch(emp.name, k))
          const savedMatch = (emps?.sales_employees || []).find((e: any) => nameMatch(emp.name, e.name || ''))

          if (!isCurrentMon && savedMatch) {
            // 과거 월: 저장된 payroll 확정값 사용 (환수 차감·환불 이미 반영됨 — 재적용 금지)
            pastSavedEmpIds.add(emp.id)
            const count = Number(savedMatch.contract_count || 0)
            const rev   = Number(savedMatch.contract_revenue || 0)
            updates[emp.id] = {
              contract_revenue:  rev,
              contract_count:    count,
              performance_bonus: Number(savedMatch.performance_bonus || 0),
              promo: getPromo(count),
              awards: savedMatch.awards || [],
              sales_pay_mode: savedMatch?.pay_mode,
              sales_join_date: (savedMatch as any)?.join_date,
              sales_base_pay: savedMatch?.base_pay,
              work_days:      savedMatch?.work_days,
              resign_date:    savedMatch?.resign_date,
              memo:           savedMatch?.memo || '',
            }
          } else if (liveKey) {
            // 이번 달 or 저장 없음: 실시간 계약 데이터 사용
            const live  = liveByName[liveKey]
            const count = live.count
            updates[emp.id] = {
              contract_revenue:  live.revenue,
              contract_count:    count,
              performance_bonus: count >= PERF_BONUS_MIN_COUNT
                ? Math.round(live.revenue * PERF_BONUS_RATE)
                : Number(savedMatch?.performance_bonus || 0),
              promo:  getPromo(count),
              awards: savedMatch?.awards || [],
              sales_pay_mode: savedMatch?.pay_mode,
              sales_join_date: (savedMatch as any)?.join_date,
              sales_base_pay: savedMatch?.base_pay,
              resign_date:    savedMatch?.resign_date,
              work_days:      savedMatch?.work_days,
              memo:           savedMatch?.memo || '',
            }
          } else if (savedMatch) {
            const count = Number(savedMatch.contract_count || 0)
            const rev   = Number(savedMatch.contract_revenue || 0)
            updates[emp.id] = {
              contract_revenue:  rev,
              contract_count:    count,
              performance_bonus: Number(savedMatch.performance_bonus || 0),
              promo: getPromo(count),
              awards: savedMatch.awards || [],
              sales_pay_mode: savedMatch?.pay_mode,
              sales_join_date: (savedMatch as any)?.join_date,
              sales_base_pay: savedMatch?.base_pay,
              resign_date:    savedMatch?.resign_date,
              work_days:      savedMatch?.work_days,
              memo:           savedMatch?.memo || '',
            }
          }
          // 2026-11-16 이후 체결 건(선금·잔금 구조) — 이번 달은 고객 DB 로 새로 계산, 지난 달은 저장된 값이 있으면 그대로
          {
            const prevV2 = (savedMatch as any)?.v2_total
            if (!isCurrentMon && prevV2 != null) {
              updates[emp.id] = { ...(updates[emp.id] || {}), v2_total: Number(prevV2 || 0), v2: (savedMatch as any)?.v2 }
            } else {
              const r = v2PayFor(custJson.customers || [], yearMonth, emp.name, (savedMatch as any)?.join_date, isStartMember(teamList, emp.name), undefined, savedMatch?.resign_date || emp.resign_date)
              const nv = { newHire: r.newHire, stipend: r.stipend, stipendWorked: r.stipendWorked, stipendOf: r.stipendOf, stipendBiz: r.stipendBiz, startMember: r.startMember, rotation: r.rotation, prepayTotal: r.prepayTotal, prepayFund: r.prepayFund, rate: r.rate, tierPay: r.tierPay, balancePay: r.balancePay, certPay: r.certPay, promoWeeks: r.promoWeeks, weeklyPromo: r.weeklyPromo, newHireIncentive: r.newHireIncentive, total: r.total }
              updates[emp.id] = { ...(updates[emp.id] || {}), v2_total: r.total, v2: r.total > 0 || r.newHire ? nv : undefined }
            }
          }
        } else if (emp.team === 'dig') {
          // 발굴팀: payroll dig_employees에서 승인 건수 로드, 기본급 고정
          const digEmpsFromPayroll: any[] = emps?.dig_employees || []
          const match = digEmpsFromPayroll.find((e: any) => nameMatch(emp.name, e.name || ''))
          // 입사·퇴사 일할, 무급 휴무 공제까지 급여 화면과 같은 계산(calcDigMonth)을 쓴다
          const dm = match ? calcDigMonth({ approved_count: Number(match.approved_count || 0), join_date: match.join_date, resign_date: match.resign_date, leave_days: match.leave_days, awards: match.awards }, yearMonth, bizDays(yearMonth).total) : null
          updates[emp.id] = {
            base_salary:    dm ? dm.base : DIG_BASE_SALARY,
            contract_count: match ? Number(match.approved_count || 0) : 0,
            dig_leave_days: match ? digLeaveDays(match.leave_days, yearMonth) : [],
            dig_leave_deduction: dm ? dm.leaveDeduction : 0,
            dig_incentive:  dm ? dm.incentive : 0,
            dig_month_goal: bizDays(yearMonth).total * DIG_DAILY_GOAL,
            dig_resigned:   dm ? dm.resigned : false,
          }
        } else {
          const match = opsList.find((e: any) => nameMatch(emp.name, e.name || ''))
          if (match) {
            updates[emp.id] = {
              base_salary:           Number(match.base_salary || 0),
              fee_revenue:           Number(match.fee_revenue || 0),
              puto_revenue:          Number(match.puto_revenue || 0),
              ops_performance_bonus: Number(match.performance_bonus || 0),
              monthly_sub_bonus:     Number(match.monthly_sub_bonus || 0),
              ops_v2_total:          match.v2_total != null ? Number(match.v2_total) : undefined,
              awards:                match.awards || [],
            }
          }
        }
      }

      // 가불은 월 정산 카드에 적은 그대로 가져온다
      for (const emp of employees) {
        const list: any[] = (emp.team === 'sales' ? emps?.sales_employees : emp.team === 'dig' ? emps?.dig_employees : opsList) || []
        const m = list.find((e: any) => e.name && (emp.name === e.name || emp.name.includes(e.name) || e.name.includes(emp.name)))
        updates[emp.id] = { ...(updates[emp.id] || {}), advances: m?.advances || [] }
      }

      // ── 환불 공제 자동 집계 ──────────────────────────────────
      // ops-cases 중 해당 월 환불완료 건 → 담당자별 공제금액/업체명 수집
      // 2026-12 급여부터는 환불이 매출에서 빠지면서 인센·총 매출 5%가 줄어든다 — 환불액을 공제로 또 빼지 않는다
      const refundCaseList: any[] = yearMonth >= '2026-12' ? [] : (refundJson.cases || [])
      const refundByOpsUser: Record<string, { totalAmt: number; companies: string[] }> = {}
      const refundBySalesUser: Record<string, { totalCount: number; totalRevenue: number; companies: string[] }> = {}

      for (const rc of refundCaseList) {
        const rd = rc.details || {}
        if (rd.refund_completed_at !== yearMonth) continue

        const opsUser   = (rd.refund_ops_user   || rc.ops_user_name || '').trim()
        const salesUser = (rd.refund_sales_user || rd.sales_user_name || '').trim()
        const company   = rd.company || rc.customers?.details?.company || rc.customers?.name || '—'
        const dedAmt    = Number(rd.refund_deduction_amount || 0)
        const dedCnt    = Number(rd.refund_deduction_count  || 0)

        if (opsUser) {
          if (!refundByOpsUser[opsUser]) refundByOpsUser[opsUser] = { totalAmt: 0, companies: [] }
          refundByOpsUser[opsUser].totalAmt += dedAmt
          refundByOpsUser[opsUser].companies.push(`${company}(${dedAmt.toLocaleString('ko-KR')}원)`)
        }
        if (salesUser) {
          if (!refundBySalesUser[salesUser]) refundBySalesUser[salesUser] = { totalCount: 0, totalRevenue: 0, companies: [] }
          refundBySalesUser[salesUser].totalCount   += dedCnt
          refundBySalesUser[salesUser].totalRevenue += dedAmt
          refundBySalesUser[salesUser].companies.push(`${company}(-${dedCnt}개)`)
        }
      }

      // 환불 공제를 updates에 반영
      for (const emp of employees) {
        const nameMatch = (a: string, b: string) => a === b || a.includes(b) || b.includes(a)

        if (emp.team === 'ops') {
          const key = Object.keys(refundByOpsUser).find(k => nameMatch(emp.name, k))
          if (key) {
            const r = refundByOpsUser[key]
            updates[emp.id] = {
              ...(updates[emp.id] || {}),
              deduction:        r.totalAmt,
              refund_companies: r.companies.join(' | '),
            }
          }
        } else {
          // 과거 월 savedMatch 사용 직원은 payroll 저장 시 이미 환불 차감됨 — 재적용 금지
          if (!pastSavedEmpIds.has(emp.id)) {
            const key = Object.keys(refundBySalesUser).find(k => nameMatch(emp.name, k))
            if (key) {
              const r = refundBySalesUser[key]
              const cur = updates[emp.id] || {}
              updates[emp.id] = {
                ...cur,
                // contract_count는 liveByName에서 custDeductions로 이미 차감됨 — ops-cases 중복 차감 금지
                contract_revenue: Math.max(0, (Number(cur.contract_revenue) || 0) - r.totalRevenue),
                deduction:        r.totalRevenue,
                refund_companies: r.companies.join(' | '),
              }
            }
          }
        }
      }

      if (myToken !== loadSeq.current) return   // 더 최신 불러오기가 진행 중이면 이 결과는 버림
      employees.forEach(e => attemptedRef.current.add(e.id))
      setFinancials(prev => {
        const next = { ...prev }
        for (const [id, patch] of Object.entries(updates)) {
          next[id] = { ...(next[id] || DEFAULT_FINANCIAL), ...patch }
        }
        return next
      })
      const loaded = Object.keys(updates).length
      const refundLoaded = refundCaseList.length
      setMsg(loaded > 0
        ? `${loaded}명 데이터 불러오기 완료${refundLoaded > 0 ? ` (환불 ${refundLoaded}건 반영)` : ''}`
        : '이름이 일치하는 직원이 없습니다'
      )
    } catch { setMsg('불러오기 실패') }
    finally { if (myToken === loadSeq.current) setLoading(false) }
  }

  // 월을 고르면(또는 처음 열면) 해당 월 급여를 자동으로 불러온다 — 버튼을 따로 누를 필요 없음
  useEffect(() => {
    if (employees.length === 0) return
    if (loadedMonthRef.current === yearMonth) return
    loadedMonthRef.current = yearMonth
    attemptedRef.current = new Set()
    setFinancials({})        // 이전 달 값이 남아 보이지 않도록 비우고 새로 채움
    handleLoad()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearMonth, employees.length])

  // 직원 클릭: 해당 직원 데이터가 아직 없으면 바로 불러온다
  function selectEmp(id: string) {
    setSelectedId(id)
    setEditMode(false)
    if (!financials[id] && !attemptedRef.current.has(id) && !loading) {
      attemptedRef.current.add(id)
      handleLoad()
    }
  }

  // 직원 추가: users 목록 불러와 피커 표시
  async function addEmployee() {
    const res = await fetch('/api/users')
    const data = await res.json()
    const allUsers: { id: string; name: string; role: string }[] = (data.users || [])
      .filter((u: any) => u.role !== 'ceo' && !/tester|테스터/i.test(`${u.username || ''} ${u.name || ''}`))
    setPickerQuery('')
    setUserPicker(allUsers)
  }

  // 피커에서 user 선택 → 프로필 자동완성
  async function pickUser(u: { id: string; name: string; role: string }) {
    // 이미 등록된 직원인지 확인
    const existing = employees.find((e: any) => e.user_id === u.id || e.name === u.name)
    if (existing) {
      setUserPicker(null)
      setSelectedId(existing.id)
      setEditMode(false)
      return
    }
    const team: 'ops' | 'sales' | 'dig' = u.role === 'ops' ? 'ops' : u.role === 'dig' ? 'dig' : 'sales'
    const base: EmpPersonal = {
      ...newEmp(),
      user_id: u.id,
      name: u.name,
      team,
    }
    // payslip_settings에서 이미 저장된 프로필 데이터 당겨오기
    try {
      const res = await fetch('/api/payslip-settings')
      const j = await res.json()
      const stored: any[] = j.settings?.employees || []
      const match = stored.find((e: any) => e.user_id === u.id || e.name === u.name)
      if (match) {
        base.resident_id  = match.resident_id  || ''
        base.address      = match.address      || ''
        base.phone        = match.phone        || ''
        base.bank_account = match.bank_account || ''
        base.bank_name    = match.bank_name    || '카카오뱅크'
        base.team         = match.team         || team
      }
    } catch {}
    setEmployees(prev => [...prev, base])
    setSelectedId(base.id)
    setEditMode(!base.phone)  // 이미 프로필이 있으면 미리보기, 없으면 편집 모드
    setUserPicker(null)
  }

  // 피커 없이 빈 항목 직접 추가
  function addBlank() {
    const emp = newEmp()
    setEmployees(prev => [...prev, emp])
    setSelectedId(emp.id)
    setEditMode(true)
    setUserPicker(null)
  }

  const inp = 'w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400'
  const lbl = 'text-xs text-gray-500 block mb-1'

  return (
    <>
      <style>{`
        @media print {
          /* 명세서가 아닌 것은 자리까지 없앤다 — 안 보이게만 하면 화면 길이만큼 쪽이 생기고 쪽마다 반복 인쇄된다 */
          body *:not(:has(#payslip-print)):not(#payslip-print):not(#payslip-print *) { display: none !important; }
          html, body, body *:has(#payslip-print) { display: block !important; position: static !important; margin: 0 !important; padding: 0 !important; height: auto !important; min-height: 0 !important; overflow: visible !important; border: 0 !important; box-shadow: none !important; background: white !important; }
          #payslip-print {
            width: 100%;
            background: white !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            padding: 20px !important;
          }
          @page { size: A4 portrait; margin: 15mm; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="space-y-4 pb-8">
        {/* 상단 바 */}
        <div className="no-print bg-[#1B2A45] rounded-xl px-5 py-3 flex items-center gap-3 flex-wrap">
          <input type="month" value={yearMonth} onChange={e => setYearMonth(e.target.value)}
            className="border border-white/20 bg-white/10 text-white rounded-lg px-3 py-1.5 text-sm focus:outline-none" />
          <button onClick={handleLoad} disabled={loading}
            className="bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white px-4 py-1.5 rounded-lg text-sm font-medium transition-colors">
            {loading ? '불러오는 중...' : '다시 불러오기'}
          </button>
          <button onClick={handleSave} disabled={saving}
            className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-white px-4 py-1.5 rounded-lg text-sm font-medium transition-colors">
            {saving ? '저장 중...' : '직원 정보 저장'}
          </button>
          <button onClick={() => window.print()}
            className="bg-white/10 hover:bg-white/20 text-white px-4 py-1.5 rounded-lg text-sm font-medium transition-colors">
            인쇄
          </button>
          {msg && <span className="text-xs text-white/80">{msg}</span>}
        </div>

        <div className="flex gap-4">
          {/* 왼쪽: 직원 목록 */}
          <div className="no-print w-56 shrink-0">
            <div className="bg-white rounded-xl border border-[#E8E2D4] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E8E2D4] flex items-center justify-between">
                <p className="text-xs font-bold text-gray-600">프리랜서 관리대장</p>
                <button onClick={addEmployee}
                  className="text-xs bg-[#1B2A45] text-white px-2 py-0.5 rounded-lg">+ 추가</button>
              </div>
              {/* 직원 피커 */}
              {userPicker !== null && (
                <div className="border-b border-[#E8E2D4] px-3 py-2 bg-blue-50 space-y-1.5">
                  <p className="text-[10px] font-bold text-blue-700">직원 선택 (자동완성)</p>
                  <input
                    type="text"
                    placeholder="이름 검색..."
                    value={pickerQuery}
                    onChange={e => setPickerQuery(e.target.value)}
                    autoFocus
                    className="w-full px-2 py-1.5 text-xs border border-blue-200 rounded-lg focus:outline-none focus:border-blue-400"
                  />
                  <div className="max-h-36 overflow-y-auto space-y-0.5">
                    {userPicker
                      .filter(u => !pickerQuery || u.name.includes(pickerQuery))
                      .map(u => {
                        const alreadyAdded = employees.some(e => (e as any).user_id === u.id || e.name === u.name)
                        const roleTag = u.role === 'ops' ? '관리팀' : u.role === 'dig' ? '발굴팀' : '영업팀'
                        return (
                          <button key={u.id} onClick={() => pickUser(u)}
                            className="w-full text-left px-2 py-1.5 rounded-lg text-xs hover:bg-blue-100 flex items-center justify-between transition-colors">
                            <span className="font-medium text-[#1B2A45]">{u.name}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${alreadyAdded ? 'bg-gray-100 text-gray-400' : 'bg-blue-100 text-blue-600'}`}>
                              {alreadyAdded ? '이미 추가됨' : roleTag}
                            </span>
                          </button>
                        )
                      })}
                    {userPicker.filter(u => !pickerQuery || u.name.includes(pickerQuery)).length === 0 && (
                      <p className="text-[10px] text-gray-400 text-center py-2">검색 결과 없음</p>
                    )}
                  </div>
                  <div className="flex gap-1.5 pt-0.5">
                    <button onClick={addBlank} className="flex-1 text-[10px] py-1 rounded-lg bg-white border border-gray-200 text-gray-500 hover:bg-gray-50">직접 입력</button>
                    <button onClick={() => setUserPicker(null)} className="text-[10px] px-3 py-1 rounded-lg bg-white border border-gray-200 text-gray-400 hover:bg-gray-50">닫기</button>
                  </div>
                </div>
              )}
              <div className="px-3 py-2 bg-gray-50 border-b border-[#E8E2D4] text-[10px] text-gray-400 leading-relaxed">
                팀 선택 시 <b className="text-gray-500">영업팀·관리팀</b> 모두 지원<br/>월 정산 탭과 자동 연동
              </div>
              {employees.length === 0 ? (
                <div className="p-6 text-center text-xs text-gray-400">
                  <p>등록된 직원이 없습니다</p>
                  <button onClick={addEmployee} className="mt-2 text-blue-500 underline text-xs">직원 추가하기</button>
                </div>
              ) : (
                <div className="divide-y divide-gray-50">
                  {/* 영업팀 */}
                  {listEmps.filter(e => e.team === 'sales').length > 0 && (
                    <div className="px-3 pt-2 pb-0.5 text-[10px] font-bold text-gray-400 uppercase">영업팀</div>
                  )}
                  {listEmps.filter(e => e.team === 'sales').map(emp => (
                    <EmpListItem key={emp.id} emp={emp} fin={financials[emp.id]} selectedId={selectedId}
                      onSelect={() => selectEmp(emp.id)} />
                  ))}
                  {/* 관리팀 */}
                  {listEmps.filter(e => e.team === 'ops').length > 0 && (
                    <div className="px-3 pt-2 pb-0.5 text-[10px] font-bold text-gray-400 uppercase">관리팀</div>
                  )}
                  {listEmps.filter(e => e.team === 'ops').map(emp => (
                    <EmpListItem key={emp.id} emp={emp} fin={financials[emp.id]} selectedId={selectedId}
                      onSelect={() => selectEmp(emp.id)} />
                  ))}
                  {/* 발굴팀 */}
                  {listEmps.filter(e => e.team === 'dig').length > 0 && (
                    <div className="px-3 pt-2 pb-0.5 text-[10px] font-bold text-gray-400 uppercase">발굴팀</div>
                  )}
                  {listEmps.filter(e => e.team === 'dig').map(emp => (
                    <EmpListItem key={emp.id} emp={emp} fin={financials[emp.id]} selectedId={selectedId}
                      onSelect={() => selectEmp(emp.id)} />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 오른쪽 */}
          <div className="flex-1 min-w-0">
            {!selectedEmp ? (
              <div className="bg-white rounded-xl border border-[#E8E2D4] p-12 text-center text-gray-400 text-sm">
                <p>왼쪽에서 직원을 선택하세요</p>
                <p className="text-xs mt-1 text-gray-300">이름을 클릭하면 지급내역서를 확인할 수 있습니다</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* 직원 헤더 */}
                <div className="no-print bg-white rounded-xl border border-[#E8E2D4] px-5 py-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-gray-900">{selectedEmp.name || '(이름 없음)'}</h3>
                    <p className="text-xs text-gray-400 mt-0.5">{selectedEmp.team === 'ops' ? '관리팀' : selectedEmp.team === 'dig' ? '발굴팀' : '영업팀'} · {yearMonth}</p>
                  </div>
                  <div className="flex gap-2 items-center flex-wrap justify-end">
                    {selectedEmp.team !== 'ops' && selectedEmp.team !== 'dig' && (() => {
                      const st = calcSalesStructure({
                        revenue: currentFin.contract_revenue, perfBonus: currentFin.performance_bonus, promo: currentFin.promo,
                        payMode: currentFin.sales_pay_mode, joinDate: currentFin.sales_join_date, basePay: currentFin.sales_base_pay, workDays: currentFin.work_days, yearMonth, resignDate: currentFin.resign_date,
                      })
                      const btn = (mode: SalesPayMode, label: string, amount: number) => {
                        const on = st.selected && st.chosen === mode
                        return (
                          <button key={mode} onClick={() => updateFin({ sales_pay_mode: mode })}
                            className={`text-left rounded-lg border px-3 py-1.5 transition-colors ${on ? 'bg-[#1B2A45] border-[#1B2A45] text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-[#1B2A45]/40'}`}>
                            <span className="block text-[10px] font-semibold leading-tight">{label}{on ? ' ✓' : ''}</span>
                            <span className="block text-xs font-black leading-tight">{amount > 0 ? fmt(amount) + '원' : '-'}</span>
                          </button>
                        )
                      }
                      return (
                        <div className="flex gap-1.5 mr-1">
                          {st.eligible && btn('base7', `${st.basePay / 10000}만+${Math.round(st.baseRate * 100)}%`, st.baseTotal)}
                          {st.eligible && btn('all', '올인센', st.allTotal)}
                        </div>
                      )
                    })()}
                    <button onClick={() => setEditMode(m => !m)}
                      className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                        editMode ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}>
                      {editMode ? '✓ 미리보기' : '편집'}
                    </button>
                    <button onClick={() => {
                      if (!confirm('이 직원을 삭제하시겠습니까?')) return
                      setEmployees(p => p.filter(e => e.id !== selectedEmp.id))
                      setSelectedId(null)
                    }} className="text-xs px-3 py-1.5 rounded-lg border border-red-100 text-red-400 hover:bg-red-50">
                      삭제
                    </button>
                  </div>
                </div>

                {editMode ? (
                  <div className="no-print bg-white rounded-xl border border-[#E8E2D4] p-5 space-y-5">
                    {/* 개인 정보 */}
                    <div>
                      <h4 className="text-sm font-bold text-gray-700 mb-3">개인 정보</h4>
                      <div className="grid grid-cols-2 gap-3">
                        {([
                          ['name', '성명'],
                          ['resident_id', '주민등록번호'],
                          ['phone', '전화번호'],
                          ['bank_name', '은행명'],
                          ['bank_account', '계좌번호'],
                        ] as [keyof EmpPersonal, string][]).map(([field, label]) => (
                          <div key={field}>
                            <label className={lbl}>{label}</label>
                            <input value={selectedEmp[field] as string}
                              onChange={e => updateSelectedEmp(field, e.target.value)} className={inp} />
                          </div>
                        ))}
                        <div>
                          <label className={lbl}>팀</label>
                          <select value={selectedEmp.team}
                            onChange={e => updateSelectedEmp('team', e.target.value)}
                            className={inp}>
                            <option value="sales">영업팀</option>
                            <option value="ops">관리팀</option>
                          </select>
                        </div>
                        <div className="col-span-2">
                          <label className={lbl}>주소</label>
                          <input value={selectedEmp.address}
                            onChange={e => updateSelectedEmp('address', e.target.value)} className={inp} />
                        </div>
                      </div>
                    </div>

                    <hr className="border-gray-100" />

                    {/* 재무 정보 — 팀별 분기 */}
                    {selectedEmp.team === 'sales' ? (
                      <SalesFinancialForm fin={currentFin} update={updateFin} yearMonth={yearMonth} />
                    ) : (
                      <OpsFinancialForm fin={currentFin} update={updateFin} />
                    )}

                    {/* 공통: 환수금 */}
                    <div>
                      <h4 className="text-sm font-bold text-gray-700 mb-3">환수금</h4>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={lbl}>환수금 합계 (원)</label>
                          <input type="number" value={currentFin.deduction}
                            onChange={e => updateFin({ deduction: Number(e.target.value) })}
                            className={inp} />
                        </div>
                        <div>
                          <label className={lbl}>환수금 업체명 (쉼표 구분)</label>
                          <input type="text" value={currentFin.refund_companies}
                            onChange={e => updateFin({ refund_companies: e.target.value })}
                            placeholder="예: (주)ABC, 테크주식회사" className={inp} />
                        </div>
                      </div>
                    </div>

                    <hr className="border-gray-100" />

                    {/* 제수당 */}
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-sm font-bold text-gray-700">제수당 상세내역</h4>
                        <button onClick={() => updateFin({ allowance_details: [...currentFin.allowance_details, { name: '', amount: 0 }] })}
                          className="text-xs text-blue-600 border border-blue-200 rounded px-2 py-0.5 hover:bg-blue-50">+ 항목 추가</button>
                      </div>
                      <div className="space-y-2">
                        {currentFin.allowance_details.map((item, idx) => (
                          <div key={idx} className="flex gap-2 items-center">
                            <input value={item.name}
                              onChange={e => updateFin({ allowance_details: currentFin.allowance_details.map((d, i) => i === idx ? { ...d, name: e.target.value } : d) })}
                              placeholder="항목명" className="flex-1 border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none" />
                            <input type="number" value={item.amount}
                              onChange={e => updateFin({ allowance_details: currentFin.allowance_details.map((d, i) => i === idx ? { ...d, amount: Number(e.target.value) } : d) })}
                              className="w-32 border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none" />
                            <button onClick={() => updateFin({ allowance_details: currentFin.allowance_details.filter((_, i) => i !== idx) })}
                              className="text-red-400 hover:text-red-600 text-xs">삭제</button>
                          </div>
                        ))}
                        {currentFin.allowance_details.length === 0 && (
                          <p className="text-xs text-gray-400 text-center py-2">제수당 항목 없음</p>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button onClick={() => setEditMode(false)}
                        className="bg-[#1B2A45] text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-[#243552]">
                        지급내역서 미리보기 →
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white rounded-xl border border-[#E8E2D4] p-4">
                    <PayslipDocument emp={selectedEmp} financial={currentFin} yearMonth={yearMonth} />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

// ─── 목록 아이템 ───────────────────────────────────────────

function EmpListItem({ emp, fin, selectedId, onSelect }: {
  emp: EmpPersonal; fin?: EmpFinancial; selectedId: string | null; onSelect: () => void
}) {
  const isSales = emp.team === 'sales'
  const preview = isSales
    ? (fin?.contract_revenue ? `${(fin.contract_revenue / 10000).toFixed(0)}만` : '')
    : (fin?.fee_revenue || fin?.puto_revenue
        ? `수${(Number(fin!.fee_revenue||0)/10000).toFixed(0)}·뿌${(Number(fin!.puto_revenue||0)/10000).toFixed(0)}만`
        : '')

  return (
    <button onClick={onSelect}
      className={`w-full text-left px-4 py-3 transition-colors ${selectedId === emp.id ? 'bg-[#1B2A45]' : 'hover:bg-gray-50'}`}>
      <p className={`text-sm font-semibold ${selectedId === emp.id ? 'text-white' : 'text-gray-800'}`}>
        {emp.name || '(이름 없음)'}
      </p>
      {preview && (
        <p className={`text-[10px] mt-0.5 ${selectedId === emp.id ? 'text-white/60' : 'text-gray-400'}`}>
          {preview}
        </p>
      )}
    </button>
  )
}

// ─── 영업팀 재무 편집 폼 ───────────────────────────────────

function SalesFinancialForm({ fin, update, yearMonth }: { fin: EmpFinancial; update: (p: Partial<EmpFinancial>) => void; yearMonth: string }) {
  const inp = 'w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400'
  const lbl = 'text-xs text-gray-500 block mb-1'

  return (
    <div>
      <h4 className="text-sm font-bold text-gray-700 mb-3">영업팀 재무 정보</h4>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={lbl}>이달 매출 (원) <span className="text-gray-400 text-[10px]">자동불러오기 가능</span></label>
          <input type="number" value={fin.contract_revenue}
            onChange={e => update({ contract_revenue: Number(e.target.value) })} className={inp} />
        </div>
        {yearMonth < '2026-12' && (
        <div>
          <label className={lbl}>
            이달 계약 건수
            <span className={`ml-2 font-semibold text-[10px] px-1.5 py-0.5 rounded ${
              fin.contract_count >= 12 ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'
            }`}>
              {fin.contract_count >= 12 ? '성과급 5% 지급' : '12건 미만 — 성과급 없음'}
            </span>
          </label>
          <input type="number" value={fin.contract_count}
            onChange={e => {
              const cnt = Number(e.target.value)
              update({
                contract_count: cnt,
                performance_bonus: cnt >= 12 ? Math.round(fin.contract_revenue * 0.05) : 0,
                promo: getPromo(cnt),
              })
            }} className={inp} />
        </div>
        )}
        <div>
          <label className={lbl}>성과급 (원) <span className="text-gray-400 text-[10px]">12건+ 자동산출</span></label>
          <input type="number" value={fin.performance_bonus}
            onChange={e => update({ performance_bonus: Number(e.target.value) })} className={inp} />
        </div>
        <div>
          <label className={lbl}>승급프로모션 (원) <span className="text-gray-400 text-[10px]">건수에 따라 자동산출</span></label>
          <input type="number" value={fin.promo}
            onChange={e => update({ promo: Number(e.target.value) })} className={inp} />
        </div>
        <div>
          <label className={lbl}>급여 방식 <span className="text-gray-400 text-[10px]">해당 월 월 정산 탭 선택값이 불러와집니다</span></label>
          <select value={fin.sales_pay_mode || ''} onChange={e => update({ sales_pay_mode: (e.target.value || undefined) as SalesPayMode | undefined })} className={inp}>
            <option value="">미선택 (올인센으로 표시)</option>
            <option value="base7">150만원 + 5% (신입 첫 1개월)</option>
            <option value="all">올인센 (25% + 성과급 + 프로모션)</option>
          </select>
        </div>
        <div>
          <label className={lbl}>퇴사일 <span className="text-gray-400 text-[10px]">퇴사월 기본급은 영업일 기준 일할</span></label>
          <input type="date" value={fin.resign_date || ''} onChange={e => update({ resign_date: e.target.value || undefined })} className={inp} />
        </div>
        <div>
          <label className={lbl}>업무일수 <span className="text-gray-400 text-[10px]">기본급 ÷ 30일 × 업무일수</span></label>
          <select value={fin.work_days || SALES_PAY_MONTH_DAYS}
            onChange={e => update({ work_days: Number(e.target.value) >= SALES_PAY_MONTH_DAYS ? undefined : Number(e.target.value) })} className={inp}>
            {Array.from({ length: SALES_PAY_MONTH_DAYS }, (_, i) => SALES_PAY_MONTH_DAYS - i).map(d => (
              <option key={d} value={d}>{d === SALES_PAY_MONTH_DAYS ? '30일' : d + '일'}</option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <label className={lbl}>비고 <span className="text-gray-400 text-[10px]">명세서 하단에 표시</span></label>
          <textarea value={fin.memo || ''} rows={2} onChange={e => update({ memo: e.target.value })} className={inp + ' resize-none'}
            placeholder="예) 12/7 입사, 신입 첫 1개월 방식" />
        </div>
      </div>

      {/* 시상금 */}
      <div className="mt-3">
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-bold text-gray-600">시상금</label>
          <button onClick={() => update({ awards: [...(fin.awards||[]), { reason: '', amount: 0 }] })}
            className="text-xs text-blue-600 border border-blue-200 rounded px-2 py-0.5 hover:bg-blue-50">+ 추가</button>
        </div>
        <div className="space-y-2">
          {(fin.awards || []).map((a, i) => (
            <div key={i} className="flex gap-2 items-center">
              <input value={a.reason} placeholder="사유"
                onChange={e => update({ awards: fin.awards.map((x, j) => j === i ? { ...x, reason: e.target.value } : x) })}
                className="flex-1 border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none" />
              <input type="number" value={a.amount}
                onChange={e => update({ awards: fin.awards.map((x, j) => j === i ? { ...x, amount: Number(e.target.value) } : x) })}
                className="w-32 border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none" />
              <button onClick={() => update({ awards: fin.awards.filter((_, j) => j !== i) })}
                className="text-red-400 hover:text-red-600 text-xs">삭제</button>
            </div>
          ))}
          {(fin.awards || []).length === 0 && <p className="text-xs text-gray-400 py-1">시상금 없음</p>}
        </div>
      </div>
    </div>
  )
}

// ─── 관리팀 재무 편집 폼 ───────────────────────────────────

function OpsFinancialForm({ fin, update }: { fin: EmpFinancial; update: (p: Partial<EmpFinancial>) => void }) {
  const inp = 'w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400'
  const lbl = 'text-xs text-gray-500 block mb-1'

  return (
    <div>
      <h4 className="text-sm font-bold text-gray-700 mb-3">관리팀 재무 정보</h4>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={lbl}>기본급 (원) <span className="text-gray-400 text-[10px]">자동불러오기 가능</span></label>
          <input type="number" value={fin.base_salary}
            onChange={e => update({ base_salary: Number(e.target.value) })} className={inp} />
        </div>
        <div>
          <label className={lbl}>성과급 (원)</label>
          <input type="number" value={fin.ops_performance_bonus}
            onChange={e => update({ ops_performance_bonus: Number(e.target.value) })} className={inp} />
        </div>
        <div>
          <label className={lbl}>수수료매출 VAT제외 (원) <span className="text-gray-400 text-[10px]">인센 10% 자동계산</span></label>
          <input type="number" value={fin.fee_revenue}
            onChange={e => update({ fee_revenue: Number(e.target.value) })} className={inp} />
          {fin.fee_revenue > 0 && (
            <p className="text-[10px] text-blue-600 mt-0.5">인센: {Math.round(fin.fee_revenue * 0.1).toLocaleString()}원</p>
          )}
        </div>
        <div>
          <label className={lbl}>뿌토매출 VAT제외 (원) <span className="text-gray-400 text-[10px]">인센 40% 자동계산</span></label>
          <input type="number" value={fin.puto_revenue}
            onChange={e => update({ puto_revenue: Number(e.target.value) })} className={inp} />
          {fin.puto_revenue > 0 && (
            <p className="text-[10px] text-violet-600 mt-0.5">인센: {Math.round(fin.puto_revenue * 0.40).toLocaleString()}원</p>
          )}
        </div>
      </div>

      {/* 시상금 */}
      <div className="mt-3">
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-bold text-gray-600">시상금</label>
          <button onClick={() => update({ awards: [...(fin.awards || []), { reason: '', amount: 0 }] })}
            className="text-xs text-blue-600 border border-blue-200 rounded px-2 py-0.5 hover:bg-blue-50">+ 추가</button>
        </div>
        <div className="space-y-2">
          {(fin.awards || []).map((a, i) => (
            <div key={i} className="flex gap-2 items-center">
              <input value={a.reason} placeholder="사유"
                onChange={e => update({ awards: fin.awards.map((x, j) => j === i ? { ...x, reason: e.target.value } : x) })}
                className="flex-1 border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none" />
              <input type="number" value={a.amount}
                onChange={e => update({ awards: fin.awards.map((x, j) => j === i ? { ...x, amount: Number(e.target.value) } : x) })}
                className="w-32 border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none" />
              <button onClick={() => update({ awards: fin.awards.filter((_, j) => j !== i) })}
                className="text-red-400 hover:text-red-600 text-xs">삭제</button>
            </div>
          ))}
          {(fin.awards || []).length === 0 && <p className="text-xs text-gray-400 py-1">시상금 없음</p>}
        </div>
      </div>
    </div>
  )
}
