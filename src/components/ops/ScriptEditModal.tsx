'use client'

// 기관 스크립트 내용 수정 — 글을 칸별로 고치고 [PDF 다시 만들기]를 누르면 같은 디자인의 새 PDF 가 만들어진다.
import { useEffect, useMemo, useState } from 'react'

type Seg = string | number
interface Field { path: Seg[]; group: string; label: string; value: string }

const SKIP = new Set(['t', 'kind', 'theme', 'accent', 'logo', 'pageBreak', 'docName', 'fileTitle', 'tocNote', 'ans', 'who', 'no', 'en', 'star', 'n', 'cols', 'toc', 'newPage', 'tel'])
const KEY: Record<string, string> = { q: '질문', short: '한 줄 답변', a: '상세 답변', text: '내용', title: '제목', sub: '부제', label: '이름', foot: '아래 메모', note: '코치 메모', big: '큰 글씨', lead: '소개 문장', kicker: '위 문구', value: '값', when: '시기', tag: '태그', cap: '표 제목' }

function collect(node: any, path: Seg[], out: Field[]) {
  if (typeof node === 'string') { if (node.trim()) out.push({ path, group: '', label: '', value: node }); return }
  if (Array.isArray(node)) { node.forEach((v, i) => collect(v, [...path, i], out)); return }
  if (node && typeof node === 'object') for (const k of Object.keys(node)) { if (SKIP.has(k) || k === 'brand') continue; collect(node[k], [...path, k], out) }
}
function labelOf(doc: any, path: Seg[]): { group: string; label: string } {
  if (path[0] === 'cover') return { group: '표지', label: path.slice(1).map(s => (typeof s === 'number' ? `${s + 1}번째` : KEY[s] || s)).join(' · ') || '표지' }
  if (path[0] === 'back') return { group: '끝 장', label: path.slice(1).map(s => KEY[s as string] || s).join(' · ') }
  const sec = path[0] === 'closing' ? doc.closing : doc.sections?.[path[1] as number]
  const secTitle = String(sec?.title || '').replace(/^\s*\d+[.)]\s*/, '')
  const group = path[0] === 'closing' ? '마무리' : `PART ${(path[1] as number) + 1} · ${secTitle}`
  const rest = path.slice(path[0] === 'closing' ? 1 : 2)
  const parts: string[] = []
  rest.forEach((s, i) => {
    if (s === 'blocks') return
    if (typeof s === 'number') { if (rest[i - 1] === 'blocks') return; parts.push(`${s + 1}번`); return }
    parts.push(KEY[s] || s)
  })
  return { group, label: parts.join(' · ') || '제목' }
}
function setAt(root: any, path: Seg[], v: string) { let n = root; for (let i = 0; i < path.length - 1; i++) n = n[path[i]]; n[path[path.length - 1]] = v }

export default function ScriptEditModal({ caseId, path, kind, label, fileName, onClose, onDone }: {
  caseId: string; path: string; kind: string; label: string; fileName: string; onClose: () => void; onDone: (docs: any[]) => void
}) {
  const [doc, setDoc] = useState<any>(null)
  const [vals, setVals] = useState<Record<string, string>>({})
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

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

  const fields = useMemo(() => {
    if (!doc) return [] as Field[]
    const out: Field[] = []
    collect(doc.cover, ['cover'], out)
    ;(doc.sections || []).forEach((s: any, i: number) => collect(s, ['sections', i], out))
    if (doc.closing) collect(doc.closing, ['closing'], out)
    collect(doc.back, ['back'], out)
    return out.map(f => { const l = labelOf(doc, f.path); return { ...f, group: l.group, label: l.label } })
  }, [doc])
  const groups = useMemo(() => { const m = new Map<string, Field[]>(); fields.forEach(f => { if (!m.has(f.group)) m.set(f.group, []); m.get(f.group)!.push(f) }); return [...m.entries()] }, [fields])
  const key = (f: Field) => JSON.stringify(f.path)
  const changed = fields.filter(f => key(f) in vals && vals[key(f)] !== f.value).length

  async function rebuild() {
    if (!doc) return
    setBusy(true); setErr('')
    try {
      const next = JSON.parse(JSON.stringify(doc))
      fields.forEach(f => { const k = key(f); if (k in vals && vals[k] !== f.value) setAt(next, f.path, vals[k]) })
      const r = await fetch('/api/agent-jobs/doc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ case_id: caseId, doc: next, kind, label, fileName }) })
      const j = await r.json()
      if (!r.ok) setErr(j.error || 'PDF 만들기 실패'); else { onDone(j.docs || []); onClose() }
    } catch { setErr('네트워크 오류') }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 px-3" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
          <p className="flex-1 text-[13px] font-black text-[#1B2A45]">내용 수정 <span className="font-normal text-gray-400">· {fileName}</span></p>
          <button type="button" onClick={onClose} className="text-[12px] font-semibold text-gray-400">닫기</button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {!doc && !err && <p className="text-[12px] text-gray-400">불러오는 중…</p>}
          {err && <p className="text-[12px] text-rose-600">{err}</p>}
          {groups.map(([g, fs]) => (
            <details key={g} className="rounded-xl border border-gray-200" open={g === '표지'}>
              <summary className="cursor-pointer select-none rounded-xl bg-gray-50 px-3 py-2 text-[12px] font-bold text-[#1B2A45]">{g} <span className="font-normal text-gray-400">· {fs.length}칸</span></summary>
              <div className="space-y-2 p-3">
                {fs.map(f => {
                  const k = key(f), v = k in vals ? vals[k] : f.value
                  const mod = k in vals && vals[k] !== f.value
                  return (
                    <label key={k} className="block">
                      <span className={'text-[10px] font-bold ' + (mod ? 'text-orange-600' : 'text-gray-400')}>{f.label}{mod ? ' · 수정됨' : ''}</span>
                      <textarea value={v} onChange={e => setVals(p => ({ ...p, [k]: e.target.value }))} rows={Math.min(8, Math.max(1, Math.ceil(v.length / 70)))}
                        className="mt-0.5 w-full resize-y rounded-lg border border-gray-200 px-2.5 py-1.5 text-[12px] leading-relaxed focus:border-orange-400 focus:outline-none" />
                    </label>
                  )
                })}
              </div>
            </details>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-gray-100 px-4 py-3">
          <p className="flex-1 text-[10.5px] text-gray-400">고친 칸 {changed}개 · 디자인은 그대로, 글만 바뀐 새 PDF가 만들어져 목록에 추가됩니다(약 30초).</p>
          <button type="button" disabled={busy || !doc || !changed} onClick={rebuild} className="rounded-lg bg-orange-500 px-4 py-2 text-[12px] font-bold text-white disabled:opacity-40">{busy ? 'PDF 만드는 중…' : 'PDF 다시 만들기'}</button>
        </div>
      </div>
    </div>
  )
}
