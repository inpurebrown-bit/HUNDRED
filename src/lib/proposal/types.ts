// 영업 제안서(대표님께 보여 주는 화면·PDF) 자료 구조 — 2026-12-01 대표 지시

export interface Card { title: string; desc: string; label?: string }
// 추천 특허: 무슨 특허를, 로드맵 어디에 맞춰, 대표님 사업 어디에 연결하는지
export interface PatentIdea { title: string; tech: string; field: string; fieldItem: string; link: string; use: string; when: string; check: string }
export interface PatentIdeas { list: PatentIdea[]; note: string; savedAt: string; by: string }
export interface ProposalData {
  company: string
  ceo: string
  industry: string
  headline: string                 // 표지 부제
  summaryLine: string              // 현황 한 줄
  agreements: Card[]               // 상담에서 확인한 방향
  profile: { k: string; v: string }[]
  stats: { value: string; label: string }[]
  tasks: Card[]                    // 지금 풀어야 할 것
  growth: Card[]                   // label=단계
  item: null | {
    name: string; oneLine: string
    field: string; fieldItem: string; why: string
    input: Card; process: Card; output: Card
    modules: Card[]; strengths: Card[]
  }
  nextItems: { item: string; field: string; when: string }[]
  certs: { name: string; why: string; now: string; prepare: string }[]
  patents?: PatentIdea[]
  funds: { org: string; target: string; check: string }[]
  schedule: { when: string; what: string }[]
  clientTodo: { who: string; what: string }[]
  talk: Record<string, string>     // 쪽 이름 → 영업 담당자 설명 대본 (고객 화면·PDF 에는 나오지 않음)
}
export interface ProposalFee { prepay?: number; balance?: number }
export interface SavedProposal { data: ProposalData; fee?: ProposalFee; summary?: any; savedAt: string; by: string; manager?: string; managerPhone?: string }

const s = (v: any, n = 300) => String(v ?? '').trim().slice(0, n)
const arr = (v: any, n: number) => (Array.isArray(v) ? v.slice(0, n) : [])
const card = (c: any): Card => ({ title: s(c?.title, 60), desc: s(c?.desc, 220), ...(c?.label ? { label: s(c.label, 30) } : {}) })
const has = (c: Card) => !!(c.title || c.desc)

// 약속·단정으로 읽히는 말, 자료가 없다는 말은 고객 화면에 내보내지 않는다
const BANNED = /(무조건|100\s?%|보장(합니다|해|됩니다)|확실(히|하게)\s?(승인|나옵|선정)|반드시\s?(승인|선정|나옵)|승인(됩니다|이 납니다)|성공\s?보수\s?\d|수수료\s?\d|자료\s?(가\s?)?없|미확인|확인\s?불가|산정\s?불가)/
export const hasBanned = (v: unknown) => BANNED.test(JSON.stringify(v ?? ''))
const clean = <T,>(v: T): T => {
  if (typeof v === 'string') return (BANNED.test(v) ? v.split(/(?<=[.!?다])\s+/).filter(x => !BANNED.test(x)).join(' ') : v) as T
  if (Array.isArray(v)) return v.map(clean) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) as T
  return v
}

export function normalizePatents(raw: any): PatentIdea[] {
  return clean(arr(raw, 3).map((p: any) => ({ title: s(p?.title, 70), tech: s(p?.tech, 160), field: s(p?.field, 40), fieldItem: s(p?.fieldItem, 60), link: s(p?.link, 160), use: s(p?.use, 120), when: s(p?.when, 40), check: s(p?.check, 120) })).filter(p => p.title))
}

export function normalizeProposal(raw: any, base: { company: string; ceo: string; industry: string }): ProposalData {
  const it = raw?.item
  const d: ProposalData = {
    company: base.company, ceo: base.ceo, industry: s(raw?.industry || base.industry, 60),
    headline: s(raw?.headline, 70), summaryLine: s(raw?.summaryLine, 60),
    agreements: arr(raw?.agreements, 4).map(card).filter(has),
    profile: arr(raw?.profile, 6).map((p: any) => ({ k: s(p?.k, 20), v: s(p?.v, 120) })).filter(p => p.k && p.v),
    stats: arr(raw?.stats, 3).map((p: any) => ({ value: s(p?.value, 18), label: s(p?.label, 40) })).filter(p => p.value),
    tasks: arr(raw?.tasks, 3).map(card).filter(has),
    growth: arr(raw?.growth, 4).map(card).filter(has),
    item: it && s(it.name) ? {
      name: s(it.name, 60), oneLine: s(it.oneLine, 120), field: s(it.field, 40), fieldItem: s(it.fieldItem, 60), why: s(it.why, 220),
      input: card(it.input), process: card(it.process), output: card(it.output),
      modules: arr(it.modules, 4).map(card).filter(has), strengths: arr(it.strengths, 4).map(card).filter(has),
    } : null,
    nextItems: arr(raw?.nextItems, 5).map((p: any) => ({ item: s(p?.item, 60), field: s(p?.field, 40), when: s(p?.when, 60) })).filter(p => p.item),
    certs: arr(raw?.certs, 4).map((p: any) => ({ name: s(p?.name, 30), why: s(p?.why, 120), now: s(p?.now, 60), prepare: s(p?.prepare, 140) })).filter(p => p.name),
    patents: normalizePatents(raw?.patents),
    funds: arr(raw?.funds, 5).map((p: any) => ({ org: s(p?.org, 30), target: s(p?.target, 80), check: s(p?.check, 120) })).filter(p => p.org),
    schedule: arr(raw?.schedule, 5).map((p: any) => ({ when: s(p?.when, 24), what: s(p?.what, 120) })).filter(p => p.what),
    clientTodo: arr(raw?.clientTodo, 4).map((p: any) => ({ who: s(p?.who, 24), what: s(p?.what, 100) })).filter(p => p.what),
    talk: Object.fromEntries(Object.entries(raw?.talk || {}).map(([k, v]) => [k, s(v, 500)])),
  }
  return clean(d)
}
