// 위임장(1쪽) — 계약서 맨 뒤에 붙는다. 한글(.hwpx)은 새 구역으로, PDF 는 한 쪽을 덧붙인다.
// 계약서와 같은 용지·남색 표 머리·연파랑 항목칸. 업체 칸은 계약서 입력값·업체 카드 값으로 채운다.
import fs from 'fs'
import path from 'path'
import JSZip from 'jszip'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, PDFFont, PDFPage, rgb } from 'pdf-lib'

export interface PoaData {
  co: { name: string; ceo: string; bizNo: string; address: string; tel?: string }
  client: { company?: string; ceo?: string; bizNo?: string; corpNo?: string; birth?: string; phone?: string; address?: string }
  contractDate?: string
}

/** 주민등록번호에서 생년월일만 뽑는다 (뒷자리는 쓰지 않는다) */
export function birthFromResident(v: unknown): string {
  const d = String(v ?? '').replace(/[^0-9]/g, '')
  if (d.length < 6) return ''
  const mm = Number(d.slice(2, 4)), dd = Number(d.slice(4, 6))
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return ''
  const century = d.length >= 7 ? ('1256'.includes(d[6]) ? '19' : '3478'.includes(d[6]) ? '20' : '') : ''
  return `${century}${d.slice(0, 2)}. ${d.slice(2, 4)}. ${d.slice(4, 6)}.`
}

const ymd = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? `${v.slice(0, 4)}. ${Number(v.slice(5, 7))}. ${Number(v.slice(8, 10))}.` : '')

// ── 내용 (두 형식이 함께 쓴다) ──
type Kind = 'head' | 'label' | 'value' | 'center'
interface PCell { c: number; cs?: number; rs?: number; kind: Kind; text: string }
interface PRow { tall?: boolean; cells: PCell[] }

