// 대표 한 분이 사업자를 여러 개 가진 경우 (2026-12-01 대표 지시)
//  카드는 하나. 본 사업장은 지금까지의 인콜일지(details.incall_journal), 추가 사업장은 details.businesses 에 사업장별 인콜카드로 담는다.
//  합산은 여기 한 곳에서만 계산해 화면과 주황이(작업 상세 API)가 같은 값을 쓴다.

export type Biz = { id: string; [k: string]: string }

export const BIZ_INFO_FIELDS: [string, string, string?][] = [
  ['name', '상호', '사업자등록증에 적힌 그대로'], ['bizNo', '사업자등록번호', '000-00-00000'],
  ['kind', '구분', '개인 / 법인'], ['ceo', '대표자 (명의)', '본인 / 배우자 등'],
  ['openDate', '개업일'], ['address', '사업장 주소'],
  ['business_type', '업종'], ['real_work', '실제업무'],
  ['purpose', '따로 운영하는 이유 · 역할', '예) 온라인 판매용, 배우자 명의, 매출 분리'],
]
export const BIZ_LOANS: [string, string][] = [['loan_kibo', '기보대출'], ['loan_shinbo', '신보대출'], ['loan_jaedan', '재단대출'], ['loan_jinjong', '중진공'], ['loan_sojin', '소진공'], ['loan_other', '신용/담보']]
export const BIZ_REVENUES: [string, string][] = [['revenue_2026', '26년매출'], ['revenue_2025', '25년매출'], ['revenue_2024', '24년매출'], ['revenue_2023', '23년매출']]
export const BIZ_OTHER_FIELDS: [string, string][] = [['employee_count', '직원수'], ['tax_status', '세금체납'], ['patent', '특허'], ['assets', '자산'], ['memo', '메모']]

/** "1억 2천", "6천만원(1월)", "5천만원/2천만원" → 만원 단위. 빈칸 null, 읽기 애매하면 'check' */
export function parseManwon(raw: unknown): number | null | 'check' {
  let s = String(raw ?? '').trim()
  if (!s) return null
  if (/^(x|없음|없다|무|-|0|0원|해당\s?없음)$/i.test(s)) return 0
  s = s.replace(/\([^)]*\)/g, ' ').replace(/(\d),(?=\d{3})/g, '$1')
  // 대충이라도 숫자를 뽑는다 (12/10 대표 지시): "3억~4억"·"1억 7천만원~8천만원"은 낮은 값, "약·이상·미만·정도·?"는 떼고 읽는다
  if (s.includes('~')) {
    const [lo, hi] = s.split('~')
    const hiUnit = (hi.match(/(억|천만|천|백만|백|만)/) || [])[1] || ''
    s = /\d\s*$/.test(lo) && hiUnit ? lo + hiUnit : lo
  }
  s = s.replace(/약|대략|이상|이하|미만|초과|정도|쯤|\?/g, ' ').trim()
  if (!s) return null
  const unit: Record<string, number> = { 억: 10000, 천만: 1000, 천: 1000, 백만: 100, 백: 100, 만: 1 }
  let total = 0, found = false
  for (const seg0 of s.split(/[\/+,\n·]/)) {
    const seg = seg0.replace(/\d+(\.\d+)?\s*(년|월|일|%|개월|명|점|차)/g, ' ')
    if (!/\d/.test(seg)) continue
    const runs = seg.match(/(\d+(\.\d+)?\s*(억|천만|천|백만|백|만)\s*)+(원)?|\d{6,}\s*원?/g)
    if (!runs || runs.length !== 1) return 'check'
    if (/\d/.test(seg.replace(runs[0], ''))) return 'check'
    const parts = [...runs[0].matchAll(/(\d+(?:\.\d+)?)\s*(억|천만|천|백만|백|만)/g)]
    total += parts.length ? parts.reduce((t, m) => t + Number(m[1]) * unit[m[2]], 0) : Number(runs[0].replace(/[^0-9]/g, '')) / 10000
    found = true
  }
  return found ? Math.round(total) : 'check'
}
export function parseCount(raw: unknown): number | null | 'check' {
  const s = String(raw ?? '').replace(/\([^)]*\)/g, ' ').trim()
  if (!s) return null
  if (/^(x|없음|-)(\s|$)/i.test(s)) return 0
  // "2(파트타이머 1명)-실제로 혜화점 근무" → 2 (앞 숫자를 쓴다)
  const m = s.match(/^약?\s*(\d+)\s*명?/)
  return m ? Number(m[1]) : 'check'
}
export const manwonText = (v: number) => {
  const eok = Math.floor(v / 10000), man = v % 10000
  return v === 0 ? '0' : `${eok ? eok + '억 ' : ''}${man ? man.toLocaleString('ko-KR') + '만' : ''}`.trim() + '원'
}

