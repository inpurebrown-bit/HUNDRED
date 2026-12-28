// 일정의 알림·완료 상태는 events.event_type 한 칸에 적는다 (예: "etc", "r30", "r10;done")
export interface EventMeta { remind: number; done: boolean }   // remind: 몇 분 전 알림, -1 = 알림 끔

export function readMeta(eventType: string | null | undefined, allDay: boolean): EventMeta {
  const s = String(eventType || '')
  const m = s.match(/r(-?\d+)/)
  return { remind: m ? Number(m[1]) : (allDay ? 0 : 10), done: /(^|;)done/.test(s) }
}
export function writeMeta(meta: EventMeta): string {
  return `r${meta.remind}${meta.done ? ';done' : ''}`
}
