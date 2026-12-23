'use client'

import React, { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BIZ_INFO_FIELDS, BIZ_LOANS, BIZ_REVENUES, BIZ_OTHER_FIELDS, combine, manwonText, mainBusiness, type Biz } from '@/lib/businesses'

// 인콜일지 탭의 사업장 구분. 본 사업장(children)은 기존 화면 그대로, 추가 사업장은 각자의 인콜카드, "합산"은 나란히 비교
export default function BusinessTabs({ caseId, details, customerDetails, fallbackName, onChange, children }: {
  caseId: string
  details: any
  customerDetails: any
  fallbackName: string
  onChange: (patch: Record<string, any>) => void
  children: React.ReactNode
}) {
  const extras: Biz[] = Array.isArray(details?.businesses) ? details.businesses : []
  const [sel, setSel] = useState('main')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const main = mainBusiness(details, customerDetails, fallbackName)
  const cur = extras.find(b => b.id === sel)
  const view = sel === 'sum' && extras.length ? 'sum' : cur ? 'extra' : 'main'
  const label = (b: Biz, i: number) => `${i + 1}. ${b.name || (i ? '새 사업장' : '사업장 1')}`

  function add() {
    const b: Biz = { id: 'b' + Date.now().toString(36), name: '' }
    onChange({ businesses: [...extras, b] }); setSel(b.id); setMsg('')
  }
  const patch = (key: string, val: string) => onChange({ businesses: extras.map(b => (b.id === sel ? { ...b, [key]: val } : b)) })
  function remove() {
    if (!cur || !confirm(`"${cur.name || '새 사업장'}"의 인콜카드를 삭제할까요? 올려 둔 서류는 남고 첫 번째 사업장 서류로 표시됩니다.`)) return
    onChange({ businesses: extras.filter(b => b.id !== cur.id) }); setSel('main')
  }

  async function uploadCert(list: FileList | null) {
    const file = list?.[0]
    if (!file || !cur) return
    setBusy(true); setMsg('')
    try {
      const post = async (body: Record<string, any>) => {
        const r = await fetch('/api/handover-docs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ opsCaseId: caseId, docType: 'biz_reg', bizId: cur.id, ...body }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j.error || '올리지 못했습니다')
        return j
      }
      const s = await post({ action: 'sign', filename: file.name })
      const up = await supabase.storage.from('consulting-docs').uploadToSignedUrl(s.path, s.token, file)
      if (up.error) throw new Error(up.error.message)
      const j = await post({ action: 'register', filename: file.name, path: s.path })
      const info = j.bizInfo || {}
      // 화면이 들고 있는 값에도 파일을 더해야 다음 저장 때 지워지지 않는다
      const docs = { ...(details?.consulting_docs || {}) }
      docs.biz_reg = { ...(docs.biz_reg || {}), none: false, files: [...(docs.biz_reg?.files || []), { path: j.file.path, fileName: j.file.fileName, by: j.file.by, biz: cur.id }] }
      const next = extras.map(b => (b.id !== cur.id ? b : {
        ...b, name: info.company || b.name || '', ceo: info.ceo || b.ceo || '', bizNo: info.bizNo || b.bizNo || '',
        address: info.address || b.address || '', openDate: info.openDate || b.openDate || '',
      }))
      onChange({ businesses: next, consulting_docs: docs })
      setMsg(info.company ? '사업자등록증을 읽었습니다. 내용을 확인해 주세요.' : '파일은 올렸지만 글자를 읽지 못했습니다. 직접 적어 주세요.')
    } catch (e: any) { setMsg(e?.message || '올리지 못했습니다') }
    finally { setBusy(false) }
  }

  const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap max-w-[190px] truncate ${on ? 'bg-[#1B2A45] text-white border-[#1B2A45]' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`
  const field = (key: string, text: string, hint?: string, wide?: boolean) => (
    <label key={key} className={wide ? 'col-span-2' : ''}>
      <span className="text-[11px] text-gray-500 font-semibold">{text}</span>
      <input value={cur?.[key] || ''} onChange={e => patch(key, e.target.value)} placeholder={hint || ''}
        className="w-full mt-0.5 border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-[#b8995a]" />
    </label>
  )
  const head = (t: string, bg: string) => <div className={`${bg} text-white text-xs font-bold px-3 py-2 rounded-t-lg`}>{t}</div>

  const all = [main, ...extras]
  const rows = view === 'sum' ? combine(all) : []
  const share = rows.find(r => r.key === 'revenue_2025' && r.total) || rows.find(r => r.key === 'revenue_2026' && r.total)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5 bg-gray-50 border border-gray-100 rounded-xl px-2.5 py-2">
        <span className="text-[11px] font-bold text-gray-400 mr-1">사업장</span>
        <button type="button" onClick={() => { setSel('main'); setMsg('') }} className={chip(view === 'main')}>{label(main, 0)}</button>
        {extras.map((b, i) => <button key={b.id} type="button" onClick={() => { setSel(b.id); setMsg('') }} className={chip(view === 'extra' && sel === b.id)}>{label(b, i + 1)}</button>)}
        {extras.length > 0 && <button type="button" onClick={() => setSel('sum')} className={`px-3 py-1.5 rounded-full text-xs font-bold border ${view === 'sum' ? 'bg-violet-600 text-white border-violet-600' : 'bg-violet-50 text-violet-700 border-violet-200'}`}>합산 보기</button>}
        <button type="button" onClick={add} className="px-3 py-1.5 rounded-full text-xs font-bold border border-dashed border-gray-300 text-gray-500 hover:text-[#1B2A45]">+ 사업장 추가</button>
      </div>

      {view === 'main' && children}

      {view === 'extra' && cur && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={`text-xs font-bold px-3 py-2 rounded-lg cursor-pointer ${busy ? 'bg-gray-200 text-gray-500' : 'bg-[#0b2140] text-white'}`}>
              {busy ? '읽는 중…' : '사업자등록증 넣어 채우기'}
              <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" disabled={busy} onChange={e => { uploadCert(e.target.files); e.target.value = '' }} />
            </label>
            <button type="button" onClick={remove} className="text-[11px] text-gray-400 hover:text-red-500">이 사업장 삭제</button>
          </div>
          {msg && <p className="text-xs font-semibold text-sky-700">{msg}</p>}
          <div>{head('사업장 기본정보', 'bg-[#1B2A45]')}<div className="grid grid-cols-2 gap-2 border border-t-0 border-gray-100 rounded-b-lg p-3">{BIZ_INFO_FIELDS.map(([k, l, h]) => field(k, l, h, k === 'address' || k === 'purpose'))}</div></div>
          <div>{head('매출 · 대출 (금액은 "1억 2천", "6천만원"처럼)', 'bg-amber-600')}<div className="grid grid-cols-2 gap-2 border border-t-0 border-gray-100 rounded-b-lg p-3">{[...BIZ_REVENUES, ...BIZ_LOANS].map(([k, l]) => field(k, l, '없으면 x'))}</div></div>
          <div>{head('기타', 'bg-violet-700')}<div className="grid grid-cols-2 gap-2 border border-t-0 border-gray-100 rounded-b-lg p-3">{BIZ_OTHER_FIELDS.map(([k, l]) => field(k, l, undefined, k === 'memo'))}</div></div>
        </div>
      )}

      {view === 'sum' && (
        <div className="space-y-2">
          <div className="overflow-x-auto border border-gray-100 rounded-lg">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th style={{ background: '#1B2A45', color: '#fff' }} className="px-2 py-2 text-left whitespace-nowrap">항목</th>
                  {all.map((b, i) => <th key={b.id} style={{ background: '#1B2A45', color: '#fff' }} className="px-2 py-2 text-right min-w-[90px]">{label(b, i)}</th>)}
                  <th style={{ background: '#6d28d9', color: '#fff' }} className="px-2 py-2 text-right min-w-[100px]">합계</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key} className={`border-t border-gray-100 ${r.key === 'loan_sum' ? 'bg-amber-50 font-bold' : ''}`}>
                    <td className="px-2 py-1.5 text-gray-500 whitespace-nowrap">{r.label}</td>
                    {r.cells.map((c, i) => (
                      <td key={i} className="px-2 py-1.5 text-right tabular-nums">
                        {c.value === null ? <span className="text-gray-300">—</span>
                          : c.value === 'check' ? <span className="text-red-500" title={c.text}>{c.text ? '확인: ' + c.text.slice(0, 14) : '확인 필요'}</span>
                          : r.unit === 'count' ? c.value + '명' : manwonText(c.value)}
                      </td>
                    ))}
                    <td className="px-2 py-1.5 text-right tabular-nums font-bold bg-violet-50">
                      {r.total === null ? '—' : r.unit === 'count' ? r.total + '명' : manwonText(r.total)}{r.unsure && r.total !== null ? <span className="text-red-500"> *</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {share && share.total ? (
            <p className="text-[11px] text-gray-600">{share.label} 비중: {all.map((b, i) => typeof share.cells[i].value === 'number' ? `${label(b, i)} ${Math.round((share.cells[i].value as number) / share.total! * 100)}%` : `${label(b, i)} 미확인`).join(' · ')}</p>
          ) : null}
          <p className="text-[11px] text-gray-400 leading-snug">* 빈칸이나 &ldquo;확인&rdquo; 칸은 합계에서 빠졌습니다. 사업장끼리 주고받은 매출은 빼지 않은 단순 합계입니다.</p>
        </div>
      )}
    </div>
  )
}
