// 가불: 급여일 전에 미리 준 돈. 세전 급여·원천세·인건비는 그대로이고, 실지급액에서만 뺀다
export interface AdvanceItem { date: string; memo: string; amount: number }
export const advanceSum = (list?: AdvanceItem[]) => (list || []).reduce((s, a) => s + (Number(a.amount) || 0), 0)
