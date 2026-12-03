'use client'
// 인콜일지 "넓게 보기" — 왼쪽: 기본조건·신용·자산·기타 탭 / 가운데: 해당 업종 체크 구역
import { useState } from 'react'
import { LEFT_TABS, SIDE_SECTIONS, type IField, type IGroup } from '@/lib/incallSchema'

type Get = (key: string) => string
type SetFn = (key: string, val: string) => void
interface Common { get: Get; set: SetFn; readOnly: boolean }

const isFilled = (v: string) => !!v && !!v.trim()

// ── 입력 한 칸 ────────────────────────────────────────────────────────
function Field({ f, get, set, readOnly, tone }: Common & { f: IField; tone: string }) {
  const v = get(f.key)
  const filled = isFilled(v)
  const wrap = f.core
    ? 'bg-blue-50/70 border-blue-300 shadow-[inset_3px_0_0_#2563eb]'
    : filled ? 'bg-white border-gray-300' : 'bg-white border-gray-200'
  const lab = (
    <span className={`flex items-center gap-1 text-[10px] font-bold mb-1 ${f.core ? 'text-blue-800' : 'text-gray-500'}`}>
      {f.core && <span className="text-[8px] px-1 rounded bg-blue-600 text-white leading-[14px]">핵심</span>}
      {f.label}
    </span>
  )
  const baseInp = `w-full text-xs rounded-md border px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-400/40 disabled:bg-gray-50 disabled:text-gray-700 ${f.core ? 'border-blue-300 bg-white font-semibold' : 'border-gray-200 bg-white'}`

  let body: React.ReactNode
  if (f.type === 'choice') {
    body = (
      <div className="flex flex-wrap gap-1">
        {(f.options || []).map(o => {
          const on = v === o
          return (
            <button key={o} type="button" disabled={readOnly}
              onClick={() => set(f.key, on ? '' : o)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors ${on ? 'text-white border-transparent' : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400'} disabled:cursor-default`}
              style={on ? { background: chooseColor(o, tone) } : undefined}>{o}</button>
          )
        })}
      </div>
    )
  } else if (f.type === 'multi') {
    const toks = v.split(',').map(s => s.trim()).filter(Boolean)
    const opts = f.options || []
    const extra = toks.filter(t => !opts.includes(t))
    const toggle = (o: string) => set(f.key, (toks.includes(o) ? toks.filter(t => t !== o) : [...toks, o]).join(', '))
    body = (
      <div className="flex flex-wrap gap-1">
        {[...opts, ...extra].map(o => {
          const on = toks.includes(o)
          return (
            <button key={o} type="button" disabled={readOnly} onClick={() => toggle(o)}
              className={`px-2 py-1 rounded-full text-[11px] font-semibold border transition-colors ${on ? 'bg-red-500 text-white border-red-500' : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400'} disabled:cursor-default`}>
              {on ? '✓ ' : ''}{o}
            </button>
          )
        })}
      </div>
    )
  } else if (f.type === 'asset') {
    const tk = `asset_${f.assetKey}_type`, vk = `asset_${f.assetKey}_value`
    const t = get(tk)
    body = (
      <div className="flex flex-wrap items-center gap-1.5">
        {[{ k: '', l: '미확인' }, { k: 'owned', l: '자가' }, { k: 'rented', l: '임차' }].map(({ k, l }) => (
          <button key={k} type="button" disabled={readOnly} onClick={() => set(tk, k)}
            className={`px-3 py-1 rounded-md text-[11px] font-bold border transition-colors ${t === k
              ? k === 'owned' ? 'bg-sky-500 text-white border-sky-500' : k === 'rented' ? 'bg-orange-400 text-white border-orange-400' : 'bg-gray-300 text-gray-700 border-gray-300'
              : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400'} disabled:cursor-default`}>{l}</button>
        ))}
        {t !== '' && (
          <input type="text" disabled={readOnly} value={get(vk)} onChange={e => set(vk, e.target.value)}
            placeholder={t === 'owned' ? '시세 (예: 3억)' : '보증금 (예: 5천만)'} className={`${baseInp} flex-1 min-w-[120px]`} />
        )}
      </div>
    )
  } else if (f.type === 'long') {
    body = <textarea disabled={readOnly} value={v} onChange={e => set(f.key, e.target.value)} rows={3} placeholder="—" className={`${baseInp} resize-y`} />
  } else if (f.type === 'date') {
    body = <input type="date" disabled={readOnly} value={v} onChange={e => set(f.key, e.target.value)} className={baseInp} />
  } else {
    body = <input type="text" disabled={readOnly} value={f.key === 'phone' ? phoneFmt(v) : v}
      onChange={e => set(f.key, f.key === 'phone' ? phoneFmt(e.target.value) : e.target.value)}
      placeholder={f.placeholder || '—'} className={baseInp} />
  }
  return (
    <div className={`rounded-lg border px-2.5 py-2 ${wrap}`} style={{ gridColumn: `span ${f.w ?? 3} / span ${f.w ?? 3}` }}>
      {lab}{body}
    </div>
  )
}

function chooseColor(o: string, tone: string) {
  if (o === '有' || o === '가능' || o === '흑자' || o === '받음') return '#059669'
  if (o === '無' || o === '불가' || o === '적자') return '#dc2626'
  return tone
}
function phoneFmt(v: string) {
  const d = v.replace(/[^0-9]/g, '').slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
}

function Group({ g, tone, ...c }: Common & { g: IGroup; tone: string }) {
  const cols = g.cols ?? 6
  return (
    <div className="mb-3">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="w-1 h-3.5 rounded" style={{ background: tone }} />
        <span className="text-[11px] font-black text-gray-700">{g.title}</span>
        <span className="flex-1 h-px bg-gray-200" />
      </div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {g.fields.map(f => <Field key={f.key} f={f} tone={tone} {...c} />)}
      </div>
    </div>
  )
}

const fieldKeys = (f: IField) => f.type === 'asset' ? [`asset_${f.assetKey}_type`] : [f.key]
function countGroups(gs: IGroup[], get: Get) {
  const fs = gs.flatMap(g => g.fields)
  const filled = fs.filter(f => fieldKeys(f).some(k => isFilled(get(k)))).length
  const core = fs.filter(f => f.core)
  const coreMissing = core.filter(f => !fieldKeys(f).some(k => isFilled(get(k)))).length
  return { total: fs.length, filled, coreTotal: core.length, coreMissing }
}

// ── 맨 위 한눈에 요약 ──────────────────────────────────────────────────
export function IncallSummary({ get }: { get: Get }) {
  const tax = get('tax_status')
  const items: { l: string; v: string; warn?: boolean }[] = [
    { l: '구분', v: get('corp_type') },
    { l: '업종', v: get('business_type') },
    { l: '업력', v: get('years_in_business') },
    { l: '25년 매출', v: get('revenue_2025') },
    { l: 'KCB / NICE', v: [get('credit_kcb'), get('credit_nice')].filter(Boolean).join(' / ') },
    { l: '체납', v: tax, warn: !!tax && !/^(없음|무|X|x|-)$/.test(tax.trim()) },
    { l: '기대출', v: get('loan_total') },
    { l: '필요자금', v: get('required_funds') },
  ]
  return (
    <div className="flex flex-wrap gap-1.5 mb-3 p-2 rounded-xl bg-[#0b2140]">
      {items.map(i => (
        <div key={i.l} className={`px-2.5 py-1 rounded-lg min-w-[72px] ${i.warn ? 'bg-red-500/90' : 'bg-white/10'}`}>
          <p className="text-[9px] text-white/60 font-semibold">{i.l}</p>
          <p className={`text-[12px] font-bold truncate max-w-[130px] ${i.v ? 'text-white' : 'text-white/30'}`}>{i.v || '—'}</p>
        </div>
      ))}
    </div>
  )
}

// ── 왼쪽: 탭 ──────────────────────────────────────────────────────────
export function IncallWideLeft({ get, set, readOnly, extra }: Common & { extra?: React.ReactNode }) {
  const [tab, setTab] = useState(LEFT_TABS[0].id)
  const cur = LEFT_TABS.find(t => t.id === tab) || LEFT_TABS[0]
  return (
    <div>
      <IncallSummary get={get} />
      <div className="flex gap-1 mb-3 sticky top-0 z-10 bg-[#FAFAF8] pt-1 pb-1.5">
        {LEFT_TABS.map(t => {
          const n = countGroups(t.groups, get)
          const on = t.id === tab
          return (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={`flex-1 rounded-lg px-2 py-2 text-xs font-black border transition-all ${on ? 'text-white shadow-md' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'}`}
              style={on ? { background: t.color, borderColor: t.color } : undefined}>
              <span className="flex items-center justify-center gap-1.5">
                {t.label}
                {n.coreMissing > 0 && <span className="w-2 h-2 rounded-full bg-red-500 ring-2 ring-white" title={`핵심 ${n.coreMissing}칸 비어 있음`} />}
                <span className={`text-[9px] font-semibold px-1.5 rounded-full ${on ? 'bg-white/25' : 'bg-gray-100 text-gray-500'}`}>{n.filled}/{n.total}</span>
              </span>
            </button>
          )
        })}
      </div>
      {cur.groups.map(g => <Group key={g.title} g={g} tone={cur.color} get={get} set={set} readOnly={readOnly} />)}
      {cur.id === 'etc' && extra}
    </div>
  )
}

// ── 가운데: 해당 업종 구역 ─────────────────────────────────────────────
export function IncallWideSide({ get, set, readOnly }: Common) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  // 법인·제조·정보통신 여부는 지금 입력 중인 값 기준으로 판단 (draft 반영)
  const live = { corp_type: get('corp_type'), business_type: get('business_type'), patent: get('patent'), patent_has: get('patent_has'), lab_has: get('lab_has') }
  return (
    <div className="space-y-2.5">
      <p className="text-[10px] text-gray-400 leading-snug">업체에 해당하는 구역은 자동으로 펼쳐집니다. 접혀 있어도 눌러서 열 수 있어요.</p>
      {SIDE_SECTIONS.map(s => {
        const auto = s.auto(live)
        const isOpen = open[s.id] ?? auto
        const n = countGroups(s.groups, get)
        return (
          <div key={s.id} className="rounded-xl overflow-hidden border-2" style={{ borderColor: auto ? s.border : '#e5e7eb', background: '#fff' }}>
            <button type="button" onClick={() => setOpen(o => ({ ...o, [s.id]: !isOpen }))}
              className="w-full flex items-center gap-2 px-3 py-2 text-left" style={{ background: auto ? s.bg : '#f8f8f6' }}>
              <span className="text-[13px] font-black" style={{ color: auto ? s.color : '#6b7280' }}>{s.title}</span>
              <span className="text-[10px]" style={{ color: auto ? s.color : '#9ca3af' }}>{auto ? '▶ 해당 — 작성하세요' : s.hint}</span>
              {n.coreMissing > 0 && auto && <span className="text-[9px] font-bold bg-red-500 text-white rounded-full px-1.5">핵심 {n.coreMissing}칸 비어 있음</span>}
              <span className="ml-auto text-[10px] font-semibold px-1.5 rounded-full" style={{ background: auto ? '#fff' : '#eee', color: '#555' }}>{n.filled}/{n.total}</span>
              <span className="text-gray-400 text-[10px]">{isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              <div className="p-2.5">
                {s.groups.map(g => <Group key={g.title} g={g} tone={s.border} get={get} set={set} readOnly={readOnly} />)}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
