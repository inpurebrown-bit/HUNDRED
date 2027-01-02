'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

interface MeetingJournalProps {
  customer: {
    name: string
    phone: string
    company: string
    details?: Record<string, any>
    notes?: string
  }
  onClose: () => void
}

/* ── 섹션 색상 ── */
const NAVY = '#0b2140'; const GOLD = '#b8995a'
const G  = '#edf0f5'; const GB = '#9aa6bc'  // 기본 (네이비 회청)
const O  = '#f6efde'; const OB = '#b8995a'  // 제조 (골드)
const B  = '#e7edf6'; const BB = '#6d83a8'  // 정보통신 (스틸블루)
const P  = '#eeeaf3'; const PB = '#8a7fa3'  // 법인 (연한 모브)

type CS = React.CSSProperties

/* 체크 옵션 버튼 */
function Opt({ label, checked }: { label: string; checked?: boolean }) {
  return (
    <span style={{
      display: 'inline-block',
      border: `1px solid ${checked ? '#0b2140' : '#b9bfcc'}`,
      background: checked ? '#0b2140' : '#fff',
      color: checked ? '#fff' : '#444',
      borderRadius: 2, padding: '0 3px', fontSize: '0.82em',
      fontWeight: checked ? 700 : 400, marginRight: 2,
      whiteSpace: 'nowrap', verticalAlign: 'middle',
      WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' as any,
    }}>{label}</span>
  )
}

/* 빈 밑줄 */
function Blank({ w = 50 }: { w?: number }) {
  return <span style={{ display: 'inline-block', borderBottom: '1px solid #aeb5c4', minWidth: w, height: 12, marginBottom: -2 }} />
}

/* 작은 레이블 */
function L({ children }: { children: React.ReactNode }) {
  return <span style={{ fontSize: '0.8em', color: '#555', fontWeight: 700, whiteSpace: 'nowrap' }}>{children}</span>
}

