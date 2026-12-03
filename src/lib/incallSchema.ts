// 인콜일지 "넓게 보기" 항목 정의 — 영업팀·대표·관리팀·인쇄가 같은 목록을 쓴다.
// 값은 모두 customers.details 에 문자열로 저장된다. (체크 여러 개는 쉼표로 이은 글)

export type FieldType = 'text' | 'long' | 'choice' | 'multi' | 'date' | 'asset'

export interface IField {
  key: string
  label: string
  type?: FieldType            // 기본 text
  options?: string[]          // choice / multi
  placeholder?: string
  w?: number                  // 6칸 중 차지하는 칸 수 (기본 3)
  core?: boolean              // 핵심 — 파랗게 강조, 비어 있으면 탭에 빨간 점
  assetKey?: 'home' | 'biz'   // type 'asset' 일 때 asset_{kind}_type/value
}
export interface IGroup { title: string; cols?: number; fields: IField[] }
export interface ITab { id: string; label: string; color: string; groups: IGroup[] }
export interface ISide {
  id: string; title: string; hint: string
  color: string; bg: string; border: string   // 구역 색
  auto: (d: Record<string, any>) => boolean   // 이 업체에 해당하면 자동으로 펼침
  groups: IGroup[]
}

const YN = ['有', '無']

