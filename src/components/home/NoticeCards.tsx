'use client'

import { useState } from 'react'
import { COMPANY } from '@/lib/companyInfo'

// 홈페이지 안내 3종(사칭 주의 · 불법 브로커 · 수수료 구조)의 내용 — 팝업과 첫 화면 알림존이 똑같이 쓴다 (대표 지시 2026-12-14)
export const BROKER_IMAGE = '/images/semas-broker-notice.png'

export const NOTICE_HEADS: Record<'scam' | 'broker' | 'fee', { eyebrow: string; title: React.ReactNode }> = {
  scam: { eyebrow: '고객 보호 안내', title: <><span className="mr-1">📢</span>헌드레드컨설팅 <span className="text-[#E8D080]">사칭에 유의</span>하세요</> },
  broker: { eyebrow: '공공기관 안내', title: <>정책자금 <span className="text-[#E8D080]">불법 브로커</span>, 꼭 확인하세요</> },
  fee: { eyebrow: '계약 전 확인', title: <>수수료 구조, <span className="text-[#E8D080]">꼭 확인</span>하세요</> },
}

const BROKER_TYPES: { no: string; tag: string; text: string; law: string }[] = [
  { no: '①', tag: '계약 불이행', text: '성공 조건부 계약을 체결하고, 수수료를 선지급 받은 후 대출 실패 시 선지급금 반환청구에 응하지 않는 경우', law: '형법 제347조에 의한 사기에 해당' },
  { no: '②', tag: '대출심사 허위 대응', text: '재무제표 분석, 사업계획 과대포장 등 허위로 신청서류를 작성해주고 수수료를 요구하는 경우', law: '형법 제347조에 의한 사기에 해당' },
  { no: '③', tag: '허위 대출약속', text: '지원자격이 안되는 기업(요건미흡 등)을 대상으로 정책자금을 받아주겠다며 대가를 요구하는 경우', law: '형법 제347조에 의한 사기에 해당' },
  { no: '④', tag: '부정청탁', text: '정부기관, 공공기관 직원 등과의 인적 네트워크를 통해 정책자금 지원이 가능하도록 하겠다고 약속하고, 착수금 등을 요구하는 경우', law: '형법 제347조에 의한 사기에 해당, 청탁금지법 제5조에 의한 부정청탁의 금지 위반' },
  { no: '⑤', tag: '정부기관 등 사칭', text: '제3자가 정부 공무원이나 공공기관 직원의 명함을 임의로 사용하거나 허위로 정책자금 관련 기관 직원을 사칭하는 경우', law: '형법 제347조에 해당, 형법 제118조에 의한 공무원자격사칭에 해당' },
  { no: '⑥', tag: '부당 보험영업 행위', text: '보험계약 모집 시 보험계약자에게 정책자금 신청 등을 대행해 주거나, 대행을 약속하고 보험을 모집하는 경우', law: '보험업법 제98조에 의한 특별이익의 제공 금지 위반' },
]

export function ScamBody() {
  return (
    <div className="px-5 py-4 overflow-y-auto flex-1 flex flex-col justify-between gap-3">
      <p className="text-[12px] text-[#0b2140]/65 leading-relaxed text-center">
        최근 당사를 사칭한 연락이 늘고 있어 안내드립니다.<br />
        헌드레드컨설팅은 <b className="text-[#0b2140]">정식 상담 절차</b>를 통해서만 진행하며,<br />
        아래와 같은 요구는 저희와 무관합니다.
      </p>
      <div className="rounded-xl bg-[#f4f5f8] border border-[#e4e7ee] p-3.5">
        <p className="text-[12px] font-bold text-[#b42b2b] mb-2">⚠ 이런 요구는 의심하세요</p>
        <ul className="space-y-1.5">
          {['정부·공공기관 소속이라며 접근해 오는 경우', '직원이라며 개인 계좌로 입금을 요구하는 경우'].map(t => (
            <li key={t} className="flex gap-2 text-[11.5px] text-[#0b2140]/75 leading-snug">
              <span className="text-[#c0392b] font-black shrink-0">✕</span>{t}
            </li>
          ))}
        </ul>
      </div>
      <a href={COMPANY.phoneHref}
        className="block rounded-xl text-center py-3 bg-gradient-to-br from-[#10203a] to-[#0a1424] hover:brightness-110 transition">
        <span className="block text-[10.5px] text-white/55">의심스러운 연락을 받으셨다면</span>
        <span className="block text-[17px] font-black text-[#E8D080] mt-0.5 tracking-wide">대표번호 {COMPANY.phone}</span>
      </a>
    </div>
  )
}

