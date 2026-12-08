import { supabaseAdmin } from '@/lib/supabase'

// 2·3·4일차 자료(g9·g10·g11)가 한 번이라도 나가면 카드의 '자료' 표시를 끈다 (대표 지시 2026-12-08)
export const DAY_KINDS = ['g9', 'g10', 'g11']

export async function markConsultingSent(caseId: string, kind: string) {
  if (!DAY_KINDS.includes(kind) || !caseId) return
  const { data } = await supabaseAdmin.from('ops_cases').select('details').eq('id', caseId).single()
  if (!data) return
  const d: any = data.details || {}
  if (!d.consulting_sent) await supabaseAdmin.from('ops_cases').update({ details: { ...d, consulting_sent: true } }).eq('id', caseId)
}
