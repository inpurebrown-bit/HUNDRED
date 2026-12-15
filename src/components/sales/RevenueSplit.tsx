'use client'

import { buildSalesV2Map } from '@/lib/payrollV2'

// 영업팀 매출 4종 표기 (대표 지시 2026-12-15): 선금매출 / 인증매출 / 총매출(= 선금 + 인증, 잔금 제외) / 잔금매출
// 네이트온 팀 보고에는 "총매출"만 올린다.
const won = (n: number) => Math.round(n).toLocaleString() + '원'

export function revenueSplit(customers: any[], ym: string, name: string) {
  const map = buildSalesV2Map(customers, ym)
  const key = Object.keys(map).find(k => k === name || k.includes(name) || name.includes(k))
  const b = key ? map[key] : undefined
  const prepay = b?.prepayFund || 0
  const cert = b?.prepayCert || 0
  const balance = (b?.balanceFund || 0) + (b?.balanceCert || 0)
  return { prepay, cert, balance, total: prepay + cert }
}

export default function RevenueSplit({ customers, ym, name }: { customers: any[]; ym: string; name: string }) {
  const r = revenueSplit(customers, ym, name)
  const cells = [
    { label: '선금매출', value: r.prepay, cls: 'text-emerald-600', bg: 'bg-gray-50' },
    { label: '인증매출', value: r.cert, cls: 'text-teal-600', bg: 'bg-gray-50' },
    { label: '총매출', value: r.total, cls: 'text-[#8a6d1f]', bg: 'bg-[#C5A258]/10 border border-[#C5A258]/40', note: '선금 + 인증 · 팀 보고용' },
    { label: '잔금매출', value: r.balance, cls: 'text-sky-600', bg: 'bg-gray-50', note: '총매출에 미포함' },
  ]
  return (
    <div className="bg-white border border-gray-200 rounded-xl px-4 py-3">
      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-2">{ym} 매출 (부가세 제외)</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {cells.map(c => (
          <div key={c.label} className={`${c.bg} rounded-lg px-3 py-2 text-center`}>
            <p className="text-[9px] text-gray-500 mb-0.5 font-semibold">{c.label}</p>
            <p className={`text-sm font-black ${c.cls}`}>{c.value > 0 ? won(c.value) : '—'}</p>
            {c.note && <p className="text-[8px] text-gray-400 mt-0.5">{c.note}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}
