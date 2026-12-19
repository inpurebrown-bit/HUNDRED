'use client'

import { useEffect, useState } from 'react'
import { NoticeHead, ScamBody, BrokerBody, FeeBody } from './NoticeCards'

// 홈페이지 첫 화면 안내 팝업 2개 — 한 번에 닫기 / 하루 동안 보지 않기
// 닫으면 그 브라우저를 닫을 때까지는 다시 뜨지 않는다 (들어올 때마다 뜨는 불편 방지)
const DAY = 24 * 60 * 60 * 1000
const KEYS = { scam: 'hc_notice_scam_until', broker: 'hc_notice_broker_until', fee: 'hc_notice_fee_until' }
const SESSION_KEY = 'hc_notice_closed_session'

function hiddenNow(key: string): boolean {
  try { return Number(localStorage.getItem(key) || 0) > Date.now() } catch { return false }
}
function hideOneDay(key: string) {
  try { localStorage.setItem(key, String(Date.now() + DAY)) } catch { /* 저장 불가 시 이번만 닫힘 */ }
}
function closedThisSession(): boolean {
  try { return sessionStorage.getItem(SESSION_KEY) === '1' } catch { return false }
}
function markClosedThisSession() {
  try { sessionStorage.setItem(SESSION_KEY, '1') } catch { /* 저장 불가 */ }
}

const CARD = 'w-full max-w-[340px] h-full rounded-2xl overflow-hidden bg-white shadow-[0_30px_70px_-25px_rgba(11,18,32,.6)] flex flex-col'

export default function NoticePopups() {
  const [ready, setReady] = useState(false)
  const [openScam, setOpenScam] = useState(false)
  const [openBroker, setOpenBroker] = useState(false)
  const [openFee, setOpenFee] = useState(false)
  const [idx, setIdx] = useState(0)
  const [touchX, setTouchX] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)

  // 저장된 "1일 보지 않기" 확인 후, 화면이 자리 잡은 뒤 부드럽게 표시
  useEffect(() => {
    if (closedThisSession()) return
    const s = !hiddenNow(KEYS.scam)
    const b = !hiddenNow(KEYS.broker)
    const f = !hiddenNow(KEYS.fee)
    if (!s && !b && !f) return
    const t = setTimeout(() => { setOpenScam(s); setOpenBroker(b); setOpenFee(f); setReady(true) }, 700)
    return () => clearTimeout(t)
  }, [])

  const slides = [openScam && 'scam', openBroker && 'broker', openFee && 'fee'].filter(Boolean) as string[]
  const n = slides.length
  const pos = n ? ((idx % n) + n) % n : 0
  const cur = slides[pos]
  const go = (d: number) => { setPaused(true); setIdx(i => i + d) }
  // 자동으로 넘어간다 (직접 넘기면 멈춤)
  useEffect(() => {
    if (!ready || paused || n < 2) return
    const t = setInterval(() => setIdx(i => i + 1), 7000)
    return () => clearInterval(t)
  }, [ready, paused, n])

  if (!(ready && n)) return null

  // 둘 다 한 번에 닫는다 (이번 접속 동안 다시 뜨지 않음)
  const closeAll = () => { markClosedThisSession(); setOpenScam(false); setOpenBroker(false); setOpenFee(false) }
  const hideAllOneDay = () => { hideOneDay(KEYS.scam); hideOneDay(KEYS.broker); hideOneDay(KEYS.fee); closeAll() }

  return (
    <div className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 p-5 bg-[#0b1220]/55 backdrop-blur-[3px]"
      style={{ animation: 'hcNoticeFade .5s ease both' }}
      onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) closeAll() }}>
      <div className="relative flex items-stretch justify-center w-full max-w-[340px] h-[min(58vh,430px)]"
        onTouchStart={e => setTouchX(e.touches[0].clientX)}
        onTouchEnd={e => { if (touchX !== null) { const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1) } setTouchX(null) }}>
      <style>{`
        @keyframes hcNoticeFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes hcSlideIn { from { opacity: 0; transform: translateX(24px) } to { opacity: 1; transform: none } }
        @keyframes hcNoticeRise { from { opacity: 0; transform: translateY(16px) scale(.98) } to { opacity: 1; transform: none } }
      `}</style>

      {/* ── 1) 사칭 주의 ── */}
      {cur === 'scam' && (
        <div key="scam" className={CARD} style={{ animation: 'hcSlideIn .45s cubic-bezier(.16,1,.3,1) both' }}>
          <NoticeHead k="scam" onClose={closeAll} /><ScamBody />
        </div>
      )}
      {cur === 'broker' && (
        <div key="broker" className={CARD} style={{ animation: 'hcSlideIn .45s cubic-bezier(.16,1,.3,1) both' }}>
          <NoticeHead k="broker" onClose={closeAll} /><BrokerBody />
        </div>
      )}
      {cur === 'fee' && (
        <div key="fee" className={CARD} style={{ animation: 'hcSlideIn .45s cubic-bezier(.16,1,.3,1) both' }}>
          <NoticeHead k="fee" onClose={closeAll} /><FeeBody />
        </div>
      )}
      {n > 1 && (<>
        <button type="button" aria-label="이전 안내" onClick={e => { e.stopPropagation(); go(-1) }}
          className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-white/90 text-[#0b2140] font-black shadow-lg hover:bg-white z-10">‹</button>
        <button type="button" aria-label="다음 안내" onClick={e => { e.stopPropagation(); go(1) }}
          className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-9 h-9 rounded-full bg-white/90 text-[#0b2140] font-black shadow-lg hover:bg-white z-10">›</button>
      </>)}
      </div>

      {n > 1 && (
        <div className="flex items-center gap-2 shrink-0" onClick={e => e.stopPropagation()}>
          {slides.map((k, i) => (
            <button key={k} type="button" aria-label={`안내 ${i + 1}`} onClick={() => { setPaused(true); setIdx(i) }}
              className={'h-2 rounded-full transition-all ' + (i === pos ? 'w-6 bg-[#E8D080]' : 'w-2 bg-white/45 hover:bg-white/70')} />
          ))}
          <span className="ml-1 text-[11px] text-white/60 font-semibold">{pos + 1} / {n}</span>
        </div>
      )}

      {/* 한 번에 닫기 */}
      <div className="flex gap-2 shrink-0 w-full max-w-[340px]" onClick={e => e.stopPropagation()}>
        <button type="button" onClick={hideAllOneDay} className="flex-[1.5] py-3.5 rounded-xl bg-[#E8D080] text-[#0b2140] text-[15px] font-black shadow-lg ring-2 ring-[#E8D080]/60 hover:bg-[#f0dc95]">✓ 오늘 하루 안 보기</button>
        <button type="button" onClick={closeAll} className="flex-1 py-3.5 rounded-xl bg-white/15 text-white text-[13px] font-semibold border border-white/30 hover:bg-white/25">닫기</button>
      </div>
    </div>
  )
}
