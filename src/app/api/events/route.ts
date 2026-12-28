import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase'
import { readMeta, writeMeta } from '@/lib/eventMeta'

async function me() {
  const session = await getServerSession(authOptions)
  return session ? (session.user as { name: string; role: string }) : null
}
const deny = () => NextResponse.json({ error: '인증 필요' }, { status: 401 })

/** 대표는 전부, 직원은 본인 일정만 본다 */
export async function GET(req: NextRequest) {
  const user = await me()
  if (!user) return deny()
  const { searchParams } = new URL(req.url)
  const year = searchParams.get('year'), month = searchParams.get('month'), from = searchParams.get('from')

  let query = supabaseAdmin.from('events').select('*').order('start_date', { ascending: true })
  if (user.role !== 'ceo') query = query.eq('created_by', user.name)
  if (from) query = query.gte('end_date', from)
  if (year && month) {
    const mm = String(month).padStart(2, '0')
    const last = new Date(Date.UTC(Number(year), Number(month), 0)).toISOString().slice(0, 10)
    query = query.gte('start_date', `${year}-${mm}-01`).lte('start_date', last)
  }
  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ events: data, me: user.name })
}

function fields(body: any) {
  const allDay = body.is_allday ?? !body.start_time
  return {
    title: String(body.title).trim(),
    start_date: body.start_date,
    end_date: body.end_date && body.end_date >= body.start_date ? body.end_date : body.start_date,
    start_time: allDay ? null : (body.start_time || null),
    end_time: allDay ? null : (body.end_time || null),
    description: body.description || '',
    color: body.color || 'blue',
    is_allday: allDay,
  }
}

export async function POST(req: NextRequest) {
  const user = await me()
  if (!user) return deny()
  const body = await req.json()
  if (!body.title || !body.start_date) return NextResponse.json({ error: '제목과 날짜는 필수' }, { status: 400 })
  const row = fields(body)
  const event_type = writeMeta({ remind: body.remind ?? (row.is_allday ? 0 : 10), done: false })

  // 관리팀 방문일정: 날짜·시간을 다시 고르면 새로 쌓지 않고 앞의 것을 옮긴다
  if (/^\[(직접|간접)방문\]/.test(row.title)) {
    const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
    const { data: prev } = await supabaseAdmin.from('events').select('id').eq('title', row.title).eq('created_by', user.name).eq('source', 'local').gte('start_date', today).limit(1)
    if (prev?.length) {
      const { data, error } = await supabaseAdmin.from('events').update({ ...row, event_type }).eq('id', prev[0].id).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ event: data })
    }
  }
  const { data, error } = await supabaseAdmin.from('events').insert({ ...row, event_type, source: 'local', created_by: user.name }).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ event: data }, { status: 201 })
}

/** 본인 일정(대표는 전부)만 고치고 지울 수 있다. 구글 연동 일정은 구글에서 고친다 */
async function editable(id: string, user: { name: string; role: string }) {
  const { data } = await supabaseAdmin.from('events').select('*').eq('id', id).maybeSingle()
  if (!data || data.source !== 'local') return null
  if (user.role !== 'ceo' && data.created_by !== user.name) return null
  return data
}

// PATCH { id, ...바꿀 칸, remind?, done? }
export async function PATCH(req: NextRequest) {
  const user = await me()
  if (!user) return deny()
  const body = await req.json()
  const old = await editable(body.id, user)
  if (!old) return NextResponse.json({ error: '고칠 수 없는 일정입니다' }, { status: 403 })
  const next = { ...old, ...body }
  const meta = readMeta(old.event_type, old.is_allday)
  const { data, error } = await supabaseAdmin.from('events')
    .update({ ...fields(next), event_type: writeMeta({ remind: body.remind ?? meta.remind, done: body.done ?? meta.done }), updated_at: new Date().toISOString() })
    .eq('id', body.id).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ event: data })
}

export async function DELETE(req: NextRequest) {
  const user = await me()
  if (!user) return deny()
  const { id } = await req.json()
  if (!(await editable(id, user))) return NextResponse.json({ error: '지울 수 없는 일정입니다' }, { status: 403 })
  const { error } = await supabaseAdmin.from('events').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
