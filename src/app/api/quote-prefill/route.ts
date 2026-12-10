import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { parseManwon } from '@/lib/businesses'

// ismweb(quote-web) 견적서 기업현황 자동 채우기 — hc-001(우리 회사) 전용 (12/10 대표 지시)
//  GET ?phone=010-0000-0000   헤더 x-quote-token = QUOTE_PREFILL_TOKEN (quote-web 서버만 알고 있음)
//  인콜카드(영업) 위에 관리팀 인콜일지를 덮어 읽고, 견적서 규격(백만원·년·명·선택값)으로 바꿔 돌려준다.
//  못 찾은 칸은 missing 에 넣는다(화면이 빨간색으로 표시).
export const runtime = 'nodejs'

const filled = (v: any) => v !== undefined && v !== null && String(v).trim() !== '' && !/^\s*\?+\s*$/.test(String(v))

/** "4억 후반" → 5억처럼 대충 표현을 규격 숫자로 (만원) */
function vagueManwon(raw: any, yearly = false): number | null {
  let s = String(raw ?? '').trim()
  if (!s) return null
  s = s.replace(/(\d)\s*[-–]\s*(\d)/g, '$1~$2').replace(/(\d)\s*억\s*(\d{1,4})(?!\s*[\d.천백만억])/g, '$1억 $2만')
  const monthly = yearly && /월\s*(평균|매출)?\s*\d|월평균|한\s*달|매달/.test(s) && !/년\s*매출|연\s*매출/.test(s)
  let v = parseManwon(s)
  if (typeof v !== 'number') {
    // 앞쪽 금액 하나라도 건진다 (예: "3천만원이하(카드매출만)")
    const m = s.match(/\d+(?:\.\d+)?\s*(?:억|천만|천|백만|백|만)(?:\s*\d+(?:\.\d+)?\s*(?:천만|천|백만|백|만))*\s*원?/)
    const w = m ? parseManwon(m[0]) : null
    if (typeof w !== 'number') return null
    v = w
  }
  if (monthly && v < 5000) v = v * 12
  if (typeof v !== 'number') return null
  const m = s.match(/(\d+(?:\.\d+)?)\s*(억|천만|천)\s*(?:만\s*)?(?:원\s*)?(초반|중반|후반|대)/)
  if (m) {
    const unit = m[2] === '억' ? 10000 : 1000
    const base = Number(m[1]) * unit
    const add = m[3] === '후반' ? 0.8 : m[3] === '중반' ? 0.5 : m[3] === '초반' ? 0.2 : 0
    v = Math.round((base + add * unit) / unit) * unit   // 4억 후반 → 5억, 3억 중반 → 4억(반올림)
  }
  return v
}
const toMil = (manwon: number | null) => manwon === null ? null : Math.round(manwon / 100)   // 만원 → 백만원

