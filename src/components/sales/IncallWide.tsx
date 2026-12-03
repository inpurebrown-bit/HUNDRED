'use client'
// 인콜일지 "넓게 보기" — 왼쪽: 탭 없이 한 화면(엑셀처럼 줄마다 항목) / 가운데: 해당 업종 체크 구역
import { useState } from 'react'
import { LEFT_GROUPS, SIDE_SECTIONS, type IField, type IGroup } from '@/lib/incallSchema'

type Get = (key: string) => string
type SetFn = (key: string, val: string) => void
interface Common { get: Get; set: SetFn; readOnly: boolean }

const isFilled = (v: string) => !!v && !!v.trim()
const phoneFmt = (v: string) => {
  const d = v.replace(/[^0-9]/g, '').slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
}
function chooseColor(o: string, tone: string) {
  if (o === '有' || o === '가능' || o === '흑자' || o === '받음') return '#059669'
  if (o === '無' || o === '불가' || o === '적자') return '#dc2626'
  if (o === '있음') return '#dc2626'
  if (o === '없음') return '#059669'
  return tone
}

// ── 한 칸 (라벨 + 입력이 같은 줄) ───────────────────────────────────────
function Field({ f, get, set, readOnly, tone, fw }: Common & { f: IField; tone: string; fw: number }) {
  if (f.when && get(f.when.key) !== f.when.eq) return null
  const v = get(f.key)
  const w = f.w ?? fw
  const box = `flex gap-1.5 rounded-md border px-2 ${f.type === 'long' ? 'flex-col py-1.5' : 'items-center min-h-[32px]'} ${f.core ? 'bg-blue-50 border-blue-300 shadow-[inset_3px_0_0_#2563eb]' : 'bg-white border-gray-200'}`
  const lab = <span className={`shrink-0 text-[10px] leading-tight font-bold ${f.core ? 'text-blue-800' : 'text-gray-500'}`} style={f.type === 'long' ? undefined : { maxWidth: 86 }}>{f.label}</span>
  const inp = 'flex-1 min-w-0 text-xs bg-transparent border-0 focus:outline-none focus:ring-0 py-1 text-gray-900 placeholder:text-gray-300 disabled:text-gray-700'
  let body: React.ReactNode
  if (f.type === 'choice') {
    body = (
      <div className="flex flex-wrap gap-1 ml-auto">
        {(f.options || []).map(o => {
          const on = v === o
          return (
            <button key={o} type="button" disabled={readOnly} onClick={() => set(f.key, on ? '' : o)}
              className={`px-2 py-0.5 rounded text-[11px] font-bold border ${on ? 'text-white border-transparent' : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400'} disabled:cursor-default`}
              style={on ? { background: chooseColor(o, tone) } : undefined}>{o}</button>
          )
        })}
      </div>
    )
  } else if (f.type === 'multi') {
    const toks = v.split(',').map(s => s.trim()).filter(Boolean)
    const opts = f.options || []
    const extra = toks.filter(t => !opts.includes(t))
    body = (
      <div className="flex flex-wrap gap-1">
        {[...opts, ...extra].map(o => {
          const on = toks.includes(o)
          return (
            <button key={o} type="button" disabled={readOnly}
              onClick={() => set(f.key, (on ? toks.filter(t => t !== o) : [...toks, o]).join(', '))}
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${on ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400'} disabled:cursor-default`}>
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
      <>
        <div className="flex gap-1">
          {[{ k: 'owned', l: '자가' }, { k: 'rented', l: '임차' }].map(({ k, l }) => (
            <button key={k} type="button" disabled={readOnly} onClick={() => set(tk, t === k ? '' : k)}
              className={`px-2 py-0.5 rounded text-[11px] font-bold border ${t === k ? (k === 'owned' ? 'bg-sky-500 text-white border-sky-500' : 'bg-orange-400 text-white border-orange-400') : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400'} disabled:cursor-default`}>{l}</button>
          ))}
        </div>
        {t !== '' && (
          <input type="text" disabled={readOnly} value={get(vk)} onChange={e => set(vk, e.target.value)}
            placeholder={t === 'owned' ? '시세' : '보증금'} className={`${inp} border-b border-gray-300`} />
        )}
      </>
    )
  } else if (f.type === 'long') {
    body = <textarea disabled={readOnly} value={v} onChange={e => set(f.key, e.target.value)} rows={2} placeholder="—" className={`${inp} resize-y w-full border border-gray-200 rounded px-1.5 bg-white`} />
  } else if (f.type === 'date') {
    body = <input type="date" disabled={readOnly} value={v} onChange={e => set(f.key, e.target.value)} className={inp} />
  } else {
    body = <input type="text" disabled={readOnly} value={f.key === 'phone' ? phoneFmt(v) : v}
      onChange={e => set(f.key, f.key === 'phone' ? phoneFmt(e.target.value) : e.target.value)}
      placeholder="—" className={inp} />
  }
  return <div className={box} style={{ gridColumn: `span ${w} / span ${w}` }}>{lab}{body}</div>
}

function Group({ g, tone, ...c }: Common & { g: IGroup; tone: string }) {
  return (
    <div className="mb-2">
      <div className="flex items-center gap-2 mb-1">
        <span className="w-1 h-3 rounded" style={{ background: tone }} />
        <span className="text-[11px] font-black text-gray-700">{g.title}</span>
        <span className="flex-1 h-px bg-gray-200" />
      </div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${g.cols ?? 12}, minmax(0, 1fr))` }}>
        {g.fields.map(f => <Field key={f.key} f={f} tone={tone} fw={g.fw ?? 4} {...c} />)}
      </div>
    </div>
  )
}

const keysOf = (f: IField) => f.type === 'asset' ? [`asset_${f.assetKey}_type`] : [f.key]
function count(gs: IGroup[], get: Get) {
  const fs = gs.flatMap(g => g.fields).filter(f => !f.when)
  const has = (f: IField) => keysOf(f).some(k => isFilled(get(k)))
  const core = fs.filter(f => f.core)
  return { total: fs.length, filled: fs.filter(has).length, coreTotal: core.length, coreMissing: core.filter(f => !has(f)).length }
}

// ── 왼쪽: 한 화면 ─────────────────────────────────────────────────────
export function IncallWideLeft({ get, set, readOnly, extra }: Common & { extra?: React.ReactNode }) {
  const n = count(LEFT_GROUPS, get)
  const last = LEFT_GROUPS.length - 1
  return (
    <div>
      <div className={`flex items-center gap-2 mb-2 px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${n.coreMissing ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
        {n.coreMissing ? `핵심 항목 ${n.coreTotal - n.coreMissing}/${n.coreTotal} — 파란 칸을 채워 주세요` : '핵심 항목을 모두 채웠습니다 ✓'}
        <span className="ml-auto font-semibold text-gray-400">전체 {n.filled}/{n.total}</span>
      </div>
      {LEFT_GROUPS.map((g, i) => (
        <div key={g.title}>
          {i === last && extra}
          <Group g={g} tone="#0b2140" get={get} set={set} readOnly={readOnly} />
        </div>
      ))}
    </div>
  )
}

// ── 가운데: 해당 업종 구역 (접고 펼치기) ───────────────────────────────
export function IncallWideSide({ get, set, readOnly }: Common) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const live = { corp_type: get('corp_type'), business_type: get('business_type'), patent: get('patent'), patent_has: get('patent_has'), lab_has: get('lab_has') }
  return (
    <div className="space-y-2">
      <p className="text-[10px] text-gray-400 leading-snug">업체에 해당하는 구역은 자동으로 펼쳐집니다. 접힌 구역은 눌러서 열 수 있어요.</p>
      {SIDE_SECTIONS.map(s => {
        const auto = s.auto(live)
        const isOpen = open[s.id] ?? auto
        const n = count(s.groups, get)
        return (
          <div key={s.id} className="rounded-xl overflow-hidden border-2" style={{ borderColor: auto ? s.border : '#e5e7eb', background: '#fff' }}>
            <button type="button" onClick={() => setOpen(o => ({ ...o, [s.id]: !isOpen }))}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left" style={{ background: auto ? s.bg : '#f8f8f6' }}>
              <span className="text-[13px] font-black" style={{ color: auto ? s.color : '#6b7280' }}>{s.title}</span>
              <span className="text-[10px]" style={{ color: auto ? s.color : '#9ca3af' }}>{auto ? '▶ 해당 — 작성하세요' : s.hint}</span>
              {n.coreMissing > 0 && auto && <span className="text-[9px] font-bold bg-red-500 text-white rounded-full px-1.5">핵심 {n.coreMissing}칸 비어 있음</span>}
              <span className="ml-auto text-[10px] font-semibold px-1.5 rounded-full" style={{ background: auto ? '#fff' : '#eee', color: '#555' }}>{n.filled}/{n.total}</span>
              <span className="text-gray-400 text-[10px]">{isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              <div className="p-2">
                {s.groups.map(g => <Group key={g.title} g={g} tone={s.border} get={get} set={set} readOnly={readOnly} />)}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
