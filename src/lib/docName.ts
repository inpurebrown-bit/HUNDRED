// 고객에게 가는 파일 이름은 모두 "자료명_대표자대표님" (날짜·업체명 없음, 2026-12-01 대표 지시)
export function repName(...candidates: unknown[]): string {
  for (const c of candidates) {
    const n = String(c || '').split(/[\/(,]/)[0].replace(/[\\:*?"<>|\r\n]/g, '').replace(/\s*(대표이사|대표님|대표)$/, '').trim()
    if (n) return n
  }
  return ''
}
export function docFileName(label: string, rep: unknown, ext = 'pdf'): string {
  const base = String(label || '자료').replace(/[\\/:*?"<>|\r\n]/g, '').trim()
  const r = repName(rep)
  return `${base}${r ? '_' + r + '대표님' : ''}.${ext}`
}
