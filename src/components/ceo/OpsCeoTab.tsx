'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { PrepayChip } from '@/components/shared/PrepayBadge'
import { OpsDetailPanel, OpsCase, CERT_PROGRAMS, CERT_SHORT, CERT_GROUP, certOf, certStatus, certLabel } from '@/components/ops/OpsDashboard'

// ─── Constants ─────────────────────────────────────────────
const PIPELINE_STAGES = [
  { key: '서류받는중', label: '서류받는중', color: 'bg-gray-500'    },
  { key: '접수전',     label: '접수전',     color: 'bg-sky-500'     },
  { key: '신청완료',   label: '신청완료',   color: 'bg-blue-500'    },
  { key: '반려보정',   label: '반려보정',   color: 'bg-orange-500'  },
  { key: '실사대기',   label: '실사대기',   color: 'bg-amber-500'   },
  { key: '실사완료',   label: '실사완료',   color: 'bg-yellow-500'  },
  { key: '승인대기',   label: '승인대기',   color: 'bg-violet-500'  },
  { key: '승인',       label: '승인',       color: 'bg-emerald-500' },
  { key: '부결',       label: '부결',       color: 'bg-red-500'     },
  { key: '입금전',     label: '입금전',     color: 'bg-teal-500'    },
  { key: '홀딩',       label: '홀딩',       color: 'bg-slate-400'   },
  { key: '검토중',     label: '검토중',     color: 'bg-gray-400'    },
  { key: '접수',       label: '접수',       color: 'bg-sky-400'     },
  { key: '진행중',     label: '진행중',     color: 'bg-blue-400'    },
  { key: '환불',       label: '환불',       color: 'bg-rose-500'    },
  { key: '종료',       label: '종료',       color: 'bg-neutral-400' },
  { key: '환불예정',   label: '환불예정',   color: 'bg-rose-400'    },
  { key: '종료예정',   label: '종료예정',   color: 'bg-orange-400'  },
]
const OVERALL_STAGES = [
  { key: '서류받는중', label: '서류받는중', color: 'bg-gray-500'    },
  { key: '진행중',     label: '진행중',     color: 'bg-blue-500'    },
  { key: '홀딩',       label: '홀딩',       color: 'bg-slate-400'   },
  { key: 'absorbed',   label: '흡수완료',   color: 'bg-emerald-500' },
  { key: 'completed',  label: '완료',       color: 'bg-emerald-700' },
  { key: 'assigned',   label: '신규배정',   color: 'bg-sky-500'     },
]
import { INST_DIRECT_DEF, INST_INDIRECT_DEF } from '@/components/ops/OpsDashboard'
let INST_DIRECT    = [...INST_DIRECT_DEF]
let INST_INDIRECT  = [...INST_INDIRECT_DEF]
let INDIRECT_SET   = new Set(INST_INDIRECT_DEF)
let ALL_INST_ORDER = [...INST_DIRECT_DEF, ...INST_INDIRECT_DEF]
function updateCeoInstLists(direct: string[], indirect: string[]) {
  INST_DIRECT   = direct
  INST_INDIRECT = indirect
  INDIRECT_SET  = new Set(indirect)
  ALL_INST_ORDER = [...direct, ...indirect]
}

const ACTIVE_STAGE_KEYS    = new Set(['서류받는중','접수전','신청완료','반려보정','실사대기','실사완료','승인대기','승인','부결','입금전','홀딩','검토중','접수','진행중','assigned','absorbed','doc_collect','reviewing','approved','executing','rejected','환불예정','종료예정'])
const REFUND_STAGE_KEYS    = new Set(['환불','refunded'])
const COMPLETED_STAGE_KEYS = new Set(['종료','완료','completed'])
const PENDING_REFUND_KEYS  = new Set(['환불예정'])
const PENDING_DONE_KEYS    = new Set(['종료예정'])
const NEWDB_STAGE_KEYS     = new Set(['new_db'])

function isContractExpired(c: any): boolean {
  const contractDate = c.customers?.details?.contract_date || c.details?.contract_date || c.details?.puto_contract_date
  if (!contractDate) return false
  const expiry = new Date(contractDate)
  expiry.setFullYear(expiry.getFullYear() + 1)
  return expiry < new Date()
}

function formatPhone(p: string) {
  const d = p.replace(/\D/g, '')
  if (d.length === 11) return `${d.slice(0,3)}-${d.slice(3,7)}-${d.slice(7)}`
  if (d.length === 10) return `${d.slice(0,3)}-${d.slice(3,6)}-${d.slice(6)}`
  return p
}

function formatKST(isoStr: string) {
  if (!isoStr) return { date: '', time: '' }
  const d = new Date(isoStr)
  const date = d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit' }).replace('. ', '/').replace('.', '')
  const time = d.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false })
  return { date, time }
}

function fmtMoney(n: number) {
  if (n >= 100_000_000) return (n / 100_000_000).toFixed(1) + '억'
  if (n >= 10_000) return Math.round(n / 10_000) + '만원'
  return n.toLocaleString() + '원'
}

// ─── 기관명 축약 ──────────────────────────────────────────
function abbrevInst(inst: string): string {
  const MAP: Record<string, string> = {
    '중진공':        '중진공',
    '소진공(혁신)':         '소(혁신)',
    '소진공(신취)':         '소(신취)',
    '소진공(재도전)':       '소(재도전)',
    '소진공(일시적경영애로)':'소(일시)',
    '서민금융(미소)':'서(미소)',
    '기보':          '기보',
    '신보':          '신보',
    '재단':          '재단',
    '안심통장':      '안심통장',
  }
  return MAP[inst] || inst
}

// 환불/종료 계열 상태 표기 통일 (영문 키·한글 키 혼용 방지)
const STAGE_FIX: Record<string, { label: string; color: string }> = {
  refunded: { label: '환불', color: 'bg-rose-500' }, '환불': { label: '환불', color: 'bg-rose-500' },
  '종료': { label: '종료', color: 'bg-slate-500' }, '완료': { label: '완료', color: 'bg-emerald-600' }, completed: { label: '완료', color: 'bg-emerald-600' },
}

