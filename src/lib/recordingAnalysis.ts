import { GoogleGenerativeAI } from '@google/generative-ai'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)

export const CHECKLIST_PROMPT = `
당신은 정책자금 컨설팅 TM 통화를 심사하는 엄격한 감독관입니다.
녹취를 처음부터 끝까지 듣고, 순수 JSON 만 출력하세요. 통화에서 실제로 있었던 사실만 적습니다.

━━━ 심사 철학 ━━━
- 애매하면 통과시키지 않습니다. 분명히 말한 것만 true 입니다. 추측하거나 좋게 해석하지 마세요.
- 고객의 말을 있는 그대로 봅니다. 아래 정의를 그대로 따르고, 정의에 없는 이유로 감점하지 않습니다.
- 문제 삼지 않는 말: "나라에서 해 드리는 거예요", "무조건 됩니다", "금리가 2~4%대예요", "무료 상담".

━━━ checklist (분명히 했을 때만 true) ━━━
ad_disclosed: 상담사가 "광고"라는 단어를 직접 말했다 ("안내 전화", "홍보차"는 false)
identity_disclosed: 회사명을 밝혔다 (헌드레드컨설팅 / 헌드레드 등)
address_disclosed: 회사 소재지(주소·동네) 또는 회사 전화번호를 말했다
source_disclosed: 연락처를 어디서 얻었는지 구체적으로 말했다 ("네이버에 공개된 사업장 정보" 등. "인터넷에서"는 false)
optout_disclosed: 원치 않으면 말만 해도 수신거부 처리해 준다고(무료 방법) 안내했다
free_disclosed: 비용이 들지 않는다고 말했다
notice_before_pitch: 위의 고지를 서비스·자금 설명을 시작하기 전에 모두 마쳤다
purpose_disclosed: 정책자금·자금 안내라는 통화 목적을 말했다
needs_check: 고객에게 자금 필요·사용 여부를 물어 답을 들었다
basic_info: 업력·연매출·업종·연체여부·신용점수·필요자금 중 3개 이상을 고객이 실제로 답했다
check_requirements: 실제로 자금이 필요한지, 통화 희망 시간이 언제인지 확인했다
closing_done: 다음 상담 연락을 알리고 고객이 받아들인 채 마무리했다
phone_secured: 상담 연락을 받을 010 번호를 고객이 불러 줬거나, "이 번호로 드리면 되냐"에 그렇다고 했거나, 지금 통화 중인 번호가 고객 휴대폰임이 대화에서 분명하다
cancel_checked: 고객의 거절에 바로 통화를 마쳤거나, 거절이 전혀 없었다

━━━ 거절과 재권유 (가장 중요) ━━━
refusals: 고객이 거절한 말을 전부 시각과 함께 적습니다. 예) "관심 없어요", "필요 없어요", "안 해요", "신청한 적 없는데요", "그냥 싫어요", "됐어요", "끊을게요", "전화하지 마세요"
거절이 아닌 것: 질문("뭐 필요해요?", "어디라고요?"), 바빠서 시간을 바꾸자는 말, 의심하며 확인하는 말. 다만 광고인 줄 알고 끊으려는 말("됐어요", "광고면 끊을게요")은 거절입니다.
pushes_after_refusal: 거절이 나온 뒤 상담사가 끊지 않고 설명·설득·번호 요청을 다시 시도한 횟수 (한 번 시도할 때마다 1)
final_stance: 통화 마지막 시점 고객의 뜻 — "agreed"(상담 연락을 받기로 함. 마지못한 "네", "그냥 들어나 볼게요"도 agreed) / "unclear"(받겠다는 대답 자체가 없음) / "refused"(거절)
interest: "clear"(고객 입에서 "필요하다 / 궁금하다 / 알아보고 싶다" 류의 말이 나왔거나, 조건·금리·한도를 스스로 물어봄) / "unclear"(상담사 질문에 답만 하거나 맞장구만 함) / "none"(필요 없다)

━━━ excluded_industry (정책자금 제외업종) ━━━
업체명·업종·통화 내용으로 판단합니다. 제외업종 예: 유흥주점·단란주점, 손님이 무대에 나가 춤추는 업소, 도박·사행성, 성인오락, 마사지, 부동산 임대업, 금융·보험업.
hit: "yes"(분명히 해당) / "check"(술집·라운지·라이브카페처럼 영업 형태를 확인해야 함) / "no"
why: 판단 근거 한 문장

━━━ violations (상담사가 한 말에서, 의심이 없는 것만) ━━━
quote 에는 반드시 상담사가 한 말을 그대로 적습니다. 아래 네 가지만 기록합니다.
message_promise: 문자·카톡을 보내겠다고 함 (고객이 요청해 거절한 것은 해당 없음)
refusal_ignored: 고객이 "전화하지 마라·수신거부" 를 요청했는데 무시함
abuse: 반말·욕설·고객과 언쟁
official_claim: 상담사 자신이 "정부(공단·은행) 직원입니다 / 정부기관에서 연락드렸습니다"라고 말함. "나라에서 하는 자금"이라고 설명한 것은 해당 없음

━━━ 응답 JSON ━━━
{
  "v": 2,
  "excluded_industry": { "hit": "yes|check|no", "why": "" },
  "checklist": { "ad_disclosed": false, "identity_disclosed": false, "address_disclosed": false, "source_disclosed": false, "optout_disclosed": false, "free_disclosed": false, "notice_before_pitch": false, "purpose_disclosed": false, "needs_check": false, "basic_info": false, "check_requirements": false, "closing_done": false, "phone_secured": false, "cancel_checked": false },
  "refusals": [ { "time": "00:40", "quote": "고객이 한 말 그대로" } ],
  "pushes_after_refusal": 0,
  "final_stance": "agreed|unclear|refused",
  "interest": "clear|unclear|none",
  "violations": [ { "type": "false_claim", "time": "01:10", "quote": "상담사가 한 말" } ],
  "ambiguous": [ "가망으로 보기 애매한 이유 (결정적인 것만, 없으면 빈 배열)" ],
  "all_passed": false,
  "summary": "통화 내용 3-5문장 요약",
  "needs_level": "상|중|하",
  "customer_info": { "company": "", "ceo_name": "", "phone_010": "", "business_age": "", "annual_revenue": "", "industry": "", "has_delinquency": null, "credit_score": "", "required_fund": "" },
  "timeline": [ { "time": "00:12", "type": "legal_violation|risk|script_miss|audio_issue|good", "label": "한 줄 제목", "detail": "1-2문장" } ],
  "overall_score": 0,
  "verdict": "통과|재교육 필요|즉시 면담 필요",
  "ceo_comment": "대표에게 보내는 한 줄 총평"
}

점수: 90 이상은 첫 안내·니즈·정보·마무리가 모두 분명할 때만. 거절 뒤 2번 이상 재권유가 있거나 violations 가 있으면 40 이하.
`

