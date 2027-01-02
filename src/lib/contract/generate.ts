// 경영지도 및 자문 계약서(.hwpx) 생성기
// 기본 서식(원픽스 계약서)의 한글 파일을 바탕으로, 업체 정보·금액·선택 업무·특약을 채우고
// 헌드레드 용지(테두리·하단 로고·워터마크)를 입혀 새 .hwpx 로 만든다. 서버에서만 쓴다.
import JSZip from 'jszip'
import tplFee from './tplFee'
import tplNoFee from './tplNoFee'
import bgImage from './bgImage'
import { appendPoaHwpx, appendPoaPdf, type PoaData } from './poa'

export type ContractType = 'fee' | 'nofee' | 'v2'   // v2: 1년 관리비(선금·잔금) — 지금 쓰는 유일한 계약. fee·nofee 는 옛 계약 재출력용

export interface CompanyInfo { name: string; bizNo: string; address: string; ceo: string; bank: string; account: string; holder: string; tel?: string }
export const DEFAULT_COMPANY: CompanyInfo = {
  name: '헌드레드컨설팅', bizNo: '533-36-01551', address: '서울특별시 구로구 디지털로243, G-하이시티 911호',
  ceo: '백승협', bank: '기업은행', account: '420-102301-04-016', holder: '헌드레드컨설팅 (백승협)', tel: '1844-2599',
}

// 1년 관리비(선금·잔금) 계약에 늘 들어가는 특약 — 2026-11-30 대표 확정
const V2_STANDARD_CLAUSES = [
  '"을"이 제공하는 진단·분석 보고서는 "갑"이 제출한 자료를 기초로 하며, 그 밖의 개인정보는 별도로 수집·이용하지 아니하고 공개된 통계·공고, 시장 흐름에 대한 판단과 "을"의 컨설팅 경험·노하우를 더하여 작성한다.',
  '보고서는 제출된 자료를 바탕으로 만들어지므로 분석 범위와 상세 정도는 자료의 종류·양과 사업의 진행 단계에 따라 달라질 수 있으며, 자료가 적은 초기 사업장은 현황 평가보다 향후 준비 방향 제시를 중심으로 구성한다. "갑"이 추가 자료를 제출하면 "을"은 이를 반영하여 보완한다.',
  '착수금은 별지 1에 기재된 업무 전반의 수행을 위하여 지급되는 것으로, 각 업무의 산출물은 그 수행 과정의 일부를 이룬다.',
]
const V2_REPLACE: [string, string][] = [
  ['업체 진단 및 진단보고서 전달', '경영현황 종합진단 및 진단보고서 전달'],
  // 2026-12-01 대표 지시: 제5조 제4항 라목은 "대표자 사칭 금지"로, 제5조 제7항(접수 대행 위임)은 삭제하고 번호를 당긴다
  ['  라. "갑"의 공동인증서·금융인증서 등 전자서명수단을 보관하거나, 해당 기관이 허용하지 아니하는 방법으로 "갑"을 대신하여 사용하는 행위',
   '  라. "갑"의 대표자를 사칭하는 행위'],
  ['8. "을"의 고의 또는 중대한 과실로', '7. "을"의 고의 또는 중대한 과실로'],
  ['9. "을"이 제4항을 위반한 경우', '8. "을"이 제4항을 위반한 경우'],
  ['10. "갑"은 본 계약 체결 시 제3항, 제4항 및 제6항부터 제8항까지의 내용에', '9. "갑"은 본 계약 체결 시 제3항, 제4항, 제6항 및 제7항의 내용에'],
  ['제5조 제3항부터 제10항까지', '제5조 제3항부터 제9항까지'],
  // 제10조: 공제하는 것이 무엇인지 한눈에 읽히게 (금액 기준은 그대로)
  ['4. "갑"이 계약을 중도 해지하는 경우, "을"은 착수금에서 별지 2에 따라 산정한 업무수행비용과 위약금(착수금의 10%)을 공제한 후, 잔액에 부가가치세를 가산하여 반환한다.',
   '4. "갑"이 계약을 중도 해지하는 경우, "을"은 "갑"이 실제로 지급한 착수금(부가가치세 제외)에서 ① 별지 2에 따라 산정한 업무수행비용(관리비 포함)과 ② 위약금(착수금의 10%, 중도해지에 따른 손해배상 예정액)을 공제하고, 남은 금액에 부가가치세를 가산하여 반환한다.'],
  [' 단, 초기 업무 세팅(관리인원 배정, 전용 채널 개설, 진단보고서 목적의 1차 분석, 경영자료 제공) 비용은 공제하지 아니한다.',
   ' 초기 업무 세팅(관리인원 배정, 전용 채널 개설, 진단보고서 작성을 위한 1차 분석, 경영자료 제공)에 든 비용은 따로 공제하지 아니한다. 다만 별지 2의 수행 단계에 해당하는 산출물을 "갑"에게 전달한 경우에는 별지 2에 따라 공제한다.'],
  ['5. 전항에 따른 공제액의 합계(부가가치세 별도)가 제3조에서 정한 착수금을 초과하는 경우에도 "을"은 "갑"에게 그 초과 금액을 청구하지 아니한다.',
   '5. 전항에 따른 공제액의 합계(부가가치세 별도)가 "갑"이 실제로 지급한 착수금을 초과하는 경우에도 "을"은 "갑"에게 그 초과 금액과 아직 지급되지 아니한 잔금을 청구하지 아니한다.'],
  ['이 경우 위약금은 해지된 업무에 배정된 금액의 10%로 한다.', '이 경우 위약금은 착수금 전체의 10%가 아니라 해지하는 업무에 배정된 금액의 10%로 한다.'],
]
// 잔금이 없는 계약서에는 "잔금"이라는 말이 남지 않게 한다 (2027-01-03 대표 지시)
const NO_BALANCE_REPLACE: [string, string][] = [['그 초과 금액과 아직 지급되지 아니한 잔금을 청구하지', '그 초과 금액을 청구하지']]
const noBalanceOf = (inp: ContractInput) => inp.type === 'v2' && (inp.blank ? !!inp.noBalance : !(Math.round(Number(inp.balance) || 0) > 0))

