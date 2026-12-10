// 기관 스크립트 학습 (12/10 대표 지시: 관리팀이 뭘 고치는지 보고 스크립트를 계속 디벨롭)
//  · 관리팀이 [내용 수정]으로 고치면 원본과 비교한 차이를 learn/script_edits.json 에 쌓는다
//  · 작성 AI(quote-web /api/secret)는 만들 때 GET /api/script-lessons 로 고정 규칙 + 최근 수정 예시를 받아 같은 실수를 반복하지 않는다
//  · 여러 번 반복되는 수정은 아래 SCRIPT_RULES 에 고정 규칙으로 올린다
import { supabaseAdmin } from '@/lib/supabase'

export const SCRIPT_RULES: string[] = [
  '신용점수는 NICE 가 있으면 NICE 로 쓴다. NICE 없이 KCB 만 있으면 "신용점수 KCB 720점대"처럼 KCB 점수를 점대로 쓴다. (12/10 대표)',
  '"확인 필요·확인 요망·상담 전 확인·표시 못함·정보 없음·확인 불가" 같은 말은 문서 어디에도 쓰지 않는다. 모르는 건 빼거나 예상 질문·대응 시나리오·자연스러운 문장으로 채운다. 금액·날짜는 지어내지 않는다. (12/10 대표)',
  '스크립트에는 합산 현황 같은 별도 구간(2번째 장 포함)을 만들지 않는다. 사업장이 여러 개여도 스크립트 형식을 유지하고, 한 사업장만 요청되면 그 사업장 자료만 쓴다. (12/10 대표)',
  '스크립트 결과에는 관리팀 안내용 handoff(취지·자료 없어 이렇게 쓴 부분·알아둘 점·전달할 때 할 말)를 함께 만든다. 문서에는 찍히지 않는다. (12/10 대표)',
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
