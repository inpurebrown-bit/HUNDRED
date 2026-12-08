'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '@/lib/supabase'
import { buildSlides, SLIDE_W, SLIDE_H } from './ProposalSlides'
import type { ProposalData, SavedProposal } from '@/lib/proposal/types'
import { docFileName } from '@/lib/docName'

// 인콜카드의 "제안서" 창: 녹취를 넣으면 AI 가 정리하고, 인콜일지와 합쳐 대표님께 보여 줄 제안서를 만든다
const fmt = (n: number) => (n ? n.toLocaleString('ko-KR') : '')
const num = (v: string) => parseInt(v.replace(/[^0-9]/g, ''), 10) || 0

const LABELS: Record<string, string> = {
  company: '업체명', ceo: '대표자', industry: '업종', headline: '표지 문구', summaryLine: '현황 한 줄', agreements: '확인한 방향', profile: '현황 표', stats: '큰 숫자', tasks: '풀어야 할 것', growth: '성장 단계', item: '추천 아이템', nextItems: '후속 아이템', patents: '추천 특허', tech: '무엇을 특허로', link: '사업 연결', use: '활용', certs: '인증·조직', funds: '정책자금', schedule: '일정', clientTodo: '대표님 확인 사항',
  title: '제목', desc: '설명', label: '꼬리표', k: '구분', v: '내용', value: '값', name: '이름', oneLine: '한 줄 설명', field: '로드맵 분야', fieldItem: '로드맵 품목', why: '이유', input: '입력', process: '처리', output: '결과', modules: '핵심 기능', strengths: '강점', when: '시점', now: '지금', prepare: '준비', org: '기관', target: '대상', check: '확인할 것', who: '누가', what: '무엇',
}

function Editor({ value, onChange, path }: { value: any; onChange: (v: any) => void; path: string }) {
  if (typeof value === 'string') return <textarea value={value} onChange={e => onChange(e.target.value)} rows={value.length > 50 ? 3 : 1} className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm" />
  if (Array.isArray(value)) return (
    <div className="space-y-2">
      {value.map((v, i) => (
        <div key={i} className="border-l-2 border-[#C5A258]/50 pl-2">
          <div className="flex justify-end"><button type="button" onClick={() => onChange(value.filter((_, k) => k !== i))} className="text-[11px] text-gray-400 hover:text-red-500">이 항목 빼기</button></div>
          <Editor path={path} value={v} onChange={x => onChange(value.map((y, k) => (k === i ? x : y)))} />
        </div>
      ))}
    </div>
  )
  if (value && typeof value === 'object') return (
    <div className="space-y-1.5">
      {Object.entries(value).filter(([k]) => k !== 'talk').map(([k, v]) => (
        <div key={k}>
          <p className="text-[11px] font-bold text-gray-500">{LABELS[k] || k}</p>
          <Editor path={path + '.' + k} value={v} onChange={x => onChange({ ...value, [k]: x })} />
        </div>
      ))}
    </div>
  )
  return null
}

function Scaled({ width, children }: { width: number; children: React.ReactNode }) {
  const s = width / SLIDE_W
  return <div style={{ width, height: SLIDE_H * s, overflow: 'hidden' }}><div style={{ transform: `scale(${s})`, transformOrigin: 'top left', width: SLIDE_W }}>{children}</div></div>
}

