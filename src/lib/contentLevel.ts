// 연간 계획 및 자문 · 경영현황 종합 진단 문서의 버전 판별 (대표 지시 2026-12-14)
//  lite(부실형): 서류가 적고 사업계획·확장에 관심이 크지 않은 소규모 사업자 → 정책자금 솔루션 중심
//  rich(풍부형): 서류·진행 내용이 많고 사업 의지가 강한 업체 → 스케일업을 강하게 당기는 내용
// 서류가 다 모이기 전(4일차)에도 쓰이므로 서류 수보다 인콜일지·메모에 드러난 사업 의지를 더 본다. 사람이 CRM 에서 직접 고를 수 있다.
export type ContentLevel = { level: 'lite' | 'rich'; score: number; reasons: string[] }

const DOC_KEYS = ['biz_reg', 'financials', 'vat_cert', 'tax_paid', 'patent', 'sales_data', 'insurance', 'corp_reg', 'shareholders', 'biz_lease', 'credit']
const GROW = /확장|확대|스케일|투자|수출|신규|2호점|프랜차이즈|공장|설비|연구소|벤처|이노비즈|메인비즈|채용|법인 ?전환|브랜드|해외|R&D|개발|키우|공격적|성장/g
const WEAK = /그냥|소규모|현상 ?유지|나홀로|1인|생계|부업|사업계획 ?없|관심 ?없|자금만|돈만/g

function textOf(d: any, cu: any): string {
  const j = d?.incall_journal || {}
  const cd = cu?.details || {}
  return [
    ...Object.values(j).map(v => (typeof v === 'string' ? v : '')),
    d?.handling_memo, d?.memo, cd.call_memo, cd.result_memo, cd.handover_memo, cd.notes,
    cd.proposal?.summary,
  ].filter(x => typeof x === 'string' && x.trim()).join(' ')
}

export function contentLevel(d: any, cu: any): ContentLevel {
  const reasons: string[] = []
  let score = 0
  const docs = d?.consulting_docs || {}
  const n = DOC_KEYS.filter(k => (docs[k]?.files || []).length > 0).length
  if (n >= 6) { score += 3; reasons.push(`서류 ${n}종 확보`) } else if (n >= 3) { score += 1; reasons.push(`서류 ${n}종`) } else reasons.push(`서류 ${n}종(적음)`)
  if ((docs.patent?.files || []).length) { score += 2; reasons.push('특허·인증 자료 있음') }
  const t = textOf(d, cu)
  const g = Math.min((t.match(GROW) || []).length, 4)
  if (g) { score += g; reasons.push(`성장 관련 언급 ${g}회`) }
  const w = Math.min((t.match(WEAK) || []).length, 3)
  if (w) { score -= w; reasons.push(`소극적 표현 ${w}회`) }
  if (t.length > 1500) { score += 1; reasons.push('인콜·메모 내용 풍부') }
  const level = score >= 4 ? 'rich' : 'lite'
  return { level, score, reasons }
}
