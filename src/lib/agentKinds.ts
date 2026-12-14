// 주황이(카톡·자료 작성 에이전트) 작업 종류 — CRM '주황이 지시' 탭, 작업 대기열 API, 주황이용 API 가 함께 쓴다.
//  where 'crm'    : 비밀통로 없이 CRM 안(고객서류 탭 기능)에서 바로 작성
//  where 'secret' : 비밀사이트(문서 메뉴판) 번호를 눌러 PDF 를 만든다. fixed 는 업체별 작성이 아닌 고정 자료(3종세트)
export type AgentKind = { key: string; label: string; where: 'crm' | 'secret'; no?: number; fixed?: boolean; hint?: string }

export const AGENT_KIND_LIST: AgentKind[] = [
  { key: 'finance', label: '재무제표 분석', where: 'crm' },
  { key: 'report',  label: '보고서',        where: 'crm', hint: '경영진단·컨설팅 보고서(고객서류 탭 보고서)' },
  { key: 'bizplan', label: '사업계획서',    where: 'crm' },
  { key: 'jaedan',  label: '신용보증재단 스크립트', where: 'secret', no: 1 },
  { key: 'kibo',    label: '기술보증기금 스크립트', where: 'secret', no: 2 },
  { key: 'shinbo',  label: '신용보증기금 스크립트', where: 'secret', no: 3 },
  { key: 'kosmes',  label: '중진공 스크립트',       where: 'secret', no: 4 },
  { key: 'semas',   label: '소진공 스크립트',       where: 'secret', no: 5 },
  { key: 'miso',    label: '미소 스크립트',         where: 'secret', no: 6 },
  { key: 'road',    label: '로드맵',                where: 'secret', no: 7 },
  { key: 'plan',    label: '컨설팅 수행계획서',     where: 'secret', no: 8 },
  { key: 'g9',      label: '재무제표 핵심 가이드',  where: 'secret', no: 9, fixed: true },
  { key: 'g10',     label: '절세요령',              where: 'secret', no: 10, fixed: true },
  { key: 'g11',     label: '정부지원금·인증 로드맵', where: 'secret', no: 11, fixed: true },
  { key: 'diag',    label: '경영진단 통합 리포트',  where: 'secret', no: 12 },
]
export const AGENT_KIND_KEYS = AGENT_KIND_LIST.map(k => k.key)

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
export const PICK_KINDS = ['finance', 'bizplan', 'road']
export const SCRIPT_KINDS = ['jaedan', 'kibo', 'shinbo', 'kosmes', 'semas', 'miso']
export const BATCH_KINDS = ['report', 'diag', 'plan']

// 경영진단 및 자문 계약의 업무수행 3단계(별지2) ← 주황이가 어떤 자료를 보내면 해당 단계 교부로 치는지.
// 한 가지만 보내도 그 단계는 교부로 계산된다(환불·정산 탭이 이 표를 그대로 쓴다). 2026-11-26 대표 지시.
export const DIAG_STAGE_GROUPS: { name: string; pct: number; kinds: string[] }[] = [
  { name: '경영현황 종합진단 및 진단보고서 전달', pct: 50, kinds: ['finance', 'report', 'diag'] },
  { name: '회사소개서 작성 및 전달', pct: 20, kinds: ['bizplan'] },
  { name: '연간 계획 및 자문', pct: 30, kinds: ['plan', 'road'] },
]

// 자동 발송(2·3·4일차) 때 카톡방에 같이 남기는 말 — 주황이는 job.draft.comment 를 그대로 쓴다.
export const AUTO_COMMENTS: Record<string, string> = {
  g9: '대표님, 안녕하세요 :) 헌드레드컨설팅이에요.\n\n재무제표라고 하면 벌써 머리가 아프시죠? 그래서 꼭 필요한 것만 그림처럼 정리해 봤어요.\n\n💡 팁 하나만 먼저 드리면, 결산은 끝나기 전에 점검하시는 게 정말 중요해요. 가지급금이나 오래 묵은 외상매출금은 결산이 끝난 뒤에는 손대기가 어렵거든요.\n\n부채비율 계산법처럼 헷갈리기 쉬운 것도 예시 숫자로 풀어 두었으니, 커피 한 잔 하시면서 가볍게 넘겨 보세요. 궁금한 부분은 이 방에 편하게 남겨 주세요!',
  g10: '대표님, 안녕하세요 :)\n\n오늘은 아는 만큼 지킬 수 있는 절세 이야기를 가져왔어요.\n\n💡 창업 감면이나 설비 투자 환급처럼, 해당이 되는데도 몰라서 놓치시는 경우가 꽤 많아요. 특히 직원 채용이나 설비 투자 계획이 있으시면 하시기 전에 한 번 말씀해 주세요. 순서에 따라 챙길 수 있는 게 달라져요.\n\n개인과 법인 세금이 얼마나 차이 나는지도 예시로 계산해 두었어요. 읽다가 헷갈리는 게 있으면 편하게 물어봐 주세요!',
  g11: '대표님, 안녕하세요 :)\n\n오늘은 정부지원금과 인증의 큰 흐름을 정리해서 보내드려요.\n\n💡 지원사업은 공고가 뜬 뒤에 준비하면 늘 빠듯해요. 사업계획서 뼈대와 매출·4대보험 증빙은 미리 쌓아 두시는 게 가장 좋은 준비예요.\n\n"우리는 뭐부터 해야 하지?" 싶으시면 편하게 물어봐 주세요. 대표님 상황에 맞춰 순서를 같이 잡아 드릴게요 :)',
}
