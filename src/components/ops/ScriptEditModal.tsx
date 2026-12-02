'use client'

// 기관 스크립트 내용 수정 — 인콜일지 왼쪽 반투명 영역에 크게 띄운다. 왼쪽에서 구간을 고르고, 오른쪽에서 글을 고친 뒤 [PDF 다시 만들기].
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'

type Seg = string | number
interface Field { path: Seg[]; group: string; ctx: string; name: string; value: string }

const SKIP = new Set(['t', 'kind', 'theme', 'accent', 'logo', 'icon', 'pageBreak', 'docName', 'fileTitle', 'tocNote', 'ans', 'who', 'no', 'en', 'star', 'n', 'cols', 'toc', 'newPage', 'tel', 'brand'])
const BK: Record<string, string> = { warn: '하지 마세요 상자', must: '꼭 지키기 상자', key: '꼭 기억 상자', check: '확인 상자', info: '참고 상자' }
const TALK = /(전화|방문|실전|상담)[^|]{0,14}스크립트|Q&A|예상 질문|질문 및 답변/
const ATTACK = /공략|거절 (대응|멘트)|반론/
const bare = (t: any) => String(t || '').replace(/^\s*\d+[.)]\s*/, '')
const cut = (t: any, n = 22) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n) + '…' : x }
// PDF 만들 때 빠지는 구간(대표님의 상황 1인칭 발표용) — 고쳐도 PDF 에 나오지 않으므로 목록에서 뺀다
const dropped = (s: any) => /대표님의 상황|상황 설명|사업 소개|1인칭 발표/.test(String(s?.title || '')) && !(s?.blocks || []).some((b: any) => b.t === 'qa')

function collect(node: any, path: Seg[], out: { path: Seg[]; value: string }[]) {
  if (typeof node === 'string') { if (node.trim()) out.push({ path, value: node }); return }
  if (Array.isArray(node)) { node.forEach((v, i) => collect(v, [...path, i], out)); return }
  if (node && typeof node === 'object') for (const k of Object.keys(node)) { if (SKIP.has(k)) continue; collect(node[k], [...path, k], out) }
}