const ARTICLES: [string, string][] = [
  ['목적', '이 위임장은 "갑"의 정책자금, 신용보증, 기업 인증·확인 및 정부지원사업의 신청과 그 부수 업무를 "을"이 원활하게 수행할 수 있도록 위임의 범위와 한계, 당사자의 권리·의무를 명확히 정함을 목적으로 한다.'],
  ['대상 기관', '1. 정책자금 기관: 소상공인시장진흥공단, 중소벤처기업진흥공단 등  2. 보증 기관: 신용보증기금, 기술보증기금, 지역 신용보증재단 등  3. 인증·확인 및 지원사업 기관: 창업기업·벤처기업 확인, 이노비즈·메인비즈, 기업부설연구소 신고 기관 및 정부·지방자치단체 지원사업 주관기관  4. 제3조의 증명서류를 발급하는 행정기관, 국세·지방세 관서, 사회보험 기관 및 등기소'],
  ['위임 사항', '1. 신청 자격·요건의 검토를 위한 자료의 열람 및 확인  2. 신청서, 사업계획서 및 부속 서류의 작성 지원, 제출, 보정 및 보완  3. 사업자등록증명, 납세증명, 소득·매출 관련 증명, 4대보험 가입자명부, 등기사항증명서 등 신청에 필요한 증명서류의 발급 신청, 수령, 열람 및 제출  4. 접수 가능 일정의 확인, 접수 예약 및 접수 상태의 조회  5. 대상 기관 담당자와의 상담, 질의·회신, 현장조사·실태조사 일정의 조율 및 입회 지원  6. 추가 자료 요청과 보완 요구에 대한 응대, 심사 진행 상황의 확인  7. 대상 기관의 온라인 시스템을 이용한 신청 정보의 입력 및 조회  8. 심사 결과, 통지 및 후속 안내 사항의 수령과 "갑"에 대한 전달  9. 인증·확인 및 지원사업 선정 후 사후관리에 필요한 서류의 작성·제출 지원  ※ 신청·접수는 "갑"의 명의로 하며, 제출·접수·입력의 대행은 해당 기관이 대리를 허용하는 경우에 한하여 "갑"이 최종 확인한 서류로만 한다(원계약 제5조 제6항·제7항).'],
  ['제외·제한', '다음은 위임 범위에 포함되지 아니하며 "갑"이 직접 한다.  1. 대출·보증·협약 등 약정의 체결, 연대보증 및 담보의 설정  2. 대출금·지원금의 수령, 입금 계좌의 지정·변경 및 자금의 인출·이체  3. 채무의 부담, 권리의 포기·양도, 합의 등 "갑"의 재산상 지위를 변동시키는 행위  4. 법령 또는 대상 기관의 규정이 대표자 본인의 직접 신청·면담·서명·본인확인을 요구하는 절차  5. 공동인증서·금융인증서 등 전자서명수단의 보관 또는 해당 기관이 허용하지 아니하는 방법의 대리 사용(원계약 제5조 제4항 라목)'],
  ['수임인 의무', '1. "을"은 선량한 관리자의 주의로 위임 사무를 처리하고, 위임의 목적과 범위를 벗어나 행위하지 아니한다.  2. 사실과 다른 서류를 작성·제출하거나 대상 기관을 기망하는 행위를 하지 아니하며, 승인·선정 또는 한도를 보장하지 아니한다.  3. "갑"의 요청이 있거나 중요한 사항이 발생한 때에는 처리 경과를 지체 없이 알린다.  4. "갑"의 사전 동의 없이 위임 사무를 제3자에게 다시 위임하지 아니한다(소속 직원의 수행은 재위임으로 보지 아니한다).  5. "을"과 그 소속 직원은 업무상 알게 된 "갑"의 영업비밀·개인정보·신용정보를 누설하거나 목적 외로 이용하지 아니한다.'],
  ['협조·확인', '1. "갑"은 신청에 필요한 자료를 사실대로 제공하고, 제출 전 신청 내용을 확인한다.  2. "갑"이 제공한 자료가 사실과 다르거나 제공이 지연되어 생긴 결과에 대하여는 "갑"이 책임을 진다.  3. 대상 기관이 요구하는 경우 "갑"은 인감증명서(법인은 법인인감증명서, 발급일부터 3개월 이내) 또는 본인서명사실확인서를 제출한다.'],
  ['기간·철회', '1. 위임 기간은 이 위임장의 작성일부터 위임 사무가 종료되는 날까지로 하되, 원계약이 해지·종료되면 함께 종료한다.  2. "갑"은 언제든지 서면(전자문서 포함)으로 위임의 전부 또는 일부를 철회할 수 있고, 철회는 "을"에게 도달한 때부터 효력이 있다.  3. 위임이 종료되면 "을"은 "갑"의 서류와 정보를 반환하거나 파기한다. 다만 법령에 따라 보존해야 하는 것은 그러하지 아니하다.'],
  ['기타', '1. 개인정보·신용정보의 수집·이용·제공은 별도의 「개인정보 수집·이용에 관한 동의서」에 따른다.  2. 이 위임장에서 정하지 아니한 사항은 원계약과 민법 등 관계 법령에 따른다.'],
]

function content(d: PoaData) {
  const { co, client: c } = d
  const head = (col: number, text: string, cs = 1): PCell => ({ c: col, cs, kind: 'head', text })
  const label = (col: number, text: string, rs = 1): PCell => ({ c: col, rs, kind: 'label', text })
  const value = (col: number, text: string | undefined, cs = 1): PCell => ({ c: col, cs, kind: 'value', text: text || '' })
  const center = (col: number, text: string | undefined): PCell => ({ c: col, kind: 'center', text: text || '' })
  const date = ymd(d.contractDate) || '20      .      .      .'
  const intro = `위임인(이하 "갑")은 수임인 ${co.name}(이하 "을")과 체결한 「경영지도 및 자문 계약」(계약일: ${date})의 이행을 위하여, 아래와 같이 "을"에게 업무를 위임한다. 위임 사무는 "을"의 소속 직원이 수행한다.`
  const parties: PRow[] = [
    { cells: [head(0, '구  분'), head(1, '항  목'), head(2, '내  용', 3)] },
    { cells: [label(0, '위 임 인\n("갑")', 4), label(1, '상호(법인명)'), value(2, c.company), label(3, '대표자 성명'), value(4, c.ceo)] },
    { cells: [label(1, '사업자등록번호'), value(2, c.bizNo), label(3, '법인등록번호'), value(4, c.corpNo)] },
    { cells: [label(1, '대표자 생년월일'), value(2, c.birth), label(3, '연락처'), value(4, c.phone)] },
    { cells: [label(1, '사업장 소재지'), value(2, c.address, 3)] },
    { cells: [label(0, '수 임 인\n("을")', 3), label(1, '상호'), value(2, co.name), label(3, '대표자 성명'), value(4, co.ceo)] },
    { cells: [label(1, '사업자등록번호'), value(2, co.bizNo), label(3, '대표전화'), value(4, co.tel)] },
    { cells: [label(1, '사업장 소재지'), value(2, co.address, 3)] },
  ]
  const clauses: PRow[] = [
    { cells: [head(0, '조  항'), head(1, '위 임 내 용')] },
    ...ARTICLES.map(([name, text], i): PRow => ({ cells: [label(0, `제 ${i + 1} 조\n【${name}】`), value(1, text)] })),
  ]
  const closing = '"갑"은 위 내용을 충분히 설명받고 이해하였으며, 이에 위임한다.'
  const signDate = d.contractDate && /^\d{4}-/.test(d.contractDate) ? `${d.contractDate.slice(0, 4)} 년     ${Number(d.contractDate.slice(5, 7))} 월     ${Number(d.contractDate.slice(8, 10))} 일` : '20          년          월          일'
  const signs: PRow[] = [
    { cells: [head(0, '구  분'), head(1, '상  호'), head(2, '성  명'), head(3, '서명 또는 날인')] },
    { tall: true, cells: [label(0, '위임인 ("갑")'), center(1, c.company), center(2, c.ceo), center(3, '(인)')] },
    { tall: true, cells: [label(0, '수임인 ("을")'), center(1, co.name), center(2, co.ceo), center(3, '(인)')] },
  ]
  return { intro, parties, clauses, closing, signDate, signs }
}

