'use client'

import { useEffect, useRef, useState } from 'react'
import { refreshAction } from '@/lib/refreshRule'

const CHECK_EVERY = 60 * 1000          // 시각 확인
const VERSION_EVERY = 5 * 60 * 1000    // 새 버전 확인

/** 켜 둔 화면을 스스로 최신으로 — 기준은 lib/refreshRule */
export default function UpdateGuard() {
  const [ask, setAsk] = useState(false)
  const ref = useRef({ openedAt: Date.now(), version: '', changed: false, checkedAt: 0, touched: Date.now() })

  useEffect(() => {
    const s = ref.current
    s.openedAt = Date.now()
    if (window.location.pathname === '/' || window.location.pathname.startsWith('/login')) return   // 홈페이지·로그인 화면은 제외
    let dead = false

    const typing = () => {
      const el = document.activeElement as HTMLInputElement | null
      return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !!el.value
    }
    const readVersion = async () => {
      s.checkedAt = Date.now()
      try {
        const v = (await (await fetch('/api/version', { cache: 'no-store' })).json()).version
        if (!v) return
        if (!s.version) s.version = v
        else if (v !== s.version) s.changed = true
      } catch { /* 인터넷이 끊겨 있으면 다음에 */ }
    }
    const tick = async () => {
      if (dead) return
      if (!s.version || Date.now() - s.checkedAt >= VERSION_EVERY) await readVersion()
      const act = refreshAction({ now: Date.now(), openedAt: s.openedAt, versionChanged: s.changed, typing: typing(), idleMs: Date.now() - s.touched })
      if (act === 'reload') {
        if (!navigator.onLine) return
        window.location.reload()
      } else if (act === 'ask') setAsk(true)
    }
    const touch = () => { s.touched = Date.now() }
    const wake = () => { if (document.visibilityState === 'visible') tick() }

    tick()
    const timer = setInterval(tick, CHECK_EVERY)
    window.addEventListener('keydown', touch)
    window.addEventListener('pointerdown', touch)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    return () => {
      dead = true
      clearInterval(timer)
      window.removeEventListener('keydown', touch)
      window.removeEventListener('pointerdown', touch)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', wake)
    }
  }, [])

  if (!ask) return null
  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-4 z-[9999] flex items-center gap-3 rounded-full bg-[#0b2140] text-white text-[13px] font-bold shadow-2xl pl-5 pr-2 py-2 whitespace-nowrap">
      CRM 이 업데이트됐습니다
      <button onClick={() => window.location.reload()} className="rounded-full bg-[#E3C781] text-[#0b2140] px-4 py-1.5">새로고침</button>
    </div>
  )
}