// ── 왼쪽 탭 ─────────────────────────────────────────────────────────────
export const LEFT_TABS: ITab[] = [
  {
    id: 'basic', label: '기본조건', color: '#0b2140',
    groups: [
      { title: '업체·대표자', fields: [
        { key: 'company', label: '업체명', core: true },
        { key: 'name', label: '대표자', core: true },
        { key: 'phone', label: '연락처', core: true },
        { key: 'region', label: '지역(사업장 위치)' },
        { key: 'reception_date', label: '접수일', type: 'date' },
        { key: 'corp_type', label: '법인 / 개인', type: 'choice', options: ['법인', '개인'], core: true },
      ] },
      { title: '사업 내용', fields: [
        { key: 'business_type', label: '업태 / 업종', core: true },
        { key: 'years_in_business', label: '업력' },
        { key: 'founded_date', label: '창업일(개업일)' },
        { key: 'employee_count', label: '직원수' },
        { key: 'insured_count', label: '4대보험 가입 인원' },
        { key: 'real_work', label: '실제업무', type: 'long', w: 6, core: true },
      ] },
      { title: '매출', cols: 5, fields: [
        { key: 'revenue_2026', label: '26년(월)', w: 1 },
        { key: 'revenue_2025', label: '25년', w: 1, core: true },
        { key: 'revenue_2024', label: '24년', w: 1 },
        { key: 'revenue_2023', label: '23년', w: 1 },
        { key: 'revenue_2022', label: '22년', w: 1 },
      ] },
      { title: '대표자 정보', cols: 6, fields: [
        { key: 'gender', label: '성별', type: 'choice', options: ['남', '여'], w: 2 },
        { key: 'age', label: '나이', w: 2 },
        { key: 'marital', label: '혼인여부', type: 'choice', options: ['기혼', '미혼'], w: 2 },
        { key: 'kids', label: '자녀', w: 2 },
        { key: 'career', label: '동종업 경력', w: 4 },
      ] },
      { title: '자금', fields: [
        { key: 'required_funds', label: '필요자금', core: true },
        { key: 'fund_purpose', label: '용도' },
      ] },
    ],
  },
  {
    id: 'credit', label: '신용', color: '#7c3aed',
    groups: [
      { title: '신용점수', fields: [
        { key: 'credit_kcb', label: 'KCB 점수', core: true },
        { key: 'credit_nice', label: 'NICE 점수', core: true },
      ] },
      { title: '체납 · 사고', fields: [
        { key: 'tax_status', label: '체납 내역 (해당 항목 체크)', type: 'multi', w: 6, core: true,
          options: ['국세', '지방세', '카드', '종소세', '원천세', '부가세', '4대보험', '그 외 기타'] },
        { key: 'tax_office', label: '세무서(연락처)' },
        { key: 'rehab', label: '회생 여부', type: 'choice', options: YN },
        { key: 'other_biz', label: '별도 사업자', type: 'choice', options: YN },
      ] },
      { title: '기대출', fields: [
        { key: 'loan_kibo', label: '기보 대출' },
        { key: 'loan_shinbo', label: '신보 대출' },
        { key: 'loan_jaedan', label: '재단 대출' },
        { key: 'loan_jinjong', label: '중진공' },
        { key: 'loan_sojin', label: '소진공' },
        { key: 'loan_other', label: '신용 / 담보 (기타)' },
        { key: 'loan_mortgage', label: '담보 대출' },
        { key: 'loan_household', label: '가계 대출' },
        { key: 'loan_total', label: '기대출 합계', core: true },
      ] },
      { title: '재무 비율', fields: [
        { key: 'debt_ratio', label: '부채비율' },
        { key: 'interest_cover', label: '이자보상배수' },
      ] },
    ],
  },
  {
    id: 'asset', label: '자산', color: '#0f766e',
    groups: [
      { title: '부동산', fields: [
        { key: 'asset_home', label: '자택', type: 'asset', assetKey: 'home', w: 6, core: true },
        { key: 'asset_biz', label: '사업장', type: 'asset', assetKey: 'biz', w: 6, core: true },
      ] },
      { title: '그 밖의 자산', fields: [
        { key: 'asset_other', label: '기타 자산 (차량·주식 등)', w: 6 },
        { key: 'assets', label: '보유자산 (진기·사무실)', w: 6 },
        { key: 'invest_cost', label: '사업에 투자한 비용' },
        { key: 'tools', label: '기계 / 도구 (스마트기기)' },
        { key: 'machine_factory', label: '기계 / 공장' },
        { key: 'machine_docs', label: '기계 증빙' },
      ] },
    ],
  },
  {
    id: 'etc', label: '기타', color: '#b45309',
    groups: [
      { title: '고객관리', fields: [
        { key: 'crm_tools', label: '고객관리 도구', type: 'multi', w: 6, options: ['데이터베이스', '홈페이지', '예약시스템', 'POS', '기타'] },
        { key: 'crm_sw', label: '고객관리 S/W', type: 'choice', options: YN },
      ] },
      { title: '수출', fields: [
        { key: 'export_hire', label: '직원 채용 예정' },
        { key: 'export_proof', label: '수출실적 증명' },
      ] },
      { title: '메모', fields: [
        { key: 'special_note', label: '특이사항', type: 'long', w: 6 },
        { key: 'solution', label: '솔루션', type: 'long', w: 6 },
      ] },
    ],
  },
]

