// 주황이(카톡·자료 작성 에이전트) 작업 종류 — CRM '주황이 지시' 탭, 작업 대기열 API, 주황이용 API 가 함께 쓴다.
//  where 'crm'    : 비밀통로 없이 CRM 안(고객서류 탭 기능)에서 바로 작성
//  where 'secret' : 비밀사이트(문서 메뉴판) 번호를 눌러 PDF 를 만든다. fixed 는 업체별 작성이 아닌 고정 자료(3종세트)
export type AgentKind = { key: string; label: string; where: 'crm' | 'secret'; no?: number; fixed?: boolean; hint?: string; legacy?: boolean; versioned?: boolean }

export const AGENT_KIND_LIST: AgentKind[] = [
  // 2026-12-14 개편: 연간 계획 및 자문(수행계획서+로드맵) · 경영현황 종합 진단(재무제표 분석+경영진단 통합 리포트)는 하나로 합치고, 내용이 적은 업체(lite)/많은 업체(rich) 두 버전으로 만든다.
  { key: 'annual',  label: '연간 계획 및 자문', where: 'secret', no: 13, versioned: true, hint: '컨설팅 수행계획서 + 로드맵 · 계약 후 4일차 안에 관리팀이 전달' },
  { key: 'mgmt',    label: '경영현황 종합 진단 및 진단 보고서', where: 'secret', no: 14, versioned: true, hint: '재무제표 분석 + 경영진단 통합 리포트 · 계약 후 2주 안에 전달' },
  { key: 'finance', label: '재무제표 분석', where: 'crm', legacy: true },
  { key: 'report',  label: '회사소개서(보고서)', where: 'crm', hint: '경영진단·컨설팅 보고서(고객서류 탭 보고서) — 회사소개서 작성 및 전달 단계' },
  { key: 'bizplan', label: '회사소개서(사업계획서)', where: 'crm', hint: '사업계획서 — 회사소개서 작성 및 전달 단계' },
  { key: 'jaedan',  label: '신용보증재단 스크립트', where: 'secret', no: 1 },
  { key: 'kibo',    label: '기술보증기금 스크립트', where: 'secret', no: 2 },
  { key: 'shinbo',  label: '신용보증기금 스크립트', where: 'secret', no: 3 },
  { key: 'kosmes',  label: '중진공 스크립트',       where: 'secret', no: 4 },
  { key: 'semas',   label: '소진공 스크립트',       where: 'secret', no: 5 },
  { key: 'miso',    label: '미소 스크립트',         where: 'secret', no: 6 },
  { key: 'road',    label: '로드맵',                where: 'secret', no: 7, legacy: true },
  { key: 'plan',    label: '컨설팅 수행계획서',     where: 'secret', no: 8, legacy: true },
  { key: 'g9',      label: '재무제표 핵심 가이드',  where: 'secret', no: 9, fixed: true },
  { key: 'g10',     label: '절세요령',              where: 'secret', no: 10, fixed: true },
  { key: 'g11',     label: '정부지원금·인증 로드맵', where: 'secret', no: 11, fixed: true },
  { key: 'diag',    label: '경영진단 통합 리포트',  where: 'secret', no: 12, legacy: true },
]
export const AGENT_KIND_KEYS = AGENT_KIND_LIST.map(k => k.key)

// 내부 호칭: 1~6번 자료 (대표 지시 2026-12-22). 화면 표시 전용 — label 은 고객용 파일명에도 쓰이므로 바꾸지 않는다.
export const MATERIAL_NO: Record<string, number> = { g9: 1, g10: 2, g11: 3, annual: 4, mgmt: 5, report: 6, bizplan: 6 }

// 고객이 카톡방에 올린 서류를 CRM 고객서류 탭(consulting_docs)에 넣을 때의 분류
export const CUSTOMER_DOC_TYPES = [
  'biz_reg', 'contract', 'id_card', 'biz_lease', 'home_lease', 'vehicle', 'tax_paid', 'financials', 'vat_cert',
  'patent', 'sales_data', 'insurance', 'corp_reg', 'shareholders', 'credit', 'photo', 'etc',
] as const

