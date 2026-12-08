// 녹취 정리 → 제안서 내용 만들기 (Gemini). 서버에서만 쓴다
import { GoogleGenerativeAI } from '@google/generative-ai'
import { GoogleAIFileManager, FileState } from '@google/generative-ai/server'
import { TECH_ROADMAP } from './roadmap'
import { hasBanned, normalizeProposal, normalizePatents, type PatentIdea, type ProposalData } from './types'

const MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite']
const INLINE_LIMIT = 14 * 1024 * 1024

async function runJson(parts: any[], temperature: number, budgetMs = 100_000) {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('AI 키가 설정되어 있지 않습니다')
  const genAI = new GoogleGenerativeAI(key)
  const started = Date.now()
  let last: any
  for (const name of MODELS) {
    const left = budgetMs - (Date.now() - started)
    if (left < 10_000) break
    try {
      const model = genAI.getGenerativeModel({ model: name, generationConfig: { temperature, responseMimeType: 'application/json', maxOutputTokens: 16000 } }, { timeout: Math.min(70_000, left) })
      const text = (await model.generateContent(parts)).response.text().trim()
      return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || text)
    } catch (e) { last = e }
  }
  throw last || new Error('AI 응답이 없습니다. 잠시 후 다시 눌러 주세요.')
}

const SUMMARY_PROMPT = `첨부는 경영컨설팅 회사 영업 담당자와 사업자 대표의 상담 녹취입니다. 들리는 사실만 정리해 JSON 으로 답하세요.
{"business":"무엇을 파는 어떤 사업인지","strengths":["대표가 말한 강점·보유 자산"],"numbers":["대표가 말한 수치(매출·직원·업력·거래처 등) 원문 그대로"],"needs":["대표가 원하거나 걱정하는 것"],"plans":["대표가 말한 앞으로의 계획·아이디어"],"agreed":["상담에서 서로 하기로 한 것"],"questions":["대표가 물었던 것"],"cautions":["연체·체납·소송 등 진행에 영향을 줄 말"]}
말하지 않은 것은 만들지 말고 빈 배열로 두세요. 주민등록번호·계좌번호·비밀번호는 적지 마세요.`

export async function summarizeRecording(buf: Buffer, mimeType: string, name: string) {
  if (buf.length <= INLINE_LIMIT) return runJson([{ inlineData: { data: buf.toString('base64'), mimeType } }, SUMMARY_PROMPT], 0)
  // 긴 녹취는 파일로 올린 뒤 읽는다 (Google 쪽 파일은 끝나면 바로 지운다)
  const files = new GoogleAIFileManager(process.env.GEMINI_API_KEY!)
  const up = await files.uploadFile(buf, { mimeType, displayName: name })
  try {
    let f = up.file
    for (let i = 0; i < 30 && f.state === FileState.PROCESSING; i++) { await new Promise(r => setTimeout(r, 2000)); f = await files.getFile(f.name) }
    if (f.state !== FileState.ACTIVE) throw new Error('녹취 파일을 읽지 못했습니다')
    return await runJson([{ fileData: { fileUri: f.uri, mimeType } }, SUMMARY_PROMPT], 0)
  } finally { await files.deleteFile(up.file.name).catch(() => {}) }
}

// 인증·제도 설명은 여기 적은 사실만 쓴다 (AI 가 배점·한도·기간을 지어내지 않도록)
const CERT_FACTS = `- 벤처기업확인(혁신성장형): 기술의 혁신성과 사업의 성장성을 평가. 준비 = 지식재산, 연구개발 조직, 사업계획서.
- 연구개발전담부서: 연구전담요원(자격 요건 있음)과 연구공간이 필요. 신고 후 유지 관리.
- 기업부설연구소: 전담부서보다 인원 요건이 크다.
- 이노비즈(기술혁신형)·메인비즈(경영혁신형): 업력 3년 이상 기업 대상.
- 특허 가출원(임시명세서): 출원일을 먼저 확보하는 방법. 1년 2개월 안에 정규출원으로 전환해야 한다. 출원 절차는 변리사가 한다. 우리는 기술자료를 작성해 전달한다.
- 정책자금 기관: 소상공인시장진흥공단(직접대출), 중소벤처기업진흥공단(직접대출), 신용보증기금·기술보증기금·지역신용보증재단(보증).`

