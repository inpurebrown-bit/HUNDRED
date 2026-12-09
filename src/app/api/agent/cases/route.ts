import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { agentGuard } from '@/lib/agentAuth'

// 주황이 전용: 카톡방 이름 또는 업체명으로 관리팀 카드(case_id) 찾기. GET /api/agent/cases?room=…  또는 ?q=업체명
// 법인 표기((주)·주)·㈜·주식회사 …)가 앞에 있든 뒤에 있든, 띄어쓰기·'대표님'이 있든 없든 같은 이름으로 본다
const norm = (s: any) => String(s || '').toLowerCase().replace(/주식회사|유한회사|유한책임회사|합자회사|\(주\)|\(유\)|\(사\)|㈜|주\)|\(주|주\.|대표님|대표/g, '').replace(/[\s()\[\].,·\-_/]+/g, '')

export async function GET(req: NextRequest) {
  const g = agentGuard(req); if (g) return g
  const sp = new URL(req.url).searchParams
  const room = norm(sp.get('room')), q = norm(sp.get('q'))
  if (!room && !q) return NextResponse.json({ error: 'room 또는 q 필요' }, { status: 400 })
  let all: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin.from('ops_cases').select('*').range(from, from + 999)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    all = all.concat(data || [])
    if (!data || data.length < 1000) break
  }
  const ids = [...new Set(all.map(c => c.customer_id).filter(Boolean))]
  const names: Record<string, { name: string; company: string; contract_date: string }> = {}
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabaseAdmin.from('customers').select('id, name, details').in('id', ids.slice(i, i + 200))
    for (const c of data || []) names[c.id] = { name: c.name || '', company: c.details?.company || '', contract_date: String(c.details?.contract_date || '').slice(0, 10) }
  }
  const hits = all.map(c => ({ case_id: c.id, company: names[c.customer_id]?.company || c.details?.company || c.customer_name || '', representative: names[c.customer_id]?.name || c.customer_name || '', kakao_room: c.details?.kakao_room || '', biz_name: c.details?.biz_name || '', ops_user: c.ops_user_name || c.details?.ops_user_name || '', stage: c.stage || '', contract_date: names[c.customer_id]?.contract_date || '' }))
    .filter(h => {
      const co = norm(h.company), rep = norm(h.representative), biz = norm(h.biz_name)
      if (room && norm(h.kakao_room) === room) return true
      if (!q) return false
      if (co.includes(q) || rep.includes(q) || biz.includes(q) || norm(h.kakao_room).includes(q)) return true
      // 방 제목 전체("주)오스탈레띠 박원석대표님")를 넣어도 업체명과 대표 이름이 모두 들어 있으면 같은 업체
      const hasCo = (co.length >= 2 && q.includes(co)) || (biz.length >= 2 && q.includes(biz))
      return hasCo && rep.length >= 2 && q.includes(rep)
    })
    .slice(0, 20)
  return NextResponse.json({ cases: hits })
}
