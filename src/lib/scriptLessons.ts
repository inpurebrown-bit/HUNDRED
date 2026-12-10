// 기관 스크립트 학습 (12/10 대표 지시: 관리팀이 뭘 고치는지 보고 스크립트를 계속 디벨롭)
//  · 관리팀이 [내용 수정]으로 고치면 원본과 비교한 차이를 learn/script_edits.json 에 쌓는다
//  · 작성 AI(quote-web /api/secret)는 만들 때 GET /api/script-lessons 로 고정 규칙 + 최근 수정 예시를 받아 같은 실수를 반복하지 않는다
//  · 여러 번 반복되는 수정은 아래 SCRIPT_RULES 에 고정 규칙으로 올린다
import { supabaseAdmin } from '@/lib/supabase'

export const SCRIPT_RULES: string[] = [
  '신용점수는 NICE 점수로 쓴다. KCB 점수는 작전판·표지 숫자·본문 어디에도 쓰지 않는다. NICE 점수가 입력에 없으면 신용점수 항목은 빼고 "상담 전 NICE 점수 확인" 질문으로 둔다. (12/10 대표)',
  '자료가 모자라도 "표시 못함·정보 없음·확인 불가"라고 쓰지 않는다. 그 자리는 예상 질문·대응 시나리오·상담 때 확인할 질문으로 채운다. 금액·날짜는 지어내지 않는다. (12/10 대표)',
  '사업장이 여러 개인데 한 사업장만 대상으로 요청되면 그 사업장 자료만 쓰고 합산하지 않는다. 전체 합산 요청일 때만 사업장별 구분 + 합산 현황을 넣는다. (12/10 대표)',
]

const BUCKET = 'consulting-docs', FILE = 'learn/script_edits.json'

const flat = (o: any, p = '', out: Record<string, string> = {}) => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) flat(v, p ? p + '.' + k : k, out)
  else if (o != null && String(o).trim()) out[p] = String(o)
  return out
}

export async function readEdits(): Promise<any[]> {
  const d = await supabaseAdmin.storage.from(BUCKET).download(FILE)
  if (d.error || !d.data) return []
  try { const j = JSON.parse(await d.data.text()); return Array.isArray(j) ? j : [] } catch { return [] }
}

/** 원본·수정본 문서(JSON)를 비교해 기록한다. 바뀐 곳이 없으면 기록하지 않는다 */
export async function logScriptEdit(kind: string, company: string, before: any, after: any) {
  if (!before || !after) return
  const fa = flat({ cover: before.cover, sections: before.sections }), fb = flat({ cover: after.cover, sections: after.sections })
  const changes = []
  for (const k of new Set([...Object.keys(fa), ...Object.keys(fb)])) if (fa[k] !== fb[k]) changes.push({ k, before: (fa[k] || '').slice(0, 400), after: (fb[k] || '').slice(0, 400) })
  if (!changes.length) return
  const list = await readEdits()
  list.push({ at: new Date().toISOString(), kind, company, changes: changes.slice(0, 40) })
  await supabaseAdmin.storage.from(BUCKET).upload(FILE, Buffer.from(JSON.stringify(list.slice(-200))), { contentType: 'application/json', upsert: true })
}
