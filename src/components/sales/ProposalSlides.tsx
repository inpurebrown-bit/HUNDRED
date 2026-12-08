'use client'

import React from 'react'
import type { Card, ProposalData, ProposalFee } from '@/lib/proposal/types'

// 대표님께 보여 주는 1280×720 슬라이드. 인쇄 창에도 그대로 옮겨지도록 모양은 모두 inline style 로 둔다
const NAVY = '#0b2140', NAVY2 = '#122d56', GOLD = '#C5A258', GOLD2 = '#e6cf94', IVORY = '#f7f4ec', INK = '#14223d', MUTE = '#5d6880', LINE = '#e2dcca'
export const SLIDE_W = 1280, SLIDE_H = 720

export interface SlidePage { key: string; name: string; node: React.ReactNode }

const won = (n: number) => n.toLocaleString('ko-KR') + '원'

function Frame({ children, dark, no, company }: { children: React.ReactNode; dark?: boolean; no?: number; company?: string }) {
  return (
    <div className="hp-slide" style={{ width: SLIDE_W, height: SLIDE_H, position: 'relative', overflow: 'hidden', background: dark ? `linear-gradient(135deg, ${NAVY2}, ${NAVY} 60%, #07162c)` : IVORY, color: dark ? '#fff' : INK, wordBreak: 'keep-all', fontFamily: "Pretendard, 'Malgun Gothic', sans-serif", WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } as React.CSSProperties}>
      {children}
      {no !== undefined && (
        <div style={{ position: 'absolute', left: 72, right: 72, bottom: 30, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${dark ? 'rgba(197,162,88,.35)' : LINE}`, paddingTop: 12, fontSize: 12, letterSpacing: '.18em', color: dark ? GOLD2 : MUTE }}>
          <span>HUNDRED CONSULTING</span><span>{company} · {String(no).padStart(2, '0')}</span>
        </div>
      )}
    </div>
  )
}

function Head({ kicker, title, dark }: { kicker: string; title: string; dark?: boolean }) {
  return (
    <div style={{ position: 'absolute', left: 72, right: 72, top: 54 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: GOLD, fontSize: 15, fontWeight: 800, letterSpacing: '.16em' }}>
        <span style={{ width: 34, height: 2, background: GOLD, display: 'inline-block' }} />{kicker}
      </div>
      <div style={{ marginTop: 12, fontSize: title.length > 30 ? 32 : 38, fontWeight: 800, letterSpacing: '-.02em', lineHeight: 1.25, color: dark ? '#fff' : NAVY }}>{title}</div>
    </div>
  )
}

const Body = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <div style={{ position: 'absolute', left: 72, right: 72, top: 180, bottom: 86, ...style }}>{children}</div>
)

function Cards({ items, cols, dark, numbered }: { items: Card[]; cols: number; dark?: boolean; numbered?: boolean }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 20, height: '100%' }}>
      {items.map((c, i) => (
        <div key={i} style={{ position: 'relative', background: dark ? 'rgba(255,255,255,.06)' : '#fff', border: `1px solid ${dark ? 'rgba(197,162,88,.35)' : LINE}`, borderRadius: 14, padding: cols >= 4 ? '22px 22px' : '22px 32px', boxShadow: dark ? 'none' : '0 10px 26px -18px rgba(11,33,64,.45)', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          {numbered && <div style={{ position: 'absolute', right: 16, bottom: -14, fontSize: 84, fontWeight: 900, color: dark ? 'rgba(230,207,148,.13)' : 'rgba(197,162,88,.17)', lineHeight: 1 }}>{String(i + 1).padStart(2, '0')}</div>}
          {c.label && <div style={{ fontSize: 16, fontWeight: 800, color: GOLD, marginBottom: 10, letterSpacing: '.06em' }}>{c.label}</div>}
          <div style={{ position: 'relative', fontSize: cols >= 3 ? 25 : 27, fontWeight: 800, color: dark ? '#fff' : NAVY, lineHeight: 1.35 }}>{c.title}</div>
          <div style={{ position: 'relative', marginTop: 14, fontSize: cols >= 4 ? 18 : 19.5, lineHeight: 1.65, color: dark ? '#d5deef' : MUTE }}>{c.desc}</div>
        </div>
      ))}
    </div>
  )
}

function Table({ head, rows, widths }: { head: string[]; rows: string[][]; widths: string[] }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, background: '#fff', border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden', fontSize: rows.length > 4 ? 17 : 19 }}>
      <tbody>
        <tr>{head.map((h, i) => <td key={h} style={{ width: widths[i], background: NAVY, color: GOLD2, fontWeight: 800, padding: '14px 20px', fontSize: 16, letterSpacing: '.05em' }}>{h}</td>)}</tr>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((v, k) => <td key={k} style={{ padding: rows.length > 4 ? '14px 20px' : '24px 20px', borderTop: `1px solid ${LINE}`, verticalAlign: 'top', lineHeight: 1.55, fontWeight: k === 0 ? 800 : 400, color: k === 0 ? NAVY : MUTE }}>{v}</td>)}</tr>
        ))}
      </tbody>
    </table>
  )
}

export function buildSlides(d: ProposalData, fee: ProposalFee, meta: { logo: string; date: string; manager: string; managerPhone: string }): SlidePage[] {
  const out: { key: string; name: string; render: (no: number) => React.ReactNode }[] = []
  const add = (key: string, name: string, render: (no: number) => React.ReactNode) => out.push({ key, name, render })
  const co = d.company
  const Logo = ({ size }: { size: number }) => (
    <div style={{ width: size, height: size, borderRadius: '50%', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flex: 'none' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={meta.logo} alt="헌드레드컨설팅" style={{ width: size * 0.92, height: size * 0.92, objectFit: 'contain', transform: 'scale(1.5)' }} />
    </div>
  )
  const ghost = <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}><div style={{ position: 'absolute', right: -40, bottom: -150, fontSize: 520, fontWeight: 900, letterSpacing: '-.06em', color: 'rgba(197,162,88,.09)', lineHeight: 1 }}>100</div></div>

  add('cover', '표지', () => (
    <Frame dark>
      {ghost}
      <div style={{ position: 'absolute', left: 72, top: 56, display: 'flex', alignItems: 'center', gap: 16 }}>
        <Logo size={58} /><div><div style={{ fontSize: 17, fontWeight: 800, letterSpacing: '.2em' }}>HUNDRED CONSULTING</div><div style={{ fontSize: 13, color: GOLD2, marginTop: 3 }}>헌드레드컨설팅 · 성장 전략 제안</div></div>
      </div>
      <div style={{ position: 'absolute', left: 72, right: 200, top: 220 }}>
        <div style={{ width: 80, height: 4, background: GOLD, marginBottom: 30 }} />
        <div style={{ fontSize: co.length > 12 ? 56 : 74, fontWeight: 900, lineHeight: 1.18, letterSpacing: '-.03em' }}>{co}</div>
        <div style={{ fontSize: co.length > 12 ? 44 : 54, fontWeight: 300, color: GOLD2, marginTop: 6 }}>성장 전략 로드맵</div>
        <div style={{ fontSize: 26, color: '#d5deef', marginTop: 28, lineHeight: 1.5 }}>{d.headline}</div>
      </div>
      <div style={{ position: 'absolute', left: 72, bottom: 54, fontSize: 19, color: '#d5deef' }}>{co} {d.ceo} 대표님 귀하 · {meta.date}</div>
    </Frame>
  ))

  if (d.agreements.length) add('agree', '상담에서 확인한 방향', no => (
    <Frame no={no} company={co}><Head kicker="상담에서 확인한 내용" title={`대표님과 확인한 ${d.agreements.length}가지 방향입니다`} /><Body><Cards items={d.agreements} cols={2} numbered /></Body></Frame>
  ))

  if (d.profile.length) add('profile', '현재 모습', no => (
    <Frame no={no} company={co}>
      <Head kicker={`${co}의 지금`} title={d.summaryLine || '지금 가진 것에서 출발합니다'} />
      <Body style={{ display: 'grid', gridTemplateColumns: d.stats.length ? '1fr 330px' : '1fr', gap: 26 }}>
        <div style={{ alignSelf: 'start' }}><Table head={['구분', '내용']} widths={['180px', 'auto']} rows={d.profile.map(p => [p.k, p.v])} /></div>
        {d.stats.length > 0 && (
          <div style={{ background: NAVY, borderRadius: 16, padding: '30px 30px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 26 }}>
            {d.stats.map((s, i) => <div key={i}><div style={{ fontSize: s.value.length > 9 ? 32 : 44, fontWeight: 900, color: GOLD2, lineHeight: 1.15 }}>{s.value}</div><div style={{ fontSize: 17, color: '#d5deef', marginTop: 6 }}>{s.label}</div></div>)}
          </div>
        )}
      </Body>
    </Frame>
  ))

  if (d.tasks.length) add('tasks', '지금 풀어야 할 것', no => (
    <Frame no={no} company={co}><Head kicker="지금 풀어야 할 것" title="먼저 이것부터 정리하면 다음 문이 열립니다" /><Body style={{ bottom: 150 }}><Cards items={d.tasks} cols={d.tasks.length} numbered /></Body></Frame>
  ))

  if (d.growth.length) add('growth', '성장 로드맵', no => (
    <Frame no={no} company={co}>
      <Head kicker="성장 로드맵" title={`${co}가 올라갈 ${d.growth.length}개의 계단`} />
      <Body style={{ display: 'flex', alignItems: 'flex-end', gap: 16, top: 170 }}>
        {d.growth.map((g, i) => {
          const last = i === d.growth.length - 1
          return (
            <div key={i} style={{ flex: 1, height: `${62 + (38 / Math.max(1, d.growth.length - 1)) * i}%`, background: last ? `linear-gradient(160deg, ${NAVY2}, ${NAVY})` : '#fff', border: `1px solid ${last ? NAVY : LINE}`, borderTop: `5px solid ${GOLD}`, borderRadius: '12px 12px 4px 4px', padding: '22px 22px' }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: GOLD, letterSpacing: '.08em' }}>{g.label}</div>
              <div style={{ fontSize: 23, fontWeight: 800, marginTop: 8, color: last ? '#fff' : NAVY, lineHeight: 1.35 }}>{g.title}</div>
              <div style={{ fontSize: 17, marginTop: 12, lineHeight: 1.6, color: last ? '#d5deef' : MUTE }}>{g.desc}</div>
            </div>
          )
        })}
      </Body>
    </Frame>
  ))

  const it = d.item
  if (it) {
    add('item', '추천 아이템', no => (
      <Frame dark no={no} company={co}>
        {ghost}
        <Head dark kicker="추천 아이템 · 중소기업 전략기술로드맵 연계" title="대표님 사업에서 나온 아이템입니다" />
        <div style={{ position: 'absolute', left: 72, right: 72, top: 210 }}>
          <div style={{ fontSize: it.name.length > 22 ? 40 : 52, fontWeight: 900, lineHeight: 1.22, color: GOLD2, maxWidth: 940 }}>{it.name}</div>
          <div style={{ fontSize: 21, marginTop: 18, color: '#e5ebf7', maxWidth: 900, lineHeight: 1.55 }}>{it.oneLine}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.7fr', gap: 20, marginTop: 40 }}>
            <div style={{ border: `1px solid rgba(197,162,88,.45)`, borderRadius: 12, padding: '20px 24px', background: 'rgba(255,255,255,.05)' }}>
              <div style={{ fontSize: 13, color: GOLD, fontWeight: 800 }}>전략기술로드맵 2026~2028</div>
              <div style={{ fontSize: 23, fontWeight: 800, marginTop: 12, lineHeight: 1.4 }}>{it.field.replace('>', ' › ')}</div>
              <div style={{ fontSize: 20, color: GOLD2, marginTop: 8 }}>{it.fieldItem}</div>
            </div>
            <div style={{ border: `1px solid rgba(197,162,88,.45)`, borderRadius: 12, padding: '20px 24px', background: 'rgba(255,255,255,.05)' }}>
              <div style={{ fontSize: 13, color: GOLD, fontWeight: 800 }}>왜 지금 이 방향인가</div>
              <div style={{ fontSize: 19, color: '#e5ebf7', marginTop: 12, lineHeight: 1.65 }}>{it.why}</div>
            </div>
          </div>
        </div>
      </Frame>
    ))
    add('how', '작동 구조', no => (
      <Frame no={no} company={co}>
        <Head kicker="작동 구조" title="입력에서 결과까지 한 번에 이어집니다" />
        <Body style={{ display: 'flex', alignItems: 'stretch', gap: 14, bottom: 190 }}>
          {([['입력', it.input], ['처리', it.process], ['결과', it.output]] as [string, Card][]).map(([l, c], i) => (
            <React.Fragment key={l}>
              {i > 0 && <div style={{ alignSelf: 'center', color: GOLD, fontSize: 34, fontWeight: 900 }}>→</div>}
              <div style={{ flex: i === 1 ? 1.35 : 1, background: i === 1 ? NAVY : '#fff', border: `1px solid ${i === 1 ? NAVY : LINE}`, borderRadius: 14, padding: '28px 28px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: GOLD, letterSpacing: '.14em' }}>{l}</div>
                <div style={{ fontSize: 27, fontWeight: 800, marginTop: 12, color: i === 1 ? '#fff' : NAVY, lineHeight: 1.35 }}>{c.title}</div>
                <div style={{ fontSize: 19.5, marginTop: 16, lineHeight: 1.75, color: i === 1 ? '#c9d3e8' : MUTE }}>{c.desc}</div>
              </div>
            </React.Fragment>
          ))}
        </Body>
      </Frame>
    ))
    if (it.modules.length) add('modules', '핵심 기능', no => (
      <Frame no={no} company={co}><Head kicker="핵심 기능" title={`${it.modules.length}개의 기능이 하나로 움직입니다`} /><Body><Cards items={it.modules} cols={2} numbered /></Body></Frame>
    ))
    if (it.strengths.length) add('strength', '왜 이 대표님인가', no => (
      <Frame dark no={no} company={co}><Head dark kicker="왜 이 아이템인가" title={`${co}이기에 할 수 있습니다`} /><Body><Cards items={it.strengths} cols={2} dark numbered /></Body></Frame>
    ))
  }

  const pts = d.patents || []
  if (pts.length) add('patent', '특허 · 사업 연결', no => (
    <Frame no={no} company={co}>
      <Head kicker="특허 출원 계획 · 중소기업 전략기술로드맵" title={`이 특허 ${pts.length}건을, 대표님 사업의 여기에 연결합니다`} />
      <Body style={{ top: 168, bottom: 80, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {pts.map((p, i) => (
          <div key={i} style={{ flex: 1, minHeight: 0, maxHeight: 200, display: 'grid', gridTemplateColumns: '350px 1fr 24px 1fr', alignItems: 'stretch', gap: 10 }}>
            <div style={{ background: NAVY, borderRadius: 12, padding: '10px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'center', overflow: 'hidden' }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: GOLD }}>특허 {i + 1}{p.when ? ` · ${p.when}` : ''}</div>
              <div style={{ fontSize: p.title.length > 30 ? 17 : 19, fontWeight: 800, color: '#fff', lineHeight: 1.35, marginTop: 4 }}>{p.title}</div>
              <div style={{ fontSize: 12.5, color: GOLD2, marginTop: 6, lineHeight: 1.35 }}>로드맵 {p.field} › {p.fieldItem}</div>
            </div>
            <div style={{ background: '#fff', border: `1px solid ${LINE}`, borderRadius: 12, padding: '6px 14px', display: 'flex', flexDirection: 'column', justifyContent: 'center', overflow: 'hidden' }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: GOLD }}>무엇을 특허로</div>
              <div style={{ fontSize: p.tech.length > 90 ? 13.5 : 15, color: INK, lineHeight: 1.45, marginTop: 3 }}>{p.tech}</div>
            </div>
            <div style={{ alignSelf: 'center', color: GOLD, fontSize: 22, fontWeight: 900 }}>→</div>
            <div style={{ background: '#fffaf0', border: `2px solid ${GOLD}`, borderRadius: 12, padding: '6px 14px', display: 'flex', flexDirection: 'column', justifyContent: 'center', overflow: 'hidden' }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: '#8a6d2b' }}>대표님 사업 연결</div>
              <div style={{ fontSize: p.link.length > 70 ? 13.5 : 15, color: INK, lineHeight: 1.4, marginTop: 2, fontWeight: 600 }}>{p.link}</div>
              {p.use && <div style={{ fontSize: 11.5, color: MUTE, marginTop: 3, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: pts.length > 2 ? 1 : 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>활용: {p.use}</div>}
            </div>
          </div>
        ))}
        <div style={{ fontSize: 12.5, color: MUTE }}>출원은 변리사가 진행합니다. 등록 여부는 특허청 심사로 정해지며, 출원 전에 선행기술을 확인합니다.</div>
      </Body>
    </Frame>
  ))

  if (d.nextItems.length) add('next', '후속 아이템', no => (
    <Frame no={no} company={co}><Head kicker="이어지는 아이템" title="한 번으로 끝나지 않게, 다음까지 준비합니다" /><Body><Table head={['아이템 (추천 순)', '로드맵 분야', '활용 시점']} widths={['46%', '22%', '32%']} rows={d.nextItems.map(n => [n.item, n.field, n.when])} /></Body></Frame>
  ))

  if (d.certs.length) add('cert', '인증·조직', no => (
    <Frame no={no} company={co}><Head kicker="인증 · 연구조직" title="갖춰 두면 평가에서 달라지는 것들" /><Body><Table head={['항목', '왜 필요한가', '지금', '준비할 것']} widths={['19%', '31%', '17%', '33%']} rows={d.certs.map(c => [c.name, c.why, c.now, c.prepare])} /></Body></Frame>
  ))

  if (d.funds.length) add('fund', '정책자금 검토', no => (
    <Frame no={no} company={co}>
      <Head kicker="정책자금" title="대표님 조건에 맞춰 검토할 길입니다" />
      <Body><Table head={['기관', '검토할 자금', '함께 확인할 것']} widths={['22%', '33%', '45%']} rows={d.funds.map(f => [f.org, f.target, f.check])} />
        <div style={{ marginTop: 18, fontSize: 16, color: MUTE }}>실행 여부와 금액·금리는 각 기관의 심사로 정해집니다. 접수 시점의 공고를 기준으로 다시 확인합니다.</div>
      </Body>
    </Frame>
  ))

  if (d.schedule.length) add('plan', '일정', no => (
    <Frame no={no} company={co}>
      <Head kicker="1년 일정" title="언제 무엇을 하는지 먼저 정하고 시작합니다" />
      <Body style={{ display: 'grid', gridTemplateColumns: d.clientTodo.length ? '1.35fr 1fr' : '1fr', gap: 30 }}>
        <div style={{ position: 'relative' }}>
          <div style={{ position: 'absolute', left: 17, top: 10, bottom: 30, width: 2, background: GOLD }} />
          {d.schedule.map((s, i) => (
            <div key={i} style={{ position: 'relative', display: 'flex', gap: 18, marginBottom: d.schedule.length > 4 ? 16 : 28 }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: NAVY, color: GOLD2, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, flex: 'none' }}>{i + 1}</div>
              <div style={{ paddingTop: 4 }}><div style={{ fontWeight: 800, color: NAVY, fontSize: 21 }}>{s.when}</div><div style={{ fontSize: 17.5, color: MUTE, marginTop: 4, lineHeight: 1.45 }}>{s.what}</div></div>
            </div>
          ))}
        </div>
        {d.clientTodo.length > 0 && (
          <div style={{ background: '#fff', border: `1px solid ${LINE}`, borderRadius: 16, padding: '24px 26px', alignSelf: 'start' }}>
            <div style={{ fontSize: 21, fontWeight: 800, color: NAVY, marginBottom: 12 }}>대표님께서 확인해 주실 것</div>
            {d.clientTodo.map((t, i) => <div key={i} style={{ borderTop: `1px solid ${LINE}`, padding: '14px 0', fontSize: 17.5, lineHeight: 1.5 }}><b style={{ color: GOLD }}>{t.who}</b><div style={{ color: INK, marginTop: 3 }}>{t.what}</div></div>)}
          </div>
        )}
      </Body>
    </Frame>
  ))

  add('promise', '헌드레드의 방식', no => (
    <Frame dark no={no} company={co}>
      <Head dark kicker="HUNDRED의 방식" title="처음부터 끝까지 이렇게 일합니다" />
      <Body style={{ bottom: 140 }}><Cards dark numbered cols={4} items={[
        { title: '있는 그대로 진단', desc: '가능한 것과 어려운 것을 처음에 나눠 말씀드립니다. 안 되는 이유까지 설명합니다.' },
        { title: '대표님 명의로', desc: '신청·접수는 대표님 명의로 합니다. 저희는 서류 작성과 절차를 곁에서 지원합니다.' },
        { title: '전용 채널과 기록', desc: '담당 관리팀과 전용 톡방을 열고, 진행한 일을 기록으로 남깁니다.' },
        { title: '기준을 문서로', desc: '업무 범위와 해지·정산 기준을 계약서와 별지에 적어 드립니다.' },
      ]} /></Body>
    </Frame>
  ))

  add('terms', '진행 조건', no => {
    const total = (fee.prepay || 0) + (fee.balance || 0)
    return (
      <Frame no={no} company={co}>
        <Head kicker="진행 조건" title="승인 금액에 따른 수수료 없이, 1년 관리비로" />
        <Body style={{ bottom: 150 }}><Cards cols={3} items={[
          { label: '업무 범위', title: '1년 경영지도·자문', desc: `정책자금 검토, 서류와 계획 준비${d.certs.length ? ', ' + d.certs.map(c => c.name).join(' · ') + ' 검토' : ''}. 정확한 범위는 계약서 별지 1에 담습니다.` },
          { label: '비용', title: total ? `${won(total)} (부가세 별도)` : '선금 + 잔금', desc: total ? `선금 ${won(fee.prepay || 0)}${fee.balance ? `, 잔금 ${won(fee.balance)} (계약일부터 90일 이내)` : ''}. 승인 금액에 따른 추가 수수료는 없습니다.` : '연매출과 업무 범위에 따라 정합니다. 잔금은 계약일부터 90일 이내이며, 승인 금액에 따른 추가 수수료는 없습니다.' },
          { label: '약속', title: '기준을 숨기지 않습니다', desc: '승인·선정 여부와 금액은 기관의 심사로 정해집니다. 중도 해지 시 정산은 계약서 제10조와 별지 2에 따릅니다.' },
        ]} /></Body>
      </Frame>
    )
  })

  add('close', '마무리', () => (
    <Frame dark>
      {ghost}
      <div style={{ position: 'absolute', left: 72, top: 190 }}>
        <div style={{ width: 80, height: 4, background: GOLD, marginBottom: 30 }} />
        <div style={{ fontSize: 56, fontWeight: 900, lineHeight: 1.3 }}>{co}의 다음 단계,<br /><span style={{ color: GOLD2 }}>헌드레드가 함께합니다.</span></div>
      </div>
      <div style={{ position: 'absolute', left: 72, bottom: 60, display: 'flex', alignItems: 'center', gap: 18 }}>
        <Logo size={62} />
        <div style={{ fontSize: 15, color: '#c9d3e8', lineHeight: 1.7 }}>
          <div style={{ fontWeight: 800, color: '#fff', fontSize: 17 }}>헌드레드컨설팅{meta.manager ? ` · 담당 ${meta.manager}` : ''}{meta.managerPhone ? ` ${meta.managerPhone}` : ''}</div>
          서울특별시 구로구 디지털로243, G-하이시티 911호 · 사업자등록번호 533-36-01551
        </div>
      </div>
    </Frame>
  ))

  return out.map((s, i) => ({ key: s.key, name: s.name, node: s.render(i + 1) }))
}
