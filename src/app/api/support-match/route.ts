import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { computePrefill } from '@/lib/quotePrefill'

export const runtime = 'nodejs'
export const maxDuration = 60

// 관리팀 인콜카드 [주황이 지시] 탭 — 이 대표가 해당될 수 있는 지원사업 목록 (2026-12-21 대표 지시, 내부 전용)
// 지원사업 목록은 ismweb 가 수집해 둔 supports.json (마이비즈·기업마당·보조금24)을 읽고, 인콜일지의 지역·업종·매출·직원수·업력으로 걸러 낸다.
const SRC = 'https://ismweb.vercel.app/supports.json'
let cache: { at: number; data: any } | null = null
async function load() {
  if (cache && Date.now() - cache.at < 3600e3) return cache.data
  const r = await fetch(SRC, { cache: 'no-store' }); if (!r.ok) throw new Error('지원사업 목록을 불러오지 못했습니다 (' + r.status + ')')
  const data = await r.json(); cache = { at: Date.now(), data }; return data
}
const SIDO_FULL: Record<string, string> = { 서울: '서울특별시', 부산: '부산광역시', 대구: '대구광역시', 인천: '인천광역시', 광주: '전남광주통합특별시', 대전: '대전광역시', 울산: '울산광역시', 세종: '세종특별자치시', 경기: '경기도', 강원: '강원특별자치도', 충북: '충청북도', 충남: '충청남도', 전북: '전북특별자치도', 전남: '전남광주통합특별시', 경북: '경상북도', 경남: '경상남도', 제주: '제주특별자치도' }
const BT: [RegExp, string][] = [[/음식점|주점/, 'RESTAURANT'], [/숙박/, 'LODGING'], [/교육/, 'EDUCATION'], [/보건|의료|복지/, 'HEALTH'], [/개인서비스/, 'ORGANIZATION'], [/건설|인테리어/, 'CONSTRUCTION'], [/전자상거래|소매/, 'RETAIL'], [/도매|무역/, 'WHOLESALE'], [/운수|물류/, 'TRANSPORT'], [/부동산/, 'ESTATES'], [/농업|임업|어업/, 'FARMING'], [/정보통신/, 'INFORMATION'], [/컨설팅|전문서비스|법무|회계/, 'TECHNICAL'], [/사업지원/, 'BUSINESS_SUPPORT'], [/제조/, 'MANUFACTURING']]
// 공고에 업종 제한이 없어도 제목이 특정 업종 전용이면(농수산물·제조·숙박 등) 다른 업종 고객에게는 빼기
const BTK: Record<string, RegExp> = { FARMING: /농업|농산물|농가|농촌|어업|어촌|수산|축산|임업|양식|귀농|농식품|농수산/, MANUFACTURING: /제조|소공인|공장|뿌리산업|소재|부품/, RESTAURANT: /음식점|외식|식당|배달/, LODGING: /숙박|호텔|펜션/, HEALTH: /의료|병원|약국|요양|보건/, CONSTRUCTION: /건설|건축|토목|인테리어/, INFORMATION: /소프트웨어|SW|ICT|정보통신|게임|콘텐츠|인공지능/, TRANSPORT: /운수|물류|화물|택시|버스/, ARTS: /문화예술|공연|스포츠|예술인/, EDUCATION: /학원|교육기관|교습/, RETAIL: /전통시장|상점가|소매|마트|편의점/, WHOLESALE: /도매|유통업/ }
const inferBt = (x: any) => { const t = `${x.title} ${(x.tag || []).join(' ')} ${x.inst || ''}`; return Object.keys(BTK).filter(k => BTK[k].test(t)) }
// 지원금(보조금·바우처 등 갚지 않는 돈)과 정책자금(융자·대출·보증·이차보전 등 갚는 돈)을 가른다
const LOAN = /융자|대출|보증|이차보전|이차 보전|대환|정책자금|운전자금|시설자금|특례보증|저금리|금리|상환|거치/
const kindOf = (x: any) => (x.lo != null || x.hi != null || LOAN.test(`${x.title} ${(x.tag || []).join(' ')} ${(x.co || []).join(' ')}`) ? 'loan' : 'grant')
// 자금이 아닌 공고(행사·교육·입주·공모·연구개발 과제 등)와 특수 신분 전용 공고는 해당 후보에서 뺀다
const NOT_MONEY = /연구개발|R&D|기술개발|실증|개발과제|공모전|경진대회|유공|포상|입주기업|입주 모집|입주자|교육생|교육 참가|수강생|행사|박람회|전시회|세미나|설명회|컨퍼런스|포럼|워크숍|채용|인턴|멘토|서포터즈|투자유치|IR|데모데이|해외 ?(?:진출|마케팅|바이어|전시)|수출|농업인|어업인|임업인|귀농|귀어|축산|농가|농촌|어촌/
const SPECIAL = /여성|장애인|사회적기업|협동조합|마을기업|자활|보훈|국가유공|북한이탈|다문화|한부모|결혼이민|고령|시니어|1인 가구|재난|피해|지진|산불|화재|호우|태풍/
const ymd = (e: string) => { const m = String(e || '').match(/(\d{2})\.(\d{2})\.(\d{2})/); return m ? `20${m[1]}-${m[2]}-${m[3]}` : '' }

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  if (!['ops', 'ceo'].includes((session.user as any).role)) return NextResponse.json({ error: '권한 없음' }, { status: 403 })
  const caseId = new URL(req.url).searchParams.get('caseId') || ''
  if (!caseId) return NextResponse.json({ error: 'caseId 필요' }, { status: 400 })
  const oc = (await supabaseAdmin.from('ops_cases').select('id, customer_id, details').eq('id', caseId).maybeSingle()).data
  if (!oc) return NextResponse.json({ error: '카드를 찾지 못했습니다' }, { status: 404 })
  const cu = (await supabaseAdmin.from('customers').select('id, name, phone, details').eq('id', oc.customer_id).maybeSingle()).data
  if (!cu) return NextResponse.json({ error: '고객 정보를 찾지 못했습니다' }, { status: 404 })
  let sup: any; try { sup = await load() } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 502 }) }

  const { out, d, ij, cd } = computePrefill(cu, oc)
  const addr = String(ij.region || cd.region || d.biz_info?.address || cd.address || '')
  const sido = out.region ? SIDO_FULL[out.region] || '' : ''
  const gu = (addr.match(/([가-힣]{1,5}[시군구])(?=[\s,]|$)/g) || []).find((x: string) => x.length >= 2 && !/^(특별시|광역시)$/.test(x)) || ''
  const salesWon = typeof out.sales === 'number' ? out.sales * 1_000_000 : null
  const emp = typeof out.emp === 'number' ? out.emp : null
  const yrs = typeof out.years === 'number' ? out.years : null
  const bt = out.industry ? (BT.find(([re]) => re.test(String(out.industry))) || [])[1] || '' : ''
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)

  const inR = (rng: number[] | undefined, v: number) => !rng || rng.length === 0 || (v >= rng[0] && v <= rng[1])
  // 지원금(무상)은 P라인(프리미엄) 결제 업체에만 연결한다 — 대표 지시 2026-12-21. 기본은 정책자금(융자)
  const pLine = !!((oc.details as any)?.contract_draft?.pLine || (cu.details as any)?.contract_draft?.pLine)
  const hits: any[] = []
  let grantHidden = 0
  for (const x of sup.items) {
    const end = ymd(x.end); if (end && end < today) continue
    if (NOT_MONEY.test(x.title) || SPECIAL.test(x.title)) continue
    const text = `${x.title} ${x.q || ''}`
    const why: string[] = []
    // 지역: 전국 공고 또는 같은 시·도. 시·군·구 공고는 그 시·군·구일 때만(알 수 있을 때)
    if (x.area?.length) {
      if (!sido) { why.push('지역 확인 필요') }
      else {
        const hit = x.area.filter((a: string) => /전체|전국/.test(a) || a.split(' ')[0] === sido)
        if (!hit.length) continue
        const sub = hit.find((a: string) => a.split(' ').length > 1)
        if (sub && gu && !sub.includes(gu)) continue
        if (sub && !gu) why.push('시·군·구 확인 필요')
        else why.push(sub ? '지역 ' + sub : '지역 ' + sido)
      }
    } else why.push('전국')
    if (x.bt?.length) { if (!bt) why.push('업종 확인 필요'); else if (!x.bt.includes(bt)) continue; else why.push('업종 해당') } else { const inf = inferBt(x); if (bt && inf.length && !inf.includes(bt)) continue; why.push('업종 무관') }
    if (x.sa?.length) { if (salesWon === null) why.push('매출 확인 필요'); else if (!inR(x.sa, salesWon)) continue; else why.push('매출 구간 해당') } else why.push('매출 무관')
    if (x.em?.length) { if (emp === null) why.push('직원수 확인 필요'); else if (!inR(x.em, emp)) continue; else why.push('직원수 해당') }
    if (x.bd?.length && x.bd.every((b: string) => b === 'FOUND') && yrs !== null && yrs > (/예비|3년 이내|3년 미만|창업 3년/.test(text) ? 3 : 7)) continue   // 창업 전용 공고는 업력이 길면 뺀다
    if (/청년/.test(x.title)) why.push('청년 대상 확인 필요')
    if (x.bd?.length && yrs !== null) { const okB = yrs < 7 ? x.bd.some((b: string) => b === 'FOUND' || b === 'EXIST' || b === 'RE_FOUND') : x.bd.includes('EXIST'); if (!okB) continue }
    const score = (x.area?.length && sido && x.area.some((a: string) => a.split(' ')[0] === sido && a.split(' ').length > 1) ? 3 : x.area?.length ? 2 : 0) + (x.bt?.length ? 1 : 0) + (x.sa?.length ? 1 : 0) - why.filter(w => /확인 필요/.test(w)).length
    const locked = (x.kd || kindOf(x)) === 'grant' && !pLine   // 무상 지원금은 P라인 미결제면 잠금 — 목록에는 참고용으로만 띄운다
    if (locked) grantHidden++
    hits.push({ id: x.id, kind: x.kd || kindOf(x), ot: x.ot || '', src: x.src, inst: x.inst, title: x.title, end: end || '', area: x.area, tag: (x.tag || []).slice(0, 4), co: x.co, amt: x.amt, q: x.q || x.ov || '', url: x.url, files: x.files || [], tel: x.tel, why, score, locked })
  }
  hits.sort((a, b) => (a.end || '9999').localeCompare(b.end || '9999') || b.score - a.score)
  return NextResponse.json({
    profile: { region: sido ? sido + (gu ? ' ' + gu : '') : '', industry: out.industry || '', salesMil: out.sales ?? null, emp, years: yrs, addr },
    missing: [!sido && '지역', !bt && '업종', salesWon === null && '연매출', emp === null && '직원수', yrs === null && '업력'].filter(Boolean),
    pLine, grantHidden, collected: sup.meta?.collected, total: sup.meta?.total, count: hits.length, items: hits.slice(0, 200),
  })
}
