// 규정·서식 문서 → 한글(.hwpx) / PDF 생성기
// 계약서와 같은 기본 서식(헌드레드 용지)을 바탕으로, 제목·조문·표로 이루어진 문서를 새로 만든다.
import JSZip from 'jszip'
import tplFee from '../contract/tplFee'
import bgImage from '../contract/bgImage'
import coverImage from './coverImage'

export type DocBlock =
  | { t: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'note'; text: string; align?: 'center' | 'right' }
  | { t: 'table'; rows: string[][]; form?: boolean; labelCols?: number[]; widths?: number[]; heights?: number[] }
  | { t: 'approval'; leader?: string; ceo?: string }          // 상단 결재란 (팀장·실장·대표)
  | { t: 'gap'; n?: number }                                   // 빈 줄 n개 (한 쪽을 알맞게 채울 때)
  | { t: 'title'; text: string; pb?: boolean }                 // 가운데 큰 제목 (묶음 서식에서 서식마다 새 쪽)
// rowH: 표 한 줄 높이(기본 1700), gap: 표 뒤·소제목 앞 빈 줄 수 — 한 쪽짜리 서식이 위쪽에만 몰리지 않게 쪽을 알맞게 채울 때 쓴다
export interface DocContent { title: string; subtitle?: string; blocks: DocBlock[]; rowH?: number; gap?: number
  // 새 디자인(남색 머리띠·색 표) 한글 파일. bg 는 쪽 배경 그림(jpg)
  v2?: boolean; bg?: Buffer; compact?: boolean; brand?: string }