export default function ProposalStudio({ customerId, company, onClose }: { customerId: string; company: string; onClose: () => void }) {
  const [saved, setSaved] = useState<SavedProposal | null>(null)
  const [loading, setLoading] = useState(true)
  const [manager, setManager] = useState(''), [managerPhone, setManagerPhone] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [memo, setMemo] = useState('')
  const [prepay, setPrepay] = useState(''), [balance, setBalance] = useState('')
  const [step, setStep] = useState('')
  const [err, setErr] = useState('')
  const [making, setMaking] = useState(false)
  const [editing, setEditing] = useState<ProposalData | null>(null)
  const [talk, setTalk] = useState(true)
  const [present, setPresent] = useState(-1)
  const [width, setWidth] = useState(800)
  const [vp, setVp] = useState({ w: 1280, h: 720 })
  const wrap = useRef<HTMLDivElement>(null)
  const hidden = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch('/api/proposal?customerId=' + customerId).then(r => r.json()).then(j => {
      if (j.error) { setErr(j.error); return }
      setSaved(j.proposal); setManager(j.manager || ''); setManagerPhone(j.managerPhone || '')
      if (j.proposal?.fee) { setPrepay(fmt(j.proposal.fee.prepay || 0)); setBalance(fmt(j.proposal.fee.balance || 0)) }
    }).catch(() => setErr('불러오지 못했습니다')).finally(() => setLoading(false))
  }, [customerId])

  useEffect(() => {
    const fit = () => { setWidth(Math.min(960, (wrap.current?.clientWidth || 800))); setVp({ w: window.innerWidth, h: window.innerHeight }) }
    fit(); window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [loading, saved, editing, making])

  const fee = { prepay: num(prepay), balance: num(balance) }
  const date = saved ? `${saved.savedAt.slice(0, 4)}. ${Number(saved.savedAt.slice(5, 7))}.` : ''
  const slides = saved ? buildSlides(saved.data, fee, { logo: '/brand/logo-mark.webp', date, manager, managerPhone }) : []
  const count = slides.length

  useEffect(() => {
    if (present < 0) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresent(-1)
      else if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); setPresent(p => Math.min(count - 1, p + 1)) }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); setPresent(p => Math.max(0, p - 1)) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [present, count])

  const post = useCallback(async (body: Record<string, any>) => {
    const r = await fetch('/api/proposal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerId, ...body }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error || (r.status === 504 ? '시간이 초과됐습니다. 다시 눌러 주세요.' : '요청에 실패했습니다'))
    return j
  }, [customerId])

  async function generate() {
    setErr('')
    try {
      let summary: any = undefined
      const sums: any[] = []
      for (let i = 0; i < files.length; i++) {
        const f = files[i]
        setStep(`녹취 올리는 중… (${i + 1}/${files.length})`)
        const s = await post({ action: 'sign', filename: f.name })
        const up = await supabase.storage.from('consulting-docs').uploadToSignedUrl(s.path, s.token, f)
        if (up.error) throw new Error(up.error.message)
        setStep(`녹취를 듣고 정리하는 중… (${i + 1}/${files.length}) 1~2분 걸립니다`)
        sums.push((await post({ action: 'summarize', path: s.path })).summary)
      }
      if (sums.length) summary = sums.length === 1 ? sums[0] : sums
      setStep('인콜일지와 합쳐 제안서를 만드는 중… 1~2분 걸립니다')
      const j = await post({ action: 'generate', summary, memo, fee })
      setSaved(j.proposal); setFiles([]); setMaking(false)
    } catch (e: any) { setErr(e?.message || '만들지 못했습니다') }
    finally { setStep('') }
  }

  async function addPatents() {
    setErr(''); setStep('특허 목록을 만드는 중… 1분쯤 걸립니다')
    try {
      const r = await fetch('/api/patents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerId }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || '만들지 못했습니다')
      if (!j.patents.list.length) setErr(j.patents.note || '이 업종은 기술 특허보다 다른 권리가 맞습니다')
      const p = await (await fetch('/api/proposal?customerId=' + customerId)).json()
      setSaved(p.proposal)
    } catch (e: any) { setErr(e?.message || '만들지 못했습니다') }
    finally { setStep('') }
  }

  async function saveEdit() {
    if (!editing) return
    setErr(''); setStep('저장하는 중…')
    try { const j = await post({ action: 'save', data: editing, fee }); setSaved(j.proposal); setEditing(null) }
    catch (e: any) { setErr(e?.message || '저장하지 못했습니다') }
    finally { setStep('') }
  }

  // 인쇄 창에 슬라이드만 옮겨 PDF 로 저장
  function print() {
    const w = window.open('', '_blank')
    if (!w) { setErr('팝업이 막혀 있습니다. 주소창 오른쪽에서 팝업을 허용해 주세요.'); return }
    const title = docFileName('성장전략 제안서', saved?.data.ceo).replace(/\.pdf$/, '')
    const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')].map(n => n.outerHTML).join('')
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, '')}</title><base href="${location.origin}/">${styles}<style>@page{size:${SLIDE_W}px ${SLIDE_H}px;margin:0}html,body{margin:0!important;padding:0!important;background:#fff!important;height:auto!important;overflow:visible!important}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.hp-page{width:${SLIDE_W}px;height:${SLIDE_H}px;overflow:hidden;break-after:page}.hp-page:last-child{break-after:auto}html,body{height:${SLIDE_H * count}px!important;overflow:hidden!important}</style></head><body>${hidden.current?.innerHTML || ''}</body></html>`)
    w.document.close()
    setTimeout(() => { w.focus(); w.print() }, 900)
  }

  const input = 'w-full border-[1.5px] border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#C5A258]'
  const btn = 'px-3.5 py-2 rounded-xl text-[13px] font-bold'
  const form = !loading && (!saved || making)

  const body = (
    <div className="fixed inset-0 z-[420] bg-black/60 flex items-center justify-center p-2 sm:p-4" onClick={e => e.stopPropagation()}>
      <div className="bg-[#f4f2ec] rounded-2xl shadow-2xl w-full max-w-5xl h-[94vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-gradient-to-br from-[#0e2446] to-[#0a1b36] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] tracking-[0.25em] text-[#C5A258] font-semibold">PROPOSAL</p>
            <h2 className="text-white font-bold text-base truncate">{company} 제안서</h2>
          </div>
          <button type="button" onClick={onClose} className="text-white/60 hover:text-white text-lg">✕</button>
        </div>

        {saved && !making && !editing && (
          <div className="px-4 py-2.5 bg-white border-b border-gray-100 flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onClick={() => setPresent(0)} className={`${btn} bg-[#0b2140] text-white`}>▶ 대표님께 보여주기</button>
            <button type="button" onClick={print} className={`${btn} bg-[#C5A258] text-white`}>PDF 저장·인쇄</button>
            <button type="button" onClick={() => setEditing(JSON.parse(JSON.stringify(saved.data)))} className={`${btn} border border-gray-200 text-gray-600 bg-white`}>내용 고치기</button>
            <button type="button" onClick={() => setMaking(true)} className={`${btn} border border-gray-200 text-gray-600 bg-white`}>다시 만들기</button>
            {!saved.data.patents?.length && <button type="button" onClick={addPatents} disabled={!!step} className={`${btn} border-2 border-[#C5A258] text-[#8a6d2b] bg-amber-50`}>특허 연결 쪽 넣기</button>}
            <label className="ml-auto flex items-center gap-1.5 text-xs text-gray-500"><input type="checkbox" checked={talk} onChange={e => setTalk(e.target.checked)} />설명 대본 보기 (나만)</label>
          </div>
        )}

        <div ref={wrap} className="flex-1 overflow-y-auto p-4">
          {err && <p className="mb-3 text-sm font-bold text-red-600 bg-red-50 rounded-xl px-3 py-2">{err}</p>}
          {step && <p className="mb-3 text-sm font-bold text-[#0b2140] bg-white rounded-xl px-3 py-2 animate-pulse">{step}</p>}
          {loading && <p className="text-sm text-gray-500">불러오는 중…</p>}

          {form && (
            <div className="max-w-xl mx-auto space-y-4 bg-white rounded-2xl p-5">
              <p className="text-sm text-gray-600 leading-relaxed">인콜일지는 자동으로 들어갑니다. <b>상담 녹취</b>를 넣으면 AI가 정리해서 함께 반영합니다. 녹취는 정리한 뒤 지웁니다.</p>
              <div>
                <p className="text-xs font-bold text-[#0b2140] mb-1.5">상담 녹취 (m4a·mp3·wav, 여러 개 가능)</p>
                <input type="file" multiple accept=".m4a,.mp3,.wav,.aac,.ogg,.flac,.mp4,audio/*" onChange={e => setFiles(Array.from(e.target.files || []))} className="text-sm" />
                {files.length > 0 && <p className="text-xs text-gray-500 mt-1">{files.map(f => f.name).join(', ')}</p>}
                {saved?.summary && !files.length && <p className="text-xs text-emerald-700 mt-1">지난번에 정리한 녹취 내용을 다시 씁니다.</p>}
              </div>
              <label className="block"><span className="text-xs font-bold text-[#0b2140]">추가로 담을 내용 (선택)</span>
                <textarea value={memo} onChange={e => setMemo(e.target.value)} rows={3} className={input} placeholder="예) 대표님이 온라인 판매를 키우고 싶어 하심, 벤처인증에 관심" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label><span className="text-xs font-bold text-[#0b2140]">선금 (선택·부가세 별도)</span><input className={input} inputMode="numeric" value={prepay} onChange={e => setPrepay(fmt(num(e.target.value)))} placeholder="비우면 금액 안 보임" /></label>
                <label><span className="text-xs font-bold text-[#0b2140]">잔금 (선택)</span><input className={input} inputMode="numeric" value={balance} onChange={e => setBalance(fmt(num(e.target.value)))} /></label>
              </div>
              <div className="flex gap-2">
                {saved && <button type="button" onClick={() => setMaking(false)} className={`${btn} border border-gray-200 text-gray-600`}>취소</button>}
                <button type="button" onClick={generate} disabled={!!step} className={`${btn} flex-1 bg-gradient-to-r from-[#0b2140] to-[#4a5a9a] text-white disabled:opacity-50`}>{step ? '만드는 중…' : '제안서 만들기'}</button>
              </div>
              <p className="text-[11px] text-gray-400">AI가 만든 내용입니다. 대표님께 보여 드리기 전에 사실과 다른 부분이 없는지 꼭 확인하세요.</p>
            </div>
          )}

          {editing && (
            <div className="max-w-2xl mx-auto bg-white rounded-2xl p-5 space-y-3">
              <Editor path="d" value={editing} onChange={setEditing} />
              <div className="flex gap-2 sticky bottom-0 bg-white pt-2">
                <button type="button" onClick={() => setEditing(null)} className={`${btn} border border-gray-200 text-gray-600`}>취소</button>
                <button type="button" onClick={saveEdit} disabled={!!step} className={`${btn} flex-1 bg-[#0b2140] text-white`}>저장</button>
              </div>
            </div>
          )}

          {saved && !making && !editing && (
            <div className="space-y-4">
              <p className="text-xs text-gray-500">총 {count}쪽 · {saved.by} {saved.savedAt.slice(0, 16).replace('T', ' ')} 저장 · AI가 만든 내용이니 보여 드리기 전에 확인하세요.</p>
              {slides.map((s, i) => (
                <div key={s.key} className="mx-auto" style={{ width }}>
                  <button type="button" onClick={() => setPresent(i)} className="block rounded-xl overflow-hidden shadow-md text-left"><Scaled width={width}>{s.node}</Scaled></button>
                  {talk && saved.data.talk?.[s.key] && <p className="mt-1.5 text-[13px] leading-relaxed text-gray-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"><b className="text-amber-700">설명 대본</b> {saved.data.talk[s.key]}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {saved && <div ref={hidden} aria-hidden style={{ position: 'fixed', left: -20000, top: 0 }}>{slides.map(s => <div key={s.key} className="hp-page">{s.node}</div>)}</div>}

      {present >= 0 && slides[present] && (
        <div className="fixed inset-0 z-[430] bg-[#05070d] flex items-center justify-center" onClick={() => setPresent(p => Math.min(count - 1, p + 1))}>
          <Scaled width={Math.min(vp.w, vp.h * SLIDE_W / SLIDE_H)}>{slides[present].node}</Scaled>
          <div className="absolute top-2 right-3 flex gap-2" onClick={e => e.stopPropagation()}>
            <button type="button" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} className="text-white/50 hover:text-white text-xs border border-white/20 rounded px-2 py-1">전체화면</button>
            <button type="button" onClick={() => { setPresent(-1); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }} className="text-white/50 hover:text-white text-xs border border-white/20 rounded px-2 py-1">끝내기</button>
          </div>
          <div className="absolute bottom-2 left-0 right-0 flex justify-center items-center gap-4 text-white/60 text-sm" onClick={e => e.stopPropagation()}>
            <button type="button" onClick={() => setPresent(p => Math.max(0, p - 1))} className="px-3 py-1">◀</button>
            <span>{present + 1} / {count}</span>
            <button type="button" onClick={() => setPresent(p => Math.min(count - 1, p + 1))} className="px-3 py-1">▶</button>
          </div>
        </div>
      )}
    </div>
  )
  return typeof document === 'undefined' ? null : createPortal(body, document.body)
}