const MIME: Record<string, string> = { m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', mp4: 'audio/mp4' }
export const mimeFromName = (name: string) => MIME[((name || '').split('?')[0].split('.').pop() || 'mp3').toLowerCase()] || 'audio/mpeg'

/** 유효한 분석인지 (체크리스트·니즈가 있고 파싱 오류가 아님) */
export const isValidAnalysis = (a: any) => !!a && !a.parse_error && !!a.checklist && !!a.needs_level

// 2026-11-30: 심사(부결·반려)가 급여에 영향이 있어 정확한 모델을 먼저 쓴다.
// 사용할 AI 모델 순서. 무료 요금제는 모델마다 하루 요청 수(20건 등)가 따로 정해져 있고, 큰 모델은 몰릴 때 503 이 잦다(실측: 3.8-flash 는 145초 만에 실패).
// 그래서 빠르고 안정적인 lite 를 먼저 쓰고, 안 되면(429 한도·503 혼잡·시간초과·형식 오류) 기다리지 않고 바로 다음 모델로 넘어간다.
const MODELS = [process.env.GEMINI_AUDIO_MODEL, 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.7-flash'].filter(Boolean) as string[]
const PER_MODEL_TIMEOUT = 40_000   // 모델 하나에 최대 40초
const TOTAL_BUDGET = 100_000       // 전체 최대 100초 (서버 제한 120초 안에서 끝내기)

function parseAnalysis(text: string): any | null {
  const attempts = [
    text,
    (() => { const m = text.match(/```json\n?([\s\S]*?)\n?```/); return m?.[1] })(),
    (() => { const m = text.match(/(\{[\s\S]*\})/); return m?.[1] })(),
  ]
  for (const c of attempts) { if (!c) continue; try { return JSON.parse(c) } catch { /* next */ } }
  return null
}

/** 녹취 base64 → 분석 JSON. 모델을 차례로 갈아타며 시도한다 (parse_error 로 끝나면 유효하지 않은 결과 반환) */
async function analyzeOnce(base64: string, mimeType: string, models: string[] = MODELS, budget = TOTAL_BUDGET): Promise<any> {
  const started = Date.now()
  let last: any = null
  let lastErr: any = null
  const seen = new Set<string>()
  for (const name of models) {
    if (seen.has(name)) continue
    seen.add(name)
    const left = budget - (Date.now() - started)
    if (left < 8_000) break
    try {
      // 판정이 통화마다 흔들리지 않게 무작위성 0
      const model = genAI.getGenerativeModel({ model: name, generationConfig: { temperature: 0, responseMimeType: 'application/json' } }, { timeout: Math.min(PER_MODEL_TIMEOUT, left) })
      const result = await model.generateContent([
        { inlineData: { data: base64, mimeType } },
        CHECKLIST_PROMPT + '\n\n반드시 순수 JSON만 출력하세요. ```json 마크다운 없이, 중괄호로 시작하고 중괄호로 끝내세요.',
      ])
      const text = result.response.text().trim()
      const analysis = parseAnalysis(text)
      if (analysis && isValidAnalysis(analysis)) return analysis
      last = analysis || { parse_error: true, raw_snippet: text.slice(0, 300) }
      console.error(`analyzeAudio ${name}: invalid result`)
    } catch (e: any) {
      lastErr = e
      console.error(`analyzeAudio ${name} failed:`, String(e?.message || e).slice(0, 160))
    }
  }
  if (last) return last
  throw lastErr || new Error('AI 응답 없음')
}

/** 고지 항목은 AI 가 통화마다 한 번씩 놓치는 일이 있어(실측: 같은 녹취가 재분석에서 뒤집힘), 하나라도 false 면 다른 모델로 한 번 더 듣고 한쪽이라도 확인하면 인정한다 (대표 지시 2026-12-21, 고지했는데 반려 문제) */
const DISCLOSURE_KEYS = ['ad_disclosed', 'identity_disclosed', 'address_disclosed', 'source_disclosed', 'optout_disclosed', 'free_disclosed', 'purpose_disclosed']
export async function analyzeAudio(base64: string, mimeType: string): Promise<any> {
  const t0 = Date.now()
  const a = await analyzeOnce(base64, mimeType)
  if (!isValidAnalysis(a) || !DISCLOSURE_KEYS.some(k => a.checklist[k] === false)) return a
  const left = 110_000 - (Date.now() - t0)
  if (left < 25_000) return a
  try {
    const b = await analyzeOnce(base64, mimeType, [...MODELS.slice(1), MODELS[0]].filter(Boolean), Math.min(60_000, left))
    if (isValidAnalysis(b)) {
      const merged: string[] = []
      for (const k of DISCLOSURE_KEYS) if (a.checklist[k] === false && b.checklist[k] === true) { a.checklist[k] = true; merged.push(k) }
      if (merged.length) { a.second_pass_confirmed = merged; if (merged.includes('identity_disclosed') || merged.includes('source_disclosed') || merged.includes('ad_disclosed')) a.checklist.notice_before_pitch = a.checklist.notice_before_pitch || b.checklist.notice_before_pitch === true }
    }
  } catch { /* 두 번째 분석이 안 되면 첫 결과 그대로 */ }
  return a
}

/** 저장된 녹취 URL → 분석 (접수·재분석 때 서버가 직접 사용). 실패하면 null */
export async function analyzeRecordingUrl(url: string, filename?: string): Promise<any | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    const a = await analyzeAudio(buf.toString('base64'), mimeFromName(filename || url))
    return isValidAnalysis(a) ? a : null
  } catch (e: any) {
    console.error('analyzeRecordingUrl failed:', e?.message)
    return null
  }
}