function describe(doc: any, path: Seg[], qn: Map<string, string>): { group: string; ctx: string; name: string } {
  const p = path.map(String)
  if (p[0] === 'cover') {
    if (p[1] === 'title') return { group: '표지', ctx: '표지 · 맨 앞 장', name: '큰 제목 (두 줄 이상이면 줄바꿈 그대로)' }
    if (p[1] === 'kicker') return { group: '표지', ctx: '표지 · 제목 위', name: '작은 문구' }
    if (p[1] === 'lead') return { group: '표지', ctx: '표지 · 왼쪽 주황 줄 옆', name: '소개 문장' }
    if (p[1] === 'meta') { const m = doc.cover.meta?.[Number(p[2])] || []; return { group: '표지', ctx: '표지 · 아래 업체·대표 이름', name: `${m[0] || '정보'} 내용` } }
    if (p[1] === 'stats') {
      const i = Number(p[2]), nm = ({ label: '카드 이름(작은 글씨)', value: '숫자(큰 글씨)', sub: '보조 설명(작은 글씨)' } as any)[p[3]] || p[3]
      return { group: '상담 작전판', ctx: `상담 작전판 · 맨 위 숫자 카드 ${i + 1}번째`, name: nm }
    }
    return { group: '표지', ctx: '표지', name: p.slice(1).join(' › ') }
  }
  if (p[0] === 'back') return { group: '끝 장', ctx: '맨 뒤 장', name: ({ title: '제목', sub: '아래 문구', foot: '맨 아래 작은 글씨' } as any)[p[1]] || p[1] }
  const closing = p[0] === 'closing'
  const sec = closing ? doc.closing : doc.sections?.[Number(p[1])]
  const secTitle = bare(sec?.title)
  const group = closing ? '마무리' : `${secTitle}`
  const rest = p.slice(closing ? 1 : 2)
  if (rest[0] === 'title') return { group, ctx: `「${secTitle}」 구간 · 쪽 머리`, name: '구간 제목 (파란 탭에 표시)' }
  if (rest[0] === 'sub') return { group, ctx: `「${secTitle}」 구간 · 쪽 머리 아래`, name: '작은 설명 문장' }
  if (rest[0] !== 'blocks') return { group, ctx: `「${secTitle}」 구간`, name: rest.join(' › ') }
  const bi = Number(rest[1]), b = sec.blocks[bi] || {}, r = rest.slice(2)
  const ctxBase = `「${secTitle}」`
  const num = (x: string) => Number(x) + 1
  switch (b.t) {
    case 'qa': {
      if (r[0] === 'title') return { group, ctx: `${ctxBase} · 질문 묶음 제목`, name: '장면 이름 (카드 맨 위 파란 줄)' }
      const k = Number(r[1]), it = b.items?.[k] || {}, no = qn.get(`${p[0]}${p[1] ?? ''}:${bi}:${k}`) || `${k + 1}`
      const c = `${ctxBase} · ${no} 「${cut(it.q)}」`
      const f = r.slice(2)
      if (f[0] === 'q') return { group, ctx: c, name: '상담원(담당자)이 하는 질문' }
      if (f[0] === 'short') return { group, ctx: c, name: '대표님 한 줄 답변 (주황 상자 안 굵은 글씨)' }
      if (f[0] === 'a') return { group, ctx: c, name: `대표님 상세 답변 ${num(f[1])}번째 문단 (한 줄 답변 아래 따옴표 글)` }
      if (f[0] === 'note') return { group, ctx: c, name: `${it.note?.kind === 'warn' || it.note?.kind === 'must' ? '꼭 지키기' : '코치 메모'} (카드 위쪽 연한 상자)` }
      return { group, ctx: c, name: f.join(' › ') }
    }
    case 'cards': { const k = Number(r[1]); const it = b.items?.[k] || {}; return { group, ctx: `${ctxBase} · 번호 카드 ${k + 1}번째 「${cut(it.title)}」`, name: ({ title: '카드 제목', text: '카드 본문', tag: '작은 이름표(Point 1 등)', foot: '카드 아래 메모' } as any)[r[2]] || (r[2] === 'items' ? `카드 목록 ${num(r[3])}번째 줄` : r[2]) } }
    case 'callout': return { group, ctx: `${ctxBase} · ${BK[b.kind] || '안내 상자'} 「${cut(b.title || b.text)}」`, name: r[0] === 'title' ? '상자 제목' : r[0] === 'text' ? '상자 본문' : r[0] === 'items' ? `상자 목록 ${num(r[1])}번째 줄` : r[0] }
    case 'steps': case 'flow': case 'timeline': { const k = Number(r[1]); const it = b.items?.[k] || {}; return { group, ctx: `${ctxBase} · 진행 순서 ${k + 1}번째 「${cut(it.title || it)}」`, name: ({ title: '순서 제목', text: '순서 설명', when: '시기' } as any)[r[2]] || '순서 글' } }
    case 'check': { const c = Number(r[1]); const col = b.cols?.[c] || {}; return { group, ctx: `${ctxBase} · 체크 목록 「${cut(col.title)}」`, name: r[2] === 'title' ? '목록 제목' : `${num(r[3])}번째 줄` } }
    case 'dont': return { group, ctx: `${ctxBase} · 하지 말 것 목록 「${cut(b.title || '절대 하지 말 것')}」`, name: r[0] === 'title' ? '목록 제목' : `${num(r[1])}번째 줄` }
    case 'list': return { group, ctx: `${ctxBase} · 체크 목록`, name: `${num(r[1])}번째 줄` }
    case 'summary': return { group, ctx: `${ctxBase} · 지참 서류 상자`, name: r[0] === 'text' ? '서류 이름들 (쉼표로 구분 — 줄마다 한 항목으로 나뉨)' : '아래 안내 문장' }
    case 'dark': return { group, ctx: `${ctxBase} · 강조 상자`, name: ({ label: '이름', big: '큰 글씨', text: '본문' } as any)[r[0]] || '항목' }
    case 'table': return { group, ctx: `${ctxBase} · 표 「${cut(b.cap || '')}」`, name: r[0] === 'cap' ? '표 제목' : r[0] === 'head' ? `머리글 ${num(r[1])}번째 칸` : r[0] === 'note' ? '표 아래 메모' : `${num(r[1])}행 ${r[2] === 'c' ? num(r[3]) : num(r[2])}열` }
    case 'p': case 'say': return { group, ctx: `${ctxBase} · 안내 글`, name: '본문' }
    case 'h3': return { group, ctx: `${ctxBase} · 소제목`, name: '소제목 글' }
    default: return { group, ctx: `${ctxBase} · ${b.t || '글'}`, name: r.join(' › ') || '글' }
  }
}
function setAt(root: any, path: Seg[], v: string) { let n = root; for (let i = 0; i < path.length - 1; i++) n = n[path[i]]; n[path[path.length - 1]] = v }