// ── 오른쪽 해당업종 구역 ────────────────────────────────────────────────
export const SIDE_SECTIONS: ISide[] = [
  {
    id: 'corp', title: '법인이라면', hint: '법인사업자만 작성',
    color: '#463a63', bg: '#f0ecf5', border: '#8a7fa3',
    auto: d => d.corp_type === '법인',
    groups: [
      { title: '대표 · 경영', fields: [
        { key: 'corp_real_mgr', label: '실제 경영자 따로 있음', type: 'choice', options: YN },
        { key: 'corp_major', label: '최대주주' },
        { key: 'corp_rep_type', label: '대표 형태', type: 'choice', options: ['단독', '공동', '각자'] },
        { key: 'corp_rep_change', label: '최근 1년 대표자 변경', type: 'choice', options: YN },
        { key: 'corp_exec_issue', label: '임원 사고', type: 'choice', options: YN },
      ] },
      { title: '관계회사', fields: [
        { key: 'rel_has', label: '관계회사 유 / 무', type: 'choice', options: YN, core: true },
        { key: 'rel_rep', label: '관계회사 대표자' },
        { key: 'rel_holder', label: '관계회사 주주 여부', type: 'choice', options: YN },
        { key: 'rel_trade', label: '서로 매입·매출', type: 'choice', options: YN },
        { key: 'rel_tax', label: '관계회사 세금체납', type: 'choice', options: YN },
        { key: 'rel_fs', label: '관계회사 재무제표 확인', type: 'choice', options: ['받음', '요청', '없음'] },
      ] },
      { title: '재무제표', fields: [
        { key: 'fs_profit', label: '영업이익', type: 'choice', options: ['흑자', '적자'], core: true },
        { key: 'fs_capital', label: '자본금 (5천 이상?)' },
        { key: 'fs_increase', label: '3년간 증자' },
        { key: 'fs_suspense', label: '가수금 / 가지급금' },
        { key: 'fs_debt', label: '단기 / 장기 차입금', w: 6 },
      ] },
    ],
  },
  {
    id: 'mfg', title: '제조업이라면', hint: '제조·생산 업체만 작성',
    color: '#6b5420', bg: '#faf3e3', border: '#b8995a',
    auto: d => /제조|생산|가공|공장|조립|OEM|ODM/i.test(String(d.business_type || '')),
    groups: [
      { title: '생산 방식', fields: [
        { key: 'mfg_mode', label: '제작 방식', type: 'choice', options: ['시장', '주문'] },
        { key: 'mfg_oem', label: '직접 / OEM / ODM', type: 'choice', options: ['직접', 'OEM', 'ODM'] },
        { key: 'mfg_sales', label: '판매처', type: 'choice', options: ['B2B', 'B2C'] },
        { key: 'mfg_sales_note', label: '판매처 내용' },
      ] },
      { title: '기계 · 공장 (가격 증빙)', fields: [
        { key: 'mfg_equip', label: '설비 종류', core: true },
        { key: 'mfg_price', label: '설비 가격', core: true },
        { key: 'mfg_proof', label: '가격 증빙 가능', type: 'choice', options: ['가능', '일부', '불가'], core: true },
        { key: 'mfg_trade', label: '거래 내역' },
        { key: 'mfg_factory', label: '공장', type: 'choice', options: ['자가', '임차'] },
        { key: 'mfg_factory_val', label: '공장 시세 / 보증금' },
      ] },
      { title: '특허 · 매출 비중', fields: [
        { key: 'patent_has', label: '특허 보유', type: 'choice', options: YN, core: true },
        { key: 'mfg_ratio_oem', label: '제품매출 비중 OEM %', w: 2 },
        { key: 'mfg_ratio_odm', label: 'ODM %', w: 2 },
        { key: 'mfg_ratio_etc', label: '기타 %', w: 2 },
      ] },
    ],
  },
  {
    id: 'ict', title: '정보통신업이라면', hint: '소프트웨어·IT 업체만 작성',
    color: '#1f3558', bg: '#eaf0f8', border: '#6d83a8',
    auto: d => /정보|통신|소프트|SW|S\/W|IT|앱|플랫폼|개발|프로그램/i.test(String(d.business_type || '')),
    groups: [
      { title: '개발', fields: [
        { key: 'ict_stage', label: '개발 단계', type: 'choice', options: ['전', '중', '후'] },
        { key: 'ict_team', label: '제작팀', type: 'choice', options: ['자체', '외주'] },
        { key: 'ict_plan', label: '사업화 계획', w: 6 },
        { key: 'ict_title', label: '제목 및 진도율', w: 6 },
      ] },
      { title: '인력 · 매출', fields: [
        { key: 'ict_staff', label: '인력 / 경력' },
        { key: 'ict_revenue', label: '발생매출', type: 'choice', options: ['자점', '대여'] },
        { key: 'ict_real', label: '실물 확인', type: 'choice', options: YN },
      ] },
    ],
  },
  {
    id: 'ip', title: '특허 · 연구소 · 인증', hint: '있으면 작성',
    color: '#0f4c5c', bg: '#e6f2f4', border: '#5b9aa8',
    auto: d => !!String(d.patent || '').trim() || d.patent_has === '有' || d.lab_has === '有',
    groups: [
      { title: '특허 (상표권·실용신안·디자인권)', fields: [
        { key: 'patent', label: '내용', w: 6 },
        { key: 'patent_reg', label: '등록원' },
        { key: 'patent_effect', label: '매출 영향' },
        { key: 'patent_owner', label: '특허권자' },
        { key: 'patent_grade', label: '등급' },
        { key: 'patent_value', label: '가치평가', type: 'choice', options: YN },
        { key: 'patent_has', label: '특허 보유', type: 'choice', options: YN },
      ] },
      { title: '연구소 · 인증', fields: [
        { key: 'lab_has', label: '기업부설연구소', type: 'choice', options: YN },
        { key: 'lab_staff', label: '연구전담요원 수' },
        { key: 'certs', label: '보유 인증', type: 'multi', w: 6, options: ['벤처', '이노비즈', '메인비즈', 'ISO', '기술평가'] },
      ] },
    ],
  },
]

