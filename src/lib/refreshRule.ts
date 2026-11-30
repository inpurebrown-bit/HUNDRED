/**
 * 켜 둔 CRM 화면을 언제 새로고침할지 (2026-11-30 대표 지시: 예전 화면으로 저장해 덮어쓰는 일 방지)
 *  - 매일 23:00(KST): 그 시각 전에 열린 화면은 전부 새로고침. 절전에서 깨어난 PC 도 깨는 즉시 새로고침
 *  - 낮에 새 버전이 배포되면: 입력 중이 아니면 새로고침, 입력 중이면 안내 띠만
 */
export const NIGHT_HOUR_KST = 23
const KST = 9 * 3600 * 1000
const DAY = 24 * 3600 * 1000

/** now 기준으로 가장 최근에 지난 밤 11시(KST)의 시각 */
export function lastNightCut(now: number): number {
  const day = Math.floor((now + KST) / DAY) * DAY
  const cut = day + NIGHT_HOUR_KST * 3600 * 1000 - KST
  return cut <= now ? cut : cut - DAY
}

export type RefreshAction = 'reload' | 'ask' | 'none'

export function refreshAction(o: { now: number; openedAt: number; versionChanged: boolean; typing: boolean; idleMs: number }): RefreshAction {
  if (o.openedAt < lastNightCut(o.now)) return 'reload'
  if (!o.versionChanged) return 'none'
  return !o.typing && o.idleMs >= 2 * 60 * 1000 ? 'reload' : 'ask'
}