// ─── Case Card (grid) ─────────────────────────────────────
function CeoCaseCard({ c, isOpen, onToggle, onScriptToggle, onApprove }: {
  c: OpsCase; isOpen: boolean
  onToggle: (id: string) => void
  onScriptToggle: (id: string, val: boolean) => void
  onApprove?: (id: string, action: 'approve' | 'reject') => void
}) {
  const allStages     = [...PIPELINE_STAGES, ...OVERALL_STAGES]
  const companyName   = c.customers?.details?.company || c.customers?.name || '—'
  const repName       = c.customers?.representative || c.customers?.details?.representative || ''
  const phone         = c.customers?.phone || ''
  const overallStage  = STAGE_FIX[c.progress_stage] || allStages.find(s => s.key === c.progress_stage)
  const directStage   = c.details?.direct_stage  || ''
  const indirectStage = c.details?.indirect_stage || ''
  const directInfo    = allStages.find(s => s.key === directStage)
  const indirectInfo  = allStages.find(s => s.key === indirectStage)
  const scriptSent    = c.details?.script_sent || false
  const isMonthly     = c.details?.contract_type === '월정기권'
  const opsUser       = c.ops_user_name || ''
  const allInstitutions = (c.institution || '').split(',').map((s: string) => s.trim()).filter(Boolean)
  const directInsts   = allInstitutions.filter(i => !INDIRECT_SET.has(i))
  const indirectInsts = allInstitutions.filter(i => INDIRECT_SET.has(i))

  const warningBadges = [
    c.details?.is_holding && '🔒홀딩',
    c.progress_stage === '환불예정' && '⏳환불예정',
    c.progress_stage === '종료예정' && '⏳종료예정',
    c.details?.handling_no_contact && '📵연락안됨',
    c.details?.handling_no_fit     && '🚫곳없음',
    c.details?.handling_mindless   && '🔄무지성',
  ].filter(Boolean) as string[]

  const isAbsorbed = ['absorbed','completed','종료','완료','환불','refunded'].includes(c.progress_stage)
  const needsAbsorb = !isAbsorbed
  const needsConsulting = !c.details?.consulting_sent &&
    !['종료','완료','환불','refunded','completed'].includes(c.progress_stage)
  const needsTaxInvoiceDown = c.details?.tax_invoice === '희망' && !c.details?.tax_invoice_completed
  const feeEntries: any[] = c.details?.payment_entries || []
  const hasSavedFeeEntry = (!!c.details?.fee_locked && !!c.details?.fee_amount) ||
    feeEntries.some((e: any) => !!e.fee_amount && !!e.fee_locked)
  const needsTaxInvoiceFee = hasSavedFeeEntry && (
    (!!c.details?.fee_locked && !c.details?.tax_invoice_issued) ||
    feeEntries.some((e: any) => !!e.fee_amount && !!e.fee_locked && !e.tax_invoice_issued)
  )
  const needsTaxInvoiceBadge = needsTaxInvoiceDown || needsTaxInvoiceFee

  return (
    <div
      onClick={() => onToggle(c.id)}
      className={`border rounded-xl p-2 cursor-pointer hover:shadow-md transition-all relative flex flex-col ${
        isMonthly
          ? isOpen ? 'bg-purple-50 ring-2 ring-purple-500 border-purple-400' : 'bg-purple-50 border-purple-300 hover:border-purple-500'
          : isOpen ? 'bg-white ring-2 ring-violet-400 border-violet-300' : 'bg-white border-gray-200 hover:border-violet-300'
      }`}
    >
      {/* 월정기권 배너 */}
      {isMonthly && (
        <div className="bg-purple-600 -mx-2 -mt-2 mb-1.5 rounded-t-xl px-2 py-0.5 flex items-center justify-center gap-1">
          <span className="text-white text-[8px] font-bold tracking-wide">🟣 월정기권</span>
        </div>
      )}
      {/* ① 담당자명 + 뱃지 — 고정 높이 1줄 */}
      <div className="min-h-[14px] flex flex-wrap items-center gap-1 mb-0.5">
        {needsAbsorb && (
          <span className="text-[7px] font-bold bg-indigo-500 text-white px-1 rounded leading-tight shrink-0">흡수</span>
        )}
        {/* 계산서 빨간 배지는 없앰 — 세금계산서는 대표가 카톡방에서 한 번에 처리 (2026-12-22 대표 지시) */}
        {needsConsulting && (
          <span className="text-[7px] font-bold bg-amber-500 text-white px-1 rounded leading-tight shrink-0">자료</span>
        )}
      </div>

      <div className="flex justify-center empty:hidden mb-0.5"><PrepayChip details={c.customers?.details} small /></div>

      {/* ② 업체명 — 네모 박스 */}
      <div className={`min-h-[58px] py-1 flex flex-col items-center justify-center border rounded-lg px-1.5 mt-0.5 ${isMonthly ? 'border-purple-300 bg-purple-100' : 'border-gray-300 bg-gray-50'}`}>
        <p className="font-bold text-[#1B2A45] text-[11px] leading-tight text-center break-all line-clamp-2 w-full"
          style={{ wordBreak: 'break-all', overflowWrap: 'anywhere' }}>
          {companyName}
        </p>
        {repName && <p className="text-[9px] text-gray-400 truncate w-full text-center leading-tight mt-0.5">{repName}</p>}
      </div>

      {/* ④ 전화번호 */}
      <div className="h-[14px] flex items-center justify-center mt-0.5">
        <p className="text-[9px] text-gray-400 font-mono">{phone ? formatPhone(phone) : <span className="text-gray-200">—</span>}</p>
      </div>

      {/* ⑤ 전체 진행현황 */}
      <div className="h-[20px] flex items-center justify-center mt-1">
        {overallStage ? (
          <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold text-white ${overallStage.color}`}>{overallStage.label}</span>
        ) : c.progress_stage ? (
          <span className="px-2 py-0.5 rounded-full text-[9px] font-bold text-white bg-gray-400">{c.progress_stage}</span>
        ) : (
          <span className="text-[9px] text-gray-200">—</span>
        )}
      </div>

      {/* 인증사업 */}
      {certOf(c).length > 0 && (
        <div className="h-[18px] flex items-center justify-center gap-1 mt-0.5">
          <span className="text-[8px] font-bold text-teal-500 shrink-0">인증</span>
          <span className="text-[8px] text-teal-700 font-medium truncate" title={certOf(c).map(x => `${x} · ${certStatus(c, x)}`).join(', ')}>{certOf(c).map(x => certLabel(c, x)).join('·')}</span>
        </div>
      )}

      {/* 경고 뱃지 */}
      {warningBadges.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-0.5 justify-center">
          {warningBadges.map(b => (
            <span key={b} className="text-[8px] bg-orange-50 text-orange-500 border border-orange-200 px-1 py-0.5 rounded font-bold">{b}</span>
          ))}
        </div>
      )}

      {/* 승인 대기 — 빠른 승인/반려 버튼 */}
      {onApprove && (c.progress_stage === '환불예정' || c.progress_stage === '종료예정') && (
        <div className="mt-1.5 flex gap-1" onClick={e => e.stopPropagation()}>
          <button onClick={() => onApprove(c.id, 'approve')}
            className={`flex-1 text-[9px] font-bold py-1 rounded-lg text-white transition-colors ${
              c.progress_stage === '환불예정' ? 'bg-rose-500 hover:bg-rose-600' : 'bg-orange-500 hover:bg-orange-600'
            }`}>
            {c.progress_stage === '환불예정' ? '환불' : '종료'}
          </button>
          <button onClick={() => onApprove(c.id, 'reject')}
            className="flex-1 text-[9px] font-bold py-1 rounded-lg bg-gray-200 hover:bg-gray-300 text-gray-700 transition-colors">
            ❌ 반려
          </button>
        </div>
      )}
    </div>
  )
}

// ─── CaseListRow (환불/종료/신규DB 리스트) ────────────────
function CeoCaseListRow({ c, isOpen, onToggle }: { c: OpsCase; isOpen: boolean; onToggle: (id: string) => void }) {
  const companyName = c.customers?.details?.company || c.customers?.name || '—'
  const stage = c.progress_stage || '—'
  const stageInfo = PIPELINE_STAGES.find(s => s.key === stage)
  const latestTl = c.timeline && c.timeline.length > 0 ? c.timeline[c.timeline.length - 1] : null

  return (
    <div onClick={() => onToggle(c.id)}
      className={`bg-white border rounded-xl px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:border-violet-300 transition-colors ${
        isOpen ? 'ring-2 ring-violet-400 border-violet-300' : 'border-gray-200'
      }`}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-[#1B2A45] text-sm" style={{ wordBreak: 'break-all' }}>{companyName}</span>
          {c.customers?.name && c.customers.name !== companyName && (
            <span className="text-xs text-gray-400">{c.customers.name}</span>
          )}
          {c.ops_user_name && <span className="text-[10px] text-violet-500">{c.ops_user_name}</span>}
          <PrepayChip details={c.customers?.details} small />
        </div>
        {(c.institution || latestTl) && (
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            {c.institution && <span className="text-[10px] text-gray-500">🏦 {c.institution}</span>}
            {latestTl && (
              <span className="text-[10px] text-gray-400">
                {formatKST(latestTl.created_at || latestTl.date || '').date} — {(latestTl.content || latestTl.text || '').slice(0, 30)}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {stageInfo ? (
          <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold text-white ${stageInfo.color}`}>{stageInfo.label}</span>
        ) : (
          <span className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold bg-gray-100 text-gray-600">{stage}</span>
        )}
        <span className="text-gray-300 text-xs">›</span>
      </div>
    </div>
  )
}

