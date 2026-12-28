'use client'

import { mergeAnalyses } from '@/lib/digReview'
import { useState, useEffect, useRef, useCallback, Fragment } from 'react'
import { useHistoryState } from '@/lib/navHistory'
import Planner from '@/components/shared/Planner'
import Image from 'next/image'
import Link from 'next/link'
import { signOut } from 'next-auth/react'
import { bizDays } from '@/lib/digStats'
import MyProfileTab from '@/components/MyProfileTab'
import { isRelaxedDig } from '@/lib/digReview'

interface Props {
  userId: string
  userName: string
  username: string
}

type Tab = 'dig' | 'schedule' | 'profile'

const DAILY_GOAL        = 8
const BONUS_PER_EXTRA   = 10000
const MAX_RECS          = 5

// 직원이 누르는 체크는 법정 고지 6가지만 (서비스 설명보다 먼저). 니즈·정보·마무리 등은 녹취 AI 심사가 확인한다 (2026-11-30)
const CHECKLIST_ITEMS = [
  { key: 'ad_disclosed',        label: '① 광고 안내 고지',   desc: '✅ 첫 마디에 "광고"라는 단어를 말한다 ("안내 전화"·"홍보차"는 인정 안 됨)', legal: true },
  { key: 'identity_disclosed',  label: '② 회사명 고지',      desc: '✅ "헌드레드컨설팅이라는 경영자문회사입니다"', legal: true },
  { key: 'address_disclosed',   label: '③ 소재지 고지',      desc: '✅ "서울 구로 디지털로에 있는" — 주소를 말한다', legal: true },
  { key: 'source_disclosed',    label: '④ 연락처 출처 고지', desc: '✅ "네이버에 공개된 사업장 정보를 보고" — "인터넷에서"는 인정 안 됨', legal: true },
  { key: 'optout_disclosed',    label: '⑤ 수신거부 안내',    desc: '✅ "원치 않으시면 지금 말씀만 주셔도 바로 수신거부 처리해 드립니다"', legal: true },
  { key: 'free_disclosed',      label: '⑥ 비용 없음 안내',   desc: '✅ "따로 비용 드는 건 전혀 없습니다" — 여기까지 마친 뒤에 설명 시작', legal: true },

]

// 완화 기준(010 통화) 직원이 누르는 체크 — 회사명·출처·목적 (2026-12-07)
const RELAXED_ITEMS = [
  { key: 'identity_disclosed', label: '① 회사명 고지',      desc: '✅ "헌드레드컨설팅이라는 경영자문회사입니다"', legal: true },
  { key: 'source_disclosed',   label: '② 연락처 출처 고지', desc: '✅ "네이버에 공개된 사업장 정보를 보고"', legal: true },
  { key: 'purpose_disclosed',  label: '③ 통화 목적 고지',   desc: '✅ "정책자금·인증 안내드리려고 연락드렸습니다"', legal: true },
]
const RELAXED_STEP1 = {
  label: 'STEP 1 — 도입부 (회사명·출처·목적)', color: 'blue' as const,
  content: [
    { bold: true,  text: '"대표님 안녕하세요, 헌드레드컨설팅이라는 경영자문회사 OOO입니다."' },
    { bold: true,  text: '"네이버에 공개된 사업장 정보를 보고 연락드렸습니다."' },
    { bold: true,  text: '"사업자분들이 받을 수 있는 정책자금·인증 혜택 쪽을 안내드리려고 하는데, 1분만 괜찮으실까요?"' },
    { bold: false, text: '(괜찮다고 하면) "혹시 지금 정책자금 알아보신 적 있으시거나 사용하고 계신 게 있으세요?"' },
    { bold: false, text: '(거절하면) "네, 알겠습니다. 좋은 하루 보내세요." → 바로 끊습니다.' },
  ],
}
const relaxedSections = (list: typeof SCRIPT_SECTIONS): typeof SCRIPT_SECTIONS => list.map((sec: any) =>
  sec.label.startsWith('STEP 1') ? RELAXED_STEP1 : !sec.content ? sec : {
    ...sec,
    content: sec.content
      .filter((l: any) => !l.text.includes('"광고"를 다른 말로'))
      .map((l: any) => l.text.startsWith('· 첫 안내(') ? { ...l, text: '· 첫 안내(회사명·출처·통화 목적)가 빠짐' } : l),
  })

interface Prospect {
  id: string
  company: string
  ceo_name: string
  phone_010: string
  business_age: string
  annual_revenue: string
  industry: string
  has_delinquency: boolean
  credit_score: string
  required_fund: string
  checklist: Record<string, boolean>
  memo: string
  recording_url: string
  recording_filename: string
  recording_analysis: any
  status: 'pending' | 'approved' | 'rejected' | 'assigned' | 'canceled'
  phone?: string
  preferred_call_time?: string
  ceo_comment: string
  assigned_to_name: string
  created_at: string
  call_date: string
}

// status: working=파일 올리는 중 · done=올라감(제출 가능, AI 분석은 따로 진행·실패해도 접수 때 서버가 다시 분석) · fail=업로드 실패
interface RecItem { id: string; file: File; url: string; analysis: any; status: 'working' | 'done' | 'fail'; ai?: 'run' | 'done' | 'miss' }

interface Draft {
  id: string; kind: 'save' | 'callback'; note: string
  form: Record<string, string>; checklist: Record<string, boolean>
  urgent: boolean; phoneSearch: string; updatedAt: string
}

const EMPTY_FORM = {
  company: '', ceo_name: '', phone: '', phone_010: '',
  business_age: '', annual_revenue: '', industry: '',
  delinquency_detail: '', credit_score: '', required_fund: '',
  preferred_call_time: '',
  // 연체·체납: '' 미선택 / none 없음 / yes 있음 — 있으면 말소 가능 여부(delinquency_clearable: yes|no) 확인 필수
  delinquency_status: '', delinquency_clearable: '',
}
const EMPTY_CHECKLIST: Record<string, boolean> = Object.fromEntries(CHECKLIST_ITEMS.map(i => [i.key, false]))

const SCRIPT_SECTIONS = [
  {
    label: '⭐ 심사 기준 — 승인 · 반려 · 부결', color: 'cancel' as const,
    content: [
      { bold: true,  text: '⛔ 부결 (다시 접수 불가)' },
      { bold: false, text: '· 제외업종: 유흥·단란주점, 무대에 나가 춤추는 업소, 도박·사행성, 마사지, 부동산 임대, 금융·보험' },
      { bold: false, text: '· 거절했는데 2번 이상 다시 권유 (광고인 줄 알고 끊으려는 분을 다시 붙잡는 것도 포함) · 끝까지 거절한 분 접수' },
      { bold: false, text: '· 문자·카톡 발송, 수신거부 요청 무시, 반말·언쟁' },
      { bold: true,  text: '↩ 반려 (보완하면 인정)' },
      { bold: false, text: '· 첫 안내(광고·회사명·소재지·출처·수신거부·비용 없음)가 빠졌거나 설명보다 늦음' },
      { bold: false, text: '· 고객 입에서 "필요하다·궁금하다·알아보고 싶다"는 말이 없음' },
      { bold: false, text: '· 니즈 확인·기본정보 3가지·통화 희망시간·마무리·010 중 빠진 것' },
      { bold: false, text: '· 술집·라운지·라이브카페는 영업 형태를 확인하지 않은 것' },
      { bold: true,  text: '✅ 승인: 위에 해당하는 것이 없을 때' },
    ],
  },
  {
    label: 'STEP 1 — 도입부 (고지 6가지를 설명보다 먼저)', color: 'blue' as const,
    content: [
      { bold: true,  text: '"대표님 안녕하세요, 광고 안내 하나 드리려고 연락드렸는데요."' },
      { bold: true,  text: '"저희는 서울 구로 디지털로에 있는 헌드레드컨설팅이라는 경영자문회사 OOO입니다."' },
      { bold: true,  text: '"대표님 연락처는 네이버에 공개된 사업장 정보를 보고 연락드렸습니다."' },
      { bold: true,  text: '"앞으로 이런 안내 원치 않으시면 지금 말씀만 주셔도 바로 수신거부 처리해 드리고, 따로 비용 드는 건 전혀 없으신데요,"' },
      { bold: true,  text: '"다만 사업자분들이 받을 수 있는 자금이나 인증 혜택 쪽을 많이 놓치고 계셔서, 1분 정도만 안내드려 보려 하는데 괜찮으실까요?"' },
      { bold: false, text: '(괜찮다고 하면) "혹시 지금 정책자금 알아보신 적 있으시거나 사용하고 계신 게 있으세요?"' },
      { bold: false, text: '(거절하면) "네, 알겠습니다. 좋은 하루 보내세요." → 바로 끊습니다.' },
    ],
  },
  {
    label: 'STEP 2 — 니즈 확인 & 정보 수집', color: 'green' as const,
    content: [
      { bold: false, text: '▶ 쓰고 있다고 할 때: "기관마다 추가로 가능한 게 다를 수 있어서요, 지금 상황을 몇 가지만 여쭤봐도 될까요?"' },
      { bold: false, text: '▶ 없다·모른다: "사업하시면서 자금이 필요하신 때가 있으실까요? 대환이나 새 자금 중에 생각하시는 게 있으세요?"' },
      { bold: true,  text: '정보 수집 순서: 업력 → 연매출 → 연체·체납 → 업종 → 필요자금 → 신용점수' },
      { bold: false, text: '"사업 시작하신 지 얼마나 되셨어요?" / "연매출은 대략 어느 정도세요?" / "세금 체납이나 연체는 없으시죠?" / "업종이 OOO 맞나요?" / "필요하신 자금은 얼마 정도세요?" / "신용점수는 대략 몇 점이세요?"' },
      { bold: true,  text: '▶ 니즈가 불분명하면 확인: "지금 대출을 낮은 금리로 갈아타실 목적이 있으세요?" "캐피탈이나 카드론을 쓰고 계세요?"' },
      { bold: true,  text: '→ 확인해도 고객이 필요하다고 하지 않으면 접수하지 않습니다.' },
    ],
  },
  {
    label: 'STEP 3 — 상담 연결 동의 + 번호 + 통화시간', color: 'purple' as const,
    content: [
      { bold: false, text: '"말씀 감사드려요. 어떤 기관에서 어떤 상품을 검토해 볼 수 있는지 컨설팅 매니저가 자세히 상담드립니다. 들어보시고 결정하시면 됩니다."' },
      { bold: false, text: '(비용을 물을 때) "상담은 비용이 없고, 진행하시게 되면 그때 업종·상황에 맞춰 안내드립니다."' },
      { bold: true,  text: '(금리를 물을 때) "보통 2%대에서 5%대까지이고, 정확한 금리는 상담에서 확인해 드립니다." ← 5%까지 함께 말합니다' },
      { bold: true,  text: '"내일 전문 컨설턴트가 연락드려도 괜찮으실까요?" ← 분명한 "네"가 있어야 접수' },
      { bold: true,  text: '"받아보실 번호가 010에 몇 번이실까요?" / "통화 편하신 시간대가 언제쯤이실까요?"' },
      { bold: true,  text: '"대표님 성함이 어떻게 되실까요? 네, 알겠습니다. 좋은 하루 보내세요."' },
      { bold: false, text: '※ 문자·카카오톡으로 자료를 보내지 않습니다. 후속 연락은 확보한 시간대에 전화로만 합니다.' },
    ],
  },
  {
    label: '거절 · 질문 대응', color: 'red' as const,
    rows: [
      { q: '관심 없어요 / 필요 없어요', a: '"네, 알겠습니다. 좋은 하루 보내세요." → 바로 종료. 설득하지 않습니다.' },
      { q: '신청한 적 없는데요 / 싫어요', a: '"네, 실례했습니다." → 바로 종료. 접수하지 않습니다.' },
      { q: '전화하지 마세요',            a: '"네, 바로 수신거부 처리하겠습니다." → 종료 후 당일 수신거부 목록에 기록. 다시 걸지 않습니다.' },
      { q: '바빠요',                     a: '"네, 편하신 시간이 있으시면 그때 전화드려도 될까요?" → 시간을 말하지 않으면 종료.' },
      { q: '문자 남겨주세요',            a: '"문자는 보내드리지 않고 있습니다. 편하신 시간에 전화드려도 될까요?" → 아니라고 하면 종료.' },
      { q: '어디라고요? / 사기 같아요',  a: '"서울 구로 디지털로에 있는 헌드레드컨설팅이라는 경영자문회사이고, 정부기관은 아닙니다."' },
      { q: '비용이 드나요',              a: '"상담은 비용이 없습니다. 진행하시게 될 때 비용은 상담에서 먼저 안내드립니다."' },
      { q: '모르는 질문',                a: '"그 부분은 상담 담당자가 정확히 설명드리겠습니다."' },
    ],
  },
  {
    label: '🚫 접수하지 않는 경우', color: 'cancel' as const,
    content: [
      { bold: true,  text: '① "관심 없다 / 필요 없다 / 안 한다 / 신청 안 했다 / 싫다"는 말이 나온 경우' },
      { bold: true,  text: '② 정책자금이 필요하지 않다고 판단되는 경우' },
      { bold: true,  text: '③ 단순 호기심 — 대환·캐피탈 여부를 확인해도 고객이 필요하다고 하지 않는 경우' },
      { bold: true,  text: '④ 상담 연락을 받겠다는 대답 없이 번호만 받은 경우' },
      { bold: true,  text: '⑤ 제외업종 (유흥·단란주점, 춤추는 업소, 도박·사행성, 마사지, 부동산 임대, 금융·보험)' },
    ],
  },
  {
    label: '⚠ 절대 하면 안 되는 행동 (부결 + 과태료 위험)', color: 'warning' as const,
    content: [
      { bold: true,  text: '❌ 거절한 사람에게 계속 말하기 · 거절한 번호에 다시 걸기' },
      { bold: true,  text: '❌ "광고"를 다른 말로 바꾸기 · 고지를 설명 뒤로 미루기' },
      { bold: true,  text: '❌ 지원금을 공짜로 준다는 식의 말 · 반말 · 고객과 언쟁' },
      { bold: true,  text: '❌ 본인을 정부·공공기관 직원처럼 말하기 · 첫 안내 전에 "나라에서 해 드린다"부터 말하기' },
      { bold: true,  text: '❌ 문자·카카오톡 전송 · 벨만 울리고 끊기 · 밤 9시 이후 발신 (운영시간 평일 09:30~19:00)' },
    ],
  },
]