const PARTY_COLS = [0.135, 0.15, 0.29, 0.14, 0.285]
const CLAUSE_COLS = [0.135, 0.865]
const SIGN_COLS = [0.135, 0.36, 0.28, 0.225]

// ───────────────────────── 한글(.hwpx) ─────────────────────────
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const PAGE = { left: 4300, right: 4300, top: 2800, bottom: 5900, hf: 300 }

/** 계약서 한글 파일(zip)에 위임장 구역을 덧붙인다. firstXml: 용지 설정(secPr)이 든 본문 첫 문단 */
export async function appendPoaHwpx(zip: JSZip, header0: string, firstXml: string, data: PoaData): Promise<string> {
  let header = header0
  const sec = firstXml.match(/<hp:secPr[\s\S]*?<\/hp:secPr>(\s*<hp:ctrl>(?:(?!<\/hp:ctrl>)[\s\S])*<\/hp:ctrl>)*/)
  const rootOpen = (await zip.file('Contents/section2.xml')!.async('string'))
  if (!sec) return header   // 용지 설정을 못 찾으면 계약서만 낸다
  const open = rootOpen.slice(0, rootOpen.indexOf('<hp:p '))

  const maxId = (tag: string) => Math.max(...[...header.matchAll(new RegExp('<hh:' + tag + ' id="(\\d+)"', 'g'))].map(m => +m[1]))
  const block = (tag: string, id: string) => header.match(new RegExp('<hh:' + tag + ' id="' + id + '"[\\s\\S]*?</hh:' + tag + '>'))![0]
  const add = (list: string, items: string[]) => {
    header = header.replace('</hh:' + list + '>', items.join('') + '</hh:' + list + '>')
      .replace(new RegExp('(<hh:' + list + ' itemCnt=")(\\d+)'), (_m, a, n) => a + (Number(n) + items.length))
  }
  // 본문 글꼴(첫 번째 조 본문)의 글자·문단 모양을 바탕으로 만든다
  const body = [...firstXml.matchAll(/<hp:run charPrIDRef="(\d+)"/g)]
  const sample = (await zip.file('Contents/section2.xml')!.async('string')).match(/<hp:p [^>]*paraPrIDRef="(\d+)"[^>]*>\s*<hp:run charPrIDRef="(\d+)"/)
  const baseChar = sample?.[2] || body[0]?.[1] || '0'
  const basePara = sample?.[1] || '0'

  let cid = maxId('charPr') + 1
  const chars: string[] = []
  const ch = (height: number, color: string, bold = false) => {
    const id = String(cid++)
    let x = block('charPr', baseChar).replace('id="' + baseChar + '"', 'id="' + id + '"').replace(/height="\d+"/, 'height="' + height + '"')
      .replace(/textColor="#[0-9A-Fa-f]{6}"/, 'textColor="' + color + '"').replace(/<hh:bold\/>/g, '')
    if (bold) x = x.replace('<hh:underline', '<hh:bold/><hh:underline')
    chars.push(x); return id
  }
  const C = { title: ch(2100, '#10203A', true), gold: ch(900, '#B8995A', true), head: ch(880, '#FFFFFF', true), label: ch(860, '#10203A', true), body: ch(830, '#1F242E'), strong: ch(930, '#10203A', true), sign: ch(930, '#1F242E'), tiny: ch(100, '#1F242E') }
  add('charProperties', chars)

  let pid = maxId('paraPr') + 1
  const paras: string[] = []
  const pr = (align: 'CENTER' | 'LEFT', spacing: number) => {
    const id = String(pid++)
    paras.push(block('paraPr', basePara).replace('id="' + basePara + '"', 'id="' + id + '"')
      .replace(/<hh:align horizontal="\w+"/, '<hh:align horizontal="' + align + '"')
      .replace(/(<hh:lineSpacing type=")\w+(" value=")\d+"/g, '$1PERCENT$2' + spacing + '"')
      .replace(/(<hc:(?:intent|left|right|prev|next) value=")-?\d+"/g, '$10"')
      .replace(/keepWithNext="1"/, 'keepWithNext="0"'))
    return id
  }
  const P = { center: pr('CENTER', 116), left: pr('LEFT', 132), gap: pr('CENTER', 70) }
  add('paraProperties', paras)

  let fid = maxId('borderFill')
  const fills: string[] = []
  const bf = (face: string | null, none = false) => {
    const id = String(++fid)
    const side = (n: string) => '<hh:' + n + 'Border type="' + (none ? 'NONE' : 'SOLID') + '" width="0.12 mm" color="#94A1B3"/>'
    fills.push('<hh:borderFill id="' + id + '" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>' +
      side('left') + side('right') + side('top') + side('bottom') + '<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>' +
      (face ? '<hc:fillBrush><hc:winBrush faceColor="' + face + '" hatchColor="#000000" alpha="0"/></hc:fillBrush>' : '') + '</hh:borderFill>')
    return id
  }
  const F = { plain: bf(null), head: bf('#10203A'), label: bf('#E8EDF7'), none: bf(null, true) }
  add('borderFills', fills)

  const para = (text: string, cp: string, pp: string) =>
    '<hp:p id="0" paraPrIDRef="' + pp + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="' + cp + '">' + (text ? '<hp:t>' + esc(text) + '</hp:t>' : '') + '</hp:run></hp:p>'
  const W = 59528 - PAGE.left - PAGE.right
  let tid = 1326400001
  const table = (rows: PRow[], ratios: number[]) => {
    const cols = ratios.map(r => Math.round(W * r)); cols[cols.length - 1] = W - cols.slice(0, -1).reduce((a, v) => a + v, 0)
    const h = (row: PRow) => (row.tall ? 2500 : 1700)
    const trs = rows.map((row, r) => '<hp:tr>' + row.cells.map(x => {
      const width = cols.slice(x.c, x.c + (x.cs || 1)).reduce((a, v) => a + v, 0)
      const style = x.kind === 'head' ? [C.head, P.center, F.head] : x.kind === 'label' ? [C.label, P.center, F.label] : x.kind === 'center' ? [C.sign, P.center, F.plain] : [C.body, P.left, F.plain]
      const ps = x.text.split('\n').map(l => para(l, style[0], style[1])).join('')
      return '<hp:tc name="" header="0" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="' + style[2] + '"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' + ps +
        '</hp:subList><hp:cellAddr colAddr="' + x.c + '" rowAddr="' + r + '"/><hp:cellSpan colSpan="' + (x.cs || 1) + '" rowSpan="' + (x.rs || 1) + '"/><hp:cellSz width="' + width + '" height="' + h(row) * (x.rs || 1) + '"/><hp:cellMargin left="470" right="470" top="170" bottom="170"/></hp:tc>'
    }).join('') + '</hp:tr>').join('')
    const tbl = '<hp:tbl id="' + (tid++) + '" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="' + rows.length + '" colCnt="' + cols.length + '" cellSpacing="0" borderFillIDRef="' + F.none + '" noAdjust="0"><hp:sz width="' + W + '" widthRelTo="ABSOLUTE" height="' + rows.reduce((a, r) => a + h(r), 0) + '" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="470" right="470" top="170" bottom="170"/>' + trs + '</hp:tbl>'
    return '<hp:p id="0" paraPrIDRef="' + P.center + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="' + C.tiny + '">' + tbl + '<hp:t/></hp:run></hp:p>'
  }
  const d = content(data)
  const gap = para(' ', C.body, P.gap)
  const secPr = sec[0].replace(/<hp:margin header="\d+" footer="\d+" gutter="0" left="\d+" right="\d+" top="\d+" bottom="\d+"\/>/,
    '<hp:margin header="' + PAGE.hf + '" footer="' + PAGE.hf + '" gutter="0" left="' + PAGE.left + '" right="' + PAGE.right + '" top="' + PAGE.top + '" bottom="' + PAGE.bottom + '"/>')
  const first = '<hp:p id="0" paraPrIDRef="' + P.center + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="' + C.tiny + '">' + secPr + '</hp:run></hp:p>'
  const xml = open + first +
    para('위    임    장', C.title, P.center) + para('━━━━━━', C.gold, P.gap) + gap +
    para(d.intro, C.body, P.left) + gap +
    table(d.parties, PARTY_COLS) + gap +
    table(d.clauses, CLAUSE_COLS) + gap +
    para(d.closing, C.strong, P.center) + gap + para(d.signDate, C.sign, P.center) + gap +
    table(d.signs, SIGN_COLS) + '</hs:sec>'
  zip.file('Contents/section3.xml', xml)

  let hpf = await zip.file('Contents/content.hpf')!.async('string')
  hpf = hpf.replace(/(<opf:item id="section2"[^>]*\/>)/, '$1<opf:item id="section3" href="Contents/section3.xml" media-type="application/xml"/>')
    .replace(/(<opf:itemref idref="section2"[^>]*\/>)/, '$1<opf:itemref idref="section3" linear="yes"/>')
  zip.file('Contents/content.hpf', hpf)
  const rdfFile = zip.file('META-INF/container.rdf')
  if (rdfFile) {
    const rdf = await rdfFile.async('string')
    zip.file('META-INF/container.rdf', rdf.replace('</rdf:RDF>', '<rdf:Description rdf:about=""><ns0:hasPart xmlns:ns0="http://www.hancom.co.kr/hwpml/2016/meta/pkg#" rdf:resource="Contents/section3.xml"/></rdf:Description><rdf:Description rdf:about="Contents/section3.xml"><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#SectionFile"/></rdf:Description></rdf:RDF>'))
  }
  return header.replace(/secCnt="\d+"/, 'secCnt="4"')
}

// ───────────────────────── PDF ─────────────────────────
const NAVY = rgb(0.063, 0.125, 0.227), GOLD = rgb(0.722, 0.6, 0.353), INK = rgb(0.12, 0.14, 0.18), WHITE = rgb(1, 1, 1)
const GRID = rgb(0.58, 0.63, 0.7), LABEL = rgb(0.91, 0.93, 0.97)

export async function appendPoaPdf(contract: Buffer, data: PoaData, bgJpg: Buffer): Promise<Buffer> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const d = content(data)
  const dir = path.join(process.cwd(), 'src', 'lib', 'contract', 'fonts')
  const all = [d.intro, d.closing, d.signDate, '위임장 ', ...[...d.parties, ...d.clauses, ...d.signs].flatMap(r => r.cells.map(c => c.text))].join('')
  const subsetFont = (await import('subset-font')).default
  const text = [...new Set([...all, ...' 0123456789.,()'])].join('')
  // 글자 폭은 글꼴의 advance 값으로 직접 계산하고 낱말 단위로 그린다 (계약서 본문과 같은 방식 — 띄어쓰기가 벌어지지 않게)
  const SPACE = 0.3
  const widths = new Map<PDFFont, (t: string, size: number) => number>()
  const load = async (file: string) => {
    const buf = Buffer.from(await subsetFont(fs.readFileSync(path.join(dir, file)), text, { targetFormat: 'truetype' }))
    const font = await doc.embedFont(buf, { subset: false })
    const f: any = (fontkit as any).create(buf)
    widths.set(font, (t, size) => [...t].reduce((a, ch) => a + (ch === ' ' ? SPACE : f.glyphForCodePoint(ch.codePointAt(0)).advanceWidth / f.unitsPerEm), 0) * size)
    return font
  }
  const reg = await load('NotoSerifKR-Regular.ttf'), bold = await load('NotoSerifKR-Bold.ttf')
  const tw = (t: string, font: PDFFont, size: number) => widths.get(font)!(t, size)
  const draw = (page: PDFPage, t: string, x: number, y: number, size: number, font: PDFFont, color: ReturnType<typeof rgb>) => {
    let cx = x
    for (const word of t.split(' ')) {
      if (word) page.drawText(word, { x: cx, y, size, font, color })
      cx += tw(word, font, size) + SPACE * size
    }
  }
  const bg = await doc.embedJpg(bgJpg)

  const W = 595.28, H = 841.89, left = 44, width = W - left * 2, bottom = 66
  const wrap = (t: string, font: PDFFont, size: number, w: number): string[] => {
    const out: string[] = []
    for (const part of t.split('\n')) {
      let line = ''
      for (const word of part.split(/( +)/)) {
        if (tw(line + word, font, size) <= w) { line += word; continue }
        if (line.trim()) { out.push(line.trimEnd()); line = '' }
        if (!word.trim()) continue
        for (const ch of word) { if (tw(line + ch, font, size) > w) { out.push(line); line = '' } line += ch }
      }
      out.push(line.trimEnd())
    }
    return out
  }

  // 한 쪽에 들어갈 때까지 글자를 조금씩 줄인다. page 가 없으면 높이만 잰다
  const layout = (size: number, page?: PDFPage): number => {
    let y = H - 40
    const center = (t: string, font: PDFFont, s: number, color = INK) => { if (page) draw(page, t, (W - tw(t, font, s)) / 2, y - s, s, font, color) }
    center('위     임     장', bold, 20, NAVY); y -= 30
    page?.drawLine({ start: { x: W / 2 - 30, y }, end: { x: W / 2 + 30, y }, thickness: 1.6, color: GOLD }); y -= 12
    const lead = size * 1.45
    for (const l of wrap(d.intro, reg, size, width)) { if (page) draw(page, l, left, y - size, size, reg, INK); y -= lead }
    y -= 6
    const table = (rows: PRow[], ratios: number[]) => {
      const colX = ratios.reduce<number[]>((a, r) => [...a, a[a.length - 1] + r * width], [left])
      const cellW = (c: PCell) => colX[c.c + (c.cs || 1)] - colX[c.c]
      const fontOf = (c: PCell) => (c.kind === 'head' || c.kind === 'label' ? bold : reg)
      const heights = rows.map(row => {
        const need = row.cells.filter(c => (c.rs || 1) === 1).map(c => wrap(c.text, fontOf(c), size, cellW(c) - 10).length * size * 1.4 + 6)
        return Math.max(row.tall ? 24 : 15.5, ...need)
      })
      let top = y
      rows.forEach((row, r) => {
        for (const c of row.cells) {
          const h = heights.slice(r, r + (c.rs || 1)).reduce((a, v) => a + v, 0)
          const x = colX[c.c], w = cellW(c)
          if (!page) continue
          const fill = c.kind === 'head' ? NAVY : c.kind === 'label' ? LABEL : undefined
          page.drawRectangle({ x, y: top - h, width: w, height: h, color: fill, borderColor: GRID, borderWidth: 0.5 })
          const font = fontOf(c), color = c.kind === 'head' ? WHITE : c.kind === 'label' ? NAVY : INK
          const lines = wrap(c.text, font, size, w - 10)
          let ty = top - (h - lines.length * size * 1.4) / 2
          for (const l of lines) {
            const tx = c.kind === 'value' ? x + 5 : x + (w - tw(l, font, size)) / 2
            draw(page, l, tx, ty - size * 1.08, size, font, color)
            ty -= size * 1.4
          }
        }
        top -= heights[r]
      })
      y = top
    }
    table(d.parties, PARTY_COLS); y -= 8
    table(d.clauses, CLAUSE_COLS); y -= 10
    center(d.closing, bold, size + 0.8, NAVY); y -= (size + 0.8) * 1.8
    center(d.signDate, reg, size + 0.8); y -= (size + 0.8) * 2
    table(d.signs, SIGN_COLS)
    return y
  }
  let size = 8.6
  while (size > 6.6 && layout(size) < bottom) size -= 0.2
  const page = doc.addPage([W, H])
  page.drawImage(bg, { x: 0, y: 0, width: W, height: H })
  layout(size, page)
  // 계약서 뒤에 이어 붙인다
  const out = await PDFDocument.load(contract)
  const [added] = await out.copyPages(await PDFDocument.load(await doc.save()), [0])
  out.addPage(added)
  return Buffer.from(await out.save())
}
