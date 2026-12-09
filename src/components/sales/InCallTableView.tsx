'use client'
import ActivityStamps, { type StampEntry } from '@/components/shared/ActivityStamps'
import ContractWizard from '@/components/shared/ContractWizard'
import ProposalStudio from '@/components/sales/ProposalStudio'

import { useState, useRef, useEffect } from 'react'
import { useBackToClose } from '@/lib/navHistory'
import { baseSalesName } from '@/lib/payrollCalc'
import { createPortal } from 'react-dom'
import NumberInput, { parseNumber, formatNumber } from '@/components/ui/NumberInput'
import MeetingJournal from '@/components/sales/MeetingJournal'
import { IncallWideLeft, IncallWideSide } from '@/components/sales/IncallWide'

import { allSchemaKeys, filledSections } from '@/lib/incallSchema'
import { printIncall, buildCustomerSections } from '@/lib/printIncall'
import { PrepayChip } from '@/components/shared/PrepayBadge'

// ── 전화번호 유틸 ──────────────────────────────────────────
function formatPhone(v: string): string {
  if (!v) return ''
  const d = v.replace(/[^0-9]/g, '')
  if (d.length === 11) return `${d.slice(0,3)}-${d.slice(3,7)}-${d.slice(7)}`
  if (d.length === 10) return `${d.slice(0,3)}-${d.slice(3,6)}-${d.slice(6)}`
  return v
}
function autoHyphenPhone(v: string): string {
  const d = v.replace(/[^0-9]/g, '').slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 7) return `${d.slice(0,3)}-${d.slice(3)}`
  return `${d.slice(0,3)}-${d.slice(3,7)}-${d.slice(7)}`
}

// ── KST 시간 유틸 ──────────────────────────────────────────
function nowKST(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(' ', 'T') + '+09:00'
}
function formatKST(isoStr: string): { date: string; time: string } {
  if (!isoStr) return { date: '', time: '' }
  const d = new Date(isoStr)
  const date = d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit' }).replace('. ', '/').replace('.', '')
  const time = d.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false })
  return { date, time }
}

// ── 혁신요건 옵션 ──────────────────────────────────────────
const INNOVATION_GROUPS = [
  {
    group: '혁신형',
    color: 'bg-violet-100 text-violet-800 border-violet-300',
    options: ['매출신장', '수출', '직접대출 성실상환'],
  },
  {
    group: '일반형',
    color: 'bg-sky-100 text-sky-800 border-sky-300',
    options: ['3D', 'AI', '키오스크', '디지털오더', '무인판매기', '로봇', '디지털메뉴', '전자칠판', '고객관리S/W', '매출관리S/W', '재고관리S/W', '통합관리시스템', '온라인예약관리', '육가공공정시스템'],
  },
]

function InnovationSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = value ? value.split(',').map(v => v.trim()).filter(Boolean) : []

  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  function toggle(opt: string) {
    const next = selected.includes(opt) ? selected.filter(s => s !== opt) : [...selected, opt]
    onChange(next.join(', '))
  }

  return (
    <div ref={ref}>
      <button type="button" onClick={() => setOpen(v => !v)}
        className="w-full text-left bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none min-h-[32px] flex flex-wrap gap-1 items-center">
        {selected.length > 0
          ? selected.map(s => <span key={s} className="bg-violet-100 text-violet-800 px-1.5 py-0.5 rounded text-[10px] font-semibold">{s}</span>)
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
                    className={`px-2 py-1 rounded-full text-[10px] font-semibold border transition-colors ${
                      selected.includes(opt) ? color : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'
                    }`}>{opt}</button>
                ))}
              </div>
            </div>
          ))}
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange('')}
              className="mt-2 text-[10px] text-red-400 hover:text-red-600 w-full text-right">전체 해제</button>
          )}
        </div>
      )}
    </div>
  )
}

export interface Customer {
  id: string
  name: string
  phone: string
  company: string
  status: string
  notes?: string
  memo?: string
  details?: Record<string, any>
  call_timeline?: any[]
  created_at?: string
  updated_at?: string
  sales_user_name?: string
}

// ── ResultMemoField (자동저장) ─────────────────────────────────────────
function ResultMemoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [local, setLocal] = useState(value)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingRef = useRef<string | null>(null)       // 아직 저장 안 된 입력
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  // 서버 값이 바뀌어 들어와도, 지금 치고 있는(저장 대기 중인) 글은 덮어쓰지 않는다 — 타자가 빠를 때 입력하던 문장이 사라지던 원인
  useEffect(() => { if (pendingRef.current === null) setLocal(value) }, [value])

  function flush() {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    if (pendingRef.current !== null) {
      const v = pendingRef.current
      pendingRef.current = null
      onChangeRef.current(v)
    }
  }
  // 창을 닫거나 다른 곳으로 이동할 때 아직 저장 안 된 글을 먼저 저장
  useEffect(() => () => flush(), [])   // eslint-disable-line react-hooks/exhaustive-deps

  function handleChange(v: string) {
    setLocal(v)
    pendingRef.current = v
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(flush, 1000)
  }

  return (
    <textarea
      value={local}
      onChange={e => handleChange(e.target.value)}
      onBlur={flush}
      rows={4}
      placeholder="통화 결과, 반응, 특이사항..."
      className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400/50 resize-none"
    />
  )
}

export type OpsStatus = {
  stage: string
  institution?: string
  memo?: string
  is_refund?: boolean
  is_completed?: boolean
}

export interface Props {
  customers: Customer[]
  allCustomers?: Customer[]   // 누적매출 계산용 (전체 고객)
  opsContracts?: { customer_id: string; ops_user_name?: string }[] // 자금담당자 표시용
  opsStatusMap?: Record<string, OpsStatus>   // 자금팀 진행현황 (읽기전용)
  tabType: 'db010' | 'lead' | 'contracted' | 'emotional' | 'trash'
  salesUsers: string[]
  opsUsers?: string[]         // 대표 전용 DB 이동용 관리팀 목록
  userName: string
  onUpdate: (id: string, patch: Record<string, any>) => Promise<void>
  onStatusChange: (id: string, newStatus: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onTransferToOps?: (customer: Customer) => Promise<void>
  onCeoTransfer?: (id: string, destPerson: string, destBucket: string, destRole: 'sales' | 'ops') => Promise<void>
  onMarkDirect?: (id: string) => Promise<void>  // 대표 전용: 공가→직가 전환
  showOwner?: boolean
  groupBy?: 'date' | 'mood' | 'received'   // db010 전용: 접수날짜별 or 감도별
  scrollToId?: { id: string; nonce: number } | string   // 이 ID의 카드로 자동 스크롤 + 펼침
}

// ── ops 진행단계 스타일 ──────────────────────────────────────────
function getOpsStageStyle(stage: string): { bg: string; label: string } {
  if (!stage) return { bg: 'bg-gray-300 text-white', label: '대기중' }
  if (stage === '환불')     return { bg: 'bg-rose-600 text-white',   label: '환불' }
  if (stage === '환불예정') return { bg: 'bg-rose-400 text-white',   label: '환불예정' }
  if (stage === '종료예정') return { bg: 'bg-orange-400 text-white', label: '종료예정' }
  if (stage === '종료' || stage === '완료') return { bg: 'bg-gray-400 text-white', label: stage }
  if (stage === '승인')     return { bg: 'bg-emerald-500 text-white', label: '승인' }
  if (stage === 'absorbed')  return { bg: 'bg-emerald-500 text-white', label: '흡수완료' }
  if (stage === 'completed') return { bg: 'bg-emerald-700 text-white', label: '완료' }
  if (stage === 'assigned')  return { bg: 'bg-sky-500 text-white',     label: '신규배정' }
  if (stage === 'refunded')  return { bg: 'bg-rose-600 text-white',    label: '환불' }
  if (['서류받는중', '접수전'].includes(stage)) return { bg: 'bg-gray-400 text-white', label: stage }
  return { bg: 'bg-blue-500 text-white', label: stage }
}

// ── CEO 카드 이동 모달 ────────────────────────────────────────────────
const SALES_BUCKETS = [
  { label: '직가DB',   value: 'db010',      color: 'bg-violet-500 text-white' },
  { label: '공가DB',   value: 'lead',       color: 'bg-sky-500 text-white' },
  { label: '계약 업체', value: 'contracted', color: 'bg-emerald-500 text-white' },
  { label: '감성톡',   value: 'emotional',  color: 'bg-pink-500 text-white' },
  { label: '자체거절', value: 'trash',      color: 'bg-gray-400 text-white' },
]
const OPS_BUCKETS = [
  { label: '신규DB',     value: 'new_db',       color: 'bg-sky-500 text-white' },
  { label: '서류받는중', value: '서류받는중',   color: 'bg-orange-500 text-white' },
  { label: '진행중',     value: '진행중',       color: 'bg-blue-500 text-white' },
]

function CeoMoveModal({
  customer,
  salesUsers,
  opsUsers,
  onClose,
  onConfirm,
}: {
  customer: Customer
  salesUsers: string[]
  opsUsers: string[]
  onClose: () => void
  onConfirm: (destPerson: string, destBucket: string, destRole: 'sales' | 'ops') => Promise<void>
}) {
  // 단계별 선택: 팀 → 담당자 → 메뉴
  const [selTeam, setSelTeam] = useState<'sales' | 'ops' | null>(null)
  const [selPerson, setSelPerson] = useState<string>('')
  const [selBucket, setSelBucket] = useState<string>('')
  const [loading, setLoading] = useState(false)

  const buckets = selTeam === 'ops' ? OPS_BUCKETS : SALES_BUCKETS
  const people = selTeam === 'ops' ? opsUsers : salesUsers
  const canMove = selPerson && selBucket

  function pickTeam(team: 'sales' | 'ops') {
    setSelTeam(team)
    setSelPerson('')
    setSelBucket('')
  }

  async function handleMove() {
    if (!canMove || !selTeam) return
    setLoading(true)
    await onConfirm(selPerson, selBucket, selTeam)
    setLoading(false)
    onClose()
  }

  const company = (customer as any).details?.company || customer.company || customer.name
  const bucketLabel = buckets.find(b => b.value === selBucket)?.label

  return (
    <div className="fixed inset-0 bg-black/60 z-[300] flex items-center justify-center p-4"
      onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) onClose() }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        {/* 헤더 */}
        <div className="bg-gradient-to-r from-[#1B2A45] to-blue-700 px-5 py-4 text-white flex items-start justify-between">
          <div>
            <p className="font-bold text-sm">DB 이동</p>
            <p className="text-white/70 text-xs mt-0.5 break-all">{company}</p>
          </div>
          <button onClick={onClose} className="text-white/60 hover:text-white text-lg leading-none ml-4">✕</button>
        </div>

        <div className="p-4 space-y-4">

