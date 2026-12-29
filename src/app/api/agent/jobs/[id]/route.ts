import { NextRequest, NextResponse } from 'next/server'
import { creditTotals } from '@/lib/creditPairs'
import { SCRIPT_RULES, readEdits } from '@/lib/scriptLessons'
import { supabaseAdmin } from '@/lib/supabase'
import { agentGuard, scrub } from '@/lib/agentAuth'
import { markConsultingSent } from '@/lib/consultingSent'
import { getStop } from '@/lib/agentStop'
import { AGENT_KIND_LIST, SCRIPT_KINDS, ADMIN_DELIVER_KINDS, MATERIAL_NO } from '@/lib/agentKinds'
import { readBizReg } from '@/lib/bizRegParse'
import { combine, manwonText, mainBusiness, type Biz } from '@/lib/businesses'

const BUCKET = 'consulting-docs'
const now = () => new Date().toISOString()

// 주황이 전용: 작업 1건의 상세 — 업체 정보·인콜일지·여신구분·고객서류(다운로드 주소 포함)·이미 만든 결과물
// 상호와 CRM 업체명이 띄어쓰기·뒤쪽 괄호 설명만 다르면("고은손 힐링테라피"/"고은손힐링테라피", "수홍상사(비치움)"/"수홍상사") CRM 업체명으로 맞춘다 —
// 문서 검사가 "문서에 업체명이 없음"으로 연간 계획 등을 계속 실패시키던 원인 (2026-12-21)
const bizKey = (t: string) => String(t || '').replace(/\s*[(（][^)）]*[)）]\s*$/, '').replace(/\s+/g, '')
function sameBizName(doc: string, crm: string) { return doc && crm && doc !== crm && bizKey(doc) === bizKey(crm) ? crm : doc }

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const g = agentGuard(req); if (g) return g
  const { id } = await context.params
  const { data: job } = await supabaseAdmin.from('agent_jobs').select('*').eq('id', id).single()
  if (!job) return NextResponse.json({ error: '작업 없음' }, { status: 404 })
  const { data: oc } = await supabaseAdmin.from('ops_cases').select('*').eq('id', job.case_id).single()
  if (!oc) return NextResponse.json({ error: '업체(관리팀 카드) 없음' }, { status: 404 })
  let cu: any = null
  if (oc.customer_id) cu = (await supabaseAdmin.from('customers').select('id, name, phone, details, call_timeline').eq('id', oc.customer_id).single()).data
  if (!cu && oc.phone) {
    const p = String(oc.phone).replace(/[^0-9]/g, '')
    const r = await supabaseAdmin.from('customers').select('id, name, phone, details, call_timeline').or(`phone.eq.${oc.phone},phone.eq.${p}`).limit(1)
    cu = r.data?.[0] || null
  }

  const d: any = oc.details || {}
  // 사업장이 여러 개인 업체에서 한 사업장을 골라 요청한 작업이면 그 사업장 인콜일지·서류만 쓴다 (12/10 대표 지시)
  const pickBiz: string = job.draft?.biz?.id && job.draft.biz.id !== 'all' && Array.isArray(d.businesses) && d.businesses.length ? String(job.draft.biz.id) : ''
  const extraBiz: any = pickBiz && pickBiz !== 'main' ? d.businesses.find((x: any) => x.id === pickBiz) : null
  // 고객서류: 분류별 파일 + 1시간짜리 다운로드 주소
  const docs: Record<string, any> = {}
  for (const [type, st] of Object.entries<any>(d.consulting_docs || {})) {
    const files = Array.isArray(st?.files) ? st.files : (st?.path ? [{ path: st.path, fileName: st.fileName || '' }] : [])
    const withUrl = []
    for (const f of files) {
      if (pickBiz && (f.biz || 'main') !== pickBiz) continue
      if (/\.(mp4|mov|avi|mkv)$/i.test(String(f.fileName || f.path || ''))) continue // 영상은 문서 작성에 쓰지 않는다
      const s = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(f.path, 3600)
      const biz = f.biz ? (d.businesses || []).find((x: any) => x.id === f.biz)?.name || '추가 사업장' : ''
      withUrl.push({ fileName: f.fileName, path: f.path, url: s.data?.signedUrl || null, ...(biz ? { business: biz } : {}) })
    }
    docs[type] = { none: !!st?.none, amount: st?.amount, owned: st?.owned, price: st?.price, files: withUrl }
  }
  // 사업자등록증상 상호가 비어 있고 사업자등록증 파일이 있으면 AI로 상호를 읽어 카드에 저장한다(주황이가 문서 상호와 검사 기준을 맞추도록)
  if (!d.biz_name && !pickBiz && !extraBiz) {
    const f0 = (docs.biz_reg?.files || []).find((x: any) => x.url && !x.business)
    if (f0) {
      const r = await readBizReg(f0.url, f0.fileName || f0.path || '')
      if (r) { d.biz_name = r.name; if (r.no && !d.biz_reg_number) d.biz_reg_number = r.no; await supabaseAdmin.from('ops_cases').update({ details: d }).eq('id', oc.id) }
    }
  }
  const outputs = []
  for (const o of (Array.isArray(d.agent_docs) ? d.agent_docs : []).filter((x: any) => x.kind === job.kind)) {
    const s = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(o.path, 3600)
    outputs.push({ ...o, url: s.data?.signedUrl || null })
  }
  // 문서를 만들 때 수집된 정보를 모두 쓰게 한다 (2026-12-01 대표 지시): 영업 인콜카드 값 위에 관리팀 인콜일지를 덮고,
  // 영업 통화기록·관리팀 진행기록·전달메모·상담 녹취 정리까지 인콜일지에 함께 담는다
  const cd: any = cu?.details || {}
  const INCALL_KEYS = ['company', 'region', 'business_type', 'real_work', 'years_in_business', 'founded_date', 'employee_count', 'insured_count', 'patent', 'revenue_2023', 'revenue_2024', 'revenue_2025', 'revenue_2026', 'annual_revenue', 'loan_kibo', 'loan_shinbo', 'loan_jaedan', 'loan_jinjong', 'loan_sojin', 'loan_other', 'loan_total', 'loan_household', 'credit_kcb', 'credit_nice', 'credit_score', 'tax_status', 'tax_delinquency', 'has_delinquency', 'assets', 'asset_home_type', 'required_funds', 'solution', 'special_note', 'machine_docs']
  const filled = (v: any) => v !== undefined && v !== null && String(v).trim() !== ''
  const journal: Record<string, any> = Object.fromEntries(INCALL_KEYS.filter(k => filled(cd[k])).map(k => [k, cd[k]]))
  for (const [k, v] of Object.entries<any>(d.incall_journal || {})) if (filled(v)) journal[k] = v
  // 부부가 사업장을 따로 운영하는 업체(대표자가 다름): 이 작업 사업장의 대표자 것만 쓴다 (대표 지시 2026-12-22, 선데이아보 혜화/용산)
  const normName = (t: any) => String(t || '').replace(/\s|대표님|대표|님/g, '')
  const targetRep = extraBiz ? String(extraBiz.ceo || '') : String(d.incall_journal?.representative || '')
  const cardOwnerDiffers = !!targetRep && !!cu?.name && !(normName(targetRep).includes(normName(cu.name)) || normName(cu.name).includes(normName(targetRep)))   // 영업 인콜카드(고객 정보)의 주인이 이 사업장 대표자가 아님
  if (cardOwnerDiffers) for (const k of INCALL_KEYS) if (!filled((d.incall_journal || {})[k])) delete journal[k]
  const lines = (list: any) => (Array.isArray(list) ? list : []).map((e: any) => String(e?.content || '').trim()).filter(Boolean).slice(-25)
  const extra: Record<string, any> = {
    영업_통화메모: cardOwnerDiffers ? '' : [cd.call_memo, cd.result_memo, cd.handover_memo, cd.notes].filter(filled).join(' / '),
    영업_통화기록: cardOwnerDiffers ? [] : lines(cu?.call_timeline),
    관리팀_진행기록: lines(oc.timeline),
    관리팀_메모: [oc.memo, d.handling_memo, oc.contract_notes].filter(filled).join(' / '),
    상담녹취_정리: cardOwnerDiffers ? null : (cd.proposal?.summary || null),
  }
  for (const [k, v] of Object.entries(extra)) if (Array.isArray(v) ? v.length : v) journal[k] = v

  // 자료 우선, 자료가 없을 때만 인콜일지 (대표 지시 2026-12-22)
  // 기대출·신용·매출은 서류(크레딧포유·재무제표·매출자료)가 있으면 그것이 기준이다. 관리팀 인콜일지 칸이 비었다고 영업 인콜카드(고객 정보) 값으로 채우지 않는다 —
  // 사업장이 여러 개인 업체의 영업 카드 값은 다른 사업장 것일 수 있다(선데이아보 혜화 문서에 용산 기대출이 섞인 사고).
  const FIN_KEYS = INCALL_KEYS.filter(k => /^loan_|^credit_|^revenue_|^annual_revenue$/.test(k))
  const creditMine = !!d.credit_report && !extraBiz && (!targetRep || !d.credit_report.name || (normName(d.credit_report.name).includes(normName(targetRep)) || normName(targetRep).includes(normName(d.credit_report.name))))   // 크레딧포유 명의가 이 사업장 대표자일 때만
  const hasCreditDoc = creditMine
  const manyBiz = (Array.isArray(d.businesses) ? d.businesses.length : 0) > 0
  const priorityNotes: string[] = []
  if (hasCreditDoc) {
    // 신용점수는 크레딧포유(채권자변동 조회서 등)에 없는 경우가 많아 인콜일지 값을 남긴다 (12/29: 점수까지 지워져 보고서에 "확인 예정"이 됐다)
    for (const k of FIN_KEYS.filter(k => /^loan_/.test(k))) delete journal[k]
    priorityNotes.push('기대출은 크레딧포유(credit_report) 자료가 기준이라 인콜일지·영업 인콜카드의 기대출 칸은 제외했습니다. 신용점수(credit_nice·credit_kcb)는 서류에 점수가 없으면 인콜일지 값을 씁니다. 그 밖에 크레딧포유에 없는 내용은 만들지 말고 확인 필요로 두세요.')
  } else if (manyBiz && !extraBiz) {
    for (const k of FIN_KEYS.filter(k => !/^credit_/.test(k))) { const mine = (d.incall_journal || {})[k]; if (filled(mine)) journal[k] = mine; else delete journal[k] }
    priorityNotes.push('사업장이 여러 개인 업체라 영업 인콜카드(고객 정보)의 기대출·신용·매출 칸은 다른 사업장 값일 수 있어 뺐습니다. 이 사업장의 서류와 관리팀 인콜일지 값만 쓰세요.')
  }
  if (targetRep) priorityNotes.push(`이 작업의 사업장 대표자는 "${targetRep}"입니다. 서류·인콜일지에서 이 대표자 것만 쓰고, 배우자 등 다른 대표자(다른 사업장) 이름·기대출·신용·매출은 쓰지 않습니다.${cardOwnerDiffers ? ' 영업 인콜카드(고객 정보)는 다른 대표자(' + cu.name + ') 것이라 값을 뺐습니다.' : ''}`)
  // 영업 고객정보(customer_details)에도 진술 금액이 있어 문서에 들어갔다(네스트홈플랜, 12/23) — 크레딧포유가 있거나 다중 사업장이면 거기서도 뺀다
  const cdOut: Record<string, any> = { ...(cu?.details || {}) }
  if (hasCreditDoc || (manyBiz && !extraBiz)) for (const k of Object.keys(cdOut)) if (/^loan_/.test(k) || (!hasCreditDoc && /^revenue_|^annual_revenue$/.test(k))) delete cdOut[k]
  if (hasCreditDoc && Array.isArray(d.credit_report.items)) {
    // 저장값 amountWan 은 이름과 달리 '원' 단위라 헷갈리지 않게 만원 문장으로 풀어서 넘긴다
    const man = (won: any) => (Math.round(Number(won || 0) / 1000) / 10).toLocaleString('ko-KR') + '만원'
    // 보증서는 은행 대출에 딸린 것이라 합계에 더하지 않고 "어느 은행 대출의 몇 % 보증"으로 표시한다 (12/23 대표 지시)
    const c = creditTotals(d.credit_report.items as any[])
    const row = (x: any) => `${x.institution} · ${x.loanType} · ${man(x.amountWan)} · ${x.date}${x.pairNote ? ' · ' + x.pairNote : ''}`
    journal.기대출_현황_크레딧포유 = {
      조회일: d.credit_report.reportDate || '', 대출_합계: man(c.totalDebt), 대출_건수: c.loans.length,
      거래_금융기관_수: new Set(c.loans.map((x: any) => String(x.institution).split('[')[0].trim())).size,
      대출_내역: c.loans.map(row),
      유형별_합계: Object.entries(c.summary).map(([k, v]) => `${k} ${v.count}건 ${man(v.totalWan)}`),
      ...(c.guarantees.length ? { 보증서_대출합계에_더하지_않음: c.guarantees.map(row) } : {}),
    }
    priorityNotes.push('보증서(지급보증)는 은행 대출에 딸린 것입니다. 대출 표의 금액·합계에 더하거나 "은행/재단"으로 합쳐 적지 말고, 은행 대출 금액을 쓰고 비고에 "○○보증재단 ○○% 보증"으로 표시합니다.')
    priorityNotes.push('기대출 표·본문은 기대출_현황_크레딧포유 를 그대로 씁니다. 건수·소계를 직접 계산하지 말고 유형별_합계 를 옮겨 씁니다. 통화메모·녹취·기록에 있는 대출 금액 진술(예: 햇살론·차담보·대부 얼마)은 문서에 쓰지 않습니다. 크레딧포유 PDF(customer_docs.credit)의 "연체채권의 채권자 변동 현황"도 열어 보고, 연체 등록 이력이 있으면 관리팀 코멘트에 알리세요.')
  }
  if (hasCreditDoc || cardOwnerDiffers) priorityNotes.push('신용점수·금리·기대출은 서류나 관리팀 인콜일지에 있는 값만 쓰고, 없으면 "확인 필요"로 둡니다. 전에 만든 문서의 값을 옮겨 쓰지 않습니다. 큰 대출(정책자금·은행)을 빼고 일부만 적지 않습니다.')
  // 분쟁은 적힌 상대방만, 한 줄로 (12/23 대표 지시: 광고 계약을 분쟁에 끼워 넣고 STEP 하나를 통째로 썼다)
  priorityNotes.push('분쟁·환불·법률 이슈는 상대방이 분명히 적힌 것만 씁니다. 광고대행·렌탈·월 관리비 계약처럼 분쟁이라고 적혀 있지 않은 거래를 분쟁에 끼워 넣지 않습니다. 언급은 "이전 컨설팅 업체와의 분쟁 건은 참고하고 있습니다" 정도의 짧은 한 문장만 하고, 별도 항목·카드·STEP·솔루션으로 만들지 않습니다. 이전 컨설팅 업체 분쟁이 기록에 있으면 그 한 문장은 본문에 한 번 넣습니다. 주의·금지 사항 칸에도 광고대행사 이야기를 넣지 않습니다. 해결·대응·법적 정비·환불을 도와주겠다는 표현은 쓰지 않습니다.')
  priorityNotes.push('결과를 장담하는 수치(이자 몇 % 절감, 예상 금리, 신용점수 상승 확정)는 쓰지 않고 "~을 검토합니다"처럼 씁니다. 대전·광주·대구·부산·인천·울산·세종은 도(충남 등)를 앞에 붙이지 않습니다.')
  priorityNotes.push('보증서가 붙은 대출은 본문·요약에서도 "○○은행 대출 ○○만원(○○보증재단 ○○만원 보증)"으로 씁니다. 재단이 그 대출 금액을 빌려준 것처럼 쓰지 않습니다.')
  // 컨설팅 기간은 계약일 기준 1년 — 작성일 기준으로 잡지 않는다 (2026-12-24 대표 지시)
  const cdate = String(cu?.details?.contract_date || oc.details?.contract_date || '').slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(cdate)) {
    const end = new Date(cdate + 'T00:00:00Z'); end.setUTCFullYear(end.getUTCFullYear() + 1); end.setUTCDate(end.getUTCDate() - 1)
    priorityNotes.push(`컨설팅 기간을 적는다면 반드시 계약일 기준 "${cdate} ~ ${end.toISOString().slice(0, 10)}" 입니다. 작성일(오늘)을 시작일로 쓰지 않습니다.`)
  } else priorityNotes.push('계약일이 확인되지 않아 컨설팅 기간 칸은 문서에 넣지 않습니다.')
  priorityNotes.push('통화메모에 적힌 대출 금리(예: 고정 2.6%)는 문서에 쓰지 않습니다. 특히 우대금리라고 적지 않습니다.')
  priorityNotes.push('매출·실적의 시점은 개업일 이후여야 합니다. 메모에 "10월까지"처럼 연도가 없거나 개업 전 연도 칸에 적혀 있으면 개업 이후의 가장 가까운 연도로 씁니다. 본문은 우리말로 쓰고 high-risk 같은 영어 단어를 섞지 않습니다.')
  // 대표자가 청년이면 그 자격만으로 청년고용연계자금이 된다 — 직원 이전이 선행 요건인 것처럼 썼다(선데이아보, 12/23). 주민번호는 넘기지 않고 나이만 계산
  const rrn = String(extraBiz ? '' : d.ceo_resident_number || '').replace(/\D/g, '')
  if (rrn.length >= 7) {
    const born = new Date(Number(('12569'.includes(rrn[6]) ? '19' : '20') + rrn.slice(0, 2)), Number(rrn.slice(2, 4)) - 1, Number(rrn.slice(4, 6))), now = new Date()
    const age = now.getFullYear() - born.getFullYear() - (now < new Date(now.getFullYear(), born.getMonth(), born.getDate()) ? 1 : 0)
    if (age > 18 && age < 100) priorityNotes.push(`대표자는 만 ${age}세입니다.` + (age <= 39 ? ' 청년(만 39세 이하)이라 청년고용연계자금을 대표자 자격으로 바로 신청할 수 있습니다. 직원 고용이나 4대보험 이전이 선행 요건인 것처럼 쓰지 않습니다.' : ' 청년 대표자 자격은 해당하지 않습니다.'))
  }
  journal.자료_우선_원칙 = ['① 업로드된 서류(크레딧포유·재무제표·매출자료·사업자등록증·납세증명 등)가 있으면 그것을 기준으로 쓴다.', '② 서류가 없는 항목만 인콜일지를 믿고 쓴다. 서류와 인콜일지가 다르면 서류를 쓴다.', '③ 이 작업의 사업장과 다른 사업장의 수치를 섞지 않는다.', ...priorityNotes]

  const kind = AGENT_KIND_LIST.find(k => k.key === job.kind)
  // 사업장이 여러 개인 업체: 본 사업장 + 추가 사업장 + 합산 (사업장 간 거래를 빼지 않은 단순 합계)
  let multi: Record<string, any> = {}
  const extras: Biz[] = Array.isArray(d.businesses) ? d.businesses : []
  if (extraBiz) {
    // 추가 사업장: 본 사업장 인콜일지 대신 그 사업장 카드 값을 인콜일지로 쓴다
    for (const k of Object.keys(journal)) if (INCALL_KEYS.includes(k)) delete journal[k]
    for (const [k, v] of Object.entries<any>(extraBiz)) if (k !== 'id' && filled(v)) journal[k] = v
    if (extraBiz.name) journal.company = extraBiz.name
    if (extraBiz.ceo) journal.representative = extraBiz.ceo
  }
  if (pickBiz) {
    multi = { target_business: { id: pickBiz, name: job.draft?.biz?.name || '' }, businesses_note: `이 작업은 "${job.draft?.biz?.name || ''}" 사업장 하나만 대상으로 요청되었습니다. 이 사업장의 인콜일지·서류만으로 만들고, 다른 사업장 수치를 섞거나 합산하지 마세요(합산 현황 구간 넣지 않음).` }
  } else if (extras.length) {
    const all = [mainBusiness(d, cu?.details, cu?.name || oc.customer_name), ...extras]
    multi = {
      businesses: all.map(b => scrub(b)),
      combined: combine(all).map(r => ({ item: r.label, total: r.total === null ? null : r.unit === 'count' ? r.total + '명' : manwonText(r.total), incomplete: r.unsure })),
      businesses_note: '사업장이 여러 개입니다. 보고서·계획서는 합산 현황과 사업장별 구분을 함께 쓰세요. 기관 스크립트는 합산 현황 구간을 만들지 말고 스크립트 형식 그대로 쓰세요(숫자는 답변 문장 안에). combined 는 사업장 간 거래를 빼지 않은 단순 합계이고, incomplete=true 인 항목은 미입력·불명확한 칸이 빠진 값이라 확정 수치처럼 쓰지 않습니다.',
    }
  }
  // 기관 스크립트: 관리팀 수정 이력에서 배운 규칙·예시 (12/10 대표 지시) — 주황이는 작성 요청에 그대로 넘긴다
  let lessons: any = null
  if (SCRIPT_KINDS.includes(job.kind)) {
    try {
      const all = await readEdits()
      const pick = [...all.filter(e => e.kind === job.kind).slice(-6), ...all.filter(e => e.kind !== job.kind).slice(-3)]
      const edits = pick.map(e => ({ kind: e.kind, changes: (e.changes || []).slice(0, 12).map((c: any) => ({ where: c.k, before: String(c.before).slice(0, 220), after: String(c.after).slice(0, 220) })) }))
      const text = ['[관리팀 수정에서 배운 규칙 — 반드시 지킨다]', ...SCRIPT_RULES.map((r, i) => `${i + 1}) ${r}`), ...(edits.length ? ['[최근 관리팀이 직접 고친 예시 — 고친 방식만 배운다]', ...edits.flatMap(e => e.changes.map((c: any) => `- [${e.kind}] ${c.where}: "${c.before}" → "${c.after}"`))] : [])].join('\n')
      lessons = { rules: SCRIPT_RULES, edits, text }
    } catch { /* 없이 진행 */ }
  }
  const toAdmin = ADMIN_DELIVER_KINDS.includes(job.kind)
  // 고객 문서 재료에서 광고 계약 메모 줄은 뺀다 — 규칙만으로는 분쟁·보완점으로 계속 들어갔다(고은손, 12/23)
  const noAd = (v: any): any => SCRIPT_KINDS.includes(job.kind) ? v
    : typeof v === 'string' ? v.replace(/[^\n\/]*광고[^\n\/]*(끊|계약|관리비|해지|환불)[^\n\/]*/g, '')
    : Array.isArray(v) ? v.map(noAd)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k, noAd(w)])) : v
  return NextResponse.json({
    ...multi,
    deliver_to: toAdmin ? 'admin' : 'customer',
    ...(toAdmin ? { deliver_note: '고객 방에 보내지 않는다. 다 만들면 관리팀방에 코멘트(제작 완료 안내 + 어떻게 썼는지·알아둘 점)와 함께 파일을 올리고, PATCH action posted 로 알린다. 고객 방 전달은 관리팀 직원이 한다.' } : {}),
    ...(lessons ? { script_lessons: lessons } : {}),
    ...(job.draft?.version ? { version: job.draft.version, version_reason: job.draft.version_reason || '', version_note: '비밀사이트 13·14번 만들기 전에 "13·14번 버전"을 이 값(lite=부실형, rich=풍부형)으로 고른다. 버전 이름(부실형·풍부형)은 내부용이라 문서 표지·본문·파일명 어디에도 쓰지 않는다.' } : {}),
    job: { id: job.id, kind: job.kind, label: kind?.label, material_no: MATERIAL_NO[job.kind] || null, report_name: MATERIAL_NO[job.kind] ? `${MATERIAL_NO[job.kind]}번 자료(${kind?.label})` : kind?.label, where: kind?.where, no: kind?.no, fixed: !!kind?.fixed, status: job.status, room: job.room, company: job.company, case_id: job.case_id, draft: job.draft, auto_send: !!job.draft?.auto_send, target: job.draft?.target || null, review: !!job.draft?.review, error: job.error },
    company: extraBiz ? { doc_name: extraBiz.name || '', business_name: extraBiz.name || '', name: cu?.details?.company || cu?.name || oc.customer_name || job.company, representative: extraBiz.ceo || '', phone: cu?.phone || oc.phone || '', ops_user: oc.ops_user_name || oc.details?.ops_user_name || '', stage: oc.stage || '', kakao_room: d.kakao_room || '' } : {
      // name 은 CRM 업체명(톡방·업체 찾기용), doc_name 은 파일 이름·문서에 쓸 사업자등록증상 상호(없으면 빈칸)
      // 사업자등록증을 아직 못 읽어 biz_name 이 비어도 문서 검사("문서에 업체명이 없음")에서 막히지 않게 인콜일지·고객 카드의 업체명으로 채운다 (2026-12-21)
      doc_name: sameBizName(d.biz_name || cu?.details?.biz_info?.company || mainBusiness(d, cu?.details, cu?.name || oc.customer_name || job.company).name || '', cu?.details?.company || cu?.name || oc.customer_name || job.company),
      name: cu?.details?.company || cu?.name || oc.customer_name || job.company, representative: oc.details?.incall_journal?.representative || cu?.name || '',
      phone: cu?.phone || oc.phone || '', ops_user: oc.ops_user_name || oc.details?.ops_user_name || '', stage: oc.stage || '', kakao_room: d.kakao_room || '',
    },
    // 영업 인콜카드(고객 정보)의 주인이 이 사업장 대표자가 아니면(부부 별도 사업장) 통째로 넘기지 않는다
    customer_details: extraBiz || cardOwnerDiffers ? {} : noAd(scrub(cdOut)),
    incall_journal: noAd(scrub(journal)),
    sales_call_timeline: cardOwnerDiffers ? [] : noAd(scrub(cu?.call_timeline || [])),
    credit_report: creditMine ? scrub(d.credit_report ? { ...d.credit_report, ...(() => { const c = creditTotals((d.credit_report.items || []) as any[]); return { items: c.items, totalDebt: c.totalDebt, summary: c.summary } })() } : null) : null,
    customer_docs: docs,
    // 전에 만든 문서에 섞인 값(다른 대표자 점수 등)을 다시 베끼지 않도록, 서류 기준으로 다시 만드는 연간·진단은 이전 결과물을 넘기지 않는다
    existing_outputs: ['annual', 'mgmt'].includes(job.kind) && (hasCreditDoc || cardOwnerDiffers) ? [] : outputs,
  })
}

