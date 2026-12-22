'use client'

// 관리팀 인콜카드 — '주황이 지시' 탭.
//  · 카톡방 이름은 적지 않는다. 주황이가 대표 이름·사업체명으로 방을 찾아 대화를 확인하고 알맞은 방을 고른다.
//  · 버튼을 누르면 확인창이 한 번 뜨고, 확인하면 주황이가 만들어서 바로 보낸다(CRM 에서 누른 요청은 승인 단계 없음).
//  · ① 계약 후 2·3·4일차 고정 자료는 CRM 이 매일 아침 자동으로 보낸다. ② 선택해서 만들기 ③ 기관 스크립트 ④ 자료 다 받은 걸로 간주하기
import { useEffect, useState, useCallback } from 'react'
import { kstMDHM, kstMD } from '@/lib/kstTime'
import AgentStopButton from './AgentStopButton'
import { ADMIN_DELIVER_KINDS, AGENT_KIND_LIST, AUTO_KINDS, AUTO_COMMENTS, SCRIPT_KINDS, BATCH_KINDS, DIAG_STAGE_GROUPS, VERSIONED_KINDS, MATERIAL_NO } from '@/lib/agentKinds'
import { docFileName } from '@/lib/docName'
import ScriptEditModal from './ScriptEditModal'