// 표지·목차를 붙일 때 쓰는 정보 (정관 내려받기용)
export interface CoverOpts { org: string; version: string; date: string; eyebrow?: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const W_TOTAL = 42520

interface Built { header: string; sections: string[]; zip: JSZip; coverBgId?: string }

// 문서 내용 → 한글 문서의 XML 조각 (header 글자모양 추가 포함)
export async function buildDocParts(doc: DocContent, cover?: CoverOpts, mode: 'hwpx' | 'pdf' = 'hwpx'): Promise<Built> {
  const zip = await JSZip.loadAsync(Buffer.from(tplFee, 'base64'))
  let header = await zip.file('Contents/header.xml')!.async('string')
  const base = await zip.file('Contents/section0.xml')!.async('string')

  // 글자 크기별 글자모양을 맨 끝에 추가한다 (18번: 굵은 11pt 를 복제해 크기만 바꿈)
  let nextId = Math.max(...[...header.matchAll(/<hh:charPr id="(\d+)"/g)].map(m => +m[1])) + 1
  const clones: string[] = []
  const withHeight = (srcId: string, height: number) => {
    const m = header.match(new RegExp(`<hh:charPr id="${srcId}"[\\s\\S]*?</hh:charPr>`))!
    const id = String(nextId++)
    clones.push(m[0].replace(`id="${srcId}"`, `id="${id}"`).replace(/height="\d+"/, `height="${height}"`))
    return id
  }
  const withColor = (srcId: string, height: number, color: string) => {
    const m = header.match(new RegExp(`<hh:charPr id="${srcId}"[\\s\\S]*?</hh:charPr>`))!
    const id = String(nextId++)
    clones.push(m[0].replace(`id="${srcId}"`, `id="${id}"`).replace(/height="\d+"/, `height="${height}"`).replace(/textColor="#[0-9A-Fa-f]{6}"/, `textColor="${color}"`))
    return id
  }
  const CV = cover ? { eyebrow: withColor('18', 1100, '#C5A258'), title: withColor('18', 3800, '#FFFFFF'), bar: withColor('18', 1400, '#C5A258'), sub: withColor('19', 1300, '#DCE3EF'), meta: withColor('18', 1200, '#FFFFFF'), conf: withColor('19', 900, '#AEB9CE') } : null
  // 문서 규격: 제목 20pt · 장 제목 14pt · 소제목 11pt (모두 맑은 고딕 굵게) / 본문 10pt 함초롬바탕 / 표 10pt 맑은 고딕 / 주석·부제 9pt
  const CP = { title: '26', h1: withHeight('18', 1400), h2: withHeight('18', 1100), h3: withHeight('18', 1100), p: withHeight('19', doc.compact ? 900 : 1000), li: withHeight('19', doc.compact ? 900 : 1000), note: withHeight('12', 900), cell: withHeight('29', 1000), cellHead: withHeight('8', 1000) }
  // 새 디자인에서 쓰는 글자색
  const V2 = doc.v2 ? { title: withColor('26', 2000, '#FFFFFF'), sub: withColor('19', 900, '#DCE1F5'), white: withColor('8', 1000, '#FFFFFF'), head: withColor('18', 1150, '#1C2448') } : null
  header = header.replace('</hh:charProperties>', clones.join('') + '</hh:charProperties>')
  // 새 디자인에서 쓰는 칸 모양(바탕색·테두리색)
  const fills: Record<string, string> = {}
  if (V2) {
    const bf5 = header.match(/<hh:borderFill id="5"[\s\S]*?<\/hh:borderFill>/)![0]
    let id = Math.max(...[...header.matchAll(/<hh:borderFill id="(\d+)"/g)].map(m => +m[1]))
    const add: string[] = []
    for (const [k, face, line] of [['head', '#2B376B', '#55639C'], ['label', '#37457F', '#6572A8'], ['zebra', '#EEF0F7', '#D9DDED'], ['plain', '#FFFFFF', '#D9DDED'], ['band', '#1F2A55', '#1F2A55']]) {
      id++; fills[k] = String(id)
      add.push(bf5.replace('id="5"', `id="${id}"`).replace(/(<hh:(?:left|right|top|bottom)Border [^>]*color=")#[0-9A-Fa-f]{6}"/g, `$1${line}"`).replace(/faceColor="#[0-9A-Fa-f]{6}"/, `faceColor="${face}"`))
    }
    header = header.replace('</hh:borderFills>', add.join('') + '</hh:borderFills>')
    header = header.replace(/(<hh:borderFills itemCnt=")(\d+)(")/, (_m, x, n, c) => x + (Number(n) + add.length) + c)
  }
  header = header.replace(/(<hh:charProperties itemCnt=")(\d+)(")/, (_m, a, n, c) => a + (Number(n) + clones.length) + c)

  const para = (text: string, cp: string, pr = '0', pageBreak = false) =>
    `<hp:p id="0" paraPrIDRef="${pr}" styleIDRef="0" pageBreak="${pageBreak ? 1 : 0}" columnBreak="0" merged="0"><hp:run charPrIDRef="${cp}">${text ? `<hp:t>${esc(text)}</hp:t>` : ''}</hp:run></hp:p>`
  const empty = () => para('', CP.p)

  let tblId = 1226400000
  const table = (rows: string[][], o: { form?: boolean; labelCols?: number[]; widths?: number[]; heights?: number[]; total?: number; right?: boolean; center?: boolean; noFit?: boolean } = {}) => {
    const total = o.total ?? W_TOTAL
    const nC = Math.max(...rows.map(r => r.length)), nR = rows.length
    const rowH = o.noFit ? 1700 : (doc.rowH ?? 1700)   // 문서 단위로 칸 높이를 늘려 한 쪽을 채울 수 있다
    // 열 너비: 글자 수에 비례 (최소 비율 보장)
    const len = Array.from({ length: nC }, (_, c) => Math.max(8, ...rows.map(r => Math.min(40, (r[c] || '').length))))
    const sum = len.reduce((a, v) => a + v, 0)
    let widths = len.map(l => Math.max(3000, Math.round((l / sum) * total)))
    if (o.widths) { const ws = o.widths.reduce((a, v) => a + v, 0); widths = o.widths.map(v => Math.round((v / ws) * total)) }
    const over = widths.reduce((a, v) => a + v, 0) - total
    widths[widths.indexOf(Math.max(...widths))] -= over
    const cell = (txt: string, r: number, c: number, head: boolean, span = 1) => {
      const bf = !V2 ? (head ? 9 : 5) : head ? (o.form ? fills.label : fills.head) : !o.form && !o.center && r % 2 === 0 ? fills.zebra : fills.plain
      const mid = !!o.center
      const ps = String(txt ?? '').split('\n').map(line => para(line, head ? (V2 ? V2.white : CP.cellHead) : CP.cell, head ? '21' : mid ? '21' : '22')).join('')
      return `<hp:tc name="" header="${head ? 1 : 0}" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="${bf}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${ps}</hp:subList><hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="${span}" rowSpan="1"/><hp:cellSz width="${widths.slice(c, c + span).reduce((a, v) => a + v, 0)}" height="${o.heights?.[r] ?? rowH}"/><hp:cellMargin left="510" right="510" top="141" bottom="141"/></hp:tc>`
    }
    // 칸 글이 '<' 이면 왼쪽 칸에 합친다
    const trs = rows.map((row, r) => `<hp:tr>${Array.from({ length: nC }, (_, c) => { if (row[c] === '<') return ''; let span = 1; while (row[c + span] === '<') span++; return cell(row[c] ?? '', r, c, o.form ? !!o.labelCols?.includes(c) : r === 0, span) }).join('')}</hp:tr>`).join('')
    return `<hp:p id="0" paraPrIDRef="${o.right ? 24 : 25}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${CP.cell}"><hp:tbl id="${tblId++}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${nR}" colCnt="${nC}" cellSpacing="0" borderFillIDRef="5" noAdjust="0"><hp:sz width="${total}" widthRelTo="ABSOLUTE" height="${Array.from({ length: nR }, (_, r) => o.heights?.[r] ?? rowH).reduce((a, v) => a + v, 0)}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="283" bottom="283"/><hp:inMargin left="510" right="510" top="141" bottom="141"/>${trs}</hp:tbl><hp:t/></hp:run></hp:p>`
  }

  // 첫 문단: 쪽 설정(용지·배경)이 들어 있는 원본의 첫 문단을 그대로 쓰고 제목 글만 바꾼다
  let first = base.match(/<hp:p [\s\S]*?<\/hp:p>/)![0].replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '')
  // 새 디자인은 위아래 여백을 줄여 한 장짜리 서식이 한 장에 담기게 한다
  if (doc.v2) first = first.replace(/(<hp:margin header=")4251(" footer=")4252("[^>]*top=")5669(" bottom=")4252"/, '$11417$22600$32600$43000"')
  const open = base.slice(0, base.indexOf('<hp:p '))
  const setText = (x: string, t: string) => x.replace(/<hp:t>[^<]*<\/hp:t>/, t ? `<hp:t>${esc(t)}</hp:t>` : '<hp:t></hp:t>')

  // 표지 구역 배경(네이비) — 한글 파일에서만 따로 쓴다. 새 배경 그림을 가리키는 채우기 모양을 하나 더 만든다
  let coverBgId: string | undefined
  if (cover && mode === 'hwpx') {
    const ids = [...header.matchAll(/<hh:borderFill id="(\d+)"/g)].map(m => +m[1])
    coverBgId = String(Math.max(...ids) + 1)
    const bf6 = header.match(/<hh:borderFill id="6"[\s\S]*?<\/hh:borderFill>/)![0]
    header = header.replace('</hh:borderFills>', bf6.replace('id="6"', `id="${coverBgId}"`).replace('binaryItemIDRef="image1"', 'binaryItemIDRef="image2"') + '</hh:borderFills>')
    header = header.replace(/(<hh:borderFills itemCnt=")(\d+)(")/, (_m, x, n, c) => x + (Number(n) + 1) + c)
  }

  const sections: string[] = []
  if (cover && CV) {
    if (mode === 'hwpx') {
      // ── 표지 구역: 네이비 배경 위에 흰 글씨 ──
      const coverFirst = setText(first, '').replace(/(<hp:pageBorderFill type="BOTH" borderFillIDRef=")6"/, `$1${coverBgId}"`)
      let c = coverFirst
      for (let i = 0; i < 8; i++) c += empty()
      c += para((cover.eyebrow || 'COMPANY REGULATIONS').split('').join(' '), CV.eyebrow, '12')
      c += para('', CP.p, '12')
      c += para(doc.title, CV.title, '12')
      c += para('━━━━━', CV.bar, '12')
      if (doc.subtitle) c += para(doc.subtitle, CV.sub, '12')
      for (let i = 0; i < 8; i++) c += empty()
      c += para(`${cover.version}    |    ${cover.date}    |    구성원 전용`, CV.meta, '12')
      c += para(`${cover.org} · 무단 복제·유출 금지`, CV.conf, '12')
      sections.push(open + c + '</hs:sec>')
    }
  }

  // ── 본문 구역 (표지가 있으면 목차부터) ──
  let body = cover || V2 ? setText(first, '') : setText(first, doc.title)
  if (V2 && !cover) {
    // 제목 띠: 남색 한 칸 표 안에 제목과 버전
    const cellXml = `<hp:tc name="" header="0" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${fills.band}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${para(doc.title, V2.title, '22')}${para(`${doc.subtitle || ''}${doc.brand === undefined ? '   |   HUNDRED CONSULTING' : doc.brand ? '   |   ' + doc.brand : ''}`, V2.sub, '22')}</hp:subList><hp:cellAddr colAddr="0" rowAddr="0"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${W_TOTAL}" height="5200"/><hp:cellMargin left="1700" right="850" top="566" bottom="566"/></hp:tc>`
    body += `<hp:p id="0" paraPrIDRef="25" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${CP.cell}"><hp:tbl id="${tblId++}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="1" colCnt="1" cellSpacing="0" borderFillIDRef="5" noAdjust="0"><hp:sz width="${W_TOTAL}" widthRelTo="ABSOLUTE" height="5200" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="566"/><hp:inMargin left="510" right="510" top="141" bottom="141"/><hp:tr>${cellXml}</hp:tr></hp:tbl><hp:t/></hp:run></hp:p>`
    // (새 디자인은 띠 아래 여백을 표 바깥 여백으로만 둔다)
  } else if (!cover) {
    if (doc.subtitle) body += para(doc.subtitle, CP.note, '25')
    body += empty()
  } else {
    body += para('목  차', CP.h1, '25') + empty()
    let firstEntry = true
    for (const bl of doc.blocks) {
      if (bl.t === 'h1') { if (!firstEntry) body += para('', CP.note, '36'); body += para(bl.text, CP.h3, '36'); firstEntry = false }
      else if (bl.t === 'h2') body += para('      ' + bl.text, CP.p, '36')
    }
  }

  let firstH1 = !cover
  for (const bl of doc.blocks) {
    if (bl.t === 'table') { body += table(bl.rows, bl); body += para('', CP.note); for (let i = 0; i < (doc.gap ?? 0); i++) body += empty(); continue }
    if (bl.t === 'gap') { for (let i = 0; i < (bl.n ?? 1); i++) body += empty(); continue }
    if (bl.t === 'approval') {
      // 팀장·실장·대표 결재란: 오른쪽 위. 이름은 찍지 않고 각자 서명한다
      body += table([['팀  장', '실  장', '대  표'], ['\n\n', '\n\n', '\n\n']], { widths: [1, 1, 1], heights: doc.compact ? [1100, 1700] : [1500, 2600], total: 18000, right: true, center: true, noFit: true })
      body += para('', CP.note); continue
    }
    if (bl.t === 'title') { body += para(bl.text, CP.title, '25', !!bl.pb) + empty(); continue }
    const text = bl.text || ''
    const al = bl.align === 'center' ? '25' : bl.align === 'right' ? '24' : ''
    if (bl.t === 'h1') { body += para(text, CP.h1, '12', !firstH1); firstH1 = false; body += empty(); continue }
    if (bl.t === 'h2') { body += empty() + para(V2 ? '▌ ' + text : text, V2 ? V2.head : CP.h2, '12'); continue }
    if (bl.t === 'h3') { for (let i = 0; i < (doc.gap ?? 0); i++) body += empty(); body += para(V2 ? '▌ ' + text : text, V2 ? V2.head : CP.h3, '12'); continue }
    if (bl.t === 'li') { body += para(text, CP.li, al || '12'); continue }
    if (bl.t === 'note') { body += para(text, CP.note, al || '12'); continue }
    body += para(text, CP.p, al || (V2 ? '12' : '0'))
  }
  sections.push(open + body + '</hs:sec>')
  return { header, sections, zip, coverBgId }
}

// 편집 가능한 한글 파일 (.hwpx)
export async function docToHwpx(doc: DocContent, cover?: CoverOpts): Promise<Buffer> {
  const { sections, zip, header: header0 } = await buildDocParts(doc, cover, 'hwpx')
  let header = header0
  header = header.replace(/secCnt="\d+"/, `secCnt="${sections.length}"`)
  zip.file('Contents/header.xml', header)
  sections.forEach((sec, i) => zip.file(`Contents/section${i}.xml`, sec))
  // 쓰지 않는 구역 파일은 비운다
  const gone = ['section0', 'section1', 'section2'].filter((_n, i) => i >= sections.length)
  for (const n of gone) { zip.remove(`Contents/${n}.xml`) }
  let hpf = await zip.file('Contents/content.hpf')!.async('string')
  for (const n of gone) hpf = hpf.replace(new RegExp(`<opf:item id="${n}"[^>]*/>`), '').replace(new RegExp(`<opf:itemref idref="${n}"[^>]*/>`), '')
  if (sections.length > 1) hpf = hpf.replace('<opf:item id="header"', '<opf:item id="image2" href="BinData/image2.jpg" media-type="image/jpg" isEmbeded="1"/><opf:item id="header"')
  hpf = hpf.replace(/<opf:item id="image1"[^>]*\/>/, '<opf:item id="image1" href="BinData/image1.jpg" media-type="image/jpg" isEmbeded="1"/>')
  hpf = hpf.replace(/<opf:title>[^<]*<\/opf:title>/, `<opf:title>${esc(doc.title)}</opf:title>`)
  zip.file('Contents/content.hpf', hpf)
  zip.file('BinData/image1.jpg', doc.bg || Buffer.from(bgImage, 'base64'))
  if (sections.length > 1) zip.file('BinData/image2.jpg', Buffer.from(coverImage, 'base64'))
  zip.remove('Preview/PrvImage.png')
  zip.file('Preview/PrvText.txt', doc.title)
  const mime = await zip.file('mimetype')!.async('string')
  zip.remove('mimetype')
  const out = new JSZip()
  out.file('mimetype', mime, { compression: 'STORE' })
  for (const name of Object.keys(zip.files)) { const f = zip.files[name]; if (!f.dir) out.file(name, await f.async('nodebuffer'), { compression: 'DEFLATE' }) }
  return out.generateAsync({ type: 'nodebuffer' })
}

// 수정할 수 없는 PDF (같은 용지·글꼴). 표지는 따로 그려 맨 앞에 붙인다
export async function docToPdf(doc: DocContent, cover?: CoverOpts): Promise<Buffer> {
  const { header, sections } = await buildDocParts(doc, cover, 'pdf')
  const { renderPdf } = await import('../contract/pdf')
  const body = await renderPdf({ header, sections, bg: Buffer.from(bgImage, 'base64') })
  if (!cover) return body
  return addPdfCover(body, doc, cover)
}

async function addPdfCover(body: Buffer, doc: DocContent, cover: CoverOpts): Promise<Buffer> {
  const { PDFDocument, rgb } = await import('pdf-lib')
  const fontkit = (await import('@pdf-lib/fontkit')).default
  const subsetFont = (await import('subset-font')).default
  const fs = await import('fs'), path = await import('path')
  const dir = path.join(process.cwd(), 'src', 'lib', 'contract', 'fonts')
  const eyebrow = (cover.eyebrow || 'COMPANY REGULATIONS').split('').join(' ')
  const meta = [['VERSION', cover.version], ['DATE', cover.date], ['CLASS', '구성원 전용']]
  const conf = `${cover.org} · 무단 복제·유출 금지`
  const all = [eyebrow, doc.title, doc.subtitle || '', conf, ...meta.flat(), '0123456789.,·&()-:/ '].join('')
  const text = [...new Set(all)].join('')
  const sub = async (f: string) => Buffer.from(await subsetFont(fs.readFileSync(path.join(dir, f)), text, { targetFormat: 'truetype' }))
  const pdf = await PDFDocument.load(body)
  pdf.registerFontkit(fontkit)
  const bold = await pdf.embedFont(await sub('NotoSerifKR-Bold.ttf'), { subset: false })
  const reg = await pdf.embedFont(await sub('NotoSerifKR-Regular.ttf'), { subset: false })
  const W = 595.28, H = 841.89, X = 85, CW = W - X * 2
  const page = pdf.insertPage(0, [W, H])
  page.drawImage(await pdf.embedJpg(Buffer.from(coverImage, 'base64')), { x: 0, y: 0, width: W, height: H })
  const GOLD = rgb(0.773, 0.635, 0.345), WHITE = rgb(1, 1, 1), SOFT = rgb(0.863, 0.89, 0.937), MUTE = rgb(0.682, 0.725, 0.804)
  // 글줄 나누기 (글자 단위)
  // 이 글꼴의 띄어쓰기 칸은 너무 넓어서, 낱말 사이는 글자 크기의 0.31배로 직접 둔다
  const SP = 0.31
  const tw = (t: string, font: typeof bold, size: number) => t.split(' ').reduce((a, w, i) => a + font.widthOfTextAtSize(w, size) + (i ? SP * size : 0), 0)
  const wrap = (t: string, font: typeof bold, size: number, w: number) => {
    const lines: string[] = []; let cur = ''
    for (const ch of t) { if (tw(cur + ch, font, size) > w && cur) { lines.push(cur.trimEnd()); cur = ch === ' ' ? '' : ch } else cur += ch }
    if (cur.trim()) lines.push(cur.trim()); return lines
  }
  const put = (t: string, x: number, y: number, size: number, font: typeof bold, color: ReturnType<typeof rgb>) => {
    let cx = x
    for (const w of t.split(' ')) { if (w) { try { page.drawText(w, { x: cx, y, size, font, color }) } catch { /* 없는 글자 */ } cx += font.widthOfTextAtSize(w, size) } cx += SP * size }
  }
  // 위쪽 이미지의 로고 아래(약 70mm)부터 글을 놓는다
  let y = H - 215
  put(eyebrow, X, y, 10, bold, GOLD); y -= 46
  for (const l of wrap(doc.title, bold, 34, CW)) { put(l, X, y, 34, bold, WHITE); y -= 46 }
  page.drawRectangle({ x: X, y: y + 2, width: 62, height: 3, color: GOLD }); y -= 28
  if (doc.subtitle) for (const l of wrap(doc.subtitle, reg, 12, CW)) { put(l, X, y, 12, reg, SOFT); y -= 19 }
  // 아래쪽: 금색 선 아래에 버전·날짜·구분
  const yMeta = 142
  let mx = X
  const colW = [92, 150, 183]
  meta.forEach(([k, v], i) => { put(k, mx, yMeta + 15, 7.5, bold, GOLD); put(v, mx, yMeta, 11.5, bold, WHITE); mx += colW[i] })
  put(conf, X, 112, 8.5, reg, MUTE)
  return Buffer.from(await pdf.save())
}
