// 사업자등록증(증명서) 파일에서 상호·사업자번호를 AI로 읽는다. 문서 표지·본문 상호가 CRM 업체명(메모 섞임)과 달라 "문서에 업체명이 없음" 검사에 걸리던 문제 해결용 (2026-12-21)
export async function readBizReg(url: string, fileName: string): Promise<{ name: string; no: string } | null> {
  if (!process.env.GEMINI_API_KEY || !url) return null
  try {
    const ext = (fileName.split('.').pop() || '').toLowerCase()
    const mime = ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : /jpe?g/.test(ext) ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ''
    if (!mime) return null
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer())
    if (buf.length > 15e6) return null
    const { GoogleGenerativeAI } = await import('@google/generative-ai')
    const g = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
    for (const model of [process.env.GEMINI_AUDIO_MODEL, 'gemini-3.5-flash', 'gemini-3.1-flash-lite'].filter(Boolean) as string[]) {
      try {
        const r = await g.getGenerativeModel({ model }).generateContent([{ inlineData: { mimeType: mime, data: buf.toString('base64') } }, '사업자등록증(또는 사업자등록 증명서)이다. 상호(법인명)와 사업자등록번호만 JSON 한 줄로 답해라. 형식: {"name":"상호","no":"000-00-00000"}. 읽을 수 없으면 {"name":"","no":""}. 설명 금지.'])
        const m = r.response.text().match(/\{[\s\S]*\}/); if (!m) continue
        const j = JSON.parse(m[0]); const name = String(j.name || '').trim().slice(0, 60), no = String(j.no || '').replace(/[^0-9-]/g, '')
        if (name) return { name, no }
      } catch { /* 다음 모델 */ }
    }
  } catch { /* 읽기 실패 → 기존 방식 */ }
  return null
}
