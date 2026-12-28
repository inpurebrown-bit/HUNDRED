'use client'
import { creditTotals } from '@/lib/creditPairs'
import { supabase } from '@/lib/supabase'
import ActivityStamps from '@/components/shared/ActivityStamps'
import ContractWizard from '@/components/shared/ContractWizard'
import BusinessTabs from '@/components/ops/BusinessTabs'

import { useState, useEffect, useRef, useCallback, FormEvent, ReactNode } from 'react'
import { useHistoryState } from '@/lib/navHistory'
import Planner from '@/components/shared/Planner'
import { signOut, useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import MyProfileTab from '@/components/MyProfileTab'
import PullToRefresh from '@/components/ui/PullToRefresh'
import SplitView from '@/components/shared/SplitView'
import { contractWeight } from '@/lib/supplyRules'
import { qtyText, cnt, kstYm } from '@/lib/salesUnit'
import { printIncall, buildCustomerSections } from '@/lib/printIncall'
import { filledSections } from '@/lib/incallSchema'
import { IncallWideLeft, IncallWideSide, IncallDense } from '@/components/sales/IncallWide'
import ConsultingReportTab from './ConsultingReportTab'
import PatentList from './PatentList'
import OpsMoneyReport from './OpsMoneyReport'
import RefundTab from './RefundTab'
import RecontractBox from './RecontractBox'
import AgentCommandPanel from './AgentCommandPanel'
import SupportMatch from '@/components/ops/SupportMatch'
import { ContractModal } from '@/components/sales/InCallTableView'
import { isNewModel } from '@/lib/payrollV2'
// ── KST Utils ──────────────────────────────────────────────────────────
function nowKST() {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(' ', 'T') + '+09:00'
}
function formatKST(isoStr: string) {
  if (!isoStr) return { date: '', time: '' }
  const d = new Date(isoStr)
  const date = d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit' }).replace('. ', '/').replace('.', '')
  const time = d.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false })
  return { date, time }
}
function fmt(n: number) {
  if (!n) return '-'
  if (n >= 100_000_000) return (n / 100_000_000).toFixed(1) + '억'
  if (n >= 10_000) return Math.round(n / 10_000) + '만'
  return n.toLocaleString()
}
/** 전화번호 하이픈 포맷: 01012345678 → 010-1234-5678 */
function formatPhone(v: string): string {
  if (!v) return ''
  const d = v.replace(/[^0-9]/g, '')
  if (d.length === 11) return `${d.slice(0,3)}-${d.slice(3,7)}-${d.slice(7)}`
  if (d.length === 10) return `${d.slice(0,3)}-${d.slice(3,6)}-${d.slice(6)}`
  return v
}
/** 전화번호 입력 자동 하이픈: 타이핑 중에도 실시간 포맷 */
function autoHyphenPhone(v: string): string {
  const d = v.replace(/[^0-9]/g, '').slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 7) return `${d.slice(0,3)}-${d.slice(3)}`
  return `${d.slice(0,3)}-${d.slice(3,7)}-${d.slice(7)}`
}
/** 숫자에 콤마 포맷 */
function formatComma(v: string | number): string {
  const n = typeof v === 'number' ? v : parseInt(String(v).replace(/[^0-9]/g, ''), 10)
  if (isNaN(n) || n === 0) return ''
  return n.toLocaleString()
}
/** 콤마 제거 후 숫자 파싱 */
function parseComma(v: string): number {
  return parseInt(String(v).replace(/[^0-9]/g, ''), 10) || 0
}

// ── Types ──────────────────────────────────────────────────────────────
export interface OpsCase {
  id: string
  customer_id: string
  ops_user_id: string
  ops_user_name: string
  contract_id?: string
  institution: string
  solution_type: string
  progress_stage: string
  progress_memo: string
  revenue: number
  is_refund?: boolean
  is_completed?: boolean
  timeline?: any[]
  institution_credentials?: Record<string, any>
  details?: Record<string, any>
  updated_at: string
  created_at: string
  customers: {
    name: string
    representative?: string
    phone: string
    company?: string
    loan_history?: string
    call_timeline?: any[]
    details?: Record<string, any>
  }
}

interface Props {
  userId: string
  userName: string
}

// ── Pipeline stages ────────────────────────────────────────────────────
const PIPELINE_STAGES = [
  { key: '서류받는중', label: '서류받는중', color: 'bg-gray-500',    light: 'bg-gray-50 border-gray-200' },
  { key: '접수전',     label: '접수전',     color: 'bg-sky-500',     light: 'bg-sky-50 border-sky-200' },
  { key: '신청완료',   label: '신청완료',   color: 'bg-blue-500',    light: 'bg-blue-50 border-blue-200' },
  { key: '반려보정',   label: '반려보정',   color: 'bg-orange-500',  light: 'bg-orange-50 border-orange-200' },
  { key: '실사대기',   label: '실사대기',   color: 'bg-amber-500',   light: 'bg-amber-50 border-amber-200' },
  { key: '실사완료',   label: '실사완료',   color: 'bg-yellow-500',  light: 'bg-yellow-50 border-yellow-200' },
  { key: '승인대기',   label: '승인대기',   color: 'bg-violet-500',  light: 'bg-violet-50 border-violet-200' },
  { key: '승인',       label: '승인',       color: 'bg-emerald-500', light: 'bg-emerald-50 border-emerald-200' },
  { key: '부결',       label: '부결',       color: 'bg-red-500',     light: 'bg-red-50 border-red-200' },
  { key: '입금전',     label: '입금전',     color: 'bg-teal-500',    light: 'bg-teal-50 border-teal-200' },
  { key: '홀딩',       label: '홀딩',       color: 'bg-slate-400',   light: 'bg-slate-50 border-slate-200' },
  { key: '검토중',     label: '검토중',     color: 'bg-gray-400',    light: 'bg-gray-50 border-gray-200' },
  { key: '접수',       label: '접수',       color: 'bg-sky-400',     light: 'bg-sky-50 border-sky-200' },
  { key: '진행중',     label: '진행중',     color: 'bg-blue-400',    light: 'bg-blue-50 border-blue-200' },
  { key: '환불예정',   label: '환불예정',   color: 'bg-rose-400',    light: 'bg-rose-50 border-rose-200' },
  { key: '종료예정',   label: '종료예정',   color: 'bg-orange-400',  light: 'bg-orange-50 border-orange-200' },
]

// 전체 진행단계 (간소화 — 상세 단계는 직접/간접자금 내부에서 관리)
const OVERALL_STAGES = [
  { key: '서류받는중', label: '서류받는중', color: 'bg-gray-500'    },
  { key: '진행중',     label: '진행중',     color: 'bg-blue-500'    },
  { key: '홀딩',       label: '홀딩',       color: 'bg-slate-400'   },
  { key: 'absorbed',   label: '흡수완료',   color: 'bg-emerald-500' },
  { key: 'completed',  label: '완료',       color: 'bg-emerald-700' },
]

const STAGE_COLOR: Record<string, string> = Object.fromEntries(
  [...PIPELINE_STAGES, ...OVERALL_STAGES].map(s => [s.key, s.color])
)

const ACTIVE_STAGE_KEYS = new Set([
  '서류받는중','접수전','신청완료','반려보정','실사대기','실사완료',
  '승인대기','승인','부결','입금전','홀딩','검토중','접수','진행중',
  '환불예정','종료예정',
  'assigned','absorbed','doc_collect','reviewing','approved','executing','rejected',
])
const REFUND_STAGE_KEYS    = new Set(['환불','refunded'])
const COMPLETED_STAGE_KEYS = new Set(['종료','완료','completed'])
const PENDING_REFUND_KEYS  = new Set(['환불예정'])
const PENDING_DONE_KEYS    = new Set(['종료예정'])
const NEWDB_STAGE_KEYS     = new Set(['new_db'])

// 계약일로부터 12개월 초과 여부 판정 (종료/환불 제외한 활성 케이스에 적용)
function isContractExpired(c: any): boolean {
  const contractDate = c.customers?.details?.contract_date || c.details?.contract_date || c.details?.puto_contract_date
  if (!contractDate) return false
  const expiry = new Date(contractDate)
  expiry.setFullYear(expiry.getFullYear() + 1)
  return expiry < new Date()
}

// ── 기관 목록 ──────────────────────────────────────────────────────────
export const INST_DIRECT_DEF   = ['중진공','소진공(혁신)','소진공(신취)','소진공(재도전)','소진공(일시적경영애로)','서민금융(미소)']
export const INST_INDIRECT_DEF = ['기보','신보','재단','안심통장']
let INST_DIRECT   = [...INST_DIRECT_DEF]
let INST_INDIRECT = [...INST_INDIRECT_DEF]
let INDIRECT_SET  = new Set(INST_INDIRECT_DEF)
let ALL_INST_ORDER = [...INST_DIRECT_DEF, ...INST_INDIRECT_DEF]
export function updateInstLists(direct: string[], indirect: string[]) {
  INST_DIRECT   = direct
  INST_INDIRECT = indirect
  INDIRECT_SET  = new Set(indirect)
  ALL_INST_ORDER = [...direct, ...indirect]
}

// ── 기관명 축약 ────────────────────────────────────────────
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

const INDIRECT_SCRIPT_TEMPLATE = (company: string, name: string, inst: string, visitDate: string, visitTime: string) =>
`안녕하세요, ${company} ${name} 대표님. 헌드레드컨설팅입니다.
${inst} 보증서 심사를 위해 고객님이 직접 방문하셔야 합니다.

■ 방문 일정: ${visitDate || '(날짜 미정)'} ${visitTime || ''}
■ 방문 기관: ${inst}
■ 지참 서류: 사업자등록증, 신분증, 법인등기부등본(해당 시)

방문 전 미리 연락 주시면 감사하겠습니다.`

const CRED_TYPES = [
  { key: 'cert_personal', label: '공동인증서 개인PW', hasId: false, hasPw: true,  hasPw2: false },
  { key: 'corp_pw',       label: '법인PW',           hasId: false, hasPw: true,  hasPw2: false },
  { key: 'jinjin',        label: '중진공',            hasId: true,  hasPw: true,  hasPw2: false },
  { key: 'sojin',         label: '소진공',            hasId: true,  hasPw: true,  hasPw2: false },
  { key: 'sojin_edu',     label: '소진공지식배움터',   hasId: true,  hasPw: true,  hasPw2: false },
  { key: 'kibo',          label: '기보',              hasId: true,  hasPw: true,  hasPw2: false },
  { key: 'sinbo',         label: '신보',              hasId: true,  hasPw: true,  hasPw2: false },
  { key: 'creditforyou',  label: '크래딧포유',        hasId: true,  hasPw: true,  hasPw2: false },
  { key: 'ipin',          label: '아이핀',            hasId: true,  hasPw: true,  hasPw2: true  },
]

const inp = 'w-full border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-violet-400/50 bg-white'
const lbl = 'text-[10px] text-gray-400 mb-0.5 block font-medium'

// ── 혁신성장촉진자금 드롭다운 ──────────────────────────────────────────
const INNOVATION_GROUPS = [
  { group: '혁신형', color: 'bg-violet-100 text-violet-800 border-violet-300', options: ['매출신장', '수출', '직접대출 성실상환'] },
  { group: '일반형', color: 'bg-sky-100 text-sky-800 border-sky-300', options: ['3D', 'AI', '키오스크', '디지털오더', '무인판매기', '로봇', '디지털메뉴', '전자칠판', '고객관리S/W', '매출관리S/W', '재고관리S/W', '통합관리시스템', '온라인예약관리', '육가공공정시스템'] },
]
function InnovationSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = value ? value.split(',').map(v => v.trim()).filter(Boolean) : []
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h)
  }, [open])
  function toggle(opt: string) { const next = selected.includes(opt) ? selected.filter(s => s !== opt) : [...selected, opt]; onChange(next.join(', ')) }
  return (
    <div ref={ref}>
      <button type="button" onClick={() => setOpen(v => !v)}
        className="w-full text-left bg-white border border-gray-200 rounded-lg px-2 py-1 text-xs min-h-[28px] flex flex-wrap gap-1 items-center">
        {selected.length > 0 ? selected.map(s => <span key={s} className="bg-violet-100 text-violet-800 px-1.5 py-0.5 rounded text-[10px] font-semibold">{s}</span>)
          : <span className="text-gray-300 text-[10px]">클릭하여 선택</span>}
        <span className="ml-auto text-gray-300 text-[10px]">▾</span>
      </button>
      {open && (
        <div className="mt-1.5 bg-white rounded-xl border border-gray-200 p-3 w-full max-h-72 overflow-y-auto">
          {INNOVATION_GROUPS.map(({ group, color, options }) => (
            <div key={group} className="mb-3 last:mb-0">
              <p className="text-[10px] font-bold text-gray-500 mb-1.5">{group}</p>
              <div className="flex flex-wrap gap-1.5">
                {options.map(opt => (
                  <button key={opt} type="button" onClick={() => toggle(opt)}
                    className={`px-2 py-1 rounded-full text-[10px] font-semibold border transition-colors ${selected.includes(opt) ? color : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'}`}>{opt}</button>
                ))}
              </div>
            </div>
          ))}
          {selected.length > 0 && <button type="button" onClick={() => onChange('')} className="mt-2 text-[10px] text-red-400 hover:text-red-600 w-full text-right">전체 해제</button>}
        </div>
      )}
    </div>
  )
}

// 인콜일지 결과 배지 옵션 (영업팀과 동일)
const INCALL_CALL_RESULTS = [
  { key: '원콜클로징', color: 'bg-emerald-500 text-white' },
  { key: '심사요청',   color: 'bg-violet-500 text-white' },
  { key: '고민중',     color: 'bg-orange-400 text-white' },
  { key: '클로징대기', color: 'bg-blue-500 text-white' },
  { key: '부재',       color: 'bg-slate-400 text-white' },
  { key: '대기',       color: 'bg-yellow-400 text-gray-800' },
  { key: '거절',       color: 'bg-red-500 text-white' },
  { key: '자체거절',   color: 'bg-gray-400 text-white' },
  { key: '',           color: 'bg-gray-100 text-gray-400' },
]
const INCALL_CLOSING_RESULTS = [
  { key: '결정업체',   color: 'bg-emerald-500 text-white' },
  { key: '고민중',     color: 'bg-orange-400 text-white' },
  { key: '부재',       color: 'bg-slate-400 text-white' },
  { key: '재통화',     color: 'bg-sky-400 text-white' },
  { key: '거절',       color: 'bg-red-500 text-white' },
  { key: '자체거절',   color: 'bg-gray-400 text-white' },
  { key: '',           color: 'bg-gray-100 text-gray-400' },
]

// ── Tab types ──────────────────────────────────────────────────────────
type OpsTab = 'dashboard' | 'active' | 'expired' | 'refund' | 'completed' | 'newdb' | 'ops_contract' | 'balance' | 'report' | 'revenue' | 'schedule' | 'profile'

const opsTabs: { key: OpsTab; label: string }[] = [
  { key: 'dashboard',    label: '대시보드' },
  { key: 'active',       label: '진행중업체' },
  { key: 'newdb',        label: '신규DB' },
  { key: 'ops_contract', label: '관리팀계약' },
  { key: 'balance',      label: '잔금 관리' },
  { key: 'report',       label: '관리팀보고' },
  { key: 'revenue',      label: '매출 현황' },
  { key: 'schedule',     label: '일정' },
  { key: 'profile',      label: '사원정보' },
]
// 계약기간만료·환불·종료는 메인 탭과 분리한 '보관함'
const archiveTabs: { key: OpsTab; label: string }[] = [
  { key: 'expired',   label: '계약기간만료' },
  { key: 'refund',    label: '환불' },
  { key: 'completed', label: '종료' },
]

// ── 인증사업 (연구소/벤처/무상지원금) — 정책자금 이후 추가로 진행하는 사업 ───────────
export const CERT_PROGRAMS = ['연구소/연구개발전담부서', '벤처(혁신)', '벤처(투자)', '무상지원금'] as const
export const CERT_SHORT: Record<string, string> = {
  '연구소/연구개발전담부서': '연구소', '벤처(혁신)': '벤처혁신', '벤처(투자)': '벤처투자', '무상지원금': '무상지원',
}
export const CERT_GROUP = '인증사업 진행중'
export const CERT_STATUSES = ['상담중', '진행중', '심사중', '실사완료', '지급 전', '지급완료'] as const
export const CERT_STATUS_SHORT: Record<string, string> = {
  '상담중': '상담', '진행중': '진행', '심사중': '심사', '실사완료': '실사', '지급 전': '지급전', '지급완료': '완료',
}
export const CERT_STATUS_COLOR: Record<string, string> = {
  '상담중': 'bg-gray-100 text-gray-600 border-gray-300',
  '진행중': 'bg-sky-100 text-sky-700 border-sky-300',
  '심사중': 'bg-violet-100 text-violet-700 border-violet-300',
  '실사완료': 'bg-amber-100 text-amber-700 border-amber-300',
  '지급 전': 'bg-orange-100 text-orange-700 border-orange-300',
  '지급완료': 'bg-emerald-100 text-emerald-700 border-emerald-300',
}
// 선택된 인증사업의 진행 상태 (미지정이면 상담중)
export function certStatus(c: { details?: any }, program: string): string {
  return c?.details?.cert_status?.[program] || '상담중'
}
export function certLabel(c: { details?: any }, program: string): string {
  return `${CERT_SHORT[program] || program}(${CERT_STATUS_SHORT[certStatus(c, program)] || certStatus(c, program)})`
}
export function certOf(c: { details?: any }): string[] {
  const v = c?.details?.cert_programs
  return Array.isArray(v) ? v.filter(Boolean) : []
}

// ── Detail Tab Types: 진행현황 우선, 타임라인 진행현황 하단에 통합 ──────────
const DETAIL_TABS = ['진행현황', '인콜일지', '추천 특허', '기관ID/PW', '입금/계약', '환불·정산', '여신구분', '고객서류', '주황이 지시', '지원사업'] as const
type DetailTab = typeof DETAIL_TABS[number]
// 탭이 두 줄로 흩어지지 않게 큰 분류 4개 + 그 안의 작은 탭으로 보여 준다
const TAB_GROUPS: { name: string; tabs: DetailTab[] }[] = [
  { name: '진행', tabs: ['진행현황'] },
  { name: '업체 정보', tabs: ['인콜일지', '추천 특허', '여신구분', '기관ID/PW'] },
  { name: '계약 · 정산', tabs: ['입금/계약', '환불·정산'] },
  { name: '서류 · 주황이', tabs: ['고객서류', '주황이 지시', '지원사업'] },
]

