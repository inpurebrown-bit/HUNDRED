import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getSessionOrAgent } from '@/lib/agentSession'
import { supabaseAdmin } from '@/lib/supabase'
import { calcExtraCounts } from '@/lib/payrollCalc'
import { v2PayrollOn, balanceV2On, v2MonthlyRevenue, v2Receivables, opsUpsellByMonth } from '@/lib/payrollV2'

function parseMoney(v: any): number {
  if (!v) return 0
  return parseInt(String(v).replace(/[^0-9]/g, ''), 10) || 0
}

// weight 기반 차감액 계산: net_paid × w → payment/1.1 × w → w × 50만
function calcWeightDeductAmt(c: any): number {
  const w = parseFloat(String(c.details?.refund_deduction_weight || 0)) || 0
  if (w <= 0) return 0
  const explicit = parseFloat(String(c.details?.refund_deduction_amount || 0))
  if (explicit > 0) return explicit
  const netPaid = parseMoney(c.details?.net_paid)
  if (netPaid > 0) return Math.round(netPaid * w)
  const payAmt = parseMoney(c.details?.payment_amount)
  const vatIncl = !!c.details?.vat_included
  const baseRev = vatIncl ? Math.round(payAmt / 1.1) : payAmt
  if (baseRev > 0) return Math.round(baseRev * w)
  return Math.round(w * 500_000)
}