/* 인콜에서 채워진 값 */
function Val({ v }: { v?: string | null }) {
  return v && String(v).trim()
    ? <span style={{ color: '#0b2140', fontWeight: 700, display: 'block', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{v}</span>
    : <span style={{ color: '#ccc', fontSize: '0.8em' }}>—</span>
}

/* 헤더 TH */
function TH(bg: string, bc: string, p: string, extra: CS = {}): CS {
  return {
    background: bg, border: `1px solid ${bc}`, padding: p,
    fontSize: 'inherit', fontWeight: 700, color: '#0b2140',
    textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap',
    overflow: 'hidden',
    WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' as any,
    ...extra,
  }
}
/* 데이터 TD */
function TD(bc: string, p: string, extra: CS = {}): CS {
  return {
    border: `1px solid ${bc}`, padding: p,
    fontSize: 'inherit', color: '#222', verticalAlign: 'middle',
    overflow: 'hidden',
    ...extra,
  }
}

/* 섹션 구분 배너 */
function SectBanner({ bg, bc, color, children, isPrint = false }: { bg: string; bc: string; color: string; children: React.ReactNode; isPrint?: boolean }) {
  return (
    <tr>
      <td colSpan={13} style={{
        background: bg, border: `1px solid ${bc}`, color,
        fontWeight: 700, fontSize: '0.88em', padding: isPrint ? '1px 5px' : '3px 7px',
        letterSpacing: '1px',
        WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' as any,
      }}>{children}</td>
    </tr>
  )
}

/* ── 메인 컴포넌트 ── */
export default function MeetingJournal({ customer, onClose }: MeetingJournalProps) {
  const [mounted, setMounted] = useState(false)
  const d = customer.details || {}
  const company  = d.company  || customer.company || ''
  const name     = customer.name  || ''
  const phone    = customer.phone || ''
  const corpType = d.corp_type || ''
  const today    = new Date()
  const dateStr  = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`

  useEffect(() => {
    setMounted(true)
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  const props = { d, company, name, phone, dateStr, corpType }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: `
        /* 화면에서는 숨김 */
        #mj-print-body { display: none; }

        @media print {
          /* ① 페이지 여백 */
          @page { size: A4 portrait; margin: 8mm; }

          /* ② 다른 요소는 자리까지 없앤다 — 안 보이게만 하면 화면 길이만큼 쪽이 생기고 일지가 쪽마다 반복 인쇄된다 */
          html, body { margin: 0 !important; padding: 0 !important; height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }
          body > *:not(#mj-print-body) { display: none !important; }

          /* ③ 인쇄 본문만 표시 (body 바로 아래) */
          #mj-print-body {
            display: block !important;
            width: 100% !important;
            font-size: 6pt !important;
            background: #fff !important;
            margin: 0 !important; padding: 0 !important;
          }

          /* ④ 하위 요소 전부 표시 + 색상 강제 출력 */
          #mj-print-body * {
            visibility: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
          }

          /* ⑤ 테이블 레이아웃 고정 */
          #mj-print-body table { table-layout: fixed !important; width: 100% !important; }
          #mj-print-body td, #mj-print-body th { overflow: hidden !important; }
        }
      `}} />

      {/* ── 미리보기 모달 ── */}
      <div
        onMouseDown={e => { (e.currentTarget as any)._d = e.target === e.currentTarget }} onClick={e => { if (e.target === e.currentTarget && (e.currentTarget as any)._d) onClose() }}
        style={{ position: 'fixed', inset: 0, zIndex: 600, background: 'rgba(0,0,0,0.72)', overflowY: 'auto', padding: '12px 8px' }}
      >
        <div style={{ maxWidth: 860, margin: '0 auto', background: '#fff', borderRadius: 12, boxShadow: '0 8px 40px rgba(0,0,0,0.35)' }}>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 18px', borderBottom: '1px solid #e5e7eb',
            background: '#f9fafb', borderRadius: '12px 12px 0 0',
          }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: '#1a2a40' }}>미팅일지 미리보기 — {company}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => window.print()}
                style={{ padding: '6px 16px', borderRadius: 8, background: '#0b2140', color: '#fff', fontSize: 12, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
                출력 / PDF 저장
              </button>
              <button onClick={onClose}
                style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #e5e7eb', background: '#fff', color: '#6b7280', fontSize: 12, cursor: 'pointer' }}>
                ✕ 닫기
              </button>
            </div>
          </div>
          <div style={{ padding: '16px 20px', overflowX: 'auto' }}>
            <div style={{ fontSize: 10, lineHeight: 1.5, fontFamily: '"Malgun Gothic","Apple SD Gothic Neo",sans-serif' }}>
              <JournalBody {...props} isPrint={false} />
            </div>
          </div>
        </div>
      </div>

      {/* ── 프린트 Portal (body 직속, position:fixed로 스크롤 영향 없음) ── */}
      {mounted && createPortal(
        <div id="mj-print-body" style={{
          fontFamily: '"Malgun Gothic","Apple SD Gothic Neo",sans-serif',
          lineHeight: 1.3,
        }}>
          <JournalBody {...props} isPrint={true} />
        </div>,
        document.body
      )}
    </>
  )
}

/* ══════════════════════════════════════════════════════════════════
   JournalBody
══════════════════════════════════════════════════════════════════ */
interface BodyProps {
  d: Record<string, any>
  company: string
  name: string
  phone: string
  dateStr: string
  corpType: string
  isPrint: boolean
}

function JournalBody({ d, company, name, phone, dateStr, corpType, isPrint }: BodyProps) {
  const p  = isPrint ? '1pt 2pt'  : '4px 6px'    // 셀 패딩
  const th = (bg: string, bc: string, extra: CS = {}) => TH(bg, bc, p, extra)
  const td = (bc: string, extra: CS = {}) => TD(bc, p, extra)

  return (
    <div style={{
      fontFamily: 'inherit', position: 'relative',
      border: `${isPrint ? 1.2 : 2}px solid ${NAVY}`, outline: `1px solid ${GOLD}`, outlineOffset: isPrint ? 1 : 2,
      padding: isPrint ? 3 : 8, background: '#fff',
      ...(isPrint ? {
        display: 'block',
        width: '100%',
      } : {}),
    }}>
      {/* 워터마크 — 계약서 용지와 같은 분위기 */}
      <img src="/images/logo.png" alt="" aria-hidden style={{ position: 'absolute', left: '50%', top: '52%', width: '46%', transform: 'translate(-50%,-50%)', opacity: 0.045, filter: 'grayscale(1)', pointerEvents: 'none', zIndex: 0 }} />

      {/* ══ 헤더 ══ */}
      <div style={{
        background: 'linear-gradient(135deg, #0e2446 0%, #0a1b36 100%)',
        borderBottom: `${isPrint ? 1.5 : 3}px solid ${GOLD}`,
        padding: isPrint ? '3pt 7pt' : '12px 18px 14px',
        marginBottom: isPrint ? 4 : 8, position: 'relative', zIndex: 1,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' as any,
      }}>
        {/* 로고 */}
        <img src="/images/logo.png" alt="HUNDRED"
          style={{ height: isPrint ? 20 : 36, objectFit: 'contain', filter: 'brightness(0) invert(1)', opacity: 0.92 }} />

        {/* 업체명 */}
        <div style={{ flex: 1, textAlign: 'center', padding: '0 8px' }}>
          <div style={{ fontSize: '0.7em', color: GOLD, letterSpacing: 5, fontWeight: 700, marginBottom: 1 }}>MEETING JOURNAL</div>
          <div style={{ fontSize: isPrint ? '1.55em' : '1.9em', fontWeight: 800, color: '#ffffff', letterSpacing: 2, fontFamily: '"Noto Serif KR","Batang","Apple Myungjo",serif' }}>
            {company || <span style={{ opacity: 0.4 }}>업체명</span>}
          </div>
          <div style={{ width: isPrint ? 60 : 90, height: 1, background: GOLD, margin: '3px auto 0', opacity: 0.8 }} />
        </div>

        {/* 일시 / 대표자 / 연락처 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: isPrint ? 2 : 4, minWidth: isPrint ? 130 : 160 }}>
          {[['일시', dateStr], ['대표자', name], ['연락처', phone]].map(([lb, val]) => (
            <div key={lb} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ color: GOLD, fontSize: '0.78em', fontWeight: 700, width: 38, flexShrink: 0, letterSpacing: 1 }}>{lb}</span>
              <span style={{
                flex: 1, borderBottom: '1px solid rgba(197,162,88,0.5)',
                color: '#fff', fontSize: '0.85em', fontWeight: 600,
                paddingLeft: 3, paddingBottom: 1,
              }}>{val || ' '}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ══ 메인 테이블 ══ */}
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 'inherit', position: 'relative', zIndex: 1 }}>
        <colgroup>
          <col style={{ width: '5%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '6%' }} />
          <col style={{ width: '7%' }} />
          <col style={{ width: '7.5%' }} />
          <col style={{ width: '7.5%' }} />
          <col style={{ width: '7.5%' }} />
          <col style={{ width: '8%' }} />
          <col style={{ width: '8%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '6.5%' }} />
        </colgroup>
        <tbody>

          {/* ━━ 사업자 ━━ */}
          <tr>
            <td rowSpan={6} style={th(G, GB, { fontSize: '0.9em' })}>사업자</td>
            <td style={th(G, GB)}>종류</td>
            <td style={td(GB)}><Opt label="개인" checked={corpType === '개인'} /><Opt label="법인" checked={corpType === '법인'} /></td>
            <td style={th(G, GB)} colSpan={2}>매출</td>
            <td style={td(GB)}><L>26년(월)</L><br /><Val v={d.revenue_2026} /></td>
            <td style={td(GB)}><L>25년</L><br /><Val v={d.revenue_2025} /></td>
            <td style={td(GB)}><L>24년</L><br /><Val v={d.revenue_2024} /></td>
            <td style={td(GB)}><L>23년</L><br /><Val v={d.revenue_2023} /></td>
            <td style={td(GB)}><L>22년</L><br /><Val v={d.revenue_2022} /></td>
            <td style={td(GB, { padding: p })} colSpan={3}></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>업태 / 업종</td>
            <td style={td(GB)}><Val v={d.business_type} /></td>
            <td style={th(G, GB)} rowSpan={3}>체납<br />사신</td>
            <td style={td(GB)} colSpan={8}>
              <L>국세&nbsp; 지방세&nbsp; 카드&nbsp; 중소세&nbsp; 원산세&nbsp; 무가세&nbsp; 4대보험&nbsp; 그외기타</L>
              <br /><Val v={d.tax_status || d.tax_delinquency} />
            </td>
            <td style={td(GB)}><L>KCB</L><br /><Val v={d.credit_kcb || d.credit_score} /></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>업력 (개업일)</td>
            <td style={td(GB)}><Val v={d.years_in_business || d.biz_size} /></td>
            <td style={td(GB)} colSpan={8}></td>
            <td style={td(GB)}><L>NICE</L><br /><Val v={d.credit_nice} /></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>직원 수<br /><span style={{ fontWeight: 400, fontSize: '0.8em' }}>(4대보험)</span></td>
            <td style={td(GB)}><Val v={d.employee_count} /></td>
            <td style={td(GB)} colSpan={3}></td>
            <td style={td(GB)}><L>부채비율</L><br /><Blank w={44} /></td>
            <td style={td(GB)}><L>이자보상배수</L><br /><Blank w={44} /></td>
            <td style={td(GB)}><L>공정과정</L><br /><Blank w={44} /></td>
            <td style={td(GB)} colSpan={2}></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>사업장 위치</td>
            <td style={td(GB)} colSpan={11}><Val v={d.region} /></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>사업내용</td>
            <td style={td(GB, { minHeight: 20 })} colSpan={11}><Val v={[d.real_work || d.business_description, d.other_biz === '있음' && d.other_biz_note ? '[별도 사업장] ' + d.other_biz_note : ''].filter(Boolean).join('   ')} /></td>
          </tr>

          {/* ━━ 기대출 ━━ */}
          <tr>
            <td rowSpan={3} style={th(G, GB, { fontSize: '0.9em' })}>기대출</td>
            <td style={th(G, GB)}>정책자금</td>
            <td style={td(GB)} colSpan={8}><Val v={d.loan_kibo || d.loan_policy} /></td>
            <td style={td(GB)}><L>부채비율</L><br /><Blank w={40} /></td>
            <td style={td(GB)} colSpan={2}></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>신용 대출</td>
            <td style={td(GB)} colSpan={6}>
              {[['신보', d.loan_shinbo], ['재단', d.loan_jaedan], ['중진공', d.loan_jinjong], ['소진공', d.loan_sojin], ['기타', d.loan_other || d.loan_credit]].map(([lb, v]) =>
                v ? <span key={lb as string} style={{ marginRight: 6 }}><b>{lb}</b>: <Val v={v as string} /></span> : null
              )}
              {!d.loan_shinbo && !d.loan_jaedan && !d.loan_jinjong && !d.loan_sojin && !d.loan_other && !d.loan_credit && <Val v="" />}
            </td>
            <td style={td(GB)}><L>합계</L><br /><Val v={d.loan_total} /></td>
            <td style={td(GB)}></td>
            <td style={td(GB)}><L>이자보상배수</L><br /><Blank w={40} /></td>
            <td style={td(GB)} colSpan={2}></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>담보 대출</td>
            <td style={td(GB)} colSpan={4}><Val v={d.loan_mortgage} /></td>
            <td style={td(GB)}><L>세무서(연락처)</L><br /><Blank w={48} /></td>
            <td style={td(GB)}><L>회생여부</L><br /><Opt label="있음" checked={d.rehab === '있음'} /><Opt label="없음" checked={d.rehab === '없음'} /></td>
            <td style={td(GB)}><L>별도사업자</L><br /><Opt label="있음" checked={d.other_biz === '있음'} /><Opt label="없음" checked={d.other_biz === '없음'} /></td>
            <td style={td(GB)} colSpan={4}></td>
          </tr>

          {/* ━━ 대표자 ━━ */}
          <tr>
            <td rowSpan={6} style={th(G, GB, { fontSize: '0.9em' })}>대표자</td>
            <td style={th(G, GB)}>성별</td>
            <td style={td(GB)}><Opt label="남" /><Opt label="여" /></td>
            <td style={th(G, GB)}>수출</td>
            <td style={td(GB)} colSpan={2}><L>직원채용예정</L><br /><Blank w={65} /></td>
            <td style={td(GB)} colSpan={2}><L>수출실적증명</L><br /><Blank w={65} /></td>
            <td style={td(GB)}><L>회생여부</L><br /><Opt label="있음" checked={d.rehab === '있음'} /><Opt label="없음" checked={d.rehab === '없음'} /></td>
            <td style={td(GB)}><L>별도사업자</L><br /><Opt label="있음" checked={d.other_biz === '있음'} /><Opt label="없음" checked={d.other_biz === '없음'} /></td>
            <td style={td(GB)} colSpan={3}></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>나이</td>
            <td style={td(GB)}><Blank w={44} /></td>
            <td style={th(G, GB)} rowSpan={2}>사업에<br />투자한<br />비용</td>
            <td style={td(GB)} colSpan={2} rowSpan={2}><Blank w={70} /></td>
            <td style={th(G, GB)} rowSpan={2}>기계/도구<br />(스마트기기)</td>
            <td style={td(GB)} colSpan={2} rowSpan={2}><Blank w={70} /></td>
            <td style={td(GB)} rowSpan={2}><L>고객관리S/W</L><br /><Opt label="있음" /><Opt label="없음" /></td>
            <td style={td(GB)} colSpan={3} rowSpan={2}></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>혼인여부</td>
            <td style={td(GB)}>
              <Opt label="있음" /><Opt label="없음" />
              <br /><L>자녀: </L><Blank w={24} />
            </td>
          </tr>
          <tr>
            <td style={th(G, GB)}>동종업 경력</td>
            <td style={td(GB)} colSpan={2}><Blank w={80} /></td>
            <td style={th(G, GB)}>특허 / 인증</td>
            <td style={td(GB)} colSpan={8}><Val v={d.patent} /></td>
          </tr>
          <tr>
            <td style={th(G, GB)}>보유자산<br /><span style={{ fontWeight: 400, fontSize: '0.8em' }}>(진기/사무실)</span></td>
            <td style={td(GB)} colSpan={2}><Val v={d.assets} /></td>
            <td style={th(G, GB)} colSpan={2}>고객관리 도구</td>
            <td style={td(GB)} colSpan={7}>
              <L>☐ 데이터베이스&nbsp;&nbsp;☐ 홈페이지&nbsp;&nbsp;☐ 예약시스템&nbsp;&nbsp;☐ POS&nbsp;&nbsp;☐ 기타:</L>&nbsp;<Blank w={44} />
            </td>
          </tr>
          <tr>
            <td style={th(G, GB)}>필요자금</td>
            <td style={td(GB)}><Val v={d.required_funds} /></td>
            <td style={th(G, GB)}>용도</td>
            <td style={td(GB)} colSpan={10}><Blank w={180} /></td>
          </tr>

          {/* ━━ 특허 ━━ */}
          <tr>
            <td style={th(G, GB, { fontSize: '0.82em' })}>특허<br />(상표권·실용<br />신안·디자인권)</td>
            <td style={th(G, GB)}>내용</td>
            <td style={td(GB)}><Val v={d.patent} /></td>
            <td style={th(G, GB)}>등록원</td>
            <td style={td(GB)}><Val v={d.patent_reg} /></td>
            <td style={th(G, GB)}>매출 영향</td>
            <td style={td(GB)}><Val v={d.patent_effect} /></td>
            <td style={th(G, GB)} colSpan={2}>특허권자</td>
            <td style={th(G, GB)}>등급</td>
            <td style={td(GB)} colSpan={3}><L>가치평가&nbsp;</L><Opt label="있음" checked={d.patent_value === '있음'} /><Opt label="없음" checked={d.patent_value === '없음'} /></td>
          </tr>

          {/* ━━ 제조 (주황) ━━ */}
          <SectBanner bg="#faf3e3" bc={OB} color="#6b5420" isPrint={isPrint}>▶ 제조업 해당 시 작성</SectBanner>
          <tr>
            <td rowSpan={3} style={th(O, OB, { fontSize: '0.9em' })}>제조</td>
            <td style={th(O, OB)}>제작 방식</td>
            <td style={td(OB)}><Opt label="시장" checked={d.mfg_mode === '시장'} /><Opt label="주문" checked={d.mfg_mode === '주문'} /></td>
            <td style={th(O, OB)} rowSpan={2}>기계</td>
            <td style={th(O, OB)}>설비</td>
            <td style={th(O, OB)}>종류</td>
            <td style={th(O, OB)}>가격</td>
            <td style={td(OB)} colSpan={5}>거래 내역 <Val v={d.mfg_trade} /></td>
            <td style={td(OB)}></td>
          </tr>
          <tr>
            <td style={th(O, OB)}>직접/OEM/ODM</td>
            <td style={td(OB)}><Opt label="직접" checked={d.mfg_oem === '직접'} /><Opt label="OEM" checked={d.mfg_oem === 'OEM'} /><Opt label="ODM" checked={d.mfg_oem === 'ODM'} /></td>
            <td style={td(OB)}><Val v={d.mfg_equip} /></td>
            <td style={td(OB)}></td>
            <td style={td(OB)}><Val v={d.mfg_price} /></td>
            <td style={td(OB)} colSpan={4}><L>공장: </L><Opt label="자가" checked={d.mfg_factory === '자가'} /><Opt label="임차" checked={d.mfg_factory === '임차'} />&nbsp;<L>시세: </L><Val v={d.mfg_factory_val} /></td>
            <td style={td(OB)} colSpan={2}></td>
          </tr>
          <tr>
            <td style={th(O, OB)}>판매처</td>
            <td style={td(OB)} colSpan={3}><Opt label="B2B" checked={d.mfg_sales === 'B2B'} /><Opt label="B2C" checked={d.mfg_sales === 'B2C'} />&nbsp;<Val v={d.mfg_sales_note} /></td>
            <td style={th(O, OB)} colSpan={2}>제품매출 비중</td>
            <td style={td(OB)} colSpan={6}><L>OEM </L><Val v={d.mfg_ratio_oem} />%&nbsp;<L>ODM </L><Val v={d.mfg_ratio_odm} />%&nbsp;<L>기타 </L><Val v={d.mfg_ratio_etc} />%</td>
          </tr>

          {/* ━━ 정보통신 (파랑) ━━ */}
          <SectBanner bg="#eaf0f8" bc={BB} color="#1f3558" isPrint={isPrint}>▶ 정보통신업 해당 시 작성</SectBanner>
          <tr>
            <td rowSpan={2} style={th(B, BB, { fontSize: '0.9em' })}>정보<br />통신</td>
            <td style={th(B, BB)}>개발 단계</td>
            <td style={td(BB)}><Opt label="전" checked={d.ict_stage === '전'} /><Opt label="중" checked={d.ict_stage === '중'} /><Opt label="후" checked={d.ict_stage === '후'} /></td>
            <td style={th(B, BB)}>사업화 계획</td>
            <td style={td(BB)}><Val v={d.ict_plan} /></td>
            <td style={th(B, BB)}>제작팀</td>
            <td style={td(BB)}><Opt label="자체" checked={d.ict_team === '자체'} /><Opt label="외주" checked={d.ict_team === '외주'} /></td>
            <td style={th(B, BB)}>인력/경력</td>
            <td style={td(BB)}><Val v={d.ict_staff} /></td>
            <td style={th(B, BB)}>발생매출</td>
            <td style={td(BB)} colSpan={3}><Opt label="자점" checked={d.ict_revenue === '자점'} /><Opt label="대여" checked={d.ict_revenue === '대여'} /></td>
          </tr>
          <tr>
            <td style={th(B, BB)}>제목 및 진도율</td>
            <td style={td(BB)} colSpan={5}><Val v={d.ict_title} /></td>
            <td style={th(B, BB)}>인력</td>
            <td style={td(BB)} colSpan={2}><Blank w={75} /></td>
            <td style={td(BB)} colSpan={2}><L>실물확인&nbsp;</L><Opt label="있음" checked={d.ict_real === '있음'} /><Opt label="없음" checked={d.ict_real === '없음'} /></td>
          </tr>

          {/* ━━ 법인 (보라) ━━ */}
          <SectBanner bg="#f0ecf5" bc={PB} color="#463a63" isPrint={isPrint}>▶ 법인 해당 시 작성</SectBanner>
          <tr>
            <td rowSpan={5} style={th(P, PB, { fontSize: '0.9em' })}>법인</td>
            <td style={th(P, PB)}>실제경영자</td>
            <td style={td(PB)}><Opt label="있음" checked={d.corp_real_mgr === '있음'} /><Opt label="없음" checked={d.corp_real_mgr === '없음'} /></td>
            <td style={th(P, PB)} colSpan={2}>관계회사 유/무</td>
            <td style={td(PB)} colSpan={2}><Opt label="있음" checked={d.rel_has === '있음'} /><Opt label="없음" checked={d.rel_has === '없음'} /></td>
            <td style={th(P, PB)} rowSpan={5}>재무<br />제표</td>
            <td style={th(P, PB)} colSpan={2}>영업이익</td>
            <td style={td(PB)} colSpan={4}><Opt label="흑자" checked={d.fs_profit === '흑자'} /><Opt label="적자" checked={d.fs_profit === '적자'} /></td>
          </tr>
          <tr>
            <td style={th(P, PB)}>최대주주</td>
            <td style={td(PB)}><Val v={d.corp_major} /></td>
            <td style={th(P, PB)} colSpan={2}>관계회사 대표자</td>
            <td style={td(PB)} colSpan={2}><Val v={d.rel_rep} /></td>
            <td style={th(P, PB)} colSpan={2}>자본금 (5천이상)</td>
            <td style={td(PB)} colSpan={4}><Val v={d.fs_capital} /></td>
          </tr>
          <tr>
            <td style={th(P, PB)}>단독/공동/각자</td>
            <td style={td(PB)}><Opt label="단독" checked={d.corp_rep_type === '단독'} /><Opt label="공동" checked={d.corp_rep_type === '공동'} /><Opt label="각자" checked={d.corp_rep_type === '각자'} /></td>
            <td style={th(P, PB)} colSpan={2}>관계회사 주주여부</td>
            <td style={td(PB)} colSpan={2}><Opt label="있음" checked={d.rel_holder === '있음'} /><Opt label="없음" checked={d.rel_holder === '없음'} /></td>
            <td style={th(P, PB)} colSpan={2}>3년간 자본증자</td>
            <td style={td(PB)} colSpan={4}><Val v={d.fs_increase} /></td>
          </tr>
          <tr>
            <td style={th(P, PB)}>최근1년<br />대표자변경</td>
            <td style={td(PB)}><Opt label="있음" checked={d.corp_rep_change === '있음'} /><Opt label="없음" checked={d.corp_rep_change === '없음'} /></td>
            <td style={th(P, PB)} colSpan={2}>관계회사 서로 매입출</td>
            <td style={td(PB)} colSpan={2}><Opt label="있음" checked={d.rel_trade === '있음'} /><Opt label="없음" checked={d.rel_trade === '없음'} /></td>
            <td style={th(P, PB)} colSpan={2}>가수금 / 가지급금</td>
            <td style={td(PB)} colSpan={4}><Val v={d.fs_suspense} /></td>
          </tr>
          <tr>
            <td style={th(P, PB)}>임원 사고</td>
            <td style={td(PB)}><Opt label="있음" checked={d.corp_exec_issue === '있음'} /><Opt label="없음" checked={d.corp_exec_issue === '없음'} /></td>
            <td style={th(P, PB)} colSpan={2}>관계회사 세금체납</td>
            <td style={td(PB)} colSpan={2}><Opt label="있음" checked={d.rel_tax === '있음'} /><Opt label="없음" checked={d.rel_tax === '없음'} /></td>
            <td style={th(P, PB)} colSpan={2}>단기/장기 차입금</td>
            <td style={td(PB)} colSpan={4}><Val v={d.fs_debt} /></td>
          </tr>

        </tbody>
      </table>

      {/* ━━ 미팅 메모 (빈 필기란) ━━ */}
      <div style={{
        minHeight: isPrint ? 0 : 80, position: 'relative', zIndex: 1,
        border: `1px solid ${GB}`, marginTop: -1, padding: '5px 8px',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
          <span style={{ fontWeight: 800, fontSize: '1.05em', color: NAVY, letterSpacing: 2, borderBottom: `2px solid ${GOLD}`, paddingBottom: 1, fontFamily: '"Noto Serif KR","Batang",serif' }}>미팅 메모</span>
          <div style={{ display: 'flex', gap: 20 }}>
            {['작성자', '확인자'].map(label => (
              <div key={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                <span style={{ fontSize: '0.85em', color: GOLD, fontWeight: 700, letterSpacing: 1 }}>{label}</span>
                <div style={{ border: `1px solid ${GB}`, width: 58, height: 30, borderRadius: 2 }} />
              </div>
            ))}
          </div>
        </div>
        <div>
          {Array.from({ length: isPrint ? 7 : 5 }).map((_, i) => (
            <div key={i} style={{
              borderBottom: '1px solid #dcd8cb',
              height: isPrint ? '6mm' : 18,
              marginBottom: isPrint ? 0 : 4,
            }} />
          ))}
        </div>
      </div>
      <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', marginTop: isPrint ? 2 : 6, fontSize: '0.72em', letterSpacing: 4, color: GOLD, fontWeight: 700 }}>HUNDRED CONSULTING</div>

    </div>
  )
}