// 선금·잔금 계약서에서 빼는 문단(글 시작 부분)
const V2_DROP = ['7. 해당 기관이 제3자의 대리 신청을 허용하는 사업에 한하여']

// 별지 1 업무 표의 행 (표 안의 행 번호와 같다)
export type ItemKey = 'diag' | 'venture' | 'lab' | 'inno' | 'main' | 'plan' | 'patent' | 'rnd'
export interface ItemRow { key: ItemKey; row: number; label: string; amount: number; required?: boolean }
export const ITEM_ROWS: ItemRow[] = [
  { key: 'diag',    row: 1, label: '경영진단 및 자문',                    amount: 2_000_000, required: true },
  { key: 'venture', row: 2, label: '벤처기업확인',                         amount: 5_000_000 },
  { key: 'lab',     row: 3, label: '기업부설연구소(연구개발전담부서) 설립 신고', amount: 1_500_000 },
  { key: 'inno',    row: 4, label: '이노비즈(기술혁신형 중소기업)',         amount: 0 },
  { key: 'main',    row: 5, label: '메인비즈(경영혁신형 중소기업)',         amount: 0 },
  { key: 'plan',    row: 6, label: '정부지원사업 사업계획서 작성',          amount: 0 },
  { key: 'patent',  row: 7, label: '특허 가출원용 자료 작성',              amount: 400_000 },
  { key: 'rnd',     row: 8, label: 'R&D 과제 사업계획서 작성',             amount: 0 },
]

export interface ContractInput {
  type: ContractType
  feePercent?: string                         // 성과 수수료 % (fee 계약)
  client: { company: string; address?: string; ceo?: string; bizNo?: string; managerName?: string; managerPhone?: string }
  contractDate?: string                       // YYYY-MM-DD (서명란 날짜)
  items: Partial<Record<ItemKey, { on: boolean; amount?: number }>>
  postCare?: { on: boolean; percent?: string }  // 과제 선정 이후 사후관리 (교부 지원금의 %)
  prepay?: number                             // v2: 선금(공급가, 부가세 별도)
  balance?: number                            // v2: 잔금(공급가) — 계약일로부터 90일 이내 지급, 특약에 자동 기재
  bookkeeping?: boolean                       // v2: 세무기장(제휴) 이용 → 선금 50만원은 납부된 것으로 갈음
  pLine?: boolean                             // P라인(프리미엄)
  extraClauses?: string[]                     // 추가 특약
  replaceText?: [string, string][]            // 완성된 본문의 글 바꾸기(검토용 시안)
  company?: CompanyInfo
  textOverrides?: Record<string, string>      // 대표가 고친 본문 (원문 → 새 문구)
  poa?: { corpNo?: string; birth?: string; phone?: string }   // 위임장에만 쓰는 업체 정보 (카드에서 서버가 채움)
  blank?: boolean                             // 공계약서: 업체·금액·날짜를 모두 비워 현장에서 직접 쓰게 한다 (미팅용)
  noBalance?: boolean                         // 공계약서 중 잔금 없는 버전 (채우는 계약서는 balance 가 0이면 자동)
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const won = (n: number) => Math.round(n).toLocaleString('ko-KR')

// ── 최상위 문단 분리 ──
interface Blk { start: number; end: number; xml: string }
function paragraphs(xml: string): Blk[] {
  const out: Blk[] = []
  let i = xml.indexOf('>', xml.indexOf('<hs:sec')) + 1
  for (;;) {
    const a = xml.indexOf('<hp:p ', i)
    if (a < 0) break
    let depth = 0, j = a
    for (;;) {
      const o = xml.indexOf('<hp:p ', j + 1), c = xml.indexOf('</hp:p>', j + 1)
      if (o >= 0 && o < c) { depth++; j = o } else { if (depth === 0) { j = c + 7; break } depth--; j = c }
    }
    out.push({ start: a, end: j, xml: xml.slice(a, j) })
    i = j
  }
  return out
}
const textOf = (x: string) => unesc((x.match(/<hp:t>[^<]*<\/hp:t>/g) || []).map(t => t.slice(6, -7)).join(''))
const firstChar = (x: string) => (x.match(/charPrIDRef="(\d+)"/) || [])[1] || '0'
const stripLayout = (x: string) => x.replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '')

// 문단의 글을 통째로 바꾼다 (첫 글자모양 유지)
function setParaText(x: string, text: string) {
  const open = x.slice(0, x.indexOf('>') + 1)
  return `${open}<hp:run charPrIDRef="${firstChar(x)}"><hp:t>${esc(text)}</hp:t></hp:run></hp:p>`
}

