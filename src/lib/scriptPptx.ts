// 기관 스크립트 → 고칠 수 있는 PPT(A4 가로). 관리팀이 내려받아 고친 뒤 PDF 로 저장해 고객에게 보낸다.
// 문서 원본(JSON)은 주황이가 받은 PDF 안에 들어 있다(quote-web api/pdf.js 가 링크 주석으로 실음).
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
import PptxGenJS from 'pptxgenjs'
import sharp from 'sharp'
import { PDFDocument, PDFName, PDFDict } from 'pdf-lib'
import { HC_LOGO_B64 } from './scriptLogo'

// eslint-disable-next-line @typescript-eslint/no-require-imports
const kit: any = require('./dockitKit.js')
const K: any = kit.deck
const FONT = '맑은 고딕'
const mm = (v: number) => v / 25.4
const A = (v: any) => (Array.isArray(v) ? v : [])

/** PDF 안에 실린 문서 원본(JSON)을 꺼낸다. 없으면 null */
export async function docFromPdf(buf: Buffer): Promise<any | null> {
  const d = await PDFDocument.load(buf)
  for (const p of d.getPages()) {
    const an: any = p.node.Annots()
    if (!an) continue
    for (let i = 0; i < an.size(); i++) {
      const a: any = d.context.lookup(an.get(i), PDFDict)
      const act = a.get(PDFName.of('A'))
      if (!act) continue
      const u: any = (d.context.lookup(act, PDFDict) as any).get(PDFName.of('URI'))
      const t: string = u && u.decodeText ? u.decodeText() : ''
      if (t.startsWith('data:application/json;base64,')) return JSON.parse(Buffer.from(t.split(',')[1], 'base64').toString('utf8'))
    }
  }
  return null
}