// 업체별 추천 특허 (영업 제안서와 관리팀 카드가 같은 목록을 쓴다)
export async function buildPatents(input: { incall: Record<string, any>; summary?: any; item?: any }): Promise<{ list: PatentIdea[]; note: string }> {
  const raw = await runJson([`당신은 헌드레드컨설팅의 컨설턴트입니다. 아래 업체가 실제로 하는 일에서 출발해, 출원을 검토할 특허를 추천 순서대로 1~3건 정리하세요. 대표님과 직원이 바로 알아듣는 쉬운 말로 씁니다.
[규칙]
- [인콜일지]·[상담 녹취 정리]에 있는 사업에만 근거합니다. 없는 기술·설비·거래처를 가진 것처럼 쓰지 않습니다. 아직 없는 것은 "만들 계획"으로 씁니다.
- field 는 [전략기술로드맵]의 분야 이름, fieldItem 은 그 분야의 품목을 글자 그대로 씁니다. 맞는 품목이 없으면 그 특허는 빼세요.
- 등록·승인·선정·점수·한도를 약속하지 않습니다.
- 화면 한 줄에 담기게 짧게: title 30자, tech 80자, link 70자, use 35자 안.
- 음식점·소매처럼 기술 특허가 어울리지 않으면 억지로 만들지 말고 list 를 빈 배열로 두고, note 에 대신 챙길 권리(상표·디자인 등)를 한두 문장으로 씁니다.
[JSON]
{"list":[{"title":"발명 명칭(…하는 방법 / …시스템)","tech":"무엇을 특허로 내는지: 입력→처리→결과가 보이게 한두 문장","field":"","fieldItem":"","link":"대표님 사업 어디에 붙는지: 지금 하는 어떤 제품·서비스에 넣어 무엇이 달라지는지","use":"출원 뒤 어디에 쓰는지(연구조직·벤처확인 준비, 기술평가 설명, 영업 자료 등)","when":"출원 검토 시점(예: 1순위·1개월 안)","check":"출원 전에 확인할 것(이미 공개했는지, 직접 만든 내용인지 등)"}],"note":""}
${input.item ? '[제안서의 추천 아이템 — 1순위 특허는 이 아이템과 이어지게]\n' + JSON.stringify(input.item) + '\n' : ''}[전략기술로드맵]
${TECH_ROADMAP.slice(0, 9000)}
[인콜일지]
${JSON.stringify(input.incall)}
[상담 녹취 정리]
${input.summary ? JSON.stringify(input.summary) : '(없음)'}`], 0.3, 90_000)
  return { list: normalizePatents(raw?.list), note: String(raw?.note || '').slice(0, 300) }
}

