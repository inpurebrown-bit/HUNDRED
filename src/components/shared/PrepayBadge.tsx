'use client'

import { prepayDeal, oldFeeBalance } from '@/lib/dealKind'

const man = (n: number) => (Math.round(n / 1000) / 10).toLocaleString('ko-KR') + '만'

/** 이름 옆에 붙는 작은 표시: 선금·잔금 + 남은 잔금 */
export function PrepayChip({ details, small = false }: { details: any; small?: boolean }) {
  const p = prepayDeal(details)
  const old = p ? null : oldFeeBalance(details)
  const size = small ? 'text-[8px] px-1' : 'text-[10px] px-2'
  if (old) return (
    <span className="inline-flex items-center gap-1 shrink-0 align-middle">
      <span className={`${size} py-0.5 rounded-full font-bold bg-gray-500 text-white whitespace-nowrap`}>수수료</span>
      <span className={`${size} py-0.5 rounded-full font-bold whitespace-nowrap ${old.done ? 'bg-gray-100 text-gray-600' : 'bg-orange-500 text-white'}`}>{old.done ? '잔금 완료' : `잔금 ${man(old.remain)}`}</span>
    </span>
  )
  if (!p) return null
  return (
    <span className="inline-flex items-center gap-1 shrink-0 align-middle">
      <span className={`${size} py-0.5 rounded-full font-bold bg-emerald-600 text-white whitespace-nowrap`}>선금·잔금</span>
      <span className={`${size} py-0.5 rounded-full font-bold whitespace-nowrap ${p.done ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>{p.done ? '잔금 완료' : `잔금 ${man(p.remain)}`}</span>
    </span>
  )
}

/** 카드 안에 넣는 띠: 총액 · 선금 · 남은 잔금 */
export function PrepayBanner({ details, className = '' }: { details: any; className?: string }) {
  const p = prepayDeal(details)
  if (!p) return null
  return (
    <div className={`rounded-xl border-2 border-emerald-500 bg-emerald-50 px-3 py-2 ${className}`}>
      <p className="text-[11px] font-black text-emerald-800">선금·잔금 계약 <span className="font-normal text-gray-500">· 부가세 별도</span></p>
      <div className="grid grid-cols-3 gap-1.5 mt-1 text-center">
        {([['총액', p.total], ['선금 입금', p.prepaid + p.paidExtra], [p.done ? '잔금' : '남은 잔금', p.done ? 0 : p.remain]] as const).map(([label, v], i) => (
          <div key={label} className="bg-white rounded-lg py-1">
            <p className="text-[9px] text-gray-400">{i === 1 && p.paidExtra > 0 ? '받은 금액' : label}</p>
            <p className={`text-[12px] font-black tabular-nums ${i === 2 && !p.done ? 'text-rose-600' : 'text-[#0b2140]'}`}>{i === 2 && p.done ? '완료' : man(v)}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