export default function ScriptEditModal({ caseId, path, kind, label, fileName, onClose, onDone }: {
  caseId: string; path: string; kind: string; label: string; fileName: string; onClose: () => void; onDone: (docs: any[]) => void
}) {
  const [doc, setDoc] = useState<any>(null)
  const [vals, setVals] = useState<Record<string, string>>({})
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [cur, setCur] = useState('')
  const [wide, setWide] = useState(true)
  const [mounted, setMounted] = useState(false)

  useEffect(() => { setMounted(true); const f = () => setWide(window.innerWidth >= 1000); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`/api/agent-jobs/doc?path=${encodeURIComponent(path)}&case_id=${encodeURIComponent(caseId)}`)
        const j = await r.json()
        if (!r.ok) { setErr(j.error || '불러오기 실패'); return }
        setDoc(j.doc)
      } catch { setErr('네트워크 오류') }
    })()
  }, [path, caseId])

  const { fields, groups } = useMemo(() => {
    if (!doc) return { fields: [] as Field[], groups: [] as { g: string; fs: Field[] }[] }
    // 질문 번호(Q01…)는 PDF 와 같은 순서로 센다
    const qn = new Map<string, string>(); let q = 0, h = 0
    ;(doc.sections || []).forEach((s: any, i: number) => {
      if (dropped(s)) return
      const attack = ATTACK.test(String(s.title || '')) && !TALK.test(String(s.title || ''))
      ;(s.blocks || []).forEach((b: any, j: number) => { if (b.t === 'qa') (b.items || []).forEach((_: any, k: number) => { qn.set(`sections${i}:${j}:${k}`, attack ? `거절 대응 ${++h}` : `Q${String(++q).padStart(2, '0')}`) }) })
    })
    const raw: { path: Seg[]; value: string }[] = []
    collect(doc.cover, ['cover'], raw)
    ;(doc.sections || []).forEach((s: any, i: number) => { if (!dropped(s)) collect(s, ['sections', i], raw) })
    if (doc.closing) collect(doc.closing, ['closing'], raw)
    collect(doc.back, ['back'], raw)
    const fs: Field[] = raw.map(f => ({ ...f, ...describe(doc, f.path, qn) }))
    const order: string[] = []; const m = new Map<string, Field[]>()
    fs.forEach(f => { if (!m.has(f.group)) { m.set(f.group, []); order.push(f.group) } m.get(f.group)!.push(f) })
    // 표지 → 상담 작전판 → 구간들 → 끝 장 순서로
    const rank = (g: string) => g === '표지' ? 0 : g === '상담 작전판' ? 1 : g === '끝 장' ? 99 : 2
    order.sort((a, b) => rank(a) - rank(b))
    return { fields: fs, groups: order.map(g => ({ g, fs: m.get(g)! })) }
  }, [doc])
  useEffect(() => { if (!cur && groups.length) setCur(groups[0].g) }, [groups, cur])

  const key = (f: Field) => JSON.stringify(f.path)
  const isMod = (f: Field) => key(f) in vals && vals[key(f)] !== f.value
  const changed = fields.filter(isMod).length
  const active = groups.find(x => x.g === cur) || groups[0]

  async function rebuild() {
    if (!doc) return
    setBusy(true); setErr('')
    try {
      const next = JSON.parse(JSON.stringify(doc))
      fields.forEach(f => { if (isMod(f)) setAt(next, f.path, vals[key(f)]) })
      const r = await fetch('/api/agent-jobs/doc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ case_id: caseId, doc: next, kind, label, fileName }) })
      const j = await r.json()
      if (!r.ok) setErr(j.error || 'PDF 만들기 실패'); else { onDone(j.docs || []); onClose() }
    } catch { setErr('네트워크 오류') }
    setBusy(false)
  }

  if (!mounted) return null
  // 오른쪽 상세 창(인콜일지)은 그대로 두고, 그 왼쪽 반투명 영역에 크게 띄운다
  const box: React.CSSProperties = wide ? { position: 'fixed', top: 14, bottom: 14, left: 14, right: 'calc(min(560px, 100vw) + 14px)' } : { position: 'fixed', inset: 0 }
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, pointerEvents: 'none' }}>
      <div style={{ ...box, pointerEvents: 'auto' }} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
        <div className="flex items-center gap-3 bg-[#14213d] px-5 py-3 text-white">
          <p className="flex-1 text-[14px] font-black">내용 수정 <span className="ml-2 text-[12px] font-normal text-white/60">{fileName}</span></p>
          <span className="text-[11px] text-white/70">고친 칸 {changed}개</span>
          <button type="button" onClick={onClose} className="rounded-md bg-white/15 px-3 py-1 text-[12px] font-bold hover:bg-white/25">닫기</button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav className="w-[210px] shrink-0 overflow-y-auto border-r border-gray-100 bg-gray-50 p-2">
            <p className="px-2 py-1 text-[10px] font-bold text-gray-400">고칠 곳을 고르세요</p>
            {groups.map(({ g, fs }) => {
              const n = fs.filter(isMod).length
              return (
                <button key={g} type="button" onClick={() => setCur(g)} className={'mb-1 block w-full rounded-lg px-3 py-2 text-left text-[12px] leading-snug ' + (g === active?.g ? 'bg-white font-black text-[#14213d] shadow-sm ring-1 ring-orange-300' : 'font-semibold text-gray-600 hover:bg-white')}>
                  {g}<span className="ml-1 text-[10px] font-normal text-gray-400">{fs.length}칸</span>{n > 0 && <span className="ml-1 rounded bg-orange-500 px-1 text-[9px] font-bold text-white">{n}</span>}
                </button>
              )
            })}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto px-5 py-4">
            {!doc && !err && <p className="text-[12px] text-gray-400">불러오는 중…</p>}
            {err && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-600">{err}</p>}
            {active && (
              <div className="space-y-3.5">
                <p className="text-[13px] font-black text-[#14213d]">{active.g}</p>
                {active.fs.map(f => {
                  const k = key(f), v = k in vals ? vals[k] : f.value
                  return (
                    <label key={k} className="block">
                      <span className="block text-[10.5px] leading-snug text-gray-400">{f.ctx}</span>
                      <span className={'block text-[12px] font-bold ' + (isMod(f) ? 'text-orange-600' : 'text-[#1B2A45]')}>{f.name}{isMod(f) ? ' · 수정됨' : ''}</span>
                      <textarea value={v} onChange={e => setVals(p => ({ ...p, [k]: e.target.value }))} rows={Math.min(10, Math.max(2, Math.ceil(v.length / 90)))}
                        className={'mt-1 w-full resize-y rounded-lg border px-3 py-2 text-[13px] leading-relaxed focus:border-orange-400 focus:outline-none ' + (isMod(f) ? 'border-orange-300 bg-orange-50/40' : 'border-gray-200')} />
                    </label>
                  )
                })}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 border-t border-gray-100 bg-white px-5 py-3">
          <p className="flex-1 text-[11px] text-gray-400">디자인은 그대로, 글만 바뀐 새 PDF가 만들어져 &quot;만들어진 자료&quot;에 추가됩니다(약 30초). 원래 파일은 그대로 남습니다.</p>
          <button type="button" disabled={busy || !doc || !changed} onClick={rebuild} className="rounded-lg bg-orange-500 px-5 py-2.5 text-[13px] font-black text-white disabled:opacity-40">{busy ? 'PDF 만드는 중…' : 'PDF 다시 만들기'}</button>
        </div>
      </div>
    </div>,
    document.body
  )
}