function prompt(input: Record<string, any>) {
  return `당신은 헌드레드컨설팅의 시니어 컨설턴트입니다. 영업 담당자가 사업자 대표님 앞에서 화면으로 보여 주며 설명할 "성장 전략 제안서" 내용을 JSON 으로 만드세요.
문장은 짧고 힘 있게, 대표님이 바로 이해할 쉬운 말로. 이 업체에만 해당하는 구체적인 내용을 쓰고, 어느 업체에나 맞는 일반론은 쓰지 않습니다.

[반드시 지킬 것]
- 사실은 [인콜일지]와 [상담 녹취 정리]에 있는 것만. 없는 수치·경력·거래처를 만들지 않습니다. 없는 항목은 말하지 말고 빼세요("자료 없음, 미확인" 같은 말 금지).
- 들은 것보다 크게 쓰지 않습니다. 예: "반응이 좋다"를 "검증·실증·높은 만족도"로, "하고 싶다"를 "확보·보유"로 바꾸지 않습니다. 계획은 계획으로 씁니다.
- 승인·선정·한도·금리·기간을 약속하지 않습니다. "무조건, 보장, 확실히" 금지. 자금 금액 추정치를 쓰지 않습니다.
- 수수료·성공보수 금액 언급 금지(비용 쪽은 화면이 따로 만듭니다).
- 인증·제도 설명은 [제도 사실]만 사용. 배점·합격률·한도 같은 숫자 금지.
- 업종·상황에 맞지 않는 인증은 넣지 않습니다. 음식점·소매처럼 기술 아이템이 어울리지 않으면 억지로 만들지 말고 item 을 null, nextItems 를 빈 배열로.
- item 을 만들 때 field 는 [전략기술로드맵]의 분야 이름, fieldItem 은 그 분야의 품목을 글자 그대로 씁니다. 이 업체가 실제로 하는 일에서 출발한 아이템이어야 합니다.
- 금융업·부동산임대 등 정책자금 제외업종이면 funds 를 비웁니다. 연체·체납 말이 있으면 funds.check 에 "먼저 정리할 것"으로 씁니다.
- 신청·접수는 대표님 명의입니다. 우리가 대신 신청한다고 쓰지 않습니다.
- 대표님 개인의 신용점수·기존 대출 세부·세금 문제는 화면에 크게 드러내지 않습니다(talk 에만).

[JSON 형식]
{"industry":"", "headline":"표지 부제 한 줄(무엇에서 무엇으로)", "summaryLine":"현황을 한 문장 제목으로",
"agreements":[{"label":"진행 범위","title":"","desc":""}],  // 상담에서 확인한 방향 3~4개
"profile":[{"k":"주력 사업","v":""}],  // 3~6줄
"stats":[{"value":"약 3억 원","label":"2025년 매출"}],  // 입력에 있는 수치만 0~3개
"tasks":[{"title":"","desc":""}],  // 지금 풀어야 할 것 3개
"growth":[{"label":"현재","title":"","desc":""},{"label":"1단계","title":"","desc":""},{"label":"2단계","title":"","desc":""},{"label":"목표","title":"","desc":""}],
"item":{"name":"","oneLine":"","field":"","fieldItem":"","why":"로드맵·정책 방향과 맞는 이유","input":{"title":"","desc":""},"process":{"title":"","desc":""},"output":{"title":"","desc":""},"modules":[{"title":"","desc":""}],"strengths":[{"title":"","desc":""}]},  // modules 4개, strengths 4개(이 대표님이라서 가능한 이유)
"nextItems":[{"item":"","field":"","when":""}],  // 3~5개, 추천 순
"certs":[{"name":"","why":"이 업체에 왜 필요한지","now":"지금 상태(입력에 근거, 모르면 '검토 예정')","prepare":"준비할 것"}],
"funds":[{"org":"기관","target":"검토할 자금 종류","check":"대표님과 확인할 요건"}],
"schedule":[{"when":"1개월 차","what":""}],  // 4~5단계, 12개월 흐름
"clientTodo":[{"who":"노무사 / 세무사 / 대표님","what":""}],
"talk":{"cover":"","agree":"","profile":"","tasks":"","growth":"","item":"","how":"","strength":"","cert":"","fund":"","plan":"","terms":""}  // 영업 담당자용 설명 대본: 각 쪽에서 대표님께 말할 2~3문장, 예상 질문과 답 포함 가능
}

[제도 사실]
${CERT_FACTS}

[전략기술로드맵]
${TECH_ROADMAP.slice(0, 9000)}

[인콜일지]
${JSON.stringify(input.incall)}

[상담 녹취 정리]
${input.summary ? JSON.stringify(input.summary) : '(녹취 없음 — 인콜일지만 사용)'}

[영업 담당자 메모]
${input.memo || '(없음)'}`
}

export async function buildProposal(input: { incall: Record<string, any>; summary?: any; memo?: string; company: string; ceo: string; industry: string }): Promise<ProposalData> {
  let raw = await runJson([prompt(input)], 0.5, 130_000)
  if (hasBanned(raw)) {
    try { raw = await runJson([prompt(input) + '\n\n[다시 작성] 직전 결과에 약속·단정 표현이나 "자료 없음"류 표현이 있었습니다. 그런 말 없이 다시 만드세요.'], 0.3, 100_000) } catch { /* 아래에서 문장 단위로 걸러낸다 */ }
  }
  return normalizeProposal(raw, input)
}
