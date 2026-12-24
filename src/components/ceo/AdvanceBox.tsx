'use client'

import { advanceSum, type AdvanceItem } from './advance'

// 월 정산 카드의 가불 칸
export default function AdvanceBox({ list, after, yearMonth, onChange }: {
  list?: AdvanceItem[]; after: number; yearMonth: string; onChange: (next: AdvanceItem[]) => void
}) {
  const items = list || []
  const sum = advanceSum(items)
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  const patch = (i: number, p: Partial<AdvanceItem>) => onChange(items.map((a, j) => (j === i ? { ...a, ...p } : a)))
  const inp = 'text-[11px] border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-red-300 text-gray-600'
  return (
    <div className="py-1.5 border-b border-gray-50">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">가불</span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onChange([...items, { date: today.startsWith(yearMonth) ? today : `${yearMonth}-01`, memo: '', amount: 0 }])}
            className="text-[10px] text-red-600 border border-red-200 rounded px-1.5 py-0.5 hover:bg-red-50">+ 추가</button>
          <span className="text-xs font-semibold text-red-600">{sum > 0 ? `-${sum.toLocaleString('ko-KR')}원` : '-'}</span>
        </div>
      </div>
      {items.map((a, i) => (
        <div key={i} className="flex items-center gap-1.5 mt-1.5">
          <input type="date" value={a.date} onChange={e => patch(i, { date: e.target.value })} className={`w-[108px] ${inp}`} />
          <input type="text" value={a.memo} placeholder="내용" onChange={e => patch(i, { memo: e.target.value })} className={`flex-1 min-w-0 ${inp}`} />
          <input type="text" inputMode="numeric" value={a.amount ? a.amount.toLocaleString('ko-KR') : ''} placeholder="금액"
            onChange={e => patch(i, { amount: parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0 })} className={`w-24 text-right ${inp}`} />
          <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-red-300 hover:text-red-500 text-xs">✕</button>
        </div>
      ))}
      {sum > 0 && (
        <div className="flex items-center justify-between mt-2 rounded-lg bg-red-50 px-2 py-1.5">
          <span className="text-[11px] font-semibold text-gray-600">가불 뺀 실지급액</span>
          <span className={`text-xs font-black ${after - sum < 0 ? 'text-red-600' : 'text-gray-800'}`}>{(after - sum).toLocaleString('ko-KR')}원</span>
        </div>
      )}
    </div>
  )
}