export async function GET(req: NextRequest) {
  const session = await getSessionOrAgent()
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })

  const user = session.user as any

  // ── 영업팀 매출: contracted 고객의 my_revenue ──────────────────────────
  let custQuery = supabaseAdmin
    .from('customers')
    .select('id, owner_id, name, details, created_at')
    .eq('status', 'contracted')

  if (user.role === 'sales') custQuery = custQuery.eq('owner_id', user.id)

  // ── 관리팀 매출: ops_cases.details.fee_amount + payment_entries[*].fee_amount ──
  // ops-cases GET과 동일한 JS 필터 방식으로 owner_id/ops_user_name/details.ops_user_name 모두 매칭
  const opsQuery = supabaseAdmin
    .from('ops_cases')
    .select('id, details, created_at, owner_id, ops_user_name, customer_name, phone')

  const [{ data: custContracted }, { data: custRefunded }, { data: custWeightDeduct }, { data: opsCasesRaw }, { data: usersRaw }] = await Promise.all([
    custQuery,
    supabaseAdmin.from('customers').select('id, owner_id, name, details').eq('status', 'refunded'),
    // weight 기반 차감: status 무관하게 refund_deduction_weight가 있는 고객 (반품이 아닌 부분차감)
    supabaseAdmin.from('customers').select('id, owner_id, name, details').not('details->>refund_deduction_weight', 'is', null),
    opsQuery,
    supabaseAdmin.from('users').select('id, role, name'),
  ])
  // owner_id → role 맵 (급여 산정: role='ops'인 케이스만 개인 귀속)
  const userRoleMap: Record<string, string> = {}
  for (const u of (usersRaw || [])) {
    userRoleMap[String(u.id)] = u.role || ''
  }

  let opsCases = opsCasesRaw || []
  if (user.role === 'ops') {
    const myId   = String(user.id).trim()
    const myName = (user.name || '').trim()
    const isLeader = myName.includes('팀장')
    if (!isLeader) {
      opsCases = opsCases.filter((c: any) => {
        const revenueOwnerMatch = c.details?.revenue_owner && String(c.details.revenue_owner).trim() === myName
        const peOwnerMatch = (c.details?.payment_entries || []).some(
          (pe: any) => pe.revenue_owner && String(pe.revenue_owner).trim() === myName
        )
        // ops_user_name이 있으면 반드시 그것으로 매칭 (owner_id는 팀 공유 계정일 수 있음)
        const effectiveName = (c.ops_user_name || c.details?.ops_user_name || '').trim()
        if (effectiveName) {
          return effectiveName.includes(myName) || revenueOwnerMatch || peOwnerMatch
        }
        // ops_user_name이 없으면 owner_id로 fallback
        const ownerMatch = c.owner_id != null && String(c.owner_id).trim() === myId
        return ownerMatch || revenueOwnerMatch || peOwnerMatch
      })
    }
  }

  // ── 영업팀 계약 리스트 변환 ──────────────────────────────────────────
  const salesEntries = (custContracted || [])
    .map((c: any) => {
      const payAmt = parseMoney(c.details?.payment_amount)
      // vat_included=true이면 공급가액(부가세제외)을 매출로 사용
      const supplyAmt = c.details?.vat_included ? Math.round(payAmt / 1.1) : payAmt
      const rev = parseMoney(c.details?.my_revenue) || supplyAmt
      if (rev === 0) return null
      return {
        id: c.id,
        amount: rev,
        date: c.details?.contract_date || c.created_at || '',
        sales_user_id: c.owner_id || '',
        sales_user_name: c.details?.sales_user_name || '',
        company: c.details?.company || c.name || '',
        payment_amount: c.details?.payment_amount,
        vat_included: c.details?.vat_included,
        v2: v2PayrollOn(c, String(c.details?.contract_date || c.created_at || '')),   // 2026-11-16 이후 체결 건 — 옛 급여 계산에서는 빼고 payrollV2 로 계산
      }
    })
    .filter(Boolean) as { id: string; amount: number; date: string; sales_user_id: string; sales_user_name: string; company: string; payment_amount?: any; vat_included?: boolean; v2?: boolean }[]

  // 잔금 등 추가 입금: 입금한 달의 영업팀 매출로 포함 (개수는 별도로 이미 가산됨 → 건수에서는 제외)
  for (const c of (custContracted || []) as any[]) {
    const list = c.details?.extra_counts
    if (!Array.isArray(list)) continue
    list.forEach((e: any, i: number) => {
      const amt = parseMoney(e?.amount)
      if (!(amt > 0) || !(parseFloat(String(e?.weight ?? 0)) > 0) || !e?.date) return
      salesEntries.push({
        id: `extra_${c.id}_${i}`,
        amount: amt,
        date: String(e.date),
        sales_user_id: c.owner_id || '',
        sales_user_name: c.details?.sales_user_name || '',
        company: `${c.details?.company || c.name || ''} (${e.label || '추가 입금'})`,
        isExtra: true,
        v2: balanceV2On(String(e.date || '')),
      } as any)
    })
  }

  // 인증 업셀링: 계약 후 관리팀 단계에서 추가로 받은 인증 매출 — 입금일 달의 회사 매출에 포함.
  // v2:true 로 표시해 영업 옛 급여에서는 빠지고, 관리실장 총 매출 5%에는 자동 포함된다. (영업 인센은 CERT_UPSELL_SALES_RATE 로 별도)
  for (const c of (custContracted || []) as any[]) {
    const list = c.details?.cert_upsells
    if (!Array.isArray(list)) continue
    list.forEach((u: any, i: number) => {
      const amt = parseMoney(u?.amount)
      if (!(amt > 0) || !u?.date) return
      salesEntries.push({
        id: `certup_${c.id}_${i}`,
        amount: amt,
        date: String(u.date),
        sales_user_id: c.owner_id || '',
        sales_user_name: c.details?.sales_user_name || '',
        company: `${c.details?.company || c.name || ''} (인증 업셀 ${u.kind || ''})`,
        isExtra: true,
        v2: true,
      } as any)
    })
  }

  type OpsEntry = { id: string; amount: number; date: string; ops_user_id: string; ops_user_name: string; company: string; creator_role: string }

  // ── 관리팀 수수료 리스트 변환 ────────────────────────────────────────
  // fee_amount(1차) + payment_entries[*].fee_amount(추가)
  // creator_role: owner_id의 role — 'ops' 계정만 급여 귀속, 대표(ceo/admin)는 회사 매출만
  // 이름 → id 역방향 맵 (revenue_owner 이름으로 user_id 조회용)
  const userNameToId: Record<string, string> = {}
  for (const u of (usersRaw || [])) {
    userNameToId[(u.name || '').trim()] = String(u.id)
  }

  const todayStr = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  let opsEntries: OpsEntry[] = (opsCases || [])
    .flatMap((c: any) => {
      const d = c.details || {}
      const entries: OpsEntry[] = []
      const ownerIdStr = String(c.owner_id || '')
      // owner_id가 있지만 users 테이블에서 role을 못 찾으면 'unknown' (대표가 직접 입력한 케이스 등)
      const creatorRole = ownerIdStr ? (userRoleMap[ownerIdStr] || 'unknown') : ''
      const fee1 = parseMoney(d.fee_amount)
      if (fee1 > 0) {
        // revenue_owner 설정 시 해당 이름으로 매출 귀속 (ops_user_id는 이름으로 역조회)
        const revenueOwnerName = d.revenue_owner || ''
        const resolvedName = revenueOwnerName || c.ops_user_name || d.ops_user_name || ''
        const resolvedId   = revenueOwnerName
          ? (userNameToId[revenueOwnerName] || revenueOwnerName)
          : String(c.owner_id || '')
        const entryDate = d.deposit_date || c.created_at?.slice(0, 10) || todayStr
        entries.push({
          id: `${c.id}_1`,
          amount: fee1,
          date: entryDate,
          ops_user_id: resolvedId,
          ops_user_name: resolvedName,
          company: d.sales_customer_info?.company || d.company || c.customer_name || '',
          creator_role: creatorRole,
        })
      }
      for (const pe of (d.payment_entries || [])) {
        const feeN = parseMoney(pe.fee_amount)
        if (feeN > 0) {
          const peOwnerName = pe.revenue_owner || d.revenue_owner || ''
          const peResolvedName = peOwnerName || c.ops_user_name || d.ops_user_name || ''
          const peResolvedId   = peOwnerName
            ? (userNameToId[peOwnerName] || peOwnerName)
            : String(c.owner_id || '')
          entries.push({
            id: `${c.id}_${pe.id || entries.length}`,
            amount: feeN,
            date: pe.date || c.created_at?.slice(0, 10) || todayStr,
            ops_user_id: peResolvedId,
            ops_user_name: peResolvedName,
            company: d.sales_customer_info?.company || d.company || c.customer_name || '',
            creator_role: creatorRole,
          })
        }
      }
      return entries
    })

  // 관리팀 개인 계정(팀장 제외)은 같은 케이스 안의 다른 담당자 입금을 제외하고 본인 귀속 입금만 본다
  if (user.role === 'ops' && !String(user.name || '').includes('팀장')) {
    const myNm = String(user.name || '').trim()
    opsEntries = opsEntries.filter(e => (e.ops_user_name || '').includes(myNm))
  }

  // ── 관리팀 계약 매출 (뿌토 계약 + 직접계약) ──────────────────────────
  type OpsContractEntry = OpsEntry & { type: 'puto' | 'direct' }
  const opsContractEntries: OpsContractEntry[] = (opsCases || [])
    .flatMap((c: any) => {
      const d = c.details || {}
      const entries: OpsContractEntry[] = []
      const ownerName    = c.ops_user_name || d.ops_user_name || ''
      const ownerId      = String(c.owner_id || '')
      const creatorRoleC = ownerId ? (userRoleMap[ownerId] || 'unknown') : ''
      // 뿌토 계약 (신규DB → 계약)
      const putoAmt = parseMoney(d.puto_contract_amount)
      if (putoAmt > 0) {
        entries.push({
          id: `${c.id}_puto`,
          amount: putoAmt,
          date: d.puto_contract_date || c.created_at?.slice(0, 10) || '',
          ops_user_id: ownerId, ops_user_name: ownerName,
          company: d.sales_customer_info?.company || c.customer_name || '',
          creator_role: creatorRoleC,
          type: 'puto',
        })
      }
      // 직접계약 (관리팀 계약 탭)
      if (d.is_ops_direct_contract) {
        const contractAmt = parseMoney(d.contract_amount)
        if (contractAmt > 0) {
          entries.push({
            id: `${c.id}_direct`,
            amount: contractAmt,
            date: d.contract_date || c.created_at?.slice(0, 10) || '',
            ops_user_id: ownerId, ops_user_name: ownerName,
            company: c.customer_name || '',
            creator_role: creatorRoleC,
            type: 'direct',
          })
        }
      }
      return entries
    })

  // ── 월별 집계 (최근 6개월) ──────────────────────────────────────────
  const now = new Date(Date.now() + 9 * 3600 * 1000)
  const monthlyMap: Record<string, { sales: number; ops: number; ops_contract: number }> = {}
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getUTCFullYear(), now.getUTCMonth() - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    monthlyMap[key] = { sales: 0, ops: 0, ops_contract: 0 }
  }

  salesEntries.forEach(e => {
    const key = e.date?.slice(0, 7)
    if (key && monthlyMap[key]) monthlyMap[key].sales += e.amount
  })
  opsEntries.forEach(e => {
    const key = e.date?.slice(0, 7)
    if (key && monthlyMap[key]) monthlyMap[key].ops += e.amount
  })
  opsContractEntries.forEach(e => {
    const key = e.date?.slice(0, 7)
    if (key && monthlyMap[key]) monthlyMap[key].ops_contract += e.amount
  })

  // ── 환불 차감: monthlyMap.sales 에서 차감 ───────────────────────────
  ;(custRefunded || []).forEach((c: any) => {
    const refundMonth = c.details?.refund_deduction_month
    const refundAmt = parseFloat(String(c.details?.refund_deduction_amount || 0)) || 0
    if (!refundMonth || !refundAmt) return
    if (monthlyMap[refundMonth]) {
      monthlyMap[refundMonth].sales = Math.max(0, monthlyMap[refundMonth].sales - refundAmt)
    }
  })

  // ── weight 기반 차감 엔트리 (status 무관, refund_deduction_weight 있는 고객) ───
  const weightDeductEntries = (custWeightDeduct || [])
    .map((c: any) => {
      const dedMonth = c.details?.refund_deduction_month
      if (!dedMonth) return null
      const deductAmt = calcWeightDeductAmt(c)
      if (deductAmt <= 0) return null
      return {
        id: `wdeduct_${c.id}`,
        amount: -deductAmt,
        date: dedMonth + '-01',
        sales_user_id: String(c.owner_id || ''),
        sales_user_name: (c.details?.refund_deduction_sales || '').trim(),
        company: c.details?.refund_company || c.details?.company || c.name || '',
        isRefund: true,
        v2: v2PayrollOn(c, dedMonth),
      }
    })
    .filter(Boolean) as any[]

  // weight 차감 → monthlyMap
  weightDeductEntries.forEach((e: any) => {
    const key = e.date?.slice(0, 7)
    if (key && monthlyMap[key]) {
      monthlyMap[key].sales = Math.max(0, monthlyMap[key].sales - Math.abs(e.amount))
    }
  })

  const monthly = Object.entries(monthlyMap).map(([month, v]) => ({
    month: month.slice(5) + '월',
    fullMonth: month,
    영업팀: v.sales,
    관리팀: v.ops,
    관리팀계약: v.ops_contract,
    합계: v.sales + v.ops + v.ops_contract,
  }))

  // ── 연도별 매출 집계 ────────────────────────────────────────────────
  const thisYear = now.getUTCFullYear()
  const lastYear = thisYear - 1
  const annualRevenue: Record<string, { sales: number; ops: number; total: number }> = {
    [String(lastYear)]: { sales: 0, ops: 0, total: 0 },
    [String(thisYear)]: { sales: 0, ops: 0, total: 0 },
  }
  salesEntries.forEach(e => {
    const year = e.date?.slice(0, 4)
    if (year && annualRevenue[year]) { annualRevenue[year].sales += e.amount; annualRevenue[year].total += e.amount }
  })
  weightDeductEntries.forEach((e: any) => {
    const year = e.date?.slice(0, 4)
    if (year && annualRevenue[year]) {
      annualRevenue[year].sales = Math.max(0, annualRevenue[year].sales - Math.abs(e.amount))
      annualRevenue[year].total = Math.max(0, annualRevenue[year].total - Math.abs(e.amount))
    }
  })
  opsEntries.forEach(e => {
    const year = e.date?.slice(0, 4)
    if (year && annualRevenue[year]) { annualRevenue[year].ops += e.amount; annualRevenue[year].total += e.amount }
  })

  // ── 부가세 기간별 집계 ───────────────────────────────────────────────
  // 작년 2기(7~12월) / 이번년 1기(1~6월) / 이번년 2기(7~12월)
  const prevH2Start = `${lastYear}-07`; const prevH2End = `${lastYear}-12`
  const currH1Start = `${thisYear}-01`; const currH1End = `${thisYear}-06`
  const currH2Start = `${thisYear}-07`; const currH2End = `${thisYear}-12`
  const vatPrevH2 = { sales_vat: 0, ops_vat: 0 }
  const vatCurrH1 = { sales_vat: 0, ops_vat: 0 }
  const vatCurrH2 = { sales_vat: 0, ops_vat: 0 }

  // 영업팀 착수금 VAT (vat_included=true → payment_amount/11)
  ;(custContracted || []).forEach((c: any) => {
    if (!c.details?.vat_included) return
    const payAmt = parseMoney(c.details?.payment_amount)
    if (!payAmt) return
    const vat = Math.round(payAmt / 11)
    const month = (c.details?.contract_date || c.created_at || '').slice(0, 7)
    if (month >= prevH2Start && month <= prevH2End) vatPrevH2.sales_vat += vat
    if (month >= currH1Start && month <= currH1End) vatCurrH1.sales_vat += vat
    if (month >= currH2Start && month <= currH2End) vatCurrH2.sales_vat += vat
  })

  // 관리팀 수수료 VAT: tax_invoice_requested=false로 명시된 것만 제외, 나머지(true/undefined) 포함
  ;(opsCases || []).forEach((c: any) => {
    const d = c.details || {}
    // 1차 수수료
    if (d.tax_invoice_requested !== false) {
      const feeAmt = parseMoney(d.fee_amount)
      if (feeAmt > 0) {
        const vat = Math.round(feeAmt * 0.1)
        const month = (d.deposit_date || c.created_at || '').slice(0, 7)
        if (month >= prevH2Start && month <= prevH2End) vatPrevH2.ops_vat += vat
        if (month >= currH1Start && month <= currH1End) vatCurrH1.ops_vat += vat
        if (month >= currH2Start && month <= currH2End) vatCurrH2.ops_vat += vat
      }
    }
    // payment_entries 수수료
    for (const pe of (d.payment_entries || [])) {
      if (pe.tax_invoice_requested === false) continue
      const feeAmt = parseMoney(pe.fee_amount)
      if (feeAmt <= 0) continue
      const vat = Math.round(feeAmt * 0.1)
      const month = (pe.date || c.created_at || '').slice(0, 7)
      if (month >= prevH2Start && month <= prevH2End) vatPrevH2.ops_vat += vat
      if (month >= currH1Start && month <= currH1End) vatCurrH1.ops_vat += vat
      if (month >= currH2Start && month <= currH2End) vatCurrH2.ops_vat += vat
    }
  })

  // ── 직원별 집계 ─────────────────────────────────────────────────────
  const salesByUser: Record<string, { name: string; amount: number; count: number }> = {}
  salesEntries.forEach(e => {
    const id = e.sales_user_id
    if (!id) return
    if (!salesByUser[id]) salesByUser[id] = { name: e.sales_user_name, amount: 0, count: 0 }
    salesByUser[id].amount += e.amount
    if (!(e as any).isExtra) salesByUser[id].count++
  })

  // ── 환불 차감: salesByUser.amount 에서 차감 ─────────────────────────
  ;(custRefunded || []).forEach((c: any) => {
    const uid = String(c.owner_id || '')
    const refundAmt = parseFloat(String(c.details?.refund_deduction_amount || 0)) || 0
    if (!uid || !refundAmt) return
    if (salesByUser[uid]) {
      salesByUser[uid].amount = Math.max(0, salesByUser[uid].amount - refundAmt)
    }
  })

  // weight 기반 차감 → salesByUser
  weightDeductEntries.forEach((e: any) => {
    const uid = e.sales_user_id
    if (!uid) return
    if (salesByUser[uid]) {
      salesByUser[uid].amount = Math.max(0, salesByUser[uid].amount - Math.abs(e.amount))
    }
  })

  const opsByUser: Record<string, { name: string; amount: number; count: number }> = {}
  opsEntries.forEach(e => {
    const id = e.ops_user_id || e.ops_user_name
    if (!id) return
    if (!opsByUser[id]) opsByUser[id] = { name: e.ops_user_name, amount: 0, count: 0 }
    opsByUser[id].amount += e.amount
    opsByUser[id].count++
  })

  // ── 환불 엔트리 생성 (음수 amount로 thisMonthSales에 삽입) ───────────
  const refundSalesEntries = (custRefunded || [])
    .map((c: any) => {
      const refundMonth = c.details?.refund_deduction_month
      const refundAmt = parseFloat(String(c.details?.refund_deduction_amount || 0)) || 0
      if (!refundMonth || !refundAmt) return null
      return {
        id: `refund_${c.id}`,
        amount: -refundAmt,
        date: refundMonth + '-01',
        sales_user_id: String(c.owner_id || ''),
        sales_user_name: c.details?.refund_deduction_sales || '',
        company: c.details?.refund_company || c.name || '',
        isRefund: true,
        v2: v2PayrollOn(c, refundMonth),
      }
    })
    .filter(Boolean) as any[]

  // ── 특정 월 조회 (year_month 파라미터) — PayrollTab 과거 월 복구용 ──────
  const targetMonth = req.nextUrl.searchParams.get('year_month')
  if (targetMonth) {
    const targetOps      = opsEntries.filter(e => e.date?.startsWith(targetMonth))
    const targetContracts = opsContractEntries.filter(e => e.date?.startsWith(targetMonth))
    const targetSales    = [
      ...salesEntries.filter(e => e.date?.startsWith(targetMonth)),
      ...refundSalesEntries.filter((e: any) => e.date?.startsWith(targetMonth)),
      ...weightDeductEntries.filter((e: any) => e.date?.startsWith(targetMonth)),
    ]
    return NextResponse.json({
      extraCounts:           calcExtraCounts(custContracted || [], targetMonth),
      thisMonthOps:          targetOps,
      thisMonthOpsContracts: targetContracts,
      thisMonthSales:        targetSales,
    })
  }

  // ── 이달 / 지난달 내역 ──────────────────────────────────────────────
  const thisMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
  const lastMonthDate2 = new Date(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)
  const lastMonthKey  = `${lastMonthDate2.getFullYear()}-${String(lastMonthDate2.getMonth() + 1).padStart(2, '0')}`

  const thisMonthSales = [
    ...salesEntries.filter(e => e.date?.startsWith(thisMonthKey)),
    ...refundSalesEntries.filter((e: any) => e.date?.startsWith(thisMonthKey)),
    ...weightDeductEntries.filter((e: any) => e.date?.startsWith(thisMonthKey)),
  ]
  const thisMonthOps           = opsEntries.filter(e => e.date?.startsWith(thisMonthKey))
  const thisMonthOpsContracts  = opsContractEntries.filter(e => e.date?.startsWith(thisMonthKey))
  const lastMonthOps           = opsEntries.filter(e => e.date?.startsWith(lastMonthKey))
  const lastMonthOpsContracts  = opsContractEntries.filter(e => e.date?.startsWith(lastMonthKey))
  const twoMonthsAgoDate2 = new Date(now.getUTCFullYear(), now.getUTCMonth() - 2, 1)
  const twoAgoKey = `${twoMonthsAgoDate2.getFullYear()}-${String(twoMonthsAgoDate2.getMonth() + 1).padStart(2, '0')}`
  const twoAgoOps          = opsEntries.filter(e => e.date?.startsWith(twoAgoKey))
  const twoAgoOpsContracts = opsContractEntries.filter(e => e.date?.startsWith(twoAgoKey))

  const weightDeductTotal = weightDeductEntries.reduce((s: number, e: any) => s + Math.abs(e.amount), 0)
  const totalSales = Math.max(0, salesEntries.reduce((s, e) => s + e.amount, 0) - weightDeductTotal)
  const totalOps   = opsEntries.reduce((s, e) => s + e.amount, 0)

  // 뿌토 계약 건수 (puto_contract_amount 있는 ops_cases)
  const putoContractCount = (opsCases || []).filter((c: any) =>
    parseMoney(c.details?.puto_contract_amount) > 0
  ).length
  // 이달 뿌토 계약 건수
  const thisMonthPutoCount = opsContractEntries.filter(
    e => e.type === 'puto' && e.date?.startsWith(thisMonthKey)
  ).length

  // 새 구조(선금·잔금) 매출·받을 잔금 — 매출 관리·손익 화면용
  const v2Months = Object.keys(monthlyMap)
  const v2 = {
    monthly: v2MonthlyRevenue(custContracted || [], v2Months),
    opsUpsell: opsUpsellByMonth(custContracted || []),
    receivable: v2Receivables(custContracted || [], new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)),
  }

  return NextResponse.json({
    v2,
    thisMonthExtraCounts: calcExtraCounts(custContracted || [], thisMonthKey),
    monthly,
    salesByUser: Object.values(salesByUser),
    opsByUser: Object.values(opsByUser),
    totalSales,
    totalOps,
    total: totalSales + totalOps,
    putoContractCount,
    thisMonthPutoCount,
    thisMonthSales,
    thisMonthOps,
    thisMonthOpsContracts,
    lastMonthOps,
    lastMonthOpsContracts,
    twoAgoOps,
    twoAgoOpsContracts,
    thisMonthKey,
    annualRevenue,
    vatPrevH2: { period: `${lastYear}년 7~12월`, ...vatPrevH2, total_vat: vatPrevH2.sales_vat + vatPrevH2.ops_vat },
    vatCurrH1: { period: `${thisYear}년 1~6월`, ...vatCurrH1, total_vat: vatCurrH1.sales_vat + vatCurrH1.ops_vat },
    vatCurrH2: { period: `${thisYear}년 7~12월`, ...vatCurrH2, total_vat: vatCurrH2.sales_vat + vatCurrH2.ops_vat },
    lastYear,
    thisYear,
  })
}