// ──────────────────────────────────────────────────────────────────────
// TimelineSection
// ──────────────────────────────────────────────────────────────────────
function TimelineSection({ initialTimeline, onSchedule, userName, salesTimeline, salesMemos }: {
  initialTimeline: any[]
  onSchedule: (patch: Record<string, any>) => void
  userName?: string
  salesTimeline?: any[]                                   // 영업팀 인콜카드 타임라인 (실시간)
  salesMemos?: { label: string; content: string; at?: string; user?: string }[]   // 통화메모 · 전달내용
}) {
  const [tl, setTl] = useState<any[]>(initialTimeline || [])
  const [text, setText] = useState('')

  function add() {
    if (!text.trim()) return
    const entry = { user: userName || '자금팀', content: text.trim(), created_at: nowKST() }
    const updated = [...tl, entry]
    setTl(updated)
    onSchedule({ timeline: updated })
    setText('')
  }

  // 저장된 기록 + 영업팀 기록(읽기 전용)을 시간순으로 합친다.
  // 자금팀으로 넘길 때 복사해 둔 영업팀 기록은 실시간 기록으로 대신 보여 중복을 막는다.
  const liveSales = (salesTimeline || []).length > 0
  const items: { entry: any; idx: number; ro?: string }[] = [
    ...tl.map((entry, idx) => ({ entry, idx })).filter(x => !(liveSales && x.entry.source === 'sales')),
    ...(salesTimeline || []).map(e => ({ entry: { ...e, source: 'sales' }, idx: -1, ro: '' })),
    ...(salesMemos || []).filter(m => m.content?.trim()).map(m => ({ entry: { user: m.user || '영업팀', content: m.content, created_at: m.at || '', source: 'sales' }, idx: -1, ro: m.label })),
  ]
  const tOf = (e: any) => { const t = new Date(e.created_at || e.date || '').getTime(); return isNaN(t) ? 0 : t }
  const sorted = items.map((x, i) => ({ ...x, i })).sort((a, b) => tOf(a.entry) - tOf(b.entry) || a.i - b.i)

  return (
    <div className="space-y-2">
      <div className="flex gap-1">
        <input value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && add()}
          placeholder="타임라인 내용 입력..."
          className="flex-1 border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-violet-400/50" />
        <button onClick={add} className="text-xs bg-violet-500 text-white px-2 py-1 rounded hover:bg-violet-600">추가</button>
      </div>
      {sorted.length === 0 ? (
        <p className="text-[10px] text-gray-300 text-center py-1">타임라인이 없습니다</p>
      ) : (
        <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
          {[...sorted].reverse().map((it, i: number) => {
            const entry = it.entry
            const realIdx = it.idx
            const isSales = entry.source === 'sales'
            const isAuto  = entry.user === '자동기록'
            const kst = formatKST(entry.created_at || entry.date || '')
            const user = entry.user || entry.author || ''
            const content = entry.content || entry.text || ''
            const bg      = isSales ? 'bg-violet-50'   : isAuto ? 'bg-violet-50/60' : 'bg-gray-50'
            const avatarBg = isSales ? 'bg-violet-400'  : isAuto ? 'bg-violet-300'   : 'bg-[#1B2A45]'
            const nameColor = isSales ? 'text-violet-600' : isAuto ? 'text-violet-400' : 'text-[#1B2A45]'
            const avatarLabel = isSales ? '영' : (user ? user.slice(-2) : '관')
            return (
              <div key={i} className={`flex gap-2 items-start rounded-lg px-2 py-1.5 ${bg} group`}>
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold text-white shrink-0 ${avatarBg}`}>
                  {avatarLabel}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className={`text-[10px] font-semibold ${nameColor}`}>{user || '—'}</span>
                    {isSales && <span className="text-[9px] bg-violet-100 text-violet-600 px-1 py-0.5 rounded font-bold">영업팀</span>}
                    {it.ro && <span className="text-[9px] bg-amber-100 text-amber-700 px-1 py-0.5 rounded font-bold">{it.ro}</span>}
                    <span className="text-[10px] text-gray-300">{kst.date} {kst.time}</span>
                  </div>
                  <p className="text-xs text-gray-700 mt-0.5">{content}</p>
                </div>
                {realIdx >= 0 && <button
                  type="button"
                  onClick={() => {
                    const updated = tl.filter((_: any, idx: number) => idx !== realIdx)
                    setTl(updated)
                    onSchedule({ timeline: updated })
                  }}
                  className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-400 transition-all text-xs shrink-0 px-1 py-0.5 rounded hover:bg-red-50"
                  title="삭제"
                >✕</button>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// CreditReportTab — 여신구분 탭
// ──────────────────────────────────────────────────────────────────────
interface DebtItem {
  no: number; type: string; loanType: string; institution: string
  date: string; amountChon: number; amountWan: number; category: string
  isGuarantee: boolean; skipped?: boolean
}
interface CreditReport {
  name: string; reportDate: string; totalDebt: number
  items: DebtItem[]
  summary: Record<string, { totalWan: number; count: number }>
  annualRevenue?: number
  savedAt?: string
  sourcePath?: string; sourceName?: string
}
type CreditDocFile = { path: string; fileName: string; slot: string }

const CATEGORY_COLOR: Record<string, string> = {
  '신용대출': 'bg-blue-50 text-blue-700 border-blue-200',
  '담보대출': 'bg-orange-50 text-orange-700 border-orange-200',
  '정책자금': 'bg-green-50 text-green-700 border-green-200',
  '카드론':   'bg-red-50 text-red-600 border-red-200',
  '현금서비스': 'bg-pink-50 text-pink-700 border-pink-200',
  '기타':     'bg-gray-50 text-gray-600 border-gray-200',
}

function won(n: number) {
  if (!n) return '0원'
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}억원`
  if (n >= 10_000) return `${Math.round(n / 10_000)}만원`
  return n.toLocaleString('ko-KR') + '원'
}

function CreditReportTab({ savedReport, onSaveReport, caseId, pdfs = [] }: {
  savedReport: CreditReport | null
  onSaveReport: (r: CreditReport, file?: { path: string; fileName: string }) => void
  caseId: string
  pdfs?: CreditDocFile[]   // 고객서류 탭에 있는 PDF (채권자변동정보 칸 + 기타 칸)
}) {
  const [report, setReport] = useState<CreditReport | null>(savedReport)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [revenue, setRevenue] = useState<string>(
    savedReport?.annualRevenue ? String(Math.round(savedReport.annualRevenue / 10000)) : ''
  )
  const [filterYear, setFilterYear] = useState<string>('전체')
  const [dragOver, setDragOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const annualRevWan = parseInt(revenue.replace(/[^0-9]/g, ''), 10) * 10_000 || 0
  // 예전에 저장된 결과도 새 기준(은행 대출만 합산, 보증서는 따로 표시)으로 다시 계산한다
  const credit = report ? creditTotals(report.items) : null
  const totalDebt = credit?.totalDebt || 0
  const debtRatio = annualRevWan > 0 ? Math.round((totalDebt / annualRevWan) * 100) : null

  async function handleFile(file: File) {
    setLoading(true)
    setErr('')
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/parse-credit-pdf', { method: 'POST', body: fd })
      const json = await res.json()
      if (json.error) { setErr('파싱 오류: ' + json.error); return }
      // 여기 올린 PDF 도 고객서류(채권자변동정보 칸)에 남겨 주황이도 같은 파일을 본다 — 12/10 대표 지시
      let saved: { path: string; fileName: string } | undefined
      try {
        const u = await fetch('/api/consulting-docs-upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: file.name, caseId, docType: 'credit' }) })
        const uj = await u.json()
        if (u.ok) { const up = await supabase.storage.from('consulting-docs').uploadToSignedUrl(uj.path, uj.token, file); if (!up.error) saved = { path: uj.path, fileName: file.name } }
      } catch { /* 보관 실패해도 분석 값은 저장 */ }
      const newReport: CreditReport = { ...json, annualRevenue: annualRevWan || undefined, savedAt: new Date().toISOString(), ...(saved ? { sourcePath: saved.path, sourceName: saved.fileName } : {}) }
      setReport(newReport)
      onSaveReport(newReport, saved)
    } catch {
      setErr('업로드 실패')
    } finally { setLoading(false) }
  }

  // 고객서류 탭에 들어 있는 PDF 로 풀기
  async function fromDoc(p: CreditDocFile) {
    setLoading(true); setErr('')
    try {
      const r = await fetch('/api/credit-sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p.path, fileName: p.fileName, prev: report, force: true }) })
      const j = await r.json()
      if (!r.ok || !j.report) { setErr(j.error || '이 PDF 에서 채무현황을 읽지 못했습니다'); return }
      setReport(j.report); onSaveReport(j.report)
    } catch { setErr('분석 실패') } finally { setLoading(false) }
  }
  const unread = pdfs.filter(p => p.path !== report?.sourcePath)

  function saveRevenue() {
    if (!report) return
    const updated = { ...report, annualRevenue: annualRevWan }
    setReport(updated)
    onSaveReport(updated)
  }

  const activeItems = report ? report.items.filter(i => !i.skipped) : []
  const years = ['전체', ...Array.from(new Set(activeItems.map(i => i.date.slice(0, 4)))).sort().reverse()]
  const filtered = filterYear === '전체' ? activeItems : activeItems.filter(i => i.date.startsWith(filterYear))

  const categories = ['신용대출', '담보대출', '정책자금', '카드론', '현금서비스', '기타']

  return (
    <div className="space-y-4">
      {/* 업로드 — 클릭 or 드래그앤드롭 */}
      <input ref={fileRef} type="file" accept="application/pdf" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = '' }} />
      <div
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => {
          e.preventDefault(); setDragOver(false)
          const f = e.dataTransfer.files?.[0]
          if (!f) return
          if (f.type !== 'application/pdf') { setErr('PDF 파일만 첨부 가능합니다'); return }
          handleFile(f)
        }}
        onClick={() => !loading && fileRef.current?.click()}
        className={`border-2 border-dashed rounded-xl px-4 py-3 text-center cursor-pointer transition-all select-none
          ${loading ? 'opacity-60 cursor-not-allowed' : ''}
          ${dragOver ? 'border-indigo-400 bg-indigo-50 scale-[1.01]' : 'border-gray-200 hover:border-indigo-300 hover:bg-indigo-50/40'}`}
      >
        {loading ? (
          <p className="text-xs text-indigo-500 font-semibold animate-pulse">분석 중...</p>
        ) : (
          <>
            <p className="text-sm font-bold text-indigo-600">📄 채권자변동정보 PDF 첨부</p>
            <p className="text-[10px] text-gray-400 mt-0.5">클릭해서 파일 선택 · 또는 여기로 끌어다 놓기</p>
          </>
        )}
        {report && !loading && (
          <p className="text-[10px] text-indigo-400 mt-1">
            {report.name && `${report.name} · `}{report.reportDate && `조회일: ${report.reportDate}`}
            <span className="text-gray-300 mx-1">·</span>재첨부 가능
          </p>
        )}
      </div>
      {err && <p className="text-[11px] text-red-500 -mt-2">{err}</p>}
      {report?.sourceName && (
        <p className="text-[11px] text-gray-500 -mt-2">📎 원본 PDF: <b className="text-gray-700">{report.sourceName}</b> <span className="text-gray-400">(고객서류 탭에도 들어 있음)</span></p>
      )}
      {!loading && unread.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 -mt-1 space-y-1">
          <p className="text-[11px] font-bold text-amber-700">고객서류 탭에 있는 PDF {report ? '— 다른 파일로 다시 풀기' : '— 눌러서 여신구분으로 풀기'}</p>
          {unread.map(p => (
            <button key={p.path} type="button" onClick={() => fromDoc(p)} className="block w-full text-left text-[11px] text-amber-800 hover:underline truncate">📄 {p.fileName} <span className="text-amber-500">({p.slot === 'credit' ? '채권자변동정보' : '기타자료'})</span></button>
          ))}
        </div>
      )}

      {report && (
        <>
          {/* 매출 입력 + 부채비율 */}
          <div className="bg-gray-50 rounded-xl p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500 shrink-0">연간 매출</span>
              <div className="flex items-center gap-1 flex-1">
                <input
                  type="text" inputMode="numeric"
                  value={revenue}
                  onChange={e => setRevenue(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="만원 단위 입력"
                  className="w-32 text-right text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                />
                <span className="text-xs text-gray-400">만원</span>
                <button type="button" onClick={saveRevenue}
                  className="text-[10px] bg-indigo-100 hover:bg-indigo-200 text-indigo-700 px-2 py-1 rounded font-semibold transition-colors">
                  저장
                </button>
              </div>
            </div>
            <div className="flex gap-3 flex-wrap">
              <div className="text-xs">
                <span className="text-gray-400">총 기대출: </span>
                <span className="font-bold text-gray-700">{won(totalDebt)}</span>
              </div>
              {debtRatio !== null && (
                <div className="text-xs">
                  <span className="text-gray-400">부채비율: </span>
                  <span className={`font-bold ${debtRatio >= 700 ? 'text-red-600' : debtRatio >= 400 ? 'text-orange-500' : 'text-emerald-600'}`}>
                    {debtRatio.toLocaleString()}%
                    {debtRatio >= 700 && ' ⚠️ 700% 초과'}
                  </span>
                </div>
              )}
              {annualRevWan > 0 && totalDebt > annualRevWan && (
                <div className="text-xs">
                  <span className="font-bold text-red-600">⚠️ 매출 초과차입</span>
                  <span className="text-gray-400 ml-1">(매출 대비 {Math.round(totalDebt / annualRevWan * 100)}%)</span>
                </div>
              )}
            </div>
          </div>

          {/* 카테고리 요약 */}
          <div className="grid grid-cols-3 gap-2">
            {categories.map(cat => {
              const s = credit?.summary[cat]
              if (!s) return null
              return (
                <div key={cat} className={`rounded-lg border p-2 ${CATEGORY_COLOR[cat] || 'bg-gray-50 text-gray-600 border-gray-200'}`}>
                  <p className="text-[10px] font-bold">{cat}</p>
                  <p className="text-xs font-semibold mt-0.5">{won(s.totalWan)}</p>
                  <p className="text-[9px] opacity-70">{s.count}건</p>
                </div>
              )
            })}
          </div>

          {/* 연도 필터 */}
          <div className="flex gap-1 flex-wrap">
            {years.map(y => (
              <button key={y} type="button"
                onClick={() => setFilterYear(y)}
                className={`text-[10px] px-2 py-0.5 rounded font-medium border transition-colors ${
                  filterYear === y ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-500 border-gray-200 hover:border-indigo-400'
                }`}>{y}</button>
            ))}
          </div>

          {/* 상세 목록 */}
          <div className="space-y-1">
            {filtered.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2 text-[11px] py-1.5 border-b border-gray-50 last:border-0">
                <span className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold border ${CATEGORY_COLOR[item.category] || 'bg-gray-50 text-gray-600 border-gray-200'}`}>
                  {item.category}
                </span>
                <div className="flex-1 min-w-0">
                  <span className="text-gray-700 font-medium truncate block">{item.institution}</span>
                  <span className="text-gray-400 text-[9px]">{item.loanType} · {item.date}</span>
                  {(item as any).pairNote && <span className="text-indigo-600 text-[9px] font-semibold block">{(item as any).pairNote}</span>}
                </div>
                <span className={`shrink-0 font-semibold ${(item as any).skipped ? 'text-gray-300 line-through' : 'text-gray-700'}`}>{won(item.amountWan)}</span>
              </div>
            ))}
            {filtered.length === 0 && (
              <p className="text-xs text-gray-400 text-center py-4">데이터 없음</p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// OpsDetailPanel (타임라인 기본, 고객정보 탭 제거)
// ──────────────────────────────────────────────────────────────────────
// 관리팀 직접 인증 업셀링 — 영업이 가져갔어야 할 20%를 이 담당자가 받는다 (관리실장은 총매출 5%가 따로 붙어 합 25%)
function CertUpsellOps({ customerId, opsName, initial }: { customerId: string; opsName: string; initial: any[] }) {
  const [list, setList] = useState<any[]>(initial)
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10))
  const [busy, setBusy] = useState(false)
  async function save(next: any[]) {
    setBusy(true)
    try {
      const res = await fetch('/api/customers/' + customerId, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ details: { cert_upsells: next } }) })
      if (!res.ok) { alert('저장 실패'); return false }
      setList(next); return true
    } finally { setBusy(false) }
  }
  return (
    <div className="mb-2 rounded-xl border border-teal-200 bg-teal-50 p-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-teal-700">인증 업셀링 {list.length > 0 && `· ${list.length}건 ${list.reduce((s, u) => s + Number(u.amount || 0), 0).toLocaleString('ko-KR')}원`}</span>
        <button type="button" onClick={() => setOpen(o => !o)} className="text-[11px] bg-teal-600 text-white rounded px-2 py-0.5 font-semibold">{open ? '닫기' : '+ 추가'}</button>
      </div>
      {list.map((u, i) => (
        <div key={i} className="flex items-center justify-between text-[11px] mt-1">
          <span>{u.date} · {u.kind || '인증'} · {Number(u.amount || 0).toLocaleString('ko-KR')}원 · {u.by === 'ops' ? `관리(${u.by_name || ''})` : '영업'}</span>
          <button type="button" disabled={busy} className="text-red-500" onClick={async () => { if (confirm('삭제할까요?')) await save(list.filter((_, k) => k !== i)) }}>삭제</button>
        </div>
      ))}
      {open && (
        <div className="mt-2 space-y-1.5">
          <p className="text-[10px] text-teal-700">관리팀이 직접 받은 인증 건입니다. 영업 인센 20%는 영업이 아니라 입력한 담당자({opsName || '미지정'})에게 갑니다.</p>
          <input value={kind} onChange={e => setKind(e.target.value)} placeholder="인증 종류" className="w-full border rounded px-2 py-1 text-xs" />
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d]/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ','))} placeholder="금액 (VAT 별도, 원)" className="w-full border rounded px-2 py-1 text-xs" />
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full border rounded px-2 py-1 text-xs" />
          <button type="button" disabled={busy} className="w-full bg-teal-600 text-white rounded py-1 text-xs font-semibold" onClick={async () => {
            const amt = Number(amount.replace(/,/g, ''))
            if (!amt) { alert('금액을 입력하세요'); return }
            if (await save([...list, { date, kind: kind.trim() || '인증', amount: amt, by: 'ops', by_name: opsName }])) { setKind(''); setAmount(''); setOpen(false) }
          }}>업셀링 저장</button>
        </div>
      )}
    </div>
  )
}

// 잔금 관리 — 새 계약(1년 관리비 선금·잔금) 카드 안에서: 남은 잔금·기한 확인, 잔금 입금 기록(→ 잔금 매출·관리실장 매출 5% 반영), 요청 기록
const n0 = (v: any) => parseInt(String(v ?? '0').replace(/[^0-9]/g, ''), 10) || 0
const hasBalance = (d: any) => {
  const total = n0(d?.contract_fee)
  if (!d || total <= 0 || d.balance_removed) return false
  if (prepayDeal(d) || (Array.isArray(d.extra_counts) && d.extra_counts.length)) return true
  return total > (n0(d.net_paid) || (d.vat_included ? Math.round(n0(d.payment_amount) / 1.1) : n0(d.payment_amount)))
}
function BalanceOps({ customerId, details }: { customerId: string; details: Record<string, any> }) {
  const [d, setD] = useState<Record<string, any>>(details || {})
  const [amt, setAmt] = useState('')
  const [vat, setVat] = useState(false)
  const [date, setDate] = useState(() => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const total = n0(d.contract_fee)
  const extras: any[] = Array.isArray(d.extra_counts) ? d.extra_counts : []
  const paidExtra = Math.round(extras.reduce((s, e) => s + (parseFloat(String(e?.amount ?? 0).replace(/[^0-9.-]/g, '')) || 0), 0))
  const prepaid = n0(d.net_paid) || (d.vat_included ? Math.round(n0(d.payment_amount) / 1.1) : n0(d.payment_amount))
  const remaining = Math.max(0, total - prepaid - paidExtra)
  const done = remaining <= 0 || d.balance_done === true
  const setup = String(d.setup_done_date || d.contract_date || '').slice(0, 10)
  const due = String(d.balance_due_date || (setup && prepayDeal(d) ? new Date(Date.parse(setup + 'T00:00:00Z') + 90 * 86400000).toISOString().slice(0, 10) : '')).slice(0, 10)
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  const dday = due ? Math.round((Date.parse(due + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000) : null
  const won = (v: number) => Math.round(v).toLocaleString('ko-KR') + '원'
  async function act(body: Record<string, any>, local: (cur: Record<string, any>) => Record<string, any>) {
    setBusy(true)
    try {
      const r = await fetch('/api/balances', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: customerId, ...body }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { alert(j.error || '저장 실패'); return false }
      setD(cur => local(cur)); return true
    } finally { setBusy(false) }
  }
  const reqs: any[] = Array.isArray(d.balance_requests) ? d.balance_requests : []
  return (
    <div className={`mb-2 rounded-xl border p-2 ${done ? 'border-emerald-200 bg-emerald-50' : dday != null && dday < 0 ? 'border-rose-300 bg-rose-50' : 'border-amber-200 bg-amber-50'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#1B2A45]">💰 잔금 관리 <span className="font-normal text-gray-400">· {prepayDeal(d) ? '1년 관리비' : '착수금'} {won(total)}</span></span>
        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${done ? 'bg-emerald-600 text-white' : dday != null && dday < 0 ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'}`}>
          {done ? '잔금 완료' : dday == null ? '기한 미정' : dday < 0 ? `기한 ${-dday}일 지남` : `D-${dday}`}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 text-center mt-1.5">
        {([['선금 입금', prepaid], ['잔금 입금', paidExtra], ['남은 잔금', done ? 0 : remaining]] as const).map(([l, v]) => (
          <div key={l} className="bg-white/80 rounded-lg py-1"><p className="text-[9px] text-gray-400">{l}</p><p className={`text-[11px] font-bold tabular-nums ${l === '남은 잔금' && !done ? 'text-rose-600' : 'text-[#1B2A45]'}`}>{won(v)}</p></div>
        ))}
      </div>
      {prepayDeal(d)
        ? <p className="text-[10px] text-gray-500 mt-1">잔금 기한 <b>{due || '-'}</b>(업무 세팅 후 90일){setup ? ` · 세팅일 ${setup}` : ''}</p>
        : <p className="text-[10px] text-gray-500 mt-1">옛 착수금 잔금 — 자금이 나오면 받습니다</p>}
      {extras.length > 0 && <p className="text-[10px] text-emerald-700 mt-0.5">입금 내역: {extras.map(e => `${String(e.date || '').slice(5, 10)} ${won(parseFloat(String(e?.amount ?? 0)) || 0)}`).join(' · ')}</p>}
      {reqs.length > 0 && <p className="text-[10px] text-gray-500 mt-0.5">요청 {reqs.length}회 · 마지막 {String(reqs[reqs.length - 1].date || '').slice(5, 10)}{reqs[reqs.length - 1].note ? ` — ${reqs[reqs.length - 1].note}` : ''}</p>}
      {!done && (
        <div className="mt-2 space-y-1.5 border-t border-black/5 pt-2">
          <p className="text-[10px] font-bold text-emerald-700">잔금 입금 입력 — 입력하면 잔금 매출로 잡히고 관리실장 매출 5%에 반영됩니다</p>
          <div className="flex gap-1.5 items-center">
            <input value={amt} inputMode="numeric" onChange={e => { const v = e.target.value.replace(/[^0-9]/g, ''); setAmt(v ? Number(v).toLocaleString() : '') }} placeholder={`남은 ${remaining.toLocaleString()}`} className="flex-1 min-w-0 border rounded px-2 py-1 text-xs text-right bg-white" />
            <label className="text-[10px] text-gray-500 flex items-center gap-1 shrink-0"><input type="checkbox" checked={vat} onChange={e => setVat(e.target.checked)} />VAT 포함</label>
            <button type="button" onClick={() => { setAmt(remaining.toLocaleString()); setVat(false) }} className="text-[10px] border border-emerald-300 text-emerald-700 rounded px-1.5 py-1 bg-white font-bold">전액</button>
          </div>
          <div className="flex gap-1.5">
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className="border rounded px-2 py-1 text-xs bg-white" />
            <button type="button" disabled={busy} className="flex-1 bg-emerald-600 text-white rounded py-1 text-xs font-bold disabled:opacity-50" onClick={async () => {
              const v = Number(amt.replace(/[^0-9]/g, '')); if (!v) { alert('입금액을 입력하세요'); return }
              const net = vat ? Math.round(v / 1.1) : v
              if (await act({ action: 'payment', amount: v, vatIncluded: vat, date }, cur => ({ ...cur, extra_counts: [...(Array.isArray(cur.extra_counts) ? cur.extra_counts : []), { date, weight: Math.max(0.01, Math.round(net / 100000 * 0.2 * 100) / 100), amount: net, label: '잔금' }] }))) setAmt('')
            }}>잔금 입금 기록</button>
          </div>
          <div className="flex gap-1.5">
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="잔금 요청 메모 (예: 다음 주 입금 약속)" className="flex-1 min-w-0 border rounded px-2 py-1 text-xs bg-white" />
            <button type="button" disabled={busy} className="bg-amber-500 text-white rounded px-2 py-1 text-xs font-bold disabled:opacity-50" onClick={async () => { if (await act({ action: 'request', note }, cur => ({ ...cur, balance_requests: [...(Array.isArray(cur.balance_requests) ? cur.balance_requests : []), { date: today, note, by: '' }] }))) setNote('') }}>📞 요청 기록</button>
          </div>
          <button type="button" disabled={busy} className="text-[10px] text-gray-500 underline" onClick={() => { if (confirm('남은 금액이 있어도 잔금을 다 정산한 것으로 표시합니다. 완납 처리할까요?')) act({ action: 'done' }, cur => ({ ...cur, balance_done: true })) }}>잔금 정산 끝 (완납 처리)</button>
        </div>
      )}
    </div>
  )
}

// 환불완료 처리 — 실제 송금액을 넣으면 그 금액만큼 차감한다 (대표와 조정해 금액이 달라질 수 있음, 2026-12-24)
function RefundAmountBox({ initial, expected, button, onSubmit }: { initial: number; expected: number; button: string; onSubmit: (gross: number) => void }) {
  const [v, setV] = useState(initial > 0 ? initial.toLocaleString('ko-KR') : '')
  return (
    <div className="space-y-1.5">
      {expected > 0 && <p className="text-[11px] text-rose-600">환불·정산 계산액: <b>{expected.toLocaleString('ko-KR')}원</b></p>}
      <label className="block text-[11px] text-rose-700 font-bold">실제 환불 송금액 (부가세 포함)
        <input inputMode="numeric" value={v} placeholder="실제로 보낸 금액"
          onChange={e => { const n = e.target.value.replace(/[^0-9]/g, ''); setV(n ? Number(n).toLocaleString('ko-KR') : '') }}
          className="mt-1 w-full border border-rose-200 rounded-lg px-2.5 py-1.5 text-xs bg-white font-normal text-gray-800" />
      </label>
      <button type="button" onClick={() => { if (!v) { alert('실제 환불 송금액을 입력해 주세요 (돌려준 돈이 없으면 0)'); return } onSubmit(Number(v.replace(/,/g, ''))) }}
        className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors">
        {button}
      </button>
    </div>
  )
}

export function OpsDetailPanel({ c, onSave, userRole, userName }: { c: OpsCase; onSave: (id: string, patch: Record<string, any>) => void; userRole?: string; userName?: string }) {
  const [local, setLocal] = useState<OpsCase>({ ...c })
  const [activeDetailTab, setActiveDetailTab] = useState<DetailTab>('진행현황')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 저장 대기 중인 변경분 — 여러 번 눌러도 서로 덮어쓰지 않도록 모아서 보낸다 (창을 닫아도 마저 저장)
  const pendingRef = useRef<Record<string, any>>({})
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const idRef = useRef(c.id)
  idRef.current = c.id
  function mergePending(patch: Record<string, any>) {
    const cur = pendingRef.current
    pendingRef.current = { ...cur, ...patch, ...(cur.details || patch.details ? { details: { ...(cur.details || {}), ...(patch.details || {}) } } : {}) }
  }
  function flushPending() {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    const p = pendingRef.current
    if (Object.keys(p).length === 0) return
    pendingRef.current = {}
    onSaveRef.current(idRef.current, p)
  }
  // 직접 저장하는 곳(즉시 저장)도 대기 중인 변경분을 함께 보낸다
  function savePatch(patch: Record<string, any>) { mergePending(patch); flushPending() }
  useEffect(() => () => { flushPending() }, [])
  // pwVisible 제거됨 — 기관ID/PW 필드는 항상 평문 표시
  const [salesLogOpen, setSalesLogOpen] = useState(false)
  // 인콜일지 수정모드
  const [incallEditing, setIncallEditing] = useState(false)
  // 1차 입금 저장 상태
  const [feeSaving, setFeeSaving] = useState(false)
  const [feeSaved,  setFeeSaved]  = useState(false)
  // 매출 귀속 담당자 선택용 ops + ceo 목록
  const [revenueOwnerOptions, setRevenueOwnerOptions] = useState<string[]>([])
  useEffect(() => {
    fetch('/api/users?role=ops')
      .then(r => r.json())
      .then(data => {
        const names: string[] = (data.users || []).map((u: any) => u.name)
        // CEO 백승협 포함 (중복 제거)
        if (!names.includes('백승협')) names.unshift('백승협')
        setRevenueOwnerOptions(names)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const next = { ...c }
    // 영업팀 인계 정보 자동 주입
    // sci: ops_cases.details.sales_customer_info
    // cd : customers 테이블 live 데이터 (normalize() 에서 병합된 mergedDetails)
    const sci = (c.details as any)?.sales_customer_info
    const cd  = (c as any).customers?.details || {}
    const d   = { ...(c.details || {}) } as Record<string, any>

    function fill(key: string, ...srcs: (string | undefined)[]) {
      if (d[key]) return   // 이미 ops가 입력한 값이 있으면 덮어쓰지 않음
      for (const src of srcs) {
        if (src) { d[key] = src; return }
      }
    }

    fill('contract_amount_vat', sci?.contract_fee,    cd.contract_fee)
    fill('deposit_amount_vat',  sci?.payment_amount,  cd.payment_amount)
    fill('unpaid_amount',       sci?.unpaid_amount,   cd.unpaid_amount)
    fill('commission_rate',     sci?.commission_rate, cd.commission_rate)
    // 세금계산서: 영업팀 계약 시 vat_included 여부로 자동 설정 (발급/미발급)
    const vatIncluded = sci?.vat_included ?? cd.vat_included
    const taxInvoiceFallback = vatIncluded === true ? '발급' : vatIncluded === false ? '미발급' : undefined
    fill('tax_invoice', sci?.tax_invoice, cd.tax_invoice, taxInvoiceFallback)

    next.details = d
    setLocal(next)
  }, [c.id])

  function field<K extends keyof OpsCase>(key: K, val: OpsCase[K]) {
    const next = { ...local, [key]: val }
    setLocal(next)
    schedule({ [key]: val })
  }
  function detailField(key: string, val: any) {
    const next = { ...local, details: { ...(local.details || {}), [key]: val } }
    setLocal(next)
    schedule({ details: { ...(local.details || {}), [key]: val } })
  }
  // 즉시 저장 (배지 등 상위 컴포넌트 상태도 즉시 반영, 기존 schedule 타이머 취소)
  function immediateDetailFields(patch: Record<string, any>) {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    const merged = { ...(local.details || {}), ...patch }
    setLocal(prev => ({ ...prev, details: merged }))
    savePatch({ details: merged })
  }
  // 여러 detail 필드를 한 번에 업데이트 (두 번 호출 시 덮어씌움 방지)
  function detailFields(patch: Record<string, any>) {
    const merged = { ...(local.details || {}), ...patch }
    setLocal(prev => ({ ...prev, details: merged }))
    schedule({ details: merged })
  }
  function toggleDetail(key: string) {
    const nv = !local.details?.[key]
    const next = { ...local, details: { ...(local.details || {}), [key]: nv } }
    setLocal(next)
    schedule({ details: { ...(local.details || {}), [key]: nv } }, true)
  }
  function toggleInstitution(inst: string) {
    const current = (local.institution || '').split(',').map((s: string) => s.trim()).filter(Boolean)
    const next = current.includes(inst) ? current.filter((s: string) => s !== inst) : [...current, inst]
    const val = next.join(', ')
    setLocal(prev => ({ ...prev, institution: val }))
    schedule({ institution: val }, true)
  }
  async function handleDirectVisitDate(val: string) {
    detailField('direct_visit_date', val)
    if (!val) return
    const directInsts = (local.institution || '').split(',').map((s: string) => s.trim()).filter(i => i && !INDIRECT_SET.has(i))
    try {
      await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `[직접방문] ${c.customers?.details?.company || c.customers?.name} — ${directInsts.join(', ') || '기관미정'}`,
          start_date: val, end_date: val,
          start_time: local.details?.direct_visit_time || null,
          description: `${c.customers?.name} / ${c.customers?.phone}\n기관: ${directInsts.join(', ')}`,
          color: 'blue', is_allday: !local.details?.direct_visit_time,
        }),
      })
    } catch {}
  }
  async function handleIndirectVisitDate(val: string) {
    detailField('indirect_visit_date', val)
    if (!val) return
    const indirectInsts = (local.institution || '').split(',').map((s: string) => s.trim()).filter(i => i && INDIRECT_SET.has(i))
    try {
      await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `[간접방문] ${c.customers?.details?.company || c.customers?.name} — ${indirectInsts.join(', ') || '기관미정'}`,
          start_date: val, end_date: val,
          start_time: local.details?.indirect_visit_time || null,
          description: `${c.customers?.name} / ${c.customers?.phone}\n기관: ${indirectInsts.join(', ')}`,
          color: 'violet', is_allday: !local.details?.indirect_visit_time,
        }),
      })
    } catch {}
  }
  // 인콜일지 필드 저장 (details.incall_journal 에 저장)
  function incallField(key: string, val: any) {
    const ij = local.details?.incall_journal || {}
    detailField('incall_journal', { ...ij, [key]: val })
  }
  function handleStageChange(nextStage: string) {
    // 관리팀 직원은 환불/종료를 직접 선택 불가 → 예정 단계로 자동 전환
    if (userRole !== 'ceo') {
      if (nextStage === '환불') nextStage = '환불예정'
      if (nextStage === '종료') nextStage = '종료예정'
    }
    const prevStage = local.progress_stage
    const autoEntry = { user: '자동기록', content: `단계 변경: ${prevStage} → ${nextStage}`, created_at: nowKST() }
    const updatedTimeline = [...(local.timeline || []), autoEntry]

    setLocal(prev => ({
      ...prev,
      progress_stage: nextStage,
      timeline: updatedTimeline,
    }))
    schedule({
      progress_stage: nextStage,
      timeline: updatedTimeline,
    }, true)
  }
  function handleCeoApprove() {
    const targetStage = local.progress_stage === '환불예정' ? '환불' : '종료'
    handleStageChange(targetStage)
  }
  function handleCeoReject() {
    handleStageChange('서류받는중')
  }

  async function handleRefundComplete(paidGross: number) {
    const company    = d.company || c.customers?.details?.company || c.customers?.name || '—'
    const cd         = (c.customers?.details || {}) as Record<string, any>
    const num        = (v: any) => parseFloat(String(v || '0').replace(/[^0-9.]/g, '')) || 0
    const month      = d.refund_completed_at || new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 7)
    const salesUser  = d.refund_sales_user || d.sales_user_name || cd.sales_user_name || ''
    const payAmt     = num(cd.payment_amount || d.payment_amount)
    const vatInc     = cd.vat_included
    const contractW  = contractWeight(payAmt, vatInc)  // 계약 당시 가중치
    // 받은 금액(부가세 제외) = 선금 + 잔금
    const extras     = (Array.isArray(cd.extra_counts) ? cd.extra_counts : []).reduce((s: number, e: any) => s + num(e?.amount), 0)
    const received   = (num(cd.net_paid) || (vatInc === false ? payAmt : Math.round(payAmt / 1.1))) + extras
    // 차감은 실제 송금액 기준 — 영업·관리 공통 (2026-12-24 대표 지시)
    let supply       = vatInc === false ? paidGross : Math.round(paidGross / 1.1)
    if (received > 0) supply = Math.min(supply, received)
    const full       = received <= 0 || supply >= received - 10
    const weight     = supply <= 0 ? 0 : full || received <= 0 ? contractW : Math.max(0.01, Math.round(contractW * supply / received * 100) / 100)
    const contractMonth = (cd.contract_date || c.created_at || '').slice(0, 7)
    const isSameMonth = contractMonth === month
    // 같은 달에 일부만 돌려주면 계약 매출은 남기고 돌려준 만큼만 뺀다
    const keep       = isSameMonth && !full
    const deduct     = (keep || !isSameMonth) && !!salesUser && supply > 0

    const ok = window.confirm(
      `[환불완료 처리]\n\n업체: ${company}\n실제 송금액: ${paidGross.toLocaleString('ko-KR')}원 (부가세 제외 ${supply.toLocaleString('ko-KR')}원)\n받은 금액(부가세 제외): ${received.toLocaleString('ko-KR')}원\n원계약 월: ${contractMonth || '미상'}\n\n` +
      (keep ? `같은 달 일부 환불 — 남은 ${(received - supply).toLocaleString('ko-KR')}원은 매출로 남습니다.` : isSameMonth ? (supply > 0 ? '같은 달 전액 환불 — 이 계약은 매출에서 빠집니다.' : '돌려준 돈 없음') : `${month} 매출에서 ${supply.toLocaleString('ko-KR')}원 차감합니다.`) +
      `\n\n처리하시겠습니까?`
    )
    if (!ok) return

    const patch = {
      progress_stage: 'refunded',
      details: {
        ...(local.details || {}),
        refund_completed: true,
        refund_completed_at: month,
        refund_paid_amount: paidGross,
        refund_deduction_count: weight,
        refund_deduction_amount: supply,
        refund_ops_user: d.refund_ops_user || c.ops_user_name || userName || '',
        refund_sales_user: salesUser,
        refund_contract_month: contractMonth,
        refund_is_same_month: isSameMonth,
      },
    }

    try {
      const res = await fetch(`/api/ops-cases/${c.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      if (!res.ok) { alert('저장 실패'); return }

      if (c.customer_id) {
        // 돌려준 돈이 없거나 같은 달 일부 환불이면 계약 상태 유지
        const res2 = await fetch(`/api/customers/${c.customer_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: keep || supply <= 0 ? 'contracted' : 'refunded',
            details: {
              refund_deduction_month: deduct ? month : '',
              refund_deduction_weight: deduct ? weight : 0,
              refund_deduction_amount: deduct ? supply : 0,
              refund_deduction_sales: deduct ? salesUser : '',
              refund_company: company,
            },
          }),
        })
        if (!res2.ok) { alert('매출 차감 저장에 실패했습니다. 다시 눌러 주세요.'); return }
      }

      setLocal(prev => ({ ...prev, ...patch, details: patch.details }))
      savePatch(patch)
    } catch {
      alert('네트워크 오류')
    }
  }

  async function handleFeeSave() {
    // 진행 중인 자동저장 타이머 취소 (race condition 방지)
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    setFeeSaving(true)
    const nowIso = new Date().toISOString()
    const todayStr = nowKST().slice(0, 10)
    // c.details(서버 최신) 위에 local.details(로컬 편집) 병합
    // → stale한 local 초기값이 서버에 저장된 최신값(예: tax_invoice_completed)을 덮어씌우지 않도록
    const localDetails = local.details || {}
    const serverDetails = c.details || {}
    const baseDetails: Record<string, any> = { ...serverDetails }
    for (const [k, v] of Object.entries(localDetails)) {
      if (v !== null && v !== undefined) baseDetails[k] = v
    }
    // deposit_date가 없으면 오늘로 자동 세팅 (revenue API date fallback 보장)
    if (!baseDetails.deposit_date) baseDetails.deposit_date = todayStr
    if (baseDetails.tax_invoice_requested == null) baseDetails.tax_invoice_requested = false
    if (baseDetails.tax_invoice_issued == null) baseDetails.tax_invoice_issued = false
    const mergedDetails = { ...baseDetails, fee_locked: true }
    const next = { ...local, details: mergedDetails }
    setLocal(next)
    try {
      const res = await fetch(`/api/ops-cases/${c.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ details: mergedDetails }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        console.error('[handleFeeSave] PATCH failed:', err)
        alert(`저장 실패: ${err?.error || res.status}`)
        return
      }
      savePatch({ details: mergedDetails })
      setFeeSaved(true)
    } catch (e) {
      console.error('[handleFeeSave] network error:', e)
      alert('네트워크 오류로 저장에 실패했습니다.')
    } finally {
      setFeeSaving(false)
    }
  }
  function schedule(patch: Record<string, any>, immediate = false) {
    mergePending(patch)
    if (timerRef.current) clearTimeout(timerRef.current)
    if (immediate) { flushPending(); return }
    timerRef.current = setTimeout(flushPending, 700)
  }

  const d = local.details || {}
  const selectedInstitutions = (local.institution || '').split(',').map((s: string) => s.trim()).filter(Boolean)
  const hasIndirect = selectedInstitutions.some((i: string) => INDIRECT_SET.has(i))
  const indirectList = selectedInstitutions.filter((i: string) => INDIRECT_SET.has(i))

  const isPendingApproval = local.progress_stage === '환불예정' || local.progress_stage === '종료예정'
  const isCeo = userRole === 'ceo'
  // 1차 입금 잠금: fee_locked=true 이면 읽기전용 (CEO도 동일, 단 CEO는 잠금해제 버튼 표시)
  const feeLocked = !!d.fee_locked

  // 전달화면 모달용 영업팀 기록 추출
  const salesLogs = (local.timeline || []).filter((e: any) => e.source === 'sales')

  return (
    <div className="space-y-3">

      {/* ── 전달화면 모달 ── */}
      {salesLogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setSalesLogOpen(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="bg-violet-600 px-4 py-3 flex items-center justify-between">
              <div>
                <p className="font-bold text-white text-sm">영업팀 전달 기록</p>
                <p className="text-white/70 text-xs mt-0.5">{c.customers?.name} · {c.customers?.company || c.customers?.phone}</p>
              </div>
              <button onClick={() => setSalesLogOpen(false)} className="text-white/70 hover:text-white text-lg leading-none">✕</button>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto">
              {salesLogs.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-6">전달 기록이 없습니다</p>
              ) : (
                <div className="relative pl-4 border-l-2 border-violet-200 space-y-2">
                  {[...salesLogs].reverse().map((log: any, i: number) => {
                    const kst = formatKST(log.created_at || log.date || '')
                    const author = log.user || log.author || log.user_name || '영업팀'
                    return (
                      <div key={i} className="relative">
                        <div className="absolute -left-[21px] top-1.5 w-3 h-3 rounded-full bg-violet-400 border-2 border-white" />
                        <div className="bg-violet-50 rounded-lg px-3 py-2">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="text-[10px] font-bold text-violet-700">{author}</span>
                            <span className="text-[10px] text-gray-400">{kst.date} {kst.time}</span>
                            {log.call_result && (
                              <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full font-medium">{log.call_result}</span>
                            )}
                          </div>
                          {log.content && <p className="text-xs text-gray-700 whitespace-pre-wrap">{log.content}</p>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── 환불 업체 재계약 ── */}
      {REFUND_STAGE_KEYS.has(local.progress_stage) && (userRole === 'ceo' || userRole === 'ops') && (
        <RecontractBox caseId={c.id} company={d.company || c.customers?.details?.company || c.customers?.name || ''} defaultFee={String(c.customers?.details?.contract_fee || d.contract_amount_vat || '')} />
      )}

      {/* ── CEO 승인 대기 배너 ── */}
      {isPendingApproval && isCeo && (
        <div className={`rounded-xl p-3.5 border ${local.progress_stage === '환불예정' ? 'bg-rose-50 border-rose-200' : 'bg-orange-50 border-orange-200'}`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className={`text-sm font-bold ${local.progress_stage === '환불예정' ? 'text-rose-800' : 'text-orange-800'}`}>
                ⏳ {local.progress_stage === '환불예정' ? '환불' : '종료'} 처리 승인 요청
              </p>
              <p className={`text-xs mt-0.5 ${local.progress_stage === '환불예정' ? 'text-rose-600' : 'text-orange-600'}`}>
                담당 직원이 {local.progress_stage === '환불예정' ? '환불' : '종료'} 처리를 요청했습니다. 승인하시겠습니까?
              </p>
            </div>
            <div className="flex gap-1.5 shrink-0">
              <button onClick={handleCeoApprove}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold text-white transition-colors ${local.progress_stage === '환불예정' ? 'bg-rose-500 hover:bg-rose-600' : 'bg-orange-500 hover:bg-orange-600'}`}>
                승인
              </button>
              <button onClick={handleCeoReject}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gray-200 hover:bg-gray-300 text-gray-700 transition-colors">
                반려
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 일반 직원 — 승인 대기 안내 ── */}
      {isPendingApproval && !isCeo && (
        <div className={`rounded-xl p-3 border ${local.progress_stage === '환불예정' ? 'bg-rose-50 border-rose-200' : 'bg-orange-50 border-orange-200'}`}>
          <p className={`text-xs font-semibold ${local.progress_stage === '환불예정' ? 'text-rose-700' : 'text-orange-700'}`}>
            ⏳ {local.progress_stage === '환불예정' ? '환불' : '종료'} 처리 대표 승인 대기중
          </p>
          <p className="text-[10px] text-gray-500 mt-0.5">대표 컨펌 후 최종 {local.progress_stage === '환불예정' ? '환불' : '종료'} 처리됩니다</p>
        </div>
      )}


      {/* 탭 네비게이션: 큰 분류 4개, 분류 안에 화면이 여럿이면 아래 줄에 */}
      {(() => {
        const group = TAB_GROUPS.find(g => g.tabs.includes(activeDetailTab)) || TAB_GROUPS[0]
        return (
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-1 bg-gray-100 rounded-xl p-1">
              {TAB_GROUPS.map(g => (
                <button key={g.name} type="button" onClick={e => { e.stopPropagation(); if (g !== group) setActiveDetailTab(g.tabs[0]) }}
                  className={`py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${g === group ? 'bg-[#0b2140] text-white shadow' : 'text-gray-500 hover:text-[#0b2140] hover:bg-white'}`}>
                  {g.name}
                </button>
              ))}
            </div>
            {group.tabs.length > 1 && (
              <div className="flex gap-1 border-b border-gray-100">
                {group.tabs.map(tab => (
                  <button key={tab} type="button" onClick={e => { e.stopPropagation(); setActiveDetailTab(tab) }}
                    className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${activeDetailTab === tab ? 'border-[#b8995a] text-[#0b2140]' : 'border-transparent text-gray-400 hover:text-gray-600'}`}>
                    {tab}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })()}

      {/* ── 진행현황 ── */}
      {activeDetailTab === '진행현황' && (
        <div className="space-y-4">

          {/* ── 신규 배정 배너: 진행현황 탭 맨 위 ── */}
          {local.progress_stage === 'assigned' && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-indigo-800">📋 신규 배정 업체</p>
                  <p className="text-xs text-indigo-600 mt-0.5">고객과 첫 통화 후 흡수 처리해주세요</p>
                  {d.first_call_done && d.first_call_at && (
                    <p className="text-[10px] text-emerald-600 mt-1.5 font-semibold">
                      📞 첫 통화: {new Date(d.first_call_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 items-end shrink-0">
                  <button type="button"
                    onClick={() => {
                      const isNowDone = !d.first_call_done
                      const newDetails = {
                        ...(local.details || {}),
                        first_call_done: isNowDone,
                        ...(isNowDone ? { first_call_at: new Date().toISOString() } : {}),
                      }
                      setLocal({ ...local, details: newDetails })
                      schedule({ details: newDetails })
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                      d.first_call_done
                        ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
                        : 'bg-white text-indigo-600 border-indigo-300 hover:bg-indigo-50'
                    }`}>
                    📞 첫 통화 완료{d.first_call_done ? ' ✓' : ''}
                  </button>
                  <button type="button"
                    onClick={() => field('progress_stage', 'absorbed')}
                    className="bg-indigo-500 hover:bg-indigo-600 text-white px-4 py-1.5 rounded-lg text-[11px] font-bold transition-colors shadow-sm">
                    ✅ 흡수완료
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 진행 현황 — 전체 단계 + 계약날짜 */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">진행 현황</span>
              <div className="flex-1 h-px bg-gray-100" />
              {(local.timeline || []).some((e: any) => e.source === 'sales') && (
                <button type="button" onClick={() => setSalesLogOpen(true)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-600 text-[10px] font-bold border border-violet-200 transition-colors whitespace-nowrap">
                  전달화면
                </button>
              )}
              {/* 컨설팅 자료 전송 */}
              {!['종료','완료','환불','refunded','completed'].includes(local.progress_stage) && (
                <button type="button"
                  onClick={() => detailField('consulting_sent', !d.consulting_sent)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors whitespace-nowrap shadow-sm border ${
                    d.consulting_sent
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                      : 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500'
                  }`}>
                  {d.consulting_sent ? '📋 자료전송 ✓' : '📋 컨설팅 자료전송'}
                </button>
              )}
              {/* 흡수완료 버튼 or 완료 표시 */}
              {['absorbed','completed'].includes(local.progress_stage) ? (
                <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-[10px] font-bold whitespace-nowrap shadow-sm">
                  ✅ 흡수완료 ✓
                </span>
              ) : !['종료','완료','환불','refunded'].includes(local.progress_stage) ? (
                <button type="button"
                  onClick={() => field('progress_stage', 'absorbed')}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500 hover:bg-red-600 text-white text-[10px] font-bold transition-colors whitespace-nowrap shadow-sm">
                  흡수 전
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-2">
              <div>
                <label className={lbl}>전체 진행 단계</label>
                <select value={local.progress_stage} onChange={e => handleStageChange(e.target.value)} className={inp}>
                  {[
                    ...OVERALL_STAGES,
                    ...(isCeo
                      ? [{ key: '환불', label: '환불' }, { key: '종료', label: '종료' }]
                      : [{ key: '환불예정', label: '환불예정 (승인요청)' }, { key: '종료예정', label: '종료예정 (승인요청)' }]
                    ),
                  ].map(s => (
                    <option key={s.key} value={s.key}>{s.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={lbl}>계약 날짜</label>
                <input type="date" value={d.contract_date || ''} onChange={e => detailField('contract_date', e.target.value)} className={inp} />
              </div>
              <div className="col-span-2">
                <label className={lbl}>계약 특이사항</label>
                <input type="text" value={d.contract_notes || ''} onChange={e => detailField('contract_notes', e.target.value)} className={inp} placeholder="계약 관련 특이사항" />
              </div>
            </div>

            {/* ── 환불완료 버튼 (환불 단계일 때만 표시) ── */}
            {REFUND_STAGE_KEYS.has(local.progress_stage) && !d.refund_completed && (
              <div className="mt-2 bg-rose-50 border border-rose-200 rounded-xl p-3">
                <p className="text-xs font-bold text-rose-700 mb-1">환불 처리</p>
                <RefundAmountBox initial={Number(d.refund_calc?.refundTotal) || 0} expected={Number(d.refund_calc?.refundTotal) || 0} button="환불완료 처리" onSubmit={handleRefundComplete} />
              </div>
            )}
            {d.refund_completed && (
              <div className="mt-2 bg-gray-50 border border-gray-200 rounded-xl p-3 text-center">
                <span className="text-[11px] font-bold text-gray-500">환불완료 {d.refund_completed_at && `(${d.refund_completed_at})`}</span>
                {d.refund_deduction_amount > 0 && (
                  <p className="text-[10px] text-gray-400 mt-0.5">
                    {d.refund_paid_amount !== undefined && <>실제 송금 {Number(d.refund_paid_amount).toLocaleString('ko-KR')}원 · </>}
                    차감 {Number(d.refund_deduction_amount).toLocaleString('ko-KR')}원
                  </p>
                )}
                <details className="mt-1.5 text-left">
                  <summary className="text-[10px] text-gray-400 underline cursor-pointer text-center">송금액이 달라졌으면 수정</summary>
                  <div className="mt-2">
                    <RefundAmountBox initial={Number(d.refund_paid_amount ?? d.refund_calc?.refundTotal) || 0} expected={Number(d.refund_calc?.refundTotal) || 0} button="금액 수정" onSubmit={handleRefundComplete} />
                  </div>
                </details>
              </div>
            )}
          </div>

          {/* ── 핸들링 섹션 ── */}
          <div className="border border-gray-200 rounded-xl p-3">
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">핸들링</span>
              <div className="flex-1 h-px bg-gray-100" />
            </div>
            <div className="flex gap-2 flex-wrap">
              {[
                { key: 'handling_no_contact',  label: '연락 안됨',      on: 'bg-red-500 text-white border-red-500',    off: 'bg-white text-gray-500 border-gray-300 hover:bg-red-50' },
                { key: 'handling_no_fit',      label: '들어갈 곳 없음', on: 'bg-orange-500 text-white border-orange-500', off: 'bg-white text-gray-500 border-gray-300 hover:bg-orange-50' },
                { key: 'handling_mindless',    label: '무지성 핸들링',  on: 'bg-slate-500 text-white border-slate-500',  off: 'bg-white text-gray-500 border-gray-300 hover:bg-slate-50' },
              ].map(({ key, label, on, off }) => {
                const active = !!(d as any)[key]
                return (
                  <button key={key} type="button"
                    onClick={() => detailField(key, active ? '' : '1')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${active ? on : off}`}>
                    {label}
                  </button>
                )
              })}
              {/* 홀딩 버튼 */}
              <button type="button"
                onClick={() => detailField('is_holding', !(d as any).is_holding)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  (d as any).is_holding
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-indigo-600 border-indigo-300 hover:bg-indigo-50'
                }`}>
                홀딩{(d as any).is_holding ? ' (해제)' : ''}
              </button>
            </div>
            {((d as any).handling_no_contact || (d as any).handling_no_fit || (d as any).handling_mindless) && (
              <div className="mt-2">
                <input type="text" value={d.handling_memo || ''} onChange={e => detailField('handling_memo', e.target.value)}
                  placeholder="핸들링 메모 (선택)"
                  className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-gray-300" />
              </div>
            )}
          </div>

          {/* ── 직접자금 섹션 (항상 표시) ── */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-3">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-blue-700">직접자금</span>
              <div className="flex-1 h-px bg-blue-200" />
            </div>
            {/* 기관 선택 */}
            <div>
              <label className={lbl}>기관 선택</label>
              <div className="flex flex-wrap gap-1 mt-1">
                {INST_DIRECT.map(inst => (
                  <button key={inst} type="button" onClick={() => toggleInstitution(inst)}
                    className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${
                      selectedInstitutions.includes(inst) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-500 border-gray-300 hover:bg-blue-50'
                    }`}>{inst}</button>
                ))}
              </div>
            </div>
            {/* 직접자금 진행단계 + 일정 */}
            <div className="grid grid-cols-2 gap-x-2 gap-y-2">
              <div className="col-span-2">
                <label className={lbl}>직접자금 진행단계</label>
                <select value={d.direct_stage || ''} onChange={e => detailField('direct_stage', e.target.value)} className={inp}>
                  <option value="">— 선택 —</option>
                  {PIPELINE_STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className={lbl}>기관방문 날짜/시간</label>
                <div className="flex gap-1">
                  <input type="date" value={d.direct_visit_date || ''} onChange={e => {
                    if (e.target.value) handleDirectVisitDate(e.target.value)
                    else detailField('direct_visit_date', '')
                  }} className={inp + ' flex-1'} />
                  <input type="time" value={d.direct_visit_time || ''} onChange={e => detailField('direct_visit_time', e.target.value)} className={inp + ' w-20'} />
                </div>
                {d.direct_visit_date && <p className="text-[10px] text-emerald-600 mt-0.5">캘린더 자동 등록</p>}
              </div>
              <div>
                <label className={lbl}>실사일정 날짜/시간</label>
                <div className="flex gap-1">
                  <input type="date" value={d.direct_inspection_date || ''} onChange={e => detailField('direct_inspection_date', e.target.value)} className={inp + ' flex-1'} />
                  <input type="time" value={d.direct_inspection_time || ''} onChange={e => detailField('direct_inspection_time', e.target.value)} className={inp + ' w-20'} />
                </div>
              </div>
            </div>
          </div>

          {/* ── 간접자금 섹션 (항상 표시) ── */}
          <div className="bg-violet-50 border border-violet-200 rounded-xl p-3 space-y-3">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-violet-700">간접자금</span>
              <div className="flex-1 h-px bg-violet-200" />
            </div>
            {/* 기관 선택 */}
            <div>
              <label className={lbl}>기관 선택</label>
              <div className="flex flex-wrap gap-1 mt-1">
                {INST_INDIRECT.map(inst => (
                  <button key={inst} type="button" onClick={() => toggleInstitution(inst)}
                    className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${
                      selectedInstitutions.includes(inst) ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-gray-500 border-gray-300 hover:bg-violet-50'
                    }`}>{inst}</button>
                ))}
              </div>
            </div>
            {/* 간접자금 진행단계 + 일정 */}
            <div className="grid grid-cols-2 gap-x-2 gap-y-2">
              <div className="col-span-2">
                <label className={lbl}>간접자금 진행단계</label>
                <select value={d.indirect_stage || ''} onChange={e => detailField('indirect_stage', e.target.value)} className={inp}>
                  <option value="">— 선택 —</option>
                  {PIPELINE_STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className={lbl}>기관방문 날짜/시간</label>
                <div className="flex gap-1">
                  <input type="date" value={d.indirect_visit_date || ''} onChange={e => {
                    if (e.target.value) handleIndirectVisitDate(e.target.value)
                    else detailField('indirect_visit_date', '')
                  }} className={inp + ' flex-1'} />
                  <input type="time" value={d.indirect_visit_time || ''} onChange={e => detailField('indirect_visit_time', e.target.value)} className={inp + ' w-20'} />
                </div>
                {d.indirect_visit_date && <p className="text-[10px] text-emerald-600 mt-0.5">캘린더 자동 등록</p>}
              </div>
              <div>
                <label className={lbl}>실사일정 날짜/시간</label>
                <div className="flex gap-1">
                  <input type="date" value={d.indirect_inspection_date || ''} onChange={e => detailField('indirect_inspection_date', e.target.value)} className={inp + ' flex-1'} />
                  <input type="time" value={d.indirect_inspection_time || ''} onChange={e => detailField('indirect_inspection_time', e.target.value)} className={inp + ' w-20'} />
                </div>
              </div>
            </div>
          </div>

          {/* ── 인증사업 섹션 (간접자금 아래) ── */}
          <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 space-y-3">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-teal-700">인증사업</span>
              <div className="flex-1 h-px bg-teal-200" />
              <span className="text-[9px] text-teal-600/70">선택하면 '인증사업 진행중'에 표시됩니다</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {CERT_PROGRAMS.map(p => {
                const sel: string[] = certOf(local)
                const on = sel.includes(p)
                return (
                  <button key={p} type="button"
                    onClick={() => {
                      const nextSel = on ? sel.filter(x => x !== p) : [...sel, p]
                      const st = { ...(d.cert_status || {}) }
                      if (on) delete st[p]; else st[p] = st[p] || '상담중'
                      immediateDetailFields({ cert_programs: nextSel, cert_status: st })
                    }}
                    className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${on ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-500 border-gray-300 hover:bg-teal-50'}`}>
                    {p}
                  </button>
                )
              })}
            </div>
            {certOf(local).map(p => (
              <div key={p}>
                <label className={lbl}>{p} 진행상태</label>
                <div className="flex flex-wrap gap-1 mt-1">
                  {CERT_STATUSES.map(st => {
                    const on = certStatus(local, p) === st
                    return (
                      <button key={st} type="button"
                        onClick={() => immediateDetailFields({ cert_status: { ...(d.cert_status || {}), [p]: st } })}
                        className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold transition-colors ${on ? CERT_STATUS_COLOR[st] + ' ring-1 ring-offset-0' : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400'}`}>
                        {st}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* ── 확인서 섹션 ── */}
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-amber-700 shrink-0">소진공 확인서</span>
              <div className="h-px bg-amber-200 flex-1 min-w-[8px]" />
              {[
                { key: 'cert_general',   label: '일반경영안정' },
                { key: 'cert_emergency', label: '긴급경영안정' },
                { key: 'cert_youth',     label: '청년' },
                { key: 'cert_disabled',  label: '장애인' },
                { key: 'cert_refinance', label: '대환대출' },
              ].map(({ key, label }) => {
                const on = !!(d as any)[key]
                return (
                  <label key={key} className="flex items-center gap-1 cursor-pointer shrink-0">
                    <input type="checkbox" checked={on} onChange={() => toggleDetail(key)} className="w-3 h-3 accent-amber-500" />
                    <span className={`text-[10px] ${on ? 'text-amber-800 font-bold' : 'text-gray-400'}`}>{label}</span>
                  </label>
                )
              })}
            </div>
          </div>

          {/* 타임라인 */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">타임라인</span>
              <div className="flex-1 h-px bg-gray-100" />
              <span className="text-[10px] text-gray-300">마지막 수정: {new Date(c.updated_at).toLocaleString('ko-KR')}</span>
            </div>
            <div className="mb-2">
              <ActivityStamps entries={[
                ...((local.details as any)?.activity_log || []).map((e: any) => ({ ...e, src: 'ops' })),
                ...((local.customers?.details as any)?.activity_log || []).map((e: any) => ({ ...e, src: 'sales' })),
              ]} />
            </div>
            {(c as any).customers?.id && hasBalance((c as any).customers?.details) && (
              <BalanceOps customerId={String((c as any).customers.id)} details={(c as any).customers?.details || {}} />
            )}
            {(c as any).customers?.id && (
              <CertUpsellOps customerId={String((c as any).customers.id)} opsName={c.ops_user_name || userName || ''} initial={((c as any).customers?.details?.cert_upsells as any[]) || []} />
            )}
            <TimelineSection initialTimeline={local.timeline || []} onSchedule={schedule} userName={userRole === 'ceo' ? 'ceo' : userName}
              salesTimeline={local.customers?.call_timeline || []}
              salesMemos={(() => {
                const d: any = local.customers?.details || {}
                const handover = String(d.handover_memo ?? d.result_memo ?? '').trim()
                const call = String(d.call_memo ?? '').trim()
                const at = d.handover_at || d.contract_date || (local as any).created_at || ''
                const who = d.sales_user_name || '영업팀'
                // 예전에 관리팀이 인콜일지 하단에 직접 적어 둔 메모도 타임라인에 남긴다
                const own = String((local.details as any)?.incall_journal?.notes ?? '').trim()
                const ownEntry = own && own !== handover && own !== call ? [{ label: '관리팀 메모', content: own, at: (local as any).updated_at || at, user: '관리팀' }] : []
                if (ownEntry.length) return [...ownEntry, ...(call && handover && call !== handover ? [{ label: '통화메모', content: call, at, user: who }, { label: '전달내용', content: handover, at, user: who }] : handover ? [{ label: '통화메모 · 전달내용', content: handover, at, user: who }] : [])]
                if (call && handover && call !== handover) return [{ label: '통화메모', content: call, at, user: who }, { label: '전달내용', content: handover, at, user: who }]
                return handover ? [{ label: '통화메모 · 전달내용', content: handover, at, user: who }] : []
              })()} />
          </div>
        </div>
      )}

      {/* ── 기관ID/PW ── */}
      {activeDetailTab === '기관ID/PW' && (
        <div className="space-y-3">

          {/* 기본 식별 정보 */}
          <div className="bg-[#1B2A45]/5 border border-[#1B2A45]/15 rounded-lg p-3">
            <p className="text-[11px] font-bold text-[#1B2A45] mb-2">기본 식별 정보</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <label className={lbl}>사업자등록증상 상호 (자료 파일 이름·문서에 쓰입니다)</label>
                <input type="text" autoComplete="off"
                  value={d.biz_name || ''}
                  onChange={e => detailField('biz_name', e.target.value)}
                  className={inp} placeholder="사업자등록증에 적힌 상호 그대로" />
              </div>
              <div>
                <label className={lbl}>사업자등록번호</label>
                <input type="text" autoComplete="off"
                  value={d.biz_reg_number || ''}
                  onChange={e => detailField('biz_reg_number', e.target.value)}
                  className={inp} placeholder="000-00-00000" />
              </div>
              <div>
                <label className={lbl}>법인등록번호</label>
                <input type="text" autoComplete="off"
                  value={d.corp_reg_number || ''}
                  onChange={e => detailField('corp_reg_number', e.target.value)}
                  className={inp} placeholder="000000-0000000" />
              </div>
              <div className="col-span-2">
                <label className={lbl}>대표자 주민번호</label>
                <input type="text" autoComplete="off"
                  value={d.ceo_resident_number || ''}
                  onChange={e => detailField('ceo_resident_number', e.target.value)}
                  className={inp} placeholder="000000-0000000" />
              </div>
              <div>
                <label className={lbl}>통신사</label>
                <select
                  value={d.carrier || ''}
                  onChange={e => detailField('carrier', e.target.value)}
                  className={inp}>
                  <option value="">선택</option>
                  <option value="SKT">SKT</option>
                  <option value="KT">KT</option>
                  <option value="LGU+">LGU+</option>
                  <option value="SKT 알뜰폰">SKT 알뜰폰</option>
                  <option value="KT 알뜰폰">KT 알뜰폰</option>
                  <option value="LGU+ 알뜰폰">LGU+ 알뜰폰</option>
                </select>
              </div>
              <div>
                <label className={lbl}>휴대폰번호</label>
                <input type="text" autoComplete="off"
                  value={d.cert_phone || ''}
                  onChange={e => detailField('cert_phone', e.target.value)}
                  className={inp} placeholder="010-0000-0000" />
              </div>
            </div>
          </div>

          {CRED_TYPES.map(cred => {
            const idKey  = `cred_${cred.key}_id`
            const pwKey  = `cred_${cred.key}_pw`
            const pw2Key = `cred_${cred.key}_pw2`
            const colCount = [cred.hasId, cred.hasPw, cred.hasPw2].filter(Boolean).length
            return (
              <div key={cred.key} className="bg-gray-50 rounded-lg p-3">
                <p className="text-[11px] font-bold text-gray-600 mb-2">{cred.label}</p>
                <div className={`grid grid-cols-${colCount} gap-2`}>
                  {cred.hasId && (
                    <div><label className={lbl}>ID</label>
                      <input type="text" autoComplete="off" value={d[idKey] || ''} onChange={e => detailField(idKey, e.target.value)} className={inp} placeholder={`${cred.label} 아이디`} /></div>
                  )}
                  {cred.hasPw && (
                    <div><label className={lbl}>PW</label>
                      <input type="text" autoComplete="off" value={d[pwKey] || ''} onChange={e => detailField(pwKey, e.target.value)} className={inp} placeholder={`${cred.label} 비밀번호`} />
                    </div>
                  )}
                  {cred.hasPw2 && (
                    <div><label className={lbl}>2차PW</label>
                      <input type="text" autoComplete="off" value={d[pw2Key] || ''} onChange={e => detailField(pw2Key, e.target.value)} className={inp} placeholder={`${cred.label} 2차 비밀번호`} />
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {/* 기타 아이디/비밀번호 */}
          <div className="bg-gray-50 rounded-lg p-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-bold text-gray-600">기타 아이디/비밀번호</p>
              <button
                type="button"
                onClick={() => {
                  const extras: any[] = d.extra_creds || []
                  detailField('extra_creds', [...extras, { label: '', id: '', pw: '' }])
                }}
                className="text-[10px] bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200 px-2 py-0.5 rounded font-medium transition-colors"
              >+ 추가</button>
            </div>
            {(!d.extra_creds || (d.extra_creds as any[]).length === 0) ? (
              <p className="text-[11px] text-gray-300 text-center py-1">+ 추가를 눌러 입력하세요 (네이버, 구글 등)</p>
            ) : (
              <div className="space-y-2">
                {(d.extra_creds as any[]).map((item: any, idx: number) => (
                  <div key={idx} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1.5 items-end">
                    <div>
                      {idx === 0 && <label className={lbl}>서비스명</label>}
                      <input type="text" autoComplete="off"
                        value={item.label || ''}
                        onChange={e => {
                          const next = [...(d.extra_creds as any[])]
                          next[idx] = { ...next[idx], label: e.target.value }
                          detailField('extra_creds', next)
                        }}
                        className={inp} placeholder="네이버, 구글..." />
                    </div>
                    <div>
                      {idx === 0 && <label className={lbl}>아이디</label>}
                      <input type="text" autoComplete="off"
                        value={item.id || ''}
                        onChange={e => {
                          const next = [...(d.extra_creds as any[])]
                          next[idx] = { ...next[idx], id: e.target.value }
                          detailField('extra_creds', next)
                        }}
                        className={inp} placeholder="아이디" />
                    </div>
                    <div>
                      {idx === 0 && <label className={lbl}>비밀번호</label>}
                      <input type="text" autoComplete="off"
                        value={item.pw || ''}
                        onChange={e => {
                          const next = [...(d.extra_creds as any[])]
                          next[idx] = { ...next[idx], pw: e.target.value }
                          detailField('extra_creds', next)
                        }}
                        className={inp} placeholder="비밀번호" />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = (d.extra_creds as any[]).filter((_: any, i: number) => i !== idx)
                        detailField('extra_creds', next)
                      }}
                      className={idx === 0 ? 'text-red-300 hover:text-red-500 text-xs pb-0.5' : 'text-red-300 hover:text-red-500 text-xs'}
                    >✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      )}

      {activeDetailTab === '추천 특허' && (
        <PatentList customerId={String((c as any).customers?.id || (c as any).customer_id || '')} caseId={String(c.id)} />
      )}

      {/* ── 인콜일지 ── */}
      {activeDetailTab === '인콜일지' && (
        <div className="space-y-0">
        <BusinessTabs
          caseId={c.id} details={d} customerDetails={local.customers?.details || {}}
          fallbackName={local.customers?.company || (local as any).customer_name || ''}
          onChange={(patch) => detailFields(patch)}
        >
          {(() => {
            const cd = local.customers?.details || {}
            const ij = d.incall_journal || {}
            const gv = (k: string, cv: any) => (ij[k] !== undefined && ij[k] !== '') ? ij[k] : (cv ?? '')
            const callResult    = gv('call_result',    cd.call_result    ?? '')
            const closingResult = gv('closing_result', cd.closing_result ?? '')
            const subcallDate   = gv('subcall_date',   cd.subcall_date   ?? '')

            // 섹션별 필드 정의
            const innovationVal = gv('innovation', cd.innovation || '')
            const sections = [
              {
                title: '기업 기본정보', bg: 'bg-[#1B2A45]', textColor: 'text-white',
                fields: [
                  [['업체명', 'company', gv('company', cd.company || local.customers?.company || local.customers?.name || '')], ['담당자', 'sales_user_name', gv('sales_user_name', cd.sales_user_name || '')]],
                  [['대표자', 'representative', gv('representative', local.customers?.name || '')], ['연락처', 'phone', gv('phone', formatPhone(local.customers?.phone || ''))]],
                  [['지역', 'region', gv('region', cd.region || '')], ['접수일', 'reception_date', gv('reception_date', cd.reception_date || (cd.created_at ? formatKST(cd.created_at).date : ''))]],
                  [['업종', 'business_type', gv('business_type', cd.business_type || '')], ['실제업무', 'real_work', gv('real_work', cd.real_work || '')]],
                  [['업력', 'years_in_business', gv('years_in_business', cd.years_in_business || cd.biz_size || '')], ['직원수', 'employee_count', gv('employee_count', cd.employee_count || '')]],
                  [['특허', 'patent', gv('patent', cd.patent || '')]],
                ],
              },
              {
                title: '대출 현황', bg: 'bg-amber-600', textColor: 'text-white',
                fields: [
                  [['기보대출', 'loan_kibo', gv('loan_kibo', cd.loan_kibo || cd.loan_policy || '')], ['신보대출', 'loan_shinbo', gv('loan_shinbo', cd.loan_shinbo || '')]],
                  [['재단대출', 'loan_jaedan', gv('loan_jaedan', cd.loan_jaedan || '')], ['중진공', 'loan_jinjong', gv('loan_jinjong', cd.loan_jinjong || '')]],
                  [['소진공', 'loan_sojin', gv('loan_sojin', cd.loan_sojin || '')], ['신용/담보', 'loan_other', gv('loan_other', cd.loan_other || cd.loan_credit || '')]],
                  [['기대출합계', 'loan_total', gv('loan_total', cd.loan_total || '')]],
                ],
              },
              {
                title: '신용 / 재무', bg: 'bg-violet-700', textColor: 'text-white',
                fields: [
                  [['KCB점수', 'credit_kcb', gv('credit_kcb', cd.credit_kcb || cd.credit_score || '')], ['NICE점수', 'credit_nice', gv('credit_nice', cd.credit_nice || '')]],
                  [['세금체납', 'tax_status', gv('tax_status', cd.tax_status || cd.tax_delinquency || '')]],
                  [['26년매출', 'revenue_2026', gv('revenue_2026', cd.revenue_2026 || '')], ['25년매출', 'revenue_2025', gv('revenue_2025', cd.revenue_2025 || '')]],
                  [['24년매출', 'revenue_2024', gv('revenue_2024', cd.revenue_2024 || '')], ['23년매출', 'revenue_2023', gv('revenue_2023', cd.revenue_2023 || '')]],
                  [['필요자금', 'required_funds', gv('required_funds', cd.required_funds || '')], ['솔루션', 'solution', gv('solution', cd.solution || '')]],
                ],
              },
            ]

            function handlePrintIncall() {
              const cd = (local as any).customers?.details || {}
              const allTimeline = [
                ...(local.timeline || []),
                ...((local as any).customers?.call_timeline || []),
              ]
              // sections 배열을 공통 PrintSection 형식으로 변환
              const printSections = sections.map(sec => ({
                title: sec.title,
                color: sec.bg.includes('amber') ? '#d97706'
                     : sec.bg.includes('violet') ? '#6d28d9'
                     : sec.bg.includes('teal')   ? '#0f766e'
                     : '#1B2A45',
                fields: sec.fields.flatMap(row =>
                  row.map(([label, , val]: any) => ({ label: label as string, value: val as string }))
                ),
              })).concat(filledSections({ ...cd, ...ij }) as any)
              printIncall({
                companyName: gv('company', (local as any).customers?.company || (local as any).customers?.name || ''),
                salesName:   gv('sales_user_name', cd.sales_user_name || local.ops_user_name || ''),
                sections:    printSections,
                callResult:    callResult,
                closingResult: closingResult,
                subcallDate:   subcallDate,
                timeline:      allTimeline,
              })
            }

            return (
              <div>
                {/* ── 헤더: 수정 / 인쇄 버튼 ── */}
                <div className="flex items-center justify-between px-3 py-2 bg-gray-50 border-b border-gray-100 sticky top-0 z-10">
                  <span className="text-[11px] font-bold text-gray-600">인콜일지</span>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={handlePrintIncall}
                      className="text-[10px] px-3 py-1 rounded-full font-bold bg-[#1B2A45] hover:bg-[#1B2A45]/80 text-white transition-colors">
                      인쇄
                    </button>
                    <button type="button" onClick={() => setIncallEditing(e => !e)}
                      className={`text-[10px] px-3 py-1 rounded-full font-bold transition-colors ${
                        incallEditing
                          ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                          : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                      }`}>
                      {incallEditing ? '✓ 저장완료' : '수정'}
                    </button>
                  </div>
                </div>

                {/* ── 영업팀 인콜일지와 같은 양식 (수정 버튼을 눌러야 고칠 수 있음) ── */}
                {(() => {
                  const fb: Record<string, any> = { loan_kibo: cd.loan_kibo || cd.loan_policy, loan_other: cd.loan_other || cd.loan_credit, credit_kcb: cd.credit_kcb || cd.credit_score, tax_status: cd.tax_status || cd.tax_delinquency, years_in_business: cd.years_in_business || cd.biz_size }
                  const wget = (k: string): string => {
                    if (k === 'name') return String(gv('representative', local.customers?.name || ''))
                    if (k === 'phone') return String(gv('phone', formatPhone(local.customers?.phone || '')))
                    if (k === 'company') return String(gv('company', cd.company || local.customers?.company || local.customers?.name || ''))
                    return String(gv(k, fb[k] !== undefined ? fb[k] : cd[k]) ?? '')
                  }
                  const wset = (k: string, v: string) => incallField(k === 'name' ? 'representative' : k, v)
                  // 보기 상태는 한눈에 보는 표, 수정할 때만 입력 양식
                  if (!incallEditing) return (
                    <IncallDense get={wget} extraRows={[
                      { key: 'innovation', label: '혁신요건', v: String(innovationVal || '') },
                      { key: 'iltmp_type', label: '일시적 경영애로', v: String(gv('iltmp_type', cd.iltmp_type || '') || '') },
                    ]} />
                  )
                  return (
                    <div className="p-2 space-y-2 bg-[#FAFAF8]">
                      <IncallWideLeft compact readOnly={!incallEditing} get={wget} set={wset}
                        extra={
                          <div className="mb-5">
                            <div className="mb-2.5 px-1"><span className="text-[14px] font-bold text-[#0b2140]" style={{ fontFamily: '"Noto Serif KR","Batang",serif' }}>혁신요건</span></div>
                            {incallEditing ? (
                              <InnovationSelect value={innovationVal} onChange={v => incallField('innovation', v)} />
                            ) : (
                              innovationVal
                                ? <div className="flex flex-wrap gap-1.5">{innovationVal.split(',').map((x: string) => x.trim()).filter((x: string) => Boolean(x)).map((x: string) => (
                                    <span key={x} className="bg-[#0b2140] text-[#e6d4a3] px-3 py-1 rounded-full text-[12px] font-semibold">{x}</span>
                                  ))}</div>
                                : <span className="text-xs font-semibold text-gray-300">—</span>
                            )}
                          </div>
                        } />
                      <IncallWideSide compact readOnly={!incallEditing} get={wget} set={wset} />
                    </div>
                  )
                })()}

                {/* ── 일시적경영애로자금 ── */}
                {incallEditing && (() => {
                  const ILTMP_TYPES = ['일반자금', '청년고용자금', '재기자금', '긴급경영안정자금']
                  const iltmpVal: string = gv('iltmp_type', cd.iltmp_type || '')
                  return (
                    <div className="mb-0">
                      <div className="bg-orange-600 px-3 py-1.5">
                        <span className="text-[10px] font-bold text-white tracking-wide">일시적경영애로자금</span>
                      </div>
                      <div className="px-3 py-2 hover:bg-gray-50 transition-colors">
                        <span className="text-[10px] text-gray-400 font-medium block mb-1">자금 종류</span>
                        {incallEditing ? (
                          <div className="flex flex-wrap gap-1">
                            {ILTMP_TYPES.map(t => (
                              <button key={t} type="button"
                                onClick={() => incallField('iltmp_type', iltmpVal === t ? '' : t)}
                                className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                                  iltmpVal === t ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-500 border-gray-300 hover:bg-orange-50'
                                }`}>{t}</button>
                            ))}
                          </div>
                        ) : (
                          iltmpVal
                            ? <span className="bg-orange-100 text-orange-800 px-1.5 py-0.5 rounded text-[10px] font-semibold">{iltmpVal}</span>
                            : <span className="text-xs font-semibold text-gray-300">—</span>
                        )}
                      </div>
                    </div>
                  )
                })()}

                {/* ── 인콜결과 + 재통화 (컴팩트) ── */}
                <div className="bg-gray-50 border-t border-gray-100 px-3 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-gray-400 font-medium">결정전</span>
                    {callResult ? (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${INCALL_CALL_RESULTS.find(o => o.key === callResult)?.color || 'bg-gray-200 text-gray-600'}`}>
                        {callResult}
                      </span>
                    ) : <span className="text-[10px] text-gray-300">—</span>}
                    {incallEditing && (
                      <div className="flex flex-wrap gap-1 ml-1">
                        {INCALL_CALL_RESULTS.filter(o => o.key).map(opt => (
                          <button key={opt.key} type="button"
                            onClick={() => incallField('call_result', callResult === opt.key ? '' : opt.key)}
                            className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold border transition-all ${
                              callResult === opt.key ? opt.color + ' border-transparent' : 'bg-white text-gray-400 border-gray-200'
                            }`}>{opt.key}</button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-gray-400 font-medium">클로징</span>
                    {closingResult ? (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${INCALL_CLOSING_RESULTS.find(o => o.key === closingResult)?.color || 'bg-gray-200 text-gray-600'}`}>
                        {closingResult}
                      </span>
                    ) : <span className="text-[10px] text-gray-300">—</span>}
                    {incallEditing && (
                      <div className="flex flex-wrap gap-1 ml-1">
                        {INCALL_CLOSING_RESULTS.filter(o => o.key).map(opt => (
                          <button key={opt.key} type="button"
                            onClick={() => incallField('closing_result', closingResult === opt.key ? '' : opt.key)}
                            className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold border transition-all ${
                              closingResult === opt.key ? opt.color + ' border-transparent' : 'bg-white text-gray-400 border-gray-200'
                            }`}>{opt.key}</button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-gray-400 font-medium">재통화</span>
                    {incallEditing ? (
                      <input type="date" value={subcallDate} onChange={e => incallField('subcall_date', e.target.value)}
                        className="text-[10px] border border-gray-200 rounded px-1.5 py-0.5 focus:outline-none" />
                    ) : (
                      <span className={`text-[10px] font-semibold ${subcallDate ? 'text-amber-700' : 'text-gray-300'}`}>
                        {subcallDate ? `${subcallDate}` : '—'}
                      </span>
                    )}
                  </div>
                </div>

              </div>
            )
          })()}
        </BusinessTabs>
        </div>
      )}

      {/* ── 💰 입금/계약 ── */}
      {activeDetailTab === '입금/계약' && (
        <div className="space-y-4">
          <PrepayBanner details={c.customers?.details} />
          {/* 월정기권 안내 */}
          {d.contract_type === '월정기권' && (
            <div className="bg-purple-600 rounded-xl px-4 py-3 flex items-center gap-4">
              <div className="text-2xl">🟣</div>
              <div>
                <p className="text-white font-bold text-sm">월정기권 계약</p>
                <p className="text-purple-200 text-[11px] mt-0.5">월 10만원 × 12개월 = 120만원 선결제 · 수수료 없음</p>
              </div>
            </div>
          )}
          {/* 영업팀 계약 정보 (읽기 전용) */}
          {local.progress_memo && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
              <p className="text-[10px] font-bold text-amber-700 mb-1.5">영업팀 계약 정보 (읽기전용)</p>
              <p className="text-xs text-gray-700 whitespace-pre-wrap">{local.progress_memo}</p>
            </div>
          )}

          {/* 입금내역 (복수 입금 지원) */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">입금내역</span>
              <div className="flex-1 h-px bg-gray-100" />
              <button type="button"
                onClick={() => {
                  const entries: any[] = d.payment_entries || []
                  detailField('payment_entries', [...entries, { id: Date.now().toString(), date: '', approval_amount: '', fee_rate: '', fee_amount: '', revenue_owner: d.revenue_owner || (userRole === 'ops' ? (userName || '') : '') }])
                }}
                className="text-[10px] bg-emerald-500 hover:bg-emerald-600 text-white px-2 py-1 rounded font-bold transition-colors">
                + 입금내역 추가
              </button>
            </div>
            {/* 기본 첫번째 입금 블록 */}
            <div className="space-y-2">
              {/* 기본 단일 입금 (항상 표시) */}
              <div className={`border rounded-xl p-3 ${feeLocked ? 'bg-gray-50 border-gray-200' : 'bg-emerald-50 border-emerald-200'}`}>
                <div className="flex items-center justify-between mb-2">
                  <p className={`text-[10px] font-bold ${feeLocked ? 'text-gray-500' : 'text-emerald-700'}`}>
                    1차 입금 {feeLocked && <span className="ml-1 text-[9px] bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded-full">저장됨 (대표만 수정)</span>}
                  </p>
                  {isCeo && d.fee_locked && (
                    <div className="flex gap-1">
                      <button type="button"
                        onClick={() => {
                          const mergedDetails = { ...(local.details || {}), fee_locked: false }
                          setLocal({ ...local, details: mergedDetails })
                          savePatch({ details: mergedDetails })
                          setFeeSaved(false)
                        }}
                        className="text-[9px] bg-amber-100 hover:bg-amber-200 text-amber-700 px-2 py-0.5 rounded font-bold transition-colors">
                        잠금 해제
                      </button>
                      <button type="button"
                        onClick={() => {
                          if (!window.confirm('1차 입금 내역을 모두 삭제하시겠습니까?')) return
                          const mergedDetails = {
                            ...(local.details || {}),
                            fee_locked: false, fee_amount: '', fee_rate: '',
                            deposit_date: '', deposit_institution: '', deposit_product: '',
                            approval_amount: '', tax_invoice_requested: null, tax_invoice_issued: null,
                            payment_amount: '',
                          }
                          setLocal({ ...local, details: mergedDetails })
                          savePatch({ details: mergedDetails })
                          setFeeSaved(false)
                        }}
                        className="text-[9px] bg-red-100 hover:bg-red-200 text-red-600 px-2 py-0.5 rounded font-bold transition-colors">
                        삭제
                      </button>
                    </div>
                  )}
                </div>
                {feeLocked ? (
                  /* 잠금 상태 — 읽기 전용 표시 */
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-xs">
                    {d.deposit_date && <div className="col-span-2"><span className="text-gray-400">날짜</span> <span className="font-medium text-gray-700">{d.deposit_date}</span></div>}
                    {d.revenue_owner && <div className="col-span-2 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5"><span className="text-amber-600 text-[10px] font-bold">매출 귀속</span><br/><span className="font-bold text-amber-800 text-sm">{d.revenue_owner}</span></div>}
                    {d.deposit_institution && <div><span className="text-gray-400">기관명</span><br/><span className="font-medium text-gray-700">{d.deposit_institution}</span></div>}
                    {d.deposit_product    && <div><span className="text-gray-400">상품명</span><br/><span className="font-medium text-gray-700">{d.deposit_product}</span></div>}
                    {d.approval_amount && <div><span className="text-gray-400">승인금액</span><br/><span className="font-medium text-gray-700">{formatComma(d.approval_amount)}원</span></div>}
                    {d.fee_rate       && <div><span className="text-gray-400">수수료율</span><br/><span className="font-medium text-gray-700">{d.fee_rate}%</span></div>}
                    {d.fee_amount && (
                      <div className="col-span-2 mt-1 bg-white rounded-lg p-2 border border-gray-200 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-gray-400 text-[10px]">매출액(공급가액)</span>
                          <span className="font-bold text-emerald-700 text-sm">{formatComma(d.fee_amount)}원</span>
                        </div>
                        {d.tax_invoice_requested && (
                          <div className="flex items-center justify-between">
                            <span className="text-gray-400 text-[10px]">부가세(10%)</span>
                            <span className="font-semibold text-orange-500 text-xs">{formatComma(Math.round(parseComma(String(d.fee_amount)) * 0.1))}원</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between border-t border-gray-100 pt-1">
                          <span className="text-gray-500 text-[10px] font-bold">실제입금액</span>
                          <span className="font-black text-gray-700 text-sm">
                            {formatComma(d.tax_invoice_requested
                              ? Math.round(parseComma(String(d.fee_amount)) * 1.1)
                              : parseComma(String(d.fee_amount)))}원
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {d.fee_payment_type === 'card' && (
                            <span className="text-[9px] bg-violet-50 text-violet-600 px-1.5 py-0.5 rounded font-bold">카드결제</span>
                          )}
                          {d.tax_invoice_requested
                            ? <span className="text-[9px] bg-amber-50 text-amber-600 px-1.5 py-0.5 rounded font-bold">계산서 희망</span>
                            : <span className="text-[9px] bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded font-bold">계산서 불필요</span>
                          }
                          {d.tax_invoice_issued
                            ? <span className="text-[9px] bg-emerald-50 text-emerald-600 px-1.5 py-0.5 rounded font-bold">발급 완료</span>
                            : (
                              <button type="button"
                                onClick={() => detailField('tax_invoice_issued', true)}
                                className="text-[9px] bg-red-50 text-red-500 px-1.5 py-0.5 rounded font-bold hover:bg-red-100 border border-red-200">
                                발급 대기 → 완료
                              </button>
                            )
                          }
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* 편집 상태 */
                  <div className="grid grid-cols-2 gap-x-2 gap-y-2">
                    <div className="col-span-2">
                      <label className={lbl}>입금 날짜</label>
                      <input type="date" value={d.deposit_date || ''} onChange={e => detailField('deposit_date', e.target.value)} className={inp} />
                    </div>
                    <div><label className={lbl}>기관명</label><input type="text" value={d.deposit_institution || ''} onChange={e => detailField('deposit_institution', e.target.value)} className={inp} placeholder="기관명" /></div>
                    <div><label className={lbl}>상품명</label><input type="text" value={d.deposit_product || ''} onChange={e => detailField('deposit_product', e.target.value)} className={inp} placeholder="상품명" /></div>
                    <div><label className={lbl}>승인금액</label><input type="text"
                      inputMode="numeric"
                      value={d.approval_amount ? formatComma(d.approval_amount) : ''}
                      onChange={e => {
                        const raw = parseComma(e.target.value)
                        const stored = raw > 0 ? String(raw) : ''
                        const rate = parseFloat(String(d.fee_rate || '0')) || 0
                        const newFee = raw > 0 && rate > 0 ? String(Math.round(raw * rate / 100)) : (d.fee_amount || '')
                        const next = { ...local, details: { ...(local.details || {}), approval_amount: stored, fee_amount: newFee } }
                        setLocal(next)
                        schedule({ details: { ...(local.details || {}), approval_amount: stored, fee_amount: newFee } })
                      }} className={inp} placeholder="0원" /></div>
                    <div><label className={lbl}>수수료%</label><input type="text"
                      inputMode="decimal"
                      value={d.fee_rate || ''}
                      onChange={e => {
                        const val = e.target.value.replace(/[^0-9.]/g, '')
                        const rate = parseFloat(val) || 0
                        const amt = parseComma(String(d.approval_amount || '0'))
                        const newFee = amt > 0 && rate > 0 ? String(Math.round(amt * rate / 100)) : (d.fee_amount || '')
                        const next = { ...local, details: { ...(local.details || {}), fee_rate: val, fee_amount: newFee } }
                        setLocal(next)
                        schedule({ details: { ...(local.details || {}), fee_rate: val, fee_amount: newFee } })
                      }} className={inp} placeholder="%" /></div>
                    {/* 매출 귀속 담당자 */}
                    <div className="col-span-2">
                      <label className={lbl}>매출 귀속 담당자 <span className="text-amber-600 font-bold">(성공보수 실적 반영)</span></label>
                      <select
                        value={d.revenue_owner || ''}
                        onChange={e => detailField('revenue_owner', e.target.value)}
                        className={inp}
                      >
                        <option value="">— 담당자 선택 —</option>
                        {revenueOwnerOptions.map(name => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className={lbl}>매출액 <span className="text-emerald-600 font-bold">(공급가액 · 자동산정)</span></label>
                      <div className="relative">
                        <input type="text" readOnly
                          value={d.fee_amount ? formatComma(d.fee_amount) : ''}
                          className="w-full border border-emerald-300 bg-emerald-50 rounded-lg px-3 py-2 text-xs font-bold text-emerald-700 cursor-default focus:outline-none" placeholder="승인금액 × 수수료% 자동계산" />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-500 text-[10px] font-semibold">원</span>
                      </div>
                    </div>
                    {/* 세금계산서 */}
                    <div className="col-span-2 space-y-1.5">
                      <p className="text-[10px] text-gray-500 font-medium mb-1">세금계산서</p>
                      <div className="flex gap-1.5">
                        <button type="button"
                          onClick={() => detailField('tax_invoice_requested', true)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                            d.tax_invoice_requested === true
                              ? 'bg-amber-500 text-white border-amber-500'
                              : 'bg-white text-gray-500 border-gray-300 hover:border-amber-400 hover:text-amber-600'
                          }`}>
                          희망
                        </button>
                        <button type="button"
                          onClick={() => detailFields({ tax_invoice_requested: false, tax_invoice_issued: false })}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                            d.tax_invoice_requested === false
                              ? 'bg-gray-500 text-white border-gray-500'
                              : 'bg-white text-gray-500 border-gray-300 hover:border-gray-500 hover:text-gray-700'
                          }`}>
                          미희망
                        </button>
                      </div>
                      {/* 결제수단: 카드면 세금계산서 자동발급 처리 */}
                      <div className="flex gap-1.5">
                        <button type="button"
                          onClick={() => detailField('fee_payment_type', 'cash')}
                          className={`flex-1 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                            d.fee_payment_type !== 'card'
                              ? 'bg-violet-500 text-white border-violet-500'
                              : 'bg-white text-gray-500 border-gray-300 hover:border-violet-400 hover:text-violet-600'
                          }`}>현금</button>
                        <button type="button"
                          onClick={() => detailFields({ fee_payment_type: 'card', tax_invoice_issued: true })}
                          className={`flex-1 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                            d.fee_payment_type === 'card'
                              ? 'bg-violet-500 text-white border-violet-500'
                              : 'bg-white text-gray-500 border-gray-300 hover:border-violet-400 hover:text-violet-600'
                          }`}>카드 (계산서 자동)</button>
                      </div>
                      {/* 발급완료: 희망·미희망 구분 없이 항상 표시 */}
                      <label className="flex items-center gap-2 cursor-pointer select-none pl-1">
                        <input type="checkbox" checked={!!d.tax_invoice_issued}
                          onChange={e => detailField('tax_invoice_issued', e.target.checked)}
                          className="w-3.5 h-3.5 accent-emerald-500" />
                        <span className="text-xs font-semibold text-emerald-700">발급 완료</span>
                      </label>
                    </div>
                    {/* 실제입금액 */}
                    <div className="col-span-2">
                      <label className={lbl}>실제입금액 <span className="text-gray-400 font-normal">{d.tax_invoice_requested ? '(매출액 + 부가세10%)' : '(부가세 없음)'}</span></label>
                      <div className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3 py-2 text-xs font-bold text-gray-700 cursor-default">
                        {d.fee_amount
                          ? formatComma(d.tax_invoice_requested
                              ? Math.round(parseComma(String(d.fee_amount)) * 1.1)
                              : parseComma(String(d.fee_amount))) + '원'
                          : '—'}
                      </div>
                      {d.tax_invoice_requested && d.fee_amount && (
                        <div className="mt-1.5 bg-white border border-amber-200 rounded-lg px-3 py-1.5 text-[11px] text-gray-500 space-y-0.5">
                          <p className="font-semibold text-amber-700">부가세 내역</p>
                          <p>매출액(공급가액): {formatComma(parseComma(String(d.fee_amount)))}원</p>
                          <p>부가세(10%): {formatComma(Math.round(parseComma(String(d.fee_amount)) * 0.1))}원</p>
                          <p>실제입금액 합계: {formatComma(Math.round(parseComma(String(d.fee_amount)) * 1.1))}원</p>
                        </div>
                      )}
                    </div>
                    {/* 저장하기 버튼 */}
                    <div className="col-span-2 flex justify-end mt-1">
                      <button type="button"
                        onClick={handleFeeSave}
                        disabled={feeSaving || !d.fee_amount}
                        className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors shadow-sm">
                        {feeSaving ? '저장 중…' : feeSaved ? '저장됨' : '저장하기'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {/* 추가 입금 블록들 */}
              {(d.payment_entries || []).map((entry: any, idx: number) => {
                const entryLocked = !!entry.fee_locked
                const entryInp = entryLocked
                  ? 'w-full border border-gray-200 bg-gray-100 rounded-lg px-3 py-2 text-xs text-gray-500 cursor-not-allowed'
                  : inp

                async function saveEntry() {
                  if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
                  const todayStr2 = nowKST().slice(0, 10)
                  const entries: any[] = [...(d.payment_entries || [])]
                  // deposit_date 없으면 오늘로 세팅
                  if (!entries[idx].date) entries[idx] = { ...entries[idx], date: todayStr2 }
                  // 매출 귀속 담당자가 비어 있으면 입력자 본인으로 (케이스 담당자명으로 넘어가 본인 매출에서 빠지는 문제 방지)
                  if (!entries[idx].revenue_owner) {
                    const fallbackOwner = d.revenue_owner || (userRole === 'ops' ? (userName || '') : '')
                    if (fallbackOwner) entries[idx] = { ...entries[idx], revenue_owner: fallbackOwner }
                  }
                  if (!entries[idx].revenue_owner && !window.confirm('매출 귀속 담당자가 선택되지 않았습니다.\n이대로 저장하면 케이스 담당자(' + (c.ops_user_name || '미지정') + ')의 매출로 잡힙니다. 저장할까요?')) return
                  // 이미 지난 달 입금이면 마감(급여 확정) 이후 변경일 수 있어 확인 + 표시
                  const entryMonth = String(entries[idx].date || '').slice(0, 7)
                  if (entryMonth && entryMonth < todayStr2.slice(0, 7)) {
                    if (!window.confirm(entryMonth + ' 입금입니다. 해당 월이 이미 마감(급여 확정)됐다면 대표님께 반영 요청이 필요합니다.\n그래도 저장할까요?')) return
                    entries[idx] = { ...entries[idx], late_entry_at: nowKST() }
                  }
                  if (entries[idx].tax_invoice_requested == null) entries[idx].tax_invoice_requested = false
                  if (entries[idx].tax_invoice_issued == null) entries[idx].tax_invoice_issued = false
                  entries[idx] = { ...entries[idx], fee_locked: true }
                  const mergedDetails2 = { ...(local.details || {}), payment_entries: entries }
                  const next2 = { ...local, details: mergedDetails2 }
                  setLocal(next2)
                  try {
                    const res2 = await fetch(`/api/ops-cases/${c.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ details: mergedDetails2 }),
                    })
                    if (!res2.ok) {
                      const err2 = await res2.json().catch(() => ({}))
                      alert(`저장 실패: ${err2?.error || res2.status}`)
                      return
                    }
                    savePatch({ details: mergedDetails2 })
                  } catch {
                    alert('네트워크 오류로 저장에 실패했습니다.')
                  }
                }

                async function unlockEntry() {
                  const entries: any[] = [...(d.payment_entries || [])]
                  entries[idx] = { ...entries[idx], fee_locked: false }
                  const mergedDetails2 = { ...(local.details || {}), payment_entries: entries }
                  setLocal({ ...local, details: mergedDetails2 })
                  await fetch(`/api/ops-cases/${c.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ details: mergedDetails2 }),
                  })
                  savePatch({ details: mergedDetails2 })
                }

                return (
                <div key={entry.id || idx} className={`border rounded-xl p-3 ${entryLocked ? 'bg-blue-50/50 border-blue-200' : 'bg-blue-50 border-blue-200'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <p className="text-[10px] font-bold text-blue-700">{idx + 2}차 입금</p>
                      {entryLocked && <span className="text-[9px] bg-blue-500 text-white px-1.5 py-0.5 rounded-full font-bold">잠금</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {entryLocked && (isCeo) && (
                        <button type="button" onClick={unlockEntry}
                          className="text-[9px] text-orange-500 hover:text-orange-700 font-bold border border-orange-300 rounded px-1.5 py-0.5">
                          해제
                        </button>
                      )}
                      {(!entryLocked || isCeo) && (
                        <button type="button"
                          onClick={() => {
                            if (entryLocked && !window.confirm('저장된 입금내역을 삭제하시겠습니까?')) return
                            const entries: any[] = (d.payment_entries || []).filter((_: any, i: number) => i !== idx)
                            immediateDetailFields({ payment_entries: entries })
                          }}
                          className={`text-[10px] font-bold ${entryLocked ? 'text-orange-400 hover:text-red-600' : 'text-red-400 hover:text-red-600'}`}>
                          {entryLocked ? '🔓 삭제(대표)' : '✕ 삭제'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-2">
                    <div className="col-span-2">
                      <label className={lbl}>입금 날짜</label>
                      <input type="date" value={entry.date || ''} disabled={entryLocked} onChange={e => {
                        const entries: any[] = [...(d.payment_entries || [])]
                        entries[idx] = { ...entries[idx], date: e.target.value }
                        detailField('payment_entries', entries)
                      }} className={entryInp} />
                    </div>
                    <div><label className={lbl}>기관명</label><input type="text" value={entry.institution || ''} disabled={entryLocked} onChange={e => {
                      const entries: any[] = [...(d.payment_entries || [])]
                      entries[idx] = { ...entries[idx], institution: e.target.value }
                      detailField('payment_entries', entries)
                    }} className={entryInp} placeholder="기관명" /></div>
                    <div><label className={lbl}>상품명</label><input type="text" value={entry.product || ''} disabled={entryLocked} onChange={e => {
                      const entries: any[] = [...(d.payment_entries || [])]
                      entries[idx] = { ...entries[idx], product: e.target.value }
                      detailField('payment_entries', entries)
                    }} className={entryInp} placeholder="상품명" /></div>
                    <div><label className={lbl}>승인금액</label><input type="text" value={entry.approval_amount || ''} disabled={entryLocked} onChange={e => {
                      const entries: any[] = [...(d.payment_entries || [])]
                      const amt = parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0
                      const rate = parseFloat(String(entries[idx].fee_rate || '0')) || 0
                      entries[idx] = { ...entries[idx], approval_amount: e.target.value, ...(amt > 0 && rate > 0 ? { fee_amount: String(Math.round(amt * rate / 100)) } : {}) }
                      detailField('payment_entries', entries)
                    }} className={entryInp} placeholder="0원" /></div>
                    <div><label className={lbl}>수수료%</label><input type="text" value={entry.fee_rate || ''} disabled={entryLocked} onChange={e => {
                      const entries: any[] = [...(d.payment_entries || [])]
                      const rate = parseFloat(e.target.value) || 0
                      const amt = parseInt(String(entries[idx].approval_amount || '0').replace(/[^0-9]/g, ''), 10) || 0
                      entries[idx] = { ...entries[idx], fee_rate: e.target.value, ...(amt > 0 && rate > 0 ? { fee_amount: String(Math.round(amt * rate / 100)) } : {}) }
                      detailField('payment_entries', entries)
                    }} className={entryInp} placeholder="%" /></div>
                    <div className="col-span-2">
                      <label className={lbl}>매출 귀속 담당자 <span className="text-amber-600 font-bold">(성공보수 실적 반영)</span></label>
                      <select value={entry.revenue_owner || ''} disabled={entryLocked} onChange={e => {
                        const entries: any[] = [...(d.payment_entries || [])]
                        entries[idx] = { ...entries[idx], revenue_owner: e.target.value }
                        detailField('payment_entries', entries)
                      }} className={entryInp}>
                        <option value="">— 담당자 선택 —</option>
                        {revenueOwnerOptions.map(name => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className={lbl}>매출액 <span className="text-blue-600 font-bold">(공급가액)</span></label>
                      {entryLocked ? (
                        <div className="w-full border border-blue-300 bg-blue-50 rounded-lg px-3 py-2 text-xs font-bold text-blue-700 cursor-default">
                          {entry.fee_amount ? formatComma(entry.fee_amount) + '원' : '—'}
                        </div>
                      ) : (
                        <input type="text" value={entry.fee_amount || ''} onChange={e => {
                          const entries: any[] = [...(d.payment_entries || [])]
                          entries[idx] = { ...entries[idx], fee_amount: e.target.value }
                          detailField('payment_entries', entries)
                        }} className={inp} placeholder="0원" />
                      )}
                    </div>
                    {/* 세금계산서 */}
                    <div className="col-span-2 space-y-1.5">
                      {entryLocked ? (
                        /* 잠금 상태: 읽기전용 표시 + 발급완료 버튼 */
                        <div className="flex flex-wrap items-center gap-1.5">
                          {entry.payment_type === 'card' && (
                            <span className="text-[9px] bg-violet-50 text-violet-600 px-1.5 py-0.5 rounded font-bold">카드결제</span>
                          )}
                          {entry.tax_invoice_requested
                            ? <span className="text-[9px] bg-amber-50 text-amber-600 px-1.5 py-0.5 rounded font-bold">계산서 희망</span>
                            : <span className="text-[9px] bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded font-bold">계산서 불필요</span>
                          }
                          {entry.tax_invoice_issued
                            ? <span className="text-[9px] bg-emerald-50 text-emerald-600 px-1.5 py-0.5 rounded font-bold">발급 완료</span>
                            : (
                              <button type="button"
                                onClick={() => {
                                  const entries: any[] = [...(d.payment_entries || [])]
                                  entries[idx] = { ...entries[idx], tax_invoice_issued: true }
                                  detailField('payment_entries', entries)
                                }}
                                className="text-[9px] bg-red-50 text-red-500 px-1.5 py-0.5 rounded font-bold hover:bg-red-100 border border-red-200">
                                발급 대기 → 완료
                              </button>
                            )
                          }
                        </div>
                      ) : (
                        /* 편집 상태 */
                        <>
                          <p className="text-[10px] text-gray-500 font-medium mb-1">세금계산서</p>
                          <div className="flex gap-1.5">
                            <button type="button"
                              onClick={() => {
                                const entries: any[] = [...(d.payment_entries || [])]
                                entries[idx] = { ...entries[idx], tax_invoice_requested: true }
                                detailField('payment_entries', entries)
                              }}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                entry.tax_invoice_requested === true
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : 'bg-white text-gray-500 border-gray-300 hover:border-amber-400 hover:text-amber-600'
                              }`}>
                              희망
                            </button>
                            <button type="button"
                              onClick={() => {
                                const entries: any[] = [...(d.payment_entries || [])]
                                entries[idx] = { ...entries[idx], tax_invoice_requested: false, tax_invoice_issued: false }
                                detailField('payment_entries', entries)
                              }}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                entry.tax_invoice_requested === false
                                  ? 'bg-gray-500 text-white border-gray-500'
                                  : 'bg-white text-gray-500 border-gray-300 hover:border-gray-500 hover:text-gray-700'
                              }`}>
                              미희망
                            </button>
                          </div>
                          {/* 결제수단: 카드면 계산서 자동발급 */}
                          <div className="flex gap-1.5">
                            <button type="button"
                              onClick={() => {
                                const entries: any[] = [...(d.payment_entries || [])]
                                entries[idx] = { ...entries[idx], payment_type: 'cash' }
                                detailField('payment_entries', entries)
                              }}
                              className={`flex-1 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                                entry.payment_type !== 'card'
                                  ? 'bg-violet-500 text-white border-violet-500'
                                  : 'bg-white text-gray-500 border-gray-300 hover:border-violet-400 hover:text-violet-600'
                              }`}>현금</button>
                            <button type="button"
                              onClick={() => {
                                const entries: any[] = [...(d.payment_entries || [])]
                                entries[idx] = { ...entries[idx], payment_type: 'card', tax_invoice_issued: true }
                                detailField('payment_entries', entries)
                              }}
                              className={`flex-1 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                                entry.payment_type === 'card'
                                  ? 'bg-violet-500 text-white border-violet-500'
                                  : 'bg-white text-gray-500 border-gray-300 hover:border-violet-400 hover:text-violet-600'
                              }`}>카드 (계산서 자동)</button>
                          </div>
                          {/* 발급완료: 희망·미희망 구분 없이 항상 표시 */}
                          <label className="flex items-center gap-2 cursor-pointer select-none pl-1 mt-1">
                            <input type="checkbox"
                              checked={!!entry.tax_invoice_issued}
                              onChange={e => {
                                const entries: any[] = [...(d.payment_entries || [])]
                                entries[idx] = { ...entries[idx], tax_invoice_issued: e.target.checked }
                                detailField('payment_entries', entries)
                              }}
                              className="w-3.5 h-3.5 accent-emerald-500" />
                            <span className="text-xs font-semibold text-emerald-700">발급 완료</span>
                          </label>
                        </>
                      )}
                    </div>
                    {/* 실제입금액 */}
                    {entry.fee_amount && (
                      <div className="col-span-2 bg-white rounded-lg p-2 border border-gray-200 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-gray-400 text-[10px]">매출액(공급가액)</span>
                          <span className="font-bold text-blue-700 text-sm">{formatComma(entry.fee_amount)}원</span>
                        </div>
                        {entry.tax_invoice_requested && (
                          <div className="flex items-center justify-between">
                            <span className="text-gray-400 text-[10px]">부가세(10%)</span>
                            <span className="font-semibold text-orange-500 text-xs">{formatComma(Math.round(parseComma(String(entry.fee_amount)) * 0.1))}원</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between border-t border-gray-100 pt-1">
                          <span className="text-gray-500 text-[10px] font-bold">실제입금액</span>
                          <span className="font-black text-gray-700 text-sm">
                            {formatComma(entry.tax_invoice_requested
                              ? Math.round(parseComma(String(entry.fee_amount)) * 1.1)
                              : parseComma(String(entry.fee_amount)))}원
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                  {/* 저장하기 버튼 */}
                  {!entryLocked && (
                    <div className="mt-3 flex justify-end">
                      <button type="button" onClick={saveEntry}
                        disabled={!entry.fee_amount}
                        className="px-4 py-1.5 rounded-lg text-xs font-bold bg-blue-500 hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors shadow-sm">
                        저장하기
                      </button>
                    </div>
                  )}
                </div>
                )
              })}
            </div>
          </div>

          {/* 착수금 */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">착수금</span>
              <div className="flex-1 h-px bg-gray-100" />
            </div>

            {/* 환불없이 계약 뱃지 (영업팀이 체크한 경우) */}
            {(local.customers?.details?.no_refund || d.no_refund) && (
              <div className="mb-2 inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                <span className="text-red-500 text-sm"></span>
                <span className="text-xs font-bold text-red-700">환불없이 계약</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-x-2 gap-y-2">
              <div><label className={lbl}>계약금(VAT미포함)</label><input type="text" value={d.contract_amount_vat || ''} onChange={e => detailField('contract_amount_vat', e.target.value)} className={inp} placeholder="0원" /></div>
              <div><label className={lbl}>입금액(VAT포함)</label><input type="text" value={d.deposit_amount_vat || ''} onChange={e => detailField('deposit_amount_vat', e.target.value)} className={inp} placeholder="0원" /></div>
              <div><label className={lbl}>미입금액(VAT미포함)</label><input type="text" value={d.unpaid_amount || ''} onChange={e => detailField('unpaid_amount', e.target.value)} className={inp} placeholder="0원" /></div>
              <div><label className={lbl}>착수금 세금계산서 희망</label>
                <select value={d.tax_invoice || ''} onChange={e => immediateDetailFields({ tax_invoice: e.target.value })} className={inp}>
                  <option value="">— 미정 —</option>
                  <option value="희망">희망</option>
                  <option value="미희망">미희망</option>
                </select>
              </div>
              <div><label className={lbl}>착수금 세금계산서 발급 완료</label>
                <button
                  type="button"
                  onClick={() => immediateDetailFields({ tax_invoice_completed: !d.tax_invoice_completed })}
                  className={`w-full rounded-lg px-3 py-2 text-xs font-bold border transition-colors ${
                    d.tax_invoice_completed
                      ? 'bg-emerald-500 text-white border-emerald-500'
                      : 'bg-white text-gray-500 border-gray-300 hover:border-emerald-400 hover:text-emerald-600'
                  }`}
                >
                  {d.tax_invoice_completed ? '🧾 발급 완료 ✓' : '🧾 발급 완료 처리'}
                </button>
              </div>
              <div><label className={lbl}>수수료율</label>
                <div className="relative">
                  <input type="text" value={d.commission_rate || ''} onChange={e => detailField('commission_rate', e.target.value)} className={inp + ' pr-5'} placeholder="%" />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs">%</span>
                </div>
              </div>
            </div>
          </div>

          {/* 결제방식 */}
          <div>
            <label className={lbl}>결제방식</label>
            <div className="flex gap-2 mt-1">
              {[{ key: 'has_cash', label: '현금' }, { key: 'has_card', label: '카드' }].map(opt => (
                <button key={opt.key} type="button" onClick={() => {
                  const newVal = !local.details?.[opt.key]
                  if (opt.key === 'has_card' && newVal) {
                    immediateDetailFields({ has_card: true, tax_invoice: '희망', tax_invoice_completed: true })
                  } else {
                    toggleDetail(opt.key)
                  }
                }}
                  className={`px-3 py-1 rounded text-xs font-medium border transition-colors ${
                    d[opt.key] ? 'bg-violet-500 text-white border-violet-500' : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
                  }`}>{opt.label}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── 환불·정산 (해지 시 얼마 나가야 하는지 + 교부 날짜·시간) ── */}
      {activeDetailTab === '환불·정산' && (
        <RefundTab
          caseId={c.id}
          company={d.biz_name || local.customers?.details?.company || local.customers?.name || ''}
          custDetails={local.customers?.details || {}}
          opsDetails={local.details || {}}
          onSave={(patch) => {
            const merged = { ...(local.details || {}), ...patch }
            setLocal(prev => ({ ...prev, details: { ...(prev.details || {}), ...patch } }))
            savePatch({ details: merged })
          }}
        />
      )}

      {/* ── 여신구분 ── */}
      {activeDetailTab === '여신구분' && (
        <CreditReportTab
          caseId={c.id}
          pdfs={['credit', 'etc'].flatMap(slot => ((d.consulting_docs?.[slot]?.files || []) as any[]).filter(f => /\.pdf$/i.test(f.fileName || f.path || '')).map(f => ({ path: f.path, fileName: f.fileName || '', slot })))}
          savedReport={d.credit_report || null}
          onSaveReport={(report, file) => {
            const docs: any = { ...(local.details?.consulting_docs || {}) }
            if (file) { const cur = docs.credit || {}; docs.credit = { ...cur, none: false, files: [...(cur.files || []), file] } }
            const merged = { ...(local.details || {}), credit_report: report, ...(file ? { consulting_docs: docs } : {}) }
            setLocal({ ...local, details: merged })
            savePatch({ details: merged })
          }}
        />
      )}

      {/* ── 주황이 지시 — 자료·스크립트 작성 요청 (1~12번 + 재무제표 분석·보고서·사업계획서) ── */}
      {activeDetailTab === '주황이 지시' && (
        <>
        {!d.biz_name && <p className="mb-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">사업자등록증상 상호가 비어 있어 자료 파일 이름에 업체명이 빠집니다. [기관ID/PW] 탭에서 적어 주세요.</p>}
        <AgentCommandPanel
          businesses={Array.isArray(d.businesses) && d.businesses.length ? [{ id: 'main', name: d.biz_name || d.incall_journal?.company || local.customers?.details?.company || '사업장 1' }, ...d.businesses.map((b: any, i: number) => ({ id: b.id, name: b.name || `사업장 ${i + 2}` }))] : []}
          repName={d.biz_info?.ceo || d.incall_journal?.representative || local.customers?.name || ''}
          caseId={c.id}
          companyName={local.customers?.details?.company || local.customers?.name || ''}
          contractDate={String(local.customers?.details?.contract_date || '').slice(0, 10)}
          outputs={Array.isArray(d.agent_docs) ? d.agent_docs : []}
          receivedAt={d.docs_received_at || null}
          onDocsChange={(docs) => setLocal(prev => ({ ...prev, details: { ...(prev.details || {}), agent_docs: docs } }))}
          onReceived={(at) => {
            const merged = { ...(local.details || {}), docs_received_at: at }
            setLocal(prev => ({ ...prev, details: { ...(prev.details || {}), docs_received_at: at } }))
            savePatch({ details: merged })
          }}
        />
        </>
      )}

      {/* ── 지원사업 — 이 대표가 해당될 수 있는 지원금·정책자금(내부 전용) ── */}
      {activeDetailTab === '지원사업' && <SupportMatch caseId={c.id} />}

      {/* ── 고객서류 (재무제표·신분증·부가세증명·완납증명·특허 등 보관) ── */}
      {activeDetailTab === '고객서류' && (
        <ConsultingReportTab
          businesses={Array.isArray(d.businesses) ? d.businesses : []}
          caseId={c.id}
          companyName={d.biz_name || local.customers?.details?.company || local.customers?.name || ''}
          incall={{ ...(local.customers?.details || {}), ...(d.incall_journal || {}), representative: d.incall_journal?.representative || local.customers?.name || '' }}
          credit={d.credit_report || null}
          savedDocs={d.consulting_docs || null}
          savedReport={d.consulting_report || null}
          receivedAt={d.docs_received_at || null}
          onSave={(patch) => {
            const merged = { ...(local.details || {}), ...patch }
            setLocal(prev => ({ ...prev, details: { ...(prev.details || {}), ...patch } }))
            savePatch({ details: merged })
          }}
        />
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// OpsCard (기관별 그룹용, 동시진행 기관 표시)
// ──────────────────────────────────────────────────────────────────────
// 환불/종료 계열 상태 표기 통일 (영문 키·한글 키 혼용 방지)
const STAGE_FIX: Record<string, { label: string; color: string }> = {
  refunded: { label: '환불', color: 'bg-rose-500' }, '환불': { label: '환불', color: 'bg-rose-500' },
  '종료': { label: '종료', color: 'bg-slate-500' }, '완료': { label: '완료', color: 'bg-emerald-600' }, completed: { label: '완료', color: 'bg-emerald-600' },
}

function OpsCard({ c, isOpen, onToggle, onScriptToggle }: {
  c: OpsCase; isOpen: boolean
  onToggle: (id: string) => void
  onScriptToggle: (id: string, val: boolean) => void
}) {
  const allStages     = [...PIPELINE_STAGES, ...OVERALL_STAGES]
  const overallStage  = STAGE_FIX[c.progress_stage] || allStages.find(s => s.key === c.progress_stage)
  const directStage   = c.details?.direct_stage   || ''
  const indirectStage = c.details?.indirect_stage  || ''
  const directInfo    = allStages.find(s => s.key === directStage)
  const indirectInfo  = allStages.find(s => s.key === indirectStage)
  const companyName   = c.customers?.details?.company || c.customers?.name || '—'
  const repName       = c.customers?.representative || c.customers?.details?.representative || ''
  const phone         = c.customers?.phone || ''
  const scriptSent    = c.details?.script_sent || false
  const opsUser       = c.ops_user_name || ''

  const allInstitutions = (c.institution || '').split(',').map((s: string) => s.trim()).filter(Boolean)
  const directInsts   = allInstitutions.filter(i => !INDIRECT_SET.has(i))
  const indirectInsts = allInstitutions.filter(i => INDIRECT_SET.has(i))

  // 경고 뱃지 (홀딩, 핸들링, 승인대기)
  const warningBadges = [
    c.details?.is_holding && '홀딩',
    c.progress_stage === '환불예정' && '환불예정',
    c.progress_stage === '종료예정' && '종료예정',
    c.details?.handling_no_contact && '연락안됨',
    c.details?.handling_no_fit     && '곳없음',
    c.details?.handling_mindless   && '무지성',
  ].filter(Boolean) as string[]

  const isAbsorbed = ['absorbed','completed','종료','완료','환불','refunded'].includes(c.progress_stage)
  // 흡수 필요 여부
  const needsAbsorb = !isAbsorbed
  // 착수금 세금계산서 미발급
  const needsTaxInvoiceDown = c.details?.tax_invoice === '희망' && !c.details?.tax_invoice_completed
  // 수수료 세금계산서 미발급 (잠금된 항목에 한해서만 체크)
  const feeEntries: any[] = c.details?.payment_entries || []
  const hasSavedFeeEntry = (!!c.details?.fee_locked && !!c.details?.fee_amount) ||
    feeEntries.some((e: any) => !!e.fee_amount && !!e.fee_locked)
  const needsTaxInvoiceFee = hasSavedFeeEntry && (
    (!!c.details?.fee_locked && !c.details?.tax_invoice_issued) ||
    feeEntries.some((e: any) => !!e.fee_amount && !!e.fee_locked && !e.tax_invoice_issued)
  )
  const needsTaxInvoiceBadge = needsTaxInvoiceDown || needsTaxInvoiceFee
  // 컨설팅 자료 미전송 — 종료/완료/환불만 제외 (absorbed는 아직 자료 미전송일 수 있음)
  const needsConsulting = !c.details?.consulting_sent &&
    !['종료','완료','환불','refunded','completed'].includes(c.progress_stage)

  const isMonthlyCard = c.details?.contract_type === '월정기권'
  const hasCertUpsell = Array.isArray(c.customers?.details?.cert_upsells) && c.customers.details.cert_upsells.length > 0
  // 새 계약(1년 관리비 선금·잔금) vs 기존(수수료·착수금) 구분 — 새 계약은 초록 카드 + '선금잔금' 배지, 기존은 흰 카드 + '수수료' 배지
  const isNewContract = !isMonthlyCard && !!prepayDeal(c.customers?.details)
  const isOldFeeCard = !isMonthlyCard && !isNewContract
  const cd: any = c.customers?.details || {}
  const balTotal = n0(cd.contract_fee)
  const balPaid = (n0(cd.net_paid) || (cd.vat_included ? Math.round(n0(cd.payment_amount) / 1.1) : n0(cd.payment_amount))) + Math.round((Array.isArray(cd.extra_counts) ? cd.extra_counts : []).reduce((s: number, e: any) => s + (parseFloat(String(e?.amount ?? 0).replace(/[^0-9.-]/g, '')) || 0), 0))
  // 옛 계약도 착수금을 덜 받았으면 남은 금액을 띄운다
  const balRemain = !isMonthlyCard && balTotal > 0 ? Math.max(0, balTotal - balPaid) : 0
  const hasBalPay = Array.isArray(cd.extra_counts) && cd.extra_counts.length > 0
  const balDone = !isMonthlyCard && balTotal > 0 && (balRemain <= 0 || cd.balance_done === true)
  const showBal = !isMonthlyCard && balTotal > 0 && !cd.balance_removed && !cd.is_cancelled && (isNewContract || hasBalPay || (balRemain > 0 && !balDone))

  return (
    <div
      className={`border rounded-xl p-2 cursor-pointer hover:shadow-md transition-all relative flex flex-col ${
        hasCertUpsell
          ? isOpen ? 'bg-teal-50 ring-2 ring-teal-500 border-teal-400' : 'bg-teal-50 border-teal-300 hover:border-teal-500'
          : isMonthlyCard
          ? isOpen ? 'bg-purple-50 ring-2 ring-purple-400 border-purple-300' : 'bg-purple-50 border-purple-200 hover:border-purple-400'
          : isNewContract
          ? isOpen ? 'bg-emerald-50 ring-2 ring-emerald-500 border-emerald-400' : 'bg-emerald-50 border-emerald-300 hover:border-emerald-500'
          : isOpen ? 'bg-white ring-2 ring-violet-400 border-violet-300' : 'bg-white border-gray-200 hover:border-violet-300'
      }`}
      onClick={() => onToggle(c.id)}
    >
      {/* ① 담당자명 + 뱃지 — 고정 높이 1줄 */}
      <div className="min-h-[14px] flex flex-wrap items-center gap-1 mb-0.5">
        {isMonthlyCard && (
          <span className="text-[7px] font-bold bg-purple-500 text-white px-1 rounded leading-tight shrink-0">월정기</span>
        )}
        {isNewContract && (
          <span className="text-[7px] font-bold bg-emerald-600 text-white px-1 rounded leading-tight shrink-0">선금잔금</span>
        )}
        {isOldFeeCard && (
          <span className="text-[7px] font-bold bg-gray-500 text-white px-1 rounded leading-tight shrink-0">수수료</span>
        )}
        {showBal && (
          balDone
            ? <span className={`text-[7px] font-bold ${isNewContract ? 'bg-emerald-800 text-white' : 'bg-gray-200 text-gray-700'} px-1 rounded leading-tight shrink-0`}>잔금완료</span>
            : <span className={`text-[7px] font-bold ${isNewContract ? 'bg-rose-500 text-white' : 'bg-orange-500 text-white'} px-1 rounded leading-tight shrink-0`}>잔금 {Math.round(balRemain / 10000).toLocaleString()}만</span>
        )}
        {needsAbsorb && (
          <span className="text-[7px] font-bold bg-indigo-500 text-white px-1 rounded leading-tight shrink-0">흡수</span>
        )}
        {/* 계산서 빨간 배지는 없앰 — 세금계산서는 대표가 카톡방에서 한 번에 처리 (2026-12-22 대표 지시) */}
        {needsConsulting && (
          <span className="text-[7px] font-bold bg-amber-500 text-white px-1 rounded leading-tight shrink-0">자료</span>
        )}
        {Array.isArray(c.details?.businesses) && c.details.businesses.length > 0 && (
          <span className="text-[7px] font-bold bg-indigo-600 text-white px-1 rounded leading-tight shrink-0">사업장 {c.details.businesses.length + 1}개</span>
        )}
        {hasCertUpsell && (
          <span className="text-[7px] font-bold bg-teal-600 text-white px-1 rounded leading-tight shrink-0">인증추가</span>
        )}
      </div>

      {/* ② 업체명 — 네모 박스 */}
      <div className="min-h-[58px] py-1 flex flex-col items-center justify-center border border-gray-300 rounded-lg bg-gray-50 px-1.5 mt-0.5">
        <p className="font-bold text-[#1B2A45] text-[11px] leading-tight text-center break-all line-clamp-2 w-full"
          style={{ wordBreak: 'break-all', overflowWrap: 'anywhere' }}>
          {companyName}
        </p>
        {repName && <p className="text-[9px] text-gray-400 truncate w-full text-center leading-tight mt-0.5">{repName}</p>}
      </div>

      {/* ④ 전화번호 — 1줄 고정 */}
      <div className="h-[14px] flex items-center justify-center mt-0.5">
        <p className="text-[9px] text-gray-400 font-mono">{phone ? formatPhone(phone) : <span className="text-gray-200">—</span>}</p>
      </div>

      {/* ⑤ 전체 진행현황 — 1줄 고정 */}
      {/* 영문 key → 한글 label 직접 매핑 (OVERALL_STAGES 조회 실패 방어) */}
      {(() => {
        const LABEL_MAP: Record<string, { label: string; color: string }> = {
          absorbed:  { label: '흡수완료', color: 'bg-emerald-500' },
          completed: { label: '완료',     color: 'bg-emerald-700' },
          assigned:  { label: '신규배정', color: 'bg-sky-500' },
        }
        const stage = overallStage
          ? { label: overallStage.label, color: overallStage.color }
          : LABEL_MAP[c.progress_stage] ?? (c.progress_stage ? { label: c.progress_stage, color: 'bg-gray-400' } : null)
        return (
        <div className="h-[20px] flex items-center justify-center mt-1">
            {stage ? (
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold text-white ${stage.color}`}>
                {stage.label}
              </span>
            ) : (
              <span className="text-[9px] text-gray-200">—</span>
            )}
          </div>
        )
      })()}

      {/* ⑧ 인증사업 (선택된 경우만) */}
      {certOf(c).length > 0 && (
        <div className="h-[18px] flex items-center justify-center gap-1 mt-0.5">
          <span className="text-[8px] font-bold text-teal-500 shrink-0">인증</span>
          <span className="text-[8px] text-teal-700 font-medium truncate" title={certOf(c).map(x => `${x} · ${certStatus(c, x)}`).join(', ')}>{certOf(c).map(x => certLabel(c, x)).join('·')}</span>
        </div>
      )}

      {/* 경고 뱃지 (있을 때만, 높이 변동 허용) */}
      {warningBadges.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-0.5 justify-center">
          {warningBadges.map(b => (
            <span key={b} className="text-[8px] bg-orange-50 text-orange-500 border border-orange-200 px-1 py-0.5 rounded font-bold">{b}</span>
          ))}
        </div>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// CaseListRow (환불/종료용 리스트 행) — 레거시, CaseCard로 교체됨
// ──────────────────────────────────────────────────────────────────────
function CaseListRow({ c, onToggle, isOpen }: { c: OpsCase; onToggle: (id: string) => void; isOpen: boolean }) {
  const companyName = c.customers?.details?.company || c.customers?.name || '—'
  const stage = PIPELINE_STAGES.find(s => s.key === c.progress_stage)
  const latestTimeline = c.timeline && c.timeline.length > 0 ? c.timeline[c.timeline.length - 1] : null

  return (
    <div
      className={`bg-white border rounded-xl px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:border-violet-300 transition-colors ${
        isOpen ? 'ring-2 ring-violet-400 border-violet-300' : 'border-gray-200'
      }`}
      onClick={() => onToggle(c.id)}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-[#1B2A45] text-sm" style={{ wordBreak: 'break-all' }}>{companyName}</span>
          {(() => { const rep = c.customers?.representative || c.customers?.details?.representative || ''; return rep && rep !== companyName ? <span className="text-xs text-gray-400">{rep}</span> : null })()}
          <span className="text-[10px] text-gray-400 font-mono">{formatPhone(c.customers?.phone || '')}</span>
        </div>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          {c.institution && <span className="text-[10px] text-gray-500">{c.institution}</span>}
          {latestTimeline && (
            <span className="text-[10px] text-gray-400">
              {formatKST(latestTimeline.created_at || latestTimeline.date || '').date} — {(latestTimeline.content || latestTimeline.text || '').slice(0, 30)}
            </span>
          )}
          {c.ops_user_name && <span className="text-[10px] text-violet-500">{c.ops_user_name}</span>}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {c.details?.approval_amount && (
          <span className="text-[10px] text-emerald-600 font-medium">{c.details.approval_amount}</span>
        )}
        {stage ? (
          <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold text-white ${stage.color}`}>{stage.label}</span>
        ) : (
          <span className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold bg-gray-100 text-gray-600">{c.progress_stage || '—'}</span>
        )}
        <span className="text-gray-300 text-xs">›</span>
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// CaseCard (환불/종료용 카드형)
// ──────────────────────────────────────────────────────────────────────
function CaseCard({ c, onToggle, isOpen, cardType }: {
  c: OpsCase
  onToggle: (id: string) => void
  isOpen: boolean
  cardType: 'refund' | 'completed'
}) {
  const companyName = c.customers?.details?.company || c.customers?.name || '—'
  // 이동 날짜: timeline에서 환불/종료 변경 기록 찾기, 없으면 updated_at
  const movedTimeline = (c.timeline || []).slice().reverse().find((e: any) => {
    const txt = (e.content || e.text || '').toLowerCase()
    return cardType === 'refund' ? txt.includes('환불') : (txt.includes('종료') || txt.includes('완료'))
  })
  const movedDate = movedTimeline
    ? formatKST(movedTimeline.created_at || movedTimeline.date || '').date
    : formatKST(c.updated_at || '').date

  const stageBg  = cardType === 'refund' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
  const borderOn = cardType === 'refund' ? 'ring-2 ring-rose-400 border-rose-300' : 'ring-2 ring-emerald-400 border-emerald-300'
  const borderOff = cardType === 'refund' ? 'border-gray-200 hover:border-rose-300' : 'border-gray-200 hover:border-emerald-300'

  return (
    <div
      className={`bg-white border rounded-xl p-2.5 cursor-pointer hover:shadow-md transition-all text-center relative ${isOpen ? borderOn : borderOff}`}
      onClick={() => onToggle(c.id)}
    >
      {/* 스테이지 뱃지 */}
      <div className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold mb-1 ${stageBg}`}>
        {cardType === 'refund' ? '환불' : '종료'}
      </div>
      {/* 업체명 */}
      <p className="font-bold text-[#1B2A45] text-[11px] leading-snug break-all" style={{ wordBreak: 'break-all' }}>
        {companyName}
      </p>
      {/* 대표자 */}
      <p className="text-[10px] text-gray-400 mt-0.5">{c.customers?.name}</p>
      {/* 기관 */}
      {c.institution && (
        <p className="text-[9px] text-violet-500 mt-0.5 font-medium">{c.institution.split(',')[0].trim()}</p>
      )}
      {/* 이동 날짜 */}
      <div className={`mt-1.5 inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded ${cardType === 'refund' ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
        {movedDate || '—'}
      </div>
      {/* 담당자 */}
      {c.ops_user_name && (
        <p className="text-[9px] text-gray-400 mt-0.5">{c.ops_user_name}</p>
      )}
      {/* 승인금액 */}
      {c.details?.approval_amount && (
        <p className="text-[9px] text-emerald-600 font-semibold mt-0.5">{c.details.approval_amount}</p>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// DashboardOverview
// ──────────────────────────────────────────────────────────────────────
function DashboardOverview({ cases }: { cases: OpsCase[] }) {
  const [selectedInst, setSelectedInst] = useState<string | null>(null)

  const activeCases    = cases.filter(c => ACTIVE_STAGE_KEYS.has(c.progress_stage) || (!REFUND_STAGE_KEYS.has(c.progress_stage) && !COMPLETED_STAGE_KEYS.has(c.progress_stage) && !c.is_refund && !c.is_completed))
  const refundCases    = cases.filter(c => REFUND_STAGE_KEYS.has(c.progress_stage) || c.is_refund)
  const completedCases = cases.filter(c => COMPLETED_STAGE_KEYS.has(c.progress_stage) || c.is_completed)

  const now = new Date()
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const monthCases = completedCases.filter(c => (c.details?.contract_date || c.updated_at || '').startsWith(thisMonth))
  const monthRevenue = monthCases.reduce((s, c) => {
    const v = parseFloat((c.details?.deposit_amount || c.details?.contract_amount || '0').replace(/[^0-9.]/g, ''))
    return s + (isNaN(v) ? 0 : v)
  }, 0)

  // 신취 예정 현황 (소진공 신취 포함 케이스)
  const shintwiCases = activeCases.filter(c =>
    (c.institution || '').split(',').map((s: string) => s.trim()).includes('소진공(신취)')
  )
  const shintwiByStage: Record<string, number> = {}
  shintwiCases.forEach(c => {
    const stage = c.details?.direct_stage || c.progress_stage || '진행중'
    shintwiByStage[stage] = (shintwiByStage[stage] || 0) + 1
  })

  // 기관별 분포
  const instMap: Record<string, number> = {}
  activeCases.forEach(c => {
    const insts = (c.institution || '').split(',').map((s: string) => s.trim()).filter(Boolean)
    insts.forEach(inst => { instMap[inst] = (instMap[inst] || 0) + 1 })
  })
  const instEntries = ALL_INST_ORDER.filter(i => instMap[i] > 0).map(i => ({ inst: i, count: instMap[i] }))

  // 단계별 분포 (top5)
  const stageMap: Record<string, number> = {}
  activeCases.forEach(c => { stageMap[c.progress_stage] = (stageMap[c.progress_stage] || 0) + 1 })
  const stageEntries = Object.entries(stageMap).sort((a, b) => b[1] - a[1]).slice(0, 6)

  // 본인 매출 계산
  const allMonthRevenue = monthCases.reduce((s, c) => {
    const v = parseFloat((c.details?.deposit_amount || c.details?.contract_amount || '0').replace(/[^0-9.]/g, ''))
    return s + (isNaN(v) ? 0 : v)
  }, 0)
  const totalAllRevenue = completedCases.reduce((s, c) => {
    const v = parseFloat((c.details?.deposit_amount || c.details?.contract_amount || '0').replace(/[^0-9.]/g, ''))
    return s + (isNaN(v) ? 0 : v)
  }, 0)

  return (
    <div className="space-y-4">
      {/* 통계 카드 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: '전체 케이스', value: cases.length, color: 'text-[#1B2A45]', bg: 'bg-[#1B2A45]/5' },
          { label: '진행중', value: activeCases.length, color: 'text-amber-600', bg: 'bg-amber-50' },
          { label: '이번달 종료', value: monthCases.length, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          { label: '환불', value: refundCases.length, color: 'text-rose-500', bg: 'bg-rose-50' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} rounded-xl p-4 text-center`}>
            <p className={`text-3xl font-black ${s.color}`}>{s.value}</p>
            <p className="text-xs text-gray-500 mt-1">{s.label}</p>
          </div>
        ))}
      </div>

      {/* 기관별 진행 현황 — 클릭하면 업체 목록 표시 */}
      {instEntries.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="text-xs font-bold text-gray-500 mb-3">기관별 진행 현황 <span className="font-normal text-gray-400">(버튼 누르면 업체 목록)</span></p>
          <div className="flex flex-wrap gap-2 mb-3">
            {instEntries.map(({ inst, count }) => {
              const isIndirect = INDIRECT_SET.has(inst)
              const isActive = selectedInst === inst
              return (
                <button
                  key={inst}
                  onClick={() => setSelectedInst(isActive ? null : inst)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    isActive
                      ? isIndirect ? 'bg-violet-600 text-white border-violet-600' : 'bg-blue-600 text-white border-blue-600'
                      : isIndirect ? 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100' : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                  }`}>
                  <span>{inst}</span>
                  <span className={`font-black text-[11px] px-1.5 py-0.5 rounded-full ${
                    isActive ? 'bg-white/20' : isIndirect ? 'bg-violet-200 text-violet-800' : 'bg-blue-200 text-blue-800'
                  }`}>{count}</span>
                </button>
              )
            })}
          </div>

          {/* 선택된 기관의 단계별 요약 + 업체 목록 */}
          {selectedInst && (() => {
            const isIndirectSel = INDIRECT_SET.has(selectedInst)
            const instCases = activeCases.filter(c =>
              (c.institution || '').split(',').map((s: string) => s.trim()).includes(selectedInst)
            )
            // 단계별 집계
            const stageMap: Record<string, number> = {}
            instCases.forEach(c => {
              const st = (isIndirectSel ? c.details?.indirect_stage : c.details?.direct_stage) || c.progress_stage || '미정'
              stageMap[st] = (stageMap[st] || 0) + 1
            })
            const stageSummary = Object.entries(stageMap).sort((a, b) => b[1] - a[1])
            const allStages = [...PIPELINE_STAGES, ...OVERALL_STAGES]
            return (
              <div className="border-t border-gray-100 pt-3 space-y-3">
                {/* 단계별 요약 칩 */}
                <div>
                  <p className="text-[10px] font-bold text-gray-500 mb-1.5">{selectedInst} 단계별 현황</p>
                  <div className="flex flex-wrap gap-1.5">
                    {stageSummary.map(([stage, cnt]) => {
                      const si = allStages.find(s => s.key === stage)
                      return (
                        <span key={stage} className={`flex items-center gap-1 text-[10px] font-semibold text-white px-2.5 py-1 rounded-full ${si?.color || 'bg-gray-400'}`}>
                          {stage} <span className="font-black">{cnt}</span>
                        </span>
                      )
                    })}
                  </div>
                </div>
                {/* 업체 목록 */}
                <div>
                  <p className="text-[10px] font-bold text-gray-500 mb-1.5">업체 목록 ({instCases.length}건)</p>
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {instCases.map(c => {
                      const company = c.customers?.details?.company || c.customers?.name || '—'
                      const stage = (isIndirectSel ? c.details?.indirect_stage : c.details?.direct_stage) || c.progress_stage || '—'
                      const stageInfo = allStages.find(s => s.key === stage)
                      return (
                        <div key={c.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
                          <div>
                            <p className="text-xs font-semibold text-[#1B2A45]">{company}</p>
                            {c.customers?.representative && (
                              <p className="text-[10px] text-gray-400 mt-0.5">{c.customers.representative}</p>
                            )}
                          </div>
                          {stage && stage !== '—' && (
                            <span className={`text-[9px] font-bold text-white px-2 py-0.5 rounded-full ${stageInfo?.color || 'bg-gray-400'}`}>
                              {stage}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )
          })()}
        </div>
      )}

      {/* 단계별 분포 */}
      {stageEntries.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="text-xs font-bold text-gray-500 mb-3">단계별 현황</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {stageEntries.map(([stage, count]) => {
              const s = PIPELINE_STAGES.find(p => p.key === stage)
              return (
                <div key={stage} className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${s?.color || 'bg-gray-400'}`} />
                  <span className="text-[11px] text-gray-700 flex-1">{stage}</span>
                  <span className="text-[11px] font-bold text-gray-800">{count}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// InstitutionGroupedView (진행중업체 - 기관별 카드 그룹)
// ──────────────────────────────────────────────────────────────────────
function InstitutionGroupedView({ cases, openPanelIds, onToggle, onScriptToggle, onSave }: {
  cases: OpsCase[]
  openPanelIds: string[]
  onToggle: (id: string) => void
  onScriptToggle: (id: string, val: boolean) => void
  onSave?: (id: string, patch: Record<string, any>) => void
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState<'inst' | 'inflow'>('inst')   // 기관별 / 유입순(날짜별) — 대표 지시 2026-12-21

  // 플래그 분류 헬퍼
  const isHolding  = (c: OpsCase) => !!(c.details?.is_holding)
  const isHandling = (c: OpsCase) =>
    !!(c.details?.handling_no_contact || c.details?.handling_no_fit || c.details?.handling_mindless)

  // 승인 대기 케이스 분리 (환불예정/종료예정) — 기관 그룹에서 제외
  const pendingCases = cases.filter(c =>
    PENDING_REFUND_KEYS.has(c.progress_stage) || PENDING_DONE_KEYS.has(c.progress_stage)
  )
  const holdingCases = cases.filter(c =>
    !PENDING_REFUND_KEYS.has(c.progress_stage) && !PENDING_DONE_KEYS.has(c.progress_stage) && isHolding(c)
  )
  const handlingCases = cases.filter(c =>
    !PENDING_REFUND_KEYS.has(c.progress_stage) && !PENDING_DONE_KEYS.has(c.progress_stage) && !isHolding(c) && isHandling(c)
  )
  const regularCases = cases.filter(c =>
    !PENDING_REFUND_KEYS.has(c.progress_stage) && !PENDING_DONE_KEYS.has(c.progress_stage) && !isHolding(c) && !isHandling(c)
  )

  // 기관별 그룹: 한 케이스가 여러 기관에 걸쳐 있으면 모두 등장
  const instGroups = ALL_INST_ORDER.map(inst => ({
    inst,
    items: regularCases.filter(c =>
      (c.institution || '').split(',').map((s: string) => s.trim()).includes(inst)
    ),
  })).filter(g => g.items.length > 0)

  // 신규 유입 (institution이 비어있는 케이스) — 제일 상단에 배치
  const unassigned = regularCases.filter(c => !c.institution || c.institution.trim() === '')
  if (unassigned.length > 0) instGroups.unshift({ inst: '신규 유입', items: unassigned })
  // 핸들링 그룹
  if (handlingCases.length > 0) instGroups.push({ inst: '핸들링', items: handlingCases })
  // 홀딩 그룹 — 핸들링 아래
  if (holdingCases.length > 0) instGroups.push({ inst: '홀딩', items: holdingCases })
  // 승인 대기 — 최상단에 배치
  if (pendingCases.length > 0) instGroups.unshift({ inst: '대표 승인 대기', items: pendingCases })

  // 인증사업 진행중 — 중진공(첫 기관 그룹) 바로 위에 표시. 케이스는 기관 그룹에도 그대로 남는다.
  const certCases = regularCases.filter(c => certOf(c).length > 0)
  if (certCases.length > 0) {
    const firstInst = instGroups.findIndex(g => (ALL_INST_ORDER as readonly string[]).includes(g.inst))
    instGroups.splice(firstInst >= 0 ? firstInst : instGroups.length, 0, { inst: CERT_GROUP, items: certCases })
  }

  if (instGroups.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-[#E8E2D4] p-14 text-center text-[#1B2A45]/40 text-sm">
        진행중인 업체가 없습니다
      </div>
    )
  }

  // 다음 자금 대기 판별: 해당 기관(직접/간접)의 자금 진행단계가 대기 상태인지 확인
  // 대기 조건: 미선택 / 서류받는중 / 접수전
  const UPCOMING_STAGES = new Set(['', '미선택', '서류받는중', '접수전'])

  function isUpcoming(c: OpsCase, inst: string): boolean {
    const stage = INDIRECT_SET.has(inst)
      ? (c.details?.indirect_stage || '')   // 간접자금 → indirect_stage 기준
      : (c.details?.direct_stage   || '')   // 직접자금 → direct_stage 기준
    return UPCOMING_STAGES.has(stage)
  }

  // 검색 필터 적용 (항상 그룹 구조는 유지, 표시 여부만 필터)
  const q = searchQuery.trim().toLowerCase()
  const matchesSearch = (c: OpsCase) => {
    if (!q) return true
    const company = (c.customers?.company || c.customers?.name || '').toLowerCase()
    const rep = (c.customers?.representative || '').toLowerCase()
    return company.includes(q) || rep.includes(q)
  }

  // 미니맵 통계 (검색 전 전체 기준)
  const totalRegular = regularCases.filter(c => c.institution && c.institution.trim() !== '')
  const activeCount  = totalRegular.filter(c => {
    const inst = (c.institution || '').split(',')[0].trim()
    return !isUpcoming(c, inst)
  }).length
  const upcomingCount = totalRegular.filter(c => {
    const inst = (c.institution || '').split(',')[0].trim()
    return isUpcoming(c, inst)
  }).length
  const newInflowCount = unassigned.length
  const stage1Count = unassigned.filter(c => (c.details?.absorption_stage ?? 1) !== 2).length
  const stage2Count = unassigned.filter(c => (c.details?.absorption_stage ?? 1) === 2).length

  // 전체 그룹 키 목록 (expand/collapse all)
  const allGroupKeys = instGroups.map(g => g.inst)
  const allCollapsed = allGroupKeys.every(k => collapsed[k])

  return (
    <div className="space-y-3">
      {/* 미니맵 요약 */}
      <div className="flex flex-wrap gap-2 bg-white border border-[#E8E2D4] rounded-xl px-4 py-3">
        <span className="text-[10px] font-bold text-gray-400 self-center mr-1">현황</span>
        <span className="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold px-2.5 py-1 rounded-full">
          진행중 <span className="bg-emerald-500 text-white rounded-full px-1.5 py-0.5 text-[10px] leading-none">{activeCount}</span>
        </span>
        <span className="inline-flex items-center gap-1 bg-gray-50 border border-gray-200 text-gray-500 text-[11px] font-semibold px-2.5 py-1 rounded-full">
          대기중 <span className="bg-gray-400 text-white rounded-full px-1.5 py-0.5 text-[10px] leading-none">{upcomingCount}</span>
        </span>
        <span className="inline-flex items-center gap-1 bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-semibold px-2.5 py-1 rounded-full">
          1차흡수 <span className="bg-sky-500 text-white rounded-full px-1.5 py-0.5 text-[10px] leading-none">{stage1Count}</span>
        </span>
        <span className="inline-flex items-center gap-1 bg-orange-50 border border-orange-200 text-orange-700 text-[11px] font-semibold px-2.5 py-1 rounded-full">
          2차흡수 <span className="bg-orange-500 text-white rounded-full px-1.5 py-0.5 text-[10px] leading-none">{stage2Count}</span>
        </span>
        {holdingCases.length > 0 && (
          <span className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-semibold px-2.5 py-1 rounded-full">
            홀딩 <span className="bg-amber-500 text-white rounded-full px-1.5 py-0.5 text-[10px] leading-none">{holdingCases.length}</span>
          </span>
        )}
        {handlingCases.length > 0 && (
          <span className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold px-2.5 py-1 rounded-full">
            핸들링 <span className="bg-rose-500 text-white rounded-full px-1.5 py-0.5 text-[10px] leading-none">{handlingCases.length}</span>
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden text-[11px] font-semibold">
            <button onClick={() => setViewMode('inst')} className={'px-2.5 py-1.5 ' + (viewMode === 'inst' ? 'bg-[#1B2A45] text-white' : 'bg-white text-gray-500 hover:bg-gray-50')}>기관별</button>
            <button onClick={() => setViewMode('inflow')} className={'px-2.5 py-1.5 ' + (viewMode === 'inflow' ? 'bg-[#1B2A45] text-white' : 'bg-white text-gray-500 hover:bg-gray-50')}>유입순(날짜별)</button>
          </div>
          <input
            type="text"
            placeholder="업체명 검색..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 w-36 focus:outline-none focus:border-[#1B2A45]/40 bg-gray-50"
          />
          <button
            onClick={() => {
              if (allCollapsed) {
                setCollapsed({})
              } else {
                setCollapsed(Object.fromEntries(allGroupKeys.map(k => [k, true])))
              }
            }}
            className="text-[11px] border border-gray-200 bg-white px-2.5 py-1.5 rounded-lg text-gray-500 hover:border-gray-400 hover:text-gray-700 transition-colors whitespace-nowrap"
          >
            {allCollapsed ? '전체 열기' : '전체 닫기'}
          </button>
        </div>
      </div>

      {viewMode === 'inflow' && (() => {
        const ymd = (t: string) => { const d = new Date(new Date(t).getTime() + 9 * 3600 * 1000); return isNaN(d.getTime()) ? '날짜 없음' : d.toISOString().slice(0, 10) }
        const byDay = new Map<string, OpsCase[]>()
        for (const c of [...cases].filter(matchesSearch).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))) {
          const k = ymd(c.created_at); byDay.set(k, [...(byDay.get(k) || []), c])
        }
        const wd = ['일','월','화','수','목','금','토']
        const today = ymd(new Date().toISOString())
        return (
          <div className="space-y-3">
            {[...byDay.entries()].map(([day, list]) => (
              <div key={day}>
                <div className="flex items-center gap-2 py-2 px-4 rounded-xl mb-2 bg-[#1B2A45]">
                  <span className="text-white font-bold text-sm">{day === '날짜 없음' ? day : day.slice(5).replace('-', '/') + ' (' + wd[new Date(day + 'T00:00:00+09:00').getDay()] + ')'}{day === today ? ' · 오늘' : ''}</span>
                  <span className="bg-[#C5A258] text-white text-xs font-bold px-2 py-0.5 rounded-full">{list.length}건 유입</span>
                </div>
                <div className="hc-cardgrid">
                  {list.map(c => (
                    <OpsCard key={'inflow-' + c.id} c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      })()}

      <div className="space-y-4">
      {viewMode === 'inst' && instGroups.map(({ inst, items: rawItems }) => {
        const items = rawItems.filter(matchesSearch)
        if (q && items.length === 0) return null
        const isIndirect = INDIRECT_SET.has(inst)
        const isOpen = !collapsed[inst]
        const isSpecial = inst === '신규 유입' || inst === '대표 승인 대기' || inst === '핸들링' || inst === '홀딩' || inst === CERT_GROUP

        // 기관 그룹만 진행/대기 분리 (특수 그룹 제외)
        // 직접자금 탭 → direct_stage 기준, 간접자금 탭 → indirect_stage 기준
        const activeItems   = isSpecial ? items : items.filter(c => !isUpcoming(c, inst))
        const upcomingItems = isSpecial ? []    : items.filter(c =>  isUpcoming(c, inst))

        return (
          <div key={inst}>
            {/* 기관 헤더 */}
            <button
              onClick={() => setCollapsed(p => ({ ...p, [inst]: !p[inst] }))}
              className={`w-full flex items-center justify-between py-2.5 px-4 rounded-xl mb-2 transition-colors ${
                isIndirect
                  ? 'bg-violet-600 hover:bg-violet-700'
                  : inst === '신규 유입'
                    ? 'bg-sky-500 hover:bg-sky-600'
                    : inst === CERT_GROUP
                      ? 'bg-teal-600 hover:bg-teal-700'
                    : inst === '대표 승인 대기'
                      ? 'bg-rose-500 hover:bg-rose-600'
                      : inst === '핸들링'
                        ? 'bg-slate-500 hover:bg-slate-600'
                        : inst === '홀딩'
                          ? 'bg-indigo-600 hover:bg-indigo-700'
                          : 'bg-[#1B2A45] hover:bg-[#1B2A45]/90'
              }`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-white font-bold text-sm">{inst}</span>
                {/* 진행 건수 */}
                <span className="bg-[#C5A258] text-white text-xs font-bold px-2 py-0.5 rounded-full">
                  진행 {activeItems.length}
                </span>
                {/* 다음 자금 대기 건수 */}
                {upcomingItems.length > 0 && (
                  <span className="bg-gray-400 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                    대기 {upcomingItems.length}
                  </span>
                )}
                {isIndirect && <span className="text-white/60 text-[10px]">간접자금</span>}
                {inst === CERT_GROUP && CERT_PROGRAMS.map(p => {
                  const n = items.filter(c => certOf(c).includes(p)).length
                  return n > 0 ? <span key={p} className="text-[10px] text-white/90 bg-white/15 rounded-full px-2 py-0.5">{CERT_SHORT[p]} {n}</span> : null
                })}
              </div>
              <span className="text-white/60 text-xs">{isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              inst === '신규 유입' ? (
                // 신규유입: 1차흡수 대기 / 2차흡수 대기 좌우 분리
                <div className="flex gap-0 items-start">
                  <div className="w-1/2 min-w-0 pr-3">
                    <p className="text-[9px] font-bold text-sky-500 mb-1.5 uppercase tracking-wide">1차흡수 대기</p>
                    {(() => {
                      const s1 = items.filter(c => (c.details?.absorption_stage ?? 1) !== 2)
                      return s1.length > 0 ? (
                        <div className="hc-cardgrid">
                          {s1.map(c => (
                            <div key={`신규-1-${c.id}`} className="relative group">
                              <OpsCard c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} />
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
                    <p className="text-[9px] font-bold text-orange-500 mb-1.5 uppercase tracking-wide">2차흡수 대기</p>
                    {(() => {
                      const s2 = items.filter(c => (c.details?.absorption_stage ?? 1) === 2)
                      return s2.length > 0 ? (
                        <div className="hc-cardgrid">
                          {s2.map(c => (
                            <div key={`신규-2-${c.id}`} className="relative group">
                              <OpsCard c={c} isOpen={openPanelIds.includes(c.id)} onToggle={onToggle} onScriptToggle={onScriptToggle} />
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
                // 핸들링/홀딩/대표승인대기: 단순 그리드 (다음자금 없음)
                <div className="hc-cardgrid">
                  {items.map(c => (
                    <OpsCard
                      key={`${inst}-${c.id}`}
                      c={c}
                      isOpen={openPanelIds.includes(c.id)}
                      onToggle={onToggle}
                      onScriptToggle={onScriptToggle}
                    />
                  ))}
                </div>
              ) : (
                // 기관 그룹: 진행 / 다음자금대기 좌우 분리
                <div className="flex gap-0 items-start">
                  <div className="w-[30%] min-w-0 pr-3">
                    {activeItems.length > 0 ? (
                      <div className="hc-cardgrid">
                        {activeItems.map(c => (
                          <OpsCard
                            key={`${inst}-${c.id}`}
                            c={c}
                            isOpen={openPanelIds.includes(c.id)}
                            onToggle={onToggle}
                            onScriptToggle={onScriptToggle}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="h-full min-h-[40px]" />
                    )}
                  </div>
                  <div className="w-[70%] min-w-0 border-l-2 border-dashed border-gray-200 pl-3">
                    <p className="text-[9px] font-bold text-gray-400 mb-1.5 uppercase tracking-wide">다음 자금 대기</p>
                    {upcomingItems.length > 0 ? (
                      <div className="hc-cardgrid">
                        {upcomingItems.map(c => (
                          <OpsCard
                            key={`${inst}-upcoming-${c.id}`}
                            c={c}
                            isOpen={openPanelIds.includes(c.id)}
                            onToggle={onToggle}
                            onScriptToggle={onScriptToggle}
                          />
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
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// OpsNewDbTab (신규DB - 대표에게 배정받은 뿌토 DB)
// ──────────────────────────────────────────────────────────────────────
function OpsNewDbTab({ cases, userName, onSave, onAdded }: {
  cases: OpsCase[]
  userName: string
  onSave: (id: string, patch: Record<string, any>) => void
  onAdded?: () => void
}) {
  const [contractingCase, setContractingCase] = useState<OpsCase | null>(null)
  // 2단계: 영업팀과 같은 계약 입력(계약금·입금·수수료율·결제방식·세금계산서 등)
  const [contractStep2, setContractStep2] = useState(false)
  const [docCase, setDocCase] = useState<OpsCase | null>(null)   // 계약서(한글) 만들기
  const [form, setForm] = useState({ institution: '', contract_amount: '', stage: '서류받는중', memo: '', manager: '' })
  const [saving, setSaving] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [opsUsers, setOpsUsers] = useState<{ id: string; name: string }[]>([])
  // 직접 추가 모달
  const [addModal, setAddModal] = useState(false)
  const EMPTY_ADD_FORM = {
    company: '', name: '', phone: '', region: '', reception_date: '',
    business_type: '', real_work: '', years_in_business: '', employee_count: '', patent: '',
    revenue_2026: '', revenue_2025: '', revenue_2024: '', revenue_2023: '',
    loan_kibo: '', loan_shinbo: '', loan_jaedan: '', loan_jinjong: '', loan_sojin: '', loan_other: '', loan_total: '',
    credit_kcb: '', credit_nice: '', tax_status: '', assets: '',
    required_funds: '', solution: '', memo: '',
  }
  const [addForm, setAddForm] = useState(EMPTY_ADD_FORM)
  const [addSaving, setAddSaving] = useState(false)

  function af(field: keyof typeof EMPTY_ADD_FORM, val: string) {
    setAddForm(p => ({ ...p, [field]: val }))
  }

  // ops 직원 목록 불러오기
  useEffect(() => {
    fetch('/api/users?role=ops')
      .then(r => r.json())
      .then(d => { if (d.users) setOpsUsers(d.users) })
      .catch(() => {})
  }, [])

  async function handleAddDb() {
    if (!addForm.company.trim()) return
    setAddSaving(true)
    try {
      const detailsPayload: Record<string, any> = { ops_user_name: userName, direct_add: true }
      const fieldKeys = Object.keys(EMPTY_ADD_FORM) as (keyof typeof EMPTY_ADD_FORM)[]
      fieldKeys.forEach(k => { if (addForm[k]) detailsPayload[k] = addForm[k] })

      // 고객 생성
      const custRes = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: addForm.name || addForm.company,
          phone: addForm.phone || '00000000000',
          status: 'lead',
          details: detailsPayload,
        }),
      })
      const custData = custRes.ok ? await custRes.json() : null
      const customerId = custData?.customer?.id || custData?.id || null

      // ops_case 생성 (stage: new_db)
      const caseRes = await fetch('/api/ops-cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: addForm.company,
          phone: addForm.phone || '00000000000',
          customer_id: customerId,
          stage: 'new_db',
          ops_user_name: userName,
          details: detailsPayload,
          timeline: [{ user: userName, content: `신규DB 직접 추가: ${addForm.company}`, created_at: nowKST() }],
        }),
      })
      if (!caseRes.ok) {
        const err = await caseRes.json().catch(() => ({}))
        alert(`뿌토DB 등록에 실패했습니다.
${err.error || caseRes.status}
입력한 내용은 그대로 남아 있으니 다시 시도해 주세요.`)
        return
      }
      setAddForm(EMPTY_ADD_FORM)
      setAddModal(false)
      onAdded?.()
    } catch {
      alert('네트워크 오류로 뿌토DB 등록에 실패했습니다. 다시 시도해 주세요.')
    } finally {
      setAddSaving(false)
    }
  }

  function openContractModal(c: OpsCase) {
    setContractingCase(c)
    setForm({ institution: c.institution || '', contract_amount: '', stage: '서류받는중', memo: '', manager: userName })
  }

  // 1단계(기관·단계·담당자) 확인 후 2단계(계약 정보 입력)로 넘어간다
  function handleContract() {
    if (!contractingCase) return
    setContractStep2(true)
  }

  // 2단계 완료: 영업팀이 계약을 넘길 때와 똑같은 항목으로 관리팀 케이스에 저장한다
  async function finishContract(data: Record<string, any>) {
    if (!contractingCase) return
    setSaving(true)
    const managerName = form.manager || userName
    const company = contractingCase.customers?.details?.company || (contractingCase as any).customer_name || ''
    const isMonthly = data.contract_type === '월정기권'
    const sci = {
      ...((contractingCase.details as any)?.sales_customer_info || {}),
      company, representative: contractingCase.customers?.name || '', phone: contractingCase.customers?.phone || (contractingCase as any).phone || '',
      sales_user_name: managerName,
      contract_fee: data.contract_fee, commission_rate: data.commission_rate, payment_amount: data.payment_amount,
      unpaid_amount: data.unpaid_amount, tax_invoice: data.tax_invoice, no_refund: data.no_refund, vat_included: data.vat_included,
    }
    const patch: Record<string, any> = {
      ...(parseInt(String(data.my_revenue || '0').replace(/[^0-9]/g, ''), 10) ? { revenue: parseInt(String(data.my_revenue).replace(/[^0-9]/g, ''), 10) } : {}),
      progress_stage: form.stage,
      institution: form.institution || contractingCase.institution,
      ops_user_name: managerName,
      details: {
        ...(contractingCase.details || {}),
        puto_contract_amount: form.contract_amount,
        puto_contract_date: nowKST().slice(0, 10),
        puto_contract_memo: form.memo,
        ops_user_name: managerName,
        // ── 영업팀 계약 전달과 같은 항목 ──
        contract_type: data.contract_type || '일반',
        ...(isMonthly ? { monthly_fee: 100000, monthly_months: 12, monthly_total: 1200000 } : {}),
        tax_invoice: data.tax_invoice === '발급' ? '희망' : data.tax_invoice === '미발급' ? '미희망' : undefined,
        has_cash: data.payment_method === '현금',
        has_card: data.payment_method === '카드',
        ...(data.payment_method === '카드' ? { tax_invoice_completed: true } : {}),
        contract_date: data.contract_date || nowKST().slice(0, 10),
        contract_amount_vat: data.contract_fee,
        deposit_amount_vat: data.payment_amount,
        unpaid_amount: data.unpaid_amount,
        commission_rate: data.commission_rate,
        vat_included: data.vat_included,
        no_refund: data.no_refund,
        handover_memo: data.result_memo || form.memo,
        sales_customer_info: sci,
      },
      timeline: [
        ...(contractingCase.timeline || []),
        {
          user: userName,
          content: `🆕 뿌토DB 계약 시작 → ${form.institution || '기관미정'}${form.contract_amount ? ' / ' + Number(form.contract_amount.replace(/[^0-9]/g,'')).toLocaleString() + '원' : ''} / 담당: ${managerName}`,
          created_at: nowKST(),
        },
      ],
    }
    onSave(contractingCase.id, patch)
    setSaving(false)
    setContractStep2(false)
    setContractingCase(null)
  }

  return (
    <div className="space-y-4">

      {/* 계약 모달 */}
      {contractingCase && contractStep2 && (
        <ContractModal
          company={contractingCase.customers?.details?.company || (contractingCase as any).customer_name || ''}
          cumulativeBase={0}
          initialMemo={form.memo}
          heading="뿌토DB 계약 정보"
          submitLabel="입력 완료 · 진행중으로 보내기"
          onClose={() => setContractStep2(false)}
          onConfirm={finishContract}
        />
      )}
      {contractingCase && !contractStep2 && (
        <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4"
          onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) setContractingCase(null) }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="bg-gradient-to-r from-[#1B2A45] to-sky-700 px-5 py-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-white text-sm">🆕 뿌토DB 계약 처리</h3>
                  <p className="text-white/60 text-xs mt-0.5">
                    {contractingCase.customers?.details?.company || contractingCase.customers?.name}
                  </p>
                </div>
                <button onClick={() => setContractingCase(null)} className="text-white/60 hover:text-white text-lg">✕</button>
              </div>
            </div>
            <div className="px-5 py-4 space-y-3">
              {/* 담당 기관 */}
              <div>
                <p className="text-[10px] font-bold text-gray-400 mb-1.5">담당 기관 (복수 선택)</p>
                <div className="space-y-1">
                  <div className="flex flex-wrap gap-1">
                    <span className="text-[10px] text-blue-500 font-medium w-12 flex items-center">직접</span>
                    {INST_DIRECT.map(inst => {
                      const sel = form.institution.split(',').map(s => s.trim()).includes(inst)
                      return (
                        <button key={inst} type="button"
                          onClick={() => {
                            const cur = form.institution.split(',').map(s => s.trim()).filter(Boolean)
                            const next = sel ? cur.filter(s => s !== inst) : [...cur, inst]
                            setForm(p => ({ ...p, institution: next.join(', ') }))
                          }}
                          className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${sel ? 'bg-blue-500 text-white border-blue-500' : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'}`}>
                          {inst}
                        </button>
                      )
                    })}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <span className="text-[10px] text-violet-500 font-medium w-12 flex items-center">간접</span>
                    {INST_INDIRECT.map(inst => {
                      const sel = form.institution.split(',').map(s => s.trim()).includes(inst)
                      return (
                        <button key={inst} type="button"
                          onClick={() => {
                            const cur = form.institution.split(',').map(s => s.trim()).filter(Boolean)
                            const next = sel ? cur.filter(s => s !== inst) : [...cur, inst]
                            setForm(p => ({ ...p, institution: next.join(', ') }))
                          }}
                          className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${sel ? 'bg-violet-500 text-white border-violet-500' : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'}`}>
                          {inst}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
              {/* 계약금액 */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 mb-1 block">계약금액 (원)</label>
                <input
                  type="text"
                  value={form.contract_amount}
                  onChange={e => setForm(p => ({ ...p, contract_amount: e.target.value }))}
                  placeholder="예: 3,000,000"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400"
                />
              </div>
              {/* 시작 단계 */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 mb-1 block">시작 단계</label>
                <select
                  value={form.stage}
                  onChange={e => setForm(p => ({ ...p, stage: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400">
                  {PIPELINE_STAGES.map(s => (
                    <option key={s.key} value={s.key}>{s.label}</option>
                  ))}
                </select>
              </div>
              {/* 담당 관리자 배정 */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 mb-1 block">담당 관리자 배정</label>
                <select
                  value={form.manager}
                  onChange={e => setForm(p => ({ ...p, manager: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400">
                  {opsUsers.length === 0 && (
                    <option value={userName}>{userName} (현재 담당자)</option>
                  )}
                  {opsUsers.map(u => (
                    <option key={u.id} value={u.name}>{u.name}{u.name === userName ? ' (나)' : ''}</option>
                  ))}
                </select>
              </div>
              {/* 메모 */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 mb-1 block">메모</label>
                <textarea
                  value={form.memo}
                  onChange={e => setForm(p => ({ ...p, memo: e.target.value }))}
                  rows={2}
                  placeholder="특이사항 입력..."
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-sky-400 resize-none"
                />
              </div>
            </div>
            <div className="px-5 pb-5 flex gap-2">
              <button onClick={() => setContractingCase(null)}
                className="flex-1 border border-gray-200 text-gray-600 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50">
                취소
              </button>
              <button onClick={handleContract} disabled={saving || !form.institution}
                className="flex-1 bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-semibold transition-colors">
                {saving ? '처리중...' : '다음 · 계약 정보 입력'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 직접 추가 모달 — 인콜일지 전체 필드 */}
      {addModal && (
        <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-2"
          onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) setAddModal(false) }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col" style={{ maxHeight: '95vh' }}>
            {/* 헤더 */}
            <div className="bg-gradient-to-r from-[#1B2A45] to-emerald-700 px-5 py-4 flex items-center justify-between rounded-t-2xl flex-shrink-0">
              <div>
                <h3 className="font-bold text-white text-sm">신규DB 직접 추가</h3>
                <p className="text-white/60 text-xs mt-0.5">내가 발굴한 DB 정보를 입력합니다</p>
              </div>
              <button onClick={() => setAddModal(false)} className="text-white/60 hover:text-white text-lg">✕</button>
            </div>

            {/* 스크롤 바디 */}
            <div className="overflow-y-auto flex-1 px-5 py-4 space-y-5">

              {/* ── 기본 정보 ── */}
              <div>
                <p className="text-[11px] font-bold text-emerald-600 mb-2 flex items-center gap-1">
                  <span className="w-1 h-3 bg-emerald-500 rounded-full inline-block"></span> 기본 정보
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">업체명 <span className="text-red-400">*</span></label>
                    <input type="text" value={addForm.company} onChange={e => af('company', e.target.value)}
                      placeholder="업체명 입력" autoFocus
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">대표자명</label>
                    <input type="text" value={addForm.name} onChange={e => af('name', e.target.value)}
                      placeholder="대표자명"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">연락처</label>
                    <input type="tel" value={addForm.phone} onChange={e => af('phone', autoHyphenPhone(e.target.value))}
                      placeholder="010-0000-0000"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">지역</label>
                    <input type="text" value={addForm.region} onChange={e => af('region', e.target.value)}
                      placeholder="예: 서울 강남구"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">접수일</label>
                    <input type="date" value={addForm.reception_date} onChange={e => af('reception_date', e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-400" />
                  </div>
                </div>
              </div>

              {/* ── 업체 정보 ── */}
              <div>
                <p className="text-[11px] font-bold text-sky-600 mb-2 flex items-center gap-1">
                  <span className="w-1 h-3 bg-sky-500 rounded-full inline-block"></span> 업체 정보
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">업종</label>
                    <input type="text" value={addForm.business_type} onChange={e => af('business_type', e.target.value)}
                      placeholder="예: 제조업"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">실업종</label>
                    <input type="text" value={addForm.real_work} onChange={e => af('real_work', e.target.value)}
                      placeholder="실제 업종"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">업력</label>
                    <input type="text" value={addForm.years_in_business} onChange={e => af('years_in_business', e.target.value)}
                      placeholder="예: 5년"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">직원수</label>
                    <input type="text" value={addForm.employee_count} onChange={e => af('employee_count', e.target.value)}
                      placeholder="예: 10명"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">특허</label>
                    <input type="text" value={addForm.patent} onChange={e => af('patent', e.target.value)}
                      placeholder="예: 2건"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">솔루션</label>
                    <input type="text" value={addForm.solution} onChange={e => af('solution', e.target.value)}
                      placeholder="예: 기보, 신보"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">필요자금</label>
                    <input type="text" value={addForm.required_funds} onChange={e => af('required_funds', e.target.value)}
                      placeholder="예: 2억"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-sky-400" />
                  </div>
                </div>
              </div>

              {/* ── 매출 현황 ── */}
              <div>
                <p className="text-[11px] font-bold text-amber-600 mb-2 flex items-center gap-1">
                  <span className="w-1 h-3 bg-amber-500 rounded-full inline-block"></span> 매출 현황
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {(['revenue_2026','revenue_2025','revenue_2024','revenue_2023'] as const).map(key => (
                    <div key={key}>
                      <label className="text-[10px] font-bold text-gray-400 mb-1 block">
                        {key === 'revenue_2026' ? '2026년' : key === 'revenue_2025' ? '2025년' : key === 'revenue_2024' ? '2024년' : '2023년'}
                      </label>
                      <input type="text" value={addForm[key]} onChange={e => af(key, e.target.value)}
                        placeholder="매출액"
                        className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-amber-400" />
                    </div>
                  ))}
                </div>
              </div>

              {/* ── 기대출 현황 ── */}
              <div>
                <p className="text-[11px] font-bold text-violet-600 mb-2 flex items-center gap-1">
                  <span className="w-1 h-3 bg-violet-500 rounded-full inline-block"></span> 기대출 현황
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ['loan_kibo','기보'],['loan_shinbo','신보'],['loan_jaedan','재단'],
                    ['loan_jinjong','진종'],['loan_sojin','소진'],['loan_other','기타'],
                  ] as [keyof typeof EMPTY_ADD_FORM, string][]).map(([k, label]) => (
                    <div key={k}>
                      <label className="text-[10px] font-bold text-gray-400 mb-1 block">{label}</label>
                      <input type="text" value={addForm[k]} onChange={e => af(k, e.target.value)}
                        placeholder="금액"
                        className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-violet-400" />
                    </div>
                  ))}
                  <div className="col-span-3">
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">합계</label>
                    <input type="text" value={addForm.loan_total} onChange={e => af('loan_total', e.target.value)}
                      placeholder="총 대출 합계"
                      className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-violet-400" />
                  </div>
                </div>
              </div>

              {/* ── 신용·재무 ── */}
              <div>
                <p className="text-[11px] font-bold text-rose-600 mb-2 flex items-center gap-1">
                  <span className="w-1 h-3 bg-rose-500 rounded-full inline-block"></span> 신용·재무
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">신용 KCB</label>
                    <input type="text" value={addForm.credit_kcb} onChange={e => af('credit_kcb', e.target.value)}
                      placeholder="예: 750"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-rose-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">신용 NICE</label>
                    <input type="text" value={addForm.credit_nice} onChange={e => af('credit_nice', e.target.value)}
                      placeholder="예: 740"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-rose-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">세금 납부 현황</label>
                    <input type="text" value={addForm.tax_status} onChange={e => af('tax_status', e.target.value)}
                      placeholder="정상/연체 등"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-rose-400" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 mb-1 block">자산</label>
                    <input type="text" value={addForm.assets} onChange={e => af('assets', e.target.value)}
                      placeholder="예: 5억"
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-rose-400" />
                  </div>
                </div>
              </div>

              {/* ── 메모 ── */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 mb-1 block">메모</label>
                <textarea value={addForm.memo} onChange={e => af('memo', e.target.value)}
                  rows={3} placeholder="특이사항, 상담 내용 등"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-400 resize-none" />
              </div>
            </div>

            {/* 푸터 버튼 */}
            <div className="px-5 pb-5 pt-3 flex gap-2 border-t border-gray-100 flex-shrink-0">
              <button onClick={() => setAddModal(false)}
                className="flex-1 border border-gray-200 text-gray-600 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50">취소</button>
              <button onClick={handleAddDb} disabled={addSaving || !addForm.company.trim()}
                className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-semibold transition-colors">
                {addSaving ? '추가 중...' : '추가하기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 헤더 */}
      <div className="bg-gradient-to-r from-[#1B2A45] to-sky-700 rounded-xl px-5 py-4 text-white">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-base">신규DB (뿌토)</h2>
            <p className="text-white/60 text-xs mt-0.5">배정받은 DB · 계약 처리 시 진행중업체로 이동</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setAddModal(true)}
              className="bg-emerald-500 hover:bg-emerald-400 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-colors">
              직접 추가
            </button>
            <span className="bg-white/20 text-white font-black text-xl px-4 py-1.5 rounded-xl">{cases.length}</span>
          </div>
        </div>
      </div>

      {/* 신규DB 카드 목록 */}
      {cases.length === 0 ? (
        <div className="bg-gray-50 rounded-xl border border-gray-100 p-12 text-center">
          <p className="text-sm text-gray-400">배정받은 신규DB가 없습니다</p>
        </div>
      ) : (
        <div className="space-y-3">
          {cases.map(c => {
            const d = c.customers?.details || {}
            const company = d.company || c.customers?.company || c.customers?.name || '—'
            const repName = c.customers?.representative || c.customers?.name || ''
            const phone = c.customers?.phone || ''
            const businessType = d.business_type || ''
            const realWork = d.real_work || ''
            const yearsInBiz = d.years_in_business || ''
            const loanTotal = d.loan_total || ''
            const requiredFunds = d.required_funds || ''
            const solution = d.solution || c.details?.solution || ''
            const creditKcb = d.credit_kcb || ''
            const patent = d.patent || ''
            const revenueLatest = d.revenue_2025 || d.revenue_2024 || ''
            const { date } = formatKST(c.created_at || '')
            const isSelected = openId === c.id
            const isSelfAdded = c.details?.ops_user_name === userName && (!c.details?.sales_customer_info || !!c.details?.puto_contract_date)
            const isMonthly = c.details?.contract_type === '월정기권'

            return (
              <div key={c.id}
                className={`border-2 rounded-2xl overflow-hidden cursor-pointer hover:shadow-lg transition-all relative ${
                  isMonthly
                    ? isSelected ? 'bg-purple-100 ring-2 ring-purple-500 border-purple-500 shadow-lg' : 'bg-purple-100 border-purple-400 hover:border-purple-600'
                    : isSelected ? 'bg-white ring-2 ring-sky-400 border-sky-300 shadow-lg' : 'bg-white border-gray-200 hover:border-sky-300'
                }`}
                onClick={() => setOpenId(id => id === c.id ? null : c.id)}
              >
                <div className={`w-full ${
                  isMonthly ? 'h-7 bg-gradient-to-r from-purple-600 to-violet-700 flex items-center px-3 gap-1.5'
                  : isSelfAdded ? 'h-1 bg-gradient-to-r from-emerald-400 to-teal-400'
                  : 'h-1 bg-gradient-to-r from-sky-400 to-blue-500'
                }`}>
                  {isMonthly && (
                    <>
                      <span className="text-white text-[11px] font-bold tracking-wide">월정기권</span>
                      <span className="text-purple-200 text-[10px]">· 월 10만 × 12개월 · 수수료 없음</span>
                    </>
                  )}
                </div>
                <div className="p-3.5">
                  <div className="mb-1.5 empty:hidden"><PrepayChip details={c.customers?.details} /></div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        {!isMonthly && (
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold ${isSelfAdded ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700'}`}>
                            {isSelfAdded ? '직접추가' : '배정'}
                          </span>
                        )}
                        {solution && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-violet-100 text-violet-700">
                            {solution.length > 8 ? solution.slice(0,8)+'…' : solution}
                          </span>
                        )}
                      </div>
                      <p className="font-bold text-[#1B2A45] text-sm leading-tight truncate">{company}</p>
                      {repName && repName !== company && (
                        <p className="text-[11px] text-gray-500 mt-0.5">{repName}</p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 mb-3">
                    {phone && (
                      <div className="col-span-2 flex items-center gap-1">
                        <span className="text-[9px] text-gray-400 w-10 flex-shrink-0">연락처</span>
                        <span className="text-[11px] font-medium text-gray-700">{formatPhone(phone)}</span>
                      </div>
                    )}
                    {(businessType || realWork) && (
                      <div className="col-span-2 flex items-center gap-1">
                        <span className="text-[9px] text-gray-400 w-10 flex-shrink-0">업종</span>
                        <span className="text-[11px] text-gray-700 truncate">{realWork || businessType}</span>
                      </div>
                    )}
                    {yearsInBiz && (
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-gray-400 w-10 flex-shrink-0">업력</span>
                        <span className="text-[11px] text-gray-700">{yearsInBiz}</span>
                      </div>
                    )}
                    {creditKcb && (
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-gray-400 w-10 flex-shrink-0">KCB</span>
                        <span className="text-[11px] text-gray-700">{creditKcb}</span>
                      </div>
                    )}
                    {patent && (
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-gray-400 w-10 flex-shrink-0">특허</span>
                        <span className="text-[11px] text-gray-700">{patent}</span>
                      </div>
                    )}
                    {revenueLatest && (
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-gray-400 w-10 flex-shrink-0">매출</span>
                        <span className="text-[11px] text-gray-700">{revenueLatest}</span>
                      </div>
                    )}
                  </div>
                  {(loanTotal || requiredFunds) && (
                    <div className="flex gap-2 mb-3">
                      {loanTotal && (
                        <div className="flex-1 bg-rose-50 border border-rose-100 rounded-lg px-2 py-1.5 text-center">
                          <p className="text-[9px] text-rose-400 font-medium">기대출합계</p>
                          <p className="text-[11px] font-bold text-rose-700 mt-0.5">{loanTotal}</p>
                        </div>
                      )}
                      {requiredFunds && (
                        <div className="flex-1 bg-emerald-50 border border-emerald-100 rounded-lg px-2 py-1.5 text-center">
                          <p className="text-[9px] text-emerald-400 font-medium">필요자금</p>
                          <p className="text-[11px] font-bold text-emerald-700 mt-0.5">{requiredFunds}</p>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] text-gray-300">배정: {date}</span>
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); openContractModal(c) }}
                      className="text-[10px] bg-sky-500 hover:bg-sky-600 text-white rounded-lg px-3 py-1.5 font-semibold transition-colors">
                      계약하기
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {docCase && (() => {
        const d: any = docCase.details || {}, cd: any = docCase.customers?.details || {}
        return (
          <ContractWizard
            onClose={() => setDocCase(null)}
            onDocs={onAdded}
            prefill={{
              company: d.biz_name || cd.company || (docCase as any).customer_name || '', ceo: docCase.customers?.name || '',
              address: cd.address || cd.region || '', bizNo: d.biz_reg_number || cd.business_reg_no || '',
              managerName: (docCase as any).ops_user_name || d.ops_user_name || userName,
              type: d.contract_type === '월정기권' ? 'nofee' : (d.commission_rate ? 'fee' : undefined), feePercent: d.commission_rate || '',
              opsCaseId: docCase.id, customerId: (docCase as any).customer_id || undefined,
            }}
          />
        )
      })()}

      {/* 상세 드로어 */}
      {openId && (() => {
        const c = cases.find(x => x.id === openId)
        if (!c) return null
        const isMonthlyCase = c.details?.contract_type === '월정기권'
        return (
          <div className={`border rounded-2xl p-4 shadow-lg ${isMonthlyCase ? 'bg-purple-50 border-purple-200' : 'bg-white border-sky-200'}`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#1B2A45] text-sm">
                  {c.customers?.details?.company || c.customers?.name}
                  </span>
                <PrepayChip details={c.customers?.details} />
                {isMonthlyCase && (
                  <span className="text-[10px] font-bold bg-purple-600 text-white px-2 py-0.5 rounded-full">월정기권</span>
                )}
              </div>
              <div className="flex gap-2">
                <button onClick={() => setDocCase(c)}
                  className="text-xs bg-[#0b2140] text-white px-3 py-1.5 rounded-lg font-semibold hover:bg-[#143063]">
                  계약서
                </button>
                <button onClick={() => openContractModal(c)}
                  className="text-xs bg-sky-500 text-white px-3 py-1.5 rounded-lg font-semibold hover:bg-sky-600">
                  계약하기
                </button>
                <button onClick={() => setOpenId(null)} className="text-gray-400 hover:text-gray-600 text-sm">✕</button>
              </div>
            </div>
            {isMonthlyCase && (
              <div className="mb-3 bg-white border border-purple-200 rounded-xl px-4 py-3 flex items-center gap-6">
                <div className="text-center">
                  <p className="text-[9px] text-purple-400 font-medium">월 납입금</p>
                  <p className="text-sm font-bold text-purple-700">10만원</p>
                </div>
                <div className="text-center">
                  <p className="text-[9px] text-purple-400 font-medium">계약 기간</p>
                  <p className="text-sm font-bold text-purple-700">12개월</p>
                </div>
                <div className="text-center">
                  <p className="text-[9px] text-purple-400 font-medium">총 금액</p>
                  <p className="text-sm font-bold text-purple-700">120만원 선결제</p>
                </div>
                <div className="text-center">
                  <p className="text-[9px] text-purple-400 font-medium">수수료</p>
                  <p className="text-sm font-bold text-gray-400">없음</p>
                </div>
              </div>
            )}
            <OpsDetailPanel c={c} onSave={onSave} userRole="ops" userName={userName} />
          </div>
        )
      })()}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// OpsContractTab (관리팀계약 - 뿌토DB 계약된 업체 확인용 / 읽기전용)
// ──────────────────────────────────────────────────────────────────────
function OpsContractTab({ userName, openPanelIds, onToggle, onScriptToggle }: {
  userName: string
  openPanelIds: string[]
  onToggle: (id: string) => void
  onScriptToggle: (id: string, val: boolean) => void
}) {
  const [contracts, setContracts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { loadContracts() }, [])

  async function loadContracts() {
    setLoading(true)
    const res = await fetch('/api/ops-cases')
    const data = await res.json()
    // 뿌토DB에서 계약된 케이스 (puto_contract_amount > 0, new_db 아닌 것)
    const putoContracts = (data.cases || []).filter((c: any) =>
      c.details?.puto_contract_amount &&
      parseInt(String(c.details.puto_contract_amount).replace(/[^0-9]/g, '') || '0') > 0 &&
      c.progress_stage !== 'new_db'
    )
    // 직접계약도 포함
    const directContracts = (data.cases || []).filter((c: any) =>
      c.details?.is_ops_direct_contract === true &&
      !putoContracts.find((p: any) => p.id === c.id)
    )
    setContracts([...putoContracts, ...directContracts])
    setLoading(false)
  }

  const totalContractAmt = contracts.reduce((sum, c) => {
    const puto = parseInt(String(c.details?.puto_contract_amount || '0').replace(/[^0-9]/g, '') || '0')
    const direct = parseInt(String(c.details?.contract_amount || '0').replace(/[^0-9]/g, '') || '0')
    return sum + (puto || direct)
  }, 0)

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      {/* 헤더 */}
      <div className="bg-gradient-to-r from-[#1B2A45] to-sky-700 rounded-xl px-5 py-4 text-white">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="font-bold text-base">계약업체 현황</h2>
            <p className="text-white/60 text-xs mt-0.5">뿌토DB에서 계약 처리된 업체 목록 (읽기전용)</p>
          </div>
          <button onClick={loadContracts}
            className="bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors">
            새로고침
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white/10 rounded-lg px-3 py-2 text-center">
            <p className="text-white/50 text-[10px]">총 계약 건수</p>
            <p className="text-white font-black text-xl">{contracts.length}</p>
          </div>
          <div className="bg-white/10 rounded-lg px-3 py-2 text-center">
            <p className="text-white/50 text-[10px]">총 계약금액</p>
            <p className="text-white font-black text-lg">{fmt(totalContractAmt)}원</p>
          </div>
        </div>
      </div>

      {/* 카드 그리드 */}
      {loading ? (
        <div className="text-center py-12 text-gray-400">불러오는 중...</div>
      ) : contracts.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#E8E2D4] p-12 text-center text-gray-400 text-sm">
          계약된 업체가 없습니다<br />
          <span className="text-xs text-gray-300 mt-1 block">신규DB 탭에서 계약하기를 눌러 계약을 진행하세요</span>
        </div>
      ) : (
        <div className="hc-cardgrid">
          {contracts.map(c => (
            <OpsCard
              key={c.id}
              c={c}
              isOpen={openPanelIds.includes(c.id)}
              onToggle={onToggle}
              onScriptToggle={onScriptToggle}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// OpsReportTab (관리팀 특화 일일 보고)
// ──────────────────────────────────────────────────────────────────────
const ACTION_TYPES = [
  { value: '서류수거',   label: '서류수거',   color: 'bg-gray-500' },
  { value: '접수',       label: '접수',       color: 'bg-sky-500' },
  { value: '신청완료',   label: '신청완료',   color: 'bg-blue-500' },
  { value: '실사처리',   label: '실사처리',   color: 'bg-amber-500' },
  { value: '승인',       label: '승인',       color: 'bg-emerald-500' },
  { value: '부결',       label: '부결',       color: 'bg-red-500' },
  { value: '입금완료',   label: '입금완료',   color: 'bg-teal-500' },
  { value: '방문처리',   label: '방문처리',   color: 'bg-violet-500' },
  { value: '보정처리',   label: '보정처리',   color: 'bg-orange-500' },
  { value: '기타',       label: '기타',       color: 'bg-slate-400' },
]

interface OpsProcessedEntry {
  company: string
  action: string
  institution: string
  amount: string
  memo: string
  _locked?: boolean
}

interface OpsDailyReport {
  processed: OpsProcessedEntry[]
  tomorrow_plan: string
  special_notes: string
  month_revenue: string
  new_contracts_count: string
}

// ──────────────────────────────────────────────────────────────────────
// OpsMiniRevenue — 대시보드 탭에 인라인 표시되는 매출 요약
// ──────────────────────────────────────────────────────────────────────
function OpsMiniRevenue({ userName }: { userName: string }) {
  const [rev, setRev] = useState<any>(null)
  const [monthlySubCount, setMonthlySubCount] = useState<number>(0)

  function load() {
    fetch('/api/revenue')
      .then(r => r.json())
      .then(d => setRev(d))
      .catch(() => {})
    const ym = (() => {
      const d = new Date()
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    })()
    fetch('/api/customers')
      .then(r => r.json())
      .then(d => {
        const count = (d.customers || []).filter((c: any) =>
          c.details?.contract_type === '월정기권' &&
          c.status === 'contracted' &&
          (c.details?.contract_date || c.created_at || '').slice(0, 7) === ym
        ).length
        setMonthlySubCount(count)
      })
      .catch(() => {})
  }

  useEffect(() => { load() }, [])

  function fmtMoney(n: number) {
    if (n >= 100_000_000) return (n / 100_000_000).toFixed(1) + '억'
    if (n >= 10_000) return Math.round(n / 10_000) + '만원'
    return n.toLocaleString() + '원'
  }

  // API 레벨에서 이미 본인 케이스만 필터링됨 (revenue_owner 포함)
  const feeTotal = (rev?.thisMonthOps || []).reduce((s: number, e: any) => s + (e.amount || 0), 0)
  const feeCount = (rev?.thisMonthOps || []).length
  const contractEntries = rev?.thisMonthOpsContracts || []
  const putoEntries = contractEntries.filter((e: any) => e.type === 'puto')
  const directEntries = contractEntries.filter((e: any) => e.type !== 'puto')
  const putoTotal = putoEntries.reduce((s: number, e: any) => s + (e.amount || 0), 0)
  const contractTotal = contractEntries.reduce((s: number, e: any) => s + (e.amount || 0), 0)
  const total = feeTotal + contractTotal
  const monthLabel = new Date().getMonth() + 1
  const achievePct = feeTotal > 0 ? Math.min(100, Math.round(feeTotal / (feeTotal + 10) * 100)) : 0

  return (
    <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
      {/* 헤더 */}
      <div className="bg-gradient-to-r from-[#1B2A45] to-[#2d4a7a] px-5 py-4 flex items-center justify-between">
        <div>
          <p className="text-[11px] text-white/50 font-medium uppercase tracking-widest mb-0.5">{monthLabel}월 내 매출</p>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-white">{rev ? fmtMoney(total) : '—'}</span>
          </div>
        </div>
        <div className="text-right">
          <button onClick={load} className="text-white/30 hover:text-white/60 text-[10px] mb-1 block ml-auto">↺</button>
          <div className="flex flex-col gap-0.5 items-end">
            <span className="text-[10px] text-emerald-300 font-semibold">수수료 {rev ? fmtMoney(feeTotal) : '—'}</span>
            <span className="text-[10px] text-sky-300 font-semibold">계약 {rev ? fmtMoney(contractTotal) : '—'}</span>
          </div>
        </div>
      </div>

      {/* 매출 세부 지표 */}
      <div className="p-4 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-50 p-3 text-center">
            <p className="text-[9px] text-emerald-500 font-semibold mb-1">수수료 매출</p>
            <p className="text-xl font-black text-emerald-700 leading-none">{rev ? fmtMoney(feeTotal) : '—'}</p>
            <p className="text-[8px] text-emerald-400 mt-1">{feeCount}건</p>
          </div>
          <div className="rounded-xl bg-sky-50 p-3 text-center">
            <p className="text-[9px] text-sky-500 font-semibold mb-1">뿌토 계약</p>
            <p className="text-xl font-black text-sky-700 leading-none">{rev ? fmtMoney(putoTotal) : '—'}</p>
            <p className="text-[8px] text-sky-400 mt-1">{putoEntries.length}건</p>
          </div>
          <div className="rounded-xl bg-violet-50 p-3 text-center">
            <p className="text-[9px] text-violet-500 font-semibold mb-1">직접 계약</p>
            <p className="text-xl font-black text-violet-700 leading-none">{rev ? fmtMoney(directEntries.reduce((s: number, e: any) => s + (e.amount || 0), 0)) : '—'}</p>
            <p className="text-[8px] text-violet-400 mt-1">{directEntries.length}건</p>
          </div>
        </div>

        {/* 월정기권 + 뿌토 활동 */}
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-purple-50 border border-purple-100 rounded-xl px-3 py-2.5 flex items-center justify-between">
            <div>
              <p className="text-[9px] text-purple-400 font-semibold">월정기권</p>
              <p className="text-[8px] text-purple-300 mt-0.5">이달 진행중</p>
            </div>
            <span className="text-xl font-black text-purple-700">{monthlySubCount}</span>
          </div>
          <div className="bg-sky-50 border border-sky-100 rounded-xl px-3 py-2.5 flex items-center justify-between">
            <div>
              <p className="text-[9px] text-sky-500 font-semibold">이달 뿌토</p>
              <p className="text-[8px] text-sky-400 mt-0.5">계약 건수</p>
            </div>
            <span className="text-xl font-black text-sky-700">{rev ? putoEntries.length : '—'}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// OpsRevenueTab (개인 매출 현황 — 수수료 + 계약)
// ──────────────────────────────────────────────────────────────────────
function OpsRevenueTab({ userName }: { userName: string }) {
  const [data, setData]     = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [revenueTab, setRevenueTab] = useState<'fee' | 'contract'>('fee')
  const [sel, setSel] = useState(0)   // 0=이번 달, 1=지난달, 2=2개월 전

  function load() {
    setLoading(true)
    fetch('/api/revenue')
      .then(r => r.json())
      .then(d => { setData(d); setLoading(false) })
      .catch(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  function fmtMoney(n: number) {
    if (n >= 100_000_000) return (n / 100_000_000).toFixed(1) + '억'
    if (n >= 10_000) return Math.round(n / 10_000) + '만원'
    return n.toLocaleString() + '원'
  }

  const now = new Date()
  // 본인 귀속 매출 최근 3개월 (API가 본인 매출만 내려줌)
  const baseKey: string = data?.thisMonthKey || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const baseY = Number(baseKey.slice(0, 4)), baseM = Number(baseKey.slice(5, 7))
  const monthSets = [
    { ops: data?.thisMonthOps, con: data?.thisMonthOpsContracts, off: 0 },
    { ops: data?.lastMonthOps, con: data?.lastMonthOpsContracts, off: 1 },
    { ops: data?.twoAgoOps,   con: data?.twoAgoOpsContracts,   off: 2 },
  ].map(m => {
    const d = new Date(baseY, baseM - 1 - m.off, 1)
    const fee = (m.ops || []) as any[]
    const con = (m.con || []) as any[]
    const feeSum = fee.reduce((x, e) => x + (e.amount || 0), 0)
    const conSum = con.reduce((x, e) => x + (e.amount || 0), 0)
    return { year: d.getFullYear(), month: d.getMonth() + 1, fee, con, feeSum, conSum, total: feeSum + conSum }
  })
  const cur = monthSets[sel]
  const monthLabel = cur.month

  const feeEntries: { company: string; amount: number; date: string }[] =
    cur.fee.map((e: any) => ({ company: e.company || '—', amount: e.amount, date: e.date || '' }))
  const feeTotal = feeEntries.reduce((s, e) => s + e.amount, 0)

  const contractEntries: { company: string; amount: number; date: string; type: string }[] =
    cur.con.map((e: any) => ({ company: e.company || '—', amount: e.amount, date: e.date || '', type: e.type || '' }))
  const contractTotal = contractEntries.reduce((s, e) => s + e.amount, 0)

  const totalAll = feeTotal + contractTotal

  // 월별 추이
  const monthly = (data?.monthly || []).map((m: any) => ({
    month: m.month,
    fee: m.관리팀 || 0,
    contract: m.관리팀계약 || 0,
    total: (m.관리팀 || 0) + (m.관리팀계약 || 0),
  }))

  if (loading) return <div className="text-center py-16 text-[#1B2A45]/40 text-sm animate-pulse">불러오는 중...</div>

  return (
    <div className="max-w-2xl mx-auto space-y-4">

      {/* 타이틀 + 새로고침 */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-black text-[#1B2A45] text-lg">{userName || '—'} 매출 현황</h2>
          <p className="text-xs text-gray-400 mt-0.5">{cur.year}년 {monthLabel}월 · 최근 3개월 내 매출</p>
        </div>
        <button onClick={load}
          className="flex items-center gap-1.5 text-xs bg-white border border-[#E8E2D4] text-[#1B2A45]/60 px-3 py-1.5 rounded-lg hover:border-[#1B2A45]/30 transition-colors">
          새로고침
        </button>
      </div>

      {/* 최근 3개월 매출 (눌러서 월 선택) */}
      <div className="grid grid-cols-3 gap-2">
        {monthSets.map((m, i) => (
          <button key={i} onClick={() => setSel(i)}
            className={`rounded-xl border px-3 py-2.5 text-left transition-all ${sel === i ? 'bg-[#1B2A45] border-[#1B2A45] text-white shadow' : 'bg-white border-[#E8E2D4] text-[#1B2A45] hover:border-[#1B2A45]/40'}`}>
            <p className={`text-[10px] font-semibold ${sel === i ? 'text-white/60' : 'text-gray-400'}`}>{m.month}월{i === 0 ? ' (이번 달)' : ''}</p>
            <p className="text-base font-black mt-0.5">{fmtMoney(m.total)}</p>
            <p className={`text-[9px] mt-0.5 ${sel === i ? 'text-white/50' : 'text-gray-400'}`}>수수료 {m.fee.length}건 · 계약 {m.con.length}건</p>
          </button>
        ))}
      </div>

      {/* 선택한 달 합계 카드 */}
      <div className="bg-gradient-to-br from-[#1B2A45] to-[#2d4a7a] rounded-2xl p-5 text-white">
        <p className="text-white/50 text-xs font-semibold mb-1">{monthLabel}월 총 매출</p>
        <p className="text-4xl font-black tracking-tight">{fmtMoney(totalAll)}</p>
        <div className="flex gap-4 mt-3">
          <div className="bg-white/10 rounded-xl px-3 py-2 flex-1 text-center">
            <p className="text-white/50 text-[10px] mb-0.5">수수료 매출</p>
            <p className="font-black text-emerald-300">{fmtMoney(feeTotal)}</p>
            <p className="text-white/40 text-[9px] mt-0.5">{feeEntries.length}건</p>
          </div>
          <div className="bg-white/10 rounded-xl px-3 py-2 flex-1 text-center">
            <p className="text-white/50 text-[10px] mb-0.5">계약 매출</p>
            <p className="font-black text-sky-300">{fmtMoney(contractTotal)}</p>
            <p className="text-white/40 text-[9px] mt-0.5">{contractEntries.length}건</p>
          </div>
        </div>
      </div>

      {/* 탭 전환 */}
      <div className="flex bg-gray-100 rounded-xl p-1 gap-1">
        {([['fee', '수수료 매출'], ['contract', '계약 매출']] as const).map(([key, label]) => (
          <button key={key} onClick={() => setRevenueTab(key)}
            className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${revenueTab === key ? 'bg-white text-[#1B2A45] shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}>
            {label}
          </button>
        ))}
      </div>

      {/* 수수료 매출 탭 */}
      {revenueTab === 'fee' && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <p className="text-xs font-bold text-gray-500">{monthLabel}월 수수료 매출 내역</p>
            <span className="text-xs font-black text-emerald-600">{fmtMoney(feeTotal)}</span>
          </div>
          {feeEntries.length === 0 ? (
            <div className="p-8 text-center text-gray-300 text-sm">{monthLabel}월 수수료 내역이 없습니다</div>
          ) : (
            <div className="divide-y divide-gray-50">
              {feeEntries.map((e, i) => (
                <div key={i} className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1B2A45]">{e.company}</p>
                    {e.date && <p className="text-[10px] text-gray-400 mt-0.5">{e.date}</p>}
                  </div>
                  <span className="text-sm font-black text-emerald-600">{fmtMoney(e.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 계약 매출 탭 */}
      {revenueTab === 'contract' && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <p className="text-xs font-bold text-gray-500">{monthLabel}월 계약 매출 내역</p>
            <span className="text-xs font-black text-sky-600">{fmtMoney(contractTotal)}</span>
          </div>
          {contractEntries.length === 0 ? (
            <div className="p-8 text-center text-gray-300 text-sm">{monthLabel}월 계약 내역이 없습니다</div>
          ) : (
            <div className="divide-y divide-gray-50">
              {contractEntries.map((e, i) => (
                <div key={i} className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1B2A45]">{e.company}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {e.date && <span className="text-[10px] text-gray-400">{e.date}</span>}
                      <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${e.type === 'puto' ? 'bg-sky-100 text-sky-600' : 'bg-violet-100 text-violet-600'}`}>
                        {e.type === 'puto' ? '뿌토계약' : '직접계약'}
                      </span>
                    </div>
                  </div>
                  <span className="text-sm font-black text-sky-600">{fmtMoney(e.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  )
}

function OpsReportTab({ userId, userName, activeCases }: { userId: string; userName: string; activeCases: OpsCase[] }) {
  const todayStr = nowKST().slice(0, 10)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [pastReports, setPastReports] = useState<any[]>([])
  const [viewReport, setViewReport] = useState<any | null>(null)
  const [monthRevenue, setMonthRevenue] = useState<number | null>(null)
  const [putoCount, setPutoCount] = useState<number | null>(null)

  // 2차흡수 업체별 자금 입력
  const [stage2Notes, setStage2Notes] = useState<Record<string, { fund: string; note: string }>>({})
  // 처리업체별 특이사항 입력
  const [caseNotes, setCaseNotes] = useState<Record<string, string>>({})
  // 특이사항
  const [specialNotes, setSpecialNotes] = useState('')

  // 자동 계산 — 흡수 현황
  const UPCOMING_STAGES = new Set(['', '미선택', '서류받는중', '접수전'])
  // 진행중업체 기준과 동일: pending/holding/handling 제외
  const _isHoldingR = (c: OpsCase) => !!(c.details?.is_holding)
  const _isHandlingR = (c: OpsCase) => !!(c.details?.handling_no_contact || c.details?.handling_no_fit || c.details?.handling_mindless)
  const regularActive = activeCases.filter(c =>
    !PENDING_REFUND_KEYS.has(c.progress_stage) && !PENDING_DONE_KEYS.has(c.progress_stage) && !_isHoldingR(c) && !_isHandlingR(c)
  )
  const newInflow = regularActive.filter(c => !c.institution || c.institution.trim() === '')
  const stage1Cases = newInflow.filter(c => (c.details?.absorption_stage ?? 1) !== 2)
  const stage2Cases = newInflow.filter(c => (c.details?.absorption_stage ?? 1) === 2)

  // 자동 계산 — 단계별 현황
  const realInspCases = activeCases.filter(c =>
    c.details?.direct_stage === '실사대기' || c.details?.indirect_stage === '실사대기'
  )
  const approvalCases = activeCases.filter(c =>
    c.details?.direct_stage === '승인대기' || c.details?.indirect_stage === '승인대기'
  )
  const paymentCases = activeCases.filter(c =>
    c.details?.direct_stage === '입금전' || c.details?.indirect_stage === '입금전'
  )

  // 자동 계산 — 처리업체 (신청완료 이후, institution 있는 케이스)
  const processingCases = activeCases.filter(c => {
    if (!c.institution || c.institution.trim() === '') return false
    const d = c.details?.direct_stage || ''
    const i = c.details?.indirect_stage || ''
    return !UPCOMING_STAGES.has(d) || !UPCOMING_STAGES.has(i)
  })

  function getCaseName(c: OpsCase) {
    return c.customers?.details?.company || c.customers?.company || c.customers?.name || '—'
  }

  useEffect(() => {
    fetch('/api/revenue').then(r => r.json()).then(d => {
      const total = (d.thisMonthOps || []).reduce((s: number, e: any) => s + (e.amount || 0), 0)
      setMonthRevenue(total)
      setPutoCount(d.thisMonthPutoCount ?? null)
    }).catch(() => {})
    fetch('/api/reports').then(r => r.json()).then(d => setPastReports(d.reports || []))
  }, [submitted])

  // 어제와 동일: 최근 보고 내용을 현재 폼에 불러오기
  function loadYesterdayReport() {
    const opsR = pastReports.filter(r => r.report_type === 'ops_daily' || r.report_type === 'ops_morning')
    const latest = opsR[0]
    if (!latest) return
    // stage2_notes: caseId 또는 업체명으로 매칭
    const newStage2: Record<string, { fund: string; note: string }> = {}
    for (const c of stage2Cases) {
      const name = getCaseName(c)
      const past = (latest.data?.stage2_notes || []).find(
        (p: any) => p.caseId === c.id || p.company === name
      )
      if (past && (past.fund || past.note)) {
        newStage2[c.id] = { fund: past.fund || '', note: past.note || '' }
      }
    }
    // active_case_notes: caseId 또는 업체명으로 매칭
    const newCaseNotes: Record<string, string> = {}
    for (const c of processingCases) {
      const name = getCaseName(c)
      const past = (latest.data?.active_case_notes || latest.data?.processed || []).find(
        (p: any) => p.caseId === c.id || p.company === name
      )
      if (past && past.note) {
        newCaseNotes[c.id] = past.note
      }
    }
    setStage2Notes(newStage2)
    setCaseNotes(newCaseNotes)
    setSpecialNotes(latest.data?.special_notes || '')
  }

  async function handleSubmit() {
    setSubmitting(true)
    const reportData = {
      auto_stats: {
        month_revenue: monthRevenue,
        real_insp_count: realInspCases.length,
        real_insp_names: realInspCases.map(getCaseName),
        approval_count: approvalCases.length,
        approval_names: approvalCases.map(getCaseName),
        payment_count: paymentCases.length,
        payment_names: paymentCases.map(getCaseName),
        stage1_count: stage1Cases.length,
        stage1_names: stage1Cases.map(getCaseName),
        stage2_count: stage2Cases.length,
      },
      stage2_notes: stage2Cases.map(c => ({
        company: getCaseName(c),
        caseId: c.id,
        fund: stage2Notes[c.id]?.fund || '',
        note: stage2Notes[c.id]?.note || '',
      })),
      active_case_notes: processingCases.map(c => ({
        company: getCaseName(c),
        institution: c.institution || '',
        caseId: c.id,
        note: caseNotes[c.id] || '',
      })),
      special_notes: specialNotes,
    }
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report_type: 'ops_daily', report_date: todayStr, data: reportData }),
    })
    if (res.ok) {
      setSubmitted(true)
      setStage2Notes({})
      setCaseNotes({})
      setSpecialNotes('')
    }
    setSubmitting(false)
  }

  const opsReports = pastReports.filter(r => r.report_type === 'ops_daily' || r.report_type === 'ops_morning')

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      {/* 제출 완료 팝업 */}
      {submitted && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[9999] px-6">
          <div className="bg-white rounded-3xl shadow-2xl p-8 w-full max-w-sm text-center">
            <div className="w-20 h-20 rounded-full bg-violet-100 flex items-center justify-center mx-auto mb-5">
              <span className="text-4xl">✓</span>
            </div>
            <h2 className="text-xl font-black text-gray-900 mb-2">업무보고 완료!</h2>
            <p className="text-sm text-gray-500 mb-1">대표님께 전송되었습니다.</p>
            <p className="text-xs text-gray-400 mb-7">{todayStr} · {userName}</p>
            <button onClick={() => setSubmitted(false)}
              className="w-full bg-violet-500 hover:bg-violet-600 text-white font-bold py-3.5 rounded-2xl text-sm transition-colors">
              확인
            </button>
          </div>
        </div>
      )}

      {/* ── 1. 이달 자동 현황 ── */}
      <div className="bg-gradient-to-r from-[#1B2A45] to-violet-800 rounded-xl px-5 py-4 text-white">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-sm">관리팀 일일업무보고</h3>
          <span className="text-white/50 text-xs">{todayStr} · {userName}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="bg-white/10 rounded-lg px-3 py-2 text-center">
            <p className="text-white/50 text-[10px] mb-0.5">이달 매출</p>
            <p className="text-white font-black text-base">
              {monthRevenue === null ? '—' : monthRevenue >= 10000 ? Math.round(monthRevenue / 10000) + '만' : monthRevenue.toLocaleString()}
            </p>
            {putoCount !== null && putoCount > 0 && (
              <p className="text-sky-300 text-[9px] mt-0.5">뿌토 {putoCount}건</p>
            )}
          </div>
          {[
            { label: '실사 전', cases: realInspCases },
            { label: '승인 전', cases: approvalCases },
            { label: '입금 전', cases: paymentCases },
          ].map(({ label, cases }) => (
            <div key={label} className="bg-white/10 rounded-lg px-3 py-2">
              <p className="text-white/50 text-[10px] mb-0.5">{label} <span className="font-black text-white">{cases.length}개</span></p>
              <div className="flex flex-wrap gap-1">
                {cases.slice(0, 4).map(c => (
                  <span key={c.id} className="text-[9px] bg-white/20 text-white rounded px-1.5 py-0.5 font-medium truncate max-w-[80px]">
                    {getCaseName(c)}
                  </span>
                ))}
                {cases.length > 4 && <span className="text-[9px] text-white/40">+{cases.length - 4}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── 2. 흡수 현황 ── */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100">
          <p className="text-xs font-bold text-gray-700">흡수 현황</p>
        </div>
        <div className="flex gap-0 divide-x divide-gray-100">
          {/* 1차흡수 */}
          <div className="flex-1 p-4">
            <p className="text-[10px] font-bold text-sky-500 mb-2">1차흡수 대기 ({stage1Cases.length})</p>
            {stage1Cases.length === 0 ? (
              <p className="text-xs text-gray-300 italic">없음</p>
            ) : (
              <div className="space-y-1">
                {stage1Cases.map(c => (
                  <div key={c.id} className="flex items-center gap-2 bg-sky-50 rounded-lg px-2 py-1.5">
                    <span className="text-xs font-medium text-sky-800 flex-1 truncate">{getCaseName(c)}</span>
                    <span className="text-[9px] text-sky-400">1차 검토 중</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          {/* 2차흡수 */}
          <div className="flex-1 p-4">
            <p className="text-[10px] font-bold text-orange-500 mb-2">2차흡수 대기 ({stage2Cases.length})</p>
            {stage2Cases.length === 0 ? (
              <p className="text-xs text-gray-300 italic">없음</p>
            ) : (
              <div className="space-y-2">
                {stage2Cases.map(c => (
                  <div key={c.id} className="bg-orange-50 rounded-lg px-3 py-2 border border-orange-100">
                    <p className="text-xs font-bold text-orange-800 mb-1.5">{getCaseName(c)}</p>
                    <input
                      value={stage2Notes[c.id]?.fund || ''}
                      onChange={e => setStage2Notes(p => ({ ...p, [c.id]: { ...p[c.id], fund: e.target.value } }))}
                      placeholder="어디에 무슨 자금으로?"
                      className="w-full text-xs border border-orange-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-orange-300 bg-white mb-1"
                    />
                    <input
                      value={stage2Notes[c.id]?.note || ''}
                      onChange={e => setStage2Notes(p => ({ ...p, [c.id]: { ...p[c.id], note: e.target.value } }))}
                      placeholder="특이사항"
                      className="w-full text-xs border border-orange-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-orange-300 bg-white"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 3. 처리업체 현황 (신청완료 이후) ── */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <p className="text-xs font-bold text-gray-700">처리업체 현황</p>
          <span className="text-[10px] text-gray-400">{processingCases.length}건 · 신청완료 이후 기관 진행 중</span>
        </div>
        {processingCases.length === 0 ? (
          <div className="p-6 text-center text-xs text-gray-300">신청완료 이후 진행 중인 업체가 없습니다</div>
        ) : (
          <div className="divide-y divide-gray-50">
            {processingCases.map(c => (
              <div key={c.id} className="px-4 py-3 space-y-2">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-[#1B2A45] truncate flex-1">{getCaseName(c)}</p>
                  <span className="text-[10px] text-gray-400 shrink-0">{c.institution || '기관 미정'}</span>
                </div>
                <textarea
                  value={caseNotes[c.id] || ''}
                  onChange={e => setCaseNotes(p => ({ ...p, [c.id]: e.target.value }))}
                  placeholder="특이사항 — 현재 진행 상황, 이슈, 대표님께 보고할 내용 등"
                  rows={2}
                  className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-violet-300 resize-none"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── 4. 특이사항 ── */}
      <div className="bg-white rounded-xl border border-gray-100 p-4">
        <label className="text-xs font-bold text-gray-700 block mb-2">기타 특이사항</label>
        <textarea
          value={specialNotes}
          onChange={e => setSpecialNotes(e.target.value)}
          rows={3}
          placeholder="대표님께 따로 알릴 사항이 있으면 입력하세요"
          className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400/50 resize-none"
        />
      </div>

      {/* 어제와 동일 버튼 */}
      {pastReports.filter(r => r.report_type === 'ops_daily' || r.report_type === 'ops_morning').length > 0 && (
        <button
          type="button"
          onClick={loadYesterdayReport}
          className="w-full bg-white border border-[#1B2A45]/20 hover:border-[#1B2A45]/50 text-[#1B2A45]/70 hover:text-[#1B2A45] py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2">
          <span className="text-base">↩</span>
          어제와 동일 — 이전 보고 내용 불러오기
          <span className="text-[10px] text-gray-400 font-normal">
            ({pastReports.filter(r => r.report_type === 'ops_daily' || r.report_type === 'ops_morning')[0]?.report_date})
          </span>
        </button>
      )}

      <button onClick={handleSubmit} disabled={submitting}
        className="w-full bg-violet-500 hover:bg-violet-600 disabled:opacity-50 text-white py-3 rounded-xl text-sm font-semibold transition-colors">
        {submitting ? '전송 중...' : '업무보고 전송 →'}
      </button>

      {/* ── 과거 보고 목록 ── */}
      {opsReports.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-50 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-700">지난 업무보고</h3>
            <span className="text-xs text-gray-400">{opsReports.length}건</span>
          </div>
          <div className="divide-y divide-gray-50">
            {opsReports.slice(0, 30).map(r => (
              <div key={r.id} className="px-5 py-3 flex items-center justify-between hover:bg-gray-50">
                <div>
                  <span className="text-sm font-medium text-gray-800">{r.report_date}</span>
                  <p className="text-xs text-gray-400 mt-0.5">
                    처리 {r.data?.active_case_notes?.length || r.data?.processed?.length || 0}건
                    {(r.data?.auto_stats?.stage2_count > 0) && (
                      <span className="text-orange-500 font-semibold ml-2">2차흡수 {r.data.auto_stats.stage2_count}건</span>
                    )}
                  </p>
                </div>
                <button onClick={() => setViewReport(r)} className="text-xs text-blue-500 hover:text-blue-700">상세보기</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 상세보기 모달 */}
      {viewReport && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white px-6 py-4 border-b border-gray-100 flex items-center justify-between rounded-t-2xl">
              <div>
                <h3 className="font-bold text-gray-900">관리팀 업무보고</h3>
                <p className="text-xs text-gray-400 mt-0.5">{viewReport.report_date} · {userName}</p>
              </div>
              <button onClick={() => setViewReport(null)} className="text-gray-400 hover:text-gray-700 text-xl">✕</button>
            </div>
            <div className="p-6 space-y-4">
              {viewReport.data?.auto_stats && (
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">자동 현황</p>
                  <div className="grid grid-cols-2 gap-2">
                    {viewReport.data.auto_stats.month_revenue != null && (
                      <div className="bg-gray-50 rounded-lg p-2 text-center">
                        <p className="text-[10px] text-gray-400">이달 수수료</p>
                        <p className="text-sm font-black text-[#1B2A45]">{(viewReport.data.auto_stats.month_revenue || 0).toLocaleString()}원</p>
                      </div>
                    )}
                    {[
                      { key: 'real_insp', label: '실사 전', names: 'real_insp_names' },
                      { key: 'approval', label: '승인 전', names: 'approval_names' },
                      { key: 'payment', label: '입금 전', names: 'payment_names' },
                    ].map(({ key, label, names }) => viewReport.data.auto_stats[key + '_count'] > 0 && (
                      <div key={key} className="bg-gray-50 rounded-lg p-2">
                        <p className="text-[10px] text-gray-400">{label} {viewReport.data.auto_stats[key + '_count']}건</p>
                        <p className="text-xs text-gray-600 mt-0.5">{(viewReport.data.auto_stats[names] || []).join(', ')}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {(viewReport.data?.stage2_notes || []).length > 0 && (
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">2차흡수 대기</p>
                  <div className="space-y-2">
                    {viewReport.data.stage2_notes.map((item: any, i: number) => (
                      <div key={i} className="bg-orange-50 rounded-lg p-2.5 border border-orange-100">
                        <p className="text-xs font-bold text-orange-800">{item.company}</p>
                        {item.fund && <p className="text-xs text-gray-600 mt-0.5">자금: {item.fund}</p>}
                        {item.note && <p className="text-xs text-gray-500 mt-0.5">{item.note}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {(viewReport.data?.active_case_notes || viewReport.data?.processed || []).length > 0 && (
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">처리업체 현황</p>
                  <div className="space-y-2">
                    {(viewReport.data.active_case_notes || viewReport.data.processed || []).map((item: any, i: number) => (
                      <div key={i} className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-gray-800 text-sm">{item.company}</span>
                          {item.institution && <span className="text-[10px] text-gray-500">{item.institution}</span>}
                        </div>
                        {item.note && <p className="text-xs text-gray-500 mt-0.5">{item.note}</p>}
                        {item.memo && <p className="text-xs text-gray-500 mt-0.5">{item.memo}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {viewReport.data?.special_notes && (
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">특이사항</p>
                  <p className="text-sm text-gray-700 bg-amber-50 rounded-xl p-3 border border-amber-100">{viewReport.data.special_notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────
// Main OpsDashboard
// ──────────────────────────────────────────────────────────────────────
import BalanceTab from '@/components/shared/BalanceTab'
import { PrepayChip, PrepayBanner } from '@/components/shared/PrepayBadge'
import { prepayDeal } from '@/lib/dealKind'

export default function OpsDashboard({ userId, userName }: Props) {
  const { data: session } = useSession()
  const userRole = (session?.user as any)?.role || 'ops'
  const [activeTab, setActiveTab] = useHistoryState<OpsTab>('t', 'dashboard', ['dashboard','active','expired','refund','completed','newdb','ops_contract','balance','report','revenue','schedule','profile'])
  const [stageFilter, setStageFilter] = useState('')   // 진행중업체 소분류(실제 진행 상황)
  const [menuOpen, setMenuOpen] = useState(false)
  const [cases, setCases] = useState<OpsCase[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [splitActive, setSplitActive] = useState(false)
  const saveChain = useRef<Record<string, Promise<void>>>({})
  const [contractDocCase, setContractDocCase] = useState<OpsCase | null>(null)   // 계약서 만들기 대상
  const [openPanelIds, setOpenPanelIds] = useState<string[]>([])
  const [closingPanelIds, setClosingPanelIds] = useState<string[]>([])
  const [installPrompt, setInstallPrompt] = useState<any>(null)
  const [installable, setInstallable] = useState(false)
  const [notices, setNotices] = useState<any[]>([])
  // ── 메모장 ──────────────────────────────────────────────
  const [notepadOpen, setNotepadOpen] = useState(false)
  const [notepadOpacity, setNotepadOpacity] = useState(90)
  const [notepadSize, setNotepadSize] = useState({ w: 300, h: 480 })
  const [notepadInput, setNotepadInput] = useState('')
  const [addPeriod, setAddPeriod] = useState<'today' | 'week' | 'month'>('today')
  const [memoText, setMemoText] = useState(() => {
    if (typeof window !== 'undefined') { try { return localStorage.getItem('ops-notepad-memo') || '' } catch { return '' } }
    return ''
  })
  const notepadResizeRef = useRef({ active: false, startX: 0, startY: 0, startW: 0, startH: 0 })
  function onNotepadResizeStart(e: React.MouseEvent) {
    e.preventDefault()
    notepadResizeRef.current = { active: true, startX: e.clientX, startY: e.clientY, startW: notepadSize.w, startH: notepadSize.h }
    function onMove(ev: MouseEvent) {
      if (!notepadResizeRef.current.active) return
      setNotepadSize({
        w: Math.max(240, Math.min(640, notepadResizeRef.current.startW + ev.clientX - notepadResizeRef.current.startX)),
        h: Math.max(300, Math.min(900, notepadResizeRef.current.startH + ev.clientY - notepadResizeRef.current.startY)),
      })
    }
    function onUp() {
      notepadResizeRef.current.active = false
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }
  const [todos, setTodos] = useState<{id: string; text: string; checked: boolean; period: 'today' | 'week' | 'month'}[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem('ops-daily-todos') || '[]')
        return saved.map((t: any) => ({ ...t, period: t.period || 'today' }))
      } catch { return [] }
    }
    return []
  })
  function saveTodos(next: typeof todos) {
    setTodos(next)
    if (typeof window !== 'undefined') localStorage.setItem('ops-daily-todos', JSON.stringify(next))
  }
  function addTodo(text: string, period: 'today' | 'week' | 'month' = 'today') {
    if (!text.trim()) return
    saveTodos([...todos, { id: Date.now().toString(), text: text.trim(), checked: false, period }])
    setNotepadInput('')
  }
  function toggleTodo(id: string) { saveTodos(todos.map(t => t.id === id ? { ...t, checked: !t.checked } : t)) }
  function deleteTodo(id: string) { saveTodos(todos.filter(t => t.id !== id)) }

  useEffect(() => {
    const handler = (e: any) => { e.preventDefault(); setInstallPrompt(e); setInstallable(true) }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  async function handleInstall() {
    if (!installPrompt) return
    installPrompt.prompt()
    const { outcome } = await installPrompt.userChoice
    if (outcome === 'accepted') { setInstallable(false); setInstallPrompt(null) }
  }

  async function loadCases() {
    setLoading(true)
    const res = await fetch('/api/ops-cases')
    const data = await res.json()
    setCases(data.cases || [])
    setLoading(false)
  }

  useEffect(() => { loadCases() }, [])

  useEffect(() => {
    fetch('/api/settings?key=inst_lists')
      .then(r => r.json())
      .then(({ settings }) => {
        if (settings?.direct || settings?.indirect) {
          updateInstLists(
            settings.direct || INST_DIRECT_DEF,
            settings.indirect || INST_INDIRECT_DEF,
          )
          setCases(prev => [...prev]) // 리렌더 트리거
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetch('/api/notices?team=ops&_t=' + Date.now())
      .then(r => r.json())
      .then(d => {
        const all = (d.notices || [])
        setNotices(all.filter((n: any) => n.notice_type !== 'supply_config' && n.notice_type !== 'supply_count'))
      })
      .catch(() => {})
  }, [])

  // 패널 열리면 배경 스크롤 잠금 (iOS 호환)
  useEffect(() => {
    if (openPanelIds.length > 0) {
      const scrollY = window.scrollY
      document.body.style.overflow = 'hidden'
      document.body.style.position = 'fixed'
      document.body.style.top = `-${scrollY}px`
      document.body.style.width = '100%'
    } else {
      const scrollY = Math.abs(parseInt(document.body.style.top || '0', 10))
      document.body.style.overflow = ''
      document.body.style.position = ''
      document.body.style.top = ''
      document.body.style.width = ''
      if (scrollY) window.scrollTo(0, scrollY)
    }
    return () => {
      const scrollY = Math.abs(parseInt(document.body.style.top || '0', 10))
      document.body.style.overflow = ''
      document.body.style.position = ''
      document.body.style.top = ''
      document.body.style.width = ''
      if (scrollY) window.scrollTo(0, scrollY)
    }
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
    setTimeout(() => {
      setOpenPanelIds([])
      setClosingPanelIds([])
    }, 300)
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

  // 카드가 열려 있는 동안은 뒤쪽 화면이 스크롤되지 않게 잠근다
  useEffect(() => {
    if (openPanelIds.length === 0) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [openPanelIds.length > 0])

  const handleSave = useCallback((id: string, patch: Record<string, any>) => {
    setCases(prev => prev.map(c => {
      if (c.id !== id) return c
      const mergedDetails = patch.details ? { ...(c.details || {}), ...patch.details } : c.details
      const mergedTimeline = patch.timeline !== undefined ? patch.timeline : c.timeline
      return { ...c, ...patch, details: mergedDetails, timeline: mergedTimeline }
    }))
    // 지연 없이 바로 저장 — 같은 카드의 저장은 순서대로 이어서 보낸다 (앞선 변경이 뒤 변경에 덮이지 않도록)
    const prevSave = saveChain.current[id] || Promise.resolve()
    saveChain.current[id] = prevSave.then(() => fetch(`/api/ops-cases/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      keepalive: true,
    })).then(() => {}, () => {})
  }, [])

  const q = searchQuery.trim().toLowerCase()
  const filteredCases = q.length >= 1
    ? cases.filter(c =>
        (c.customers?.details?.company || '').toLowerCase().includes(q) ||
        (c.customers?.company || '').toLowerCase().includes(q) ||
        ((c as any).customer_name || '').toLowerCase().includes(q) ||
        (c.details?.incall_journal?.company || '').toLowerCase().includes(q) ||
        (c.customers?.name || '').toLowerCase().includes(q) ||
        (c.customers?.phone || '').replace(/-/g, '').includes(q.replace(/-/g, '')) ||
        ((c as any).phone || '').replace(/-/g, '').includes(q.replace(/-/g, '')) ||
        (c.institution || '').toLowerCase().includes(q)
      )
    : cases

  const newdbCases     = filteredCases.filter(c => NEWDB_STAGE_KEYS.has(c.progress_stage))
  const refundCases    = filteredCases.filter(c => REFUND_STAGE_KEYS.has(c.progress_stage) || c.is_refund)
  const completedCases = filteredCases.filter(c => COMPLETED_STAGE_KEYS.has(c.progress_stage) || c.is_completed)
  const expiredCases   = filteredCases.filter(c =>
    !NEWDB_STAGE_KEYS.has(c.progress_stage) &&
    !REFUND_STAGE_KEYS.has(c.progress_stage) && !c.is_refund &&
    !COMPLETED_STAGE_KEYS.has(c.progress_stage) && !c.is_completed &&
    (ACTIVE_STAGE_KEYS.has(c.progress_stage) || true) &&
    isContractExpired(c)
  )
  const expiredIds = new Set(expiredCases.map(c => c.id))
  const activeCases    = filteredCases.filter(c =>
    !NEWDB_STAGE_KEYS.has(c.progress_stage) &&
    !expiredIds.has(c.id) && (
      ACTIVE_STAGE_KEYS.has(c.progress_stage) ||
      (!REFUND_STAGE_KEYS.has(c.progress_stage) && !COMPLETED_STAGE_KEYS.has(c.progress_stage) && !c.is_refund && !c.is_completed)
    )
  )

  // 진행중업체 소분류 — 지금 실제로 있는 진행 단계만 건수와 함께
  const stageCounts: Record<string, number> = {}
  activeCases.forEach(c => { const st = c.progress_stage || '미선택'; stageCounts[st] = (stageCounts[st] || 0) + 1 })
  const stageOrder = [...PIPELINE_STAGES.map(x => x.key), '미선택']
  const stageChips = Object.keys(stageCounts).sort((a, b) => (stageOrder.indexOf(a) === -1 ? 99 : stageOrder.indexOf(a)) - (stageOrder.indexOf(b) === -1 ? 99 : stageOrder.indexOf(b)))
  const shownActive = stageFilter ? activeCases.filter(c => (c.progress_stage || '미선택') === stageFilter) : activeCases

  const tabCounts: Record<OpsTab, number | null> = {
    dashboard:    null,
    active:       activeCases.length,
    expired:      expiredCases.length,
    refund:       refundCases.length,
    completed:    completedCases.length,
    newdb:        newdbCases.length,
    ops_contract: null,
    balance:      null,
    report:       null,
    revenue:      null,
    schedule:     null,
    profile:      null,
  }

  return (
    <PullToRefresh onRefresh={loadCases}>
    <div className="min-h-screen page-bg">
      {splitActive && <SplitView onClose={() => setSplitActive(false)} />}
      {/* Header */}
      <header className="bg-[#1B2A45] px-4 md:px-6 py-3 flex items-center justify-between sticky top-0 z-30 shadow-md">
        <Link href="/" className="relative h-8 w-24 shrink-0 block">
          <Image src="/images/logo.png" alt="HUNDRED" fill className="object-contain object-left brightness-0 invert" unoptimized />
        </Link>
        <span className="text-white/50 text-xs font-medium hidden md:block">
          {opsTabs.find(t => t.key === activeTab)?.label ?? '관리팀 대시보드'}
        </span>
        <div className="flex items-center gap-2 relative">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="업체명·이름·기관..."
              className="bg-white/10 text-white placeholder-white/40 text-xs px-3 py-1.5 rounded-lg border border-white/20 focus:outline-none focus:bg-white/20 w-28 md:w-40"
            />
            {q.length >= 1 && (
              <button onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-white/50 hover:text-white text-xs">✕</button>
            )}
            {/* 검색 결과 드롭다운 */}
            {q.length >= 1 && filteredCases.length > 0 && filteredCases.length < cases.length && (
              <div className="absolute top-full left-0 mt-1 bg-white rounded-xl shadow-2xl border border-gray-200 z-50 w-80 max-h-80 overflow-y-auto">
                <p className="text-[10px] text-gray-400 px-3 pt-2.5 pb-1 font-semibold">{filteredCases.length}건 검색됨</p>
                {filteredCases.slice(0, 15).map((c: any) => {
                  const company = c.customers?.details?.company || c.customers?.company || c.customer_name || c.details?.incall_journal?.company || '(업체명 없음)'
                  const phone = c.customers?.phone || c.phone || ''
                  const tabKey = NEWDB_STAGE_KEYS.has(c.progress_stage) ? 'newdb'
                    : (REFUND_STAGE_KEYS.has(c.progress_stage) || c.is_refund) ? 'refund'
                    : (COMPLETED_STAGE_KEYS.has(c.progress_stage) || c.is_completed) ? 'completed'
                    : expiredIds.has(c.id) ? 'expired'
                    : 'active'
                  const tabLabel: Record<string, string> = { active: '진행중', expired: '기간만료', refund: '환불', completed: '종료', newdb: '신규DB' }
                  return (
                    <button key={c.id}
                      onClick={() => {
                        setActiveTab(tabKey as any)
                        setSearchQuery('')
                        // 스크롤 to ops case
                        setTimeout(() => {
                          const el = document.getElementById(`opscase-${c.id}`)
                          if (el) {
                            el.scrollIntoView({ behavior: 'smooth', block: 'center' })
                            el.classList.add('ring-2', 'ring-[#C5A258]', 'ring-offset-1')
                            setTimeout(() => el.classList.remove('ring-2', 'ring-[#C5A258]', 'ring-offset-1'), 2500)
                          } else {
                            // OpsCard 안에 있는 경우 togglePanel로 열기
                            setOpenPanelIds(prev => prev.includes(c.id) ? prev : [...prev, c.id])
                          }
                        }, 200)
                      }}
                      className="w-full text-left px-3 py-2.5 hover:bg-gray-50 transition-colors flex items-center justify-between gap-2 border-t border-gray-50">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800 truncate">{company}</p>
                        <p className="text-[11px] text-gray-400 truncate">{phone} · {c.institution || '기관미정'} · {c.ops_user_name || '-'}</p>
                      </div>
                      <span className="shrink-0 text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded-full">
                        {tabLabel[tabKey]}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
            {q.length >= 1 && filteredCases.length === 0 && (
              <div className="absolute top-full left-0 mt-1 bg-white rounded-xl shadow-xl border border-gray-200 z-50 w-72 px-4 py-3 text-xs text-gray-400">
                검색 결과 없음
              </div>
            )}
          </div>
          {/* 창분할 버튼 */}
          <button
            onClick={() => setSplitActive(true)}
            className="text-[11px] px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap font-medium hidden md:block text-white/50 hover:text-white hover:bg-white/10"
            title="창 분할 — 화면을 두 패널로 나눠서 독립적으로 사용">
            ⊞ 분할
          </button>
          <button
            onClick={() => setNotepadOpen(v => !v)}
            className={`text-[11px] px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap font-medium ${notepadOpen ? 'bg-[#C5A258]/80 text-white' : 'text-white/50 hover:text-white hover:bg-white/10'}`}>
            메모
          </button>
          <button onClick={() => setActiveTab('dashboard')}
            className="text-white/50 hover:text-white text-[11px] px-2 py-1.5 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap hidden md:block font-medium">
            홈
          </button>
          <button onClick={() => setMenuOpen(!menuOpen)} aria-label="메뉴"
            className={`flex flex-col gap-[5px] p-2 rounded-lg transition-colors ${menuOpen ? 'bg-white/20' : 'hover:bg-white/10'}`}>
            <span className={`block w-5 h-0.5 bg-white/80 transition-all origin-center ${menuOpen ? 'rotate-45 translate-y-[7px]' : ''}`} />
            <span className={`block w-5 h-0.5 bg-white/80 transition-all ${menuOpen ? 'opacity-0' : ''}`} />
            <span className={`block w-5 h-0.5 bg-white/80 transition-all origin-center ${menuOpen ? '-rotate-45 -translate-y-[7px]' : ''}`} />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute top-full right-0 mt-2 bg-white border border-[#E8E2D4] rounded-2xl shadow-2xl z-50 py-2 min-w-[200px]">
                <div className="px-4 py-3 border-b border-[#E8E2D4] mb-1">
                  <p className="text-[10px] text-[#C5A258] font-bold tracking-wide uppercase mb-0.5">관리팀</p>
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-[#1B2A45]">{userName}</p>
                    <button onClick={async () => { try { sessionStorage.removeItem('pin_verified'); sessionStorage.removeItem('pin_user_id'); sessionStorage.removeItem('pin_last_activity') } catch {} await signOut({ redirect: false }); window.location.replace('/login') }}
                      className="text-[10px] text-gray-400 hover:text-red-500 transition-colors font-medium">로그아웃</button>
                  </div>
                  {installable && (
                    <button onClick={() => { handleInstall(); setMenuOpen(false) }}
                      className="mt-2 w-full flex items-center justify-center gap-1.5 text-xs border border-[#1B2A45]/20 hover:border-[#C5A258]/60 text-[#1B2A45]/60 hover:text-[#C5A258] font-semibold px-3 py-1.5 rounded-lg transition-colors">
                      앱 설치
                    </button>
                  )}
                </div>
                {opsTabs.map(tab => (
                  <button key={tab.key} onClick={() => { setActiveTab(tab.key); setMenuOpen(false) }}
                    className={`w-full text-left px-4 py-3 text-sm transition-colors flex items-center justify-between gap-3 ${
                      activeTab === tab.key
                        ? 'text-[#C5A258] font-semibold bg-[#C5A258]/8'
                        : 'text-[#1B2A45]/65 hover:text-[#1B2A45] hover:bg-[#FAF8F3]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${activeTab === tab.key ? 'bg-[#C5A258]' : 'bg-transparent'}`} />
                      {tab.label}
                    </div>
                    {tabCounts[tab.key] !== null && tabCounts[tab.key]! > 0 && (
                      <span className="text-[10px] bg-[#1B2A45]/10 text-[#1B2A45]/60 px-1.5 py-0.5 rounded-full font-bold">
                        {tabCounts[tab.key]}
                      </span>
                    )}
                  </button>
                ))}
                <div className="border-t border-gray-100 mt-1 pt-1">
                  <p className="px-4 pt-1 text-[10px] text-gray-400 font-bold">📁 보관함</p>
                  {archiveTabs.map(tab => (
                    <button key={tab.key} onClick={() => { setActiveTab(tab.key); setMenuOpen(false) }}
                      className={`w-full text-left px-4 py-2 text-xs flex items-center justify-between ${activeTab === tab.key ? 'text-[#C5A258] font-semibold' : 'text-gray-400 hover:text-gray-600'}`}>
                      {tab.label}<span className="text-[10px]">{tabCounts[tab.key]}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </header>

      {/* 데스크탑 탭바 */}
      <div className="hidden md:flex bg-white border-b border-gray-200 sticky top-[52px] z-20 px-6 overflow-x-auto shadow-sm">
        {opsTabs.map(tab => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)}
            className={`relative px-4 py-3 text-sm whitespace-nowrap shrink-0 transition-colors font-medium flex items-center gap-1.5 ${
              activeTab === tab.key ? 'text-[#1B2A45]' : 'text-[#1B2A45]/45 hover:text-[#1B2A45]/75'
            }`}>
            {tab.label}
            {tabCounts[tab.key] !== null && tabCounts[tab.key]! > 0 && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                activeTab === tab.key ? 'bg-[#1B2A45] text-white' : 'bg-gray-100 text-gray-500'
              }`}>{tabCounts[tab.key]}</span>
            )}
            {activeTab === tab.key && (
              <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#C5A258] rounded-full" />
            )}
          </button>
        ))}
        <span className="self-center mx-2 h-4 w-px bg-gray-200 shrink-0" />
        {archiveTabs.map(tab => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)}
            className={`px-3 py-3 text-xs whitespace-nowrap shrink-0 transition-colors ${activeTab === tab.key ? 'text-[#1B2A45] font-bold' : 'text-gray-300 hover:text-gray-500'}`}>
            {tab.label} <span className="text-[10px]">{tabCounts[tab.key]}</span>
          </button>
        ))}
      </div>

      {/* 콘텐츠 */}
      <div className="px-4 md:px-6 py-5 max-w-[1800px] mx-auto pb-24 md:pb-6">

        {/* ── 대시보드 ── */}
        {activeTab === 'dashboard' && (
          loading ? (
            <div className="text-center py-16 text-[#1B2A45]/40 text-sm">불러오는 중...</div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-4">
              {/* 인사 + 새로고침 */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-400">{new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</p>
                  <h2 className="font-black text-[#1B2A45] text-lg leading-tight">{userName}님, 안녕하세요</h2>
                </div>
                <button onClick={loadCases}
                  className="text-xs bg-white border border-[#E8E2D4] text-[#1B2A45]/60 px-3 py-1.5 rounded-xl hover:border-[#1B2A45]/30 transition-colors flex items-center gap-1">
                  <span className="text-sm">↻</span> 새로고침
                </button>
              </div>

              {/* 이달 매출 — 메인보드 (제일 위) */}
              <OpsMiniRevenue userName={userName} />

              {/* 주요 케이스 현황 */}
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setActiveTab('active')}
                  className="bg-white border border-[#1B2A45]/10 rounded-2xl p-4 text-left shadow-sm active:scale-[0.98] transition-transform hover:border-[#1B2A45]/30">
                  <p className="text-4xl font-black text-[#1B2A45]">{activeCases.length}</p>
                  <p className="text-sm font-bold mt-1 text-[#1B2A45]/80">진행중업체</p>
                  <p className="text-[10px] text-gray-400 mt-0.5">탭하여 상세보기 →</p>
                </button>
                <button onClick={() => setActiveTab('newdb')}
                  className="bg-white border border-emerald-200 rounded-2xl p-4 text-left shadow-sm active:scale-[0.98] transition-transform hover:border-emerald-400">
                  <p className="text-4xl font-black text-emerald-600">{newdbCases.length}</p>
                  <p className="text-sm font-bold mt-1 text-emerald-700">신규DB (뿌토)</p>
                  <p className="text-[10px] text-gray-400 mt-0.5">흡수 대기 중 →</p>
                </button>
              </div>

              <p className="text-[11px] text-gray-400 px-1">
                📁 보관함 —{' '}
                <button onClick={() => setActiveTab('expired')} className="underline hover:text-gray-600">계약기간만료 {expiredCases.length}</button>{' · '}
                <button onClick={() => setActiveTab('refund')} className="underline hover:text-gray-600">환불 {refundCases.length}</button>{' · '}
                <button onClick={() => setActiveTab('completed')} className="underline hover:text-gray-600">종료 {completedCases.length}</button>
              </p>

              {/* 기관별 현황 */}
              <DashboardOverview cases={cases} />

              {/* 공지사항 */}
              {notices.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-gray-500 px-1">공지사항</p>
                  {notices.map(n => (
                    <div key={n.id} className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                      <p className="font-semibold text-[#1B2A45] text-sm">{n.title}</p>
                      {n.content && <p className="text-xs text-gray-600 mt-1 whitespace-pre-wrap">{n.content}</p>}
                      <p className="text-[10px] text-gray-400 mt-1.5">{new Date(n.created_at).toLocaleDateString('ko-KR')}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* 기타 메뉴 */}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { tab: 'ops_contract' as OpsTab, label: '관리팀계약', desc: '직접 계약 관리', accent: 'border-violet-200 hover:border-violet-400' },
                  { tab: 'report' as OpsTab, label: '관리팀보고', desc: '업무 보고 현황', accent: 'border-blue-200 hover:border-blue-400' },
                  { tab: 'revenue' as OpsTab, label: '매출 현황', desc: '월별·직원별 분석', accent: 'border-teal-200 hover:border-teal-400' },
                  { tab: 'profile' as OpsTab, label: '사원정보', desc: '내 프로필', accent: 'border-gray-200 hover:border-gray-300' },
                ].map(item => (
                  <button key={item.tab} onClick={() => setActiveTab(item.tab)}
                    className={`bg-white border rounded-xl p-3.5 text-left transition-colors ${item.accent}`}>
                    <p className="text-sm font-bold text-[#1B2A45]">{item.label}</p>
                    <p className="text-[10px] text-gray-400 mt-0.5">{item.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          )
        )}

        {/* ── 진행중업체 ── */}
        {activeTab === 'active' && (
          <div className="max-w-[1800px] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[#1B2A45] text-base">진행중업체</h2>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">{activeCases.length}건</span>
                <button onClick={loadCases}
                  className="text-xs bg-white border border-[#E8E2D4] text-[#1B2A45]/60 px-3 py-1.5 rounded-lg hover:border-[#1B2A45]/30 transition-colors">
                  새로고침
                </button>
              </div>
            </div>
            {/* 진행 상황 소분류 — 서류받는중 / 실사대기 / 입금전 … */}
            {stageChips.length > 0 && (
              <div className="flex gap-1.5 flex-wrap items-center">
                <span className="text-[11px] text-gray-400 font-semibold mr-1">진행 상황</span>
                <button onClick={() => setStageFilter('')}
                  className={`text-xs px-3 py-1 rounded-full font-bold border transition-colors ${stageFilter === '' ? 'bg-[#1B2A45] text-white border-[#1B2A45]' : 'bg-white text-gray-600 border-gray-200 hover:border-[#C5A258]'}`}>
                  전체 {activeCases.length}
                </button>
                {stageChips.map(st => (
                  <button key={st} onClick={() => setStageFilter(f => (f === st ? '' : st))}
                    className={`text-xs px-3 py-1 rounded-full font-bold border transition-colors ${stageFilter === st ? 'bg-[#C5A258] text-white border-[#C5A258]' : 'bg-white text-gray-600 border-gray-200 hover:border-[#C5A258]'}`}>
                    {st === 'absorbed' ? '흡수완료' : st === 'completed' ? '완료' : st} {stageCounts[st]}
                  </button>
                ))}
              </div>
            )}
            {loading ? (
              <div className="text-center py-16 text-[#1B2A45]/40 text-sm">불러오는 중...</div>
            ) : (
              <InstitutionGroupedView
                cases={shownActive}
                openPanelIds={openPanelIds}
                onToggle={togglePanel}
                onScriptToggle={(id, val) =>
                  handleSave(id, { details: { ...(cases.find(x => x.id === id)?.details || {}), script_sent: val } })
                }
                onSave={handleSave}
              />
            )}
          </div>
        )}

        {/* ── 환불업체 ── */}
        {activeTab === 'refund' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[#1B2A45] text-base">환불업체</h2>
              <span className="text-xs text-gray-400">{refundCases.length}건</span>
            </div>
            {loading ? (
              <div className="text-center py-16 text-[#1B2A45]/40 text-sm">불러오는 중...</div>
            ) : refundCases.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E8E2D4] p-14 text-center text-[#1B2A45]/40 text-sm">환불 업체가 없습니다</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                {refundCases.map(c => (
                  <OpsCard key={c.id} c={c} isOpen={openPanelIds.includes(c.id)} onToggle={togglePanel} onScriptToggle={() => {}} />
                ))}
              </div>
            )}
            {/* 상세 패널은 우측 슬라이딩 패널로만 표시 (#18) */}
          </div>
        )}

        {/* ── 종료업체 ── */}
        {activeTab === 'completed' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[#1B2A45] text-base">종료업체</h2>
              <span className="text-xs text-gray-400">{completedCases.length}건</span>
            </div>
            {loading ? (
              <div className="text-center py-16 text-[#1B2A45]/40 text-sm">불러오는 중...</div>
            ) : completedCases.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E8E2D4] p-14 text-center text-[#1B2A45]/40 text-sm">종료 업체가 없습니다</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                {completedCases.map(c => (
                  <OpsCard key={c.id} c={c} isOpen={openPanelIds.includes(c.id)} onToggle={togglePanel} onScriptToggle={() => {}} />
                ))}
              </div>
            )}
            {/* 상세 패널은 우측 슬라이딩 패널로만 표시 (#18) */}
          </div>
        )}

        {/* ── 계약기간만료 ── */}
        {activeTab === 'expired' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-[#1B2A45] text-base">계약기간만료</h2>
                <p className="text-xs text-orange-500 mt-0.5">계약일로부터 1년 경과한 진행중 업체</p>
              </div>
              <span className="text-xs text-gray-400">{expiredCases.length}건</span>
            </div>
            {loading ? (
              <div className="text-center py-16 text-[#1B2A45]/40 text-sm">불러오는 중...</div>
            ) : expiredCases.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E8E2D4] p-14 text-center text-[#1B2A45]/40 text-sm">계약기간 만료 업체가 없습니다</div>
            ) : (
              <InstitutionGroupedView
                cases={expiredCases}
                openPanelIds={openPanelIds}
                onToggle={togglePanel}
                onScriptToggle={(id, val) =>
                  handleSave(id, { details: { ...(cases.find(x => x.id === id)?.details || {}), script_sent: val } })
                }
              />
            )}
          </div>
        )}

        {/* ── 신규DB (뿌토) ── */}
        {activeTab === 'newdb' && (
          <OpsNewDbTab cases={newdbCases} userName={userName} onSave={handleSave} onAdded={loadCases} />
        )}

        {/* ── 관리팀계약 ── */}
        {activeTab === 'ops_contract' && (
          <OpsContractTab
            userName={userName}
            openPanelIds={openPanelIds}
            onToggle={togglePanel}
            onScriptToggle={(id, val) =>
              handleSave(id, { details: { ...(cases.find(x => x.id === id)?.details || {}), script_sent: val } })
            }
          />
        )}

        {/* ── 잔금 관리 ── */}
        {activeTab === 'balance' && <BalanceTab />}

        {activeTab === 'schedule' && <Planner />}

        {/* ── 관리팀보고 ── */}
        {activeTab === 'report' && (
          <OpsMoneyReport userId={userId} userName={userName} activeCases={activeCases}
            onSaveDetails={(id, patch) => handleSave(id, { details: { ...(cases.find(x => x.id === id)?.details || {}), ...patch } })} />
        )}

        {/* ── 매출 현황 ── */}
        {activeTab === 'revenue' && (
          <OpsRevenueTab userName={userName} />
        )}

        {/* ── 사원정보 ── */}
        {activeTab === 'profile' && (
          <div className="max-w-xl mx-auto">
            <MyProfileTab />
          </div>
        )}
      </div>

      {/* ── 모바일 하단 네비게이션 ── */}
      <nav className="fixed bottom-0 left-0 right-0 md:hidden bg-white border-t border-gray-200 z-30 flex safe-area-inset-bottom">
        {([
          { key: 'dashboard', label: '홈', icon: '⌂' },
          { key: 'active',    label: '진행중', icon: '◈', count: activeCases.length },
          { key: 'newdb',     label: '신규DB', icon: '✦', count: newdbCases.length },
          { key: 'report',    label: '보고', icon: '◉' },
          { key: 'schedule',  label: '일정', icon: '▦' },
        ] as { key: OpsTab; label: string; icon: string; count?: number }[]).map(tab => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)}
            className={`flex-1 flex flex-col items-center justify-center py-2.5 gap-0.5 relative transition-colors ${
              activeTab === tab.key ? 'text-[#1B2A45]' : 'text-gray-400'
            }`}>
            <span className={`text-lg leading-none font-bold ${activeTab === tab.key ? 'scale-110' : ''} transition-transform`}>{tab.icon}</span>
            <span className={`text-[9px] font-semibold ${activeTab === tab.key ? 'text-[#1B2A45]' : 'text-gray-400'}`}>{tab.label}</span>
            {tab.count !== undefined && tab.count > 0 && (
              <span className="absolute top-1.5 right-[22%] text-[9px] bg-red-500 text-white rounded-full min-w-[16px] h-4 flex items-center justify-center font-bold px-0.5">
                {tab.count > 99 ? '99+' : tab.count}
              </span>
            )}
            {activeTab === tab.key && (
              <span className="absolute bottom-0 left-3 right-3 h-[2px] bg-[#1B2A45] rounded-full" />
            )}
          </button>
        ))}
        <button onClick={() => setMenuOpen(v => !v)}
          className={`flex-1 flex flex-col items-center justify-center py-2.5 gap-0.5 transition-colors ${menuOpen ? 'text-[#1B2A45]' : 'text-gray-400'}`}>
          <span className="text-lg leading-none font-bold">≡</span>
          <span className="text-[9px] font-semibold">더보기</span>
        </button>
      </nav>

      {/* ── 플로팅 메모장 ── */}
      {notepadOpen && (
        <div
          className="fixed top-14 right-4 z-[300] bg-amber-50 border border-amber-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden select-none"
          style={{ width: notepadSize.w, height: notepadSize.h, opacity: notepadOpacity / 100 }}
        >
          <div className="flex items-center justify-between px-3 py-2 bg-amber-400 rounded-t-2xl shrink-0">
            <span className="text-[11px] font-bold text-white">메모장</span>
            <button onClick={() => setNotepadOpen(false)} className="text-white/80 hover:text-white text-sm leading-none">✕</button>
          </div>
          <div className="flex-1 overflow-y-auto flex flex-col">
            <div className="px-2.5 pt-2 pb-2 border-b border-amber-200 shrink-0">
              <div className="flex gap-1 mb-1.5">
                {(['today', 'week', 'month'] as const).map(p => {
                  const lbl = { today: '오늘', week: '이번주', month: '이번달' }[p]
                  return (
                    <button key={p} type="button" onClick={() => setAddPeriod(p)}
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold transition-colors ${addPeriod === p ? 'bg-amber-500 text-white' : 'bg-amber-100 text-amber-600 hover:bg-amber-200'}`}>
                      {lbl}
                    </button>
                  )
                })}
              </div>
              <div className="flex gap-1">
                <input value={notepadInput} onChange={e => setNotepadInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') addTodo(notepadInput, addPeriod) }}
                  placeholder={`${addPeriod === 'today' ? '오늘' : addPeriod === 'week' ? '이번주' : '이번달'} 할일 추가...`}
                  className="flex-1 text-xs bg-white border border-amber-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-amber-400/50" />
                <button onClick={() => addTodo(notepadInput, addPeriod)}
                  className="text-xs bg-amber-500 hover:bg-amber-600 text-white px-2 py-1 rounded font-semibold">+</button>
              </div>
            </div>
            <div className="px-2.5 py-2 space-y-3 shrink-0">
              {(['today', 'week', 'month'] as const).map(p => {
                const sectionLabel = { today: '오늘', week: '이번주', month: '이번달' }[p]
                const items = todos.filter(t => t.period === p)
                return (
                  <div key={p}>
                    <p className="text-[9px] font-bold text-amber-600 mb-1">{sectionLabel}</p>
                    {items.length === 0 ? (
                      <p className="text-[10px] text-amber-200 italic pl-1">없음</p>
                    ) : (
                      <div className="space-y-0.5">
                        {items.map(t => (
                          <div key={t.id} className="flex items-center gap-1.5 group py-0.5">
                            <input type="checkbox" checked={t.checked} onChange={() => toggleTodo(t.id)}
                              className="w-3.5 h-3.5 accent-amber-500 cursor-pointer shrink-0" />
                            <span className={`text-xs flex-1 ${t.checked ? 'line-through text-gray-400' : 'text-gray-800'}`}>{t.text}</span>
                            <button onClick={() => deleteTodo(t.id)}
                              className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-400 text-[10px] transition-opacity shrink-0">✕</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="border-t border-amber-200 px-2.5 pt-2 pb-3 flex flex-col flex-1" style={{ minHeight: 120 }}>
              <p className="text-[9px] font-bold text-amber-600 mb-1.5">자유 메모</p>
              <textarea value={memoText}
                onChange={e => { setMemoText(e.target.value); if (typeof window !== 'undefined') localStorage.setItem('ops-notepad-memo', e.target.value) }}
                placeholder="자유롭게 메모하세요..."
                className="flex-1 w-full text-xs bg-white border border-amber-200 rounded p-2 focus:outline-none focus:ring-1 focus:ring-amber-400/50 resize-none"
                style={{ minHeight: 80 }} />
            </div>
          </div>
          <div className="px-3 py-1.5 border-t border-amber-200 flex items-center gap-2 shrink-0">
            <span className="text-[9px] text-amber-600 font-semibold shrink-0">투명도</span>
            <input type="range" min={20} max={100} value={notepadOpacity}
              onChange={e => setNotepadOpacity(Number(e.target.value))}
              className="flex-1 h-1 accent-amber-400" />
            <span className="text-[9px] text-amber-600 font-semibold w-6 text-right">{notepadOpacity}%</span>
          </div>
          <div onMouseDown={onNotepadResizeStart}
            className="absolute bottom-0 right-0 w-5 h-5 cursor-se-resize z-10 flex items-end justify-end pb-0.5 pr-0.5" title="드래그하여 크기 조절">
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M9 1L1 9M9 5L5 9M9 9" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>
        </div>
      )}

      {/* ── 계약서(한글 파일) 만들기 ── */}
      {contractDocCase && (() => {
        const d: any = contractDocCase.details || {}
        const cd: any = contractDocCase.customers?.details || {}
        return (
          <ContractWizard
            onClose={() => setContractDocCase(null)}
            onDocs={() => loadCases()}
            prefill={{
              company: d.biz_name || cd.company || (contractDocCase as any).customer_name || '', ceo: contractDocCase.customers?.name || '',
              address: cd.address || cd.region || '', bizNo: d.biz_reg_number || cd.business_reg_no || '',
              managerName: (contractDocCase as any).ops_user_name || d.ops_user_name || userName,
              type: d.contract_type === '월정기권' ? 'nofee' : (d.commission_rate ? 'fee' : undefined), feePercent: d.commission_rate || '',
              opsCaseId: contractDocCase.id, customerId: (contractDocCase as any).customer_id || undefined,
            }}
          />
        )
      })()}

      {/* ── 배경 오버레이 (패널 열릴 때) ── */}
      {openPanelIds.length > 0 && (
        <div
          className="fixed inset-0 bg-black/40 z-[99] transition-opacity duration-300"
          onClick={closeAllPanels}
          onWheel={e => {
            // 카드 밖(배경)에서 스크롤해도 배경이 아니라 가장 최근에 연 카드가 움직이게 한다
            const els = document.querySelectorAll('[data-ops-panel]')
            const el = els[els.length - 1] as HTMLElement | undefined
            if (el) el.scrollTop += e.deltaY
          }}
        />
      )}

      {/* ── 우측 슬라이딩 패널 ── */}
      {openPanelIds.map((id, panelIndex) => {
        const c = cases.find(x => x.id === id)
        if (!c) return null
        const rightOffset = panelIndex === 0 ? 'right-0' : 'right-0 md:right-[530px]'
        const isClosing = closingPanelIds.includes(id)
        return (
          <div key={id} data-ops-panel={id}
            className={`fixed top-0 bottom-0 overscroll-contain ${rightOffset} w-full md:w-[520px] shadow-2xl overflow-y-auto z-[100] transition-transform duration-300 ease-in-out ${isClosing ? 'translate-x-full' : 'translate-x-0'} ${c.details?.contract_type === '월정기권' ? 'bg-purple-50' : 'bg-white'}`}
            onClick={e => e.stopPropagation()}
          >
            <div className={`sticky top-0 border-b px-5 py-3 flex items-center justify-between z-10 ${c.details?.contract_type === '월정기권' ? 'bg-purple-600 border-purple-700' : 'bg-white border-gray-100'}`}>
              <div>
                <div className="flex items-center gap-2">
                  <p className={`font-bold text-sm ${c.details?.contract_type === '월정기권' ? 'text-white' : 'text-[#1B2A45]'}`}>{c.customers?.details?.company || c.customers?.name}</p>
                  <PrepayChip details={c.customers?.details} />
                  {c.details?.contract_type === '월정기권' && (
                    <span className="text-[10px] font-bold bg-white text-purple-700 px-2 py-0.5 rounded-full">월정기권</span>
                  )}
                </div>
                <p className={`text-[10px] ${c.details?.contract_type === '월정기권' ? 'text-purple-200' : 'text-gray-400'}`}>{c.customers?.name} · {formatPhone(c.customers?.phone || '')}</p>
                {c.details?.contract_type === '월정기권' && (
                  <p className="text-[10px] text-purple-200 mt-0.5">월 10만원 × 12개월 = 120만원 선결제 · 수수료 없음</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setContractDocCase(c)} className={`px-3 py-1 rounded text-[11px] font-semibold ${c.details?.contract_type === '월정기권' ? 'bg-white text-purple-700' : 'bg-[#0b2140] text-white hover:bg-[#143063]'}`}>계약서</button>
                <button onClick={() => closePanel(id)} className="text-gray-400 hover:text-gray-600 text-xl leading-none px-1">✕</button>
              </div>
            </div>
            <div className="p-4">
              <OpsDetailPanel c={c} onSave={handleSave} userRole={userRole} userName={userName} />
            </div>
          </div>
        )
      })}
    </div>
    </PullToRefresh>
  )
}
