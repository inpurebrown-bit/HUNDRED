/**
 * 발굴 심사 기준 — 하나뿐인 판정 (2026-11-30 대표 지시)
 *  · 승인(approved): 모든 항목이 해당되어야 한다
 *  · 반려(return): 애매하다 → 사유를 남기고, 고쳐서 재심사할 수 있다
 *  · 부결(reject): 우리 규칙을 어겼다 → 재심사 없음
 * AI 는 통화에서 있었던 사실만 뽑고, 판정은 여기서 한다.
 * 저장은 status 'approved' / 'rejected' 그대로이고, 반려·부결 구분은 recording_analysis.review.result 에 둔다.
 */

/** 아웃바운드 고지 6가지(광고·회사명·소재지·출처·수신거부·비용 없음)를 필수로 보기 시작하는 접수일 */
export const OUTBOUND_FROM = '2026-12-01'

export const ANALYSIS_VERSION = 2

/** 자동 판정 스위치 — 대표가 채점 기준을 확정하기 전까지는 끈다(AI 의견만 붙이고 대표가 누른다) */
export const AUTO_JUDGE = false

/** 업체명·업종에 이 말이 있으면 정책자금 제외업종 */
const EXCLUDED_WORDS = /유흥|단란|룸살롱|룸싸롱|나이트클럽|카바레|캬바레|콜라텍|감성주점|도박|사행|성인오락|마사지/
export const reviewLabel = (r: ReviewResult) => (r === 'approved' ? '승인' : r === 'reject' ? '부결' : '반려')

export const CHECK_LABELS: Record<string, string> = {
  ad_disclosed: '광고 안내 고지', identity_disclosed: '회사명 고지', address_disclosed: '소재지 고지',
  source_disclosed: '출처 고지', optout_disclosed: '수신거부 안내', free_disclosed: '비용 없음 안내',
  notice_before_pitch: '설명 전에 고지', purpose_disclosed: '목적 고지',
  needs_check: '니즈 확인', basic_info: '기본정보', cancel_checked: '거절 시 종료',
  check_requirements: '체크요건', closing_done: '클로징', phone_secured: '010 확보',
}

const VIOLATION_LABELS: Record<string, string> = {
  false_claim: '확정·과장 표현', impersonation: '공공기관·금융기관 사칭 또는 관계 암시', free_hook: '지원금·공짜 후킹',
  forced: '억지 유도·번호만 확보', message_promise: '문자·카톡 발송 약속', refusal_ignored: '수신거부 요청 무시',
  hidden_purpose: '통화 목적을 숨기고 대화 끌기', abuse: '반말·욕설·언쟁',
}

export type ReviewResult = 'approved' | 'return' | 'reject'
export interface Review { result: ReviewResult; reasons: string[]; rule: string }

export const isReviewable = (a: any) => !!a && !a.parse_error && !!a.checklist && Number(a.v) >= ANALYSIS_VERSION