// '주황이 지시' 탭의 묶음 (2026-11-23 대표 지시)
//  AUTO   계약 후 2·3·4일차에 CRM 이 자동으로 작업을 만들어 주황이가 그냥 보낸다(고정 자료 3종)
//  PICK   선택해서 만들기
//  SCRIPT 기관 스크립트
//  BATCH  '자료 다 받은 걸로 간주하기' 한 번에 만들어 보낸다(서로 비슷한 내용의 문서 3개)
export const AUTO_KINDS: { key: string; day: number }[] = [{ key: 'g9', day: 2 }, { key: 'g10', day: 3 }, { key: 'g11', day: 4 }]
// 2·3·4일차 고정 자료 원본 PDF(대표 확인용) — 주황이가 보내는 내용과 같은 문서
export const AUTO_FILES: Record<string, string> = { g9: '/guides/day2_fin_guide.pdf', g10: '/guides/day3_tax_tips.pdf', g11: '/guides/day4_gov_roadmap.pdf' }
// 2026-12-14 대표 지시: 2·3·4일차 자료(g9·g10·g11)만 주황이가 고객 방에 보낸다. 나머지(연간 계획·종합 진단·회사소개서·기관 스크립트 …)는
// 만들면 관리팀방에 코멘트와 함께 파일을 올리고, 고객 방 전달은 관리팀 직원이 직접 한다 (status 'posted' = 관리팀방에 올림, 고객 전달 전).
// 고객 방에 올라간 것을 주황이가 확인하면 그때 'sent'(교부)로 바꾸고 환불·정산에서 그 단계가 차감된다.
export const ADMIN_DELIVER_KINDS = AGENT_KIND_LIST.map(k => k.key).filter(k => !['g9', 'g10', 'g11'].includes(k))
export const PICK_KINDS = ['finance', 'bizplan', 'road']
export const SCRIPT_KINDS = ['jaedan', 'kibo', 'shinbo', 'kosmes', 'semas', 'miso']
export const BATCH_KINDS = ['mgmt', 'report']   // '자료 다 받음' 체크 때 시작하는 자료
// 버전(내용이 적은 업체 / 많은 업체)이 있는 자료
export const VERSIONED_KINDS = ['annual', 'mgmt']

// 경영진단 및 자문 계약의 업무수행 3단계(별지2) ← 주황이가 어떤 자료를 보내면 해당 단계 교부로 치는지.
// 한 가지만 보내도 그 단계는 교부로 계산된다(환불·정산 탭이 이 표를 그대로 쓴다). 2026-11-26 대표 지시.
export const DIAG_STAGE_GROUPS: { name: string; pct: number; kinds: string[] }[] = [
  { name: '연간 계획 및 자문', pct: 30, kinds: ['annual', 'plan', 'road'] },
  { name: '경영현황 종합진단 및 진단보고서 전달', pct: 50, kinds: ['mgmt', 'finance', 'diag'] },
  { name: '회사소개서 작성 및 전달', pct: 20, kinds: ['report', 'bizplan'] },
]

// 자동 발송(2·3·4일차) 때 카톡방에 같이 남기는 말 — 주황이는 job.draft.comment 를 그대로 쓴다.
export const AUTO_COMMENTS: Record<string, string> = {
  g9: '대표님, 안녕하세요. 헌드레드컨설팅입니다.\n\n재무제표 핵심 가이드를 전달드립니다. 꼭 필요한 내용만 그림으로 정리했습니다.\n\n💡 한 가지만 먼저 말씀드리면, 결산은 마감 전에 점검하시는 것이 중요합니다. 가지급금이나 오래된 외상매출금은 결산이 끝난 뒤에는 정리하기 어렵기 때문입니다.\n\n부채비율 계산법처럼 헷갈리기 쉬운 부분은 예시 숫자로 풀어 두었으니 시간 되실 때 한번 확인해 보시기 바랍니다. 궁금하신 점은 이 방에 편하게 남겨 주십시오.',
  g10: '대표님, 안녕하세요. 헌드레드컨설팅입니다.\n\n오늘은 절세요령을 전달드립니다.\n\n💡 창업 감면이나 설비 투자 세액공제처럼 해당되는데도 모르고 지나치시는 경우가 많습니다. 직원 채용이나 설비 투자 계획이 있으시면 진행하시기 전에 먼저 말씀해 주십시오. 순서에 따라 챙길 수 있는 혜택이 달라집니다.\n\n개인사업자와 법인의 세금 차이도 예시로 계산해 두었습니다. 확인하시다가 궁금하신 점이 있으시면 편하게 문의해 주십시오.',
  g11: '대표님, 안녕하세요. 헌드레드컨설팅입니다.\n\n오늘은 정부지원금·인증 로드맵을 전달드립니다.\n\n💡 지원사업은 공고가 나온 뒤에 준비하면 항상 일정이 빠듯합니다. 사업계획서 기본 틀과 매출·4대보험 증빙은 미리 갖춰 두시는 것이 가장 좋은 준비입니다.\n\n어디서부터 시작해야 할지 고민되시면 말씀해 주십시오. 대표님 상황에 맞춰 순서를 함께 잡아 드리겠습니다.',
}
