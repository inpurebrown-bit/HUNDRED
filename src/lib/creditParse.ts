// 채권자변동정보 조회서(크레딧포유 등) PDF 읽기 — 여신구분 탭·고객서류 탭·주황이 등록이 모두 이 한 곳을 쓴다 (12/10 대표 지시: 어디에 넣든 같이 보이게)

// 대출 분류 코드
const LOAN_TYPE_MAP: Record<string, string> = {
  '신용대출(100)': '신용대출',
  '신용대출(종합통장대출)(1201)': '신용대출',
  '예/적금담보대출(200)': '담보대출',
  '기타 담보대출(290)': '담보대출',
  '유가증권(주식, 채권, 펀드 등) 담보대출(210)': '담보대출',
  '지급보증(보증서) 담보대출(240)': '담보대출',
  '지급보증(3021)': '정책자금',
  '이행지보(3071)': '정책자금',
  '운전자금(일반)(1051)': '정책자금',
  '카드론대출(0037)': '카드론',
  '현금서비스(0019)': '현금서비스',
}

function classifyLoanType(loanTypeStr: string): string {
  for (const [key, cat] of Object.entries(LOAN_TYPE_MAP)) {
    if (loanTypeStr.includes(key) || loanTypeStr === key) return cat
  }
  if (loanTypeStr.includes('신용대출')) return '신용대출'
  if (loanTypeStr.includes('담보대출')) return '담보대출'
  if (loanTypeStr.includes('지급보증') || loanTypeStr.includes('이행지보') || loanTypeStr.includes('운전자금')) return '정책자금'
  if (loanTypeStr.includes('카드론')) return '카드론'
  if (loanTypeStr.includes('현금서비스')) return '현금서비스'
  return '기타'
}

// 보증기관 판별 (재단/보증기관)
function isGuaranteeInstitution(name: string): boolean {
  return name.includes('신용보증재단') || name.includes('기술보증기금') || name.includes('신용보증기금') ||
    name.includes('보증재단') || name.includes('소상공인') || name.includes('서울보증보험') ||
    name.includes('중소기업진흥') || name.includes('신보') || name.includes('기보')
}

export interface DebtItem {
  no: number
  type: string
  loanType: string
  institution: string
  date: string
  amountChon: number
  amountWan: number
  category: string
  isGuarantee: boolean
  skipped?: boolean
}

function parseDebtText(text: string): DebtItem[] {
  const debtStart = text.indexOf('1. 채무현황')
  const overdueSect = text.indexOf('2. 연체채권')
  const debtSection = overdueSect > debtStart && overdueSect > 0
    ? text.slice(debtStart, overdueSect)
    : text.slice(debtStart)

  const items: DebtItem[] = []

  // 실제 PDF 형식: 필드 사이 공백 없음
  // 예) 1개인사업자대출운전자금(일반)(1051)기업은행[본부총괄]2020.04.10.30,000
  const lines = debtSection.split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    const rowMatch = trimmed.match(
      /^(\d+)(개인대출정보|개인사업자대출)(.*?)(\d{4}\.\d{2}\.\d{2}\.)([\d,]+)$/
    )
    if (rowMatch) {
      const [, no, type, loanAndInst, dateStr, amtStr] = rowMatch
      // 대출종류는 마지막 ')' 까지, 이후는 기관명
      const lastParen = loanAndInst.lastIndexOf(')')
      const rawLoanType = lastParen >= 0 ? loanAndInst.slice(0, lastParen + 1) : loanAndInst
      const institution = lastParen >= 0 ? loanAndInst.slice(lastParen + 1) : ''
      const amountChon = parseInt(amtStr.replace(/,/g, ''), 10) || 0
      const category = classifyLoanType(rawLoanType)
      // 날짜: 2020.04.10. → 2020-04-10
      const date = dateStr.slice(0, 10).replace(/\./g, '-')
      items.push({
        no: parseInt(no, 10),
        type,
        loanType: rawLoanType,
        institution: institution.trim(),
        date,
        amountChon,
        amountWan: amountChon * 1000,
        category,
        isGuarantee: category === '정책자금' && rawLoanType.includes('지급보증(3021)') && isGuaranteeInstitution(institution),
      })
    }
  }

  // 지급보증+은행대출 중복 제거: 같은 날 지급보증(재단)이 있으면 은행대출 스킵
  const guaranteeDates = new Set<string>()
  items.forEach(item => {
    if (item.isGuarantee) guaranteeDates.add(item.date)
  })

  items.forEach(item => {
    if (!item.isGuarantee && guaranteeDates.has(item.date) &&
        (item.category === '정책자금' || item.loanType.includes('운전자금(일반)'))) {
      // 같은 날 보증+실행대출인 경우 실행대출 스킵
      item.skipped = true
    }
  })

  return items
}