// ── 표 / 칸 ──
function tables(x: string) {
  const out: { start: number; end: number; xml: string }[] = []
  let i = 0
  for (;;) {
    const a = x.indexOf('<hp:tbl ', i); if (a < 0) break
    const e = x.indexOf('</hp:tbl>', a) + 9
    out.push({ start: a, end: e, xml: x.slice(a, e) }); i = e
  }
  return out
}
function cells(tbl: string) { return tbl.match(/<hp:tc [\s\S]*?<\/hp:tc>/g) || [] }
function addrOf(tc: string) { const m = tc.match(/colAddr="(\d+)" rowAddr="(\d+)"/)!; return { c: +m[1], r: +m[2] } }
function mapCell(tbl: string, r: number, c: number, fn: (tc: string) => string) {
  return tbl.replace(/<hp:tc [\s\S]*?<\/hp:tc>/g, tc => { const a = addrOf(tc); return a.r === r && a.c === c ? fn(tc) : tc })
}
// 칸 안의 첫 문단 글 바꾸기 (charMap: 글자모양 변환)
function cellText(tc: string, text: string, charMap?: (id: string) => string) {
  const p = tc.match(/<hp:p [\s\S]*?<\/hp:p>/)![0]
  const open = p.slice(0, p.indexOf('>') + 1)
  let cid = firstChar(p); if (charMap) cid = charMap(cid)
  return tc.replace(p, `${open}<hp:run charPrIDRef="${cid}">${text ? `<hp:t>${esc(text)}</hp:t>` : ''}</hp:run></hp:p>`)
}
const cellStrikeAll = (tc: string, charMap: (id: string) => string) => tc.replace(/charPrIDRef="(\d+)"/g, (_m, id) => `charPrIDRef="${charMap(id)}"`)

