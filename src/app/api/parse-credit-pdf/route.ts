import { NextRequest, NextResponse } from 'next/server'
import { parseCreditBuffer } from '@/lib/creditParse'

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'no file' }, { status: 400 })
    const r = await parseCreditBuffer(Buffer.from(await file.arrayBuffer()), true)
    return NextResponse.json(r)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
