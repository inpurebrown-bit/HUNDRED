'use client'

import { useEffect, useState } from 'react'
import { NoticeHead, ScamBody, BrokerBody, FeeBody } from './NoticeCards'

// 홈페이지 첫 화면 오른쪽 "알림존" — 안내 팝업과 똑같은 내용을 작게 슬라이드로 보여 준다 (대표 지시 2026-12-14)
const KEYS = ['scam', 'broker', 'fee'] as const
const INTERVAL = 6500

export default function NoticeZone({ mobile = false }: { mobile?: boolean }) {
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(true)
  const n = KEYS.length
  const go = (i: number) => setIdx((i + n) % n)

  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setIdx(i => (i + 1) % n), INTERVAL)
    return () => clearTimeout(t)
  }, [idx, playing, n])

  const btn = 'w-7 h-7 rounded-full border border-white/35 bg-white/10 hover:bg-white/25 text-white text-[11px] flex items-center justify-center transition-colors'
  const k = KEYS[idx]

  return (
    <div className={mobile ? "lg:hidden w-full max-w-[420px] mx-auto" : "hidden lg:block w-[330px] shrink-0 ml-auto"} aria-label="알림존">
      <div className="flex items-center justify-between mb-2">
        <p className="text-white font-black text-[14px] tracking-wide">알림존</p>
        <div className="flex items-center gap-1.5">
          <span className="text-[12px] tabular-nums text-white/80 mr-1"><b className="text-white">{idx + 1}</b> <span className="text-white/45">/ {n}</span></span>
          <button type="button" aria-label="이전 안내" className={btn} onClick={() => go(idx - 1)}>‹</button>
          <button type="button" aria-label={playing ? '자동 넘김 멈춤' : '자동 넘김 재생'} className={btn} onClick={() => setPlaying(p => !p)}>{playing ? '❚❚' : '▶'}</button>
          <button type="button" aria-label="다음 안내" className={btn} onClick={() => go(idx + 1)}>›</button>
        </div>
      </div>
      <div key={k} className="flex flex-col h-[410px] rounded-xl overflow-hidden border border-white/25 bg-white shadow-[0_24px_60px_-20px_rgba(0,0,0,.7)]" style={{ animation: 'hcZoneIn .45s ease both' }}>
        <style>{`@keyframes hcZoneIn { from { opacity: 0; transform: translateX(14px) } to { opacity: 1; transform: none } }`}</style>
        <NoticeHead k={k} compact />
        {k === 'scam' ? <ScamBody /> : k === 'broker' ? <BrokerBody /> : <FeeBody />}
      </div>
    </div>
  )
}
