'use client'
import { useState } from 'react'

// 인콜카드 [주황이 지시] 탭 — 이 대표가 해당될 수 있는 지원사업(전국 시도·시군구·공공기관·기업마당 공고) 불러오기. 내부 전용(2026-12-21 대표 지시)
// 금액 글자 속 4자리 이상 숫자에 천 단위 쉼표를 넣는다 (0 개수를 세지 않게)
const comma = (t: any) => String(t ?? '').replace(/(?<![\d.,])\d{4,}(?![\d,])/g, n => Number(n).toLocaleString('ko-KR'))

export default function SupportMatch({ caseId }: { caseId: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'err'>('idle')
  const [data, setData] = useState<any>(null)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [n, setN] = useState(30)
  const [kind, setKind] = useState<'grant' | 'loan'>('loan')

  async function load() {
    setState('loading'); setErr('')
    try {
      const r = await fetch('/api/support-match?caseId=' + encodeURIComponent(caseId)); const j = await r.json()
      if (!r.ok) { setErr(j.error || '불러오지 못했습니다'); setState('err'); return }
      setData(j); setState('done'); setN(30)
    } catch { setErr('불러오지 못했습니다'); setState('err') }
  }
  const all: any[] = data?.items || []
  const nGrant = all.filter(x => x.kind === 'grant').length, nLoan = all.filter(x => x.kind === 'loan').length
  const items: any[] = all.filter((x: any) => x.kind === kind && (!q || (x.title + x.inst).includes(q)))
  const dday = (e: string) => e ? Math.round((Date.parse(e) - Date.parse(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10))) / 864e5) : null
  const p = data?.profile

  return (
    <div className="mt-4 rounded-xl border border-[#E8E2D4] bg-white p-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-sm font-bold text-[#1B2A45]">🔎 이 대표가 해당될 수 있는 지원사업 <span className="font-normal text-[11px] text-gray-400">· 내부 전용</span></p>
        <button type="button" onClick={load} disabled={state === 'loading'} className="text-xs font-semibold bg-[#1B2A45] text-white rounded-lg px-3 py-1.5 disabled:opacity-50">{state === 'loading' ? '찾는 중…' : state === 'done' ? '다시 찾기' : '지원사업 불러오기'}</button>
      </div>
      {state === 'idle' && <p className="mt-2 text-xs text-gray-400">인콜일지의 지역·업종·매출·직원수·업력으로 접수 중인 공고를 걸러 보여줍니다.</p>}
      {state === 'err' && <p className="mt-2 text-xs text-rose-600">{err}</p>}
      {state === 'done' && p && (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-gray-500 leading-relaxed">기준: 지역 <b>{p.region || '확인 필요'}</b> · 업종 <b>{p.industry || '확인 필요'}</b> · 연매출 <b>{p.salesMil != null ? Number(p.salesMil).toLocaleString('ko-KR') + '백만원' : '확인 필요'}</b> · 직원 <b>{p.emp != null ? p.emp + '명' : '확인 필요'}</b> · 업력 <b>{p.years != null ? p.years + '년' : '확인 필요'}</b>
            {data.missing?.length > 0 && <span className="text-amber-600"> — 인콜일지에 {data.missing.join('·')}이(가) 비어 있어 그 조건은 걸러내지 않았습니다. 채우면 더 정확해집니다.</span>}</p>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-emerald-700">접수 중 해당 가능 {kind === 'loan' ? nLoan : nGrant}건</span>
            {([['loan', `정책자금(융자) ${nLoan}`], ['grant', `지원금(무상) ${data.pLine ? nGrant : '🔒 ' + nGrant}`]] as const).map(([k, t]) => <button key={k} type="button" onClick={() => { setKind(k); setN(30) }} className={'text-[11px] font-semibold rounded-full px-2.5 py-1 border ' + (kind === k ? 'bg-[#1B2A45] text-white border-[#1B2A45]' : 'bg-white text-gray-500 border-gray-200')}>{t}</button>)}
            <span className="text-[10px] text-gray-400">수집 {data.collected} · 전체 {data.total}건 중</span>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="공고명·기관 검색" className="ml-auto text-xs border border-gray-200 rounded-lg px-2 py-1 w-40" />
          </div>
          {items.slice(0, n).map((x: any) => {
            const d = dday(x.end)
            return (
              <details key={x.id} className="rounded-lg border border-gray-200 px-3 py-2">
                <summary className="cursor-pointer">
                  <span className={'text-[10px] font-bold rounded px-1.5 py-0.5 mr-1.5 ' + (x.kind === 'loan' ? 'bg-sky-100 text-sky-800' : 'bg-rose-100 text-rose-800')}>{x.kind === 'loan' ? '정책자금·융자' : '지원금'}</span>{x.locked && <span className="text-[10px] font-bold rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 mr-1.5">🔒 참고용 · P라인 아님</span>}{x.ot && <span className="text-[10px] font-semibold rounded bg-gray-100 text-gray-600 px-1.5 py-0.5 mr-1.5">{x.ot}</span>}<span className="text-[13px] font-semibold text-[#1B2A45]">{x.title}</span>
                  <span className="block text-[11px] text-gray-500 mt-0.5">{x.inst}{x.end ? ` · ~${x.end}` : ' · 기간 확인'}{d !== null ? ` (D-${d})` : ''}{x.amt ? ` · 금액 ${comma(x.amt)}` : ''}</span>
                  <span className="flex flex-wrap gap-1 mt-1">{x.why.map((w: string) => <span key={w} className={'text-[10px] rounded-full px-2 py-0.5 ' + (/확인 필요/.test(w) ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>{w}</span>)}</span>
                </summary>
                <div className="mt-2 text-[12px] text-gray-700 whitespace-pre-line leading-relaxed">
                  {x.q && <><b className="block">신청 자격·개요</b>{x.q}</>}
                  {x.tel && <p className="mt-1">문의 {x.tel}</p>}
                  {x.files?.length > 0 && <p className="mt-1">첨부: {x.files.map((f: any, i: number) => <a key={i} href={f.u} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline mr-2">{f.n}</a>)}</p>}
                  {x.url && <p className="mt-1"><a href={x.url} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">공고 원문 열기</a></p>}
                </div>
              </details>
            )
          })}
          {items.length > n && <button type="button" onClick={() => setN(n + 30)} className="w-full text-xs border border-gray-200 rounded-lg py-2 text-gray-500">더 보기 ({items.length - n}건 남음)</button>}
          {kind === 'grant' && !data.pLine && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">지원금(무상)은 P라인(프리미엄)을 결제한 업체에만 연결합니다. 이 업체는 계약서에 P라인이 체크돼 있지 않아 잠겨 있습니다. 아래 공고는 참고용으로만 보고, 고객에게 안내·연결하지 마세요.</p>}
          {items.length === 0 && <p className="text-xs text-gray-400">조건에 맞는 공고가 없습니다.</p>}
          <p className="text-[10px] text-gray-400">매출·직원수·업종은 ‘조건 없음’으로 보이는 공고도 포함한 추정입니다. 안내 전 공고 원문으로 자격을 꼭 확인하세요.</p>
        </div>
      )}
    </div>
  )
}
