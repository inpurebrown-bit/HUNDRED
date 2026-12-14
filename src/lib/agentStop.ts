import { supabaseAdmin } from '@/lib/supabase'

// 주황이 비상 정지 — 켜져 있는 동안 주황이 API 는 새 작업을 내주지 않고 claim·승인·완료 표시를 거절한다 (대표 지시 2026-12-14)
const KEY = 'agent_stop'
export type StopState = { on: boolean; at?: string; by?: string }

export async function getStop(): Promise<StopState> {
  const { data } = await supabaseAdmin.from('settings').select('value').eq('key', KEY).single()
  const v: any = data?.value || {}
  return { on: !!v.on, at: v.at, by: v.by }
}
export async function setStop(on: boolean, by: string) {
  const value = { on, at: new Date().toISOString(), by }
  return supabaseAdmin.from('settings').upsert({ key: KEY, value }, { onConflict: 'key' })
}