function years(raw: any, today: Date): number | null {
  const s = String(raw ?? '').trim()
  if (!s) return null
  const d = s.match(/(\d{4})\s*[./\-년]\s*(\d{1,2})(?:\s*[./\-월]\s*(\d{1,2}))?/) || s.match(/^(\d{2})\s*년\s*(\d{1,2})\s*월(?:\s*(\d{1,2})\s*일)?/) || s.match(/^((?:19|20)\d{2})\s*년?(?!\s*\d)()()/)
  if (d) {
    const yy = Number(d[1]) < 100 ? 2000 + Number(d[1]) : Number(d[1])
    const from = new Date(yy, Number(d[2] || 1) - 1, Number(d[3] || 1))
    const y = (today.getTime() - from.getTime()) / (365.25 * 86400000)
    return y < 0 ? 0 : Math.round(y * 2) / 2
  }
  const ym = s.match(/(\d+(?:\.\d+)?)\s*년\s*(?:(\d+)\s*개월)?/)
  if (ym && !/^\d{2}\s*년\s*\d/.test(s)) return Math.round((Number(ym[1]) + (ym[2] ? Number(ym[2]) / 12 : 0)) * 2) / 2
  const plain = s.match(/^(\d+(?:\.\d+)?)$/); if (plain) return Number(plain[1])
  const mo = s.match(/(\d+)\s*개월/)
  return mo ? Math.max(0.5, Math.round(Number(mo[1]) / 6) / 2) : null
}
function count(raw: any): number | null {
  const s = String(raw ?? '').replace(/\([^)]*\)/g, ' ').trim()
  if (!s) return null
  if (/^(x|없음|무|-|0)(\s|$)/i.test(s)) return 0
  const m = s.match(/(\d+)/)
  return m ? Number(m[1]) : null
}
const INDUSTRY: [RegExp, string][] = [
  [/음식|식당|카페|커피|베이커리|제과|브런치|치킨|분식|한식|양식|중식|일식|요리/, '음식점·카페'], [/주점|호프|술집|펍/, '주점업'],
  [/숙박|모텔|호텔|펜션|게스트/, '숙박업'], [/학원|교습|교육/, '교육서비스 (학원·교습)'], [/병원|의원|한의|약국|요양|복지|의료/, '보건·의료·복지'],
  [/미용|헤어|네일|피부|세탁|수리|반려|애견|마사지|테라피/, '개인서비스 (미용·세탁·수리·반려)'],
  [/인테리어|설비|전기공사|통신공사|창호|이중창|샷시/, '인테리어·설비·전기·통신공사'], [/건설|토목|시공/, '건설업 (종합·전문)'],
  [/쇼핑몰|온라인|스마트스토어|전자상거래|통신판매/, '전자상거래·온라인 쇼핑몰'], [/무역|수출|수입/, '무역업 (수출입)'], [/도매|유통|납품/, '도매업'],
  [/소매|마트|편의점|매장|판매|가게/, '소매업 (오프라인 매장)'], [/운수|물류|택배|운송|택시|화물/, '운수·물류·택배'], [/부동산|임대|중개|공매/, '부동산업 (임대·중개)'],
  [/농업|임업|어업|축산|정미/, '농업·임업·어업'], [/소프트웨어|SW|개발/, '정보통신 · 소프트웨어 개발·공급'], [/플랫폼|앱/, '정보통신 · 플랫폼·앱·온라인서비스'],
  [/AI|데이터|클라우드/i, '정보통신 · AI·데이터·클라우드'], [/영상|콘텐츠|게임|스튜디오/, '정보통신 · 게임·콘텐츠·영상 제작'], [/출판|방송/, '정보통신 · 통신·방송·출판'],
  [/컨설팅|디자인|광고|마케팅/, '전문서비스 (컨설팅·디자인·광고)'], [/세무|회계|법무/, '법무·회계·세무'], [/인력|청소|용역|직업소개/, '사업지원서비스 (인력·청소·임대)'],
  [/식품|음료|제과제조|떡/, '제조 · 식품·음료'], [/섬유|의류|봉제|잡화|미싱|이불|패션/, '제조 · 섬유·의류·잡화'], [/화학|플라스틱|고무|소재/, '제조 · 화학·플라스틱·고무·소재'],
  [/금속|기계|장비|가공/, '제조 · 금속·기계·장비'], [/전기|전자|반도체|부품/, '제조 · 전기·전자·반도체·부품'], [/자동차|운송장비/, '제조 · 자동차·운송장비'],
  [/화장품|바이오|의약/, '제조 · 바이오·의약·화장품'], [/가구|인쇄/, '제조 · 가구·인쇄·기타'], [/제조|공장/, '제조 · 가구·인쇄·기타'],
]
const BENCH: [RegExp, string][] = [[/음식|카페|주점|브런치|식당|치킨/, '음식점 및 주점업'], [/숙박/, '숙박업'], [/소매|마트|편의점/, '소매업; 자동차 제외'], [/도매|유통/, '도매 및 상품 중개업'], [/학원|교육/, '교육 서비스업(85)'], [/미용|세탁|수리|헤어|네일/, '협회 및 단체, 수리 및 기타 개인 서비스업(94~96)'], [/부동산/, '부동산업(68)']]
const SIDO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주']
const SIDO_LONG: Record<string, string> = { 충청북: '충북', 충청남: '충남', 전라북: '전북', 전라남: '전남', 경상북: '경북', 경상남: '경남' }

