// 크레딧포유의 "보증서"와 "은행 대출"은 같은 돈이다 (2026-12-23 대표 지시).
// 은행이 총액을 대출하고 보증기관이 보증비율만큼 보증서를 끊으므로, 합계에는 은행 대출만 넣고 보증서는 따로 표시한다.
// 짝: 실행일이 같거나 3일 이내이고 보증액이 대출액 이하.
export type PairItem = { loanType: string; institution: string; date: string; amountWan: number; category: string; skipped?: boolean; isGuarantee?: boolean; pairNote?: string }

const isGuarantee = (x: PairItem) => /지급보증\(3021\)|지보\(3011\)/.test(x.loanType || '')
const bank = (x: PairItem) => String(x.institution || '').split('[')[0].trim()
const days = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86400000
const man = (won: number) => (Math.round(won / 1000) / 10).toLocaleString('ko-KR') + '만원'   // amountWan 은 '원' 단위

export function pairGuarantees<T extends PairItem>(items: T[]): T[] {
  const out = (items || []).map(x => ({ ...x, skipped: isGuarantee(x), isGuarantee: isGuarantee(x), pairNote: '' }))
  const used = new Set<number>()
  out.forEach(g => {
    if (!g.isGuarantee) return
    let best = -1, score = Infinity
    out.forEach((l, i) => {
      if (l.isGuarantee || used.has(i) || days(g.date, l.date) > 3) return
      const running = /운전자금|시설자금/.test(l.loanType) || l.category === '정책자금'
      if (l.amountWan < g.amountWan && !running) return
      const s = days(g.date, l.date) * 100 + (running ? 0 : 10) + (l.amountWan >= g.amountWan ? l.amountWan / g.amountWan : 5)
      if (s < score) { score = s; best = i }
    })
    if (best < 0) { g.pairNote = '보증서 · 합계 제외 (짝 대출 확인 필요)'; return }
    used.add(best)
    const l = out[best]
    const ratio = l.amountWan >= g.amountWan ? ` (${Math.round(g.amountWan / l.amountWan * 100)}%)` : ''
    l.pairNote = `${bank(g)} 보증 ${man(g.amountWan)}${ratio}`
    g.pairNote = `${bank(l)} 대출에 대한 보증서 · 합계 제외`
  })
  return out
}

export function creditTotals<T extends PairItem>(items: T[]) {
  const paired = pairGuarantees(items)
  const loans = paired.filter(x => !x.skipped)
  const summary: Record<string, { totalWan: number; count: number }> = {}
  for (const x of loans) { (summary[x.category] ||= { totalWan: 0, count: 0 }); summary[x.category].totalWan += x.amountWan; summary[x.category].count++ }
  return { items: paired, loans, guarantees: paired.filter(x => x.skipped), totalDebt: loans.reduce((a, x) => a + x.amountWan, 0), summary }
}
