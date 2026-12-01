'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { HANDOVER_DOCS, missingHandover, type BizInfo } from '@/lib/handoverDocs'

// 사업자등록증·계약서 첨부. 사업자등록증을 올리면 읽은 글자를 onRead 로 돌려준다
export default function HandoverDocs({ customerId, opsCaseId, only, onRead, onMissing, onUploaded }: {
  customerId?: string
  opsCaseId?: string
  only?: string[]
  onRead?: (info: BizInfo, fresh: boolean) => void   // fresh=false 는 예전에 읽어 둔 값
  onMissing?: (missing: string[]) => void
  onUploaded?: () => void
}) {
  const [docs, setDocs] = useState<Record<string, any[]> | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const q = new URLSearchParams()
    if (customerId) q.set('customerId', customerId)
    if (opsCaseId) q.set('opsCaseId', opsCaseId)
    try {
      const r = await fetch('/api/handover-docs?' + q.toString())
      const j = await r.json()
      if (!r.ok) { setErr(j.error || '첨부 목록을 불러오지 못했습니다'); return }
      setDocs(j.docs || {})
      onMissing?.(missingHandover(j.docs))
      if (j.bizInfo) onRead?.(j.bizInfo, false)
    } catch { setErr('첨부 목록을 불러오지 못했습니다') }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, opsCaseId])
  useEffect(() => { load() }, [load])

  async function post(body: Record<string, any>) {
    const r = await fetch('/api/handover-docs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerId, opsCaseId, ...body }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error || '올리지 못했습니다')
    return j
  }

  async function upload(docType: string, list: FileList | null) {
    if (!list?.length) return
    setErr(''); setMsg(''); setBusy(docType)
    try {
      let info: BizInfo | null = null
      for (const file of Array.from(list)) {
        const s = await post({ action: 'sign', docType, filename: file.name })
        const up = await supabase.storage.from('consulting-docs').uploadToSignedUrl(s.path, s.token, file)
        if (up.error) throw new Error(up.error.message)
        const j = await post({ action: 'register', docType, filename: file.name, path: s.path })
        if (j.bizInfo) info = j.bizInfo
      }
      const next = { ...(docs || {}), [docType]: [...(docs?.[docType] || []), ...Array.from(list).map(f => ({ fileName: f.name, path: '' }))] }
      setDocs(next)
      await load()
      if (info) { onRead?.(info, true); setMsg('사업자등록증을 읽었습니다. 아래 내용을 확인하고 달라진 부분은 고쳐 주세요.') }
      else if (docType === 'biz_reg') setMsg('파일은 올렸지만 글자를 읽지 못했습니다. 직접 입력해 주세요.')
      onUploaded?.()
    } catch (e: any) { setErr(e?.message || '올리지 못했습니다') }
    finally { setBusy('') }
  }

  async function remove(docType: string, path: string) {
    try { await post({ action: 'remove', docType, path }); await load() }
    catch (e: any) { setErr(e?.message || '지우지 못했습니다') }
  }

  return (
    <div className="space-y-2">
      {HANDOVER_DOCS.filter(d => !only || only.includes(d.key)).map(d => {
        const files = docs?.[d.key] || []
        return (
          <div key={d.key} className={`rounded-xl border px-3 py-2.5 ${files.length ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50/60'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0b2140]">{d.label} {files.length ? <span className="text-emerald-600">✓</span> : <span className="text-red-500">없음</span>}</span>
              <label className={`text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer shrink-0 ${busy ? 'bg-gray-200 text-gray-500' : 'bg-[#0b2140] text-white'}`}>
                {busy === d.key ? (d.key === 'biz_reg' ? '읽는 중…' : '올리는 중…') : files.length ? '추가' : '파일 넣기'}
                <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" disabled={!!busy} onChange={e => { upload(d.key, e.target.files); e.target.value = '' }} />
              </label>
            </div>
            {files.map((f, i) => (
              <div key={f.path || i} className="flex items-center justify-between gap-2 mt-1 text-[11px] text-gray-600">
                <span className="truncate">{f.fileName}</span>
                {customerId && !opsCaseId && f.path && <button type="button" onClick={() => remove(d.key, f.path)} className="text-gray-400 hover:text-red-500 shrink-0">빼기</button>}
              </div>
            ))}
          </div>
        )
      })}
      {msg && <p className="text-[12px] font-semibold text-sky-700">{msg}</p>}
      {err && <p className="text-[12px] font-bold text-red-600">{err}</p>}
    </div>
  )
}
