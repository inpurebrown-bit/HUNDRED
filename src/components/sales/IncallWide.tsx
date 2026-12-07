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
const NAVY = '#0b2140', GOLD = '#b8995a', GOLD_L = '#e6d4a3', LINE = '#ddd5bd'
function chooseColor(o: string, tone: string, key?: string) {
  if ((key === 'tax_status' || key === 'rehab') && o === '있음') return '#8f2d2d'
  if (o === '불가' || o === '적자') return '#8f2d2d'
  return NAVY
}
function _unused(o: string, tone: string) {
  if (o === '가능' || o === '흑자' || o === '받음') return '#059669'
  if (o === '불가' || o === '적자') return '#dc2626'
  if (o === '있음' || o === '없음') return tone
  return tone
}

// ── 한 칸 (라벨 + 입력이 같은 줄) ───────────────────────────────────────
function Field({ f, get, set, readOnly, tone, fw, compact }: Common & { f: IField; tone: string; fw: number; compact?: boolean }) {
  if (f.when && get(f.when.key) !== f.when.eq) return null
  const v = get(f.key)
  const w0 = f.w ?? fw
  const wide3 = f.type === 'choice' && (f.options?.length ?? 0) >= 3   // 선택지가 3개 이상이면 한 줄을 다 쓴다
  const w = wide3 ? 12 : compact ? (w0 >= 8 ? 12 : 6) : w0
  const long = f.type === 'long'
  // 캡슐 한 칸: 왼쪽 = 질문(금빛 글씨), 오른쪽 = 답(진한 남색 글씨)
  const shape = long ? (compact ? 'flex-col rounded-lg' : 'flex-col rounded-3xl') : (compact ? 'items-stretch min-h-[30px] rounded-lg' : 'items-stretch min-h-[44px] rounded-full')
  const box = `flex ${shape} bg-white border overflow-hidden transition-shadow focus-within:shadow-[0_0_0_3px_rgba(184,153,90,.22)] ${f.core ? 'border-[#b8995a]' : 'border-[#ddd5bd]'}`
  const lab = (
    <div className={`${long ? 'px-5 pt-2.5 pb-1.5' : `${compact ? 'w-[70px] pl-2 pr-1' : 'w-[104px] pl-5 pr-2'} shrink-0 self-stretch`} flex items-center gap-1.5 text-[11px] leading-tight tracking-tight font-semibold`} style={{ background: NAVY, color: f.core ? GOLD_L : '#c9d3e6' }}>
      {f.core && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: GOLD }} />}{f.label}
    </div>
  )
  const inp = (compact ? '!px-2 !py-1 !text-[11.5px] ' : '') + 'flex-1 min-w-0 text-[13px] font-semibold text-[#0b2140] bg-transparent border-0 outline-none focus:outline-none focus:ring-0 pl-4 pr-4 py-2 placeholder:text-[#cfc8b2] placeholder:font-normal disabled:text-[#3b4660]'
  let body: React.ReactNode
  if (f.type === 'choice') {
    body = (
      <div className={`flex flex-wrap items-center flex-1 ${compact ? 'gap-1 px-1.5 py-0.5' : 'gap-1.5 pl-4 pr-3 py-1'}`}>
        {(f.options || []).map(o => {
          const on = v === o
          return (
            <button key={o} type="button" disabled={readOnly} onClick={() => set(f.key, on ? '' : o)}
              className={`${compact ? 'px-2 py-0.5 text-[11px]' : 'px-3.5 py-1 text-[12px]'} rounded-full font-semibold whitespace-nowrap transition-colors ${on ? '' : 'bg-[#f4f1e6] text-[#9a947c] hover:text-[#0b2140]'} disabled:cursor-default`}
              style={on ? { background: chooseColor(o, tone, f.key), color: GOLD_L } : undefined}>{o === '있음' ? '있' : o === '없음' ? '없' : o}</button>
          )
        })}
      </div>
    )
  } else if (f.type === 'multi') {
    const toks = v.split(',').map(s => s.trim()).filter(Boolean)
    const opts = f.options || []
    const extra = toks.filter(t => !opts.includes(t))
    body = (
      <div className="flex flex-wrap gap-1.5 pl-4 pr-3 py-2 flex-1">
        {[...opts, ...extra].map(o => {
          const on = toks.includes(o)
          return (
            <button key={o} type="button" disabled={readOnly}
              onClick={() => set(f.key, (on ? toks.filter(t => t !== o) : [...toks, o]).join(', '))}
              className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors ${on ? '' : 'bg-[#f4f1e6] text-[#9a947c] hover:text-[#0b2140]'} disabled:cursor-default`}
              style={on ? { background: NAVY, color: GOLD_L } : undefined}>{o}</button>
          )
        })}
      </div>
    )
  } else if (f.type === 'asset') {
    const tk = `asset_${f.assetKey}_type`, vk = `asset_${f.assetKey}_value`
    const t = get(tk)
    body = (
      <div className={`flex flex-1 items-center min-w-0 ${compact ? 'gap-1 px-1.5 py-0.5' : 'gap-1.5 pl-4 pr-3 py-1.5'}`}>
        <div className="flex gap-1.5">
          {[{ k: 'owned', l: '자가' }, { k: 'rented', l: '임차' }].map(({ k, l }) => (
            <button key={k} type="button" disabled={readOnly} onClick={() => set(tk, t === k ? '' : k)}
              className={`${compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-3.5 py-1 text-[12px]'} whitespace-nowrap rounded-full font-semibold transition-colors ${t === k ? '' : 'bg-[#f4f1e6] text-[#9a947c] hover:text-[#0b2140]'} disabled:cursor-default`}
              style={t === k ? (k === 'owned' ? { background: NAVY, color: GOLD_L } : { background: GOLD, color: NAVY }) : undefined}>{l}</button>
          ))}
        </div>
        {t !== '' && (
          <input type="text" disabled={readOnly} value={get(vk)} onChange={e => set(vk, e.target.value)}
            placeholder={t === 'owned' ? '시세' : '보증금'} className={`${inp} !pl-3 !pr-2 !py-1 border-b border-[#e4dcc4]`} />
        )}
      </div>
    )
  } else if (long) {
    body = <textarea disabled={readOnly} value={v} onChange={e => set(f.key, e.target.value)} rows={2} placeholder="—" className={`${inp} resize-y w-full leading-relaxed !px-5 !pt-1 !pb-3`} />
  } else if (f.type === 'date') {
    body = <input type="date" disabled={readOnly} value={v} onChange={e => set(f.key, e.target.value)} className={inp} />
  } else {
    body = <input type="text" disabled={readOnly} value={f.key === 'phone' ? phoneFmt(v) : v}
      onChange={e => set(f.key, f.key === 'phone' ? phoneFmt(e.target.value) : e.target.value)}
      placeholder="—" className={inp} />
  }
  return <div className={box} style={{ gridColumn: `span ${w} / span ${w}` }}>{lab}{body}</div>
}

function Group({ g, tone, compact, ...c }: Common & { g: IGroup; tone: string; compact?: boolean }) {
  return (
    <div className={compact ? 'mb-3' : 'mb-8'}>
      <div className={`flex items-center gap-3 px-1 ${compact ? 'mb-1.5' : 'mb-3.5'}`}>
        <span className="text-[14px] font-bold text-[#0b2140]" style={{ fontFamily: '"Noto Serif KR","Batang",serif', letterSpacing: '0.04em' }}>{g.title}</span>
        <span className="flex-1 h-px" style={{ background: 'linear-gradient(90deg,#b8995a,rgba(184,153,90,0))' }} />
      </div>
      <div className={`grid ${compact ? 'gap-1.5' : 'gap-x-4 gap-y-3.5'}`} style={{ gridTemplateColumns: `repeat(${compact ? 12 : (g.cols ?? 12)}, minmax(0, 1fr))` }}>
        {g.fields.map(f => <Field key={f.key} f={f} tone={tone} fw={g.fw ?? 4} compact={compact} {...c} />)}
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
export function IncallWideLeft({ get, set, readOnly, extra, compact }: Common & { extra?: React.ReactNode; compact?: boolean }) {
  const n = count(LEFT_GROUPS, get)
  const last = LEFT_GROUPS.length - 1
  return (
    <div>
      <div className="flex items-center gap-2 mb-3 px-5 py-2 rounded-full text-[12px] font-semibold border" style={{ background: '#fbf8ef', borderColor: LINE, color: NAVY }}>
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: n.coreMissing ? '#b45309' : '#2f7d5b' }} />
        {n.coreMissing ? `핵심 항목 ${n.coreTotal - n.coreMissing}/${n.coreTotal} · 금색 점이 있는 칸을 채워 주세요` : '핵심 항목을 모두 채웠습니다'}
        <span className="ml-auto font-medium text-[#a39c85]">전체 {n.filled}/{n.total}</span>
      </div>
      {LEFT_GROUPS.map((g, i) => (
        <div key={g.title}>
          {i === last && extra}
          <Group g={g} tone="#0b2140" get={get} set={set} readOnly={readOnly} compact={compact} />
        </div>
      ))}
    </div>
  )
}

// ── 가운데: 해당 업종 구역 (접고 펼치기) ───────────────────────────────
export function IncallWideSide({ get, set, readOnly, compact }: Common & { compact?: boolean }) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const live = { corp_type: get('corp_type'), business_type: get('business_type'), patent: get('patent'), patent_has: get('patent_has'), lab_has: get('lab_has') }
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-[#a39c85] leading-snug px-1">업체에 해당하는 구역은 자동으로 펼쳐집니다. 접힌 구역은 눌러서 열 수 있어요.</p>
      {SIDE_SECTIONS.map(s => {
        const auto = s.auto(live)
        const isOpen = open[s.id] ?? auto
        const n = count(s.groups, get)
        return (
          <div key={s.id} className="rounded-3xl overflow-hidden border" style={{ borderColor: auto ? GOLD : LINE, background: '#fff', boxShadow: auto ? '0 6px 18px -12px rgba(11,33,64,.35)' : 'none' }}>
            <button type="button" onClick={() => setOpen(o => ({ ...o, [s.id]: !isOpen }))}
              className="w-full flex items-center gap-2.5 px-5 py-3 text-left" style={{ background: auto ? '#faf5e6' : '#fbfaf6' }}>
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: auto ? GOLD : '#d6d0bd' }} />
              <span className="text-[14px] font-bold" style={{ color: auto ? NAVY : '#8a8570', fontFamily: '"Noto Serif KR","Batang",serif' }}>{s.title}</span>
              <span className="text-[11px]" style={{ color: auto ? '#8a7a4c' : '#b3ad98' }}>{auto ? '해당 — 작성하세요' : s.hint}</span>
              {n.coreMissing > 0 && auto && <span className="text-[10px] font-semibold rounded-full px-2 py-0.5" style={{ background: NAVY, color: GOLD_L }}>핵심 {n.coreMissing}칸</span>}
              <span className="ml-auto text-[11px] font-medium text-[#a39c85]">{n.filled}/{n.total}</span>
              <span className="text-[#b8995a] text-[10px]">{isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              <div className="p-3">
                {s.groups.map(g => <Group key={g.title} g={g} tone={s.border} get={get} set={set} readOnly={readOnly} compact={compact} />)}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ── 관리팀 보기 전용: 한눈에 보는 촘촘한 표 (글은 잘리지 않고 줄바꿈) ──────────
const showVal = (f: IField, get: Get) => {
  if (f.type !== 'asset') return f.key === 'phone' ? phoneFmt(get(f.key)) : get(f.key)
  const t = get(`asset_${f.assetKey}_type`), v = get(`asset_${f.assetKey}_value`)
  const l = t === 'owned' ? '자가' : t === 'rented' ? '임차' : ''
  return [l, v].filter(Boolean).join(' ')
}
/** 글 길이에 따라 칸 너비(6칸 중) */
const spanOf = (v: string) => (v.includes('\n') || v.length > 30 ? 6 : v.length > 12 ? 4 : 2)

function DenseRows({ rows }: { rows: { key: string; label: string; v: string; core?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-px bg-[#e4ddc8] border border-[#e4ddc8] rounded-md overflow-hidden">
      {rows.map(r => (
        <div key={r.key} className="flex min-w-0 bg-white" style={{ flex: `1 1 calc(${(spanOf(r.v) / 6) * 100}% - 1px)` }}>
          <span className="w-[62px] shrink-0 flex items-center px-1.5 py-[3px] text-[10px] leading-tight font-semibold bg-[#eef0f5] text-[#4a5775]">{r.label}</span>
          <span className={`flex-1 min-w-0 px-1.5 py-[3px] text-[11px] leading-snug font-semibold whitespace-pre-wrap break-words ${r.v ? 'text-[#0b2140]' : r.core ? 'text-[#b45309]' : 'text-[#c9c4b2]'}`}>{r.v || (r.core ? '미입력' : '—')}</span>
        </div>
      ))}
    </div>
  )
}

const DenseTitle = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[11px] font-black text-[#0b2140] mt-2 mb-0.5 pl-1.5 border-l-[3px] border-[#b8995a] leading-tight">{children}</p>
)

export function IncallDense({ get, extraRows = [] }: { get: Get; extraRows?: { key: string; label: string; v: string }[] }) {
  const rowsOf = (g: IGroup) => g.fields.filter(f => !f.when || get(f.when.key) === f.when.eq).map(f => ({ key: f.key, label: f.label, v: String(showVal(f, get) || '').trim(), core: f.core }))
  const live = { corp_type: get('corp_type'), business_type: get('business_type'), patent: get('patent'), patent_has: get('patent_has'), lab_has: get('lab_has') }
  const last = LEFT_GROUPS.length - 1
  return (
    <div className="px-2 pb-2">
      {LEFT_GROUPS.map((g, i) => (
        <div key={g.title}>
          {i === last && extraRows.length > 0 && <div className="mt-2"><DenseRows rows={extraRows} /></div>}
          <DenseTitle>{g.title}</DenseTitle>
          <DenseRows rows={rowsOf(g)} />
        </div>
      ))}
      {/* 업종별 구역은 적은 것만 */}
      {SIDE_SECTIONS.map(s => {
        const rows = s.groups.flatMap(rowsOf).filter(r => r.v)
        if (!rows.length && !s.auto(live)) return null
        return (
          <div key={s.id}>
            <DenseTitle>{s.title}{!rows.length && <span className="ml-1.5 font-medium text-[#a39c85]">적은 내용 없음</span>}</DenseTitle>
            {rows.length > 0 && <DenseRows rows={rows} />}
          </div>
        )
      })}
    </div>
  )
}
