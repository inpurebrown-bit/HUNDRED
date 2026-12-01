// 영업팀이 계약을 넘길 때 반드시 붙이는 서류. 관리팀 카드의 고객서류 탭에 같은 키로 들어간다
export const HANDOVER_DOCS = [
  { key: 'biz_reg', label: '사업자등록증' },
  { key: 'contract', label: '계약서' },
] as const
export const HANDOVER_KEYS: string[] = HANDOVER_DOCS.map(d => d.key)

export interface BizInfo { company?: string; ceo?: string; bizNo?: string; address?: string; corpNo?: string; openDate?: string }

/** 빠진 서류 이름 */
export function missingHandover(docs: Record<string, any[]> | undefined | null): string[] {
  return HANDOVER_DOCS.filter(d => !(docs?.[d.key] || []).length).map(d => d.label)
}

/** 관리팀 카드 details 에 합칠 값. 직원이 이미 적은 상호·번호는 덮지 않는다 */
export function mergeDocs(details: any, docs: Record<string, any[]>, info?: BizInfo | null) {
  const consulting: any = { ...(details?.consulting_docs || {}) }
  for (const [key, list] of Object.entries(docs || {})) {
    if (!HANDOVER_KEYS.includes(key) || !list?.length) continue
    const cur = consulting[key] || {}
    const files = Array.isArray(cur.files) ? cur.files : (cur.path ? [{ path: cur.path, fileName: cur.fileName || '' }] : [])
    const add = list.filter(f => !files.some((x: any) => x.path === f.path))
    consulting[key] = { ...cur, none: false, files: [...files, ...add.map(f => ({ path: f.path, fileName: f.fileName, by: f.by, ...(f.biz ? { biz: f.biz } : {}) }))] }
  }
  return {
    consulting_docs: consulting,
    ...(info ? { biz_info: info } : {}),
    ...(info?.company && !details?.biz_name ? { biz_name: info.company } : {}),
    ...(info?.bizNo && !details?.biz_reg_number ? { biz_reg_number: info.bizNo } : {}),
    ...(info?.corpNo && !details?.corp_reg_number ? { corp_reg_number: info.corpNo } : {}),
  }
}