export function BrokerBody() {
  const [imgOk, setImgOk] = useState(true)   // 원본 이미지가 없으면 문구판으로 대신 보여 준다
  if (imgOk) return (
    <div className="overflow-y-auto bg-white flex-1">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={BROKER_IMAGE} alt="소상공인 정책자금 불법 브로커 신고센터 안내" className="w-full h-auto block" onError={() => setImgOk(false)} />
    </div>
  )
  return (
    <div className="px-4 py-3.5 overflow-y-auto space-y-3 flex-1">
      <p className="text-[11.5px] text-center font-black text-[#0b2140]">소상공인 정책자금 불법 브로커 신고센터</p>
      <div>
        <p className="text-[11.5px] font-black text-[#0b2140] mb-1.5">불법 브로커 신고 유형 및 판단기준</p>
        <div className="rounded-lg border border-[#e4e7ee] overflow-hidden text-[10.5px]">
          {BROKER_TYPES.map(t => (
            <div key={t.no} className="px-2.5 py-2 leading-relaxed border-t first:border-t-0 border-[#e4e7ee]">
              <p className="text-[#0b2140]/75"><b className="text-[#0b2140]">{t.no} ({t.tag})</b> {t.text}</p>
              <p className="text-[#b42b2b] mt-0.5">- {t.law}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="text-[10.5px] text-[#0b2140]/50 leading-relaxed text-center">
        위 사례에 해당하는 연락을 받으셨다면 소상공인시장진흥공단 신고센터에 신고하실 수 있으며, 궁금한 점은 대표번호 <a href={COMPANY.phoneHref} className="text-[#a8873f] font-bold">{COMPANY.phone}</a>로 문의해 주세요.
      </p>
    </div>
  )
}

export function FeeBody() {
  return (
    <div className="flex-1 flex flex-col justify-between gap-3 px-5 py-4 bg-gradient-to-br from-white to-[#e8f1fb] overflow-y-auto">
      <div className="flex items-start gap-3">
        <h3 className="flex-1 text-[19px] leading-snug font-black text-[#0b2140]">대출 <span className="text-[#c0392b]">승인금액의 %</span>로<br />수수료를 받는 업체,<br />괜찮을까요?</h3>
        <span className="shrink-0 mt-1 w-[58px] h-[58px] rounded-full border-2 border-[#c0392b] text-[#c0392b] flex flex-col items-center justify-center -rotate-6 leading-none"><b className="text-[15px]">주의</b><i className="text-[7px] not-italic tracking-wider mt-0.5">CHECK</i></span>
      </div>
      <ul className="space-y-2">
        <li className="flex gap-2 text-[12px] leading-snug text-[#0b2140]"><span className="shrink-0 w-4 h-4 mt-0.5 rounded-full bg-[#1f5fbf] text-white text-[10px] font-black flex items-center justify-center">?</span><span><b>수수료가 승인금액의 일정 비율로 정해져 있나요?</b><br /><span className="text-[10.5px] text-[#0b2140]/55">대부업법 등 관련 법령 위반 소지가 있을 수 있습니다</span></span></li>
        <li className="flex gap-2 text-[12px] leading-snug text-[#0b2140]"><span className="shrink-0 w-4 h-4 mt-0.5 rounded-full bg-[#1f5fbf] text-white text-[10px] font-black flex items-center justify-center">?</span><b>수수료 산정 기준과 환불 조건이 서면 계약서에 분명한가요?</b></li>
      </ul>
      <div className="flex gap-2 items-start rounded-xl bg-[#e4f5ea] border border-[#bfe5cc] px-3 py-2.5 text-[11.5px] leading-snug text-[#0b2140]">
        <span className="shrink-0 w-4 h-4 mt-0.5 rounded-full bg-[#2e8b57] text-white text-[10px] font-black flex items-center justify-center">✓</span>
        <span>헌드레드컨설팅은 <b>승인금액과 연동되지 않는 정액 관리비</b>로 계약하며, 비용 구조를 계약 전에 투명하게 안내합니다.</span>
      </div>
    </div>
  )
}

export function NoticeHead({ k, onClose, compact }: { k: 'scam' | 'broker' | 'fee'; onClose?: () => void; compact?: boolean }) {
  const h = NOTICE_HEADS[k]
  return (
    <div className={'relative text-center bg-gradient-to-br from-[#10203a] to-[#0a1424] shrink-0 ' + (compact ? 'px-4 pt-3 pb-2.5' : 'px-5 pt-5 pb-4')}>
      <p className="text-[9.5px] tracking-[0.35em] text-[#C5A258] font-semibold mb-1">{h.eyebrow}</p>
      <h2 className={'font-black leading-snug text-white ' + (compact ? 'text-[14px]' : 'text-[16px]')}>{h.title}</h2>
      {onClose && <button type="button" aria-label="닫기" onClick={onClose}
        className="absolute top-3 right-3 w-7 h-7 rounded-lg border border-[#C5A258]/45 text-white/65 hover:text-white hover:border-[#C5A258] transition-colors text-sm">✕</button>}
    </div>
  )
}