// ── 본체 ──
async function prepare(inp: ContractInput, forPdf = false) {
  const co = inp.company || DEFAULT_COMPANY
  const B = !!inp.blank
  const zip = await JSZip.loadAsync(Buffer.from(inp.type === 'fee' ? tplFee : tplNoFee, 'base64'))
  let header = await zip.file('Contents/header.xml')!.async('string')
  let s0 = await zip.file('Contents/section0.xml')!.async('string')
  let s1 = await zip.file('Contents/section1.xml')!.async('string')
  let s2 = await zip.file('Contents/section2.xml')!.async('string')

  // 취소선 글자모양: 쓰는 글자모양을 복제해 strikeout 만 켠다
  const strikeCache: Record<string, string> = {}
  const clones: string[] = []   // 글자모양 목록 맨 끝에 붙인다 (중간에 끼우면 번호가 밀린다)
  let nextCharId = Math.max(...[...header.matchAll(/<hh:charPr id="(\d+)"/g)].map(m => +m[1])) + 1
  // 원본 서식에는 "하지 않는 업무" 칸이 처음부터 취소선 글자모양(32·33번)으로 되어 있다 — 선택된 업무는 취소선 없는 모양으로 바꾼다
  const plainCache: Record<string, string> = {}
  const plain = (id: string) => {
    const m = header.match(new RegExp(`<hh:charPr id="${id}"[\\s\\S]*?</hh:charPr>`))
    if (!m || !/<hh:strikeout shape="(?!NONE)[A-Z_]+"/.test(m[0])) return id
    if (plainCache[id]) return plainCache[id]
    const nid = String(nextCharId++)
    clones.push(m[0].replace(`id="${id}"`, `id="${nid}"`).replace(/<hh:strikeout shape="[A-Z_]+"/, '<hh:strikeout shape="NONE"'))
    plainCache[id] = nid
    return nid
  }
  const strike = (id: string) => {
    if (strikeCache[id]) return strikeCache[id]
    const m = header.match(new RegExp(`<hh:charPr id="${id}"[\\s\\S]*?</hh:charPr>`))
    if (!m) return id
    const nid = String(nextCharId++)
    clones.push(m[0].replace(`id="${id}"`, `id="${nid}"`).replace(/<hh:strikeout shape="NONE"/, '<hh:strikeout shape="SOLID"'))
    strikeCache[id] = nid
    return nid
  }

  // 서명란 디자인용: 새 테두리·채움 모양(맨 끝에 추가)과 흰 글자 모양
  const newBorders: string[] = []
  const bfStart = Math.max(...[...header.matchAll(/<hh:borderFill id="(\d+)"/g)].map(m => +m[1])) + 1
  const mkBorder = (face: string, line: string, w: string) => {
    const id = String(bfStart + newBorders.length)
    const side = (n: string) => `<hh:${n}Border type="SOLID" width="${w}" color="${line}"/>`
    newBorders.push(`<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>${side('left')}${side('right')}${side('top')}${side('bottom')}<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/><hc:fillBrush><hc:winBrush faceColor="${face}" hatchColor="#000000" alpha="0"/></hc:fillBrush></hh:borderFill>`)
    return id
  }
  const BF_NAVY = mkBorder('#0B2140', '#0B2140', '0.12 mm')     // 갑·을 구분칸
  const BF_TINT = mkBorder('#E8EDF7', '#8FA0C4', '0.12 mm')     // 항목 이름칸
  const BF_LINE = mkBorder('#FFFFFF', '#8FA0C4', '0.12 mm')     // 내용칸
  const whiteCache: Record<string, string> = {}
  const white = (id: string) => {
    if (whiteCache[id]) return whiteCache[id]
    const m = header.match(new RegExp(`<hh:charPr id="${id}"[\\s\\S]*?</hh:charPr>`))
    if (!m) return id
    const nid = String(nextCharId++)
    clones.push(m[0].replace(`id="${id}"`, `id="${nid}"`).replace(/textColor="#[0-9A-Fa-f]{6}"/, 'textColor="#FFFFFF"'))
    whiteCache[id] = nid
    return nid
  }
  const restyleSign = (x: string) => x.replace(/<hp:tc [\s\S]*?<\/hp:tc>/g, tc => {
    const bf = (tc.match(/borderFillIDRef="(\d+)"/) || [])[1]
    if (/^(갑|을)$/.test(textOf(tc).trim())) return tc.replace(/borderFillIDRef="\d+"/, `borderFillIDRef="${BF_NAVY}"`).replace(/charPrIDRef="(\d+)"/g, (_m, id) => `charPrIDRef="${white(id)}"`)
    if (bf === '9') return tc.replace(/borderFillIDRef="9"/, `borderFillIDRef="${BF_TINT}"`)
    if (bf === '10') return tc.replace(/borderFillIDRef="10"/, `borderFillIDRef="${BF_LINE}"`)
    return tc
  })

  // 1) 회사·계좌 문구 치환 (원픽스 → 헌드레드)
  const bankOld = '국민은행 047101-04-291976'
  const holderOld = '예금주 : 원픽스파트너스 (박원태)'
  const swapCompany = (x: string) => x
    .split(bankOld).join(`${co.bank} ${co.account}`)
    .split(holderOld).join(`예금주 : ${co.holder}`)
    .split('원픽스 파트너스').join(co.name)
    .split('원픽스파트너스').join(co.name)
  s0 = swapCompany(s0); s1 = swapCompany(s1); s2 = swapCompany(s2)

  // 2) 금액 계산 (별지 1)
  const rows = ITEM_ROWS.map(r => {
    const o = inp.items[r.key]
    const on = r.required ? true : !!o?.on
    return { ...r, on: B ? true : on, amount: on && !B ? Math.round(Number(o?.amount ?? r.amount) || 0) : 0 }
  })
  if (inp.type === 'v2' && !B) {
    // 착수금 = 선금 + 잔금. 경영진단 및 자문 금액은 착수금에서 다른 선택 업무 금액을 뺀 나머지
    const total0 = Math.round((Number(inp.prepay) || 0) + (Number(inp.balance) || 0))
    const others = rows.filter(r => r.key !== 'diag').reduce((t, r) => t + (r.on ? r.amount : 0), 0)
    const d = rows.find(r => r.key === 'diag')!
    d.amount = Math.max(0, total0 - others)
  }
  const sum = rows.reduce((t, r) => t + (r.on ? r.amount : 0), 0)
  const vat = Math.round(sum * 0.1), total = sum + vat

  // 3) 본문 (section0)
  {
    const ps = paragraphs(s0)
    const edits: { b: Blk; xml: string }[] = []
    const client = inp.client
    let lastClauseIdx = -1
    // 특약 마지막 항목: '제 14 조' 바로 앞의 숫자 항목
    const art14 = ps.findIndex(b => /제\s*14\s*조/.test(textOf(b.xml)))
    for (let k = art14 - 1; k >= 0; k--) { const t = textOf(ps[k].xml).trim(); if (/^\d+\.\s/.test(t)) { lastClauseIdx = k; break } }

    const hasPost = !!(inp.postCare?.on || inp.pLine)
    const v2 = inp.type === 'v2'
    // v2 특약: 선금·잔금 문구는 시스템이 자동으로 쓴다(영업사원이 문구를 정하지 않는다). 사후관리 보수는 P라인·사후관리 계약에만 적용
    const autoClauses: string[] = []
    if (v2) {
      const pre = Math.round(Number(inp.prepay) || 0), bal = Math.round(Number(inp.balance) || 0), tot = pre + bal
      if (B && inp.noBalance) autoClauses.push('착수금 ____________원(부가가치세 별도)은 계약 체결 시 전액 지급한다.')
      else if (B) autoClauses.push('"갑"의 요청에 따라 착수금 ____________원(부가가치세 별도) 중 선금 ____________원을 먼저 받고, 나머지 잔금 ____________원은 계약 체결일로부터 90일 이내에 지급하기로 한다.')
      else if (bal > 0 && inp.bookkeeping) autoClauses.push(`착수금 ${won(tot)}원(부가가치세 별도)은 선금 ${won(pre)}원과 잔금 ${won(bal)}원의 합계이다. "갑"이 "을"이 안내하는 세무기장 서비스를 이용하기로 함에 따라 선금 ${won(pre)}원은 납부된 것으로 처리하고, 나머지 잔금 ${won(bal)}원은 계약 체결일로부터 90일 이내에 지급하기로 한다.`)
      else if (bal > 0) autoClauses.push(`착수금 ${won(tot)}원(부가가치세 별도)은 선금 ${won(pre)}원과 잔금 ${won(bal)}원의 합계이다. "갑"의 요청에 따라 선금 ${won(pre)}원만 먼저 받고, 나머지 잔금 ${won(bal)}원은 계약 체결일로부터 90일 이내에 지급하기로 한다.`)
      else autoClauses.push(`착수금 ${won(tot)}원(부가가치세 별도)은 계약 체결 시 선금으로 전액 지급한다.`)
    }
    if (v2) autoClauses.push(...V2_STANDARD_CLAUSES)
    const allClauses = [...autoClauses, ...(inp.extraClauses || []).filter(c => c.trim() && !(v2 && V2_STANDARD_CLAUSES.includes(c.trim())))]
    ps.forEach((b, k) => {
      const t = textOf(b.xml)
      let x = b.xml
      if (v2 && /^2\.\s*과제 선정 이후 사후관리 보수는/.test(t.trim())) {
        x = hasPost ? setParaText(x, '2. P라인(프리미엄) 또는 과제 선정 이후 사후관리 업무를 별도로 계약한 경우에 한하여 다음과 같이 정한다. ' + t.trim().replace(/^2\.\s*/, '') + ' 위 업무를 계약하지 않은 일반 계약에는 적용하지 아니한다.') : ''
      } else if (v2 && /^3\.\s*본 계약은 제3조의 착수금 및 제2항의 보수 외에/.test(t.trim())) {
        x = hasPost ? x : setParaText(x, '2. 본 계약은 제3조의 착수금 외에 별도의 성과 수수료가 발생하지 아니한다.')
      } else
      if (B && !/별지 1\(업무범위 확인서\) 및 별지 2/.test(t)) {
        if (inp.textOverrides && inp.textOverrides[t.trim()] != null && !x.includes('<hp:tbl')) x = setParaText(x, inp.textOverrides[t.trim()])
      } else if (/경영지도 및 자문 의뢰자/.test(t) && b.xml.includes('<hp:t>            </hp:t>')) {
        x = x.replace('<hp:t>            </hp:t>', `<hp:t> ${esc(client.company)} </hp:t>`)
      } else if (/^2\. 착수금 :/.test(t.trim())) {
        x = x.replace('<hp:t>____________</hp:t>', `<hp:t> ${won(sum)} </hp:t>`)
      } else if (/^\s*부가가치세\(10%\)/.test(t)) {
        x = x.replace(/<hp:t>\s{10,}<\/hp:t>/, `<hp:t> ${won(vat)} </hp:t>`)
      } else if (/^\s*총 대금/.test(t)) {
        x = x.replace(/<hp:t>\s{10,}<\/hp:t>/, `<hp:t> ${won(total)} </hp:t>`)
      } else if (inp.type === 'fee' && t.includes('실행금액의 ______%')) {
        x = x.replace('______%', `${esc(String(inp.feePercent || '___'))}%`)
      } else if (/별지 1\(업무범위 확인서\) 및 별지 2/.test(t)) {
        // 확인 문구·날짜·서명란은 앞 쪽 끝에 이어 붙인다 (SJ 수정본과 동일 — 강제 쪽나눔으로 빈 쪽이 생기지 않게)
      } else if (inp.textOverrides && inp.textOverrides[t.trim()] != null && !x.includes('<hp:tbl')) {
        x = setParaText(x, inp.textOverrides[t.trim()])
      }
      if (x !== b.xml) edits.push({ b, xml: x })
      if (k === lastClauseIdx && allClauses.length) {
        const m = textOf(b.xml).trim().match(/^(\d+)\./)
        let n = m ? +m[1] : 0
        if (v2 && !hasPost) n = 2
        const add = allClauses.map(c => setParaText(stripLayout(b.xml).replace(/ id="\d+"/, ' id="0"'), `${++n}. ${c.trim()}`)).join('')
        edits.push({ b: { ...b }, xml: (edits.find(e => e.b === b)?.xml ?? b.xml) + add })
      }
    })
    // 뒤에서부터 적용 (위치가 밀리지 않도록). 같은 문단이 두 번 들어간 경우 마지막 것만 쓴다
    const byStart = new Map<number, { b: Blk; xml: string }>()
    for (const e of edits) byStart.set(e.b.start, e)
    for (const e of [...byStart.values()].sort((a, b) => b.b.start - a.b.start)) s0 = s0.slice(0, e.b.start) + e.xml + s0.slice(e.b.end)

    // 날짜·서명·담당자 표
    const dt = inp.contractDate ? new Date(inp.contractDate + 'T00:00:00') : new Date(Date.now() + 9 * 3600 * 1000)
    const tbls = tables(s0)
    for (const t of [...tbls].reverse()) {
      let x = t.xml
      if (x.includes('<hp:t>2026</hp:t>') && x.includes('<hp:t>년</hp:t>')) {
        x = mapCell(x, 0, 0, tc => cellText(tc, String(dt.getFullYear())))
        x = mapCell(x, 0, 2, tc => cellText(tc, B ? '' : String(dt.getMonth() + 1)))
        x = mapCell(x, 0, 4, tc => cellText(tc, B ? '' : String(dt.getDate())))
      } else if (x.includes('<hp:t>사업자등록번호</hp:t>')) {
        x = mapCell(x, 0, 2, tc => cellText(tc, B ? '' : client.company))
        x = mapCell(x, 0, 4, tc => cellText(tc, B ? '' : client.bizNo || ''))
        x = mapCell(x, 1, 2, tc => cellText(tc, B ? '' : client.address || ''))
        x = mapCell(x, 2, 2, tc => cellText(tc, B ? '(인)' : `${client.ceo || ''}  (인)`))
        x = mapCell(x, 3, 2, tc => cellText(tc, co.name))
        x = mapCell(x, 3, 4, tc => cellText(tc, co.bizNo))
        x = mapCell(x, 4, 2, tc => cellText(tc, co.address))
        x = mapCell(x, 5, 2, tc => cellText(tc, `${co.ceo.split('').join(' ')} (인)`))
      } else if (x.includes('담당자</hp:t>')) {
        x = mapCell(x, 0, 0, tc => cellText(tc, `${co.name} 담당자`))
        x = mapCell(x, 0, 1, tc => cellText(tc, B ? '' : client.managerName || ''))
        x = mapCell(x, 0, 3, tc => cellText(tc, B ? '' : client.managerPhone || ''))
      } else continue
      x = restyleSign(x)
      s0 = s0.slice(0, t.start) + x + s0.slice(t.end)
    }
  }

  // 4) 별지 1: 업무·금액 표 (선택 안 한 업무는 이름과 금액 칸에 취소선)
  {
    const t = tables(s1)[0]
    let x = t.xml
    for (const r of rows) {
      if (r.on) {
        x = mapCell(x, r.row, 0, tc => cellStrikeAll(tc, plain))
        x = mapCell(x, r.row, 1, tc => cellText(tc, B ? '' : `${won(r.amount)}원`, plain))
      } else {
        x = mapCell(x, r.row, 0, tc => cellStrikeAll(tc, strike))
        x = mapCell(x, r.row, 1, tc => cellText(tc, ' '.repeat(14), strike))
      }
    }
    // 과제 선정 이후 사후관리 (교부 지원금의 N%)
    if (B) { x = mapCell(x, 9, 1, tc => cellText(tc, '', plain)) }   // SJ 수정본과 같이 공계약서는 이 칸을 비워 둔다
    else if (inp.postCare?.on) { x = mapCell(x, 9, 0, tc => cellStrikeAll(tc, plain)); x = mapCell(x, 9, 1, tc => cellText(tc, `교부 지원금의 ${inp.postCare?.percent || ''} %`, plain)) }
    else { x = mapCell(x, 9, 0, tc => cellStrikeAll(tc, strike)); x = mapCell(x, 9, 1, tc => cellText(tc, ' '.repeat(14), strike)) }
    // P라인
    if (!inp.pLine && !B) { x = mapCell(x, 10, 0, tc => cellStrikeAll(tc, strike)); for (const rr of [10, 11, 12, 13]) x = mapCell(x, rr, 1, tc => cellText(tc, ' '.repeat(14), strike)) }
    else { x = mapCell(x, 10, 0, tc => cellStrikeAll(tc, plain)); for (const rr of [10, 11, 12, 13]) x = mapCell(x, rr, 1, tc => cellStrikeAll(tc, plain)) }
    // 금액 칸은 모두 가운데 정렬 — 원본 서식의 이노비즈 행만 왼쪽 정렬(36번) 문단 모양이라 가운데(23번)로 맞춘다
    for (let rr = 1; rr <= 13; rr++) x = mapCell(x, rr, 1, tc => tc.replace(/paraPrIDRef="36"/g, 'paraPrIDRef="23"'))
    x = mapCell(x, 14, 1, tc => cellText(tc, B ? '' : `${won(sum)}원`))
    x = mapCell(x, 15, 1, tc => cellText(tc, B ? '' : `${won(vat)}원`))
    x = mapCell(x, 16, 1, tc => cellText(tc, B ? '' : `${won(total)}원`))
    s1 = s1.slice(0, t.start) + x + s1.slice(t.end)
  }

  // 별지의 본문 문단도 대표가 고친 문구가 있으면 바꾼다
  if (inp.textOverrides && Object.keys(inp.textOverrides).length) {
    const ps1 = paragraphs(s1)
    for (const b of [...ps1].reverse()) {
      if (b.xml.includes('<hp:tbl')) continue
      const ov = inp.textOverrides[textOf(b.xml).trim()]
      if (ov != null) s1 = s1.slice(0, b.start) + setParaText(b.xml, ov) + s1.slice(b.end)
    }
  }

  // 5) 개인정보 동의서: 날짜(계약일)와 정보주체(대표자) 성명
  {
    const d2 = inp.contractDate ? new Date(inp.contractDate + 'T00:00:00') : new Date(Date.now() + 9 * 3600 * 1000)
    s2 = s2.replace(/<hp:tbl [^>]*colCnt="6"[\s\S]*?<\/hp:tbl>/, tbl => {
      if (!tbl.includes('<hp:t>2026</hp:t>')) return tbl
      let x = mapCell(tbl, 0, 0, tc => cellText(tc, String(d2.getFullYear())))
      x = mapCell(x, 0, 2, tc => cellText(tc, B ? '' : String(d2.getMonth() + 1)))
      return mapCell(x, 0, 4, tc => cellText(tc, B ? '' : String(d2.getDate())))
    })
    const who = (inp.client.ceo || '').trim()
    if (who) s2 = s2.replace(/<hp:tbl [^>]*colCnt="3"[\s\S]*?<\/hp:tbl>/, tbl => (tbl.includes('정보주체') ? mapCell(tbl, 0, 1, tc => cellText(tc, who.split('').join(' '))) : tbl))
  }

  // 6) 용지: 하단 파도 무늬를 피하도록 아래 여백을 늘린다
  const margin = (x: string) => x.replace(/(<hp:margin [^>]*?)bottom="4252"/g, '$1bottom="7600"')
  s0 = margin(s0); s1 = margin(s1); s2 = margin(s2)

  if (newBorders.length) {
    header = header.replace('</hh:borderFills>', newBorders.join('') + '</hh:borderFills>')
    header = header.replace(/(<hh:borderFills itemCnt=")(\d+)(")/, (_m, a, n, c) => a + (Number(n) + newBorders.length) + c)
  }
  if (clones.length) {
    header = header.replace('</hh:charProperties>', clones.join('') + '</hh:charProperties>')
    header = header.replace(/(<hh:charProperties itemCnt=")(\d+)(")/, (_m, a, n, c) => a + (Number(n) + clones.length) + c)
  }
  // 글을 바꾼 문단의 줄 배치 정보는 한글이 열 때 다시 계산하게 지운다
  s0 = stripLayout(s0); s1 = stripLayout(s1); s2 = stripLayout(s2)
  if (inp.type === 'v2') for (const b of paragraphs(s0).reverse()) {
    if (!b.xml.includes('<hp:tbl') && V2_DROP.some(h => textOf(b.xml).trim().startsWith(h))) s0 = s0.slice(0, b.start) + s0.slice(b.end)
  }
  for (const [from, to] of [...(inp.type === 'v2' ? V2_REPLACE : []), ...(noBalanceOf(inp) ? NO_BALANCE_REPLACE : []), ...(inp.replaceText || [])]) { s0 = s0.split(from).join(to); s1 = s1.split(from).join(to); s2 = s2.split(from).join(to) }
  return { zip, header, s0, s1, s2 }
}