const plain = (t: any) => String(t == null ? '' : t).replace(/\*\*(.+?)\*\*/g, '$1').replace(/==(.+?)==/g, '$1').replace(/~~(.+?)~~/g, '$1').replace(/<br>/g, '\n')
const unq = (t: any) => plain(t).trim().replace(/^["“']+|["”']+$/g, '')
function runs(t: any, o: any, hi?: string): any[] {
  const out: any[] = []
  String(t == null ? '' : t).replace(/<br>/g, '\n').split(/(\*\*.+?\*\*)/g).forEach(seg => {
    if (!seg) return
    const b = /^\*\*(.+)\*\*$/.exec(seg)
    out.push({ text: plain(b ? b[1] : seg), options: Object.assign({}, o, b ? { bold: true, color: hi || o.color } : {}) })
  })
  return out
}
// 글이 칸에 들어갈 글자 크기를 어림한다(한글 1칸, 영문·숫자 0.55칸)
function fitPt(texts: string[], wmm: number, hmm: number, max: number, min: number, gapMm = 1): number {
  for (let pt = max; pt >= min; pt -= 0.25) {
    const cw = pt * 0.3528 * 1.1, lh = pt * 0.3528 * 1.42
    let lines = 0
    for (const t of texts) for (const para of plain(t).split('\n')) {
      let w = 0, n = 1
      for (const ch of para) { const c = /[ -~]/.test(ch) ? (ch === ' ' ? 0.32 : 0.56) : 1; w += c * cw; if (w > wmm) { n++; w = c * cw } }
      lines += n
    }
    if (lines * lh + (texts.length - 1) * gapMm <= hmm) return pt
  }
  return min
}
async function svgPng(svg: string, width: number): Promise<string> {
  const buf = await sharp(Buffer.from(svg)).resize({ width }).png().toBuffer()
  return 'image/png;base64,' + buf.toString('base64')
}

type Th = { p: string; p2: string; dk: string; bg: string; bg2: string; acc: string; line: string }
const hex = (c: string) => c.replace('#', '').toUpperCase()

export async function buildScriptPptx(rawDoc: any): Promise<Buffer> {
  const d = K.arrangeScript(rawDoc)
  const kind: string = K.dkKind(d)
  const T: Th = K.DK_THEME[kind]
  const C = { p: hex(T.p), p2: hex(T.p2), dk: hex(T.dk), bg: hex(T.bg), bg2: hex(T.bg2), acc: hex(T.acc), line: hex(T.line) }
  const pres: any = new PptxGenJS()
  pres.defineLayout({ name: 'A4L', width: mm(297), height: mm(210) })
  pres.layout = 'A4L'
  pres.title = plain((d.cover || {}).title || d.docName || '기관 스크립트')
  pres.company = '헌드레드컨설팅'

  kit.noManager(d)
  const cover = d.cover || {}, br = d.brand || {}, back = d.back || {}
  const meta = (k: string) => (A(cover.meta).find((m: any) => new RegExp(k).test(m[0])) || [])[1] || ''
  const who = [meta('상호'), meta('대표')].filter(Boolean).join(' · ')
  const logoPng = 'image/png;base64,' + HC_LOGO_B64
  const artPng = await svgPng(K.dkArt(T, kind), 1500)
  const minis: string[] = []
  for (let i = 0; i < 4; i++) minis.push(await svgPng(K.dkMini(T, kind, i), 700))

  // ── 도구 ──
  const box = (s: any, x: number, y: number, w: number, h: number, fill: string, line?: string, r = 0) =>
    s.addShape(r ? pres.ShapeType.roundRect : pres.ShapeType.rect, { x: mm(x), y: mm(y), w: mm(w), h: mm(h), fill: { color: fill }, line: line ? { color: line, width: 0.75 } : { color: fill, width: 0 }, rectRadius: r ? mm(r) : undefined })
  const txt = (s: any, t: any, x: number, y: number, w: number, h: number, o: any = {}) =>
    s.addText(typeof t === 'string' ? runs(t, { fontFace: FONT, fontSize: o.fontSize || 9, color: o.color || '2C3752', bold: !!o.bold }, o.hi) : t,
      Object.assign({ x: mm(x), y: mm(y), w: mm(w), h: mm(h), fontFace: FONT, margin: 0, valign: 'top', lineSpacingMultiple: 1.12 }, o.opt || {}, { align: o.align || 'left', valign: o.valign || 'top' }))
  const frame = (no: string, title: string, sub: string, i: number) => {
    const s = pres.addSlide(); s.background = { color: C.bg }
    s.addShape(pres.ShapeType.ellipse, { x: mm(210), y: mm(-34), w: mm(90), h: mm(90), fill: { color: C.bg2 }, line: { color: C.bg2, width: 0 } })
    s.addImage({ data: minis[i % 4], x: mm(235), y: mm(4), w: mm(50), h: mm(50 * 60 / 160) })
    const tw = Math.max(40, plain(title).length * 5.4 + 22)
    box(s, 0, 9, 20, 15, C.dk); txt(s, no, 0, 9, 20, 15, { fontSize: 18, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' })
    box(s, 20, 9, tw, 15, C.p); txt(s, title, 26, 9, tw - 8, 15, { fontSize: 14, bold: true, color: 'FFFFFF', valign: 'middle' })
    if (sub) txt(s, sub, 12, 26, 240, 6, { fontSize: 9, bold: true, color: C.p })
    txt(s, '헌드레드컨설팅 · 대외비', 12, 201, 80, 5, { fontSize: 7.5, color: C.p })
    s.slideNumber = { x: mm(275), y: mm(200.5), w: mm(10), h: mm(5), fontFace: FONT, fontSize: 8, color: C.p, bold: true, align: 'right' }
    return s
  }
  const cardShell = (s: any, x: number, y: number, w: number, h: number, fill = 'FFFFFF', line = C.line) => box(s, x, y, w, h, fill, line, 3)
  const badge = (s: any, label: string, x: number, y: number, w: number, fill: string) => { box(s, x, y, w, 6.2, fill, undefined, 3); txt(s, label, x, y, w, 6.2, { fontSize: 8, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' }) }

  // ── 표지 ──
  { const s = pres.addSlide(); s.background = { color: C.bg }
    s.addShape(pres.ShapeType.ellipse, { x: mm(90), y: mm(-40), w: mm(230), h: mm(230), fill: { color: C.bg2 }, line: { color: C.bg2, width: 0 } })
    s.addImage({ data: artPng, x: mm(121), y: mm(30), w: mm(176), h: mm(132) })
    if (cover.kicker) txt(s, plain(cover.kicker), 16, 22, 130, 7, { fontSize: 11, bold: true, color: C.p })
    const title = String(cover.title || '').replace(/<br>/g, '\n').replace(/\n+/g, '\n')
    txt(s, runs(title, { fontFace: FONT, fontSize: 28, color: C.dk, bold: true }, C.p2), 16, 34, 150, 62, { opt: { lineSpacingMultiple: 1.05 } })
    if (cover.lead) { box(s, 16, 106, 1, 22, C.acc); txt(s, plain(cover.lead), 20, 106, 96, 24, { fontSize: 10.5, color: '33415F' }) }
    if (who) txt(s, who, 16, 140, 140, 8, { fontSize: 15, bold: true, color: C.dk })
    box(s, 16, 152, 44, 26, C.dk, undefined, 6); s.addImage({ data: logoPng, x: mm(22), y: mm(156), w: mm(32), h: mm(32 * 0.5) }) }

  // ── 읽기 전에 (공통 2장) ──
  { const s = frame('00', '방문 전에, 이 이야기부터 읽어 주세요', '읽고 들어가시는 것과, 그냥 가시는 것의 차이', 0)
    cardShell(s, 12, 33, 150, 36); txt(s, [{ text: '상담장에서 담당자가 살펴보는 것은 서류만이 아닙니다. ', options: { fontFace: FONT, fontSize: 9.5, color: '2C3752' } }, { text: '“이 대표님이 자기 사업을 얼마나 깊이 알고, 앞으로 어떻게 키워 가려 하는가”', options: { fontFace: FONT, fontSize: 9.5, bold: true, color: C.dk } }, { text: '를 함께 봅니다. 질문 순서는 기관마다, 담당자마다 다르고 때로는 짧게 묻고 넘어가기도 합니다. 그래서 질문을 기다리기보다, 대표님이 사업 이야기를 차분히 먼저 풀어 주실 수 있을 때 좋은 인상이 남습니다.', options: { fontFace: FONT, fontSize: 9.5, color: '2C3752' } }], 16, 36, 142, 30)
    cardShell(s, 12, 73, 150, 84); box(s, 12.4, 73.4, 149.2, 10, C.bg2); badge(s, '같은 사업장', 16, 75.2, 24, C.acc); txt(s, '다른 이야기', 42, 73.4, 60, 10, { fontSize: 10, bold: true, color: C.dk, valign: 'middle' })
    const cmp = (q: string, a: string, b: string, y: number) => { txt(s, q, 16, y, 140, 6, { fontSize: 10, bold: true, color: C.dk }); box(s, 16, y + 7, 66, 26, 'EEF0F5', undefined, 2.5); txt(s, [{ text: '짧게 답하신 경우\n', options: { fontFace: FONT, fontSize: 7.5, bold: true, color: '7B8499' } }, { text: a, options: { fontFace: FONT, fontSize: 9, color: '3C465E' } }], 19, y + 9, 60, 22); box(s, 86, y + 7, 72, 26, 'FFFFFF', C.line, 2.5); txt(s, [{ text: '사업을 풀어서 답하신 경우\n', options: { fontFace: FONT, fontSize: 7.5, bold: true, color: C.acc } }, { text: b, options: { fontFace: FONT, fontSize: 8.4, color: '2C3752' } }], 89, y + 9, 66, 22) }
    cmp('자금, 어디에 쓰실 계획인가요?', '“운영자금입니다.”', '“신제품 매입비로 쓰려고 합니다. 지금 매출이 이 정도 나오고 있어서, 매입을 늘리면 그만큼 더 판매할 수 있다고 봅니다.”', 86)
    cmp('어떤 사업을 하고 계세요?', '“그냥 도소매 합니다.”', '“인터넷 도소매로, 요즘 수요가 늘고 있는 제품을 판매합니다. 매출 추이는 이렇고, 이를 위해 이런 노력을 해 왔고, 지금은 직원도 더 뽑으려고 공고를 올려 두었습니다.”', 122)
    box(s, 12, 161, 150, 28, C.p, undefined, 3); txt(s, [{ text: '두 분 모두 같은 가게를 운영하십니다. 다만 나라 자금은 ', options: { fontFace: FONT, fontSize: 9.5, color: 'FFFFFF' } }, { text: '사업성과 성장 가능성을 보여 주신 만큼', options: { fontFace: FONT, fontSize: 9.5, bold: true, color: 'FFD58A' } }, { text: ' 차등해서 지급되기 때문에, 이야기를 어떻게 풀어내시느냐가 결과를 가릅니다.', options: { fontFace: FONT, fontSize: 9.5, color: 'FFFFFF' } }], 16, 164, 142, 22, { valign: 'middle' })
    const st = (n: number, t: string, r: string, y: number) => { cardShell(s, 167, y, 118, 38); box(s, 167.4, y + 0.4, 117.2, 9.5, C.bg2); badge(s, String(n), 170, y + 2, 7, C.p); txt(s, t, 180, y + 0.4, 100, 9.5, { fontSize: 9.5, bold: true, color: C.dk, valign: 'middle' }); txt(s, r, 171, y + 12, 110, 24, { fontSize: fitPt([r], 110, 24, 9, 7.5) }) }
    st(1, '외우지 않으셔도 됩니다', '문장을 그대로 외우실 필요는 없습니다. 질문마다 붙은 코치 메모에는 담당자가 그 질문으로 무엇을 확인하려는지 적어 두었습니다. 의도를 알고 나면 질문 순서가 바뀌어도 대표님의 말로 편안하게 답하실 수 있습니다.', 33)
    st(2, '먼저 상담 작전판 한 장만 보세요', '상담 작전판에 꼭 기억할 숫자와 상담의 흐름을 담았습니다. 시간이 넉넉하지 않으시면 이 장과 ★ 표시 질문만 보셔도 충분합니다.', 75)
    st(3, '두세 번 읽으시면 내 말이 됩니다', '처음에는 낯설어도 두세 번 읽다 보면, 대표님이 평소 하시던 이야기 위에 정리된 표현이 자연스럽게 얹힙니다. 떨리는 것은 누구나 마찬가지이고, 준비한 만큼 편안해집니다.', 117)
    st(4, '문서는 읽고 가시고, 상담장에는 대표님의 말로', '심사는 대표님 본인의 사업 의지를 보는 자리입니다. 그래서 이 문서는 미리 읽어 두시는 용도이고, 상담장에서는 대표님의 말씀으로 이야기하시는 것이 가장 좋습니다. 헌드레드컨설팅이 어떤 기준으로 일하는지는 다음 장에 정리했습니다.', 159) }

  { const s = frame('00', '안심하셔도 되는 이유, 이렇게 일합니다', '최근 소진공과 지역 신용보증재단은 ‘제3자 부당개입’ 관리를 강화하고 있습니다', 1)
    // 배너
    box(s, 12, 33, 96, 26, '1A1A1A'); for (let i = 0; i < 12; i++) box(s, 12 + i * 8, 33, 4, 2.4, 'FFC800'), box(s, 12 + i * 8, 56.6, 4, 2.4, 'FFC800')
    box(s, 14.4, 35.4, 91.2, 21.2, 'FFFFFF', undefined, 2); s.addShape(pres.ShapeType.triangle, { x: mm(38), y: mm(37), w: mm(7), h: mm(6), fill: { color: 'FFC800' }, line: { color: '222222', width: 1 } })
    txt(s, '정책자금 제3자 부당개입이 아닌 경우', 46, 36.5, 58, 7, { fontSize: 8, bold: true, color: '111111', valign: 'middle' })
    txt(s, ['- 단순 신청 대행', '- 플랫폼 내 정책자금 신청 단기 인력 구인 공고', '- 상호 계약에 의한 계약금, 수수료 지급', '- 컨설팅 업체 등의 단순 모객 연락'].join('\n'), 20, 44, 84, 12, { fontSize: 7.2, bold: true, color: '222222' })
    txt(s, '출처 : 소상공인시장진흥공단 홈페이지', 12, 60, 96, 4, { fontSize: 7, color: '6B7489', align: 'right' })
    // 표
    const hd = (t: string) => ({ text: t, options: { bold: true, fill: { color: 'E7EAF0' }, align: 'center', fontFace: FONT, fontSize: 7, color: '222222' } })
    const cell = (t: string, o: any = {}) => ({ text: t, options: Object.assign({ fontFace: FONT, fontSize: 6.6, color: '222222', valign: 'middle' }, o) })
    const sa = '형법 제347조에 의한 사기에 해당'
    const item = (n: string, t: string, l: string) => cell(n + ' ' + t + '\n- ' + l)
    const rows: any[] = [[hd('구분'), hd(''), hd('내용')],
      [cell('정의', { align: 'center' }), cell('', {}), cell('정책자금 신청업체에 재직하지 아니하면서 정책자금 신청·대출과정에서 사업자의 피해를 유발하고 정책목적을 훼손하는 행위')],
      [cell('유형', { align: 'center', rowspan: 6 }), cell('피해 유발 행위', { align: 'center' }), item('①', '(계약 불이행) 성공 조건부 계약을 체결하고, 수수료를 선지급 받은 후 대출 실패 시 선지급금 반환청구에 응하지 않는 경우', sa)],
      [cell('정책 목적 훼손', { align: 'center', rowspan: 5 }), item('②', '(대출심사 허위 대응) 재무제표 분석, 사업계획 과대포장 등 허위로 신청서류를 작성해주고 수수료를 요구하는 경우', sa)],
      [item('③', '(허위 대출약속) 지원자격이 안되는 기업(요건미흡 등)을 대상으로 정책자금을 받아주겠다며 대가를 요구하는 경우', sa)],
      [item('④', '(부정청탁) 정부기관, 공공기관 직원 등과의 인적 네트워크를 통해 정책자금 지원이 가능하도록 하겠다고 약속하고, 착수금 등을 요구하는 경우', sa + ', 청탁금지법 제5조에 의한 부정청탁의 금지 위반')],
      [item('⑤', '(정부기관 등 사칭) 제3자가 정부 공무원이나 공공기관 직원의 명함을 임의로 사용하거나 허위로 정책자금 관련 기관 직원을 사칭하는 경우', sa + ', 형법 제118조에 의한 공무원자격사칭에 해당')],
      [item('⑥', '(부당 보험영업 행위) 보험계약 모집 시 보험계약자에게 정책자금 신청 등을 대행해 주거나, 대행을 약속하고 보험을 모집하는 경우', '보험업법 제98조에 의한 특별이익의 제공 금지 위반')]]
    // 병합 표는 PPT 호환이 까다로워 단순 3열 표로 풀어 쓴다
    const flat: any[] = [[hd('구분'), hd('내용')],
      [cell('정의', { align: 'center' }), cell('정책자금 신청업체에 재직하지 아니하면서 정책자금 신청·대출과정에서 사업자의 피해를 유발하고 정책목적을 훼손하는 행위')]]
    rows.slice(2).forEach((r, i) => { const last = r[r.length - 1]; flat.push([cell(i === 0 ? '유형 · 피해 유발 행위' : '유형 · 정책목적 훼손', { align: 'center', fontSize: 6.4 }), last]) })
    s.addTable(flat, { x: mm(12), y: mm(65), w: mm(180), colW: [mm(26), mm(154)], border: { type: 'solid', pt: 0.5, color: 'CFD4DC' }, fill: { color: 'FFFFFF' } })
    txt(s, '출처 : 소상공인시장진흥공단 홈페이지', 12, 140, 180, 4, { fontSize: 7, color: '6B7489', align: 'right' })
    // 답변 6 + 카드 2
    box(s, 198, 33, 86, 7, C.acc, undefined, 3.5); txt(s, '위 여섯 가지에, 헌드레드컨설팅은 이렇게 답합니다', 198, 33, 86, 7, { fontSize: 9, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' })
    const ans: [string, string][] = [['비용은 계약서의 기준대로 정산합니다', '계약 불이행·해지 시에는 정산 기준에 따라 반환 청구에 성실히 임합니다.'], ['허위사실로 신청서를 작성하지 않습니다', '재무·사업계획은 대표님의 실제 자료와 사실로 정리합니다.'], ['요건이 안 되는 업체를 받아 주겠다며 대가를 요구하지 않습니다', '지원 자격이 되는지 먼저 살피고, 되는 범위에서만 안내합니다.'], ['인적 네트워크로 가능하다고 약속하지 않습니다', '개인적 연결로 승인을 약속하는 일은 없습니다.'], ['공무원사칭을 하지 않습니다', '기관과의 연락과 상담은 대표님 본인 명의로 이루어집니다.'], ['보험 가입을 요구하거나 끼워 팔지 않습니다', '정책자금 상담과 무관한 상품 가입을 권하지 않습니다.']]
    ans.forEach((a, i) => { const x = 198 + (i % 2) * 43.6, y = 43 + Math.floor(i / 2) * 31; cardShell(s, x, y, 42.4, 29); badge(s, String(i + 1), x + 2, y + 2, 6, C.p); txt(s, a[0], x + 9.5, y + 1.6, 31, 10, { fontSize: fitPt([a[0]], 31, 10, 8, 6.6), bold: true, color: C.dk }); txt(s, a[1], x + 2.4, y + 13, 38, 14, { fontSize: fitPt([a[1]], 38, 14, 7.6, 6.4), color: '4A5878' }) })
    const two = (n: string, t: string, b: string, y: number, h: number) => { box(s, 198, y, 86, h, C.p, undefined, 3); box(s, 198, y, 86, 9, C.dk, undefined, 3); badge(s, n, 201, y + 1.4, 8, C.acc); txt(s, t, 211, y, 70, 9, { fontSize: 8.6, bold: true, color: 'FFFFFF', valign: 'middle' }); txt(s, b, 202, y + 11, 78, h - 12, { fontSize: fitPt([b], 78, h - 12, 8, 6.6), color: 'E9EEFC' }) }
    two('01', '정식 사업자등록을 갖춘 경영자문 컨설팅', '대표님과의 상호 동의에 따라 계약을 체결하고, 법령과 지침을 지키는 범위 안에서만 자문과 행정 지원 업무를 수행합니다.', 137, 26)
    two('02', '신청과 결정의 주체는 대표님입니다', '컨설팅을 받는 것 자체는 문제가 되지 않습니다. 다만 심사에서는 신청과 결정의 주체가 대표자 본인인지를 중요하게 봅니다. 대표님이 직접 판단하고 준비해 신청하셨다는 점이 상담에서 분명히 드러나야 합니다.', 166, 30) }

  // ── 구성 파악 ──
  const secs: any[] = A(d.sections).concat(d.closing ? [d.closing] : [])
  const bare = K.bare, PB_TALK = K.PB_TALK, PB_ATTACK = K.PB_ATTACK
  // ── 상담 작전판 ──
  { const talk = secs.find(x => PB_TALK.test(String(x.title || '')))
    const all = secs.reduce((a: any[], x: any) => a.concat(A(x.blocks)), [])
    let route: any[] = A(talk && talk.blocks).filter((b: any) => b.t === 'qa' && A(b.items).length).map((b: any) => { const q = A(b.items).find((x: any) => x.star && x.short) || A(b.items).find((x: any) => x.short) || {}; return { title: bare(b.title) || '질문 답변', line: unq(q.short) } })
    if (route.length < 2) route = secs.map(x => ({ title: bare(x.title), line: x.sub || '' }))
    route = route.slice(0, 6)
    let no: string[] = all.filter((b: any) => b.t === 'dont').reduce((a: string[], b: any) => a.concat(A(b.items)), [])
    all.filter((b: any) => b.t === 'check').forEach((b: any) => A(b.cols).forEach((col: any) => { if (/하지|금지/.test(col.title || '')) no = no.concat(A(col.items)) }))
    if (!no.length) all.filter((b: any) => b.t === 'callout' && b.kind === 'warn').forEach((b: any) => { no = no.concat(A(b.items).length ? A(b.items) : [b.text].filter(Boolean)) })
    let kit2: string[] = []
    all.filter((b: any) => b.t === 'table' && /서류|준비/.test(String(b.cap || '') + A(b.head).join(''))).forEach((b: any) => A(b.rows).forEach((r: any) => { const row = A(r.c || r); kit2.push(row[row.length > 1 && String(row[0]).length < 7 ? 1 : 0]) }))
    if (!kit2.length) all.filter((b: any) => b.t === 'check').forEach((b: any) => A(b.cols).forEach((col: any) => { if (!/하지|금지/.test(col.title || '')) kit2 = kit2.concat(A(col.items)) }))
    const m = A(cover.meta).find((x: any) => /준비/.test(x[0])); if (!kit2.length && m) kit2 = [m[1]]
    const nums = A(cover.stats).filter((x: any) => x && x.value).slice(0, 4)
    const s = frame('★', '상담 작전판', '들어가기 직전에는 이 한 장만 보세요. ★ 표시 질문이 가장 중요합니다.', 2)
    const nw = (273 - (nums.length - 1) * 4) / Math.max(1, nums.length)
    nums.forEach((n: any, i: number) => { const x = 12 + i * (nw + 4); box(s, x, 34, nw, 26, C.p, undefined, 3); txt(s, plain(n.label), x + 4, 36, nw - 8, 5, { fontSize: 8, bold: true, color: 'CFE0FF' }); txt(s, plain(n.value), x + 4, 41, nw - 8, 10, { fontSize: fitPt([plain(n.value)], nw - 8, 10, 16, 10), bold: true, color: 'FFFFFF' }); if (n.sub) txt(s, plain(n.sub), x + 4, 52, nw - 8, 6, { fontSize: 7.5, color: 'CFE0FF' }) })
    box(s, 12, 66, 66, 7, C.acc, undefined, 3.5); txt(s, '상담은 이 순서로 흘러갑니다', 12, 66, 66, 7, { fontSize: 9, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' })
    const rw = (273 - (route.length - 1) * 5) / Math.max(1, route.length)
    route.forEach((r: any, i: number) => { const x = 12 + i * (rw + 5); cardShell(s, x, 76, rw, 52); txt(s, String(i + 1), x + 3, 77.5, 10, 8, { fontSize: 16, bold: true, color: C.acc }); txt(s, r.title, x + 3, 87, rw - 6, 11, { fontSize: fitPt([r.title], rw - 6, 11, 9, 7), bold: true, color: C.dk }); box(s, x + 3, 99, rw - 6, 26, 'FFF0C9', undefined, 1.5); txt(s, r.line, x + 4.4, 100, rw - 8.8, 24, { fontSize: fitPt([r.line], rw - 8.8, 24, 8.4, 6.6), color: '33415F' }); if (i < route.length - 1) s.addShape(pres.ShapeType.triangle, { x: mm(x + rw + 0.8), y: mm(99), w: mm(3.4), h: mm(4.4), rotate: 90, fill: { color: C.acc }, line: { color: C.acc, width: 0 } }) })
    const panel = (x: number, w: number, title: string, items: string[], warn: boolean) => { cardShell(s, x, 136, w, 56); box(s, x + 0.4, 136.4, w - 0.8, 10, warn ? 'FBE8E3' : C.bg2); badge(s, warn ? '하지 마세요' : '준비', x + 3, 138.4, 19, warn ? 'A8402F' : C.p); txt(s, title, x + 25, 136.4, w - 28, 10, { fontSize: 9.5, bold: true, color: warn ? '8F2F20' : C.dk, valign: 'middle' }); const arr = items.slice(0, 6).map(x2 => '• ' + plain(x2)); txt(s, arr.join('\n'), x + 4, 149, w - 8, 41, { fontSize: fitPt(arr, w - 8, 41, 9, 6.6, 1.2), color: '2C3752', opt: { paraSpaceAfter: 2 } }) }
    if (no.length) panel(12, 134, '이 말은 하지 마세요', no, true)
    if (kit2.filter(Boolean).length) panel(151, 134, '가방에 챙길 것', kit2.filter(Boolean), false) }

  // ── 목차 ──
  { const s = frame('목차', '이 문서의 구성', '왼쪽 위에서부터 차례로 읽으시면 됩니다', 3)
    secs.forEach((x: any, i: number) => { const cx = 12 + (i % 2) * 77, cy = 36 + Math.floor(i / 2) * 22; cardShell(s, cx, cy, 73, 19); s.addShape(pres.ShapeType.ellipse, { x: mm(cx + 3), y: mm(cy + 4.5), w: mm(10), h: mm(10), fill: { color: C.p }, line: { color: C.p, width: 0 } }); txt(s, String(i + 1), cx + 3, cy + 4.5, 10, 10, { fontSize: 12, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' }); txt(s, bare(x.title), cx + 16, cy + 2.4, 54, 7, { fontSize: 9.5, bold: true, color: C.dk }); if (x.sub) txt(s, plain(x.sub), cx + 16, cy + 9.4, 54, 8, { fontSize: 7.4, color: '4A5878' }) })
    s.addImage({ data: artPng, x: mm(150), y: mm(62), w: mm(145), h: mm(108.75) }) }

  // ── 본문 칸 만들기 ──
  const sayLabel = K.sayLabel, sentences = K.sentences, pad = K.pad
  const st = { q: 0, ch: 0, hit: false }
  type Cell = any
  const pieces = (b: any): Cell[] => {
    switch (b.t) {
      case 'h3': return [{ chip: plain(b.text) }]
      case 'p': return [{ t: 'card', title: '안내', paras: [plain(b.text)] }]
      case 'say': return [{ t: 'card', title: '말씀 ' + pad(b.n) + ' · ' + sayLabel(String(b.text), b.n - 1), paras: sentences(b.text).map(plain) }]
      case 'callout': { const label = ({ warn: '하지 마세요', must: '꼭 지키기', key: '꼭 기억', check: '확인', info: '참고' } as any)[b.kind] || '현장 요령'; const cls = b.kind === 'warn' || b.kind === 'must' ? 'warn' : b.kind === 'key' ? 'key' : ''; return [{ t: 'card', cls, wide: true, title: label + (b.title ? ' · ' + plain(b.title) : ''), paras: [b.text ? plain(b.text) : ''].filter(Boolean), bullets: A(b.items).map(plain) }] }
      case 'cards': return A(b.items).map((c: any, i: number) => ({ t: 'card', num: String(i + 1), title: plain(c.title), tag: c.tag || '핵심', paras: [c.text ? plain(c.text) : ''].filter(Boolean), bullets: A(c.items).map(plain) }))
      case 'steps': case 'flow': case 'timeline': return [{ t: 'proc', wide: true, items: A(b.items).map((x: any) => ({ title: plain((b.t === 'timeline' && x.when ? x.when + ' · ' : '') + (x.title || x)), text: x.text ? plain(x.text) : '' })) }]
      case 'qa': return A(b.items).map((q: any, i: number) => ({ t: 'q', hit: st.hit, n: ++st.q, q: plain(q.q), star: !!q.star, memo: q.note && q.note.text ? { label: (q.note.kind === 'warn' || q.note.kind === 'must') ? '꼭 지키기' : '코치 메모', warn: q.note.kind === 'warn' || q.note.kind === 'must', text: plain(q.note.text) } : null, one: q.short ? { label: st.hit ? '이렇게 받으세요' : (q.ans || '대표님'), text: unq(q.short) } : null, paras: A(q.a).map(plain), chapter: i === 0 && b.title ? (st.hit ? '' : '장면 ' + (++st.ch) + ' · ') + plain(bare(b.title)) : '' }))
      case 'table': return [{ t: 'table', wide: true, tall: A(b.rows).length > 5, cap: b.cap, head: A(b.head).map(plain), rows: A(b.rows).map((r: any) => A(r.c || r).map(plain)) }]
      case 'kpis': return [{ t: 'table', wide: true, rows: A(b.items).map((k: any) => [plain(k.label), plain(k.value), plain(k.sub || '')]), head: [] }]
      case 'bars': case 'cols': return [{ t: 'table', wide: true, cap: b.title, rows: A(b.items).map((k: any) => [plain(k.label), plain(k.text != null ? k.text : k.value)]), head: [] }]
      case 'check': return A(b.cols).map((c: any) => ({ t: 'card', cls: /하지|금지/.test(c.title || '') ? 'warn' : '', title: plain(c.title), bullets: A(c.items).map(plain) }))
      case 'dont': return [{ t: 'card', cls: 'warn', title: plain(b.title || '절대 하지 말 것'), bullets: A(b.items).map(plain) }]
      case 'list': return [{ t: 'card', title: '체크', bullets: A(b.items).map(plain) }]
      case 'dark': return [{ t: 'card', cls: 'key', wide: true, title: plain([b.label, b.big].filter(Boolean).join(' · ') || '핵심'), paras: [b.text ? plain(b.text) : ''].filter(Boolean), bullets: A(b.items).map((x: any) => x.k + ' : ' + x.v) }]
      case 'summary': return [{ t: 'card', cls: 'key', wide: true, title: plain(b.text), paras: [b.sub ? plain(b.sub) : ''].filter(Boolean) }]
      case 'quote': return [{ t: 'card', title: b.label || '한마디', paras: [plain(b.text)] }]
      default: return []
    }
  }
  // 한 칸 그리기
  const drawCell = (s: any, c: Cell, x: number, y: number, w: number, h: number) => {
    if (c.t === 'q') {
      const hit = c.hit
      cardShell(s, x, y, w, h)
      box(s, x + 0.3, y + 0.3, w - 0.6, 5.1, C.p); txt(s, c.chapter || (hit ? '거절 대응' : '질문과 답변'), x + 3.2, y + 0.3, w - 6, 5.1, { fontSize: 7.4, bold: true, color: 'FFFFFF', valign: 'middle' })
      const hy = y + 5.4
      box(s, x + 0.3, hy, w - 0.6, 12.6, hit ? 'FBE8E3' : C.bg2)
      badge(s, hit ? '반론' : 'Q' + pad(c.n), x + 3.2, hy + 3.2, 10.5, hit ? 'A8402F' : C.p)
      txt(s, c.q, x + 15.5, hy, w - 15.5 - (c.star ? 9 : 4), 12.6, { fontSize: fitPt([c.q], w - 15.5 - (c.star ? 9 : 4), 11.4, 10, 7.6), bold: true, color: hit ? '8F2F20' : C.dk, valign: 'middle' })
      if (c.star) txt(s, '★', x + w - 9, hy, 6, 12.6, { fontSize: 12, bold: true, color: C.acc, valign: 'middle', align: 'center' })
      let cy = hy + 12.6 + 1.4
      if (c.memo) { box(s, x + 3.2, cy, w - 6.4, 9.6, c.memo.warn ? 'FBE8E3' : C.bg, undefined, 2); const body = '  ' + c.memo.text; txt(s, [{ text: c.memo.label, options: { fontFace: FONT, fontSize: fitPt([c.memo.label + body], w - 10.4, 8.6, 8, 6.4), bold: true, color: c.memo.warn ? 'A8402F' : C.p } }, { text: body, options: { fontFace: FONT, fontSize: fitPt([c.memo.label + body], w - 10.4, 8.6, 8, 6.4), color: '3D4C6C' } }], x + 5.2, cy, w - 10.4, 9.6, { valign: 'middle' }) }
      cy += 11
      if (c.one) { box(s, x + 3.2, cy, w - 6.4, 15.1, 'FFF3E1', undefined, 1.6); box(s, x + 3.2, cy, 0.9, 15.1, C.acc); txt(s, c.one.label, x + 6, cy + 0.8, 40, 3.4, { fontSize: 6.4, bold: true, color: 'C98A3C' }); txt(s, c.one.text, x + 6, cy + 4.2, w - 12.6, 10.4, { fontSize: fitPt([c.one.text], w - 12.6, 10.4, 9.6, 7), bold: true, color: 'B85A00', valign: 'middle' }) }
      cy += 16.5 + 0.8
      const bh = y + h - cy - 2
      if (c.paras.length && bh > 4) { const pt = fitPt(c.paras, w - 8, bh, 8.8, 6.2, 1.2); txt(s, c.paras.join('\n'), x + 4, cy, w - 8, bh, { fontSize: pt, color: '2C3752', opt: { paraSpaceAfter: 3 } }) }
      return
    }
    if (c.t === 'proc') {
      cardShell(s, x, y, w, h); box(s, x + 0.3, y + 0.3, w - 0.6, 10.5, C.bg2); badge(s, '순서', x + 3.2, y + 2.4, 10.5, C.p); txt(s, '진행 순서', x + 16, y + 0.3, 60, 10.5, { fontSize: 9.6, bold: true, color: C.dk, valign: 'middle' })
      const n = Math.max(1, c.items.length), iw = (w - 8 - (n - 1) * 5) / n
      c.items.forEach((it: any, i: number) => { const ix = x + 4 + i * (iw + 5); box(s, ix, y + 14, iw, h - 18, C.bg, undefined, 2.4); s.addShape(pres.ShapeType.ellipse, { x: mm(ix + 2), y: mm(y + 16), w: mm(6), h: mm(6), fill: { color: C.p }, line: { color: C.p, width: 0 } }); txt(s, String(i + 1), ix + 2, y + 16, 6, 6, { fontSize: 8.6, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' }); txt(s, it.title, ix + 2, y + 23, iw - 4, 12, { fontSize: fitPt([it.title], iw - 4, 12, 9.4, 7), bold: true, color: C.dk }); if (it.text) txt(s, it.text, ix + 2, y + 36, iw - 4, h - 42, { fontSize: fitPt([it.text], iw - 4, h - 42, 8.2, 6.2), color: '4A5878' }); if (i < n - 1) s.addShape(pres.ShapeType.triangle, { x: mm(ix + iw + 0.6), y: mm(y + h / 2 - 1), w: mm(3.4), h: mm(4.4), rotate: 90, fill: { color: C.acc }, line: { color: C.acc, width: 0 } }) })
      return
    }
    if (c.t === 'table') {
      cardShell(s, x, y, w, h)
      const rows: any[] = []
      if (A(c.head).length) rows.push(c.head.map((t: string) => ({ text: t, options: { bold: true, fill: { color: C.bg2 }, fontFace: FONT, fontSize: 8.5, color: C.dk } })))
      c.rows.forEach((r: string[]) => rows.push(r.map(t => ({ text: t, options: { fontFace: FONT, fontSize: 8.6, color: '2C3752', valign: 'middle' } }))))
      if (c.cap) txt(s, plain(c.cap), x + 4, y + 2, w - 8, 6, { fontSize: 9.6, bold: true, color: C.dk })
      if (rows.length) s.addTable(rows, { x: mm(x + 4), y: mm(y + (c.cap ? 10 : 3)), w: mm(w - 8), border: { type: 'solid', pt: 0.5, color: C.line } })
      return
    }
    // 일반 카드
    const key = c.cls === 'key', warn = c.cls === 'warn'
    cardShell(s, x, y, w, h, key ? C.p : 'FFFFFF', key ? C.p : C.line)
    box(s, x + 0.3, y + 0.3, w - 0.6, 10.2, key ? C.dk : warn ? 'FBE8E3' : C.bg2)
    if (c.num) badge(s, c.num, x + 3.2, y + 2.2, 6.4, C.p); else badge(s, key ? '핵심' : warn ? '주의' : '안내', x + 3.2, y + 2.2, 10.5, warn ? 'A8402F' : key ? C.acc : C.p)
    const off = c.num ? 11 : 15.5
    txt(s, c.title, x + off, y + 0.3, w - off - 4, 10.2, { fontSize: fitPt([c.title], w - off - 4, 9.4, 9.8, 7.4), bold: true, color: key ? 'FFFFFF' : warn ? '8F2F20' : C.dk, valign: 'middle' })
    const body: string[] = []
    if (c.tag) body.push('[' + c.tag + ']')
    A(c.paras).forEach((p: string) => body.push(p)); A(c.bullets).forEach((p: string) => body.push('• ' + p))
    const bh = h - 13
    if (body.length) txt(s, body.join('\n'), x + 4, y + 12, w - 8, bh, { fontSize: fitPt(body, w - 8, bh, 9, 6.2, 1.2), color: key ? 'E9EEFC' : '2C3752', opt: { paraSpaceAfter: 3 } })
  }
  // 칸 높이를 글 길이로 어림한다 → 짧은 칸은 낮게, 긴 칸은 높게. 한 장에 들어갈 만큼만 담고 남는 높이는 위·사이·아래에 똑같이 나눈다
  const lineN = (t: string, wmm: number, pt: number) => Math.max(1, Math.ceil(plain(t).length * pt * 0.3528 * 1.1 / wmm))
  const estH = (c: Cell): number => {
    const w = (c.wide || c.tall ? 273 : 134.25) - 8
    if (c.t === 'q') return 5.4 + 12.6 + (c.memo ? 11 : 2) + (c.one ? 16.5 : 2) + (c.paras.length ? c.paras.reduce((a: number, p: string) => a + lineN(p, w, 8.8) * 4.4, 0) + 6 : 2) + 3
    if (c.t === 'proc') return 70
    if (c.t === 'table') return Math.min(160, 14 + (c.cap ? 8 : 0) + A(c.rows).length * 8)
    return 13 + (c.tag ? 5 : 0) + A(c.paras).reduce((a: number, p: string) => a + lineN(p, w, 9) * 4.6 + 1, 0) + A(c.bullets).reduce((a: number, p: string) => a + lineN('• ' + p, w, 9) * 4.6, 0) + 3
  }
  const toRows = (list: Cell[]) => {
    const rows: { cells: Cell[]; h: number }[] = []
    for (let i = 0; i < list.length;) { const p = list[i], q = list[i + 1]; if (!p.wide && !p.tall && q && !q.wide && !q.tall) { rows.push({ cells: [p, q], h: Math.max(estH(p), estH(q)) }); i += 2 } else { rows.push({ cells: [p], h: estH(p) }); i++ } }
    return rows.map(r => ({ cells: r.cells, h: Math.max(28, Math.min(r.cells[0].t === 'table' ? 160 : 80, r.h)) }))
  }
  const drawRows = (s: any, rows: { cells: Cell[]; h: number }[]) => {
    const GAP = 4.5, AREA = 163.4
    const sum = rows.reduce((a, r) => a + r.h, 0)
    let extra = Math.max(0, AREA - sum - (rows.length + 1) * 3.5)
    // 높이가 남으면 칸을 조금씩 키운다(최대 80mm), 그래도 남으면 간격으로 나눈다
    const hs = rows.map(r => r.h)
    for (let k = 0; k < 4 && extra > 0.5; k++) { const room = hs.map((h, i) => Math.max(0, (rows[i].cells[0].t === 'card' && rows[i].cells[0].wide ? Math.min(h + 12, 80) : 80) - h)); const tot = room.reduce((a, v) => a + v, 0); if (tot <= 0) break; const give = Math.min(extra, tot); hs.forEach((h, i) => { hs[i] = h + give * room[i] / tot }); extra -= give }
    const gap = Math.max(3, (AREA - hs.reduce((a, v) => a + v, 0)) / (rows.length + 1))
    let y = 33 + gap
    rows.forEach((r, i) => { const hh = hs[i]; if (r.cells.length === 2) { drawCell(s, r.cells[0], 12, y, 134.25, hh); drawCell(s, r.cells[1], 150.75, y, 134.25, hh) } else drawCell(s, r.cells[0], 12, y, r.cells[0].wide || r.cells[0].tall ? 273 : 134.25, hh); y += hh + gap })
    void GAP
  }
  let mi = 4
  secs.forEach((sec: any, i: number) => {
    const title = bare(sec.title)
    st.hit = PB_ATTACK.test(title) && !PB_TALK.test(title)
    const raw: Cell[] = A(sec.blocks).reduce((a: Cell[], b: any) => a.concat(pieces(b)), [])
    const cells: Cell[] = []; let pend = ''
    raw.forEach(c => { if (c.chip) { pend = c.chip; return } if (pend && c.t === 'q' && !c.chapter) c.chapter = pend; pend = ''; cells.push(c) })
    const rows = toRows(cells)
    let cur: { cells: Cell[]; h: number }[] = [], used = 0
    const flush = () => { if (cur.length) { const s = frame(String(i + 1), title, plain(sec.sub || ''), mi++); drawRows(s, cur) } cur = []; used = 0 }
    rows.forEach(r => { if (cur.length && (used + r.h + (cur.length + 1) * 4 > 163.4 || cur.length >= 3)) flush(); cur.push(r); used += r.h })
    flush()
  })

  // ── 끝 장 ──
  { const s = pres.addSlide(); s.background = { color: C.bg }
    s.addShape(pres.ShapeType.ellipse, { x: mm(100), y: mm(-30), w: mm(210), h: mm(210), fill: { color: C.bg2 }, line: { color: C.bg2, width: 0 } })
    s.addImage({ data: artPng, x: mm(121), y: mm(34), w: mm(172), h: mm(129) })
    box(s, 18, 44, 56, 30, C.dk, undefined, 6); s.addImage({ data: logoPng, x: mm(24), y: mm(48), w: mm(44), h: mm(22) })
    const who2 = meta('상호')
    txt(s, (who2 ? who2 + ' 대표님의\n사업을 응원합니다' : '대표님의 사업을\n응원합니다'), 18, 86, 110, 34, { fontSize: 23, bold: true, color: C.dk })
    box(s, 18, 126, 1, 18, C.acc); txt(s, '상담을 마치신 뒤에도 궁금한 점은\n담당 컨설턴트에게 언제든 문의해 주세요.', 22, 126, 100, 18, { fontSize: 11, color: '33415F' })
    if (br.tel) txt(s, '대표전화 ' + br.tel, 18, 152, 100, 7, { fontSize: 11, bold: true, color: C.p }) }

  const out: any = await pres.write({ outputType: 'nodebuffer' })
  return Buffer.from(out)
}
