'use client'

import { useEffect, useState } from 'react'

// 홈페이지 첫 화면 오른쪽 "알림존" — 안내 팝업 3종을 슬라이드로 넘겨 보여 준다 (대표 지시 2026-12-14)
const CARDS = [
  { src: '/images/notice-fee.png', alt: '대출 승인금액의 퍼센트로 수수료를 받는 업체, 계약 전 꼭 확인하세요' },
  { src: '/images/notice-scam.png', alt: '헌드레드컨설팅 사칭에 유의하세요' },
  { src: '/images/notice-broker.png', alt: '정책자금 불법 브로커, 꼭 확인하세요 — 소상공인시장진흥공단 안내' },
]
const INTERVAL = 5500

export default function NoticeZone() {
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(true)
  const n = CARDS.length
  const go = (i: number) => setIdx((i + n) % n)

  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setIdx(i => (i + 1) % n), INTERVAL)
    return () => clearTimeout(t)
  }, [idx, playing, n])

  const btn = 'w-8 h-8 rounded-full border border-white/35 bg-white/10 hover:bg-white/25 text-white text-xs flex items-center justify-center transition-colors'

  return (
    <div className="hidden lg:block w-[500px] shrink-0 ml-auto" aria-label="알림존">
      <div className="flex items-center justify-between mb-2.5">
        <p className="text-white font-black text-[15px] tracking-wide">알림존</p>
        <div className="flex items-center gap-2">
          <span className="text-[13px] tabular-nums text-white/80 mr-1"><b className="text-white">{idx + 1}</b> <span className="text-white/45">/ {n}</span></span>
          <button type="button" aria-label="이전 안내" className={btn} onClick={() => go(idx - 1)}>‹</button>
          <button type="button" aria-label={playing ? '자동 넘김 멈춤' : '자동 넘김 재생'} className={btn} onClick={() => setPlaying(p => !p)}>{playing ? '❚❚' : '▶'}</button>
          <button type="button" aria-label="다음 안내" className={btn} onClick={() => go(idx + 1)}>›</button>
        </div>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-white/25 shadow-[0_24px_60px_-20px_rgba(0,0,0,.7)] bg-white" style={{ aspectRatio: '1120 / 640' }}>
        <div className="flex h-full transition-transform duration-700 ease-[cubic-bezier(.65,0,.35,1)]" style={{ width: `${n * 100}%`, transform: `translateX(-${(idx * 100) / n}%)` }}>
          {CARDS.map(c => (
            <div key={c.src} className="h-full" style={{ width: `${100 / n}%` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.src} alt={c.alt} className="w-full h-full object-cover block" draggable={false} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