// ── 화면에 쓰이는 모든 키 ───────────────────────────────────────────────
export function allSchemaKeys(): string[] {
  const keys = new Set<string>()
  const add = (gs: IGroup[]) => gs.forEach(g => g.fields.forEach(f => {
    if (f.type === 'asset') { keys.add(`asset_${f.assetKey}_type`); keys.add(`asset_${f.assetKey}_value`) } else keys.add(f.key)
  }))
  LEFT_TABS.forEach(t => add(t.groups))
  SIDE_SECTIONS.forEach(s => add(s.groups))
  return Array.from(keys)
}

// 읽기 화면·인쇄용: 값이 들어 있는 항목만 "구역 → 라벨/값" 으로 뽑는다
export function filledSections(d: Record<string, any>): { title: string; color: string; fields: { label: string; value: string }[] }[] {
  const out: { title: string; color: string; fields: { label: string; value: string }[] }[] = []
  const val = (f: IField): string => {
    if (f.type === 'asset') {
      const t = d[`asset_${f.assetKey}_type`]; const v = d[`asset_${f.assetKey}_value`]
      return t === 'owned' ? `자가 · 시세 ${v || '—'}` : t === 'rented' ? `임차 · 보증금 ${v || '—'}` : ''
    }
    return String(d[f.key] ?? '').trim()
  }
  const collect = (title: string, color: string, gs: IGroup[]) => {
    const fields = gs.flatMap(g => g.fields).map(f => ({ label: f.label, value: val(f) })).filter(x => x.value)
    if (fields.length) out.push({ title, color, fields })
  }
  // 기존 인콜일지 화면에 이미 있는 항목은 빼고, 새로 생긴 항목만 보여준다
  const OLD = new Set(['company', 'name', 'phone', 'region', 'reception_date', 'business_type', 'real_work', 'founded_date', 'years_in_business', 'employee_count', 'insured_count',
    'revenue_2026', 'revenue_2025', 'revenue_2024', 'revenue_2023', 'loan_kibo', 'loan_shinbo', 'loan_jaedan', 'loan_jinjong', 'loan_sojin', 'loan_other', 'loan_household', 'loan_total',
    'credit_kcb', 'credit_nice', 'tax_status', 'asset_home', 'asset_biz', 'asset_other', 'assets', 'machine_factory', 'machine_docs', 'required_funds', 'special_note', 'solution', 'patent'])
  LEFT_TABS.forEach(t => collect(t.label, t.color, t.groups.map(g => ({ ...g, fields: g.fields.filter(f => !OLD.has(f.key)) }))))
  SIDE_SECTIONS.forEach(s => collect(s.title, s.color, s.groups.map(g => ({ ...g, fields: g.fields.filter(f => !OLD.has(f.key)) }))))
  return out
}