/** 글자층이 깨진 채권자변동정보 PDF 를 Gemini 가 읽어, parseDebtText 가 이해하는 줄 형식 텍스트로 돌려준다 */
async function readCreditByAI(buffer: Buffer): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null
  const { GoogleGenerativeAI } = await import('@google/generative-ai')
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  const prompt = '이 PDF 는 한국신용정보원 채권자변동정보 조회서입니다. "1. 채무현황" 표의 모든 행(여러 페이지)을 빠짐없이 읽어 순수 JSON 만 출력하세요. 형식: {"name":"성명","date":"조회일자 YYYY-MM-DD","rows":[{"no":1,"type":"구분(개인대출정보 또는 개인사업자대출)","loan":"대출종류 그대로(예: 주택담보대출(220))","inst":"기관명 그대로","date":"발생일자 YYYY.MM.DD.","amt":천원단위 숫자}]}. "2. 연체채권" 표는 제외. 보이는 값만 적고 추측하지 마세요.'
  const models = [process.env.GEMINI_AUDIO_MODEL, 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'].filter(Boolean) as string[]
  for (const m of models) {
    try {
      const r = await genAI.getGenerativeModel({ model: m, generationConfig: { responseMimeType: 'application/json', temperature: 0 } }).generateContent([{ inlineData: { data: buffer.toString('base64'), mimeType: 'application/pdf' } }, prompt])
      const j = JSON.parse(r.response.text().replace(/^```json|```$/g, '').trim())
      const rows: any[] = Array.isArray(j.rows) ? j.rows : []
      if (!rows.length) continue
      const d = String(j.date || '').match(/(\d{4})-(\d{2})-(\d{2})/)
      return '1. 채무현황\n' + rows.map(x => `${x.no}${x.type}${x.loan}${String(x.inst).replace(/\s/g, '').replace(/[()]/g, m => m === '(' ? '[' : ']')}${String(x.date).replace(/\s/g, '')}${Number(x.amt || 0).toLocaleString('en-US')}`).join('\n') + '\n2. 연체채권\n성명' + (j.name || '') + '조회일자' + (d ? `'${d[1].slice(2)}.${d[2]}.${d[3]}` : '')
    } catch { /* 다음 모델 */ }
  }
  return null
}

export type CreditParse = { name: string; reportDate: string; items: DebtItem[]; summary: Record<string, { totalWan: number; count: number }>; totalDebt: number; rawText: string }

/** 채권자변동정보 PDF 가 아니면 null */
export async function parseCreditBuffer(buffer: Buffer, force = false): Promise<CreditParse | null> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require('pdf-parse')
  let text: string = (await pdfParse(buffer)).text || ''
  let items: DebtItem[] = /채권자\s*변동\s*정보|1\.\s*채무현황/.test(text) ? parseDebtText(text) : []
  // 글자 정보가 깨진 PDF(다른 PC에서 받은 크레딧포유 등)는 글자를 못 읽으므로 AI 가 화면 그대로 읽어 채운다 (2026-12-21 미래종합 서용흔)
  if (items.length === 0) {
    const ai = await readCreditByAI(buffer).catch(() => null)
    if (ai) { text = ai; items = parseDebtText(text) }
  }
  if (!force && items.length === 0 && !/채권자\s*변동\s*정보|1\.\s*채무현황/.test(text)) return null
  const activeItems = items.filter(i => !i.skipped)
  const summary: Record<string, { totalWan: number; count: number }> = {}
  for (const item of activeItems) {
    if (!summary[item.category]) summary[item.category] = { totalWan: 0, count: 0 }
    summary[item.category].totalWan += item.amountWan
    summary[item.category].count++
  }
  const totalDebt = activeItems.reduce((s, i) => s + i.amountWan, 0)
  const nameMatch = text.match(/성명([가-힣]{2,5})(?=조회)/)
  const dateMatch = text.match(/조회일자.(\d{2})\.(\d{2})\.(\d{2})/)
  return { name: nameMatch ? nameMatch[1] : '', reportDate: dateMatch ? `20${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}` : '', items, summary, totalDebt, rawText: text.slice(0, 500) }
}

/** 고객서류 저장소(consulting-docs)의 PDF 를 읽어 여신구분 값으로 만든다. 채권자변동정보가 아니면 null */
export async function creditFromStored(path: string, fileName: string, prev?: any, force = false) {
  if (!/\.pdf$/i.test(path)) return null
  const { supabaseAdmin } = await import('@/lib/supabase')
  const dl = await supabaseAdmin.storage.from('consulting-docs').download(path)
  if (dl.error || !dl.data) return null
  const r = await parseCreditBuffer(Buffer.from(await dl.data.arrayBuffer()), force)
  if (!r) return null
  return { ...r, annualRevenue: prev?.annualRevenue, savedAt: new Date().toISOString(), sourcePath: path, sourceName: fileName }
}
