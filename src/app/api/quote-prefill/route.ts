import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'

// ismweb(quote-web) 견적서 기업현황 자동 채우기 — hc-001(우리 회사) 전용 (12/10 대표 지시)
//  GET ?phone=010-0000-0000   헤더 x-quote-token = QUOTE_PREFILL_TOKEN (quote-web 서버만 알고 있음)
//  인콜카드(영업) 위에 관리팀 인콜일지를 덮어 읽고, 견적서 규격(백만원·년·명·선택값)으로 바꿔 돌려준다.
//  못 찾은 칸은 missing 에 넣는다(화면이 빨간색으로 표시).
import { computePrefill } from '@/lib/quotePrefill'
export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const tok = req.headers.get('x-quote-token') || ''
  if (!process.env.QUOTE_PREFILL_TOKEN || tok !== process.env.QUOTE_PREFILL_TOKEN) return NextResponse.json({ error: '권한 없음' }, { status: 401 })
  const digits = (new URL(req.url).searchParams.get('phone') || '').replace(/\D/g, '')
  if (digits.length < 9) return NextResponse.json({ error: '전화번호를 확인해 주세요' }, { status: 400 })
  const dashed = digits.length === 11 ? `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}` : digits.length === 10 ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}` : digits

  const cu = (await supabaseAdmin.from('customers').select('id, name, phone, details').or(`phone.eq.${digits},phone.eq.${dashed}`).order('created_at', { ascending: false }).limit(1)).data?.[0]
  if (!cu) return NextResponse.json({ found: false })
  const oc = (await supabaseAdmin.from('ops_cases').select('details').eq('customer_id', cu.id).limit(1)).data?.[0]
  const { out, src, company, ij, cd } = computePrefill(cu, oc)
  const FIELDS = ['reg', 'type', 'years', 'sales', 'profit', 'rdn', 'labor', 'patents', 'invest', 'industry', 'want', 'debt', 'guar', 'dr', 'export', 'redo', 'sales_drop', 'nice', 'emp', 'gender', 'age', 'region', 'bench', 'arrears']
  return NextResponse.json({
    found: true,
    customer: { name: company || cu.name, rep: ij.representative || cu.name, phone: cu.phone, manager: String(cd.sales_user_name || '').replace(/\s*(팀장|실장|대리|사원|주임|과장|부장|이사)\s*$/, '').trim() },
    in: out, src,
    missing: FIELDS.filter(k => !(k in out)),
  })
}