const STATUS: Record<string, { label: string; cls: string }> = {
  requested:   { label: '작성 요청됨', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  drafting:    { label: '작성 중',     cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  draft_ready: { label: '작성 완료 · 전송 확인 대기', cls: 'bg-violet-50 text-violet-700 border-violet-300' },
  approved:    { label: '전송 대기',   cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  sending:     { label: '전송 중',     cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  posted:      { label: '관리팀방에 올림 · 고객 전달 전', cls: 'bg-violet-50 text-violet-700 border-violet-300' },
  sent:        { label: '전송 완료',   cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  failed:      { label: '실패',        cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  canceled:    { label: '취소됨',      cls: 'bg-gray-50 text-gray-400 border-gray-200' },
}
const ACTIVE = ['requested', 'drafting', 'draft_ready', 'approved', 'sending']

interface Job { id: string; updated_at?: string; kind: string; status: string; error?: string; draft?: { message?: string; missing?: string[]; source?: string; comment?: string; manual?: boolean; biz?: { id: string; name: string }; version?: string; version_by?: string; version_reason?: string }; created_at: string }
type BizPick = { id: string; name: string }
interface Output { kind: string; label: string; path: string; fileName: string; at: string }

const label = (k: string) => (MATERIAL_NO[k] ? `${MATERIAL_NO[k]}번 자료 · ` : '') + (AGENT_KIND_LIST.find(x => x.key === k)?.label || k)
const addDays = (ymd: string, n: number) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(5, 10).replace('-', '/') }

const niceNameOf = (rep: string, o: { label: string; fileName: string }) => docFileName(o.label, rep, (o.fileName.split('.').pop() || 'pdf').toLowerCase())
export default function AgentCommandPanel({ repName = '', caseId, companyName, contractDate = '', outputs = [], receivedAt = null, onReceived, onDocsChange, businesses = [] }: {
  repName?: string; caseId: string; companyName: string; contractDate?: string; outputs?: Output[]; receivedAt?: string | null; onReceived?: (at: string | null) => void; onDocsChange?: (docs: Output[]) => void
  businesses?: BizPick[]   // 사업장이 2개 이상이면 만들 때마다 어느 사업장 자료인지 묻는다 (12/10 대표 지시)
}) {
  const [pick, setPick] = useState<{ kinds: string[]; mode: 'send' | 'draft' } | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [editing, setEditing] = useState<Output | null>(null)
  const [sel, setSel] = useState<string[]>([])
  const [ask, setAsk] = useState<{ title: string; body: string; kinds: string[]; approveId?: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-jobs?case_id=${encodeURIComponent(caseId)}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) { setMsg(j.error || ''); return }
      setMsg(''); setJobs(j.jobs || [])
    } catch { /* 일시 오류는 무시 */ }
  }, [caseId])

  useEffect(() => {
    load()
    const t = setInterval(() => { if (!document.hidden) load() }, 30_000)
    return () => clearInterval(t)
  }, [load])

  const latest = (kind: string) => jobs.find(j => j.kind === kind)
  const running = (kind: string) => { const j = latest(kind); return !!j && ACTIVE.includes(j.status) }

  // 연간 계획 및 자문 · 경영현황 종합 진단 버전: '' = 자동 판별, lite = 내용이 적은 업체, rich = 내용이 많은 업체
  const [vers, setVers] = useState<Record<string, string>>({})
  async function run(kinds: string[], mode: 'send' | 'draft' = 'send', biz?: BizPick) {
    if (businesses.length > 1 && !biz) { setAsk(null); setPick({ kinds, mode }); return }
    setPick(null)
    setBusy(kinds.join(',')); setMsg(''); setAsk(null)
    try {
      const r = await fetch('/api/agent-jobs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kinds, case_id: caseId, company: companyName, mode: mode === 'draft' ? 'draft' : undefined, biz, versions: vers }),
      })
      const j = await r.json()
      if (!r.ok) setMsg(j.error || '요청 실패')
      else await load()
    } catch { setMsg('네트워크 오류') }
    setBusy('')
  }
  async function cancel(id: string) {
    setBusy(id); setMsg('')
    try {
      const r = await fetch('/api/agent-jobs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'cancel' }) })
      const j = await r.json()
      if (!r.ok) setMsg(j.error || '처리 실패'); else await load()
    } catch { setMsg('네트워크 오류') }
    setBusy('')
  }
  // 만들어진 자료 지우기 — kind 를 주면 그 자료 전부, path 를 주면 파일 하나
  async function removeDocs(what: { kind?: string; path?: string }, name: string) {
    if (!window.confirm(name + ' — 만들어진 자료를 삭제할까요?\n(고객 카톡방에 이미 보낸 것은 지워지지 않습니다)')) return
    setBusy('del' + (what.kind || what.path)); setMsg('')
    try {
      const r = await fetch('/api/agent-jobs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete_docs', case_id: caseId, ...what }) })
      const j = await r.json()
      if (!r.ok) setMsg(j.error || '삭제 실패'); else { onDocsChange?.(j.docs || []); await load() }
    } catch { setMsg('네트워크 오류') }
    setBusy('')
  }
  async function removePaths(paths: string[], what: string) {
    if (!paths.length) return
    if (!window.confirm(what + ' — ' + paths.length + '개를 삭제할까요?\n(고객 카톡방에 이미 보낸 것은 지워지지 않습니다)')) return
    setBusy('delmany'); setMsg('')
    try {
      const r = await fetch('/api/agent-jobs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete_docs', case_id: caseId, paths }) })
      const j = await r.json()
      if (!r.ok) setMsg(j.error || '삭제 실패'); else { onDocsChange?.(j.docs || []); setSel([]); await load() }
    } catch { setMsg('네트워크 오류') }
    setBusy('')
  }
  async function markReceived() {
    if (!window.confirm('고객 서류를 다 받았습니까?\n체크하면 주황이가 경영현황 종합 진단 및 진단 보고서와 회사소개서(보고서)를 만들어 보냅니다.')) return
    const at = new Date().toISOString()
    onReceived?.(at)
    await run(BATCH_KINDS)
  }
  function unmarkReceived() {
    if (!window.confirm('자료 다 받음 체크를 풀까요?\n(이미 시작된 작업은 아래에서 중지하세요)')) return
    onReceived?.(null)
  }
  async function approve(id: string) {
    setBusy(id); setMsg('')
    try {
      const r = await fetch('/api/agent-jobs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'approve' }) })
      const j = await r.json()
      if (!r.ok) setMsg(j.error || '처리 실패'); else await load()
    } catch { setMsg('네트워크 오류') }
    setBusy('')
  }
  async function download(path: string, name: string) {
    name = name || 'download.pdf'
    try {
      const r = await fetch(`/api/agent-jobs/file?path=${encodeURIComponent(path)}&case_id=${encodeURIComponent(caseId)}&name=${encodeURIComponent(name)}`)
      const j = await r.json()
      if (j.url) { const a = document.createElement('a'); a.href = j.url; a.download = name; a.target = '_blank'; a.click() } else setMsg(j.error || '다운로드 실패')
    } catch { setMsg('네트워크 오류') }
  }

  const [text, setText] = useState('')
  const msgJobs = jobs.filter(j => j.kind === 'msg').slice(0, 5)
  async function sendText() {
    const body = text.trim()
    if (!body || !window.confirm(`${companyName} 카톡방에 아래 말을 그대로 보냅니다.

${body}`)) return
    setBusy('msg'); setMsg('')
    try {
      const r = await fetch('/api/agent-jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'msg', text: body, case_id: caseId, company: companyName }) })
      const j = await r.json()
      if (!r.ok) setMsg(j.error || '요청 실패')
      else { setText(''); await load() }
    } catch { setMsg('네트워크 오류') }
    setBusy('')
  }
  const niceName = (o: Output) => niceNameOf(repName, o)
  async function downloadPpt(o: Output) {
    setBusy('ppt' + o.path); setMsg('')
    try {
      const name = docFileName(o.label, repName, 'pptx')
      const r = await fetch(`/api/agent-jobs/pptx?path=${encodeURIComponent(o.path)}&case_id=${encodeURIComponent(caseId)}&name=${encodeURIComponent(name)}`)
      if (!r.ok) { const j = await r.json().catch(() => ({})); setMsg(j.error || 'PPT 만들기 실패') }
      else { const b = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 2000) }
    } catch { setMsg('네트워크 오류') }
    setBusy('')
  }
  const isManual = (k: string) => jobs.some(j => j.kind === k && j.status === 'sent' && j.draft?.manual)
  async function setManual(kind: string, on: boolean) {
    if (!window.confirm(on ? `${label(kind)} — 직접 보내셨나요?
체크하면 주황이는 이 자료를 보내지 않습니다.` : `${label(kind)} — 직접 보냄 체크를 풀까요?`)) return
    setBusy('manual' + kind); setMsg('')
    try {
      const r = await fetch('/api/agent-jobs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'manual', on, kind, case_id: caseId, company: companyName }) })
      const j = await r.json()
      if (!r.ok) setMsg(j.error || '처리 실패'); else await load()
    } catch { setMsg('네트워크 오류') }
    setBusy('')
  }
  const ManualCheck = ({ k }: { k: string }) => (
    <label className={'flex items-center gap-1 text-[10px] font-bold shrink-0 cursor-pointer ' + (isManual(k) ? 'text-violet-700' : 'text-gray-500')}>
      <input type="checkbox" className="w-3.5 h-3.5 accent-violet-600" checked={isManual(k)} disabled={!!busy} onChange={e => setManual(k, e.target.checked)} />직접 보냄
    </label>
  )
  const sendNote = '확인하면 주황이가 이 업체 카톡방을 찾아 만들어서 바로 보냅니다.'
  const confirmKinds = (title: string, kinds: string[], extra = '') => setAsk({ title, kinds, body: `${kinds.map(label).join(' · ')}\n${extra}${sendNote}` })

  const confirmSend = (k: string, jobId: string) => setAsk({ title: label(k) + ' 전송', kinds: [k], approveId: jobId, body: ADMIN_DELIVER_KINDS.includes(k) ? '작성된 자료를 관리팀방에 코멘트와 함께 올립니다. 고객 방에는 보내지 않습니다.\n고객 방 전달은 관리팀 직원이 직접 하고, 주황이가 고객 방에 올라간 것을 확인하면 그때 교부로 기록해 환불·정산에서 그 단계가 차감됩니다.' : '작성된 자료를 고객 카톡방에 지금 보냅니다.\n확인하면 주황이가 이 업체 카톡방을 찾아 보냅니다.' })
  const Chip = ({ k }: { k: string }) => {
    const j = latest(k); const st = j ? STATUS[j.status] : null
    return st ? <span className={`text-[9px] font-bold px-1.5 py-[1px] rounded border ${st.cls}`}>{st.label}</span> : null
  }
  // 한 줄 = 자료 1개: 진행 상황판(작성중 → 작성완료 → 전송중 → 전송완료) + [만들기] [전송] [중지]
  const STEPS = ['작성중', '작성완료', '관리팀방 올림', '고객 전달']
  const stepOf = (st?: string) => st === 'requested' || st === 'drafting' ? 0 : st === 'draft_ready' ? 1 : st === 'approved' || st === 'sending' || st === 'posted' ? 2 : st === 'sent' ? 3 : -1
  const Row = ({ k }: { k: string }) => {
    const j = latest(k), st = j?.status, step = stepOf(st)
    const no = AGENT_KIND_LIST.find(x => x.key === k)?.no
    const isScript = SCRIPT_KINDS.includes(k)   // 스크립트: 만들기만(전송은 관리팀이 PPT 로 직접)
    const live = !!j && (isScript ? ['requested', 'drafting'].includes(j.status) : ACTIVE.includes(j.status))
    const hasDocs = outputs.some(o => o.kind === k)
    const stopped = st === 'canceled'   // 중지한 직후: 삭제할지 다시 만들지 고르게 한다
    const bt = 'text-[10.5px] font-bold rounded-md px-2 py-1 border disabled:opacity-35 disabled:cursor-not-allowed'
    return (
      <div className={'rounded-lg border px-2.5 py-2 ' + (isManual(k) ? 'border-gray-200 bg-gray-100 [&_p]:text-gray-400 [&_button]:grayscale' : 'border-orange-100 bg-white')}>
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-[11.5px] font-bold text-[#1B2A45] flex-1 min-w-[140px]">{no && !MATERIAL_NO[k] ? <span className="text-orange-500 mr-1">{no}.</span> : null}{label(k)}</p>
          {VERSIONED_KINDS.includes(k) && (
            <select value={vers[k] || ''} onChange={e => setVers(v => ({ ...v, [k]: e.target.value }))} disabled={!!busy || live}
              className="text-[10.5px] font-bold rounded-md border border-violet-300 text-violet-700 bg-white px-1 py-1" title="비우면 서류·인콜 내용으로 자동 판별합니다">
              <option value="">버전 자동</option><option value="lite">부실형 (내용 적음)</option><option value="rich">풍부형 (내용 많음)</option>
            </select>
          )}
          {!isScript && <ManualCheck k={k} />}
          <button type="button" disabled={!!busy || live || isManual(k)} onClick={() => run([k], 'draft')} className={bt + ' border-sky-300 text-sky-700 hover:bg-sky-50' + (stopped ? ' ring-2 ring-sky-400 bg-sky-50 animate-pulse' : '')}>{st && ['sent', 'canceled', 'failed', 'draft_ready'].includes(st) || hasDocs ? '다시 만들기' : '만들기'}</button>
          {!isScript && <button type="button" disabled={!!busy || ADMIN_DELIVER_KINDS.includes(k) || st !== 'draft_ready'} title={ADMIN_DELIVER_KINDS.includes(k) ? '주황이가 고객방으로 보낼 수 있어 잠시 막았습니다. 자료를 내려받아 직접 전달하세요' : ''} onClick={() => j && confirmSend(k, j.id)} className={bt + ' border-emerald-300 text-emerald-700 hover:bg-emerald-50'}>{ADMIN_DELIVER_KINDS.includes(k) ? (st === 'posted' ? '관리팀방에 다시 올리기' : '관리팀방에 올리기') : '전송'}</button>}
          <button type="button" disabled={!!busy || !live} onClick={() => j && cancel(j.id)} className={bt + ' border-rose-300 text-rose-600 hover:bg-rose-50'}>중지</button>
          <button type="button" disabled={!!busy || live || (!hasDocs && !st)} onClick={() => removeDocs({ kind: k }, label(k))} className={bt + ' border-gray-400 text-gray-700 hover:bg-gray-100' + (stopped ? ' ring-2 ring-rose-400 bg-rose-50 text-rose-700 animate-pulse' : '')}>삭제하기</button>
        </div>
        <div className="mt-1.5 flex items-center gap-1 flex-wrap">
          {isScript ? (
            <span className={'text-[10.5px] font-bold px-2 py-[2px] rounded-full border ' + (live ? 'bg-sky-50 text-sky-700 border-sky-300 animate-pulse' : st === 'draft_ready' || st === 'posted' ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : st === 'failed' ? 'bg-rose-50 text-rose-600 border-rose-200' : st === 'canceled' ? 'bg-gray-50 text-gray-500 border-gray-200' : 'bg-gray-50 text-gray-400 border-gray-100')}>{live ? '만드는 중 (중지 가능)' : st === 'posted' ? '만들어짐 · 관리팀방에 올림 — 아래 목록에서 열기·내용 수정' : st === 'draft_ready' ? '만들어짐 — 아래 목록에서 열기·내용 수정' : st === 'failed' ? '실패' : st === 'canceled' ? '중지됨' : '아직 만들지 않음'}</span>
          ) : STEPS.slice(0, 4).map((n, i) => (
            <span key={n} className={'text-[9.5px] font-bold px-1.5 py-[1px] rounded-full border ' + (i === step ? (step === 3 ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-orange-500 text-white border-orange-500') : i < step ? 'bg-orange-50 text-orange-500 border-orange-200' : 'bg-gray-50 text-gray-300 border-gray-100')}>{n}</span>
          ))}
          {st === 'failed' && <span className="text-[9.5px] font-bold text-rose-600 ml-1">실패 — 다시 만들기</span>}
          {st === 'canceled' && <span className="text-[9.5px] font-bold text-rose-600 ml-1">중지됨 — 삭제할지, 다시 만들지 고르세요</span>}
          {j && <span className="text-[9.5px] text-gray-400 ml-auto">{kstMDHM(j.updated_at || j.created_at)}</span>}
        </div>
        {!!j?.draft?.version && <p className="mt-1 text-[10px] text-violet-700">버전: <b>{j.draft.version === 'rich' ? '풍부형' : '부실형'}</b> ({j.draft.version_by || ''}{j.draft.version_reason ? ' · ' + j.draft.version_reason : ''})</p>}
        {!!j?.draft?.missing?.length && st !== 'sent' && <p className="mt-1 text-[10px] text-amber-700">⚠ 확인 필요: {j.draft.missing.join(', ')}</p>}
      </div>
    )
  }
  const Group = ({ g }: { g: { name: string; pct: number; kinds: string[] } }) => {
    const hit = g.kinds.map(k => jobs.find(j => j.kind === k && j.status === 'sent')).filter(Boolean) as Job[]
    return (
      <div className="rounded-xl border border-orange-200 bg-orange-50/30 p-2 space-y-1.5">
        <div className="flex items-center gap-2 px-1 flex-wrap">
          <p className="text-[11.5px] font-black text-orange-700 flex-1">{g.name} <span className="font-normal text-gray-500">· 환불 정산 {g.pct}%</span></p>
          {hit.length > 0 ? <span className="text-[9.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-[1px]">교부됨 {kstMD(hit[0].updated_at)} ({label(hit[0].kind)})</span> : jobs.some(j => g.kinds.includes(j.kind) && j.status === 'posted') ? <span className="text-[9.5px] font-bold text-violet-700 bg-violet-50 border border-violet-200 rounded-full px-2 py-[1px]">관리팀방에 올림 · 고객 전달 전</span> : <span className="text-[9.5px] text-gray-400">아직 교부 전</span>}
        </div>
        <p className="text-[10px] text-gray-500 px-1">{g.name === '연간 계획 및 자문' ? <>계약 후 <b>4일차 안에</b> 관리팀이 전달합니다. 안 올라가면 주황이가 관리팀방에 알립니다.</> : g.name.startsWith('경영현황') ? <>계약 후 <b>최대 2주 안에</b> 전달합니다. 안 보내면 주황이가 관리팀방에 알립니다.</> : <>보고서·사업계획서 <b>둘 중 하나만</b> 보내도 됩니다 (계약 후 한 달 안).</>} 만들면 관리팀방에 올라가고, 관리팀이 고객 방에 전달한 것이 확인되면 교부로 환불·정산에 자동 반영됩니다(만들기만 하고 안 보냈다면 차감되지 않습니다).</p>
        {g.kinds.filter(k => !AGENT_KIND_LIST.find(x => x.key === k)?.legacy).map(k => <Row key={k} k={k} />)}
      </div>
    )
  }

  return (
    <div className="space-y-3.5">
      <div className="flex justify-end"><AgentStopButton /></div>
      {/* ① 자료 다 받음 — 체크하면 재무제표 분석·보고서·통합 리포트·수행계획서를 한꺼번에 시작 */}
      <label className={'flex items-center gap-2.5 rounded-xl border px-3 py-2.5 cursor-pointer ' + (receivedAt ? 'border-emerald-300 bg-emerald-50' : 'border-orange-300 bg-orange-50')}>
        <input type="checkbox" className="w-4 h-4 accent-orange-500" checked={!!receivedAt} disabled={!!busy}
          onChange={e => e.target.checked ? markReceived() : unmarkReceived()} />
        <span className="text-[12.5px] font-black text-[#1B2A45]">자료 다 받음</span>
        <span className="text-[10.5px] text-gray-500 flex-1">
          {receivedAt ? `${new Date(receivedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })} 체크 · 종합 진단·회사소개서 작성 시작됨` : '체크하면 경영현황 종합 진단·회사소개서(보고서)를 만들어 보냅니다 (계약 후 2주 안에 전달)'}
        </span>
      </label>

      {/* 고객 방에 말 보내기 */}
      <section>
        <p className="text-[11px] font-bold text-gray-700 mb-1.5">① 고객 방에 말 보내기 <span className="font-normal text-gray-400">· 적은 글 그대로 주황이가 이 업체 카톡방에 올립니다</span></p>
        <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-2 space-y-1.5">
          <textarea value={text} onChange={e => setText(e.target.value)} rows={4} maxLength={1000} placeholder="예: 대표님, 사업자등록증과 부가세 과세표준증명원 사진 부탁드립니다."
            className="w-full rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-[12px] leading-relaxed focus:outline-none focus:border-sky-500" />
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-gray-400 flex-1">{text.length} / 1,000자</span>
            <button type="button" disabled={!!busy || !text.trim()} onClick={sendText} className="text-[11px] font-bold rounded-md px-3 py-1.5 bg-sky-600 text-white disabled:opacity-35">{busy === 'msg' ? '요청 중…' : '이 방에 보내기'}</button>
          </div>
          {msgJobs.map(j => (
            <div key={j.id} className="rounded-lg bg-white border border-sky-100 px-2.5 py-1.5">
              <div className="flex items-center gap-2">
                <span className={'text-[9px] font-bold px-1.5 py-[1px] rounded border ' + (STATUS[j.status]?.cls || '')}>{j.status === 'requested' ? '보내기 대기' : STATUS[j.status]?.label || j.status}</span>
                {j.draft?.biz?.name && <span className="text-[9px] font-bold px-1.5 py-[1px] rounded border border-indigo-200 bg-indigo-50 text-indigo-700">{j.draft.biz.name}</span>}
                <span className="text-[9.5px] text-gray-400 flex-1">{kstMDHM(j.updated_at || j.created_at)}</span>
                {ACTIVE.includes(j.status) && <button type="button" disabled={!!busy} onClick={() => cancel(j.id)} className="text-[10px] font-bold text-rose-600">중지</button>}
              </div>
              <p className="mt-1 text-[10.5px] text-gray-600 whitespace-pre-line">{j.draft?.comment}</p>
              {j.status === 'failed' && j.error && <p className="mt-0.5 text-[10px] text-rose-600">{j.error}</p>}
            </div>
          ))}
        </div>
      </section>

      {/* ② 자동 발송 */}
      <section>
        <p className="text-[11px] font-bold text-gray-700 mb-1.5">② 자동 발송 <span className="font-normal text-gray-400">· 계약 후 2·3·4일차(영업일 기준)에 하루 하나씩 알아서 나갑니다</span></p>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-2 space-y-1.5">
          {AUTO_KINDS.map(a => {
            const j = latest(a.key)
            const done = !isManual(a.key) && j?.status === 'sent'
            const locked = isManual(a.key) || done   // 직접 보냄 · 전송 완료는 회색으로 잠근다
            const when = contractDate ? `${addDays(contractDate, a.day - 1)} 오후 2~3시` : `계약 ${a.day - 1}일 뒤`
            return (
              <div key={a.key} className={'rounded-lg border px-2.5 py-1.5 ' + (locked ? 'bg-gray-100 border-gray-200' : 'bg-white border-emerald-100')}>
                <div className="flex items-center gap-2">
                  <span className={'text-[10px] font-black rounded px-1.5 py-0.5 shrink-0 ' + (locked ? 'text-gray-500 bg-gray-200' : 'text-emerald-700 bg-emerald-100')}>{a.day}일차</span>
                  <span className={'text-[11.5px] font-bold flex-1 min-w-0 truncate ' + (locked ? 'text-gray-400' : 'text-[#1B2A45]')}>{label(a.key)}</span>
                  {locked && <span className="text-[10px] font-bold text-gray-500 bg-gray-200 rounded px-1.5 py-[1px] shrink-0">{done ? '전송 완료 · 잠김' : '보냄 완료 · 잠김'}</span>}
                  {locked ? null : j ? <Chip k={a.key} /> : <span className="text-[10px] text-gray-400 shrink-0">{when} 예약</span>}
                  {!done && <ManualCheck k={a.key} />}
                  {!isManual(a.key) && (!j || ['failed', 'canceled'].includes(j.status)) && (
                    <button type="button" disabled={!!busy} onClick={() => confirmKinds(label(a.key) + ' 지금 보내기', [a.key], '자동 발송 일정을 기다리지 않고 지금 보냅니다.\n')}
                      className="text-[10px] font-semibold text-emerald-700 border border-emerald-200 rounded px-1.5 py-0.5 shrink-0 hover:bg-emerald-50">지금 보내기</button>
                  )}
                </div>
                {/* 멘트는 접어 두고 필요할 때 펼쳐 본다 */}
                <details className={'mt-1 group ' + (locked ? 'hidden' : '')}>
                  <summary className="cursor-pointer list-none text-[10px] font-semibold text-emerald-700 select-none">함께 보내는 멘트 <span className="group-open:hidden">보기 ▾</span><span className="hidden group-open:inline">접기 ▴</span></summary>
                  <p className="mt-1 text-[10px] text-gray-500 whitespace-pre-line leading-snug border-l-2 border-emerald-200 pl-2">{AUTO_COMMENTS[a.key]}</p>
                </details>
              </div>
            )
          })}
          <p className="text-[10px] text-gray-400 px-1">접혀 있는 멘트가 자료와 함께 카톡방에 올라갑니다. 이미 직접 보내신 자료는 "직접 보냄"에 체크하면 주황이가 보내지 않습니다.</p>
        </div>
      </section>

      {/* ③ 선택해서 만들기 — 환불 정산 3단계별 */}
      <section>
        <p className="text-[11px] font-bold text-gray-700 mb-1.5">③ 선택해서 만들기 <span className="font-normal text-gray-400">· 만들기 → 확인 → 전송 순서로 직접 조작합니다. 중지로 언제든 멈출 수 있습니다</span></p>
        <div className="space-y-2">{DIAG_STAGE_GROUPS.map(g => <Group key={g.name} g={g} />)}</div>
      </section>

      {/* ④ 기관 스크립트 */}
      <section>
        <p className="text-[11px] font-bold text-gray-700 mb-1.5">④ 기관 스크립트</p>
        <div className="space-y-1.5">{SCRIPT_KINDS.map(k => <Row key={k} k={k} />)}</div>
      </section>

      <div>
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          <p className="text-[11px] font-bold text-gray-600 flex-1">만들어진 자료 {outputs.length > 0 && <span className="font-normal text-gray-400">({outputs.length}개 · 최신순)</span>}</p>
          {outputs.length > 0 && <>
            <button type="button" className="text-[10px] font-bold text-gray-600 border border-gray-300 rounded px-2 py-0.5" onClick={() => setSel(sel.length === outputs.length ? [] : outputs.map(o => o.path))}>{sel.length === outputs.length ? '선택 해제' : '전체 선택'}</button>
            <button type="button" disabled={!!busy || !sel.length} className="text-[10px] font-bold text-white bg-rose-500 rounded px-2 py-0.5 disabled:opacity-35" onClick={() => removePaths(sel, '선택한 자료')}>선택 삭제{sel.length ? ' (' + sel.length + ')' : ''}</button>
            <button type="button" disabled={!!busy} className="text-[10px] font-bold text-rose-600 border border-rose-300 rounded px-2 py-0.5 disabled:opacity-35" onClick={() => { const keepNew = new Set(Object.values(outputs.reduce((m: Record<string, Output>, o) => { if (!m[o.kind] || String(o.at) > String(m[o.kind].at)) m[o.kind] = o; return m }, {})).map(o => o.path)); removePaths(outputs.filter(o => !keepNew.has(o.path)).map(o => o.path), '종류별 최신본만 남기고 나머지') }}>최신본만 남기고 삭제</button>
          </>}
        </div>
        {outputs.length === 0 ? <p className="text-[11px] text-gray-400">아직 주황이가 만든 자료가 없습니다.</p> : (
          <ul className="space-y-1">
            {[...outputs].sort((x, y) => String(y.at).localeCompare(String(x.at))).map((o, i, arr) => {
              const newest = arr.findIndex(z => z.kind === o.kind) === i
              const pdf = /\.pdf$/i.test(o.fileName)
              return (
                <li key={o.path + i} className={'rounded-lg border bg-white px-2.5 py-1.5 ' + (sel.includes(o.path) ? 'border-rose-300 bg-rose-50/40' : 'border-gray-100')}>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" className="w-3.5 h-3.5 accent-rose-500 shrink-0" checked={sel.includes(o.path)} onChange={e => setSel(e.target.checked ? [...sel, o.path] : sel.filter(p => p !== o.path))} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11.5px] text-[#1B2A45] truncate"><b>{o.label}</b>{newest && <span className="ml-1 text-[9px] font-bold text-white bg-emerald-500 rounded px-1 py-[1px] align-middle">최신</span>}<span className="ml-1 text-[9px] font-bold text-gray-500 bg-gray-100 rounded px-1 py-[1px] align-middle">{pdf ? 'PDF' : /\.pptx$/i.test(o.fileName) ? 'PPT' : '파일'}</span>{(o as any).edited && <span className="ml-1 text-[9px] font-bold text-orange-600 bg-orange-50 rounded px-1 py-[1px] align-middle">내용 수정본</span>}</p>
                      <p className="text-[10px] text-gray-400">만든 시각 {kstMDHM(o.at)}</p>
                    </div>
                    <span className="flex gap-1 shrink-0">
                      {(SCRIPT_KINDS.includes(o.kind) || ['annual', 'mgmt', 'report', 'bizplan'].includes(o.kind)) && pdf && <button type="button" disabled={!!busy} onClick={() => setEditing(o)} className="text-[10px] font-bold text-white bg-orange-500 rounded px-2 py-1 disabled:opacity-50">내용 수정</button>}
                      <button type="button" onClick={() => download(o.path, niceName(o))} className="text-[10px] font-bold text-orange-600 border border-orange-200 rounded px-2 py-1">열기</button>
                      <button type="button" disabled={!!busy} onClick={() => removePaths([o.path], o.label)} className="text-[10px] font-bold text-gray-600 border border-gray-300 rounded px-2 py-1 disabled:opacity-35">삭제</button>
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {msg && <p className="text-[11px] text-rose-600 leading-snug">{msg}</p>}
      {editing && <ScriptEditModal caseId={caseId} path={editing.path} kind={editing.kind} label={editing.label} fileName={editing.fileName} onClose={() => setEditing(null)} onDone={docs => onDocsChange?.(docs)} />}

      {/* 확인창 — 잘못 누르는 것을 막는다 */}
      {pick && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4" onClick={() => setPick(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl" onClick={e => e.stopPropagation()}>
            <p className="text-[13px] font-black text-[#1B2A45]">어느 사업장 자료로 만들까요?</p>
            <p className="mt-1 text-[11.5px] text-gray-500">{pick.kinds.map(label).join(' · ')}</p>
            <div className="mt-3 space-y-1.5">
              {businesses.map(b => (
                <button key={b.id} type="button" disabled={!!busy} onClick={() => run(pick.kinds, pick.mode, b)} className="w-full rounded-xl border border-gray-200 px-3 py-2 text-left text-[12.5px] font-bold text-[#1B2A45] hover:border-orange-400 hover:bg-orange-50">{b.name}<span className="ml-1 text-[10.5px] font-semibold text-gray-400">— 이 사업장 인콜일지·서류만 사용</span></button>
              ))}
              <button type="button" disabled={!!busy} onClick={() => run(pick.kinds, pick.mode, { id: 'all', name: '전체 합산' })} className="w-full rounded-xl border border-dashed border-gray-300 px-3 py-2 text-left text-[12px] font-semibold text-gray-600 hover:bg-gray-50">전체 합산<span className="ml-1 text-[10.5px] text-gray-400">— 사업장별 구분 + 합산 현황</span></button>
            </div>
            <div className="mt-3 flex justify-end"><button type="button" onClick={() => setPick(null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] font-semibold text-gray-500 hover:bg-gray-50">취소</button></div>
          </div>
        </div>
      )}
      {ask && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4" onClick={() => setAsk(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl" onClick={e => e.stopPropagation()}>
            <p className="text-[13px] font-black text-[#1B2A45]">{ask.title}</p>
            <p className="mt-1 text-[11.5px] font-semibold text-gray-700">{companyName || '이 업체'}</p>
            <p className="mt-2 text-[11.5px] text-gray-600 leading-relaxed whitespace-pre-line">{ask.body}</p>
            <div className="mt-3.5 flex justify-end gap-2">
              <button type="button" onClick={() => setAsk(null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] font-semibold text-gray-500 hover:bg-gray-50">취소</button>
              <button type="button" disabled={!!busy} onClick={() => { if (ask.approveId) { const id = ask.approveId; setAsk(null); approve(id) } else run(ask.kinds) }} className="rounded-lg bg-orange-500 px-4 py-1.5 text-[12px] font-bold text-white hover:bg-orange-600 disabled:opacity-60">네, 보내세요</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