// 주황이 전용: 상태 변경. body { action, message?, files?, missing?, error? }
//  claim   요청됨 → 작성 중
//  ready   작성 중 → 검토 대기 (draft: { message(주황이방에 올릴 안내), files, missing })
//  approve 검토 대기 → 전송 대기 (주황이방에서 "전송" 답을 받았을 때)
//  sent    전송 대기 → 전송 완료
//  fail    실패 (error 필수)
export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const g = agentGuard(req); if (g) return g
  const { id } = await context.params
  const body = await req.json().catch(() => ({}))
  if (['claim', 'approve', 'posted'].includes(body.action) && (await getStop()).on) return NextResponse.json({ error: '비상 정지 중입니다. 아무것도 하지 말고 대기하세요', stopped: true }, { status: 423 })
  const { data: job } = await supabaseAdmin.from('agent_jobs').select('id, status, draft, kind, case_id').eq('id', id).single()
  if (!job) return NextResponse.json({ error: '작업 없음' }, { status: 404 })
  const move = (from: string[], to: string, extra: Record<string, any> = {}) => {
    if (!from.includes(job.status)) return NextResponse.json({ error: `현재 상태(${job.status})에서는 할 수 없습니다` }, { status: 409 })
    return supabaseAdmin.from('agent_jobs').update({ status: to, updated_at: now(), ...extra }).eq('id', id).then(r => r.error ? NextResponse.json({ error: r.error.message }, { status: 500 }) : NextResponse.json({ ok: true, status: to }))
  }
  switch (body.action) {
    case 'claim': return move(['requested'], 'drafting', { error: null })
    case 'ready': return move(['drafting'], 'draft_ready', { draft: { ...(job.draft || {}), message: String(body.message || '').slice(0, 2000), files: body.files || [], missing: body.missing || [] }, error: null })
    case 'approve': return move(['draft_ready'], 'approved')
    case 'repost': return move(['approved'], 'sending')
    case 'posted': return move(['drafting', 'draft_ready', 'approved', 'sending'], 'posted', { result: { posted_at: now(), note: String(body.message || '').slice(0, 500) }, error: null })
    case 'sent': {
      // 관리팀 자료는 관리팀방에 올린 것일 뿐 고객 교부가 아니다 → posted 로 알려야 한다 (고객 방 확인은 stage-status)
      if (ADMIN_DELIVER_KINDS.includes(job.kind)) return NextResponse.json({ error: '관리팀방에 올리는 자료입니다. sent 가 아니라 posted 로 알려 주세요' }, { status: 409 })
      const res = await move(job.draft?.auto_send ? ['requested', 'drafting', 'draft_ready', 'approved', 'sending'] : ['approved', 'sending'], 'sent', { result: { sent_at: now(), note: String(body.message || '').slice(0, 500) } })
      if (res.ok) await markConsultingSent(job.case_id, job.kind)
      return res
    }
    case 'fail': return move(['requested', 'drafting', 'draft_ready', 'approved', 'sending'], 'failed', { error: String(body.error || '실패').slice(0, 500) })
    default: return NextResponse.json({ error: '알 수 없는 action' }, { status: 400 })
  }
}
