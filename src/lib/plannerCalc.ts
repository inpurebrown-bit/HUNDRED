// 대표 플래너 계산
//  제후(영업) 매출 → 윤지(관리) 매출 → 인건비 → 회사 손익 → 대표 손익 → 채용 시점
//  회사 손익 = 총 매출 − 영업 인센 − 관리실장(기본급+총 매출 5%) − 발굴 기본급 − 영업팀장 − 모자란 DB 구입 − 임대·관리비 − 고정·기타 − 세금
//  대표 손익 = 회사 손익 − (카드값 + 월세 + 대출 + 기타 이자)
import { tierRate, V2 } from './payrollV2'

export interface Assumptions {
  opsBase: number       // 관리실장 기본급
  chiefRate: number     // 관리실장 총 매출 인센율
  digBase: number       // 발굴 1명 월 지급
  taxRate: number       // 세금 (매출 대비)
  card: number          // 카드값
  living: number        // 월세
  extraInterest: number // 대출 현황 밖 이자·할부
  marry: number         // 결혼 모을돈
  expand: number        // 사무실 확장 모을돈
  dbPerSales: number    // 영업 1명이 한 달에 쓰는 DB
  dbPrice: number       // DB 1건 구입가
  newSalesRev: number   // 새 영업 1명의 월 선금 매출 가정
  setupPerHead: number  // 1명 뽑을 때 책상·PC
  leaderBase: number    // 영업팀장 기본급
  leaderRate: number    // 영업팀장 팀 매출 인센율
}

export const DEFAULT_ASM: Assumptions = {
  opsBase: 1500000, chiefRate: 0.05, digBase: 2100000, taxRate: 0.10,
  card: 3000000, living: 650000, extraInterest: 217000, marry: 3000000, expand: 4000000,
  dbPerSales: 45, dbPrice: 40000, newSalesRev: 5000000, setupPerHead: 380000,
  leaderBase: 2000000, leaderRate: 0.03,
}

/** CRM 기록에서 뽑은 통계값 (대표가 직접 고치면 그 값) */
export interface Stats {
  opsRatio: number   // 영업 매출 1원당 관리 매출
  office: number     // 임대·관리비
  etc: number        // 고정비 + 기타 지출 월 평균
  loan: number       // 대출 월 납부
  digPer: number     // 발굴 1명 월 승인 DB
}

export interface Team {
  jehu: number       // 제후(첫 영업) 월 선금 매출
  sales: number      // 영업 인원 (제후 포함)
  dig: number        // 발굴 인원
  leader: boolean    // 영업팀장 보수 포함
}

export interface PlanResult {
  salesRev: number; opsRev: number; rev: number
  jehuRate: number
  salesPay: number; opsPay: number; digPay: number; leaderPay: number; pay: number
  dbNeed: number; dbSupply: number; dbCost: number
  office: number; etc: number; tax: number
  company: number    // 회사 손익
  personal: number
  mine: number       // 대표 손익
  goals: number
  final: number      // 모을 돈까지 떼고
}

export function calcPlan(a: Assumptions, s: Stats, t: Team): PlanResult {
  const others = Math.max(0, t.sales - 1)
  const jehu = t.sales > 0 ? t.jehu : 0
  const salesRev = jehu + others * a.newSalesRev
  const opsRev = salesRev * s.opsRatio
  const rev = salesRev + opsRev
  const salesPay = jehu * tierRate(jehu) + others * a.newSalesRev * tierRate(a.newSalesRev)
  const opsPay = a.opsBase + rev * a.chiefRate
  const digPay = t.dig * a.digBase
  const leaderPay = t.leader ? a.leaderBase + salesRev * a.leaderRate : 0
  const pay = salesPay + opsPay + digPay + leaderPay
  const dbNeed = t.sales * a.dbPerSales
  const dbSupply = t.dig * s.digPer
  const dbCost = Math.max(0, dbNeed - dbSupply) * a.dbPrice
  const tax = rev * a.taxRate
  const company = rev - pay - dbCost - s.office - s.etc - tax
  const personal = a.card + a.living + s.loan + a.extraInterest
  const mine = company - personal
  const goals = a.marry + a.expand
  return { salesRev, opsRev, rev, jehuRate: tierRate(jehu), salesPay, opsPay, digPay, leaderPay, pay, dbNeed, dbSupply, dbCost, office: s.office, etc: s.etc, tax, company, personal, mine, goals, final: mine - goals }
}

const STEP = 500000
const MAX = 100_000_000
/** 대표 손익이 need 이상이 되는 최소 제후 매출 (50만원 단위). 없으면 null */
export function minJehu(a: Assumptions, s: Stats, t: Team, need: number): number | null {
  for (let j = 0; j <= MAX; j += STEP) if (calcPlan(a, s, { ...t, jehu: j }).mine >= need) return j
  return null
}

export interface HirePlan {
  now: PlanResult
  after: PlanResult        // 뽑고 자리 잡은 뒤
  ramp: number             // 자리 잡기 전 한 달에 더 나가는 돈
  fund: number             // 뽑기 전에 모아 둘 돈
  gain: number             // 자리 잡은 뒤 대표 손익 변화
  needJehu: number | null  // 매달 적자 없이 버티려면 필요한 제후 매출
  monthsToFund: number | null // 지금 손익으로 그 돈이 모이는 데 걸리는 개월 (0 = 지금 가능)
  canAfford: boolean       // 버티는 동안 대표 손익이 0 이상
}

export function planHire(a: Assumptions, s: Stats, team: Team, kind: 'sales' | 'dig', n: number, cash: number, rampMonths: number): HirePlan {
  const next: Team = kind === 'sales' ? { ...team, sales: team.sales + n } : { ...team, dig: team.dig + n }
  const now = calcPlan(a, s, team)
  const after = calcPlan(a, s, next)
  const leaderAdd = after.leaderPay && !now.leaderPay ? after.leaderPay : 0
  const ramp = n * (kind === 'sales' ? V2.stipend : a.digBase) + leaderAdd
  const fund = ramp * rampMonths + n * a.setupPerHead
  const needJehu = minJehu(a, s, team, ramp)
  const lack = Math.max(0, fund - cash)
  const monthsToFund = lack === 0 ? 0 : now.mine > 0 ? Math.ceil(lack / now.mine) : null
  return { now, after, ramp, fund, gain: after.mine - now.mine, needJehu, monthsToFund, canAfford: now.mine - ramp >= 0 }
}