export async function GET(req: NextRequest) {
  const tok = req.headers.get('x-quote-token') || ''
  if (!process.env.QUOTE_PREFILL_TOKEN || tok !== process.env.QUOTE_PREFILL_TOKEN) return NextResponse.json({ error: '권한 없음' }, { status: 401 })
  const digits = (new URL(req.url).searchParams.get('phone') || '').replace(/\D/g, '')
  if (digits.length < 9) return NextResponse.json({ error: '전화번호를 확인해 주세요' }, { status: 400 })
  const dashed = digits.length === 11 ? `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}` : digits.length === 10 ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}` : digits

  const cu = (await supabaseAdmin.from('customers').select('id, name, phone, details').or(`phone.eq.${digits},phone.eq.${dashed}`).order('created_at', { ascending: false }).limit(1)).data?.[0]
  if (!cu) return NextResponse.json({ found: false })
  const oc = (await supabaseAdmin.from('ops_cases').select('details').eq('customer_id', cu.id).limit(1)).data?.[0]
  const cd: any = cu.details || {}, d: any = oc?.details || {}, ij: any = d.incall_journal || {}
  const g = (...keys: string[]) => { for (const k of keys) { if (filled(ij[k])) return ij[k]; if (filled(cd[k])) return cd[k] } return '' }

  const out: Record<string, any> = {}, src: Record<string, string> = {}
  const put = (k: string, v: any, from: any) => { if (v !== null && v !== undefined && v !== '') { out[k] = v; src[k] = String(from ?? '').slice(0, 80) } }

  const company = String(d.biz_name || ij.company || cd.company || '')
  const typeText = [company, d.biz_info?.kind, cd.business_form, cd.biz_type].filter(Boolean).join(' ')
  put('reg', 'y', '인콜카드 있음')
  if (typeText) put('type', /법인|주식회사|\(주\)|㈜|주\)/.test(typeText) ? 'corp' : 'ind', typeText)
  // 업력: 관리팀 인콜일지 → 영업 인콜카드 순, 날짜로 적힌 값을 먼저. "8개월/8년(용산)"처럼 여러 개면 앞(본 사업장) 값
  const yKeys = ['founded_date', 'years_in_business', 'business_age', 'open_date']
  const yCands = [...yKeys.map(k => ij[k]), ...yKeys.map(k => cd[k])].filter(filled).map(v => String(v))
  const firstPart = (v: string) => v.split('/').length > 1 && !/\d{4}\s*\/\s*\d/.test(v) ? v.split('/')[0] : v
  const ordered = [...yCands.filter(v => /\d{4}\s*[./\-년]\s*\d{1,2}|^\d{2}\s*년\s*\d{1,2}\s*월/.test(v)), ...yCands]
  for (const v of ordered) { const y = years(firstPart(v), new Date()); if (y !== null) { put('years', y, v); break } }
  // 연매출: 25년 → 26년 → 연매출 순 (26년은 진행 중이라 마지막)
  // 관리팀 인콜일지 값이 하나라도 있으면 그쪽만 본다(영업 카드에 다른 사업장 매출이 섞여 있는 경우가 있음)
  const REV = ['revenue_2025', 'annual_revenue', 'revenue_2026', 'revenue_2024', 'revenue_2023']
  const revSrc = REV.some(k => (vagueManwon(ij[k], true) || 0) > 0) ? ij : cd
  for (const k of REV) {
    const raw = filled(revSrc[k]) ? revSrc[k] : ''; const v = vagueManwon(raw, true)
    if (v !== null && v > 0) { put('sales', toMil(v), `${k.replace('revenue_', '')}${/\d/.test(k) ? '년 매출' : ''}: ${raw}`); break }
  }
  const pat = g('patent'); if (filled(pat)) put('patents', count(pat) ?? (/있|보유|등록|출원/.test(String(pat)) ? 1 : 0), pat)
  // 업종: 업종 칸 먼저, 없을 때만 실제업무(예전 업종 이야기가 섞여 있어서)
  const bt = String(g('business_type', 'industry')), rw = String(g('real_work'))
  const ind = INDUSTRY.find(([re]) => re.test(bt)) || INDUSTRY.find(([re]) => re.test(rw)); if (ind) put('industry', ind[1], bt || rw.slice(0, 40))
  const bench = BENCH.find(([re]) => re.test(bt)) || BENCH.find(([re]) => re.test(rw)); if (bench) put('bench', bench[1], bt || rw.slice(0, 40))
  for (const k of ['required_funds', 'required_fund', 'desired_amount']) { const w = vagueManwon(g(k)); if (w) { put('want', toMil(w), g(k)); break } }
  // 기대출: 여신구분(채권자변동정보)이 있으면 그 합계, 없으면 인콜 대출 칸 합
  const cr = d.credit_report
  const loanKeys = ['loan_kibo', 'loan_shinbo', 'loan_jaedan', 'loan_jinjong', 'loan_sojin', 'loan_other']
  const loanVals = loanKeys.map(k => vagueManwon(g(k)))
  // 여신구분(대표 개인 조회)과 인콜 대출 칸 중 큰 값 — 법인 대출은 개인 조회에 안 잡히는 경우가 있다
  const crMil = cr && Array.isArray(cr.items) ? Math.round(cr.items.filter((i: any) => !i.skipped).reduce((s: number, i: any) => s + Number(i.amountWan || 0), 0) / 1_000_000) : null
  // 총대출 칸·대출 칸 합계·여신구분 중 가장 큰 값 (칸끼리 안 맞는 경우가 있어 빠뜨리지 않게)
  const tot = vagueManwon(g('loan_total'))
  const cands: [number, string][] = []
  if (crMil !== null) cands.push([crMil, `여신구분 ${cr.items.length}건`])
  if (tot !== null) cands.push([toMil(tot) as number, '총대출: ' + g('loan_total')])
  if (loanVals.some(v => v !== null)) cands.push([toMil(loanVals.filter((v): v is number => v !== null).reduce((a, v) => a + v, 0)) as number, '인콜 대출 칸 합계'])
  if (cands.length) { const best = cands.sort((x, y) => y[0] - x[0])[0]; put('debt', best[0], best[1]) }
  const guar = loanVals.slice(0, 3).filter((v): v is number => v !== null)
  if (guar.length) put('guar', toMil(guar.reduce((a, v) => a + v, 0)), '기보·신보·재단 대출 합계')
  const niceRaw = String(g('credit_nice') || g('credit_score')); const nice = niceRaw.match(/\d{3}/); if (nice) put('nice', Number(nice[0]), niceRaw)
  const emp = count(g('insured_count', 'employee_count')); if (emp !== null) put('emp', emp, g('insured_count', 'employee_count'))
  const reg = String(g('region') || d.biz_info?.address || cd.address || '')
  const long = Object.keys(SIDO_LONG).find(k => reg.includes(k)); const sido = long ? SIDO_LONG[long] : SIDO.find(s => reg.includes(s))
  if (sido) put('region', sido, reg)
  const arrears = [g('tax_status'), g('tax_delinquency'), g('has_delinquency')].join(' ')
  if (arrears.trim()) put('arrears', /있|체납|연체|y/i.test(arrears) && !/없|무|x|n/i.test(arrears) ? 'y' : 'n', arrears)

  const FIELDS = ['reg', 'type', 'years', 'sales', 'profit', 'rdn', 'labor', 'patents', 'invest', 'industry', 'want', 'debt', 'guar', 'dr', 'export', 'redo', 'sales_drop', 'nice', 'emp', 'gender', 'age', 'region', 'bench', 'arrears']
  return NextResponse.json({
    found: true,
    customer: { name: company || cu.name, rep: ij.representative || cu.name, phone: cu.phone, manager: String(cd.sales_user_name || '').replace(/\s*(팀장|실장|대리|사원|주임|과장|부장|이사)\s*$/, '').trim() },
    in: out, src,
    missing: FIELDS.filter(k => !(k in out)),
  })
}
