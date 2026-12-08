/**
 * 선금·잔금 계약인지와 그 금액 — 카드 표시의 하나뿐인 기준.
 * fee_model 'v2'·'sub' 이거나, 2026-11-16 이후 계약 중 수수료율이 없는 것. 'old' 는 옛 수수료 계약.
 * (급여 계산 기준 isNewModel 과는 별개다 — 여기는 화면 표시용)
 */
const money = (v: any) => parseInt(String(v ?? '0').replace(/[^0-9]/g, ''), 10) || 0

export interface PrepayDeal { total: number; prepaid: number; paidExtra: number; remain: number; done: boolean }

export function prepayDeal(d: any): PrepayDeal | null {
  if (!d || d.fee_model === 'old') return null
  const byModel = d.fee_model === 'v2' || d.fee_model === 'sub'
  const byDate = String(d.contract_date || '') >= '2026-11-16' && !money(d.commission_rate) && d.contract_type !== '월정기권'
  const total = money(d.contract_fee)
  if ((!byModel && !byDate) || total <= 0) return null
  const prepaid = money(d.net_paid) || (d.vat_included ? Math.round(money(d.payment_amount) / 1.1) : money(d.payment_amount))
  const paidExtra = Math.round((Array.isArray(d.extra_counts) ? d.extra_counts : []).reduce((s: number, e: any) => s + (parseFloat(String(e?.amount ?? 0).replace(/[^0-9.-]/g, '')) || 0), 0))
  const remain = Math.max(0, total - prepaid - paidExtra)
  return { total, prepaid, paidExtra, remain, done: remain <= 0 || d.balance_done === true || !!d.balance_removed }
}

/** 옛 수수료 계약인데 착수금을 덜 받은(받았던) 건 — 수수료 배지 옆에 '잔금 N만'을 띄운다 */
export function oldFeeBalance(d: any): { remain: number; done: boolean } | null {
  if (!d || prepayDeal(d) || d.balance_removed || d.is_cancelled || d.contract_type === '월정기권') return null
  const total = money(d.contract_fee)
  if (total <= 0) return null
  const prepaid = money(d.net_paid) || (d.vat_included ? Math.round(money(d.payment_amount) / 1.1) : money(d.payment_amount))
  const extras = Array.isArray(d.extra_counts) ? d.extra_counts : []
  const paidExtra = Math.round(extras.reduce((s: number, e: any) => s + (parseFloat(String(e?.amount ?? 0).replace(/[^0-9.-]/g, '')) || 0), 0))
  const remain = Math.max(0, total - prepaid - paidExtra)
  if (remain <= 0 && !extras.length) return null
  return { remain, done: remain <= 0 || d.balance_done === true }
}
