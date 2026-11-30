/**
 * 영업 실적 표기 단위.
 * 2026-12부터 목표·실적을 매출액 기준 '10만원 = 1'로 보여준다. (100만원 → 10, 150만원 → 15, 부가세 제외)
 * 내부 계산(결제율·급여)은 기존 가중 개수(contractWeight, 1개 = 50만원)를 그대로 쓰고 화면에서만 ×5 한다.
 * 목표는 저장 칸을 나눈다: ~11월 goal(개수), 12월~ goal_rev(10만원 단위).
 */
export const REV_FROM = '2026-12'
const UNITS_PER_WEIGHT = 5

export const kstYm = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7)
export const isRevMonth = (ym: string | undefined | null) => String(ym || '').slice(0, 7) >= REV_FROM

/** 가중 개수 → 그 달의 화면 표기값 */
export const qty = (weight: number, ym: string) => Math.round((isRevMonth(ym) ? weight * UNITS_PER_WEIGHT : weight) * 10) / 10
export const qtyText = (weight: number, ym: string) => String(qty(weight, ym))
/** 화면 입력값 → 가중 개수 */
export const toWeight = (shown: number, ym: string) => (isRevMonth(ym) ? shown / UNITS_PER_WEIGHT : shown)
/** 개수 시절 단위어('개'·'건')는 매출 기준 달에는 붙이지 않는다 */
export const cnt = (ym: string, word: string) => (isRevMonth(ym) ? '' : word)

export const goalField = (ym: string) => (isRevMonth(ym) ? 'goal_rev' : 'goal')
/** supply_config 한 사람의 목표를 내부 계산 단위(가중 개수)로 */
export const goalWeight = (cfg: any, ym: string) => toWeight(Number(cfg?.[goalField(ym)]) || 0, ym)
/** 달이 바뀌면 공급수·기존분은 0, 목표만 이어간다 */
export function keepGoals(people: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {}
  Object.entries(people || {}).forEach(([k, v]: [string, any]) => {
    if (v && typeof v === 'object') out[k] = { supplied: 0, base: 0, goal: v.goal ?? 0, goal_rev: v.goal_rev ?? 0 }
  })
  return out
}