const SCRIPT_COLOR: Record<string, { header: string; border: string }> = {
  blue:    { header: 'bg-blue-50 text-blue-800',       border: 'border-blue-200' },
  red:     { header: 'bg-red-50 text-red-800',          border: 'border-red-200' },
  green:   { header: 'bg-emerald-50 text-emerald-800',  border: 'border-emerald-200' },
  purple:  { header: 'bg-purple-50 text-purple-800',    border: 'border-purple-200' },
  cancel:  { header: 'bg-red-100 text-red-900',         border: 'border-red-400' },
  warning: { header: 'bg-orange-50 text-orange-800',    border: 'border-orange-300' },
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const localDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
// 내일이 주말이면 월요일 (주말에는 영업팀 배정·통화가 없다)
const tomorrowDate = () => { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return localDate(d) }
const tomorrowLabel = () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.getDay() === 0 || d.getDay() === 6 ? '월요일' : '내일' }
const nowLocalMin = () => { const d = new Date(); return `${localDate(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}` }
const callTimeInPast = (v: string) => { const t = new Date(v).getTime(); return !isNaN(t) && t < Date.now() }

export default function DigDashboard({ userId, userName, username }: Props) {
  const relaxed = isRelaxedDig(userId)
  const checkItems = relaxed ? RELAXED_ITEMS : CHECKLIST_ITEMS
  const [activeTab, setActiveTab]   = useHistoryState<Tab>('t', 'dig', ['dig','schedule','profile'])
  const [menuOpen, setMenuOpen]     = useState(false)
  const [prospects, setProspects]   = useState<Prospect[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading]   = useState(false)
  const [toast, setToast]           = useState<{ msg: string; type: 'success' | 'error' } | null>(null)
  const [showRecordingModal, setShowRecordingModal] = useState(false)
  const [openScriptIdx, setOpenScriptIdx]           = useState<number | null>(null)
  // 통화가 2~3번 나뉜 경우를 위해 녹취는 여러 개 첨부
  const [recs, setRecs] = useState<RecItem[]>([])
  const analyzing = recs.some(r => r.status === 'working')
  const [urgentAssign, setUrgentAssign] = useState(false)
  const [callTomorrow, setCallTomorrow] = useState(false)

  // 저장함 (저장하기 / 나중에 통화로 저장)
  const [drafts, setDrafts]               = useState<Draft[]>([])
  const [activeDraft, setActiveDraft]     = useState<Draft | null>(null)
  const [draftModal, setDraftModal]       = useState<'save' | 'callback' | null>(null)
  const [draftNote, setDraftNote]         = useState('')
  const [draftSaving, setDraftSaving]     = useState(false)
  const [draftQuery, setDraftQuery]       = useState('')
  const [draftFilter, setDraftFilter]     = useState<'all' | 'save' | 'callback'>('all')
  const fileRef = useRef<HTMLInputElement>(null)

  const [resubmitProspect, setResubmitProspect] = useState<Prospect | null>(null)
  const [resubmitFile, setResubmitFile]         = useState<File | null>(null)
  const [resubmitAnalysis, setResubmitAnalysis] = useState<any>(null)
  const [resubmitAnalyzing, setResubmitAnalyzing] = useState(false)
  const [resubmitting, setResubmitting]         = useState(false)
  const resubmitFileRef = useRef<HTMLInputElement>(null)

  const [phoneSearch, setPhoneSearch]       = useState('')
  const [phoneResults, setPhoneResults]     = useState<any[] | null>(null)
  const [phoneSearching, setPhoneSearching] = useState(false)
  const [phoneVerified, setPhoneVerified]   = useState(false)

  // 직원정보 탭 비밀번호 게이트
  const [profileUnlocked, setProfileUnlocked] = useState(false)
  const [showPwGate, setShowPwGate]           = useState(false)
  const [pwGateInput, setPwGateInput]         = useState('')
  const [pwGateError, setPwGateError]         = useState('')
  const [pwGateLoading, setPwGateLoading]     = useState(false)

  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [checklist, setChecklist] = useState<Record<string, boolean>>({ ...EMPTY_CHECKLIST })

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3500)
  }

  const loadProspects = useCallback(async () => {
    try {
      const res  = await fetch('/api/dig-prospects?include_canceled=1')
      const data = await res.json()
      setProspects(data.prospects || [])
    } catch {}
  }, [])

  const loadDrafts = useCallback(async () => {
    try {
      const res = await fetch('/api/dig-drafts')
      const data = await res.json()
      setDrafts(data.drafts || [])
    } catch {}
  }, [])

  useEffect(() => { loadProspects(); loadDrafts() }, [loadProspects, loadDrafts])

  // 저장함에 담기 (이미 불러온 저장건이면 같은 건을 덮어씀)
  async function saveDraft(kind: 'save' | 'callback') {
    if (!form.phone_010.trim() && !phoneSearch.trim() && !form.company.trim() && !form.ceo_name.trim()) {
      showToast('번호·업체명·대표 성함 중 하나는 입력해야 저장할 수 있습니다', 'error'); return
    }
    setDraftSaving(true)
    try {
      const res = await fetch('/api/dig-drafts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: activeDraft?.id, kind, note: draftNote, form, checklist, urgent: urgentAssign, phoneSearch }),
      })
      const data = await res.json()
      if (!res.ok) { showToast(data.error || '저장 실패', 'error'); setDraftSaving(false); return }
      showToast(kind === 'callback' ? '📞 나중에 통화 건으로 저장했습니다' : '💾 저장했습니다')
      setDraftModal(null); setDraftNote('')
      resetForm()
      loadDrafts()
    } catch { showToast('저장 중 오류', 'error') }
    setDraftSaving(false)
  }

  function openDraft(d: Draft) {
    setForm({ ...EMPTY_FORM, ...d.form })
    setChecklist({ ...EMPTY_CHECKLIST, ...d.checklist })
    setUrgentAssign(d.urgent)
    setPhoneSearch(d.phoneSearch || d.form.phone_010 || '')
    setPhoneResults(null)
    setPhoneVerified(!!d.form.phone_010)
    setActiveDraft(d)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function removeDraft(id: string) {
    await fetch(`/api/dig-drafts?id=${id}`, { method: 'DELETE' })
    if (activeDraft?.id === id) setActiveDraft(null)
    loadDrafts()
  }

  // 지난 접수 건 다시 읽어보기 (현황 박스·더보기 팝업에서 업체명 클릭)
  const [viewing, setViewing] = useState<Prospect | null>(null)
  const [listModal, setListModal] = useState<{ title: string; items: Prospect[]; dateKind: 'call' | 'cancel' } | null>(null)
  const [mQuery, setMQuery] = useState('')
  const [mDate, setMDate] = useState('')

  function loadProspect(p: Prospect) {
    setForm({
      ...EMPTY_FORM,
      company: p.company || '', ceo_name: p.ceo_name || '', phone: p.phone || '', phone_010: p.phone_010 || '',
      business_age: p.business_age || '', annual_revenue: p.annual_revenue || '', industry: p.industry || '',
      delinquency_detail: p.has_delinquency ? (p.memo || '').replace(/\s*\(말소 가능\)$/, '') : '',
      delinquency_status: p.has_delinquency ? 'yes' : 'none', delinquency_clearable: p.has_delinquency ? 'yes' : '',
      credit_score: p.credit_score || '', required_fund: p.required_fund || '',
      preferred_call_time: p.preferred_call_time || '',
    })
    setChecklist({ ...EMPTY_CHECKLIST, ...(p.checklist || {}) })
    setActiveDraft(null)
    setPhoneSearch(p.phone_010 || '')
    setPhoneResults(null)
    setPhoneVerified(false)
    setViewing(p)
    setListModal(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openListModal(title: string, items: Prospect[], dateKind: 'call' | 'cancel') {
    setMQuery(''); setMDate('')
    setListModal({ title, items, dateKind })
  }

  function resetForm() {
    setViewing(null)
    setForm({ ...EMPTY_FORM })
    setChecklist({ ...EMPTY_CHECKLIST })
    setUrgentAssign(false)
    setCallTomorrow(false)
    setActiveDraft(null)
    setPhoneSearch(''); setPhoneResults(null); setPhoneVerified(false)
  }

  const today        = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  const currentMonth = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7)
  const dateLabel    = new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })

  // 저장함: 최근 순 · 종류 필터 · 검색 (날짜는 한국시간 기준)
  const ymd = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  const dq = draftQuery.trim().replace(/[-\s]/g, '').toLowerCase()
  const shownDrafts = [...drafts]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter(d => draftFilter === 'all' || d.kind === draftFilter)
    .filter(d => !dq || [d.form.company, d.form.ceo_name, d.form.phone_010, d.phoneSearch, d.note].join(' ').replace(/[-\s]/g, '').toLowerCase().includes(dq))

  const pendingList   = prospects.filter(p => p.status === 'pending')
  const approvedList  = prospects.filter(p => p.status === 'approved' || p.status === 'assigned')
  const isDead        = (p: Prospect) => p.recording_analysis?.review?.result === 'reject'
  const rejectedList  = prospects.filter(p => p.status === 'rejected' && !isDead(p))   // 반려: 고치면 인정
  const deadList      = prospects.filter(p => p.status === 'rejected' && isDead(p))    // 부결: 다시 접수 불가
  const canceledList  = prospects.filter(p => p.status === 'canceled')
  const kstDay = (iso?: string) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10) : '')
  const cancelDay = (p: Prospect) => kstDay(p.recording_analysis?.canceled_at)
  const isToday = (p: Prospect) => p.call_date === today
  const isMonth = (p: Prospect) => !!p.call_date?.startsWith(currentMonth)
  const todayApproved = prospects.filter(p => p.call_date === today && (p.status === 'approved' || p.status === 'assigned')).length
  const monthApproved = prospects.filter(p => p.call_date?.startsWith(currentMonth) && (p.status === 'approved' || p.status === 'assigned')).length
  // 이번 달 목표 = 영업일 × 일 8건 (예: 11월 영업일 21일 → 168건). 초과분부터 1건당 1만원 추가지급 (하루 기준이 아니라 한 달 기준)
  const monthBizDays  = bizDays(currentMonth).total
  const MONTHLY_GOAL  = monthBizDays * DAILY_GOAL
  const bonusCount    = Math.max(0, monthApproved - MONTHLY_GOAL)
  const bonusAmount   = bonusCount * BONUS_PER_EXTRA
  const checkDoneCount   = checkItems.filter(i => checklist[i.key]).length
  const checklistAllDone = checkDoneCount === checkItems.length

  function handleTabClick(key: Tab) {
    if (key === 'profile' && !profileUnlocked) {
      setPwGateInput('')
      setPwGateError('')
      setShowPwGate(true)
      return
    }
    setActiveTab(key)
  }

  async function verifyPwGate() {
    if (!pwGateInput) { setPwGateError('비밀번호를 입력하세요'); return }
    setPwGateLoading(true)
    setPwGateError('')
    try {
      const res  = await fetch('/api/verify-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwGateInput }),
      })
      if (res.ok) {
        setProfileUnlocked(true)
        setShowPwGate(false)
        setActiveTab('profile')
      } else {
        const d = await res.json()
        setPwGateError(d.error || '비밀번호가 틀렸습니다')
      }
    } catch { setPwGateError('서버 오류가 발생했습니다') }
    setPwGateLoading(false)
  }

  async function doPhoneSearch() {
    const clean = phoneSearch.replace(/[^0-9]/g, '')
    if (clean.length < 9) { showToast('번호를 9자리 이상 입력하세요', 'error'); return }
    setPhoneSearching(true)
    setPhoneResults(null)
    setPhoneVerified(false)
    try {
      const res  = await fetch(`/api/phone-search?phone=${clean}`)
      const data = await res.json()
      const results = data.results || []
      setPhoneResults(results)
      if (results.length === 0) {
        // 중복 없음 → 폼 010번호 자동 입력 + 활성화
        setPhoneVerified(true)
        const formatted = clean.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1-$2-$3')
        setForm(p => ({ ...p, phone_010: formatted || clean }))
      }
    } catch { showToast('검색 중 오류', 'error') }
    setPhoneSearching(false)
  }

  // AI 분석 (니즈·리포트) — 서버가 여러 AI 모델을 갈아타며 시도한다. 화면은 최대 2번, 한 번에 100초까지만 기다린다 (무한 대기 방지)
  async function analyzeWithRetry(fileUrl: string, filename: string): Promise<any | null> {
    for (let t = 0; t < 2; t++) {
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), 100_000)
      try {
        const res = await fetch('/api/analyze-recording', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileUrl, filename }), signal: ctl.signal,
        })
        const data = await res.json()
        if (data.analysis && !data.analysis.parse_error && data.analysis.checklist) return data.analysis
      } catch {} finally { clearTimeout(timer) }
      if (t === 0) await new Promise(r => setTimeout(r, 1500))
    }
    return null
  }
  const analysisJobs = useRef<Record<string, Promise<void>>>({})
  const recsRef = useRef<RecItem[]>([])
  recsRef.current = recs

  // 올라간 녹취의 AI 분석을 따로 돌린다 — 제출은 기다리지 않아도 된다
  function runAnalysis(id: string, url: string, name: string) {
    setRecs(prev => prev.map(x => (x.id === id ? { ...x, ai: 'run' } : x)))
    const job = (async () => {
      const analysis = await analyzeWithRetry(url, name)
      setRecs(prev => prev.map(x => (x.id === id ? (analysis ? { ...x, analysis, ai: 'done' } : { ...x, ai: 'miss' }) : x)))
    })()
    analysisJobs.current[id] = job
  }

  function retryAnalysis(id: string) {
    const r = recs.find(x => x.id === id)
    if (!r || !r.url) return
    runAnalysis(id, r.url, r.file.name)
  }

  // 녹취 여러 개 한 번에: 하나씩 순서대로 올리고 분석한다
  async function processRecordingFiles(files: File[]) {
    const room = MAX_RECS - recs.length
    if (room <= 0) { showToast(`녹취는 최대 ${MAX_RECS}개까지 첨부할 수 있습니다`, 'error'); return }
    if (files.length > room) showToast(`최대 ${MAX_RECS}개까지만 첨부됩니다 — 앞의 ${room}개만 올립니다`, 'error')
    const items: RecItem[] = []
    for (const file of files.slice(0, room)) {
      if (file.size > 50 * 1024 * 1024) { showToast(`${file.name}: 파일이 너무 큽니다 (최대 50MB)`, 'error'); continue }
      items.push({ id: Math.random().toString(36).slice(2), file, url: '', analysis: null, status: 'working' })
    }
    if (items.length === 0) return
    setRecs(prev => [...prev, ...items])
    const patch = (id: string, v: Partial<RecItem>) => setRecs(prev => prev.map(r => (r.id === id ? { ...r, ...v } : r)))
    // 일시적인 네트워크·서버 오류는 자동으로 다시 시도한다
    const withRetry = async <T,>(fn: () => Promise<T>, tries = 3): Promise<T> => {
      let last: any
      for (let t = 0; t < tries; t++) { try { return await fn() } catch (e) { last = e; if (t < tries - 1) await new Promise(r => setTimeout(r, 1200 * (t + 1))) } }
      throw last
    }
    await Promise.all(items.map(async it => {
      try {
        const ext = (it.file.name.split('.').pop() || 'mp3').toLowerCase()
        const mimeMap: Record<string, string> = { m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', mp4: 'audio/mp4' }
        const contentType = (it.file.type && it.file.type !== 'audio/x-m4a') ? it.file.type : (mimeMap[ext] || 'audio/mpeg')
        // 1단계: Supabase에 직접 업로드 (Vercel 크기 제한 우회) — 주소 발급부터 다시 받아 재시도
        const signData = await withRetry(async () => {
          const signRes = await fetch('/api/storage-sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: it.file.name }) })
          const sd = await signRes.json()
          if (!sd.signedUrl) throw new Error(sd.error || '업로드 URL 발급 실패')
          const putRes = await fetch(sd.signedUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: it.file })
          if (!putRes.ok) throw new Error(`스토리지 업로드 실패 (${putRes.status})`)
          return sd
        })
        // 통화녹음기 wav 는 GSM 같은 압축 형식이라 브라우저에서 재생이 안 된다 → 서버에서 mp3 로 변환 (한 번 실패하면 한 번 더)
        let finalUrl: string = signData.publicUrl
        if (ext === 'wav') {
          for (let t = 0; t < 2; t++) {
            try {
              const cv = await fetch('/api/convert-recording', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: signData.path }) })
              const cj = await cv.json()
              if (cv.ok && cj.url) { finalUrl = cj.url; break }
            } catch { /* 다시 시도 */ }
          }
        }
        // 올라가면 바로 제출 가능 상태로 — AI 분석은 뒤에서 따로 (실패해도 접수 때 서버가 다시 분석)
        patch(it.id, { url: finalUrl, status: 'done' })
        runAnalysis(it.id, finalUrl, it.file.name)
      } catch (err: any) {
        console.error('processRecordingFiles error:', err)
        patch(it.id, { status: 'fail' })
        showToast(`${it.file.name}: 업로드 실패 — 다시 시도하세요`, 'error')
      }
    }))
  }

  function handleRecordingChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length) processRecordingFiles(files)
  }

  function handleRecordingDrop(e: React.DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    const all = Array.from(e.dataTransfer.files || [])
    const files = all.filter(f => f.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg|mp4|wma)$/i.test(f.name))
    if (all.length && files.length < all.length) showToast('오디오 파일만 업로드 가능합니다 (mp3, m4a, wav 등)', 'error')
    if (files.length) processRecordingFiles(files)
  }

  async function handleResubmitFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setResubmitFile(file)
    setResubmitAnalysis(null)
    if (file.size > 50 * 1024 * 1024) { showToast('파일이 너무 큽니다 (최대 50MB)', 'error'); return }
    if (file.size <= 20 * 1024 * 1024) {
      setResubmitAnalyzing(true)
      try {
        const fd = new FormData()
        fd.append('file', file)
        const res = await fetch('/api/analyze-recording', { method: 'POST', body: fd })
        const data = await res.json()
        if (data.analysis && !data.analysis.parse_error) {
          setResubmitAnalysis(data.analysis)
          showToast('처리 완료!')
        } else {
          showToast('처리 실패 — 그대로 재제출 가능합니다', 'error')
        }
      } catch { showToast('처리 중 오류', 'error') }
      setResubmitAnalyzing(false)
    }
  }

  async function handleResubmitSubmit() {
    if (!resubmitProspect) return
    setResubmitting(true)
    let recording_url: string | null = resubmitProspect.recording_url || null
    let recording_filename: string | null = resubmitProspect.recording_filename || null
    let recording_analysis: any = resubmitAnalysis || resubmitProspect.recording_analysis || null

    if (resubmitFile) {
      try {
        const fd = new FormData()
        fd.append('file', resubmitFile)
        const res = await fetch('/api/upload-recording', { method: 'POST', body: fd })
        const data = await res.json()
        if (data.url) {
          recording_url = data.url
          recording_filename = data.filename
        } else {
          showToast(data.error || '녹취 업로드 실패', 'error')
          setResubmitting(false)
          return
        }
      } catch { showToast('녹취 업로드 중 오류', 'error'); setResubmitting(false); return }
    }

    const res = await fetch(`/api/dig-prospects/${resubmitProspect.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resubmit', recording_url, recording_filename, recording_analysis }),
    })
    if (res.ok) {
      const d = await res.json()
      const rv = d.prospect?.recording_analysis?.review?.result
      showToast(rv === 'approved' ? '✅ 재심사 승인!' : rv ? '재심사 결과: ' + (rv === 'reject' ? '부결' : '반려') + ' — 사유를 확인해 주세요' : '재심사 제출 완료', rv && rv !== 'approved' ? 'error' : 'success')
      setResubmitProspect(null)
      setResubmitFile(null)
      setResubmitAnalysis(null)
      if (resubmitFileRef.current) resubmitFileRef.current.value = ''
      loadProspects()
    } else {
      const d = await res.json()
      showToast(d.error || '재제출 실패', 'error')
    }
    setResubmitting(false)
  }

  // 연체·체납: 없음 / 있음(내용 + 말소 가능) 중 하나여야 제출 가능
  const delinqHas = form.delinquency_status === 'yes'
  const delinqBlocked = delinqHas && form.delinquency_clearable === 'no'
  const delinqOk = form.delinquency_status === 'none' || (delinqHas && form.delinquency_clearable === 'yes' && !!form.delinquency_detail.trim())

  function handleSubmitClick(e: React.FormEvent) {
    e.preventDefault()
    if (!form.phone_010.trim()) { showToast('010 번호는 필수입니다', 'error'); return }
    if (!delinqOk) { showToast(delinqBlocked ? '말소 불가 체납은 제출할 수 없습니다' : '연체·체납 여부를 선택해주세요 (있으면 내용과 말소 가능 여부 필수)', 'error'); return }
    if (form.preferred_call_time && callTimeInPast(form.preferred_call_time)) { showToast('통화 희망시간이 지금보다 이전이에요. 다시 선택해주세요', 'error'); return }
    setRecs([])
    if (fileRef.current) fileRef.current.value = ''
    setShowRecordingModal(true)
  }

  async function handleFinalSubmit() {
    const ready = recs.filter(r => r.status === 'done' && r.url)
    if (ready.length === 0) {
      showToast('녹취 파일을 반드시 첨부해주세요', 'error')
      return
    }
    setSubmitting(true)
    // 분석이 거의 끝났으면 결과를 같이 보낸다 (최대 60초). 안 끝나도 서버가 접수 때 직접 분석한다
    const jobs = ready.map(r => analysisJobs.current[r.id]).filter(Boolean)
    if (jobs.length) { await Promise.race([Promise.allSettled(jobs), new Promise(r => setTimeout(r, 60_000))]); await new Promise(r => setTimeout(r, 80)) }
    const readyNow = recsRef.current.filter(r => r.status === 'done' && r.url)
    const recordings = readyNow.map(r => ({ url: r.url, name: r.file.name }))
    const recording_url = recordings[0].url
    const recording_filename = recordings.map(r => r.name).join(' / ')
    const analysis = mergeAnalyses(readyNow.map(r => r.analysis))
    try {
      const res  = await fetch('/api/dig-prospects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: form.company, ceo_name: form.ceo_name, phone: form.phone, phone_010: form.phone_010,
          business_age: form.business_age, annual_revenue: form.annual_revenue, industry: form.industry,
          has_delinquency: delinqHas, delinquency_clearable: delinqHas ? form.delinquency_clearable === 'yes' : null,
          credit_score: form.credit_score,
          required_fund: form.required_fund, preferred_call_time: form.preferred_call_time,
          urgent_assign: urgentAssign,
          memo: delinqHas ? `${form.delinquency_detail.trim()} (말소 가능)` : '', checklist,
          recording_url, recording_filename, recording_analysis: analysis || null, recordings,
          call_note: activeDraft?.note || '',
        }),
      })
      const data = await res.json()
      if (res.ok) {
        const autoApproved = data.auto_approved
        const rv = data.review?.result
        showToast(autoApproved ? '✅ 승인 처리됐습니다!' : rv === 'reject' ? '⛔ 부결 — 사유를 확인해 주세요' : rv === 'return' ? '↩ 반려 — 사유를 확인하고 보완해 주세요' : '접수 완료 — 대표님 확인을 기다려주세요', autoApproved ? 'success' : rv ? 'error' : 'success')
        if (activeDraft) { await fetch(`/api/dig-drafts?id=${activeDraft.id}`, { method: 'DELETE' }); loadDrafts() }
        resetForm()
        setRecs([])
        if (fileRef.current) fileRef.current.value = ''
        setShowRecordingModal(false)
        loadProspects()
      } else {
        showToast(data.error || '등록 실패', 'error')
      }
    } catch { showToast('등록 중 오류 발생', 'error') }
    setSubmitting(false)
  }

  const inputCls = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B2A45]/30 bg-white'
  const lblCls   = 'block text-xs font-semibold text-gray-500 mb-1'

  return (
    <div className="min-h-screen page-bg bg-[#F7F6F2]">

      {/* 토스트 */}
      {toast && (
        <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[9999] px-5 py-3 rounded-xl shadow-2xl text-sm font-semibold text-white max-w-xs text-center ${toast.type === 'success' ? 'bg-emerald-500' : 'bg-red-500'}`}>
          {toast.msg}
        </div>
      )}

      {/* 녹취 모달 */}
      {showRecordingModal && (
        <div
          className="fixed inset-0 z-[9998] flex items-end justify-center bg-black/60"
          onDragOver={e => e.preventDefault()}
          onDrop={handleRecordingDrop}
          onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) setShowRecordingModal(false) }}>
          <div className="bg-white rounded-t-2xl w-full max-w-lg px-5 pt-5 pb-8 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-[#1B2A45]">녹취 파일 첨부 <span className="text-red-500 text-sm">* 필수</span></h3>
                <p className="text-xs text-gray-400 mt-0.5">통화 녹취를 첨부해야 제출할 수 있습니다</p>
              </div>
              <button onClick={() => setShowRecordingModal(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none p-1">✕</button>
            </div>
            <input ref={fileRef} type="file" multiple accept=".mp3,.m4a,.wav,.aac,.ogg,.mp4,.wma,audio/*" onChange={handleRecordingChange} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={e => e.preventDefault()}
              onDrop={handleRecordingDrop}
              className={`w-full border-2 border-dashed rounded-xl py-5 text-center transition-colors ${
                recs.length ? 'border-emerald-400 bg-emerald-50' : 'border-gray-300 hover:border-[#1B2A45]/40'
              }`}>
              <p className="text-sm text-gray-600 font-medium">+ 녹취 파일 선택 또는 여기에 드래그</p>
              <p className="text-xs text-gray-400 mt-1">통화가 2~3번 나뉘었으면 한 번에 여러 개 선택 · 최대 {MAX_RECS}개 · 개당 50MB</p>
            </button>
            {recs.length > 0 && (
              <div className="space-y-1.5">
                {recs.map((r, i) => (
                  <div key={r.id} className={`flex items-center gap-2 border rounded-lg px-3 py-2 text-xs ${r.status === 'fail' ? 'border-red-300 bg-red-50' : r.status === 'done' ? 'border-emerald-300 bg-emerald-50' : 'border-blue-200 bg-blue-50'}`}>
                    <span className="font-black text-gray-500">{i + 1}</span>
                    <span className="flex-1 truncate font-semibold text-gray-700">{r.file.name}</span>
                    <span className={r.status === 'fail' ? 'text-red-600' : r.status === 'done' ? 'text-emerald-600' : 'text-blue-600'}>
                      {r.status === 'working' ? '올리는 중…' : r.status === 'fail' ? '업로드 실패' : r.ai === 'run' ? '✓ 올라감 · AI 분석 중…' : r.ai === 'miss' ? '✓ 올라감 · AI 분석은 접수 때 자동' : '✓ 완료'}
                    </span>
                    {r.status === 'done' && r.ai === 'miss' && r.url && (
                      <button type="button" onClick={() => retryAnalysis(r.id)} className="text-[11px] font-bold text-blue-600 border border-blue-300 bg-white rounded px-1.5 py-0.5">다시 분석</button>
                    )}
                    <button type="button" onClick={() => setRecs(prev => prev.filter(x => x.id !== r.id))} className="text-gray-400 hover:text-red-500 px-1">✕</button>
                  </div>
                ))}
              </div>
            )}
            {analyzing && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex items-center gap-2">
                <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-blue-700">처리 중... 잠시 기다려주세요</p>
              </div>
            )}
            {!analyzing && recs.some(r => r.status === 'done') && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-700 font-semibold">
                ✅ 녹취 {recs.filter(r => r.status === 'done').length}개 업로드 완료 — 제출하면 대표님이 확인합니다
              </div>
            )}
            <button type="button" onClick={handleFinalSubmit} disabled={submitting || analyzing || !recs.some(r => r.status === 'done') || recs.some(r => r.status === 'fail')}
              className={`w-full py-4 text-white text-sm font-bold rounded-xl transition-colors disabled:opacity-50 ${
                recs.some(r => r.status === 'done') && !recs.some(r => r.status === 'fail') ? 'bg-[#1B2A45] hover:bg-[#1B2A45]/90' : 'bg-gray-300 cursor-not-allowed'
              }`}>
              {submitting ? '제출 중...' : analyzing ? '처리 중 — 잠시 후 제출 가능' : recs.some(r => r.status === 'fail') ? '실패한 녹취를 다시 분석하거나 ✕로 지우세요' : !recs.some(r => r.status === 'done') ? '녹취 파일을 먼저 첨부해주세요' : '제출 →'}
            </button>
          </div>
        </div>
      )}

      {/* 저장 메모 모달 */}
      {draftModal && (
        <div className="fixed inset-0 z-[9998] flex items-end sm:items-center justify-center bg-black/60 px-0 sm:px-4"
          onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) setDraftModal(null) }}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md px-5 pt-5 pb-6 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-[#1B2A45]">{draftModal === 'callback' ? '📞 나중에 통화로 저장' : '💾 저장하기'}</h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  {draftModal === 'callback' ? '언제 다시 통화할지 등 통화 메모를 적어 두세요' : '언제 통화할지 등 간단한 메모를 적어 두세요 (선택)'} — 입력한 내용은 저장함에서 바로 불러옵니다
                </p>
              </div>
              <button type="button" onClick={() => setDraftModal(null)} className="text-gray-400 hover:text-gray-600 text-xl leading-none p-1">✕</button>
            </div>
            <textarea value={draftNote} onChange={e => setDraftNote(e.target.value)} rows={3} maxLength={300} autoFocus
              placeholder={draftModal === 'callback' ? '예) 내일 오후 3시 이후 재통화, 대표 외출 중' : '예) 오후 2시에 다시 통화하기로 함'}
              className={inputCls} />
            <button type="button" disabled={draftSaving} onClick={() => saveDraft(draftModal)}
              className="w-full py-3.5 bg-[#1B2A45] text-white text-sm font-bold rounded-xl disabled:opacity-50">
              {draftSaving ? '저장 중...' : '저장'}
            </button>
          </div>
        </div>
      )}

      {/* 재심사 모달 */}
      {resubmitProspect && (
        <div className="fixed inset-0 z-[9998] flex items-end justify-center bg-black/60">
          <div className="bg-white rounded-t-2xl w-full max-w-lg px-5 pt-5 pb-8 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#1B2A45]">재심사 제출</h3>
                <p className="text-xs text-gray-400 mt-0.5">{resubmitProspect.company || resubmitProspect.ceo_name}</p>
              </div>
              <button type="button" onClick={() => { setResubmitProspect(null); setResubmitFile(null); setResubmitAnalysis(null) }}
                className="text-gray-400 hover:text-gray-600 text-xl p-1">✕</button>
            </div>

            {/* 부결 사유 */}
            {resubmitProspect.ceo_comment && (
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                <p className="text-[10px] text-red-500 font-bold mb-1">반려 — 아래를 보완한 새 녹취를 올려 주세요</p>
                <p className="text-sm text-red-700 whitespace-pre-line">{resubmitProspect.ceo_comment}</p>
              </div>
            )}

            <p className="text-xs text-gray-500">새 녹취 파일을 첨부하면 AI가 재분석합니다. 없이 제출도 가능합니다.</p>

            <input ref={resubmitFileRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg"
              onChange={handleResubmitFileChange} className="hidden" />
            <button type="button" onClick={() => resubmitFileRef.current?.click()}
              className="w-full border-2 border-dashed border-gray-200 rounded-xl py-4 text-center hover:border-[#1B2A45]/30 transition-colors">
              {resubmitFile
                ? <span className="text-sm text-gray-700 font-medium">{resubmitFile.name}</span>
                : <><p className="text-sm text-gray-400">+ 새 녹취 파일 선택 (선택)</p><p className="text-xs text-gray-300 mt-0.5">mp3, m4a, wav, aac 등</p></>}
            </button>

            {resubmitAnalyzing && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex items-center gap-2">
                <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-blue-700">AI 재분석 중...</p>
              </div>
            )}
            {resubmitAnalysis && !resubmitAnalysis.parse_error && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-emerald-700">AI 재분석 결과</p>
                  {resubmitAnalysis.needs_level && (
                    <span className={`text-xs font-black px-2 py-0.5 rounded-full ${
                      resubmitAnalysis.needs_level === '상' ? 'bg-red-500 text-white' :
                      resubmitAnalysis.needs_level === '중' ? 'bg-orange-400 text-white' :
                      'bg-blue-400 text-white'
                    }`}>니즈 {resubmitAnalysis.needs_level}</span>
                  )}
                </div>
                <p className="text-sm text-gray-700">{resubmitAnalysis.summary}</p>
                <p className={`text-xs font-semibold ${resubmitAnalysis.all_passed ? 'text-emerald-700' : 'text-amber-600'}`}>
                  {resubmitAnalysis.all_passed ? '✅ 모든 체크리스트 통과' : '⚠ 일부 체크리스트 미완료'}
                </p>
              </div>
            )}

            <button type="button" onClick={handleResubmitSubmit} disabled={resubmitting || resubmitAnalyzing}
              className="w-full py-4 bg-[#1B2A45] text-white text-sm font-bold rounded-xl hover:bg-[#1B2A45]/90 transition-colors disabled:opacity-50">
              {resubmitting ? '제출 중...' : '재심사 제출 →'}
            </button>
          </div>
        </div>
      )}

      {/* 직원정보 비밀번호 게이트 모달 */}
      {showPwGate && (
        <div className="fixed inset-0 z-[9997] flex items-center justify-center bg-black/60 px-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl">
            <div>
              <h3 className="text-base font-black text-[#1B2A45]">🔒 직원정보 확인</h3>
              <p className="text-xs text-gray-400 mt-1">개인정보 보호를 위해 비밀번호를 입력하세요</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1.5">비밀번호</label>
              <input
                type="password"
                value={pwGateInput}
                onChange={e => { setPwGateInput(e.target.value); setPwGateError('') }}
                onKeyDown={e => { if (e.key === 'Enter') verifyPwGate() }}
                placeholder="로그인 비밀번호 입력"
                autoFocus
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B2A45]/30"
              />
              {pwGateError && <p className="text-xs text-red-500 mt-1.5">{pwGateError}</p>}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={verifyPwGate}
                disabled={pwGateLoading}
                className="flex-1 py-3 bg-[#1B2A45] text-white text-sm font-bold rounded-xl hover:bg-[#1B2A45]/90 disabled:opacity-50">
                {pwGateLoading ? '확인 중...' : '확인'}
              </button>
              <button
                type="button"
                onClick={() => setShowPwGate(false)}
                className="px-5 py-3 bg-gray-100 text-gray-600 text-sm rounded-xl hover:bg-gray-200">
                취소
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 헤더 */}
      <header className="bg-[#1B2A45] px-4 py-3 flex items-center justify-between sticky top-0 z-30 shadow-md">
        <Link href="/" className="relative h-8 w-24 shrink-0 block">
          <Image src="/images/logo.png" alt="HUNDRED" fill className="object-contain object-left brightness-0 invert" unoptimized />
        </Link>
        <span className="text-white/60 text-xs font-medium">발굴팀 · {userName}</span>
        <button onClick={() => setMenuOpen(!menuOpen)}
          className={`flex flex-col gap-[5px] p-2 rounded-lg transition-colors ${menuOpen ? 'bg-white/20' : 'hover:bg-white/10'}`}>
          <span className={`block w-5 h-0.5 bg-white/80 transition-all origin-center ${menuOpen ? 'rotate-45 translate-y-[7px]' : ''}`} />
          <span className={`block w-5 h-0.5 bg-white/80 transition-all ${menuOpen ? 'opacity-0' : ''}`} />
          <span className={`block w-5 h-0.5 bg-white/80 transition-all origin-center ${menuOpen ? '-rotate-45 -translate-y-[7px]' : ''}`} />
        </button>
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <div className="absolute top-full right-0 mt-2 bg-white border border-gray-200 rounded-2xl shadow-2xl z-50 py-2 min-w-[160px]">
              <div className="px-4 py-3 border-b border-gray-100">
                <p className="text-[10px] text-[#C5A258] font-bold uppercase mb-0.5">발굴팀</p>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-[#1B2A45]">{userName}</p>
                  <button onClick={async () => {
                    try { sessionStorage.removeItem('pin_verified') } catch {}
                    await signOut({ redirect: false })
                    window.location.replace('/login')
                  }} className="text-xs text-gray-400 hover:text-red-500 font-medium">로그아웃</button>
                </div>
              </div>
            </div>
          </>
        )}
      </header>

      {/* 탭바 */}
      <div className="bg-white border-b border-gray-200 flex sticky top-[52px] z-20 shadow-sm">
        {([
          { key: 'dig'     as Tab, label: '발굴탭' },
          { key: 'schedule' as Tab, label: '일정' },
          { key: 'profile' as Tab, label: '직원정보' },
        ] as const).map(t => (
          <button key={t.key} onClick={() => handleTabClick(t.key)}
            className={`flex-1 py-3 text-base font-semibold transition-colors relative ${activeTab === t.key ? 'text-[#1B2A45]' : 'text-gray-400 hover:text-gray-600'}`}>
            {t.label}{t.key === 'profile' && !profileUnlocked ? ' 🔒' : ''}
            {activeTab === t.key && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1B2A45] rounded-t-full" />}
          </button>
        ))}
      </div>

      {activeTab === 'schedule' && (
        <div className="p-3"><Planner /></div>
      )}

      {/* ══════ 직원정보 탭 ══════ */}
      {activeTab === 'profile' && (
        <div className="px-4 py-4"><MyProfileTab /></div>
      )}

      {/* ══════ 발굴탭 ══════ */}
      {activeTab === 'dig' && (
        <div className="p-3 space-y-3">

          {/* 인사 배너 (전체 너비) */}
          <div className="bg-[#1B2A45] rounded-2xl px-5 py-3 flex items-center justify-between">
            <div>
              <p className="text-white/50 text-xs">{dateLabel}</p>
              <h2 className="text-white text-lg font-black">{userName}님, 안녕하세요 👋</h2>
            </div>
            {bonusCount > 0 && (
              <div className="text-right">
                <p className="text-[#C5A258] text-xs font-bold">이번 달 인센티브 ({bonusCount}건 초과)</p>
                <p className="text-[#C5A258] text-base font-black">+{bonusAmount.toLocaleString()}원</p>
              </div>
            )}
          </div>

          {/* ⚖️ 법적 고지 배너 */}
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-4 py-3">
            <p className="text-amber-800 text-xs font-black mb-1">📢 통화 전 필수 공지사항</p>
            <p className="text-amber-700 text-[11px] leading-relaxed">
              {relaxed
                ? <>설명보다 먼저 <strong>회사명 · 연락처 출처 · 통화 목적</strong>을 말하세요.</>
                : <>설명보다 먼저 <strong>광고 안내 · 회사명 · 소재지 · 연락처 출처 · 수신거부 방법 · 비용 없음</strong> 6가지를 말하세요.</>}
              거절하면 바로 인사하고 마칩니다. 문자·카카오톡 자료 전송 금지.
            </p>
          </div>

          {/* ─────────── 3컬럼 본문 ─────────── */}
          <div className="grid grid-cols-[3fr_5fr_3fr] gap-3 items-start">

            {/* ━━ 좌 : 현황 박스 ━━ */}
            <div className="space-y-3">

              {/* 오늘 목표 */}
              <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3">
                <p className="text-gray-400 text-xs mb-1.5">오늘 목표 (일 {DAILY_GOAL}건)</p>
                <div className="flex items-center gap-2 mb-1">
                  <div className="flex-1 bg-gray-100 rounded-full h-2.5">
                    <div className="bg-emerald-400 h-2.5 rounded-full transition-all"
                      style={{ width: `${Math.min(100, (todayApproved / DAILY_GOAL) * 100)}%` }} />
                  </div>
                  <span className="text-sm font-black text-gray-700 shrink-0">{todayApproved}/{DAILY_GOAL}</span>
                </div>
                {todayApproved >= DAILY_GOAL
                  ? <p className="text-emerald-600 text-xs font-bold">🎉 오늘 목표 달성!</p>
                  : <p className="text-gray-400 text-xs">목표까지 {DAILY_GOAL - todayApproved}건 남음</p>
                }
                <div className="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between">
                  <p className="text-gray-400 text-xs">이달 총 ({currentMonth})</p>
                  <p className="text-xs font-bold text-gray-700">{monthApproved} / {MONTHLY_GOAL}건</p>
                </div>
                <p className="text-[10px] text-gray-400 mt-0.5">영업일 {monthBizDays}일 × {DAILY_GOAL}건</p>
                <p className="text-[11px] font-black text-[#C5A258] mt-1">🔥 {MONTHLY_GOAL + 1}개부터 추가 1만원 인센!!{bonusCount > 0 ? ` (현재 +${bonusAmount.toLocaleString()}원)` : ''}</p>
              </div>

              {/* 승인요청중 */}
              <SplitBox
                icon="⏳" label="승인요청중"
                colorCls="bg-amber-50 border-amber-200" headerCls="bg-amber-100/60" textCls="text-amber-700" dotCls="bg-amber-400"
                left={{ label: '요청중', items: pendingList, dateKind: 'call' }}
                right={{ label: '취소건', items: canceledList, dateKind: 'cancel' }}
                onPick={loadProspect} onMore={openListModal}
              />

              {/* 승인완료 */}
              <SplitBox
                icon="✅" label="승인완료"
                colorCls="bg-emerald-50 border-emerald-200" headerCls="bg-emerald-100/60" textCls="text-emerald-700" dotCls="bg-emerald-400"
                left={{ label: '금일', items: approvedList.filter(isToday), dateKind: 'call' }}
                right={{ label: '월간', items: approvedList.filter(isMonth), dateKind: 'call' }}
                onPick={loadProspect} onMore={openListModal}
              />

              {/* 승인부결 */}
              <SplitBox
                icon="↩" label="반려 (고치면 인정)"
                colorCls="bg-red-50 border-red-200" headerCls="bg-red-100/60" textCls="text-red-600" dotCls="bg-red-400"
                left={{ label: '금일', items: rejectedList.filter(isToday), dateKind: 'call' }}
                right={{ label: '월간', items: rejectedList.filter(isMonth), dateKind: 'call' }}
                showComment onPick={loadProspect} onMore={openListModal}
                onResubmit={p => setResubmitProspect(p)}
              />

              {/* 부결 — 다시 접수할 수 없는 건 */}
              <SplitBox
                icon="⛔" label="부결 (접수 불가)"
                colorCls="bg-gray-100 border-gray-300" headerCls="bg-gray-200/70" textCls="text-gray-700" dotCls="bg-gray-500"
                left={{ label: '금일', items: deadList.filter(isToday), dateKind: 'call' }}
                right={{ label: '월간', items: deadList.filter(isMonth), dateKind: 'call' }}
                showComment onPick={loadProspect} onMore={openListModal}
              />

              {/* 저장함 — 통화 중간에 저장한 건 / 나중에 통화할 건 */}
              <div className="border-2 rounded-2xl overflow-hidden bg-sky-50 border-sky-200">
                <div className="px-4 py-3 bg-sky-100/60">
                  <p className="text-xs font-bold uppercase tracking-wide text-sky-700">💾 저장함</p>
                  <p className="text-3xl font-black leading-none mt-0.5 text-sky-700">{drafts.length}<span className="text-sm font-bold ml-1">건</span></p>
                </div>
                {drafts.length > 4 && (
                  <div className="px-3 pt-2 space-y-1.5">
                    <input value={draftQuery} onChange={e => setDraftQuery(e.target.value)} placeholder="업체·번호·메모 검색"
                      className="w-full border border-sky-200 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-sky-400" />
                    <div className="flex gap-1">
                      {([['all', '전체'], ['save', '💾 저장'], ['callback', '📞 통화']] as const).map(([k, l]) => (
                        <button key={k} type="button" onClick={() => setDraftFilter(k)}
                          className={`flex-1 text-[11px] font-bold py-1 rounded-lg border ${draftFilter === k ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-sky-700 border-sky-200'}`}>{l}</button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="px-3 py-2 space-y-1.5 min-h-[52px] max-h-[420px] overflow-y-auto">
                  {drafts.length === 0
                    ? <p className="text-xs py-1 opacity-50 text-sky-700">없음</p>
                    : shownDrafts.length === 0
                    ? <p className="text-xs py-1 opacity-60 text-sky-700">해당하는 건이 없습니다</p>
                    : shownDrafts.map((d, i) => (<Fragment key={d.id}>
                      {(i === 0 || ymd(shownDrafts[i - 1].updatedAt) !== ymd(d.updatedAt)) && (
                        <p className="text-[10px] font-black text-sky-600 pt-1">{ymd(d.updatedAt) === today ? '오늘' : ymd(d.updatedAt).slice(5).replace('-', '/')}</p>
                      )}
                      <div key={d.id} className={`flex items-start gap-1.5 rounded-lg border px-2 py-1.5 bg-white cursor-pointer hover:border-sky-400 ${activeDraft?.id === d.id ? 'border-sky-500' : 'border-sky-100'}`}
                        onClick={() => openDraft(d)}>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-gray-700 truncate">
                            {d.kind === 'callback' ? '📞 ' : '💾 '}{d.form.company || d.form.ceo_name || d.form.phone_010 || d.phoneSearch || '(이름 없음)'}
                          </p>
                          <p className="text-[10px] text-gray-400 truncate">{d.form.phone_010 || d.phoneSearch}</p>
                          {d.note && <p className="text-[11px] text-sky-800 mt-0.5 break-words">📝 {d.note}</p>}
                          <p className="text-[10px] text-sky-600 font-semibold">눌러서 불러오기 →</p>
                        </div>
                        <button type="button" title="삭제" className="text-gray-300 hover:text-red-500 text-xs px-1"
                          onClick={e => { e.stopPropagation(); if (confirm('이 저장건을 삭제할까요?')) removeDraft(d.id) }}>✕</button>
                      </div>
                    </Fragment>))
                  }
                </div>
              </div>

            </div>

            {/* ━━ 중앙 : 등록 폼 ━━ */}
            <div className="bg-white border border-gray-100 rounded-2xl p-4">
              <h3 className="text-sm font-black text-[#1B2A45] mb-3">📝 가망 등록</h3>
              {viewing && (
                <div className="mb-3 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-gray-700">
                      📖 {viewing.company || viewing.ceo_name} — 지난 접수 내용 ({({ pending: '승인요청중', approved: '승인완료', assigned: '승인완료', rejected: '반려·부결', canceled: '취소건' } as Record<string, string>)[viewing.status]})
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">접수 {viewing.call_date}{viewing.status === 'canceled' && cancelDay(viewing) ? ` · 취소 ${cancelDay(viewing)}` : ''} · 읽기용입니다. 새로 등록하려면 번호 중복검색부터 다시 하세요.</p>
                    {viewing.status === 'rejected' && viewing.ceo_comment && <p className="text-[11px] text-red-500 mt-0.5">{viewing.ceo_comment}</p>}
                  </div>
                  <button type="button" onClick={resetForm} className="text-[11px] text-gray-500 font-semibold shrink-0">닫기</button>
                </div>
              )}
              {activeDraft && (
                <div className="mb-3 bg-sky-50 border border-sky-300 rounded-xl px-3 py-2 flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-sky-800">{activeDraft.kind === 'callback' ? '📞 나중에 통화 건' : '💾 저장한 건'}을 불러왔습니다</p>
                    {activeDraft.note && <p className="text-xs text-sky-700 mt-0.5 break-words">📝 {activeDraft.note}</p>}
                  </div>
                  <button type="button" onClick={resetForm} className="text-[11px] text-sky-600 font-semibold shrink-0">새로 쓰기</button>
                </div>
              )}
              <form onSubmit={handleSubmitClick} className="space-y-3">

                <div>
                  <label className={lblCls}>업체명</label>
                  <input value={form.company} onChange={e => setForm(p => ({ ...p, company: e.target.value }))}
                    placeholder="(주)헌드레드컨설팅" className={inputCls} />
                </div>
                <div>
                  <label className={lblCls}>
                    010 번호 <span className="text-red-500">*</span>
                    {phoneVerified
                      ? <span className="ml-1.5 text-emerald-600 font-bold">✅ 중복검색 완료</span>
                      : <span className="ml-1.5 text-amber-500 font-bold">🔒 우측에서 번호 검색 먼저!</span>
                    }
                  </label>
                  <input
                    value={form.phone_010}
                    readOnly
                    placeholder="→ 우측에서 번호 검색 후 자동 입력"
                    required
                    type="tel"
                    className={`${inputCls} cursor-not-allowed ${!phoneVerified ? 'bg-gray-100 text-gray-400' : 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold'}`}
                  />
                </div>
                <div>
                  <label className={lblCls}>대표 성함</label>
                  <input value={form.ceo_name} onChange={e => setForm(p => ({ ...p, ceo_name: e.target.value }))}
                    placeholder="홍길동" className={inputCls} />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {([
                    { key: 'business_age',       label: '업력',           ph: '3년' },
                    { key: 'annual_revenue',     label: '연매출',         ph: '5억' },
                    { key: 'industry',           label: '업종',           ph: '제조업' },
                    { key: 'credit_score',       label: '신용점수',       ph: '780점' },
                    { key: 'required_fund',      label: '필요자금',       ph: '1억' },
                  ] as const).map(f => (
                    <div key={f.key}>
                      <label className={lblCls}>{f.label}</label>
                      <input value={(form as any)[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                        placeholder={f.ph} className={inputCls} />
                    </div>
                  ))}
                </div>

                {/* 연체·체납 — 글자 입력 대신 선택. 있으면 말소 가능해야만 제출 */}
                <div className={`rounded-xl border-2 p-3 space-y-2 ${delinqBlocked ? 'border-red-300 bg-red-50' : form.delinquency_status ? 'border-gray-200 bg-white' : 'border-amber-300 bg-amber-50'}`}>
                  <label className={lblCls}>연체·체납 여부 <span className="text-red-500">*필수</span></label>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setForm(p => ({ ...p, delinquency_status: 'none', delinquency_detail: '', delinquency_clearable: '' }))}
                      className={`py-2.5 rounded-lg text-sm font-bold border-2 ${form.delinquency_status === 'none' ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-white text-gray-500 border-gray-200'}`}>
                      없음
                    </button>
                    <button type="button" onClick={() => setForm(p => ({ ...p, delinquency_status: 'yes' }))}
                      className={`py-2.5 rounded-lg text-sm font-bold border-2 ${delinqHas ? 'bg-red-500 text-white border-red-500' : 'bg-white text-gray-500 border-gray-200'}`}>
                      있음
                    </button>
                  </div>
                  {delinqHas && (
                    <>
                      <input value={form.delinquency_detail} onChange={e => setForm(p => ({ ...p, delinquency_detail: e.target.value }))}
                        placeholder="내용·금액 (예: 국세 500만원)" className={inputCls} />
                      <p className="text-[11px] font-bold text-gray-600">말소 가능한가요? (분납·완납 등으로 말소할 수 있어야 접수됩니다)</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => setForm(p => ({ ...p, delinquency_clearable: 'yes' }))}
                          className={`py-2.5 rounded-lg text-sm font-bold border-2 ${form.delinquency_clearable === 'yes' ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-white text-gray-500 border-gray-200'}`}>
                          말소 가능
                        </button>
                        <button type="button" onClick={() => setForm(p => ({ ...p, delinquency_clearable: 'no' }))}
                          className={`py-2.5 rounded-lg text-sm font-bold border-2 ${delinqBlocked ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-500 border-gray-200'}`}>
                          말소 불가
                        </button>
                      </div>
                      {delinqBlocked && <p className="text-xs font-bold text-red-600">🚫 말소 불가 체납은 제출할 수 없습니다. 이 건은 접수하지 마세요.</p>}
                    </>
                  )}
                </div>

                {/* 통화 희망시간 + 긴급배정 */}
                <div className="col-span-2 space-y-2">
                  <div>
                    <label className={lblCls}>통화 희망시간 <span className="text-amber-500 ml-1">★ 영업팀 일정에 표시됨</span></label>
                    <div className="flex gap-1.5 mb-1.5">
                      <button type="button" onClick={() => { setCallTomorrow(false) }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border ${!callTomorrow ? 'bg-[#1B2A45] text-white border-[#1B2A45]' : 'bg-white text-gray-500 border-gray-200'}`}>날짜 선택</button>
                      <button type="button" onClick={() => { setCallTomorrow(true); setForm(p => ({ ...p, preferred_call_time: `${tomorrowDate()}T${p.preferred_call_time.slice(11, 16) || '10:00'}` })) }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border ${callTomorrow ? 'bg-[#1B2A45] text-white border-[#1B2A45]' : 'bg-white text-gray-500 border-gray-200'}`}>{tomorrowLabel()}</button>
                    </div>
                    {callTomorrow ? (
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#1B2A45] shrink-0">{tomorrowLabel()} ({tomorrowDate().slice(5).replace('-', '/')})</span>
                        <input
                          type="time"
                          value={form.preferred_call_time.slice(11, 16)}
                          onChange={e => setForm(p => ({ ...p, preferred_call_time: e.target.value ? `${tomorrowDate()}T${e.target.value}` : '' }))}
                          className={inputCls}
                        />
                      </div>
                    ) : (
                      <input
                        type="datetime-local"
                        min={nowLocalMin()}
                        value={form.preferred_call_time}
                        onChange={e => setForm(p => ({ ...p, preferred_call_time: e.target.value }))}
                        className={inputCls}
                      />
                    )}
                    {form.preferred_call_time && callTimeInPast(form.preferred_call_time) && (
                      <p className="text-xs text-red-500 font-semibold mt-1">⚠️ 지금보다 이전 시간이에요. 다시 선택해주세요.</p>
                    )}
                  </div>
                  <label className={`flex items-center gap-2 cursor-pointer select-none ${urgentAssign ? 'text-red-600 font-bold' : 'text-gray-500'}`}>
                    <input type="checkbox" checked={urgentAssign} onChange={e => setUrgentAssign(e.target.checked)} className="w-4 h-4 accent-red-500" />
                    <span className="text-sm">🚨 긴급 배정 요청 — 바로 연락 필요 (대표님께 즉시 알림)</span>
                  </label>
                </div>

                {/* 체크리스트 */}
                <div className="bg-gray-50 rounded-xl p-3 space-y-1.5">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs font-black text-[#1B2A45]">체크리스트</p>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${checklistAllDone ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-500'}`}>
                      {checkDoneCount}/{checkItems.length}{checklistAllDone ? ' ✓' : ''}
                    </span>
                  </div>
                  {/* 법적 고지 3항목 (상단 강조) */}
                  <div className="border border-amber-300 rounded-lg px-2 py-1.5 mb-1 bg-amber-50">
                    <p className="text-[10px] text-amber-700 font-black mb-1">⚖️ 법적 필수 — 통화 시작 즉시 고지</p>
                    {checkItems.filter(i => i.legal).map(item => (
                      <label key={item.key} className={`flex items-start gap-2 p-1.5 rounded-lg border cursor-pointer transition-colors mb-1 last:mb-0 ${
                        checklist[item.key] ? 'bg-amber-100 border-amber-400' : 'bg-white border-amber-200'
                      }`}>
                        <input type="checkbox" checked={checklist[item.key]}
                          onChange={e => setChecklist(prev => ({ ...prev, [item.key]: e.target.checked }))}
                          className="w-4 h-4 accent-amber-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className={`text-xs font-bold leading-snug ${checklist[item.key] ? 'text-amber-800' : 'text-amber-700'}`}>{item.label}</p>
                          <p className="text-[10px] text-amber-600 leading-snug mt-0.5">{item.desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>

                </div>

                {!checklistAllDone && (
                  <p className="text-xs text-amber-600 font-semibold text-center">
                    ⚠ 체크리스트 {checkDoneCount}/{checkItems.length} — 모두 완료해야 전송 가능합니다
                  </p>
                )}
                {/* 좌: 제출하기(대표 심사 요청) / 우: 나중에 통화로 저장 — 색을 달리하고 좌우로 떨어뜨려 오클릭 방지 */}
                <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-stretch">
                  <button type="submit" disabled={!phoneVerified || !form.phone_010.trim() || !checklistAllDone || !delinqOk}
                    className={`py-4 rounded-xl font-black text-sm transition-colors ${
                      !phoneVerified || !form.phone_010.trim() || !checklistAllDone || !delinqOk
                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                        : 'bg-[#1B2A45] text-white hover:bg-[#1B2A45]/90'
                    }`}>
                    {!phoneVerified ? '🔒 번호 중복검색 먼저' : !checklistAllDone ? `🔒 체크리스트 ${checkDoneCount}/${checkItems.length} 미완료` : delinqBlocked ? '🚫 말소 불가 — 제출 불가' : !delinqOk ? '🔒 연체·체납 확인 필요' : '✅ 제출하기 →'}
                  </button>
                  <div className="w-px bg-gray-200 my-1" />
                  <button type="button" onClick={() => { setDraftNote(activeDraft?.kind === 'callback' ? activeDraft.note : ''); setDraftModal('callback') }}
                    className="py-4 rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-800 text-sm font-bold hover:bg-amber-100">
                    📞 나중에 통화로 저장
                  </button>
                </div>
              </form>
            </div>

            {/* ━━ 우 : 번호검색 + 스크립트 ━━ */}
            <div className="space-y-3">

              {/* 가망 번호 검색 */}
              <div className="bg-white border-2 border-[#1B2A45]/15 rounded-2xl p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-black text-[#1B2A45]">📞 가망 번호 검색</h3>
                  <p className="text-xs text-gray-400 mt-0.5">통화 전 전체 DB 중복 먼저 확인!</p>
                </div>
                <div className="flex flex-col gap-2">
                  <input
                    type="tel"
                    value={phoneSearch}
                    onChange={e => { setPhoneSearch(e.target.value); setPhoneResults(null); setPhoneVerified(false) }}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); doPhoneSearch() } }}
                    placeholder="010-0000-0000"
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#1B2A45]/40 bg-white"
                  />
                  <button type="button" onClick={doPhoneSearch} disabled={phoneSearching}
                    className="w-full py-2.5 bg-[#1B2A45] text-white text-xs font-bold rounded-xl hover:bg-[#1B2A45]/90 disabled:opacity-50">
                    {phoneSearching ? '검색 중...' : '검색'}
                  </button>
                </div>

                {phoneResults !== null && (
                  phoneResults.length === 0 ? (
                    <div className="bg-emerald-50 border-2 border-emerald-400 rounded-xl px-4 py-3">
                      <p className="text-emerald-700 font-bold text-sm">✅ 없는 번호 — 등록 가능!</p>
                      <p className="text-emerald-600 text-xs mt-0.5">번호가 좌측 폼에 자동 입력됐습니다.</p>
                    </div>
                  ) : (
                    <div className="bg-red-50 border-2 border-red-400 rounded-xl p-3 space-y-2">
                      <p className="text-red-700 font-black text-sm">🚫 등록 불가 — 이미 DB에 있음 ({phoneResults.length}건)</p>
                      <p className="text-red-600 text-xs">이 번호는 등록할 수 없습니다. 다른 번호를 검색하세요.</p>
                      {phoneResults.map((r, i) => (
                        <div key={i} className="bg-white border border-red-200 rounded-lg px-3 py-2">
                          <p className="font-bold text-xs text-gray-800 truncate">{r.company || '(업체명 없음)'}</p>
                          <p className="text-[11px] text-gray-500 mt-0.5 truncate">
                            {r.source === 'customer' ? '영업 고객' : '발굴 가망'} · {r.phone_010}
                          </p>
                          <p className="text-[11px] text-gray-400">{r.status}</p>
                        </div>
                      ))}
                    </div>
                  )
                )}
              </div>

              {/* 스크립트 */}
              <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100">
                  <h3 className="text-sm font-black text-[#1B2A45]">📄 TM 스크립트</h3>
                </div>
                <div className="p-3 space-y-2">
                  {(relaxed ? relaxedSections(SCRIPT_SECTIONS) : SCRIPT_SECTIONS).map((sec, idx) => {
                    const c = SCRIPT_COLOR[sec.color]
                    return (
                      <div key={idx} className={`border rounded-xl overflow-hidden ${c.border}`}>
                        <button type="button" onClick={() => setOpenScriptIdx(openScriptIdx === idx ? null : idx)}
                          className={`w-full flex items-center justify-between px-3 py-2.5 text-left font-bold text-xs ${c.header}`}>
                          <span>{sec.label}</span>
                          <span>{openScriptIdx === idx ? '▲' : '▼'}</span>
                        </button>
                        {openScriptIdx === idx && (
                          <div className="px-3 py-3 border-t border-gray-100 bg-white space-y-2">
                            {'rows' in sec
                              ? sec.rows!.map((row, i) => (
                                <div key={i} className="flex gap-2 py-1.5 border-b border-gray-50 last:border-0">
                                  <span className="shrink-0 text-xs font-bold text-red-600 w-[72px] leading-snug">{row.q}</span>
                                  <p className="text-xs text-gray-700 leading-snug">{row.a}</p>
                                </div>
                              ))
                              : sec.content!.map((item, i) => (
                                <p key={i} className={`text-xs leading-relaxed ${item.bold ? 'font-bold text-gray-800' : 'text-gray-600'}`}>
                                  {item.text}
                                </p>
                              ))
                            }
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

          </div>{/* end 3-col */}
          <div className="h-6" />
        </div>
      )}

      {/* 더보기 팝업 — 날짜·업체명 검색, 업체 클릭 시 팝업 닫고 인콜 폼에 불러옴 */}
      {listModal && (() => {
        const q = mQuery.trim().replace(/[-\s]/g, '').toLowerCase()
        const dayOf = (p: Prospect) => (listModal.dateKind === 'cancel' ? cancelDay(p) : p.call_date) || ''
        const rows = listModal.items
          .filter(p => !mDate || dayOf(p) === mDate)
          .filter(p => !q || [p.company, p.ceo_name, p.phone_010].join(' ').replace(/[-\s]/g, '').toLowerCase().includes(q))
          .sort((a, b) => dayOf(b).localeCompare(dayOf(a)))
        return (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setListModal(null)}>
            <div className="bg-white rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-base font-bold text-[#1B2A45]">{listModal.title} <span className="text-gray-400 font-normal text-sm">{rows.length}/{listModal.items.length}건</span></h3>
                <button onClick={() => setListModal(null)} className="text-gray-400 text-lg leading-none">✕</button>
              </div>
              <div className="px-4 py-3 flex gap-2 border-b border-gray-100">
                <input type="date" value={mDate} onChange={e => setMDate(e.target.value)}
                  className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" />
                <input value={mQuery} onChange={e => setMQuery(e.target.value)} placeholder="업체명·대표·번호 검색"
                  className="flex-1 min-w-0 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#1B2A45]" />
                {(mDate || mQuery) && <button onClick={() => { setMDate(''); setMQuery('') }} className="text-[11px] text-gray-400 shrink-0">초기화</button>}
              </div>
              <div className="overflow-y-auto px-2 py-2">
                {rows.length === 0 ? <p className="text-xs text-gray-400 text-center py-8">해당하는 건이 없습니다</p> : rows.map((p, i) => (
                  <Fragment key={p.id}>
                    {(i === 0 || dayOf(rows[i - 1]) !== dayOf(p)) && (
                      <p className="text-[10px] font-black text-gray-400 px-2 pt-2">{dayOf(p) ? dayOf(p).slice(5).replace('-', '/') : '날짜 없음'}</p>
                    )}
                    <button type="button" onClick={() => loadProspect(p)}
                      className="w-full text-left px-2 py-2 rounded-lg hover:bg-gray-50 flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-gray-800 truncate">{p.company || p.ceo_name || p.phone_010}</span>
                      <span className="text-[11px] text-gray-400 truncate">{p.ceo_name} · {p.phone_010}</span>
                    </button>
                  </Fragment>
                ))}
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

/* 현황 박스 컴포넌트 — 좌/우 두 칸으로 나눠 보여준다. 업체명 클릭 = 지난 접수 내용 다시 보기 */
function SplitBox({
  icon, label, colorCls, headerCls, textCls, dotCls, left, right, showComment, onPick, onMore, onResubmit,
}: {
  icon: string; label: string
  colorCls: string; headerCls: string; textCls: string; dotCls: string
  left: { label: string; items: Prospect[]; dateKind: 'call' | 'cancel' }
  right: { label: string; items: Prospect[]; dateKind: 'call' | 'cancel' }
  showComment?: boolean
  onPick: (p: Prospect) => void
  onMore: (title: string, items: Prospect[], dateKind: 'call' | 'cancel') => void
  onResubmit?: (p: Prospect) => void
}) {
  const col = (c: typeof left) => (
    <div className="min-w-0 px-2.5 py-2">
      <p className={`text-[11px] font-bold ${textCls}`}>{c.label} <span className="text-base font-black">{c.items.length}</span><span className="text-[10px]">건</span></p>
      <div className="mt-1 space-y-1 min-h-[32px]">
        {c.items.length === 0
          ? <p className={`text-xs opacity-50 ${textCls}`}>없음</p>
          : c.items.slice(0, 5).map(p => (
            <div key={p.id} className="min-w-0">
              <button type="button" onClick={() => onPick(p)} className="flex items-start gap-1 w-full text-left hover:underline">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${dotCls}`} />
                <span className="text-xs text-gray-700 truncate">{p.company || p.ceo_name || p.phone_010}</span>
              </button>
              {showComment && p.ceo_comment && <p className="text-[10px] text-red-400 truncate pl-2.5">{p.ceo_comment}</p>}
              {onResubmit && p.status === 'rejected' && p.recording_analysis?.review?.result !== 'reject' && (
                <button type="button" onClick={() => onResubmit(p)} className="text-[10px] text-red-500 font-semibold pl-2.5 hover:underline">재심사 제출 →</button>
              )}
            </div>
          ))}
      </div>
      {c.items.length > 5 && (
        <button type="button" onClick={() => onMore(`${label} · ${c.label}`, c.items, c.dateKind)}
          className={`mt-1 text-[11px] font-bold ${textCls} underline`}>+{c.items.length - 5}건 더보기</button>
      )}
    </div>
  )
  return (
    <div className={`border-2 rounded-2xl overflow-hidden ${colorCls}`}>
      <div className={`px-4 py-2 ${headerCls}`}>
        <p className={`text-xs font-bold uppercase tracking-wide ${textCls}`}>{icon} {label}</p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-black/10">
        {col(left)}
        {col(right)}
      </div>
    </div>
  )
}