export function judgeProspect(a: any, callDate: string, bizText = ''): Review {
  const cl = (a?.checklist || {}) as Record<string, boolean>
  const newRule = callDate >= OUTBOUND_FROM
  const reject: string[] = []
  const back: string[] = []
  const quote = (x: any) => [x?.time, x?.quote ? `"${String(x.quote).slice(0, 60)}"` : ''].filter(Boolean).join(' ')

  // ── 부결: 고쳐도 접수할 수 없는 업종 ──
  const word = String(bizText).match(EXCLUDED_WORDS)?.[0]
  if (word) reject.push(`정책자금 제외업종 (${word}) — 다시 접수할 수 없습니다`)
  else if (a?.excluded_industry?.hit === 'yes') reject.push(`정책자금 제외업종 — ${String(a.excluded_industry.why || '').slice(0, 80)} · 다시 접수할 수 없습니다`)
  else if (a?.excluded_industry?.hit === 'check') back.push(`업종 확인 필요 — ${String(a.excluded_industry.why || '').slice(0, 80)}`)

  // ── 부결: 규칙 위반 ──
  const refusals: any[] = Array.isArray(a?.refusals) ? a.refusals : []
  const pushes = Number(a?.pushes_after_refusal) || 0
  if (refusals.length && pushes >= 2) reject.push(`고객이 거절했는데 ${pushes}번 다시 권유 — ${quote(refusals[0])}`)
  if (refusals.length && a?.final_stance === 'refused') reject.push(`고객이 끝까지 거절한 통화를 접수 — ${quote(refusals[refusals.length - 1])}`)
  // 분명한 위반만 부결, 해석이 갈리는 것(후킹·유도·목적 흐림)은 반려
  for (const v of Array.isArray(a?.violations) ? a.violations : []) {
    const label = VIOLATION_LABELS[v?.type]
    if (!label) continue
    if (['free_hook', 'forced', 'hidden_purpose'].includes(v.type)) back.push(`${label} 의심 — ${quote(v)}`)
    else reject.push(`${label} — ${quote(v)}`)
  }
  const legal = newRule
    ? ['ad_disclosed', 'identity_disclosed', 'address_disclosed', 'source_disclosed', 'optout_disclosed', 'free_disclosed', 'notice_before_pitch']
    : ['identity_disclosed', 'purpose_disclosed', 'source_disclosed']
  const missing = legal.filter(k => !cl[k]).map(k => CHECK_LABELS[k])
  if (missing.length) reject.push(`필수 고지 누락: ${missing.join(', ')}`)

  // ── 반려: 애매함 ──
  if (refusals.length && pushes === 1 && a?.final_stance !== 'refused') back.push(`거절 뒤 한 번 더 권유함 — 고객 의사가 불확실 (${quote(refusals[0])})`)
  else if (refusals.length && pushes < 1 && a?.final_stance !== 'refused') back.push(`거절하는 말이 있었음 — ${quote(refusals[0])}`)
  if (a?.final_stance !== 'refused' && a?.final_stance !== 'agreed') back.push('상담 연결에 분명히 동의하지 않음')
  if (a?.interest !== 'clear') back.push('자금이 필요하다는 고객의 말이 분명하지 않음')
  if (a?.needs_level === '하') back.push('니즈가 낮음')
  const need = ['purpose_disclosed', 'needs_check', 'basic_info', 'check_requirements', 'closing_done', 'phone_secured']
    .filter(k => !cl[k] && !(legal.includes(k)))
  if (need.length) back.push(`확인 안 된 항목: ${need.map(k => CHECK_LABELS[k]).join(', ')}`)
  for (const s of Array.isArray(a?.ambiguous) ? a.ambiguous.slice(0, 3) : []) if (s) back.push(String(s).slice(0, 100))

  const rule = newRule ? '아웃바운드 운영 기준(12/1~)' : '발굴 통화 규칙'
  if (reject.length) return { result: 'reject', reasons: [...reject, ...back], rule }
  if (back.length) return { result: 'return', reasons: back, rule }
  return { result: 'approved', reasons: [], rule }
}

/** 자동 판정을 끈 동안 대표에게 보여 줄 의견 */
export const reviewOpinion = (r: Review) =>
  `[AI 검수 의견: ${reviewLabel(r.result)}]${r.reasons.map((s, i) => `\n${i + 1}. ${s}`).join('')}`

export const reviewComment = (r: Review) =>
  r.result === 'approved' ? '자동 승인 — 모든 항목 충족'
    : `[${r.result === 'reject' ? '부결' : '반려'}] ${r.reasons.map((s, i) => `${i + 1}. ${s}`).join('\n')}`

/** 통화가 나뉜 경우: 충족 항목은 합치고, 거절·위반은 모두 남긴다 (마지막 통화의 의사가 최종) */
export function mergeAnalyses(list: any[]) {
  const ok = list.filter(a => a && !a.parse_error)
  if (ok.length === 0) return null
  if (ok.length === 1) return ok[0]
  const base = [...ok].sort((a, b) => (b.overall_score ?? 0) - (a.overall_score ?? 0))[0]
  const last = ok[ok.length - 1]
  const checklist: Record<string, boolean> = {}
  const info: Record<string, any> = {}
  for (const a of ok) {
    for (const [k, v] of Object.entries(a.checklist || {})) checklist[k] = checklist[k] || !!v
    for (const [k, v] of Object.entries(a.customer_info || {})) if (v != null && v !== '' && info[k] == null) info[k] = v
  }
  const all = (key: string) => ok.flatMap(a => (Array.isArray(a[key]) ? a[key] : []))
  return {
    ...base, checklist, customer_info: info, timeline: all('timeline'),
    v: Math.min(...ok.map(a => Number(a.v) || 0)),
    refusals: all('refusals'), violations: all('violations'), ambiguous: all('ambiguous'),
    pushes_after_refusal: ok.reduce((s, a) => s + (Number(a.pushes_after_refusal) || 0), 0),
    final_stance: last.final_stance,
    interest: ok.some(a => a.interest === 'clear') ? 'clear' : last.interest,
  }
}
