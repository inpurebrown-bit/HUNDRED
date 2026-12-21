'use client'

import { useEffect, useState } from 'react'
import type { PatentIdeas } from '@/lib/proposal/types'

// 관리팀 인콜카드의 "추천 특허" 탭 — 이 업체에 맞는 특허와 사업 연결 방법
export default function PatentList({ customerId: cid0, caseId }: { customerId: string; caseId?: string }) {
  // 카드에 고객 연결이 비어 있어도 서버가 관리팀 카드로 영업 인콜카드를 찾는다(전화번호·업체명)
  const customerId = cid0 || (caseId ? 'case:' + caseId : '')
  const [data, setData] = useState<PatentIdeas | null>(null)
  const [loading, setLoading] = useState(!!customerId)
  const [making, setMaking] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!customerId) return
    let dead = false
    setLoading(true)
    fetch('/api/patents?customerId=' + encodeURIComponent(customerId)).then(r => r.json()).then(j => {
      if (dead) return
      if (j.error) setErr(j.error); else setData(j.patents)
    }).catch(() => !dead && setErr('불러오지 못했습니다')).finally(() => !dead && setLoading(false))
    return () => { dead = true }
  }, [customerId])

  async function make() {
    setMaking(true); setErr('')
    try {
      const r = await fetch('/api/patents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerId }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || '만들지 못했습니다')
      setData(j.patents)
    } catch (e: any) { setErr(e?.message || '만들지 못했습니다') }
    setMaking(false)
  }

  if (!customerId) return <p className="text-xs text-gray-400 py-4">영업 인콜카드가 연결되지 않은 업체라 특허 목록을 만들 수 없습니다.</p>
  if (loading) return <p className="text-xs text-gray-400 py-4">불러오는 중…</p>

  return (
    <div className="space-y-2" onClick={e => e.stopPropagation()}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-gray-400">{data ? `${data.savedAt.slice(0, 10)} · AI 추천안` : '아직 만든 목록이 없습니다'}</p>
        <button type="button" onClick={make} disabled={making} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#0b2140] text-white disabled:opacity-50">{making ? '만드는 중… 1분' : data ? '다시 만들기' : '특허 목록 만들기'}</button>
      </div>
      {err && <p className="text-xs font-bold text-red-600">{err}</p>}
      {data?.note && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">{data.note}</p>}
      {data?.list.map((p, i) => (
        <div key={i} className="rounded-xl border border-gray-200 overflow-hidden">
          <div className="bg-[#0b2140] px-3 py-2">
            <p className="text-[10px] font-bold text-[#C5A258]">특허 {i + 1}{p.when ? ` · ${p.when}` : ''}</p>
            <p className="text-[13px] font-bold text-white leading-snug">{p.title}</p>
            <p className="text-[10px] text-[#e6cf94] mt-0.5">로드맵 {p.field} › {p.fieldItem}</p>
          </div>
          <dl className="px-3 py-2 space-y-1 text-[11.5px] leading-snug">
            {([['무엇을', p.tech], ['사업 연결', p.link], ['활용', p.use], ['확인', p.check]] as const).filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex gap-2"><dt className={`w-14 shrink-0 font-bold ${k === '사업 연결' ? 'text-[#8a6d2b]' : 'text-gray-400'}`}>{k}</dt><dd className={`min-w-0 text-gray-700 break-words ${k === '사업 연결' ? 'font-semibold' : ''}`}>{v}</dd></div>
            ))}
          </dl>
        </div>
      ))}
      {!!data?.list.length && <p className="text-[10px] text-gray-400">출원은 변리사가 진행합니다. 고객에게 말하기 전에 사실과 맞는지 확인하세요.</p>}
    </div>
  )
}