/** 본 사업장 값: 관리팀이 인콜일지에 적은 값이 먼저, 없으면 영업 인콜카드 값 */
export function mainBusiness(details: any, customerDetails: any, fallbackName = ''): Biz {
  const ij = details?.incall_journal || {}, cd = customerDetails || {}
  const g = (k: string, ...alt: string[]) => String(ij[k] || cd[k] || alt.map(a => cd[a]).find(Boolean) || '')
  const b: Biz = { id: 'main', name: String(details?.biz_name || ij.company || cd.company || fallbackName || ''), bizNo: String(details?.biz_reg_number || cd.business_reg_no || '') }
  for (const [k] of [...BIZ_LOANS, ...BIZ_REVENUES, ...BIZ_OTHER_FIELDS]) b[k] = g(k)
  b.loan_kibo = g('loan_kibo', 'loan_policy'); b.loan_other = g('loan_other', 'loan_credit'); b.tax_status = g('tax_status', 'tax_delinquency')
  b.business_type = g('business_type'); b.real_work = g('real_work')
  return b
}

export type Cell = { text: string; value: number | null | 'check' }
export type CombinedRow = { key: string; label: string; unit: 'money' | 'count'; cells: Cell[]; total: number | null; unsure: boolean }

/** 사업장 간 거래를 빼지 않은 단순 합계. 애매한 칸은 합계에서 빼고 unsure 로 표시 */
export function combine(list: Biz[]): CombinedRow[] {
  const row = (key: string, label: string, unit: 'money' | 'count'): CombinedRow => {
    const cells: Cell[] = list.map(b => ({ text: String(b[key] || ''), value: unit === 'money' ? parseManwon(b[key]) : parseCount(b[key]) }))
    const nums = cells.map(c => c.value).filter((v): v is number => typeof v === 'number')
    return { key, label, unit, cells, total: nums.length ? nums.reduce((a, v) => a + v, 0) : null, unsure: cells.some(c => c.value === 'check' || c.value === null) }
  }
  const rows = [...BIZ_REVENUES.map(([k, l]) => row(k, l, 'money')), ...BIZ_LOANS.map(([k, l]) => row(k, l, 'money')), row('employee_count', '직원수', 'count')]
  const loans = rows.filter(r => r.key.startsWith('loan_'))
  const cells: Cell[] = list.map((_, i) => {
    const nums = loans.map(r => r.cells[i].value).filter((v): v is number => typeof v === 'number')
    const bad = loans.some(r => r.cells[i].value === 'check')
    return { text: '', value: nums.length ? nums.reduce((a, v) => a + v, 0) : bad ? 'check' : null }
  })
  const totals = cells.map(c => c.value).filter((v): v is number => typeof v === 'number')
  rows.splice(BIZ_REVENUES.length + BIZ_LOANS.length, 0, { key: 'loan_sum', label: '대출 합계', unit: 'money', cells, total: totals.length ? totals.reduce((a, v) => a + v, 0) : null, unsure: loans.some(r => r.cells.some(c => c.value === 'check')) })
  return rows
}