          {/* STEP 1: 팀 선택 */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 mb-2">어느 팀으로 이동할까요?</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => pickTeam('sales')}
                className={`py-3 rounded-xl text-sm font-bold border-2 transition-all ${selTeam === 'sales' ? 'bg-[#1B2A45] text-white border-[#1B2A45]' : 'bg-white text-[#1B2A45] border-[#1B2A45]/30 hover:border-[#1B2A45]'}`}>
                영업팀
              </button>
              <button onClick={() => pickTeam('ops')}
                className={`py-3 rounded-xl text-sm font-bold border-2 transition-all ${selTeam === 'ops' ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-violet-600 border-violet-200 hover:border-violet-400'}`}>
                관리팀
              </button>
            </div>
          </div>

          {/* STEP 2: 담당자 선택 */}
          {selTeam && (
            <div>
              <p className="text-[10px] font-bold text-gray-400 mb-2">
                {selTeam === 'sales' ? '영업팀' : '관리팀'} 담당자를 선택하세요
              </p>
              {people.length === 0 ? (
                <p className="text-xs text-gray-400 italic">등록된 담당자 없음</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {people.map(u => (
                    <button key={u} onClick={() => { setSelPerson(u); setSelBucket('') }}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border-2 transition-all ${selPerson === u
                        ? selTeam === 'ops' ? 'bg-violet-600 text-white border-violet-600' : 'bg-[#1B2A45] text-white border-[#1B2A45]'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-gray-400'}`}>
                      {u}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STEP 3: 메뉴 선택 */}
          {selPerson && (
            <div>
              <p className="text-[10px] font-bold text-gray-400 mb-2">
                <span className="font-bold text-gray-700">{selPerson}</span>의 어느 메뉴로?
              </p>
              <div className="flex flex-wrap gap-1.5">
                {buckets.map(b => (
                  <button key={b.value} onClick={() => setSelBucket(b.value)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border-2 transition-all ${selBucket === b.value ? b.color + ' border-transparent' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 이동 경로 요약 */}
          {canMove && bucketLabel && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-800">
              <p className="font-bold text-sm mb-0.5">이동 경로 확인</p>
              <p className="text-amber-600">
                <span className="font-bold text-amber-900">{company}</span>{' '}
                →{' '}<span className="font-bold text-amber-900">{selPerson}</span>의{' '}
                <span className={`font-bold px-1.5 py-0.5 rounded ${buckets.find(b => b.value === selBucket)?.color}`}>{bucketLabel}</span>
              </p>
            </div>
          )}
        </div>

        {/* 실행 버튼 */}
        <div className="px-4 pb-4 flex gap-2">
          <button onClick={onClose} className="flex-1 border border-gray-200 text-gray-600 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50">
            취소
          </button>
          <button onClick={handleMove} disabled={!canMove || loading}
            className="flex-1 bg-[#C5A258] hover:bg-[#C5A258]/90 disabled:opacity-40 text-white py-2.5 rounded-xl text-sm font-bold transition-colors">
            {loading ? '이동중...' : '이동하기'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** 이번달 특정 영업사원의 기존 누적매출 합산 */
function calcMonthlyRevenue(allCustomers: Customer[], salesUserName: string): number {
  const currentMonth = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7) // 'YYYY-MM'
  return allCustomers
    .filter(c =>
      c.status === 'contracted' &&
      (baseSalesName(c.sales_user_name) === baseSalesName(salesUserName) || baseSalesName(c.details?.sales_user_name) === baseSalesName(salesUserName)) &&
      (c.details?.contract_date || c.created_at || '').slice(0, 7) === currentMonth
    )
    .reduce((sum, c) => sum + parseNumber(c.details?.my_revenue || '0'), 0)
}

// ── Badge configs ──────────────────────────────────────────────────────
const CALL_RESULTS = [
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

const CLOSING_RESULTS = [
  { key: '결정업체',   color: 'bg-emerald-500 text-white' },
  { key: '고민중',     color: 'bg-orange-400 text-white' },
  { key: '부재',       color: 'bg-slate-400 text-white' },
  { key: '재통화',     color: 'bg-sky-400 text-white' },
  { key: '거절',       color: 'bg-red-500 text-white' },
  { key: '자체거절',   color: 'bg-gray-400 text-white' },
  { key: '',           color: 'bg-gray-100 text-gray-400' },
]

// 인콜일지 필드 목록 (혁신요건은 별도 컴포넌트로 처리)
const KEY_LABELS = new Set(['업체명','대표자','연락처','업종','실제업무','25년매출','NICE점수','필요자금'])
function buildLogFields(c: Customer) {
  return [
    { label: '업체명',    value: c.details?.company || c.company },
    { label: '대표자',    value: c.name },
    { label: '연락처',    value: formatPhone(c.phone || '') },
    { label: '지역',      value: c.details?.region },
    { label: '접수일',    value: c.details?.reception_date },
    { label: '업종',      value: c.details?.business_type },
    { label: '실제업무',  value: c.details?.real_work },
    { label: '창업일',    value: c.details?.founded_date },
    { label: '업력',      value: c.details?.years_in_business || c.details?.biz_size },
    { label: '직원수',    value: c.details?.employee_count },
    // 혁신요건은 InnovationSelect 컴포넌트로 처리
    { label: '특허',      value: c.details?.patent },
    { label: '4대보험',   value: c.details?.insured_count },
    { label: '기계/공장', value: c.details?.machine_factory },
    { label: '기계 증빙', value: c.details?.machine_docs },
    { label: '26년매출',  value: c.details?.revenue_2026 },
    { label: '25년매출',  value: c.details?.revenue_2025 },
    { label: '24년매출',  value: c.details?.revenue_2024 },
    { label: '23년매출',  value: c.details?.revenue_2023 },
    { label: '기보대출',  value: c.details?.loan_kibo || c.details?.loan_policy },
    { label: '신보대출',  value: c.details?.loan_shinbo },
    { label: '재단대출',  value: c.details?.loan_jaedan },
    { label: '중진공',    value: c.details?.loan_jinjong },
    { label: '소진공',    value: c.details?.loan_sojin },
    { label: '신용/담보', value: c.details?.loan_other || c.details?.loan_credit },
    { label: '가계대출',  value: c.details?.loan_household },
    { label: '기대출합계',value: c.details?.loan_total },
    { label: 'KCB점수',   value: c.details?.credit_kcb || c.details?.credit_score },
    { label: 'NICE점수',  value: c.details?.credit_nice },
    { label: '세금체납',  value: c.details?.tax_status || c.details?.tax_delinquency },
    {
      label: '자택',
      value: c.details?.asset_home_type === 'owned' ? `자가 · 시세 ${c.details?.asset_home_value || '—'}`
        : c.details?.asset_home_type === 'rented' ? `임차 · 보증금 ${c.details?.asset_home_value || '—'}`
        : (c.details?.asset_home_type ? '' : undefined),
    },
    {
      label: '사업장',
      value: c.details?.asset_biz_type === 'owned' ? `자가 · 시세 ${c.details?.asset_biz_value || '—'}`
        : c.details?.asset_biz_type === 'rented' ? `임차 · 보증금 ${c.details?.asset_biz_value || '—'}`
        : (c.details?.asset_biz_type ? '' : undefined),
    },
    { label: '기타자산',  value: c.details?.asset_other || c.details?.assets },
    { label: '필요자금',  value: c.details?.required_funds },
    { label: '특이사항',  value: c.details?.special_note },
    { label: '솔루션',    value: c.details?.solution },
  ]
}

// ── BadgeDropdown ──────────────────────────────────────────────────────
interface BadgeDropdownProps {
  value: string
  options: { key: string; color: string }[]
  onChange: (key: string) => void
  placeholder?: string
}

function BadgeDropdown({ value, options, onChange, placeholder }: BadgeDropdownProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const current = options.find(o => o.key === value) || options[options.length - 1]

  useEffect(() => {
    if (!open) return
    function handler(e: Event) {
      const t = e.target as Node
      if (ref.current?.contains(t) || popRef.current?.contains(t)) return
      setOpen(false)
    }
    const close = () => setOpen(false)
    document.addEventListener('mousedown', handler)
    document.addEventListener('touchstart', handler, { passive: true })
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('touchstart', handler)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  // 메뉴는 카드 밖(body)에 띄워서, 아래쪽 카드나 패널 경계에 가려지지 않게 한다. 화면 아래가 모자라면 위로 펼침.
  function toggle() {
    if (!open && ref.current) {
      const r = ref.current.getBoundingClientRect()
      const h = options.length * 30 + 10
      const left = Math.max(8, Math.min(window.innerWidth - 118, r.left + r.width / 2 - 55))
      setPos(r.bottom + h + 8 > window.innerHeight && r.top > h
        ? { left, bottom: window.innerHeight - r.top + 4 }
        : { left, top: r.bottom + 4 })
    }
    setOpen(v => !v)
  }

  return (
    <div className="relative w-full" ref={ref}>
      <button
        type="button"
        onClick={toggle}
        title={current.key || placeholder || '—'}
        className={`w-full block text-center px-0.5 py-0.5 rounded text-[8px] font-bold cursor-pointer select-none leading-tight overflow-hidden whitespace-nowrap ${current.color}`}
        style={{ textOverflow: 'ellipsis' }}
      >
        {current.key || placeholder || '—'}
      </button>
      {open && pos && createPortal(
        <div ref={popRef} style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom }}
          className="z-[600] bg-white rounded-lg shadow-xl border border-gray-200 min-w-[110px] py-1"
          onClick={e => e.stopPropagation()}>
          {options.map(opt => (
            <button
              key={opt.key || '__empty__'}
              type="button"
              onClick={() => { onChange(opt.key); setOpen(false) }}
              className="w-full text-left px-2.5 py-1.5 text-[10px] font-semibold hover:bg-gray-50 flex items-center gap-1.5"
            >
              <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] whitespace-nowrap ${opt.color}`}>
                {opt.key || '—'}
              </span>
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  )
}

// ── ContractModal ──────────────────────────────────────────────────────
interface ContractModalProps {
  company: string
  cumulativeBase: number
  initialMemo?: string     // 통화내용/메모 미러링용 초기값
  initialNoRefund?: boolean
  heading?: string         // 관리팀(뿌토) 계약에서 재사용할 때 제목·버튼 문구를 바꾼다
  submitLabel?: string
  onClose: () => void
  onConfirm: (data: Record<string, any>) => Promise<void>
}

const INP = 'w-full border-[1.5px] border-[#e4e7ee] rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#b8995a] focus:ring-4 focus:ring-[#b8995a]/15 transition-all'

export function ContractModal({ company, cumulativeBase, initialMemo = '', initialNoRefund = false, heading, submitLabel, onClose, onConfirm }: ContractModalProps) {
  const [contractFee, setContractFee] = useState('')
  const [paidAmount,  setPaidAmount]  = useState('')
  const [vatIncluded, setVatIncluded] = useState(false)
  const [myRevenue,   setMyRevenue]   = useState('')
  const [contractDate, setContractDate] = useState(new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10))
  const [paymentMethod, setPaymentMethod] = useState<'카드' | '현금' | ''>('')
  const [approvedAmount, setApprovedAmount] = useState('')
  const [commissionRate, setCommissionRate] = useState('')
  // 메모 미러링: 통화내용/메모와 동일 필드 (initialMemo로 pre-fill)
  const [opsMemo,     setOpsMemo]     = useState(initialMemo)
  const [noRefund,    setNoRefund]    = useState(initialNoRefund)
  const [groupChatInvited, setGroupChatInvited] = useState(false)
  const [coopRequestSent,  setCoopRequestSent]  = useState(false)
  const [saving, setSaving] = useState(false)
  // 계약은 1년 관리비(선금·잔금) 한 가지만 쓴다 — 수수료 계약·월정기권 폐지.
  // 매출은 선금 기준으로 잡히고, 이번 달(11월) 급여는 선금 매출을 개수로 치환해 종전 방식으로 나가며 12월 급여부터 새 구조로 계산된다.
  const route = 'v2' as const
  const contractType: '일반' | '월정기권' = '일반'
  const [certAmount, setCertAmount] = useState('')   // 인증사업(벤처·연구소 등) 금액 — 새 구조에서 영업팀 20% 고정 인센 대상

  const feeNum      = parseNumber(contractFee)
  const paidNum     = parseNumber(paidAmount)
  const myRevNum    = parseNumber(myRevenue)
  const approvedNum = parseNumber(approvedAmount)
  const certNum     = parseNumber(certAmount)
  const isNew       = true            // 신규(1년 관리비 선금·잔금)·월정기권은 수수료 없음, 수수료 계약만 수수료율 입력

  // 부가세: 입금액 ÷ 11
  const vat     = vatIncluded && paidNum > 0 ? Math.round(paidNum / 11) : 0
  // 순입금 = 입금액 - 부가세 (VAT 제외 실금액)
  const netPaid = paidNum - vat
  // 잔금 = 총합의금(VAT별도) - 순입금
  const unpaid  = feeNum > 0 ? Math.max(0, feeNum - netPaid) : 0
  // 누적 매출: 이번달 기존 합 + 이번 본인 매출
  const cumulative = cumulativeBase + myRevNum

  async function handleConfirm() {
    if (!paymentMethod) { alert('결제방식(카드/현금)을 선택해야 자금팀으로 전송할 수 있습니다.'); return }
    setSaving(true)
    const commRateNum = parseFloat(commissionRate) || 0
    // 성공보수 = 승인예상금액 × 성공보수율% (입금액 기준 아님)
    const commAmount  = approvedNum > 0 && commRateNum > 0 ? Math.round(approvedNum * commRateNum / 100) : 0
    await onConfirm({
      contract_fee:        formatNumber(feeNum),
      payment_amount:      formatNumber(paidNum),
      net_paid:            formatNumber(netPaid),
      vat_included:        vatIncluded,
      vat_amount:          vat > 0 ? formatNumber(vat) : '0',
      unpaid_amount:       unpaid > 0 ? formatNumber(unpaid) : '0',
      // 카드결제는 자동신고 → 무조건 발급 / 아니면 부가세 포함 여부로 결정
      tax_invoice:         paymentMethod === '카드' || vatIncluded ? '발급' : '미발급',
      my_revenue:          formatNumber(myRevNum),
      cumulative_revenue:  formatNumber(cumulative),
      payment_method:      paymentMethod,
      approved_amount:     approvedNum > 0 ? formatNumber(approvedNum) : '',
      commission_rate:     contractType === '월정기권' || isNew ? '' : commissionRate,
      commission_amount:   contractType === '월정기권' || isNew ? '' : (commAmount > 0 ? formatNumber(commAmount) : ''),
      cert_amount:         certNum > 0 ? formatNumber(certNum) : '',
      fee_model:           'v2',   // 'old' 만 옛 급여 기준(개수·프로모션)으로 계산
      contract_type:       contractType,
      result_memo:         opsMemo,
      call_memo:           initialMemo,                 // 계약 전 통화메모
      handover_memo:       opsMemo,                     // 계약 당시 자금팀 전달내용
      handover_at:         new Date().toISOString(),
      no_refund:           noRefund,
      group_chat_invited:  groupChatInvited,
      coop_request_sent:   coopRequestSent,
      contract_date:       contractDate,
    })
    setSaving(false)
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 z-[300] flex items-center justify-center p-4"
      onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) onClose() }}
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-y-auto max-h-[92vh] hc-in border border-[#e4e7ee]">
        {/* Header */}
        <div className="px-6 py-5 flex items-center justify-between bg-gradient-to-br from-[#0e2446] to-[#0a1b36] rounded-t-3xl sticky top-0 z-10">
          <div>
            <p className="text-[10px] tracking-[0.25em] text-[#C5A258] font-semibold mb-1">CONTRACT</p>
            <h2 className="font-bold text-white text-base">{heading || '계약완료 · 자금팀 전송'}</h2>
            <p className="text-[11px] text-white/60 mt-0.5">{company}</p>
          </div>
          <button onClick={onClose} className="text-white/60 hover:text-white text-lg leading-none">✕</button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">

          {/* ① 계약 방식 — 1년 관리비(선금·잔금) 하나로 통일 */}
          <div className="rounded-xl bg-[#1B2A45] text-white px-4 py-2.5">
            <p className="text-sm font-semibold">1년 관리비 · 선금·잔금</p>
            <p className="text-[10px] text-white/70 leading-snug">영업 매출은 선금 기준으로만 잡힙니다. 잔금은 관리팀이 받아서 관리합니다.</p>
          </div>

          {/* ② 계약금 */}
          <div>
            <label className="text-[10px] text-blue-700 mb-1 block font-bold">
              {isNew ? '1년 관리비 총액' : '계약금'} <span className="text-gray-400 font-normal">({isNew ? '연매출 구간 금액, 선금+잔금 합계, VAT 별도' : '계약서 작성 시 기입한 금액, VAT 별도'})</span>
            </label>
            <NumberInput value={contractFee} onChange={setContractFee} className={INP} placeholder="500,000" />
          </div>

          {/* ② 이번 입금액 */}
          <div>
            <label className="text-[10px] text-blue-700 mb-1 block font-bold">{isNew ? '이번 입금액 (선금)' : '이번 입금액'} <span className="text-gray-400 font-normal">(VAT 포함)</span></label>
            <NumberInput value={paidAmount} onChange={setPaidAmount} className={INP} placeholder="330,000" />
            {isNew && <p className="text-[10px] text-gray-400 mt-1">선금 비율은 협의(총액의 50% 이상 권장)</p>}
          </div>

          {/* 새 구조: 인증사업 금액 (영업팀 고정 20%) */}
          {isNew && (
            <div>
              <label className="text-[10px] text-emerald-700 mb-1 block font-bold">인증사업 금액 <span className="text-gray-400 font-normal">(벤처·연구소·이노비즈·메인비즈 등, VAT 별도 · 없으면 비워 두기)</span></label>
              <NumberInput value={certAmount} onChange={setCertAmount} className={INP} placeholder="0" />
              <p className="text-[10px] text-gray-400 mt-1">인증사업은 선금 구간 인센에서 제외되고 영업팀 고정 20%로 계산됩니다. 총액 중 이 금액의 비율만큼이 인증사업 입금으로 나뉩니다.</p>
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer bg-blue-50 rounded-lg px-3 py-2">
            <input type="checkbox" checked={vatIncluded} onChange={e => setVatIncluded(e.target.checked)}
              className="w-4 h-4 rounded accent-blue-500" />
            <span className="text-xs text-blue-800 font-medium">입금액에 부가세 포함 (÷11 자동계산)</span>
          </label>

          {/* 결제방식 — 카드·현금만 */}
          <div>
            <label className="text-[10px] text-blue-700 mb-1.5 block font-bold">결제방식</label>
            <div className="flex gap-2">
              {(['카드', '현금'] as const).map(m => (
                <button key={m} type="button"
                  onClick={() => setPaymentMethod(p => p === m ? '' : m)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    paymentMethod === m
                      ? m === '카드' ? 'bg-blue-500 text-white border-blue-500'
                                     : 'bg-emerald-500 text-white border-emerald-500'
                      : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'
                  }`}>{m}</button>
              ))}
            </div>
          </div>

          {/* 수수료율 — 월정기권은 숨김 */}
          {!isNew && <div className="bg-violet-50 rounded-xl p-3 space-y-2.5 border border-violet-100">
            <p className="text-[10px] text-violet-700 font-bold">
              수수료율
            </p>
            <div>
              <label className="text-[10px] text-gray-500 mb-1 block">수수료율</label>
              <div className="relative">
                <input
                  type="number"
                  value={commissionRate}
                  onChange={e => setCommissionRate(e.target.value)}
                  placeholder="예: 6"
                  className={INP + ' pr-6'}
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
              </div>
            </div>
          </div>}

          {/* ③ 자동계산 박스 */}
          <div className="bg-gray-50 rounded-xl px-4 py-3 space-y-2">
            <div className="grid grid-cols-2 gap-2 text-center">
              <div>
                <p className="text-[10px] text-gray-400 mb-0.5">부가세</p>
                <p className={`text-sm font-bold ${vat > 0 ? 'text-blue-600' : 'text-gray-300'}`}>
                  {vat > 0 ? vat.toLocaleString() + '원' : '—'}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-gray-400 mb-0.5">순입금</p>
                <p className={`text-sm font-bold ${netPaid > 0 ? 'text-emerald-600' : 'text-gray-300'}`}>
                  {netPaid > 0 ? netPaid.toLocaleString() + '원' : '—'}
                </p>
              </div>
            </div>
          </div>

          {/* ★ 계약 일자 (매출 월 반영 기준) */}
          <div>
            <label className="text-[10px] text-red-600 mb-1 block font-bold">
              계약 일자 <span className="text-gray-400 font-normal">(매출 월 분류 기준 — 정확히 입력)</span>
            </label>
            <input
              type="date"
              value={contractDate}
              onChange={e => setContractDate(e.target.value)}
              className={INP + ' text-gray-800'}
            />
          </div>

          {/* 본인 매출 */}
          <div>
            <label className="text-[10px] text-blue-700 mb-1 block font-bold">본인 매출</label>
            <NumberInput value={myRevenue} onChange={setMyRevenue} className={INP} placeholder="500,000" />
          </div>

          {/* 누적 매출 (자동계산 읽기전용) */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold text-emerald-700">이번달 누적 매출 (자동계산)</p>
              <p className="text-[10px] text-emerald-600 mt-0.5">기존 {cumulativeBase.toLocaleString()}원 + 이번 {myRevNum.toLocaleString()}원</p>
            </div>
            <p className="text-base font-bold text-emerald-700">
              {cumulative > 0 ? cumulative.toLocaleString() + '원' : '—'}
            </p>
          </div>

          {/* 자금팀 전달 메모 (통화내용/메모와 미러링) */}
          <div>
            <label className="text-[10px] text-blue-700 mb-1 block font-bold">
              자금팀 전달 메모
              <span className="ml-1 text-[9px] text-emerald-600 font-normal">↔ 인콜일지 메모와 연동</span>
            </label>
            <textarea value={opsMemo} onChange={e => setOpsMemo(e.target.value)}
              rows={4}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#b8995a]/20 resize-none"
              placeholder="통화내용, 특이사항, 자금팀 전달 내용..." />
          </div>

          {/* 환불없이 진행 */}
          <label className="flex items-center gap-2.5 cursor-pointer bg-red-50 border border-red-100 rounded-lg px-3 py-2.5">
            <input type="checkbox" checked={noRefund} onChange={e => setNoRefund(e.target.checked)}
              className="w-4 h-4 rounded accent-red-500" />
            <span className={`text-xs font-semibold ${noRefund ? 'text-red-700' : 'text-gray-600'}`}>
              환불없이 진행
            </span>
            {noRefund && <span className="text-[10px] bg-red-500 text-white px-2 py-0.5 rounded-full font-bold ml-auto">환불불가</span>}
          </label>

        </div>

        {/* Footer */}
        <div className="px-6 pb-6 flex gap-2.5">
          <button onClick={onClose}
            className="flex-1 border border-[#e4e7ee] text-gray-600 py-3 rounded-xl text-sm font-medium hover:bg-gray-50 transition-colors">
            취소
          </button>
          <button onClick={handleConfirm} disabled={saving}
            className="flex-[1.6] bg-gradient-to-r from-[#0b2140] to-[#4a5a9a] hover:-translate-y-0.5 disabled:opacity-60 text-white py-3 rounded-xl text-sm font-bold transition-all shadow-[0_10px_22px_-10px_rgba(11,33,64,.7)]">
            {saving ? '처리중...' : (submitLabel || '입력 완료 · 자금팀으로 보내기')}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── 날짜 기준 그룹핑 ───────────────────────────────────────────────────
function groupByDate(customers: Customer[], useContractDate = false): { date: string; items: Customer[] }[] {
  const map = new Map<string, Customer[]>()
  for (const c of customers) {
    const date = useContractDate
      ? (c.details?.contract_date?.slice(0, 10) || '__none__')
      : (c.details?.reception_date?.slice(0, 10) || '__none__')
    if (!map.has(date)) map.set(date, [])
    map.get(date)!.push(c)
  }
  const entries = Array.from(map.entries()).sort(([a], [b]) => {
    if (a === '__none__') return 1
    if (b === '__none__') return -1
    return b.localeCompare(a)
  })
  return entries.map(([date, items]) => ({ date, items }))
}

// ── CustomerCard ───────────────────────────────────────────────────────
interface CardProps {
  customer: Customer
  salesUsers: string[]
  opsUsers?: string[]
  userName: string
  tabType: Props['tabType']
  showOwner?: boolean
  opsUserName?: string   // 자금담당자
  opsStatus?: OpsStatus  // 자금팀 진행현황 (전송 후 읽기전용)
  cumulativeBase: number
  expandedId: string | null
  onExpand: (id: string | null) => void
  onUpdate: Props['onUpdate']
  onStatusChange: Props['onStatusChange']
  onDelete: Props['onDelete']
  onTransferToOps?: Props['onTransferToOps']
  onCeoTransfer?: Props['onCeoTransfer']
  onMarkDirect?: Props['onMarkDirect']
}

function CustomerCard({
  customer,
  salesUsers,
  userName,
  tabType,
  showOwner,
  opsUserName,
  opsStatus,
  opsUsers,
  cumulativeBase,
  expandedId,
  onExpand,
  onUpdate,
  onStatusChange,
  onDelete,
  onTransferToOps,
  onCeoTransfer,
  onMarkDirect,
}: CardProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; maxH: number } | null>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [ceoMoveOpen, setCeoMoveOpen] = useState(false)
  const [upsellOpen, setUpsellOpen] = useState(false)
  const [upSaving, setUpSaving] = useState(false)
  const [upKind, setUpKind] = useState('')
  const [upAmount, setUpAmount] = useState('')
  const [upDate, setUpDate] = useState(() => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10))

  // 직가DB로 설정: status + is_direct 플래그 + db010_month 동시 설정
  async function setToDirectDb() {
    const thisMonth = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7)
    await onUpdate(c.id, {
      details: {
        is_direct: true,
        lead_type: '직가',
        db010_month: (c.details as any)?.db010_month || thisMonth,
      },
    })
    await onStatusChange(c.id, 'db010')
  }
  // 공가DB로 되돌릴 때 직가 플래그 해제
  async function setToSupplyDb(targetStatus: 'lead' | 'db010' = 'lead') {
    if (targetStatus === 'lead') {
      await onUpdate(c.id, { details: { is_direct: false, lead_type: '공가', db010_month: '' } })
    }
    await onStatusChange(c.id, targetStatus)
  }
  // 인콜일지 상단 직가/공가 선택 — 표시·통계·DB 탭이 항상 같은 값을 보도록 함께 갱신
  async function selectLeadType(opt: '직가' | '공가') {
    const st = (c as any).status
    if (opt === '직가') {
      if (st === 'db010') return
      if (st === 'lead') { await setToDirectDb(); onExpand(null); return }
      await onUpdate(c.id, { details: { lead_type: '직가', is_direct: true, db010_month: (c.details as any)?.db010_month || new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7) } })
    } else {
      if (st === 'lead') return
      if (st === 'db010') { await setToSupplyDb('lead'); onExpand(null); return }
      await onUpdate(c.id, { details: { lead_type: '공가', is_direct: false, db010_month: '' } })
    }
  }
  const [contractModalOpen, setContractModalOpen] = useState(false)
  const [proposalOpen, setProposalOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)   // 상단 "이동" 메뉴
  const [contractDocOpen, setContractDocOpen] = useState(false)   // 계약서(한글) 만들기
  const [quickTransferOpen, setQuickTransferOpen] = useState(false)
  const [qtCheckedGroup, setQtCheckedGroup] = useState(false)
  const [qtCheckedCoop,  setQtCheckedCoop]  = useState(false)
  const [qtLoading, setQtLoading] = useState(false)
  const [qtContractDate, setQtContractDate] = useState('')
  const [qtPayMethod, setQtPayMethod] = useState<'카드' | '현금' | ''>('')
  const [tlText, setTlText] = useState('')
  const [tlSaving, setTlSaving] = useState(false)
  const [tlError, setTlError] = useState('')
  const [tradeOpen, setTradeOpen] = useState(false)
  const [logEditMode, setLogEditMode] = useState(false)
  const [wide, setWide] = useState(false)   // 인콜일지 넓게 보기
  useEffect(() => { try { if (localStorage.getItem('incall-wide') === '1') setWide(true) } catch { /* 저장소를 못 써도 계속 */ } }, [])
  function toggleWide() { setWide(w => { const n = !w; try { localStorage.setItem('incall-wide', n ? '1' : '0') } catch { /* ignore */ } return n }) }
  const [logDraft, setLogDraft] = useState<Record<string, string>>({})
  const [logSaving, setLogSaving] = useState(false)
  const [logAutoMsg, setLogAutoMsg] = useState('')
  const logDraftRef = useRef<Record<string, string>>({})
  const logSavedRef = useRef('')          // 마지막으로 서버에 저장된 초안(JSON)
  const logBusyRef = useRef(false)
  const onUpdateRef = useRef(onUpdate)
  onUpdateRef.current = onUpdate
  logDraftRef.current = logDraft
  const logDraftKey = 'incall-draft:' + customer.id
  const [emotionalOpen, setEmotionalOpen] = useState(false)
  const [emotionalMood, setEmotionalMood] = useState<'상'|'중'|'하'|''>('')
  const [meetingJournalOpen, setMeetingJournalOpen] = useState(false)
  const [trashOpen, setTrashOpen] = useState(false)
  const [trashReason, setTrashReason] = useState('')
  const menuRef    = useRef<HTMLDivElement>(null)
  const tradeRef   = useRef<HTMLDivElement>(null)
  const expandedRef = useRef<HTMLDivElement>(null)

  function buildInitial(): Record<string, string> {
    const d = c.details || {} as any
    const initial: Record<string, string> = {
      name:               c.name || '',
      phone:              c.phone || '',
      company:            d.company || (c as any).company || '',
      region:             d.region || '',
      reception_date:     d.reception_date || '',
      business_type:      d.business_type || '',
      real_work:          d.real_work || '',
      founded_date:       d.founded_date || '',
      years_in_business:  d.years_in_business || d.biz_size || '',
      insured_count:      d.insured_count || '',
      machine_factory:    d.machine_factory || '',
      machine_docs:       d.machine_docs || '',
      loan_household:     d.loan_household || '',
      special_note:       d.special_note || '',
      employee_count:     d.employee_count || '',
      patent:             d.patent || '',
      revenue_2026:       d.revenue_2026 || '',
      revenue_2025:       d.revenue_2025 || '',
      revenue_2024:       d.revenue_2024 || '',
      revenue_2023:       d.revenue_2023 || '',
      loan_kibo:          d.loan_kibo || d.loan_policy || '',
      loan_shinbo:        d.loan_shinbo || '',
      loan_jaedan:        d.loan_jaedan || '',
      loan_jinjong:       d.loan_jinjong || '',
      loan_sojin:         d.loan_sojin || '',
      loan_other:         d.loan_other || d.loan_credit || '',
      loan_total:         d.loan_total || '',
      credit_kcb:         d.credit_kcb || d.credit_score || '',
      credit_nice:        d.credit_nice || '',
      tax_status:         d.tax_status || d.tax_delinquency || '',
      assets:             d.assets || '',
      asset_home_type:    d.asset_home_type || '',
      asset_home_value:   d.asset_home_value || '',
      asset_biz_type:     d.asset_biz_type || '',
      asset_biz_value:    d.asset_biz_value || '',
      asset_other:        d.asset_other || '',
      required_funds:     d.required_funds || '',
      solution:           d.solution || '',
      corp_type:          d.corp_type || '',
    }
    // 넓게 보기에서 새로 생긴 항목들도 같이 불러온다
    for (const k of allSchemaKeys()) if (!(k in initial)) initial[k] = d[k] == null ? '' : String(d[k])
    return initial
  }

  function openLogEdit() {
    const initial = buildInitial()
    logSavedRef.current = JSON.stringify(initial)
    let start = initial
    setLogAutoMsg('')
    try {
      const raw = localStorage.getItem(logDraftKey)
      if (raw) {
        const bk = JSON.parse(raw)
        const updatedAt = Date.parse((c as any).updated_at || '') || 0
        if (bk?.d && JSON.stringify(bk.d) !== logSavedRef.current && (bk.t || 0) > updatedAt) {
          start = { ...initial, ...bk.d }
          setLogAutoMsg('저장 안 된 내용을 복구했습니다')
        }
      }
    } catch { /* 백업이 없어도 계속 */ }
    setLogDraft(start)
    setLogEditMode(true)
  }

  // 인콜일지 저장 (auto=true: 1분마다·창을 벗어날 때 조용히 저장)
  async function persistLog(auto: boolean): Promise<boolean> {
    const draft = logDraftRef.current
    const json = JSON.stringify(draft)
    if (auto && json === logSavedRef.current) return true
    if (logBusyRef.current) return false
    logBusyRef.current = true
    try {
      // 화면에서 고친 모든 칸을 그대로 저장 (이름·연락처는 고객 본문, 나머지는 details)
      const { name, phone, ...rest } = draft
      await onUpdateRef.current(c.id, { name, phone, details: { ...rest } })
      logSavedRef.current = json
      try { localStorage.removeItem(logDraftKey) } catch { /* ignore */ }
      const t = new Date()
      setLogAutoMsg((auto ? '자동 저장됨 ' : '저장됨 ') + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'))
      return true
    } catch {
      setLogAutoMsg('저장 실패 · 다시 시도합니다')
      return false
    } finally {
      logBusyRef.current = false
    }
  }

  // 수정 중에는 입력할 때마다 이 브라우저에 백업하고, 1분마다 서버에 자동 저장
  useEffect(() => {
    if (!logEditMode) return
    try {
      if (JSON.stringify(logDraft) !== logSavedRef.current) localStorage.setItem(logDraftKey, JSON.stringify({ t: Date.now(), d: logDraft }))
    } catch { /* 저장소를 못 써도 계속 */ }
  }, [logDraft, logEditMode, logDraftKey])
  useEffect(() => {
    if (!logEditMode) return
    const id = setInterval(() => { void persistLog(true) }, 60_000)
    const onHide = () => { if (document.visibilityState === 'hidden') void persistLog(true) }
    const onLeave = () => { void persistLog(true) }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onLeave)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onLeave)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logEditMode])

  async function saveLogEdit() {
    setLogSaving(true)
    await persistLog(false)
    setLogSaving(false)
    setLogEditMode(false)
  }
  useEffect(() => {
    if (!menuOpen) return
    function handler(e: MouseEvent) {
      const t = e.target as Node
      if (menuRef.current?.contains(t) || popRef.current?.contains(t)) return
      setMenuOpen(false)
    }
    const close = () => setMenuOpen(false)
    document.addEventListener('mousedown', handler)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', handler)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [menuOpen])

  useEffect(() => {
    if (!tradeOpen) return
    function handler(e: MouseEvent) {
      if (tradeRef.current && !tradeRef.current.contains(e.target as Node)) setTradeOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [tradeOpen])

  const c = customer
  const expanded = expandedId === c.id
  // 카드가 펼쳐진 동안은 뒤쪽 화면이 스크롤되지 않게 잠근다.
  // (예전에는 body 를 position:fixed 로 고정하는 방식을 함께 써서, 휴대폰에서 맨 아래까지 본 뒤 위로 밀 때 스크롤이 걸렸다 — overflow 잠금 하나만 쓰고 패널 쪽에서 overscroll 을 막는다)
  useBackToClose(expanded, () => onExpand(null))
  useEffect(() => {
    if (!expanded) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [expanded])
  const isTransferred = !!(c.details as any)?.ops_transferred
  // 넓게 보기에서는 수정 버튼 없이 바로 입력할 수 있게 한다 (자금팀 전송 후는 읽기 전용)
  useEffect(() => { if (wide && expanded && !isTransferred && !logEditMode) openLogEdit() }, [wide, expanded]) // eslint-disable-line react-hooks/exhaustive-deps

  // 직가/공가 판정을 한 곳으로 통일: DB 탭 상태 → 직가 플래그 → 선택값 (표시·통계 불일치 방지)
  const leadType: '' | '직가' | '공가' =
    (c as any).status === 'db010' ? '직가'
    : (c as any).status === 'lead' ? '공가'
    : ((c.details as any)?.is_direct || (c.details as any)?.db010_month) ? '직가'
    : (((c.details as any)?.lead_type as '직가' | '공가' | undefined) || '')
  const wideBase = wide && isTransferred ? buildInitial() : ({} as Record<string, string>)
  const ownerName = c.sales_user_name || c.details?.sales_user_name || userName
  const inspectionStatus = c.details?.inspection_status

  async function handleContractConfirm(data: Record<string, any>) {
    await onUpdate(c.id, { details: data })
    await onStatusChange(c.id, 'contracted')
    setContractModalOpen(false)
    onExpand(null)
    // 입력 완료 = 바로 자금팀 전송 (계약업체 탭에서 다시 누를 필요 없음)
    if (onTransferToOps) {
      await onTransferToOps({ ...c, details: { ...(c.details || {}), ...data } } as Customer)
    }
  }

  async function handleInspectionRequest() {
    await onUpdate(c.id, {
      details: {
        inspection_status: 'pending',
        inspection_date: new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10),
      },
    })
  }

  async function addTimelineEntry() {
    if (!tlText.trim() || tlSaving) return
    const sentRaw = tlText
    const savedText = sentRaw.trim()
    const entry = {
      user: userName,
      content: savedText,
      created_at: nowKST(),
    }
    const updated = [...(c.call_timeline || []), entry]
    setTlSaving(true)
    setTlError('')
    try {
      await onUpdate(c.id, { call_timeline: updated })
      // 저장하는 동안 계속 친 글자는 지우지 않는다 — 저장한 부분만 빼고 나머지는 남김
      setTlText(cur => cur === sentRaw ? '' : (cur.startsWith(sentRaw) ? cur.slice(sentRaw.length) : cur))
    } catch {
      setTlError('저장 실패 — 다시 시도해주세요')
    } finally {
      setTlSaving(false)
    }
  }

  async function deleteTimelineEntry(reversedIdx: number) {
    const orig = (c.call_timeline || []).length - 1 - reversedIdx
    const updated = (c.call_timeline || []).filter((_, i) => i !== orig)
    await onUpdate(c.id, { call_timeline: updated })
  }

  async function handleEmotional() {
    if (emotionalMood) {
      await onUpdate(c.id, { details: { rejection_mood: emotionalMood } })
    }
    await onStatusChange(c.id, 'emotional')
    setEmotionalOpen(false)
    onExpand(null)
  }

  async function handleTrash() {
    if (trashReason.trim()) {
      await onUpdate(c.id, { details: { self_rejection_reason: trashReason.trim() } })
    }
    await onStatusChange(c.id, 'trash')
    setTrashOpen(false)
    onExpand(null)
  }

  async function handleQuickTransfer() {
    if (!onTransferToOps) return
    if (!qtPayMethod) {
      alert('결제방식(현금/카드)을 선택해야 자금팀으로 전송할 수 있습니다.')
      return
    }
    setQtLoading(true)
    // 계약일자 / 결제방식 변경사항 저장
    const existingDate = (c as any).details?.contract_date || ''
    const existingMethod = (c as any).details?.payment_method || ''
    if ((qtContractDate && qtContractDate !== existingDate) || qtPayMethod !== existingMethod) {
      await onUpdate(c.id, { details: { contract_date: qtContractDate, payment_method: qtPayMethod } })
    }
    // onUpdate 결과가 아직 c에 반영되기 전이므로, 방금 고른 결제방식·계약일을 담아서 전송 (예전엔 빈 값으로 넘어가 관리팀 착수금 결제방식이 비어 있었음)
    await onTransferToOps({ ...c, details: { ...((c as any).details || {}), contract_date: qtContractDate || (c as any).details?.contract_date, payment_method: qtPayMethod } } as any)
    setQtLoading(false)
    setQuickTransferOpen(false)
    setQtCheckedGroup(false)
    setQtCheckedCoop(false)
    setQtPayMethod('')
  }

  return (
    <>
      {/* CEO 카드 이동 모달 */}
      {ceoMoveOpen && onCeoTransfer && (
        <CeoMoveModal
          customer={c}
          salesUsers={salesUsers}
          opsUsers={opsUsers || []}
          onClose={() => setCeoMoveOpen(false)}
          onConfirm={async (destPerson, destBucket, destRole) => {
            await onCeoTransfer(c.id, destPerson, destBucket, destRole)
          }}
        />
      )}

      {/* 관리팀 빠른 전송 모달 */}
      {quickTransferOpen && (
        <div className="fixed inset-0 bg-black/60 z-[300] flex items-center justify-center p-4"
          onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) setQuickTransferOpen(false) }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="font-bold text-[#1B2A45] text-sm">자금팀 전송</h2>
                <p className="text-[11px] text-gray-400 mt-0.5">{c.company || c.name}</p>
              </div>
              <button onClick={() => setQuickTransferOpen(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {/* ★ 계약일자 확인/수정 */}
              <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                <label className="text-[10px] text-red-700 font-bold block mb-1.5">
                  계약 일자 확인 <span className="font-normal text-red-500">(매출 월 반영 기준 — 꼭 확인)</span>
                </label>
                <input
                  type="date"
                  value={qtContractDate}
                  onChange={e => setQtContractDate(e.target.value)}
                  className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300/50 text-gray-800 bg-white"
                />
              </div>
              {/* 결제방식 필수 선택 */}
              <div className={`rounded-xl px-3 py-2.5 border ${qtPayMethod ? 'bg-blue-50 border-blue-200' : 'bg-red-50 border-red-300'}`}>
                <p className={`text-[10px] font-bold mb-2 ${qtPayMethod ? 'text-blue-700' : 'text-red-700'}`}>
                  결제방식 <span className="text-red-500">* 필수</span>
                  {!qtPayMethod && <span className="ml-1 text-red-500">(미선택 시 전송 불가)</span>}
                </p>
                <div className="flex gap-2">
                  {(['카드', '현금'] as const).map(m => (
                    <button key={m} type="button"
                      onClick={() => setQtPayMethod(prev => prev === m ? '' : m)}
                      className={`flex-1 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                        qtPayMethod === m
                          ? m === '카드' ? 'bg-blue-500 text-white border-blue-500' : 'bg-emerald-500 text-white border-emerald-500'
                          : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'
                      }`}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[10px] text-gray-400 font-semibold">전송 전 체크리스트</p>
              <label className="flex items-center gap-3 cursor-pointer bg-emerald-50 rounded-lg px-3 py-2.5 border border-emerald-100">
                <input type="checkbox" checked={qtCheckedGroup} onChange={e => setQtCheckedGroup(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
                <span className={`text-xs font-medium ${qtCheckedGroup ? 'text-emerald-700 line-through' : 'text-gray-700'}`}>단톡방 초대 완료</span>
                {qtCheckedGroup && <span className="text-[10px] bg-emerald-500 text-white px-1.5 py-0.5 rounded-full ml-auto font-bold">✓</span>}
              </label>
              <label className="flex items-center gap-3 cursor-pointer bg-emerald-50 rounded-lg px-3 py-2.5 border border-emerald-100">
                <input type="checkbox" checked={qtCheckedCoop} onChange={e => setQtCheckedCoop(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
                <span className={`text-xs font-medium ${qtCheckedCoop ? 'text-emerald-700 line-through' : 'text-gray-700'}`}>업무협조 요청서 발송 완료</span>
                {qtCheckedCoop && <span className="text-[10px] bg-emerald-500 text-white px-1.5 py-0.5 rounded-full ml-auto font-bold">✓</span>}
              </label>
            </div>
            <div className="px-5 pb-5 flex gap-2">
              <button onClick={() => setQuickTransferOpen(false)}
                className="flex-1 border border-gray-200 text-gray-600 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50">
                취소
              </button>
              <button onClick={handleQuickTransfer} disabled={qtLoading || !qtPayMethod}
                className="flex-1 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white py-2.5 rounded-xl text-sm font-semibold transition-colors">
                {qtLoading ? '전송중...' : !qtPayMethod ? '결제방식 미선택' : '자금팀 전송'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 감성톡(거절업체) 감도 선택 모달 */}
      {emotionalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[300] flex items-center justify-center p-4"
          onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) setEmotionalOpen(false) }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="font-bold text-[#1B2A45] text-sm">거절업체 이동</h2>
                <p className="text-[11px] text-gray-400 mt-0.5">{c.company || c.name}</p>
              </div>
              <button onClick={() => setEmotionalOpen(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-bold text-gray-700 mb-3">통화 감도를 선택해주세요</p>
              <div className="grid grid-cols-3 gap-2">
                {(['상', '중', '하'] as const).map(mood => (
                  <button key={mood} type="button"
                    onClick={() => setEmotionalMood(mood)}
                    className={`py-3 rounded-xl text-sm font-bold border-2 transition-all ${
                      emotionalMood === mood
                        ? mood === '상' ? 'bg-red-500 text-white border-red-500'
                          : mood === '중' ? 'bg-orange-400 text-white border-orange-400'
                          : 'bg-gray-400 text-white border-gray-400'
                        : 'bg-gray-50 text-gray-500 border-gray-200 hover:border-gray-300'
                    }`}>
                    감도 {mood}
                  </button>
                ))}
              </div>
            </div>
            <div className="px-5 pb-5 flex gap-2">
              <button onClick={() => setEmotionalOpen(false)}
                className="flex-1 border border-gray-200 text-gray-600 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50">
                취소
              </button>
              <button onClick={handleEmotional}
                disabled={!emotionalMood}
                className="flex-1 bg-violet-500 hover:bg-violet-600 disabled:opacity-40 text-white py-2.5 rounded-xl text-sm font-semibold transition-colors">
                거절업체로 이동
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 자체거절 사유 입력 모달 */}
      {trashOpen && (
        <div className="fixed inset-0 bg-black/60 z-[300] flex items-center justify-center p-4"
          onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) setTrashOpen(false) }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="font-bold text-[#1B2A45] text-sm">자체거절 처리</h2>
                <p className="text-[11px] text-gray-400 mt-0.5">{c.company || c.name}</p>
              </div>
              <button onClick={() => setTrashOpen(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-bold text-gray-700 mb-2">자체거절 사유를 입력해주세요</p>
              <textarea
                value={trashReason}
                onChange={e => setTrashReason(e.target.value)}
                rows={3}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300/50 resize-none"
                placeholder="거절 사유 입력..."
                autoFocus
              />
            </div>
            <div className="px-5 pb-5 flex gap-2">
              <button onClick={() => setTrashOpen(false)}
                className="flex-1 border border-gray-200 text-gray-600 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50">
                취소
              </button>
              <button onClick={handleTrash}
                disabled={!trashReason.trim()}
                className="flex-1 bg-gray-500 hover:bg-gray-600 disabled:opacity-40 text-white py-2.5 rounded-xl text-sm font-semibold transition-colors">
                자체거절 확정
              </button>
            </div>
          </div>
        </div>
      )}

      {proposalOpen && <ProposalStudio customerId={c.id} company={(c.details as any)?.company || (c as any).company || c.name || ''} onClose={() => setProposalOpen(false)} />}

      {/* 계약서 만들기 */}
      {contractDocOpen && (() => {
        const d = (c.details || {}) as Record<string, any>
        return (
          <ContractWizard
            onClose={() => setContractDocOpen(false)}
            prefill={{
              company: d.company || (c as any).company || c.name || '', ceo: c.name || '', address: d.address || d.region || '',
              bizNo: d.business_reg_no || d.biz_reg_number || '', managerName: d.sales_user_name || userName,
              type: d.contract_type === '월정기권' ? 'nofee' : (d.commission_rate ? 'fee' : undefined), feePercent: d.commission_rate || '',
              customerId: c.id,
            }}
          />
        )
      })()}

      {/* 미팅일지 모달 */}
      {meetingJournalOpen && (
        <MeetingJournal
          customer={c}
          onClose={() => setMeetingJournalOpen(false)}
        />
      )}

      {/* 계약완료 모달 */}
      {contractModalOpen && (
        <ContractModal
          company={c.company || c.name}
          cumulativeBase={cumulativeBase}
          initialMemo={c.details?.result_memo || c.notes || c.memo || ''}
          initialNoRefund={c.details?.no_refund || false}
          onClose={() => setContractModalOpen(false)}
          onConfirm={handleContractConfirm}
        />
      )}

      {/* 카드 본체 */}
      <div
        className={`bg-white border rounded-xl p-2.5 cursor-pointer hover:shadow-md transition-all relative text-center ${
          expanded ? 'ring-2 ring-blue-400 border-blue-300' : 'border-gray-200 hover:border-blue-300'
        }`}
        onClick={() => {
          if (!expanded && (c.details as any)?.urgent_assign) onUpdate(c.id, { details: { urgent_assign: false } })
          onExpand(expanded ? null : c.id)
        }}
      >
        {/* 관리팀 담당자 배지 — 전송 완료 후 우측 상단 */}
        {isTransferred && opsUserName && (
          <div className="absolute top-1 right-1" onClick={e => e.stopPropagation()}>
            <span className="text-[8px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-1 py-0.5 rounded leading-none">
              {opsUserName}
            </span>
          </div>
        )}

        {/* 3-dot 메뉴 — 자금팀 전송 전만 표시 */}
        {!isTransferred && (
          <div
            className="absolute top-1.5 right-1.5"
            ref={menuRef}
            onClick={e => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={(e) => {
                if (!menuOpen) {
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                  const top = r.bottom + 4
                  const left = Math.max(8, Math.min(window.innerWidth - 168, r.right - 160))
                  setMenuPos({ top, left, maxH: Math.max(160, window.innerHeight - top - 12) })
                }
                setMenuOpen(v => !v)
              }}
              className="text-gray-300 hover:text-gray-600 px-1 py-0.5 rounded hover:bg-gray-100 font-bold leading-none text-sm"
            >
              ⋮
            </button>
            {menuOpen && menuPos && createPortal(
              <div ref={popRef} style={{ position: 'fixed', top: menuPos.top, left: menuPos.left, maxHeight: menuPos.maxH, overflowY: 'auto' }}
                className="z-[500] bg-white rounded-lg shadow-xl border border-gray-200 w-[150px] py-1"
                onClick={e => e.stopPropagation()}>
                {tabType !== 'contracted' && (
                  <button type="button" onClick={() => { setContractModalOpen(true); setMenuOpen(false) }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 text-emerald-600 font-medium">
                    계약완료
                  </button>
                )}
                {tabType !== 'emotional' && (
                  <button type="button" onClick={() => { setEmotionalMood(''); setEmotionalOpen(true); setMenuOpen(false) }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 text-violet-600 font-medium">
                    감성톡(거절업체)
                  </button>
                )}
                {tabType !== 'trash' && (
                  <button type="button" onClick={() => { setTrashReason(''); setTrashOpen(true); setMenuOpen(false) }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 text-gray-500 font-medium">
                    자체거절
                  </button>
                )}
                {tabType === 'db010' && (
                  <button type="button" onClick={() => { onStatusChange(c.id, 'lead'); setMenuOpen(false) }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 text-blue-600 font-medium">
                    공가DB로 전송
                  </button>
                )}
                {tabType === 'lead' && (
                  <button type="button" onClick={async () => { await setToDirectDb(); setMenuOpen(false) }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 text-indigo-600 font-medium">
                    직가DB로 전송
                  </button>
                )}
                {tabType !== 'lead' && tabType !== 'db010' && (
                  <>
                    <button type="button" onClick={() => { onStatusChange(c.id, 'lead'); setMenuOpen(false) }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 text-blue-600 font-medium">
                      ↩ 공급으로 돌리기
                    </button>
                    <button type="button" onClick={async () => { await setToDirectDb(); setMenuOpen(false) }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-indigo-50 text-indigo-600 font-medium">
                      ↩ 직접으로 돌리기
                    </button>
                  </>
                )}
                {tabType === 'contracted' && onTransferToOps && (
                  <button type="button" onClick={() => { onTransferToOps(c); setMenuOpen(false) }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 text-amber-600 font-medium">
                    자금팀전송
                  </button>
                )}
                {/* 대표 전용: 카드 이동 */}
                {userName === 'ceo' && onCeoTransfer && (
                  <>
                    <div className="border-t border-gray-100 my-0.5" />
                    <button type="button" onClick={() => { setCeoMoveOpen(true); setMenuOpen(false) }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 text-amber-600 font-semibold">
                      DB 이동
                    </button>
                  </>
                )}
                {/* 대표 전용: 공가→직가 전환 */}
                {userName === 'ceo' && onMarkDirect && !(c.details as any)?.is_direct && (
                  <>
                    <div className="border-t border-gray-100 my-0.5" />
                    <button type="button" onClick={async () => {
                      if (confirm(`"${(c.details as any)?.company || c.company || c.name}" 업체를 직가로 전환하시겠습니까?\n\n전환 후 결제율 탭에서 해당 직원 공급수를 -1 해주세요.`)) {
                        await onMarkDirect(c.id)
                        setMenuOpen(false)
                      }
                    }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-violet-50 text-violet-600 font-semibold">
                      직가로 전환
                    </button>
                  </>
                )}
                <div className="border-t border-gray-100 my-0.5" />
                <button type="button"
                  onClick={() => { if (confirm('삭제하시겠습니까?')) { onDelete(c.id); setMenuOpen(false) } }}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-red-50 text-red-500 font-medium">
                  삭제
                </button>
              </div>,
              document.body
            )}
          </div>
        )}

        {/* 현재 탭 위치 뱃지 */}
        {(() => {
          const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
            db010:      { label: '직가DB',   cls: 'bg-violet-100 text-violet-700' },
            lead:       { label: '공가DB',   cls: 'bg-sky-100 text-sky-700' },
            consulting: { label: '공가DB',   cls: 'bg-sky-100 text-sky-700' },
            contracted: { label: '계약업체', cls: 'bg-emerald-100 text-emerald-700' },
            emotional:  { label: '거절업체', cls: 'bg-pink-100 text-pink-700' },
            trash:      { label: '자체거절', cls: 'bg-gray-100 text-gray-500' },
          }
          const badge = STATUS_BADGE[c.status]
          const isSelfSupply = !!(c as any).details?.urgent_assign   // 긴급배정 표시 (자체공급 여부는 영업팀에 노출하지 않음)
          return badge ? (
            <div className="mb-1 flex justify-center gap-1 flex-wrap">
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${badge.cls}`}>
                {badge.label}
              </span>
              {isSelfSupply && (
                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-red-500 text-white">🚨 긴급배정</span>
              )}
              {leadType && (
                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${leadType === '직가' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                  {leadType}
                </span>
              )}
            </div>
          ) : leadType ? (
            <div className="mb-1 flex justify-center gap-1 flex-wrap">
              {isSelfSupply && (
                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-red-500 text-white">🚨 긴급배정</span>
              )}
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${leadType === '직가' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                {leadType}
              </span>
            </div>
          ) : isSelfSupply ? (
            <div className="mb-1 flex justify-center">
              <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-red-500 text-white">🚨 긴급배정</span>
            </div>
          ) : null
        })()}

        {/* 업체명 — 긴 이름 줄바꿈 */}
        <p className="font-bold text-[#1B2A45] text-[11px] leading-snug px-1 break-all"
          style={{ wordBreak: 'break-all', overflowWrap: 'anywhere' }}>
          {c.company || c.name}
        </p>
        <div className="flex justify-center empty:hidden"><PrepayChip details={c.details} small /></div>
        {/* 대표자 */}
        <p className="text-[10px] text-gray-400 mt-0.5 truncate px-1">{c.name}</p>
        {/* 전화번호 */}
        <p className="text-[9px] text-gray-400 mt-0.5 font-mono truncate px-1">{formatPhone(c.phone || '')}</p>

        {/* 감도 — contracted(계약업체)에서는 숨김 */}
        {c.details?.sensitivity && tabType !== 'contracted' && (
          <div className="mt-1.5 flex justify-center w-full">
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
              c.details.sensitivity === '상' ? 'bg-red-100 text-red-600' :
              c.details.sensitivity === '중' ? 'bg-orange-100 text-orange-600' :
              'bg-gray-100 text-gray-500'
            }`}>감도 {c.details.sensitivity}</span>
          </div>
        )}

        {/* 거절업체 감도 — emotional 탭: 클릭으로 변경 가능 */}
        {tabType === 'emotional' && (
          <div className="mt-1 flex gap-0.5 justify-center w-full" onClick={e => e.stopPropagation()}>
            {(['상', '중', '하'] as const).map(m => (
              <button key={m} type="button"
                onClick={() => onUpdate(c.id, { details: { rejection_mood: c.details?.rejection_mood === m ? '' : m } })}
                className={`text-[8px] font-bold px-1 py-0.5 rounded transition-colors ${
                  c.details?.rejection_mood === m
                    ? m === '상' ? 'bg-red-500 text-white'
                      : m === '중' ? 'bg-orange-400 text-white'
                      : 'bg-gray-400 text-white'
                    : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                }`}>{m}</button>
            ))}
          </div>
        )}
        {tabType === 'db010' && (
          <div className="mt-1 flex gap-0.5 justify-center w-full" onClick={e => e.stopPropagation()}>
            {(['상', '중', '하'] as const).map(m => (
              <button key={m} type="button"
                onClick={() => onUpdate(c.id, { details: { sensitivity: c.details?.sensitivity === m ? '' : m } })}
                className={`text-[8px] font-bold px-1 py-0.5 rounded transition-colors ${
                  c.details?.sensitivity === m
                    ? m === '상' ? 'bg-red-500 text-white'
                      : m === '중' ? 'bg-orange-400 text-white'
                      : 'bg-gray-400 text-white'
                    : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                }`}>{m}</button>
            ))}
          </div>
        )}
        {tabType !== 'emotional' && tabType !== 'db010' && tabType !== 'contracted' && c.details?.rejection_mood && (
          <div className="mt-1 flex justify-center w-full">
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
              c.details.rejection_mood === '상' ? 'bg-red-100 text-red-600' :
              c.details.rejection_mood === '중' ? 'bg-orange-100 text-orange-600' :
              'bg-gray-100 text-gray-500'
            }`}>감도 {c.details.rejection_mood}</span>
          </div>
        )}

        {/* 자체거절 사유 */}
        {c.details?.self_rejection_reason && (
          <p className="mt-1 text-[9px] text-gray-400 leading-tight text-center px-1 line-clamp-2" style={{ wordBreak: 'break-all' }}>
            {c.details.self_rejection_reason}
          </p>
        )}

        {/* 결정전 결과 + 클로징 결과 — 레이블 포함 2열 */}
        <div className="mt-1.5 grid grid-cols-2 gap-1 w-full" onClick={e => e.stopPropagation()}>
          <div className="flex flex-col items-center gap-0.5 min-w-0">
            <span className="text-[9px] text-gray-400 font-medium leading-none">결정전</span>
            <BadgeDropdown
              value={c.details?.call_result || ''}
              options={CALL_RESULTS}
              onChange={(val) => onUpdate(c.id, { details: { call_result: val } })}
            />
          </div>
          <div className="flex flex-col items-center gap-0.5 min-w-0">
            <span className="text-[9px] text-gray-400 font-medium leading-none">클로징</span>
            <BadgeDropdown
              value={c.details?.closing_result || ''}
              options={CLOSING_RESULTS}
              onChange={(val) => onUpdate(c.id, { details: { closing_result: val } })}
            />
          </div>
        </div>

        {/* 재통화 일정 마크 */}
        {c.details?.follow_up_date && (
          <div className="mt-1.5 flex justify-center w-full">
            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold max-w-full text-center leading-tight ${
              c.details.follow_up_date === new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
                ? 'bg-sky-500 text-white animate-pulse'
                : 'bg-sky-100 text-sky-700'
            }`}>
              {c.details.follow_up_date.slice(5)}
            </span>
          </div>
        )}

        {/* 계약일자 표시 (contracted 탭) */}
        {tabType === 'contracted' && (
          <p className="text-[9px] text-emerald-600 font-semibold mt-1">
            {(c as any).details?.contract_date ? (c as any).details.contract_date.slice(0, 10) : '계약일 미입력'}
          </p>
        )}

        {/* 계약업체 전송 빠른버튼 / 전송 후 진행현황 배지 */}
        {tabType === 'contracted' && !isTransferred && onTransferToOps && (
          <button
            type="button"
            onClick={e => {
              e.stopPropagation()
              setQtContractDate((c as any).details?.contract_date || new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10))
              setQtPayMethod(((c as any).details?.payment_method as '카드' | '현금' | '') || '')
              setQuickTransferOpen(true)
            }}
            className="mt-1.5 w-full text-[9px] bg-amber-500 hover:bg-amber-600 text-white rounded py-1 font-semibold transition-colors"
          >
            자금팀 전송
          </button>
        )}
        {tabType === 'contracted' && (
          <>
            {((c as any).details?.cert_upsells || []).length > 0 && (
              <p className="mt-1 text-[9px] font-bold text-teal-700 bg-teal-50 border border-teal-200 rounded px-1 py-0.5 text-center">
                인증 업셀 {((c as any).details.cert_upsells as any[]).length}건 · {((c as any).details.cert_upsells as any[]).reduce((s, u) => s + Number(u.amount || 0), 0).toLocaleString('ko-KR')}원
              </p>
            )}
            <button
              type="button"
              onClick={e => { e.stopPropagation(); setUpsellOpen(true) }}
              className="mt-1 w-full text-[9px] bg-teal-600 hover:bg-teal-700 text-white rounded py-1 font-semibold transition-colors"
            >
              + 인증 업셀링
            </button>
          </>
        )}
        {upsellOpen && createPortal(
          <div className="fixed inset-0 z-[600] bg-black/40 flex items-center justify-center p-4"
            onMouseDown={e => { e.stopPropagation(); (e.currentTarget as any)._d = e.target === e.currentTarget }}
            onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget && (e.currentTarget as any)._d) setUpsellOpen(false) }}>
            <div className="bg-white rounded-2xl w-full max-w-sm p-4 space-y-3 max-h-[90vh] overflow-y-auto text-left" onClick={e => e.stopPropagation()}>
              <p className="font-bold text-[#1B2A45] text-sm">인증 업셀링 · {(c as any).details?.company || c.name}</p>
              <p className="text-[11px] text-gray-500 leading-relaxed">이미 계약한 업체에 인증(이노비즈·벤처 등)을 추가로 받은 건입니다. 자금 승인 후 영업팀이 다시 영업해 받은 건을 넣으세요. 잔금이 아니라 <b>별도 인증 매출(인센 20%)</b>로 잡히고, 관리팀 카드에 &quot;인증추가&quot; 표시가 붙습니다.</p>
              {((c as any).details?.cert_upsells || []).map((u: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-xs bg-teal-50 rounded-lg px-2 py-1">
                  <span>{u.date} · {u.kind || '인증'} · {Number(u.amount || 0).toLocaleString('ko-KR')}원</span>
                  <button type="button" className="text-red-500 text-[11px]" onClick={async () => {
                    if (!confirm('이 업셀링 기록을 삭제할까요?')) return
                    await onUpdate(c.id, { details: { cert_upsells: ((c as any).details.cert_upsells as any[]).filter((_, k) => k !== i) } })
                  }}>삭제</button>
                </div>
              ))}
              <input value={upKind} onChange={e => setUpKind(e.target.value)} placeholder="인증 종류 (예: 이노비즈, 벤처)" className="w-full border rounded-lg px-2 py-1.5 text-xs" />
              <input value={upAmount} onChange={e => setUpAmount(e.target.value.replace(/[^\d]/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ','))} placeholder="업셀 금액 (VAT 별도, 원)" className="w-full border rounded-lg px-2 py-1.5 text-xs" />
              <input type="date" value={upDate} onChange={e => setUpDate(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 text-xs" />
              <div className="flex gap-2">
                <button type="button" className="flex-1 border rounded-lg py-1.5 text-xs" onClick={() => setUpsellOpen(false)}>닫기</button>
                <button type="button" disabled={upSaving} className="flex-1 bg-teal-600 disabled:opacity-50 text-white rounded-lg py-1.5 text-xs font-semibold" onClick={async () => {
                  if (upSaving) return
                  const amt = Number(upAmount.replace(/,/g, ''))
                  if (!amt) { alert('금액을 입력하세요'); return }
                  setUpSaving(true)
                  try {
                    const prev = ((c as any).details?.cert_upsells || []) as any[]
                    await onUpdate(c.id, { details: { cert_upsells: [...prev, { date: upDate, kind: upKind.trim() || '인증', amount: amt, by: 'sales' }] } })
                    setUpKind(''); setUpAmount('')
                    setUpsellOpen(false)   // 저장 후 창 닫기 (안 닫으면 같은 건을 또 눌러 중복 등록됨)
                  } finally { setUpSaving(false) }
                }}>{upSaving ? '저장 중…' : '추가'}</button>
              </div>
            </div>
          </div>,
          document.body
        )}
        {tabType === 'contracted' && isTransferred && (
          <div className="mt-1.5 space-y-1">
            {opsStatus?.stage ? (
              <span className={`block w-full text-center text-[9px] font-bold px-1 py-0.5 rounded ${getOpsStageStyle(opsStatus.stage).bg}`}>
                {getOpsStageStyle(opsStatus.stage).label}
              </span>
            ) : (
              <span className="block w-full text-center text-[9px] text-emerald-600 font-semibold">자금팀 전송완료</span>
            )}
            {opsStatus?.institution && (
              <p className="text-[8px] text-gray-400 text-center truncate">{opsStatus.institution}</p>
            )}
          </div>
        )}
      </div>

      {/* ── 확장 패널 (fixed 오버레이) ── */}
      {expanded && (
        <>
          {/* 배경 오버레이 */}
          <div className="fixed inset-0 bg-black/40 z-[199]" onClick={() => onExpand(null)} />
          {/* 넓게 보기 손잡이 — 패널 바깥 왼쪽에 붙여 내용을 가리지 않는다 */}
          <button type="button" onClick={toggleWide} title={wide ? '좁게 접기' : '인콜일지 넓게 펼치기'}
            className="hidden lg:flex fixed top-1/2 -translate-y-1/2 z-[201] w-7 h-16 items-center justify-center rounded-l-xl bg-[#0b2140] text-[#e6d4a3] text-xl font-black shadow-lg hover:bg-[#143063] active:scale-95"
            style={{ right: wide ? '97vw' : 'clamp(620px, 34vw, 960px)', transition: 'right 280ms cubic-bezier(.22,.8,.3,1)' }}>
            <span className={wide ? '' : 'hc-nudge'}>{wide ? '>' : '<'}</span>
          </button>
          {/* 우측 슬라이딩 패널 */}
          <div ref={expandedRef} className={`fixed top-0 right-0 bottom-0 w-full md:w-[var(--pw)] bg-[#FAFAF8] z-[200] flex flex-col overflow-y-auto overscroll-contain md:overflow-hidden shadow-2xl`} style={{ WebkitOverflowScrolling: 'touch', ['--pw' as any]: wide ? '97vw' : 'clamp(620px, 34vw, 960px)', transition: 'width 280ms cubic-bezier(.22,.8,.3,1)' }}>

          {/* 상단 액션 바: 1줄 = 업체명, 2줄 = 상태 옮기기(왼쪽) · 문서(오른쪽) */}
          <div className="sticky md:static top-0 shrink-0 px-4 pt-3 pb-2.5 border-b border-gray-100 bg-white z-20">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-black text-[#0b2140] truncate">
                {c.details?.company || c.company || c.name}
              </span>
              <PrepayChip details={c.details} />
              {/* 자금팀 전송됨 알림 */}
              {isTransferred && opsStatus?.stage && (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${getOpsStageStyle(opsStatus.stage).bg}`}>
                  {getOpsStageStyle(opsStatus.stage).label}
                </span>
              )}
              {wide && (
                <div className="flex items-center gap-1.5 ml-3">
                  {(['직가', '공가'] as const).map(opt => (
                    <button key={opt} type="button" onClick={() => selectLeadType(opt)}
                      className={`px-3.5 py-1 rounded-full text-[11px] font-bold border ${leadType === opt ? (opt === '직가' ? 'bg-sky-500 text-white border-sky-500' : 'bg-amber-400 text-white border-amber-400') : 'bg-white text-gray-500 border-gray-300 hover:border-gray-500'}`}>{opt}</button>
                  ))}
                  {!leadType && <span className="text-[10px] font-bold text-red-500">← 직가/공가 먼저 선택</span>}
                </div>
              )}
              <button type="button" onClick={() => onExpand(null)} aria-label="닫기"
                className="ml-auto shrink-0 w-8 h-8 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 text-base font-bold">✕</button>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {/* 자금팀 전송 후에는 옮기기 버튼을 숨긴다 */}
                {!isTransferred && tabType !== 'contracted' && (
                  <button type="button" onClick={() => setContractModalOpen(true)}
                    className="h-8 px-3.5 rounded-lg text-xs font-bold text-[#0b2140] bg-gradient-to-r from-[#b8995a] to-[#e6d4a3] shadow-[0_6px_14px_-8px_rgba(168,135,63,.9)] hover:-translate-y-px transition-all">
                    계약완료
                  </button>
                )}
                {(!isTransferred || (userName === 'ceo' && onMarkDirect && !(c.details as any)?.is_direct)) && (
                  <div className="relative">
                    <button type="button" onClick={e => { e.stopPropagation(); setMoveOpen(v => !v) }}
                      className="h-8 px-3 rounded-lg text-xs font-semibold border border-gray-200 bg-white text-[#0b2140] hover:border-[#b8995a]">
                      이동 ▾
                    </button>
                    {moveOpen && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setMoveOpen(false)} />
                        <div className="absolute left-0 top-9 z-20 w-44 bg-white border border-gray-200 rounded-xl shadow-xl py-1" onClick={() => setMoveOpen(false)}>
                          {!isTransferred && tabType !== 'lead' && (
                            <button type="button" onClick={async () => { tabType === 'db010' ? onStatusChange(c.id, 'lead') : await setToSupplyDb('lead'); onExpand(null) }} className="w-full text-left px-3.5 py-2.5 text-xs font-semibold text-[#0b2140] hover:bg-[#fbf8f0]">공가DB로</button>
                          )}
                          {!isTransferred && tabType !== 'db010' && (
                            <button type="button" onClick={async () => { await setToDirectDb(); onExpand(null) }} className="w-full text-left px-3.5 py-2.5 text-xs font-semibold text-[#0b2140] hover:bg-[#fbf8f0]">직가DB로</button>
                          )}
                          {!isTransferred && tabType !== 'emotional' && (
                            <button type="button" onClick={() => { setEmotionalMood(''); setEmotionalOpen(true) }} className="w-full text-left px-3.5 py-2.5 text-xs font-semibold text-[#0b2140] hover:bg-[#fbf8f0]">감성톡 관리업체로</button>
                          )}
                          {!isTransferred && tabType !== 'trash' && (
                            <button type="button" onClick={() => { setTrashReason(''); setTrashOpen(true) }} className="w-full text-left px-3.5 py-2.5 text-xs font-semibold text-gray-500 hover:bg-gray-50">자체거절로</button>
                          )}
                          {/* 대표 전용: 직가 전환 (전송 여부 상관없이) */}
                          {userName === 'ceo' && onMarkDirect && !(c.details as any)?.is_direct && (
                            <button type="button"
                              onClick={async () => {
                                if (confirm(`"${(c.details as any)?.company || c.company || c.name}" 업체를\n직가로 전환하시겠습니까?\n\n공급결제 → 직접결제로 즉시 재계산됩니다.\n결제율 탭에서 해당 직원 공급수를 -1 해주세요.`)) {
                                  await onMarkDirect(c.id)
                                  onExpand(null)
                                }
                              }}
                              className="w-full text-left px-3.5 py-2.5 text-xs font-semibold text-violet-700 border-t border-gray-100 hover:bg-violet-50">직가 전환 (대표)</button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* 문서 묶음 */}
              <div className="flex items-center rounded-lg border border-gray-200 bg-gray-50 p-0.5 gap-0.5">
                <button type="button" onClick={e => { e.stopPropagation(); setProposalOpen(true) }}
                  className="h-7 px-3 rounded-md text-xs font-bold bg-[#0b2140] hover:bg-[#143063] text-white">제안서</button>
                <button type="button" onClick={e => { e.stopPropagation(); setContractDocOpen(true) }}
                  className="h-7 px-3 rounded-md text-xs font-semibold text-[#0b2140] hover:bg-white">계약서</button>
                <button type="button" onClick={e => { e.stopPropagation(); setMeetingJournalOpen(true) }}
                  className="h-7 px-3 rounded-md text-xs font-semibold text-[#0b2140] hover:bg-white">미팅일지</button>
                <button type="button"
                  onClick={e => {
                    e.stopPropagation()
                    const d = (c.details || {}) as Record<string, any>
                    printIncall({
                      companyName: d.company || (c as any).company || c.name || '',
                      salesName:   d.sales_user_name || (c as any).sales_user_name || '',
                      sections:    buildCustomerSections(d, { name: c.name, phone: c.phone, company: (c as any).company }),
                      callResult:    d.call_result    || '',
                      closingResult: d.closing_result || '',
                      subcallDate:   d.subcall_date   || '',
                      timeline: c.call_timeline || [],
                    })
                  }}
                  className="h-7 px-3 rounded-md text-xs font-semibold text-[#0b2140] hover:bg-white">인쇄</button>
              </div>
            </div>
          </div>

          {!wide && <div className="shrink-0 px-4 pt-3 pb-2 bg-white/70 border-b border-[#e4e7ee]">
          {/* 직가/공가 — 패널 최상단 (먼저 선택해야 아래 기입 가능) */}
          <div className={`flex items-center gap-2 border rounded-xl px-4 py-2.5 shadow-sm transition-colors ${leadType ? 'bg-gradient-to-r from-[#0e2446] to-[#0a1b36] border-transparent' : 'bg-red-50 border-red-300'}`}>
            <div className="w-36 shrink-0">
              <p className={`text-[11px] font-bold ${leadType ? 'text-white' : 'text-red-700'}`}>직가 / 공가 <span className="text-red-400">*</span></p>
              {!leadType && <p className="text-[9px] text-red-500 font-semibold">먼저 선택해야 아래 기입 가능</p>}
            </div>
            <div className="flex gap-1.5">
              {(['직가', '공가'] as const).map(opt => (
                <button key={opt} type="button"
                  onClick={() => selectLeadType(opt)}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold border transition-all ${
                    leadType === opt
                      ? opt === '직가' ? 'bg-sky-400 text-white border-sky-400 shadow' : 'bg-amber-400 text-white border-amber-400 shadow'
                      : leadType ? 'bg-white/10 text-white/60 border-white/20 hover:bg-white/20' : 'bg-white text-gray-600 border-red-200 hover:border-red-400'
                  }`}>{opt}</button>
              ))}
            </div>
          </div>
          </div>}

          {/* 좌/우 2단 패널 */}
          <div className={`grid grid-cols-1 ${wide ? 'lg:grid-cols-[minmax(0,0.6fr)_minmax(0,1.4fr)_minmax(0,0.75fr)] md:grid-cols-2' : 'md:grid-cols-2'} md:grid-rows-1 md:flex-1 md:min-h-0 [&>*]:min-w-0 gap-0 divide-y md:divide-y-0 md:divide-x divide-gray-200 transition-opacity duration-300 ${!leadType && !isTransferred ? 'opacity-40 pointer-events-none select-none' : ''}`}>

            {/* ── 좌측: 인콜일지 ── */}
            <div className={`p-4 flex flex-col md:h-full md:min-h-0 ${wide ? "lg:border-l-2 lg:!border-[#0b2140]" : ""}`}>
              {/* 헤더 + 수정 버튼 (자금팀 전송 전만) */}
              <div className="flex items-center justify-between mb-2 shrink-0">
                <p className="text-[10px] font-bold text-[#1B2A45] uppercase tracking-wide">인콜일지</p>
                {!isTransferred && !wide && (
                  <button type="button" onClick={logEditMode ? () => { try { localStorage.removeItem(logDraftKey) } catch { /* ignore */ } setLogEditMode(false) } : openLogEdit}
                    className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-semibold transition-colors ${
                      logEditMode
                        ? 'bg-gray-100 text-gray-500 border-gray-200 hover:bg-gray-200'
                        : 'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100'
                    }`}>
                    {logEditMode ? '✕ 취소' : '수정'}
                  </button>
                )}
                {isTransferred && (
                  <span className="text-[9px] text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">읽기전용</span>
                )}
              </div>
              {/* 스크롤 영역 */}
              {/* 휴대폰에서는 패널 전체가 한 번에 스크롤(안쪽 스크롤 겹침 방지), 큰 화면에서만 이 영역이 따로 스크롤 */}
              <div className="md:flex-1 md:overflow-y-auto md:min-h-0">

              {wide ? (
                <IncallWideLeft
                  readOnly={isTransferred}
                  get={k => (isTransferred ? wideBase : logDraft)[k] ?? ''}
                  set={(k, v) => setLogDraft(prev => ({ ...prev, [k]: v }))}
                  extra={
                    <div className="mb-3">
                      <div className="flex items-center gap-2 mb-1.5"><span className="w-1 h-3.5 rounded bg-violet-500" /><span className="text-[11px] font-black text-gray-700">혁신요건</span><span className="flex-1 h-px bg-gray-200" /></div>
                      <div className="bg-violet-50 border border-violet-200 rounded-lg px-2.5 py-2">
                        <InnovationSelect value={c.details?.innovation || ''} onChange={v => onUpdate(c.id, { details: { innovation: v } })} />
                      </div>
                    </div>
                  }
                />
              ) : logEditMode ? (
                /* ── 편집 모드: 인풋 폼 ── */
                <div className="grid grid-cols-1 gap-1">
                  {([
                    { label: '업체명',    key: 'company',          isKey: true },
                    { label: '대표자',    key: 'name',             isKey: true },
                    { label: '연락처',    key: 'phone',            isKey: true },
                    { label: '지역',      key: 'region' },
                    { label: '접수일',    key: 'reception_date' },
                    { label: '업종',      key: 'business_type',    isKey: true },
                    { label: '실제업무',  key: 'real_work',        isKey: true },
                    { label: '창업일',    key: 'founded_date' },
                    { label: '업력',      key: 'years_in_business' },
                    { label: '직원수',    key: 'employee_count' },
                    { label: '특허',      key: 'patent' },
                    { label: '4대보험',   key: 'insured_count' },
                    { label: '기계/공장', key: 'machine_factory' },
                    { label: '기계 증빙', key: 'machine_docs' },
                    { label: '26년매출',  key: 'revenue_2026' },
                    { label: '25년매출',  key: 'revenue_2025',     isKey: true },
                    { label: '24년매출',  key: 'revenue_2024' },
                    { label: '23년매출',  key: 'revenue_2023' },
                    { label: '기보대출',  key: 'loan_kibo' },
                    { label: '신보대출',  key: 'loan_shinbo' },
                    { label: '재단대출',  key: 'loan_jaedan' },
                    { label: '중진공',    key: 'loan_jinjong' },
                    { label: '소진공',    key: 'loan_sojin' },
                    { label: '신용/담보', key: 'loan_other' },
                    { label: '가계대출',  key: 'loan_household' },
                    { label: '기대출합계',key: 'loan_total' },
                    { label: 'KCB점수',   key: 'credit_kcb' },
                    { label: 'NICE점수',  key: 'credit_nice',      isKey: true },
                    { label: '세금체납',  key: 'tax_status' },
                    { label: '필요자금',  key: 'required_funds',   isKey: true },
                    { label: '특이사항',  key: 'special_note' },
                    { label: '솔루션',    key: 'solution' },
                  ] as { label: string; key: string; isKey?: boolean }[]).map(({ label, key, isKey }) => {
                    const isLongText = key === 'real_work' || key === 'solution' || key === 'special_note'
                    return (
                    <div key={key} className={`flex items-start gap-2 rounded-lg px-2.5 py-1.5 ${(key === 'special_note' || key === 'solution') ? 'order-2' : ''} ${
                      isKey ? 'bg-blue-50 border border-blue-200' : 'bg-white border border-gray-100'
                    }`}>
                      <span className={`w-20 shrink-0 text-[10px] font-bold pt-1 ${isKey ? 'text-blue-800' : 'text-blue-600'}`}>{label}</span>
                      {isLongText ? (
                        <textarea
                          value={logDraft[key] || ''}
                          onChange={e => setLogDraft(prev => ({ ...prev, [key]: e.target.value }))}
                          rows={3}
                          className="flex-1 text-xs bg-transparent border border-gray-200 rounded px-2 py-1 focus:border-blue-400 focus:outline-none text-gray-800 placeholder:text-gray-300 resize-y"
                          placeholder="—"
                        />
                      ) : (
                        <input
                          type="text"
                          value={key === 'phone' ? autoHyphenPhone(logDraft[key] || '') : (logDraft[key] || '')}
                          onChange={e => setLogDraft(prev => ({ ...prev, [key]: key === 'phone' ? autoHyphenPhone(e.target.value) : e.target.value }))}
                          className="flex-1 text-xs bg-transparent border-0 border-b border-gray-300 focus:border-blue-400 focus:outline-none py-0.5 text-gray-800 placeholder:text-gray-300"
                          placeholder={key === 'phone' ? '010-0000-0000' : '—'}
                        />
                      )}
                    </div>
                    )
                  })}

                  {/* 자택/사업장 자산 구조화 */}
                  {(['home', 'biz'] as const).map(kind => {
                    const typeKey = `asset_${kind}_type`
                    const valKey  = `asset_${kind}_value`
                    const curType = logDraft[typeKey] || ''
                    return (
                      <div key={kind} className="flex items-start gap-2 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-2">
                        <span className="w-20 shrink-0 text-[10px] text-teal-800 font-bold pt-1">{kind === 'home' ? '자택' : '사업장'}</span>
                        <div className="flex-1 space-y-1">
                          <div className="flex gap-1">
                            {[{ k: '', l: '미확인' }, { k: 'owned', l: '자가' }, { k: 'rented', l: '임차' }].map(({ k, l }) => (
                              <button key={k} type="button"
                                onClick={() => setLogDraft(p => ({ ...p, [typeKey]: k }))}
                                className={`flex-1 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                                  curType === k
                                    ? k === 'owned' ? 'bg-sky-500 text-white border-sky-500'
                                      : k === 'rented' ? 'bg-orange-400 text-white border-orange-400'
                                      : 'bg-gray-300 text-gray-600 border-gray-300'
                                    : 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50'
                                }`}>{l}</button>
                            ))}
                          </div>
                          {curType !== '' && (
                            <input type="text" value={logDraft[valKey] || ''}
                              onChange={e => setLogDraft(p => ({ ...p, [valKey]: e.target.value }))}
                              placeholder={curType === 'owned' ? '시세 (예: 3억)' : '보증금 (예: 5천만)'}
                              className="w-full text-xs bg-transparent border-0 border-b border-teal-300 focus:border-teal-500 focus:outline-none py-0.5 text-gray-800 placeholder:text-gray-300" />
                          )}
                        </div>
                      </div>
                    )
                  })}

                  {/* 기타자산 — 자택/사업장 다음 */}
                  <div className="flex items-center gap-2 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-2">
                    <span className="w-20 shrink-0 text-[10px] text-teal-800 font-bold">기타자산</span>
                    <input
                      type="text"
                      value={logDraft['asset_other'] || ''}
                      onChange={e => setLogDraft(p => ({ ...p, asset_other: e.target.value }))}
                      placeholder="차량, 주식, 기타"
                      className="flex-1 text-xs bg-transparent border-0 border-b border-teal-300 focus:border-teal-500 focus:outline-none py-0.5 text-gray-800 placeholder:text-gray-300"
                    />
                  </div>

                  {/* 혁신요건 — 항상 인터랙티브 */}
                  <div className="flex items-start gap-2 bg-violet-50 border border-violet-200 rounded-lg px-2.5 py-2">
                    <span className="w-20 shrink-0 text-[10px] text-violet-800 font-bold pt-1">혁신요건</span>
                    <div className="flex-1">
                      <InnovationSelect
                        value={c.details?.innovation || ''}
                        onChange={v => onUpdate(c.id, { details: { innovation: v } })}
                      />
                    </div>
                  </div>

                  {/* 넓게 보기에서 적은 추가 항목(업종별 질문 등) — 좁게 봐도 여기서 확인 */}
                  {(() => { const secs = filledSections(logDraft); return secs.length ? (
                    <div className="order-3 rounded-lg border border-[#c9d0de] bg-[#f3f6fb] px-2.5 py-2 space-y-1.5">
                      <p className="text-[10px] font-bold text-[#0b2140]">넓게 보기에서 적은 추가 항목</p>
                      {secs.map(sec => (
                        <div key={sec.title}>
                          <p className="text-[10px] font-bold" style={{ color: sec.color }}>{sec.title}</p>
                          <p className="text-[11px] text-gray-700 leading-snug">{sec.fields.map(f => `${f.label} ${f.value}`).join(' · ')}</p>
                        </div>
                      ))}
                    </div>) : null })()}
                </div>
              ) : (
                /* ── 읽기 모드 ── */
                <div className="grid grid-cols-1 gap-1">
                  {buildLogFields(c).map(({ label, value }) => {
                    const isEmpty = !value || !String(value).trim()
                    const isKey = KEY_LABELS.has(label)
                    return (
                      <div key={label} className={`flex items-start gap-2 rounded-lg px-2.5 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ${(label === '특이사항' || label === '솔루션') ? 'order-2' : ''} ${
                        isKey ? 'bg-blue-50 border border-blue-200' : 'bg-white border border-gray-100'
                      }`}>
                        <span className={`w-20 shrink-0 text-[10px] font-bold pt-0.5 ${isKey ? 'text-blue-800' : 'text-blue-600'}`}>{label}</span>
                        <span className={`text-xs flex-1 break-words ${isEmpty ? 'text-gray-300 italic' : isKey ? 'text-gray-900 font-semibold' : 'text-gray-700 font-medium'}`}>
                          {isEmpty ? '—' : label === '연락처' ? formatPhone(String(value)) : String(value)}
                        </span>
                      </div>
                    )
                  })}

                  {/* 혁신요건 — 인터랙티브 */}
                  <div className="flex items-start gap-2 bg-violet-50 border border-violet-200 rounded-lg px-2.5 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <span className="w-20 shrink-0 text-[10px] text-violet-800 font-bold pt-1">혁신요건</span>
                    <div className="flex-1">
                      <InnovationSelect
                        value={c.details?.innovation || ''}
                        onChange={v => onUpdate(c.id, { details: { innovation: v } })}
                      />
                    </div>
                  </div>

                  {/* 넓게 보기에서 적은 추가 항목(업종별 질문 등) — 좁게 봐도 여기서 확인 */}
                  {(() => { const secs = filledSections({ ...(c.details || {}) }); return secs.length ? (
                    <div className="order-3 rounded-lg border border-[#c9d0de] bg-[#f3f6fb] px-2.5 py-2 space-y-1.5">
                      <p className="text-[10px] font-bold text-[#0b2140]">넓게 보기에서 적은 추가 항목</p>
                      {secs.map(sec => (
                        <div key={sec.title}>
                          <p className="text-[10px] font-bold" style={{ color: sec.color }}>{sec.title}</p>
                          <p className="text-[11px] text-gray-700 leading-snug">{sec.fields.map(f => `${f.label} ${f.value}`).join(' · ')}</p>
                        </div>
                      ))}
                    </div>) : null })()}
                </div>
              )}

              </div>{/* end scroll area */}
              {/* ── 하단 버튼 바: 자금팀 전송 전만 표시 ── */}
              {!isTransferred && (
                <div className="flex items-center justify-between pt-2 mt-1 border-t border-gray-100 shrink-0">
                  <button type="button" onClick={saveLogEdit} disabled={logSaving || !logEditMode}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                      logEditMode
                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                        : 'bg-gray-100 text-gray-300 cursor-not-allowed'
                    }`}>
                    {logSaving ? '저장중…' : '저장'}
                  </button>
                  {logEditMode && <span className="text-[10px] text-gray-400 mx-2 flex-1 truncate">{logAutoMsg || '1분마다 자동 저장됩니다'}</span>}
                  <button type="button"
                    onClick={() => { if (confirm('이 고객을 삭제하시겠습니까?')) { onDelete(c.id); onExpand(null) } }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-red-50 text-red-400 hover:bg-red-100 border border-red-100 transition-colors">
                    삭제
                  </button>
                </div>
              )}
            </div>

            {/* ── 가운데(넓게 보기): 해당 업종 체크 ── */}
            {wide && (
              <div className="p-4 md:h-full md:overflow-y-auto md:min-h-0 bg-white/50 lg:order-first">
                <p className="text-[10px] font-bold text-[#1B2A45] uppercase tracking-wide mb-2">업종별 체크</p>
                <IncallWideSide
                  readOnly={isTransferred}
                  get={k => (isTransferred ? wideBase : logDraft)[k] ?? ''}
                  set={(k, v) => setLogDraft(prev => ({ ...prev, [k]: v }))}
                />
              </div>
            )}

            {/* ── 우측: 인콜결과 또는 자금팀 현황 ── */}
            <div className="p-4 space-y-4 md:h-full md:overflow-y-auto md:min-h-0">
              {/* 담당자 (자동 - 읽기 전용) */}
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">
                  {isTransferred ? '자금팀 진행현황' : '인콜결과'}
                </p>
                <span className="text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full font-medium">
                  담당: {c.sales_user_name || c.details?.sales_user_name || userName}
                </span>
              </div>

              {/* ── 자금팀 전송 후: 진행현황 표시 (읽기전용) ── */}
              {isTransferred && (
                <div className="space-y-3">
                  {/* 현재 단계 */}
                  <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <label className="text-[10px] text-blue-700 mb-1.5 block font-bold">현재 진행단계</label>
                    {opsStatus?.stage ? (
                      <span className={`inline-block px-3 py-1 rounded-lg text-xs font-bold ${getOpsStageStyle(opsStatus.stage).bg}`}>
                        {getOpsStageStyle(opsStatus.stage).label}
                      </span>
                    ) : (
                      <span className="text-xs text-gray-400 italic">자금팀 업데이트 대기중</span>
                    )}
                  </div>

                  {/* 신청 기관 */}
                  {opsStatus?.institution && (
                    <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                      <label className="text-[10px] text-blue-700 mb-1 block font-bold">신청 기관</label>
                      <p className="text-xs font-semibold text-gray-800">{opsStatus.institution}</p>
                    </div>
                  )}

                  {/* 자금팀 메모 */}
                  {opsStatus?.memo && (
                    <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                      <label className="text-[10px] text-blue-700 mb-1 block font-bold">자금팀 메모</label>
                      <p className="text-xs text-gray-600 whitespace-pre-wrap leading-relaxed">{opsStatus.memo}</p>
                    </div>
                  )}

                  {/* 환불/종료 예정 안내 */}
                  {opsStatus?.stage && ['환불예정', '종료예정', '환불', '종료', '완료'].includes(opsStatus.stage) && (
                    <div className={`rounded-xl p-3 border text-xs font-semibold ${
                      ['환불', '환불예정'].includes(opsStatus.stage)
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : 'bg-orange-50 border-orange-200 text-orange-700'
                    }`}>
                      {opsStatus.stage === '환불예정' && '환불 진행 예정 — 대표 승인 대기중입니다'}
                      {opsStatus.stage === '환불'     && '환불 처리가 완료되었습니다'}
                      {opsStatus.stage === '종료예정' && '종료 예정 — 대표 승인 대기중입니다'}
                      {(opsStatus.stage === '종료' || opsStatus.stage === '완료') && '업무가 종료되었습니다'}
                    </div>
                  )}

                  {/* 아직 진행정보 없음 */}
                  {!opsStatus?.stage && (
                    <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 text-center">
                      <p className="text-xs text-amber-700 font-semibold">자금팀으로 전송 완료</p>
                      <p className="text-[10px] text-amber-500 mt-0.5">자금팀에서 진행사항을 업데이트하면 여기에 표시됩니다</p>
                    </div>
                  )}
                </div>
              )}

              {/* 자금팀 전송 전: 기존 인콜결과 섹션 */}
              {!isTransferred && (
                <>
              {/* 통화내용 / 메모 — 인콜결과 최상단 */}
                  <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <div className="flex items-center justify-between mb-1.5">
                      <p className="text-[10px] font-bold text-blue-700">통화내용 / 메모</p>
                      <span className="text-[9px] text-emerald-600">↔ 자금팀 전달메모와 연동</span>
                    </div>
                    <ResultMemoField
                      value={c.details?.result_memo || c.notes || c.memo || ''}
                      onChange={(val) => onUpdate(c.id, { details: { result_memo: val } })}
                    />
                  </div>

                  {/* 결정전 결과 */}
                  <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <label className="text-[10px] text-blue-700 mb-1.5 block font-bold">결정전 결과</label>
                    <BadgeDropdown
                      value={c.details?.call_result || ''}
                      options={CALL_RESULTS}
                      onChange={(val) => onUpdate(c.id, { details: { call_result: val } })}
                    />
                  </div>

                  {/* 클로징 결과 */}
                  <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <label className="text-[10px] text-blue-700 mb-1.5 block font-bold">클로징 결과</label>
                    <BadgeDropdown
                      value={c.details?.closing_result || ''}
                      options={CLOSING_RESULTS}
                      onChange={(val) => onUpdate(c.id, { details: { closing_result: val } })}
                    />
                  </div>

                  {/* ★ 계약 일자 (contracted 탭) */}
                  {tabType === 'contracted' && (
                    <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                      <label className="text-[10px] text-red-700 mb-1.5 block font-bold">
                        계약 일자 <span className="text-red-400 font-normal">(매출 월 기준 — 수정 가능)</span>
                      </label>
                      <input
                        type="date"
                        value={(c as any).details?.contract_date || ''}
                        onChange={e => onUpdate(c.id, { details: { contract_date: e.target.value } })}
                        className="w-full border border-red-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-red-400/50 text-gray-800 bg-white"
                      />
                      {!(c as any).details?.contract_date && (
                        <p className="text-[9px] text-red-500 mt-1 font-medium">계약일 미입력 — 반드시 입력해야 해당 월 매출에 반영됩니다</p>
                      )}
                    </div>
                  )}

                  {/* 직가DB 감도 — db010 탭 전용 */}
                  {tabType === 'db010' && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                      <label className="text-[10px] text-blue-700 mb-2 block font-bold">감도 설정</label>
                      <div className="flex gap-2">
                        {(['상', '중', '하'] as const).map(m => (
                          <button key={m} type="button"
                            onClick={() => onUpdate(c.id, { details: { sensitivity: c.details?.sensitivity === m ? '' : m } })}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${
                              c.details?.sensitivity === m
                                ? m === '상' ? 'bg-red-500 text-white border-red-500'
                                  : m === '중' ? 'bg-orange-400 text-white border-orange-400'
                                  : 'bg-gray-400 text-white border-gray-400'
                                : 'bg-white text-gray-400 border-gray-200 hover:border-gray-300'
                            }`}>
                            감도 {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 감성톡 감도 — emotional 탭 전용 */}
                  {tabType === 'emotional' && (
                    <div className="bg-pink-50 border border-pink-200 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                      <label className="text-[10px] text-pink-700 mb-2 block font-bold">감도 설정</label>
                      <div className="flex gap-2">
                        {(['상', '중', '하'] as const).map(m => (
                          <button key={m} type="button"
                            onClick={() => onUpdate(c.id, { details: { rejection_mood: c.details?.rejection_mood === m ? '' : m } })}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${
                              c.details?.rejection_mood === m
                                ? m === '상' ? 'bg-red-500 text-white border-red-500'
                                  : m === '중' ? 'bg-orange-400 text-white border-orange-400'
                                  : 'bg-gray-400 text-white border-gray-400'
                                : 'bg-white text-gray-400 border-gray-200 hover:border-gray-300'
                            }`}>
                            감도 {m}
                          </button>
                        ))}
                      </div>
                      {!c.details?.rejection_mood && (
                        <p className="text-[9px] text-pink-500 mt-1.5 font-medium">감도 미설정 — 그룹 분류를 위해 선택해주세요</p>
                      )}
                    </div>
                  )}

                  {/* 재통화 일정 */}
                  <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <label className="text-[10px] text-blue-700 mb-1.5 block font-bold">재통화 일정</label>
                    <div className="flex gap-2">
                      <input
                        type="date"
                        value={c.details?.follow_up_date || c.details?.callback_date || ''}
                        onChange={e => onUpdate(c.id, { details: { follow_up_date: e.target.value } })}
                        className="flex-1 min-w-0 border border-gray-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400/50 text-gray-800"
                      />
                      <input
                        type="time"
                        value={c.details?.follow_up_time || c.details?.callback_time || ''}
                        onChange={e => onUpdate(c.id, { details: { follow_up_time: e.target.value } })}
                        className="w-24 shrink-0 border border-gray-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400/50 text-gray-800"
                      />
                    </div>
                    {(() => {
                      const hist = (((c.details as any)?.activity_log || []) as any[]).filter(e => String(e.action).startsWith('재통화')).slice(-3).reverse()
                      const fd = (c.details as any)?.follow_up_date || (c.details as any)?.callback_date
                      const ft = (c.details as any)?.follow_up_time || (c.details as any)?.callback_time
                      // 기록이 없어도 설정된 일정이 있으면 한 줄은 항상 보여준다
                      const lines = hist.length > 0
                        ? hist.map(e => { const t = formatKST(e.at || ''); return `${t.date} ${t.time} · ${e.by} · ${e.action}${e.detail ? ' ' + e.detail : ''}` })
                        : (fd ? [`📌 ${fd}${ft ? ' ' + ft : ''} 재통화 예정`] : [])
                      return lines.length > 0 ? (
                        <div className="mt-1.5 space-y-0.5">
                          {lines.map((t, i) => <p key={i} className="text-[10px] font-semibold text-red-500 leading-snug">{t}</p>)}
                        </div>
                      ) : null
                    })()}
                    <p className="text-[9px] text-gray-400 mt-1.5 leading-snug">🔔 날짜와 시간을 모두 입력하면 설정한 시각 5분 전에 알림이 옵니다.</p>
                  </div>

                  {/* 미팅 일정 */}
                  <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <label className="text-[10px] text-violet-700 mb-1.5 block font-bold">미팅 일정</label>
                    <div className="flex gap-2 mb-2">
                      <input
                        type="date"
                        value={c.details?.meeting_date || ''}
                        onChange={e => onUpdate(c.id, { details: { meeting_date: e.target.value } })}
                        className="flex-1 min-w-0 border border-gray-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-violet-400/50 text-gray-800"
                      />
                      <input
                        type="time"
                        value={c.details?.meeting_time || ''}
                        onChange={e => onUpdate(c.id, { details: { meeting_time: e.target.value } })}
                        className="w-24 shrink-0 border border-gray-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-violet-400/50 text-gray-800"
                      />
                    </div>
                    <input
                      type="text"
                      value={c.details?.meeting_memo || ''}
                      onChange={e => onUpdate(c.id, { details: { meeting_memo: e.target.value } })}
                      placeholder="메모 (장소, 내용 등)"
                      className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-violet-400/50 text-gray-800"
                    />
                    <p className="text-[9px] text-gray-400 mt-1.5 leading-snug">🔔 미팅 하루 전 오전 9시에 알림이 옵니다. (예: 내일 미팅이면 오늘 오전 9시)</p>
                    {c.details?.meeting_date && (
                      <button type="button"
                        onClick={() => onUpdate(c.id, { details: { meeting_date: '', meeting_time: '', meeting_memo: '' } })}
                        className="text-[10px] text-red-400 hover:text-red-600 mt-1.5">미팅 일정 삭제</button>
                    )}
                  </div>

                  {/* A/S 요청 + 심사 요청 */}
                  <div className="flex flex-wrap items-center gap-2">
                    {c.details?.as_not_applicable ? (
                      <span className="inline-flex items-center gap-1 bg-gray-100 text-gray-600 border border-gray-200 px-3 py-1.5 rounded-full text-[11px] font-semibold">
                        A/S비해당 {c.details.as_not_applicable_date ? `(${c.details.as_not_applicable_date})` : ''}
                      </span>
                    ) : c.details?.as_approved ? (
                      <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-full text-[11px] font-semibold">
                        A/S완료 {c.details.as_approve_date ? `(${c.details.as_approve_date})` : ''}
                      </span>
                    ) : c.details?.as_requested ? (
                      <span className="inline-flex items-center gap-1 bg-orange-100 text-orange-700 border border-orange-200 px-3 py-1.5 rounded-full text-[11px] font-semibold">
                        A/S 요청됨 {c.details.as_request_date ? `(${c.details.as_request_date})` : ''}
                      </span>
                    ) : (
                      <button type="button"
                        onClick={() => onUpdate(c.id, { details: {
                          as_requested: true,
                          as_request_date: new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10),
                        }})}
                        className="inline-flex items-center gap-1 bg-orange-500 hover:bg-orange-600 text-white px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors"
                      >
                        A/S 요청
                      </button>
                    )}
                    {(tabType === 'lead' || tabType === 'db010') && (
                      inspectionStatus === 'pending' ? (
                        <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-700 border border-amber-200 px-3 py-1.5 rounded-full text-[11px] font-semibold">
                          심사요청 중
                        </span>
                      ) : inspectionStatus === 'approved' ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-full text-[11px] font-semibold">
                          심사완료
                        </span>
                      ) : inspectionStatus === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 bg-red-100 text-red-700 border border-red-200 px-3 py-1.5 rounded-full text-[11px] font-semibold">
                          심사 반려
                        </span>
                      ) : (
                        <button type="button" onClick={handleInspectionRequest}
                          className="inline-flex items-center gap-1 bg-violet-500 hover:bg-violet-600 text-white px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors"
                        >
                          심사 요청
                        </button>
                      )
                    )}
                  </div>

                  {/* 타임스탬프 — 타임라인이 길어져도 바로 열 수 있게 위쪽에 둔다 */}
                  <ActivityStamps entries={((c.details as any)?.activity_log || []) as StampEntry[]} />

                  {/* 타임라인 */}
                  <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <p className="text-[10px] font-bold text-blue-700 mb-2">타임라인</p>
                    <div className="flex gap-2 mb-1">
                      <input
                        type="text"
                        value={tlText}
                        onChange={e => { setTlText(e.target.value); setTlError('') }}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTimelineEntry() } }}
                        placeholder="기록 입력 후 Enter…"
                        className="flex-1 min-w-0 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400/50"
                      />
                      <button
                        type="button"
                        onClick={addTimelineEntry}
                        disabled={!tlText.trim() || tlSaving}
                        className="shrink-0 bg-[#1B2A45] hover:bg-[#243959] disabled:opacity-40 text-white px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors"
                      >
                        {tlSaving ? '저장중…' : '추가'}
                      </button>
                    </div>
                    {tlError && <p className="text-[10px] text-red-500 mb-2">{tlError}</p>}
                    {c.call_timeline && c.call_timeline.length > 0 ? (
                      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {(c.call_timeline as any[]).slice().reverse().map((entry: any, i: number) => {
                          const { date, time } = formatKST(entry.created_at || '')
                          const initials = entry.user ? entry.user.slice(-2) : '??'
                          return (
                            <div key={i} className="flex gap-2.5 group">
                              <div className="shrink-0 w-6 h-6 rounded-full bg-[#1B2A45] flex items-center justify-center mt-0.5">
                                <span className="text-[9px] font-bold text-white">{initials}</span>
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-baseline gap-1.5 flex-wrap">
                                  <span className="text-[10px] font-bold text-[#1B2A45]">{entry.user || '—'}</span>
                                  <span className="text-[9px] text-gray-300">·</span>
                                  <span className="text-[9px] font-mono text-gray-400">{date}</span>
                                  <span className="text-[9px] font-mono text-gray-400">{time}</span>
                                </div>
                                <p className="text-[11px] text-gray-600 whitespace-pre-wrap leading-relaxed mt-0.5">{entry.content}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => { if (confirm('이 기록을 삭제하시겠습니까?')) deleteTimelineEntry(i) }}
                                className="shrink-0 opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-400 transition-all text-xs px-1 py-0.5 rounded self-start mt-0.5"
                                title="삭제"
                              >✕</button>
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-gray-300 italic text-center py-3">기록 없음</p>
                    )}
                  </div>
                </>
              )}

              {isTransferred && <ActivityStamps entries={((c.details as any)?.activity_log || []) as StampEntry[]} />}

              {/* 계약 후: 본인이 계약 당시까지 남긴 기록만 (자금팀 진행 내용은 제외) */}
              {isTransferred && (() => {
                const d: any = c.details || {}
                const handover = String(d.handover_memo ?? d.result_memo ?? '').trim()
                const call = String(d.call_memo ?? '').trim()
                const tl: any[] = c.call_timeline || []
                if (!handover && !call && tl.length === 0) return null
                return (
                  <div className="bg-white border border-gray-100 rounded-lg px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-2.5">
                    <p className="text-[10px] font-bold text-blue-700">내가 남긴 기록 <span className="font-normal text-gray-400">(계약 당시까지 · 읽기 전용)</span></p>
                    {call && call !== handover && (
                      <div><p className="text-[9px] font-bold text-amber-700 mb-0.5">통화메모</p><p className="text-[11px] text-gray-600 whitespace-pre-wrap leading-relaxed">{call}</p></div>
                    )}
                    {handover && (
                      <div><p className="text-[9px] font-bold text-amber-700 mb-0.5">{call && call !== handover ? '자금팀 전달내용' : '통화메모 · 자금팀 전달내용'}</p><p className="text-[11px] text-gray-600 whitespace-pre-wrap leading-relaxed">{handover}</p></div>
                    )}
                    {tl.length > 0 && (
                      <div>
                        <p className="text-[9px] font-bold text-amber-700 mb-1">타임라인</p>
                        <div className="space-y-1.5">
                          {tl.slice().reverse().map((entry: any, i: number) => {
                            const { date, time } = formatKST(entry.created_at || '')
                            return (
                              <div key={i} className="text-[11px] text-gray-600">
                                <span className="font-mono text-[9px] text-gray-400 mr-1.5">{date} {time}</span>
                                <span className="whitespace-pre-wrap">{entry.content}</span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })()}
            </div>
          </div>
          </div>{/* fixed panel */}
        </>
      )}
    </>
  )
}

// ── Main InCallTableView ───────────────────────────────────────────────
export default function InCallTableView({
  customers,
  allCustomers = [],
  opsContracts = [],
  opsStatusMap = {},
  tabType,
  salesUsers,
  opsUsers,
  userName,
  onUpdate,
  onStatusChange,
  onDelete,
  onTransferToOps,
  onCeoTransfer,
  onMarkDirect,
  showOwner = false,
  groupBy = 'date',
  scrollToId,
}: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // scrollToId가 바뀌면 해당 카드로 스크롤 + 펼치기
  const targetId = typeof scrollToId === 'object' ? scrollToId?.id : scrollToId
  useEffect(() => {
    if (!targetId) return
    setExpandedId(targetId)
    // 렌더링 후 스크롤
    const timer = setTimeout(() => {
      const el = document.getElementById(`ccard-${targetId}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        // 노란 highlight 효과
        el.classList.add('ring-2', 'ring-[#C5A258]', 'ring-offset-1')
        setTimeout(() => el.classList.remove('ring-2', 'ring-[#C5A258]', 'ring-offset-1'), 2500)
      }
    }, 150)
    return () => clearTimeout(timer)
  }, [scrollToId])  // scrollToId 객체 자체를 의존: nonce가 바뀌면 항상 재발동

  const isMoodGroup = (tabType === 'emotional' && groupBy === 'mood') || (tabType === 'db010' && groupBy === 'mood')

  // 넘겨받은 DB: 담당자가 나로 바뀐 날짜별로 묶는다 (최근 넘겨받은 순)
  const recvDate = (c: Customer) => {
    const h: any[] = ((c as any).details?.transfer_history || []).filter((e: any) => e.to === userName)
    return h.length ? String(h[h.length - 1].at || '').slice(0, 10) || '__none__' : '__none__'
  }
  const groups = groupBy === 'received'
    ? Object.entries(customers.reduce((m: Record<string, Customer[]>, c) => { (m[recvDate(c)] ||= []).push(c); return m }, {}))
        .sort(([a], [b]) => b.localeCompare(a)).map(([date, items]) => ({ date, items }))
    : (tabType === 'emotional' && groupBy === 'mood')
    ? (['상', '중', '하', ''] as const).map(mood => ({
        date: mood || '__none__',
        items: customers.filter(c => (c.details?.rejection_mood || '') === mood),
      })).filter(g => g.items.length > 0)
    : (tabType === 'db010' && groupBy === 'mood')
    ? (['상', '중', '하', ''] as const).map(mood => ({
        date: mood || '__none__',
        items: customers.filter(c => (c.details?.sensitivity || '') === mood),
      })).filter(g => g.items.length > 0)
    : groupByDate(customers, tabType === 'contracted')

  if (customers.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-16 text-center text-gray-400 text-sm shadow-sm">
        데이터가 없습니다
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {groups.map(({ date, items }) => {
        const display = isMoodGroup
          ? date === '__none__' ? '감도 미설정'
            : date === '상' ? '감도 상'
            : date === '중' ? '감도 중'
            : '감도 하'
          : date === '__none__'
          ? '날짜 미정'
          : `${date.slice(0, 7).replace('-', '년 ')}월  ${date.slice(8, 10)}일${groupBy === 'received' ? ' 넘겨받음' : ''}`

        return (
          <div key={date}>
            {/* 그룹 헤더 */}
            <div className="flex items-center gap-2 px-1 mb-2">
              <span className="text-[10px] font-bold text-[#1B2A45]/60 tracking-wide">{display}</span>
              <span className="text-[10px] text-gray-400">{items.length}건</span>
              <div className="flex-1 h-px bg-gray-200" />
            </div>

            {/* 8열 카드 그리드 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
              {items.map(c => {
                const ownerName = c.sales_user_name || c.details?.sales_user_name || userName
                const cumBase = calcMonthlyRevenue(allCustomers, ownerName)
                const opsContract = opsContracts?.find(ct => ct.customer_id === c.id)
                const opsUserName = opsContract?.ops_user_name
                return (
                  <div key={c.id} id={`ccard-${c.id}`} className="rounded-xl transition-all duration-300">
                    <CustomerCard
                      customer={c}
                      salesUsers={salesUsers}
                      opsUsers={opsUsers}
                      userName={userName}
                      tabType={tabType}
                      showOwner={showOwner}
                      opsUserName={opsUserName}
                      opsStatus={opsStatusMap[c.id]}
                      cumulativeBase={cumBase}
                      expandedId={expandedId}
                      onExpand={setExpandedId}
                      onUpdate={onUpdate}
                      onStatusChange={onStatusChange}
                      onDelete={onDelete}
                      onTransferToOps={onTransferToOps}
                      onCeoTransfer={onCeoTransfer}
                      onMarkDirect={onMarkDirect}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