// ─── Institution Grouped View (진행중) ────────────────────
const UPCOMING_STAGES = new Set(['', '미선택', '서류받는중', '접수전'])

function isUpcoming(c: OpsCase, inst: string): boolean {
  const stage = INDIRECT_SET.has(inst)
    ? (c.details?.indirect_stage || '')
    : (c.details?.direct_stage   || '')
  return UPCOMING_STAGES.has(stage)
}

function InstitutionGroupedView({ cases, openPanelIds, onToggle, onScriptToggle, onApprove, onSave }: {
  cases: OpsCase[]
  openPanelIds: string[]
  onToggle: (id: string) => void
  onScriptToggle: (id: string, val: boolean) => void
  onApprove: (id: string, action: 'approve' | 'reject') => void
  onSave?: (id: string, patch: Record<string, any>) => void
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [viewMode, setViewMode] = useState<'inst' | 'inflow'>('inst')   // 기관별 / 유입순(날짜별) — 관리팀 화면과 같게 (대표 지시 2026-12-22)

  const isHolding  = (c: OpsCase) => !!(c.details?.is_holding)
  const isHandling = (c: OpsCase) =>
    !!(c.details?.handling_no_contact || c.details?.handling_no_fit || c.details?.handling_mindless)

  const pendingCases  = cases.filter(c => PENDING_REFUND_KEYS.has(c.progress_stage) || PENDING_DONE_KEYS.has(c.progress_stage))
  const holdingCases  = cases.filter(c => !PENDING_REFUND_KEYS.has(c.progress_stage) && !PENDING_DONE_KEYS.has(c.progress_stage) && isHolding(c))
  const handlingCases = cases.filter(c => !PENDING_REFUND_KEYS.has(c.progress_stage) && !PENDING_DONE_KEYS.has(c.progress_stage) && !isHolding(c) && isHandling(c))
  const regularCases  = cases.filter(c => !PENDING_REFUND_KEYS.has(c.progress_stage) && !PENDING_DONE_KEYS.has(c.progress_stage) && !isHolding(c) && !isHandling(c))

  const instGroups: { inst: string; items: OpsCase[] }[] = ALL_INST_ORDER.map(inst => ({
    inst,
    items: regularCases.filter(c =>
      (c.institution || '').split(',').map((s: string) => s.trim()).includes(inst)
    ),
  })).filter(g => g.items.length > 0)

  const unassigned = regularCases.filter(c => !c.institution || c.institution.trim() === '')
  if (unassigned.length > 0)    instGroups.unshift({ inst: '신규 유입', items: unassigned })
  if (handlingCases.length > 0) instGroups.push({ inst: '🔧 핸들링', items: handlingCases })
  if (holdingCases.length > 0)  instGroups.push({ inst: '🔒 홀딩', items: holdingCases })
  if (pendingCases.length > 0)  instGroups.unshift({ inst: '⏳ 대표 승인 대기', items: pendingCases })

  // 인증사업 진행중 — 중진공(첫 기관 그룹) 위에 표시
  const certCases = regularCases.filter(c => certOf(c).length > 0)
  if (certCases.length > 0) {
    const firstInst = instGroups.findIndex(g => (ALL_INST_ORDER as readonly string[]).includes(g.inst))
    instGroups.splice(firstInst >= 0 ? firstInst : instGroups.length, 0, { inst: CERT_GROUP, items: certCases })
  }

  if (instGroups.length === 0) {
    return <div className="bg-white rounded-xl border border-[#E8E2D4] p-12 text-center text-[#1B2A45]/40 text-sm">진행중인 업체가 없습니다</div>
  }

  const ymdKst = (t: string) => { const d = new Date(new Date(t).getTime() + 9 * 3600 * 1000); return isNaN(d.getTime()) ? '날짜 없음' : d.toISOString().slice(0, 10) }
  const byDay = new Map<string, OpsCase[]>()
  if (viewMode === 'inflow') for (const c of [...cases].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))) { const k = ymdKst(c.created_at); byDay.set(k, [...(byDay.get(k) || []), c]) }
  const WD = ['일', '월', '화', '수', '목', '금', '토']
  const todayKst = ymdKst(new Date().toISOString())

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden text-[12px] font-semibold">
          <button onClick={() => setViewMode('inst')} className={'px-3 py-1.5 ' + (viewMode === 'inst' ? 'bg-[#0b2140] text-white' : 'bg-white text-gray-500 hover:bg-gray-50')}>기관별</button>
          <button onClick={() => setViewMode('inflow')} className={'px-3 py-1.5 ' + (viewMode === 'inflow' ? 'bg-[#0b2140] text-white' : 'bg-white text-gray-500 hover:bg-gray-50')}>유입순(날짜별)</button>
        </div>
      </div>
      {viewMode === 'inflow' && (
        <div className="space-y-3">
          {[...byDay.entries()].map(([day, list]) => (
            <div key={day}>
              <div className="flex items-center gap-2 py-2 px-4 rounded-xl mb-2 bg-[#0b2140]">
                <span className="text-white font-bold text-sm">{day === '날짜 없음' ? day : day.slice(5).replace('-', '/') + ' (' + WD[new Date(day + 'T00:00:00+09:00').getDay()] + ')'}{day === todayKst ? ' · 오늘' : ''}</span>
                <span className="bg-[#b8995a] text-white text-xs font-bold px-2 py-0.5 rounded-full">{list.length}건 유입</span>
              </div>
              <div className="hc-cardgrid">
                {list.map(c => (
                  <CeoCaseCard key={'inflow-' + c.id} c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {viewMode === 'inst' && instGroups.map(({ inst, items }) => {
        const isIndirect = INDIRECT_SET.has(inst)
        const isPending  = inst === '⏳ 대표 승인 대기'
        const isHoldingG = inst === '🔒 홀딩'
        const isSpecial  = isPending || isHoldingG || inst === '신규 유입' || inst === '🔧 핸들링' || inst === CERT_GROUP
        // 처음 화면: 진행 중인 업체가 있거나 특별 그룹이면 펼치고, 대기만 있는 기관은 접어서 한눈에 보이게 (눌러서 열기)
        const hasActive = isSpecial || items.some(c => !isUpcoming(c, inst))
        const isOpen = collapsed[inst] === undefined ? hasActive : !collapsed[inst]

        // 진행/대기 분리 (특수 그룹 제외)
        const activeItems   = isSpecial ? items : items.filter(c => !isUpcoming(c, inst))
        const upcomingItems = isSpecial ? []    : items.filter(c =>  isUpcoming(c, inst))

        return (
          <div key={inst}>
            <button onClick={() => setCollapsed(p => ({ ...p, [inst]: isOpen }))}
              className={`w-full flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white shadow-sm px-5 py-3.5 mb-3 transition-all hover:shadow-md border-l-[6px] ${
                isPending    ? 'border-l-rose-500'
                : isHoldingG ? 'border-l-indigo-500'
                : isIndirect ? 'border-l-violet-500'
                : inst === CERT_GROUP   ? 'border-l-teal-500'
                : inst === '신규 유입'  ? 'border-l-sky-500'
                : inst === '🔧 핸들링' ? 'border-l-slate-400'
                : 'border-l-[#0b2140]'
              }`}>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-[#0b2140] font-black text-[17px]">{inst}</span>
                <span className="bg-[#0b2140] text-white text-[13px] font-bold px-3 py-1 rounded-full">진행 {activeItems.length}</span>
                {upcomingItems.length > 0 && <span className="bg-gray-100 text-gray-600 text-[13px] font-bold px-3 py-1 rounded-full">대기 {upcomingItems.length}</span>}
                {isIndirect && <span className="text-violet-600 text-[12.5px] font-semibold">간접자금</span>}
                {inst === CERT_GROUP && CERT_PROGRAMS.map(pp => {
                  const n = items.filter(x => certOf(x).includes(pp)).length
                  return n > 0 ? <span key={pp} className="text-[12.5px] text-teal-700 bg-teal-50 rounded-full px-2.5 py-0.5 font-semibold">{CERT_SHORT[pp]} {n}</span> : null
                })}
              </div>
              <span className="text-gray-400 text-sm shrink-0">{isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              inst === '신규 유입' ? (
                // 신규유입: 1차흡수 대기 / 2차흡수 대기 좌우 분리
                <div className="flex gap-0 items-start">
                  <div className="w-1/2 min-w-0 pr-3">
                    <p className="text-[13px] font-bold text-sky-600 mb-2">1차 흡수 대기</p>
                    {(() => {
                      const s1 = items.filter(c => (c.details?.absorption_stage ?? 1) !== 2)
                      return s1.length > 0 ? (
                        <div className="hc-cardgrid">
                          {s1.map(c => (
                            <div key={`신규-1-${c.id}`} className="relative group">
                              <CeoCaseCard c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} />
                              <button
                                onClick={e => { e.stopPropagation(); onSave?.(c.id, { details: { ...(c.details || {}), absorption_stage: 2 } }) }}
                                className="absolute bottom-1 right-1 text-[8px] bg-orange-100 text-orange-600 border border-orange-300 rounded px-1.5 py-0.5 font-bold opacity-0 group-hover:opacity-100 transition-opacity hover:bg-orange-200">
                                2차 →
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[10px] text-gray-300 italic">없음</p>
                      )
                    })()}
                  </div>
                  <div className="w-1/2 min-w-0 border-l-2 border-dashed border-orange-200 pl-3">
                    <p className="text-[13px] font-bold text-orange-600 mb-2">2차 흡수 대기</p>
                    {(() => {
                      const s2 = items.filter(c => (c.details?.absorption_stage ?? 1) === 2)
                      return s2.length > 0 ? (
                        <div className="hc-cardgrid">
                          {s2.map(c => (
                            <div key={`신규-2-${c.id}`} className="relative group">
                              <CeoCaseCard c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} />
                              <button
                                onClick={e => { e.stopPropagation(); onSave?.(c.id, { details: { ...(c.details || {}), absorption_stage: 1 } }) }}
                                className="absolute bottom-1 right-1 text-[8px] bg-sky-100 text-sky-600 border border-sky-200 rounded px-1.5 py-0.5 font-bold opacity-0 group-hover:opacity-100 transition-opacity hover:bg-sky-200">
                                ← 1차
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[10px] text-gray-300 italic">없음</p>
                      )
                    })()}
                  </div>
                </div>
              ) : isSpecial ? (
                // 기타 특수 그룹: 단순 그리드
                <div className="hc-cardgrid">
                  {items.map(c => (
                    <CeoCaseCard key={`${inst}-${c.id}`} c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} onApprove={isPending ? onApprove : undefined} />
                  ))}
                </div>
              ) : (
                // 기관 그룹: 진행 / 대기 좌우 분리
                <div className="flex gap-0 items-start">
                  <div className="w-[30%] min-w-0 pr-3">
                    <p className="text-[13px] font-bold text-[#0b2140] mb-2">진행 중</p>
                    {activeItems.length > 0 ? (
                      <div className="hc-cardgrid">
                        {activeItems.map(c => (
                          <CeoCaseCard key={`${inst}-${c.id}`} c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} />
                        ))}
                      </div>
                    ) : (
                      <div className="h-full min-h-[40px]" />
                    )}
                  </div>
                  <div className="w-[70%] min-w-0 border-l-2 border-dashed border-gray-200 pl-3">
                    <p className="text-[13px] font-bold text-gray-500 mb-2">다음 자금 대기</p>
                    {upcomingItems.length > 0 ? (
                      <div className="hc-cardgrid">
                        {upcomingItems.map(c => (
                          <CeoCaseCard key={`${inst}-upcoming-${c.id}`} c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} />
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10px] text-gray-300 italic">없음</p>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── CEO Ops Revenue View ──────────────────────────────────
function CeoOpsRevenueView() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  function load() {
    setLoading(true)
    fetch('/api/revenue')
      .then(r => r.json())
      .then(d => { setData(d); setLoading(false) })
      .catch(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const now = new Date()
  const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  const allEntries: { company: string; amount: number; date: string; userName: string }[] =
    (data?.thisMonthOps || []).map((e: any) => ({
      company: e.company || '—',
      amount: e.amount || 0,
      date: e.date || '',
      userName: e.ops_user_name || '—',
    }))
  const totalThis = allEntries.reduce((s, e) => s + e.amount, 0)

  // 담당자별 합산
  const byUser: Record<string, number> = {}
  allEntries.forEach(e => {
    byUser[e.userName] = (byUser[e.userName] || 0) + e.amount
  })

  const monthly: { month: string; amount: number }[] = (data?.monthly || []).map((m: any) => ({
    month: m.month,
    amount: m.관리팀 || 0,
  }))

  if (loading) return <div className="text-center py-12 text-gray-400 text-sm">불러오는 중...</div>

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-[#1B2A45] text-base">관리팀 매출 현황</h3>
        <button onClick={load} className="text-xs bg-white border border-[#E8E2D4] text-[#1B2A45]/60 px-3 py-1.5 rounded-lg hover:border-[#1B2A45]/30">🔄 새로고침</button>
      </div>

      {/* 이달 총 */}
      <div className="bg-gradient-to-r from-emerald-600 to-teal-600 rounded-2xl p-5 text-white">
        <p className="text-emerald-100 text-xs font-semibold mb-1">{now.getMonth() + 1}월 관리팀 수수료 수입 (전체)</p>
        <p className="text-3xl font-black">{fmtMoney(totalThis)}</p>
        <p className="text-emerald-200 text-xs mt-1">{allEntries.length}건</p>
      </div>

      {/* 담당자별 합산 */}
      {Object.keys(byUser).length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <p className="text-xs font-bold text-gray-500">담당자별 이달 수수료</p>
          </div>
          <div className="divide-y divide-gray-50">
            {Object.entries(byUser).sort((a, b) => b[1] - a[1]).map(([name, amt]) => (
              <div key={name} className="flex items-center justify-between px-4 py-3">
                <span className="text-sm font-semibold text-[#1B2A45]">{name}</span>
                <span className="text-base font-black text-emerald-600">{fmtMoney(amt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 이달 건별 내역 */}
      {allEntries.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <p className="text-xs font-bold text-gray-500">이달 수수료 내역 (전체)</p>
          </div>
          <div className="divide-y divide-gray-50">
            {allEntries.map((e, i) => (
              <div key={i} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-[#1B2A45]">{e.company}</p>
                  <p className="text-[10px] text-gray-400 mt-0.5">{e.userName}{e.date ? ` · ${e.date}` : ''}</p>
                </div>
                <span className="text-base font-black text-emerald-600">{fmtMoney(e.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {allEntries.length === 0 && (
        <div className="bg-white rounded-xl border border-gray-100 p-8 text-center text-gray-400 text-sm">이달 수수료 내역이 없습니다</div>
      )}

      {/* 월별 추이 */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100">
          <p className="text-xs font-bold text-gray-500">월별 관리팀 수수료 추이</p>
        </div>
        <div className="p-4 space-y-2">
          {monthly.map((m, i) => {
            const max = Math.max(...monthly.map(x => x.amount), 1)
            const pct = Math.round((m.amount / max) * 100)
            const isCurrent = m.month === String(now.getMonth() + 1).padStart(2, '0') + '월'
            return (
              <div key={i} className="flex items-center gap-3">
                <span className={`text-[11px] w-10 shrink-0 font-medium ${isCurrent ? 'text-emerald-600' : 'text-gray-400'}`}>{m.month}</span>
                <div className="flex-1 bg-gray-100 rounded-full h-2.5 overflow-hidden">
                  <div className={`h-full rounded-full ${isCurrent ? 'bg-emerald-500' : 'bg-teal-300'}`} style={{ width: pct + '%' }} />
                </div>
                <span className={`text-xs font-bold w-16 text-right ${isCurrent ? 'text-emerald-700' : 'text-gray-600'}`}>
                  {m.amount > 0 ? fmtMoney(m.amount) : '—'}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ─── 뿌토DB 계약업체 뷰 ──────────────────────────────────
function CeoPutoContractView({ cases, openPanelIds, onToggle, onScriptToggle }: {
  cases: OpsCase[]
  openPanelIds: string[]
  onToggle: (id: string) => void
  onScriptToggle: (id: string, val: boolean) => void
}) {
  // 뿌토DB에서 계약된 케이스: puto_contract_amount > 0 + new_db 아닌 것
  const contracted = cases.filter(c => {
    const amt = parseInt(String(c.details?.puto_contract_amount || '0').replace(/[^0-9]/g, '') || '0')
    return amt > 0 && c.progress_stage !== 'new_db'
  })

  const totalAmt = contracted.reduce((s, c) => {
    return s + parseInt(String(c.details?.puto_contract_amount || '0').replace(/[^0-9]/g, '') || '0')
  }, 0)

  // 담당자별 집계
  const byManager: Record<string, { count: number; total: number }> = {}
  contracted.forEach(c => {
    const name = c.ops_user_name || c.details?.ops_user_name || '미배정'
    if (!byManager[name]) byManager[name] = { count: 0, total: 0 }
    byManager[name].count++
    byManager[name].total += parseInt(String(c.details?.puto_contract_amount || '0').replace(/[^0-9]/g, '') || '0')
  })

  if (contracted.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-[#E8E2D4] p-12 text-center text-gray-400 text-sm">
        뿌토DB에서 계약된 업체가 없습니다
      </div>
    )
  }

  return (
    <div className="space-y-4 max-w-4xl">
      {/* 요약 카드 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E8E2D4] rounded-xl p-4 text-center">
          <p className="text-[10px] text-gray-400 mb-1">총 계약건수</p>
          <p className="text-2xl font-black text-[#1B2A45]">{contracted.length}</p>
        </div>
        <div className="col-span-1 sm:col-span-3 bg-sky-50 border border-sky-100 rounded-xl p-4">
          <p className="text-[10px] text-sky-400 mb-1">총 계약금액</p>
          <p className="text-2xl font-black text-sky-700">{fmtMoney(totalAmt)}</p>
        </div>
      </div>

      {/* 담당자별 요약 */}
      {Object.keys(byManager).length > 0 && (
        <div className="bg-white border border-[#E8E2D4] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <p className="text-xs font-bold text-gray-500">담당자별 계약 현황</p>
          </div>
          <div className="divide-y divide-gray-50">
            {Object.entries(byManager).sort((a, b) => b[1].total - a[1].total).map(([name, d]) => (
              <div key={name} className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#1B2A45]">{name}</span>
                  <span className="text-[10px] bg-sky-100 text-sky-600 px-2 py-0.5 rounded-full">{d.count}건</span>
                </div>
                <span className="text-base font-black text-sky-600">{fmtMoney(d.total)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 카드 그리드 */}
      <div className="hc-cardgrid">
        {contracted.map(c => (
          <CeoCaseCard
            key={c.id}
            c={c}
            isOpen={openPanelIds.includes(c.id)}
            onToggle={onToggle}
            onScriptToggle={onScriptToggle}
          />
        ))}
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────
type OpsView = 'active' | 'expired' | 'refund' | 'completed' | 'newdb' | 'puto_contract' | 'revenue'

export default function OpsCeoTab() {
  const [cases, setCases] = useState<OpsCase[]>([])
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<OpsView>('active')
  // 진행중업체 안에서 실제 진행 상황(서류받는중·실사대기·입금전 …)으로 거르는 소분류
  const [stageFilter, setStageFilter] = useState('')
  const [search, setSearch] = useState('')
  const [openPanelIds, setOpenPanelIds] = useState<string[]>([])
  const [closingPanelIds, setClosingPanelIds] = useState<string[]>([])
  const autoSaveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const [revData, setRevData] = useState<any>(null)
  // ── 기관 관리 ────────────────────────────────────────────
  const [showInstMgr, setShowInstMgr] = useState(false)
  const [editDirect, setEditDirect] = useState<string[]>([])
  const [editIndirect, setEditIndirect] = useState<string[]>([])
  const [newDirect, setNewDirect] = useState('')
  const [newIndirect, setNewIndirect] = useState('')
  const [instTick, setInstTick] = useState(0) // 기관 목록 변경 시 리렌더 트리거

  function parseMoney(v: any) { return parseInt(String(v || '0').replace(/[^0-9]/g, ''), 10) || 0 }
  function fmtM(n: number) {
    if (n >= 100_000_000) return (n / 100_000_000).toFixed(1) + '억'
    if (n >= 10_000) return Math.round(n / 10_000) + '만'
    return n.toLocaleString()
  }

  async function load() {
    setLoading(true)
    const [casesRes, revRes] = await Promise.all([
      fetch('/api/ops-cases'),
      fetch('/api/revenue'),
    ])
    const casesData = await casesRes.json()
    const revJson   = await revRes.json()
    setCases((casesData.cases || []).map((c: any) => ({
      ...c,
      progress_stage: c.progress_stage || c.stage || '',
      timeline: Array.isArray(c.timeline) ? c.timeline : [],
      institution: c.institution || '',
    })) as OpsCase[])
    setRevData(revJson)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    fetch('/api/settings?key=inst_lists')
      .then(r => r.json())
      .then(({ settings }) => {
        const d = settings?.direct || INST_DIRECT_DEF
        const i = settings?.indirect || INST_INDIRECT_DEF
        updateCeoInstLists(d, i)
        setEditDirect(d)
        setEditIndirect(i)
        setInstTick(v => v + 1)
      })
      .catch(() => {
        setEditDirect([...INST_DIRECT_DEF])
        setEditIndirect([...INST_INDIRECT_DEF])
      })
  }, [])

  async function saveInstLists(direct: string[], indirect: string[]) {
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ _key: 'inst_lists', direct, indirect }),
    })
    updateCeoInstLists(direct, indirect)
    setEditDirect(direct)
    setEditIndirect(indirect)
    setInstTick(v => v + 1)
  }

  // ⚡ details 머지 버그 수정: 패치 시 기존 details와 머지
  const handleSave = useCallback((id: string, patch: Record<string, any>) => {
    setCases(prev => prev.map(c => {
      if (c.id !== id) return c
      const mergedDetails = patch.details ? { ...(c.details || {}), ...patch.details } : c.details
      const mergedTimeline = patch.timeline !== undefined ? patch.timeline : c.timeline
      return { ...c, ...patch, details: mergedDetails, timeline: mergedTimeline }
    }))
    if (autoSaveTimers.current[id]) clearTimeout(autoSaveTimers.current[id])
    autoSaveTimers.current[id] = setTimeout(async () => {
      await fetch(`/api/ops-cases/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
    }, 1500)
  }, [])

  useEffect(() => {
    if (openPanelIds.length > 0) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [openPanelIds])

  function closePanel(id: string) {
    setClosingPanelIds(prev => [...prev, id])
    setTimeout(() => {
      setOpenPanelIds(prev => prev.filter(x => x !== id))
      setClosingPanelIds(prev => prev.filter(x => x !== id))
    }, 300)
  }
  function closeAllPanels() {
    setClosingPanelIds([...openPanelIds])
    setTimeout(() => { setOpenPanelIds([]); setClosingPanelIds([]) }, 300)
  }
  function togglePanel(id: string) {
    if (openPanelIds.includes(id)) {
      closePanel(id)
    } else {
      setOpenPanelIds(prev => {
        const next = [...prev, id]
        return next.length > 2 ? next.slice(1) : next
      })
    }
  }
  function handleScriptToggle(id: string, val: boolean) {
    const c = cases.find(x => x.id === id)
    if (!c) return
    handleSave(id, { details: { ...(c.details || {}), script_sent: val } })
  }

  // 환불예정/종료예정 → 대표 승인(환불/종료) 또는 반려(진행중)
  async function handleApprove(id: string, action: 'approve' | 'reject') {
    const c = cases.find(x => x.id === id)
    if (!c) return
    const nextStage = action === 'approve'
      ? (c.progress_stage === '환불예정' ? '환불' : '종료')
      : '진행중'
    handleSave(id, { progress_stage: nextStage })

    // 환불 승인 시 customers status도 contracted → refunded로 되돌림
    if (action === 'approve' && c.progress_stage === '환불예정' && c.customer_id) {
      await fetch(`/api/customers/${c.customer_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'refunded' }),
      })
    }
  }

  const q = search.trim().toLowerCase()
  const filtered = q
    ? cases.filter(c =>
        (c.customers?.details?.company || '').toLowerCase().includes(q) ||
        (c.customers?.company || '').toLowerCase().includes(q) ||
        ((c as any).customer_name || '').toLowerCase().includes(q) ||
        (c.details?.incall_journal?.company || '').toLowerCase().includes(q) ||
        (c.customers?.name || '').toLowerCase().includes(q) ||
        (c.customers?.phone || '').replace(/-/g, '').includes(q.replace(/-/g, '')) ||
        ((c as any).phone || '').replace(/-/g, '').includes(q.replace(/-/g, '')) ||
        (c.institution || '').toLowerCase().includes(q) ||
        (c.ops_user_name || '').toLowerCase().includes(q)
      )
    : cases

  const newdbCases     = filtered.filter(c => NEWDB_STAGE_KEYS.has(c.progress_stage))
  const refundCases    = filtered.filter(c => REFUND_STAGE_KEYS.has(c.progress_stage) || c.is_refund)
  const completedCases = filtered.filter(c => COMPLETED_STAGE_KEYS.has(c.progress_stage) || c.is_completed)
  const expiredCases   = filtered.filter(c =>
    !NEWDB_STAGE_KEYS.has(c.progress_stage) &&
    !REFUND_STAGE_KEYS.has(c.progress_stage) && !c.is_refund &&
    !COMPLETED_STAGE_KEYS.has(c.progress_stage) && !c.is_completed &&
    isContractExpired(c)
  )
  const expiredIds = new Set(expiredCases.map(c => c.id))
  const activeCases    = filtered.filter(c =>
    !NEWDB_STAGE_KEYS.has(c.progress_stage) &&
    !expiredIds.has(c.id) && (
      ACTIVE_STAGE_KEYS.has(c.progress_stage) ||
      (!REFUND_STAGE_KEYS.has(c.progress_stage) && !COMPLETED_STAGE_KEYS.has(c.progress_stage) && !c.is_refund && !c.is_completed)
    )
  )

  const putoContractCases = filtered.filter(c => {
    const amt = parseInt(String(c.details?.puto_contract_amount || '0').replace(/[^0-9]/g, '') || '0')
    return amt > 0 && c.progress_stage !== 'new_db'
  })

  // 메인 메뉴 — 만료·환불·종료는 눈에 밟히지 않게 '보관함'으로 따로 뺐다
  const MENU = [
    { key: 'active' as OpsView,        label: '진행중업체', count: activeCases.length },
    { key: 'newdb' as OpsView,         label: '🗄️ 뿌토DB',    count: newdbCases.length },
    { key: 'puto_contract' as OpsView, label: '계약업체',   count: putoContractCases.length },
    { key: 'revenue' as OpsView,       label: '매출현황',   count: null },
  ] as const
  const ARCHIVE = [
    { key: 'expired' as OpsView,   label: '계약기간만료', count: expiredCases.length },
    { key: 'refund' as OpsView,    label: '환불',         count: refundCases.length },
    { key: 'completed' as OpsView, label: '종료',         count: completedCases.length },
  ] as const
  const inArchive = view === 'expired' || view === 'refund' || view === 'completed'

  // 진행중업체 소분류 — 지금 실제로 있는 진행 단계만 건수와 함께 (PIPELINE_STAGES 순서)
  const stageCounts: Record<string, number> = {}
  activeCases.forEach(c => { const s = c.progress_stage || '미선택'; stageCounts[s] = (stageCounts[s] || 0) + 1 })
  const stageOrder = [...PIPELINE_STAGES.map(s => s.key), '미선택']
  const stageChips = Object.keys(stageCounts).sort((a, b) => (stageOrder.indexOf(a) === -1 ? 99 : stageOrder.indexOf(a)) - (stageOrder.indexOf(b) === -1 ? 99 : stageOrder.indexOf(b)))
  const shownActive = stageFilter ? activeCases.filter(c => (c.progress_stage || '미선택') === stageFilter) : activeCases

  const viewCases = view === 'refund' ? refundCases : view === 'completed' ? completedCases : view === 'newdb' ? newdbCases : view === 'expired' ? expiredCases : shownActive

  return (
    <div className="space-y-5 pb-8 max-w-[1500px] mx-auto">
      {(() => {
        const now = new Date()
        const thisFee      = (revData?.thisMonthOps || []).reduce((sum: number, e: any) => sum + (e.amount || 0), 0)
        const thisContract = (revData?.thisMonthOpsContracts || []).reduce((sum: number, e: any) => sum + (e.amount || 0), 0)
        const monthLabel   = now.getMonth() + 1
        return (
          <>
            {/* 제목 · 검색 · 도구 */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[26px] font-black text-[#0b2140] leading-tight">관리팀</h2>
                <p className="text-[13.5px] text-gray-500 mt-0.5">자금 진행 현황 · {monthLabel}월</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <input value={search} onChange={e => setSearch(e.target.value)}
                  placeholder="업체 · 담당자 · 기관 검색"
                  className="w-64 bg-white border-[1.5px] border-gray-200 focus:border-[#b8995a] rounded-2xl px-4 py-2.5 text-[14px] outline-none transition-colors" />
                <button onClick={load} className="text-[13.5px] font-semibold bg-white border-[1.5px] border-gray-200 hover:bg-gray-50 text-[#0b2140] px-4 py-2.5 rounded-2xl transition-colors">새로고침</button>
                <button onClick={() => setShowInstMgr(true)} className="text-[13.5px] font-semibold bg-white border-[1.5px] border-gray-200 hover:bg-gray-50 text-gray-600 px-4 py-2.5 rounded-2xl transition-colors">⚙ 자금 관리</button>
              </div>
            </div>

            {/* 핵심 숫자 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button onClick={() => setView('active')} className="text-left rounded-3xl p-5 text-white bg-gradient-to-br from-[#10203a] to-[#0a1424] hover:-translate-y-0.5 transition-transform">
                <p className="text-[13.5px] text-white/65 font-semibold">진행 중 업체</p>
                <p className="text-[34px] leading-tight font-black tabular-nums">{activeCases.length}<span className="text-[16px] text-white/50 font-semibold"> 곳</span></p>
              </button>
              <div className="rounded-3xl p-5 bg-white border border-gray-100">
                <p className="text-[13.5px] text-gray-500 font-semibold">{monthLabel}월 수수료 매출</p>
                <p className="text-[34px] leading-tight font-black tabular-nums text-[#a8873f]">{revData ? fmtM(thisFee) : '—'}</p>
              </div>
              <div className="rounded-3xl p-5 bg-white border border-gray-100">
                <p className="text-[13.5px] text-gray-500 font-semibold">{monthLabel}월 계약 매출</p>
                <p className="text-[34px] leading-tight font-black tabular-nums text-[#0b2140]">{revData ? fmtM(thisContract) : '—'}</p>
                <p className="text-[12.5px] text-gray-400 mt-0.5">합계 {revData ? fmtM(thisFee + thisContract) : '—'}</p>
              </div>
            </div>

            {/* 메뉴 (대시보드 박스 밖, 한눈에 보이는 알약 탭) */}
            <div className="flex gap-2 flex-wrap items-center">
              {MENU.map(m => (
                <button key={m.key} onClick={() => setView(m.key)}
                  className={`flex items-center gap-2 text-[14px] px-4 py-2.5 rounded-full font-bold transition-all ${
                    view === m.key ? 'bg-gradient-to-r from-[#0b2140] to-[#4a5a9a] text-white shadow-[0_8px_18px_-8px_rgba(11,33,64,.7)]' : 'bg-white text-gray-600 border border-gray-200 hover:border-[#b8995a]'
                  }`}>
                  {m.label}
                  {m.count !== null && (
                    <span className={`text-[12.5px] px-2 py-0.5 rounded-full font-bold ${view === m.key ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'}`}>{m.count}</span>
                  )}
                </button>
              ))}
              {/* 보관함 — 계약기간만료·환불·종료는 메인과 분리해서 작게 */}
              <span className="mx-1 h-5 w-px bg-gray-200" />
              {ARCHIVE.map(m => (
                <button key={m.key} onClick={() => setView(m.key)}
                  className={`flex items-center gap-1.5 text-[12.5px] px-3 py-1.5 rounded-full font-semibold transition-all border ${
                    view === m.key ? 'bg-gray-700 text-white border-gray-700' : 'bg-gray-50 text-gray-400 border-gray-200 hover:text-gray-600'
                  }`}>
                  {m.label}
                  <span className="text-[11px] opacity-70">{m.count}</span>
                </button>
              ))}
            </div>

            {/* 진행중업체 소분류 — 서류받는중 / 실사대기 / 입금전 … 실제 진행 상황별 필터 */}
            {view === 'active' && stageChips.length > 0 && (
              <div className="flex gap-1.5 flex-wrap items-center">
                <span className="text-[12px] text-gray-400 font-semibold mr-1">진행 상황</span>
                <button onClick={() => setStageFilter('')}
                  className={`text-[12.5px] px-3 py-1 rounded-full font-bold border transition-colors ${stageFilter === '' ? 'bg-[#0b2140] text-white border-[#0b2140]' : 'bg-white text-gray-600 border-gray-200 hover:border-[#b8995a]'}`}>
                  전체 {activeCases.length}
                </button>
                {stageChips.map(s => (
                  <button key={s} onClick={() => setStageFilter(f => (f === s ? '' : s))}
                    className={`text-[12.5px] px-3 py-1 rounded-full font-bold border transition-colors ${stageFilter === s ? 'bg-[#b8995a] text-white border-[#b8995a]' : 'bg-white text-gray-600 border-gray-200 hover:border-[#b8995a]'}`}>
                    {s === 'absorbed' ? '흡수완료' : s === 'completed' ? '완료' : s} {stageCounts[s]}
                  </button>
                ))}
              </div>
            )}
            {inArchive && <p className="text-[12px] text-gray-400">📁 보관함 — 계약기간만료 · 환불 · 종료 업체 (진행중 업체와 분리해서 관리)</p>}
          </>
        )
      })()}

      {/* ── 기관(자금) 관리 모달 ── */}
      {showInstMgr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowInstMgr(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-[480px] max-h-[80vh] overflow-y-auto p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-gray-800">자금 종류 관리</h2>
              <button onClick={() => setShowInstMgr(false)} className="text-gray-400 hover:text-gray-600 text-lg">✕</button>
            </div>

            {/* 직접자금 */}
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">직접자금</span>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2 min-h-[28px]">
                {editDirect.map(inst => (
                  <span key={inst} className="flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full text-xs font-medium">
                    {inst}
                    <button onClick={() => setEditDirect(prev => prev.filter(x => x !== inst))} className="text-blue-400 hover:text-red-500 ml-0.5 font-bold">×</button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={newDirect}
                  onChange={e => setNewDirect(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && newDirect.trim()) {
                      setEditDirect(prev => prev.includes(newDirect.trim()) ? prev : [...prev, newDirect.trim()])
                      setNewDirect('')
                    }
                  }}
                  placeholder="자금명 입력 후 Enter"
                  className="flex-1 text-xs border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-200"
                />
                <button
                  onClick={() => {
                    if (newDirect.trim()) {
                      setEditDirect(prev => prev.includes(newDirect.trim()) ? prev : [...prev, newDirect.trim()])
                      setNewDirect('')
                    }
                  }}
                  className="px-3 py-1.5 bg-blue-500 text-white text-xs font-semibold rounded-lg hover:bg-blue-600">추가</button>
              </div>
            </div>

            {/* 간접자금 */}
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[11px] font-bold text-violet-600 bg-violet-50 px-2 py-0.5 rounded">간접자금</span>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2 min-h-[28px]">
                {editIndirect.map(inst => (
                  <span key={inst} className="flex items-center gap-1 bg-violet-50 text-violet-700 border border-violet-200 px-2 py-0.5 rounded-full text-xs font-medium">
                    {inst}
                    <button onClick={() => setEditIndirect(prev => prev.filter(x => x !== inst))} className="text-violet-400 hover:text-red-500 ml-0.5 font-bold">×</button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={newIndirect}
                  onChange={e => setNewIndirect(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && newIndirect.trim()) {
                      setEditIndirect(prev => prev.includes(newIndirect.trim()) ? prev : [...prev, newIndirect.trim()])
                      setNewIndirect('')
                    }
                  }}
                  placeholder="자금명 입력 후 Enter"
                  className="flex-1 text-xs border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-200"
                />
                <button
                  onClick={() => {
                    if (newIndirect.trim()) {
                      setEditIndirect(prev => prev.includes(newIndirect.trim()) ? prev : [...prev, newIndirect.trim()])
                      setNewIndirect('')
                    }
                  }}
                  className="px-3 py-1.5 bg-violet-500 text-white text-xs font-semibold rounded-lg hover:bg-violet-600">추가</button>
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-gray-100">
              <button onClick={() => setShowInstMgr(false)} className="flex-1 py-2 text-xs text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50">취소</button>
              <button
                onClick={async () => {
                  await saveInstLists(editDirect, editIndirect)
                  setShowInstMgr(false)
                }}
                className="flex-1 py-2 text-xs font-bold text-white bg-[#1B2A45] rounded-lg hover:bg-[#243a5e]">저장</button>
            </div>
          </div>
        </div>
      )}

      {/* 목록 */}
      {view === 'revenue' ? (
        <CeoOpsRevenueView />
      ) : view === 'puto_contract' ? (
        loading ? <div className="text-center py-12 text-gray-400">불러오는 중...</div>
                : <CeoPutoContractView cases={filtered} openPanelIds={openPanelIds} onToggle={togglePanel} onScriptToggle={handleScriptToggle} />
      ) : loading ? (
        <div className="text-center py-12 text-gray-400">불러오는 중...</div>
      ) : view === 'active' ? (
        <InstitutionGroupedView cases={shownActive} openPanelIds={openPanelIds} onToggle={togglePanel} onScriptToggle={handleScriptToggle} onApprove={handleApprove} onSave={handleSave} />
      ) : view === 'expired' ? (
        expiredCases.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#E8E2D4] p-12 text-center text-gray-400 text-sm">계약기간 만료 업체가 없습니다</div>
        ) : (
          <>
            <p className="text-xs text-orange-500 mb-2">계약일로부터 1년 경과한 진행중 업체 ({expiredCases.length}건)</p>
            <InstitutionGroupedView cases={expiredCases} openPanelIds={openPanelIds} onToggle={togglePanel} onScriptToggle={handleScriptToggle} onApprove={handleApprove} onSave={handleSave} />
          </>
        )
      ) : view === 'newdb' ? (
        (() => {
          const stage1 = newdbCases.filter(c => (c.details?.absorption_stage ?? 1) !== 2)
          const stage2 = newdbCases.filter(c => (c.details?.absorption_stage ?? 1) === 2)
          return (
            <div className="grid grid-cols-2 gap-4">
              {/* 1차흡수 대기 */}
              <div>
                <div className="flex items-center gap-2 mb-3 px-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400 flex-shrink-0" />
                  <p className="text-sm font-bold text-sky-600">1차흡수 대기</p>
                  <span className="text-[10px] bg-sky-100 text-sky-600 px-1.5 py-0.5 rounded-full font-bold">{stage1.length}</span>
                </div>
                {stage1.length === 0 ? (
                  <div className="bg-sky-50 rounded-xl border border-sky-100 p-6 text-center"><p className="text-xs text-sky-400">없음</p></div>
                ) : (
                  <div className="space-y-2">
                    {stage1.map(c => (
                      <div key={c.id} className="relative">
                        <CeoCaseCard c={c} isOpen={openPanelIds.includes(c.id)} onToggle={togglePanel} onScriptToggle={handleScriptToggle} />
                        <button
                          onClick={() => handleSave(c.id, { details: { ...(c.details || {}), absorption_stage: 2 } })}
                          className="absolute bottom-2 right-2 text-[9px] bg-orange-100 text-orange-600 border border-orange-200 hover:bg-orange-200 rounded px-1.5 py-0.5 font-bold z-10">
                          2차 →
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {/* 2차흡수 대기 */}
              <div>
                <div className="flex items-center gap-2 mb-3 px-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-orange-400 flex-shrink-0" />
                  <p className="text-sm font-bold text-orange-600">2차흡수 대기</p>
                  <span className="text-[10px] bg-orange-100 text-orange-600 px-1.5 py-0.5 rounded-full font-bold">{stage2.length}</span>
                </div>
                {stage2.length === 0 ? (
                  <div className="bg-orange-50 rounded-xl border border-orange-100 p-6 text-center"><p className="text-xs text-orange-400">없음</p></div>
                ) : (
                  <div className="space-y-2">
                    {stage2.map(c => (
                      <div key={c.id} className="relative">
                        <CeoCaseCard c={c} isOpen={openPanelIds.includes(c.id)} onToggle={togglePanel} onScriptToggle={handleScriptToggle} />
                        <button
                          onClick={() => handleSave(c.id, { details: { ...(c.details || {}), absorption_stage: 1 } })}
                          className="absolute bottom-2 right-2 text-[9px] bg-sky-100 text-sky-600 border border-sky-200 hover:bg-sky-200 rounded px-1.5 py-0.5 font-bold z-10">
                          ← 1차
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })()
      ) : (
        viewCases.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#E8E2D4] p-12 text-center text-gray-400 text-sm">
            {view === 'refund' ? '환불 업체가 없습니다' : '종료 업체가 없습니다'}
          </div>
        ) : (
          <div className="hc-cardgrid">
            {viewCases.map(c => (
              <CeoCaseCard
                key={c.id}
                c={c}
                isOpen={openPanelIds.includes(c.id)}
                onToggle={togglePanel}
                onScriptToggle={handleScriptToggle}
              />
            ))}
          </div>
        )
      )}

      {/* 배경 오버레이 */}
      {openPanelIds.length > 0 && (
        <div className="fixed inset-0 bg-black/40 z-[99] transition-opacity duration-300" onClick={closeAllPanels} />
      )}

      {/* 우측 슬라이딩 패널 */}
      {openPanelIds.map((id, panelIndex) => {
        const c = cases.find(x => x.id === id)
        if (!c) return null
        const rightOffset = panelIndex === 0 ? 'right-0' : 'right-0 md:right-[530px]'
        const isClosing = closingPanelIds.includes(id)
        return (
          <div key={id}
            className={`fixed top-0 bottom-0 ${rightOffset} w-full md:w-[520px] bg-white shadow-2xl overflow-y-auto z-[100] transition-transform duration-300 ease-in-out ${isClosing ? 'translate-x-full' : 'translate-x-0'}`}
            onClick={e => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-3 flex items-center justify-between z-10">
              <div>
                <p className="font-bold text-[#1B2A45] text-sm">{c.customers?.details?.company || c.customers?.name}</p>
                <p className="text-[10px] text-gray-400">{c.customers?.name} · {c.customers?.phone}</p>
              </div>
              <button onClick={() => closePanel(id)} className="text-gray-400 hover:text-gray-600 text-xl leading-none px-1">✕</button>
            </div>
            <div className="p-4">
              <OpsDetailPanel c={c} onSave={handleSave} userRole="ceo" />
            </div>
          </div>
        )
      })}
    </div>
  )
}