// ── 한글 파일 마감 손질 (PDF 는 따로 그리므로 건드리지 않는다) ──
//  · 별지 2 업무 칸을 업무별로 세로 병합하고 가운데 정렬  · 별지 2 는 새 쪽에서 시작해 한 쪽에 담는다
//  · 본문 끝의 중복 계좌 안내를 지워 한 줄짜리 쪽이 생기지 않게  · 조 제목만 쪽 끝에 남지 않게
function polishHwpx(header0: string, s0: string, s1: string) {
  let header = header0
  const grow = (list: 'charProperties' | 'paraProperties', items: string[]) => {
    if (!items.length) return
    header = header.replace('</hh:' + list + '>', items.join('') + '</hh:' + list + '>')
      .replace(new RegExp('(<hh:' + list + ' itemCnt=")(\\d+)'), (_m, a, n) => a + (Number(n) + items.length))
  }
  const cloner = (tag: 'charPr' | 'paraPr', list: 'charProperties' | 'paraProperties', change: (x: string) => string) => {
    const cache: Record<string, string> = {}
    return (id: string) => {
      if (cache[id]) return cache[id]
      const m = header.match(new RegExp('<hh:' + tag + ' id="' + id + '"[\\s\\S]*?</hh:' + tag + '>'))
      if (!m) return id
      const nid = String(Math.max(...[...header.matchAll(new RegExp('<hh:' + tag + ' id="(\\d+)"', 'g'))].map(x => +x[1])) + 1)
      grow(list, [change(m[0].replace('id="' + id + '"', 'id="' + nid + '"'))])
      cache[id] = nid
      return nid
    }
  }
  const keepNext = cloner('paraPr', 'paraProperties', x => x.replace(/keepWithNext="0"/, 'keepWithNext="1"'))
  const small = cloner('charPr', 'charProperties', x => x.replace(/height="(\d+)"/, (_m, h) => 'height="' + Math.min(Number(h), 850) + '"'))
  const setPara = (x: string, pp: (id: string) => string) => x.replace(/paraPrIDRef="(\d+)"/, (_m, id) => 'paraPrIDRef="' + pp(id) + '"')

  // 1) 본문: 끝의 계좌 안내 삭제, 조 제목은 다음 줄과 함께
  {
    const ps = paragraphs(s0)
    const last = [...ps].reverse().find(b => textOf(b.xml).trim())
    for (const b of [...ps].reverse()) {
      const t = textOf(b.xml).trim()
      if (b === last && /^※.*예금주/.test(t)) s0 = s0.slice(0, b.start) + s0.slice(b.end)
      else if (/^제\s*\d+\s*조\s*【/.test(t) && !b.xml.includes('<hp:tbl')) s0 = s0.slice(0, b.start) + setPara(b.xml, keepNext) + s0.slice(b.end)
    }
  }

  // 특약부터 서명란까지: 빈 줄을 줄이고(한 줄만 남김), 확인 문구~담당자 칸은 갈라지지 않게 묶는다
  {
    const ps = paragraphs(s0)
    const from = ps.findIndex(b => /^제\s*13\s*조/.test(textOf(b.xml).trim()))
    const sign = ps.findIndex(b => /별지 1\(업무범위 확인서\) 및 별지 2/.test(textOf(b.xml)))
    if (from >= 0) {
      const blank = (k: number) => !!ps[k] && !textOf(ps[k].xml).trim() && !ps[k].xml.includes('<hp:tbl') && !ps[k].xml.includes('<hp:secPr')
      for (let k = ps.length - 1; k > from; k--) {
        const b = ps[k]
        if (blank(k) && (blank(k - 1) || (sign >= 0 && k > sign))) s0 = s0.slice(0, b.start) + s0.slice(b.end)
        else if (sign >= 0 && k >= sign && k < ps.length - 1) s0 = s0.slice(0, b.start) + setPara(b.xml, keepNext) + s0.slice(b.end)
      }
    }
  }

  // 특약이 긴 계약(P라인 등)은 특약~서명란만 조금 작게 — 서명란이 혼자 다음 쪽으로 넘어가지 않게
  {
    const ps = paragraphs(s0)
    const from = ps.findIndex(b => /^제\s*13\s*조/.test(textOf(b.xml).trim()))
    const length = from < 0 ? 0 : ps.slice(from).reduce((a, b) => a + (b.xml.includes('<hp:tbl') ? 0 : textOf(b.xml).length), 0)
    if (length > 1150) {
      const tight = cloner('paraPr', 'paraProperties', x => x.replace(/(<hh:lineSpacing type="PERCENT" value=")\d+"/g, '$1130"'))
      for (let k = ps.length - 1; k >= from; k--) {
        const b = ps[k]
        if (b.xml.includes('<hp:tbl') || b.xml.includes('<hp:secPr')) continue
        s0 = s0.slice(0, b.start) + setPara(b.xml, tight).replace(/charPrIDRef="(\d+)"/g, (_m, id) => 'charPrIDRef="' + small(id) + '"') + s0.slice(b.end)
      }
    }
  }

  // 본문 전체에서 연달아 있는 빈 줄은 하나만 남긴다 (쪽에 여유를 만든다)
  {
    const ps = paragraphs(s0)
    const blank = (k: number) => !!ps[k] && !textOf(ps[k].xml).trim() && !ps[k].xml.includes('<hp:tbl') && !ps[k].xml.includes('<hp:secPr')
    for (let k = ps.length - 1; k > 0; k--) if (blank(k) && blank(k - 1)) s0 = s0.slice(0, ps[k].start) + s0.slice(ps[k].end)
  }

  // 2) 별지 2: 새 쪽에서 시작, 빈 줄 제거, 설명 글은 작게
  {
    const ps = paragraphs(s1)
    const at = ps.findIndex(b => /^\[별지 2\]/.test(textOf(b.xml).trim()))
    if (at >= 0) {
      for (let k = ps.length - 1; k >= at; k--) {
        const b = ps[k]
        let x = b.xml
        if (k === at) x = x.replace(/pageBreak="0"/, 'pageBreak="1"')
        else if (!x.includes('<hp:tbl') && !x.includes('<hp:secPr')) x = textOf(x).trim() ? x.replace(/charPrIDRef="(\d+)"/g, (_m, id) => 'charPrIDRef="' + small(id) + '"') : ''
        s1 = s1.slice(0, b.start) + x + s1.slice(b.end)
      }
    }
  }
  // 3) 별지 2 업무별 표: 업무 칸 세로 병합 + 모든 칸 가운데(세로) 정렬 + 낮은 줄 높이
  s1 = s1.replace(/<hp:tbl [^>]*rowCnt="40" colCnt="3"[\s\S]*?<\/hp:tbl>/, tbl => {
    const rowOf = (tc: string) => +tc.match(/rowAddr="(\d+)"/)![1]
    const colOf = (tc: string) => +tc.match(/colAddr="(\d+)"/)![1]
    const first = cells(tbl).filter(tc => colOf(tc) === 0)
    const starts = first.filter(tc => rowOf(tc) > 0 && textOf(tc).trim()).map(rowOf)
    const spanOf = new Map(starts.map((r, i) => [r, (starts[i + 1] ?? 40) - r]))
    const absorbed = new Set<number>()
    for (const [r, n] of spanOf) for (let k = r + 1; k < r + n; k++) absorbed.add(k)
    const ROW = 282
    return tbl.replace(/<hp:tc [\s\S]*?<\/hp:tc>/g, tc => {
      const r = rowOf(tc), c = colOf(tc)
      if (c === 0 && absorbed.has(r)) return ''
      const n = c === 0 ? spanOf.get(r) || 1 : 1
      let x = tc.replace(/vertAlign="\w+"/, 'vertAlign="CENTER"')
        .replace(/charPrIDRef="(\d+)"/g, (_m, id) => 'charPrIDRef="' + small(id) + '"')
        .replace(/(<hp:cellSz width="\d+" height=")\d+"/, '$1' + ROW * n + '"')
        .replace(/hasMargin="0"/, 'hasMargin="1"')
        .replace(/<hp:cellMargin [^>]*\/>/, '<hp:cellMargin left="510" right="510" top="60" bottom="60"/>')
      if (c === 0 && n > 1) x = x.replace(/rowSpan="\d+"/, 'rowSpan="' + n + '"').replace(/paraPrIDRef="\d+"/g, 'paraPrIDRef="21"')
      return x
    })
  })
  // 별지 쪽은 위 여백을 줄여 별지 2 가 한 쪽에 들어가게
  s1 = s1.replace(/<hp:margin header="\d+" footer="\d+"([^>]*?)top="\d+"/, '<hp:margin header="1800" footer="1800"$1top="2800"')
  return { header, s0: stripLayout(s0), s1: stripLayout(s1) }
}

// 계약서 뒤에 붙는 위임장의 내용 — 선금·잔금 계약에만
function poaOf(inp: ContractInput): PoaData {
  const co = inp.company || DEFAULT_COMPANY, B = !!inp.blank, c = inp.client
  return {
    co: { name: co.name, ceo: co.ceo, bizNo: co.bizNo, address: co.address, tel: co.tel },
    client: B ? {} : { company: c.company, ceo: c.ceo, bizNo: c.bizNo, address: c.address, corpNo: inp.poa?.corpNo, birth: inp.poa?.birth, phone: inp.poa?.phone },
    contractDate: B ? '' : inp.contractDate,
  }
}

// 편집 가능한 한글 파일(.hwpx)
export async function generateContract(inp: ContractInput): Promise<Buffer> {
  const prepared = await prepare(inp)
  const { zip, s2 } = prepared
  const polished = polishHwpx(prepared.header, prepared.s0, prepared.s1)
  const { s0, s1 } = polished
  const header = inp.type === 'v2' ? await appendPoaHwpx(zip, polished.header, s0, poaOf(inp)) : polished.header
  zip.file('Contents/header.xml', header)
  zip.file('Contents/section0.xml', s0)
  zip.file('Contents/section1.xml', s1)
  zip.file('Contents/section2.xml', s2)

  // 배경 이미지를 문서 안에 넣는다
  zip.file('BinData/image1.jpg', Buffer.from(bgImage, 'base64'))
  let hpf = await zip.file('Contents/content.hpf')!.async('string')
  hpf = hpf.replace(/<opf:item id="image1"[^>]*\/>/, '<opf:item id="image1" href="BinData/image1.jpg" media-type="image/jpg" isEmbeded="1"/>')
  hpf = hpf.replace(/<opf:title>[^<]*<\/opf:title>/, `<opf:title>${esc(`경영지도 및 자문 계약서_${inp.client.company}`)}</opf:title>`)
  zip.file('Contents/content.hpf', hpf)
  zip.remove('Preview/PrvImage.png')
  zip.file('Preview/PrvText.txt', `경영지도 및 자문 계약서\r\n${inp.client.company}`)

  // mimetype 은 반드시 첫 번째, 압축 없이
  const mime = await zip.file('mimetype')!.async('string')
  zip.remove('mimetype')
  const out = new JSZip()
  out.file('mimetype', mime, { compression: 'STORE' })
  for (const name of Object.keys(zip.files)) { const f = zip.files[name]; if (!f.dir) out.file(name, await f.async('nodebuffer'), { compression: 'DEFLATE' }) }
  return out.generateAsync({ type: 'nodebuffer' })
}

// 본문 편집용: 기본 서식의 문단 목록 (표 안의 글 제외, 빈 문단 제외)
export async function listBodyParagraphs(type: ContractType): Promise<string[]> {
  const zip = await JSZip.loadAsync(Buffer.from(type === 'fee' ? tplFee : tplNoFee, 'base64'))
  const out: string[] = []
  for (const n of ['section0', 'section1']) {
    const xml = await zip.file(`Contents/${n}.xml`)!.async('string')
    for (const b of paragraphs(xml)) { if (b.xml.includes('<hp:tbl')) continue; const t = textOf(b.xml).trim(); if (t.length > 1) out.push(t) }
  }
  return out
}

// 수정할 수 없는 PDF — 채워진 문서를 그대로 읽어 같은 내용·용지로 그린다
export async function generateContractPdf(inp: ContractInput): Promise<Buffer> {
  const { header, s0, s1, s2 } = await prepare(inp, true)
  const { renderPdf } = await import('./pdf')
  const bg = Buffer.from(bgImage, 'base64')
  const pdf = await renderPdf({ header, sections: [s0, s1, s2], bg })
  return inp.type === 'v2' ? appendPoaPdf(pdf, poaOf(inp), bg) : pdf
}
