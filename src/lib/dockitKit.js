/* 헌드레드 문서 양식 — 구조화 데이터(JSON) → 디자인된 A4 HTML.
   기관 스크립트 · 수행계획서 · 지식 가이드 등 모든 문서가 이 한 양식으로 나온다. (브라우저·Node 공용) */
(function (root) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // **굵게**, ==빨간 강조(채울 값·확인)==, ~~연한 보조~~
  const fm = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/==(.+?)==/g, '<em class="ph">$1</em>').replace(/~~(.+?)~~/g, '<span class="dim">$1</span>').replace(/&lt;br&gt;/g, '<br>').replace(/\n/g, '<br>');
  const A = v => (Array.isArray(v) ? v : []);
  const pad = n => String(n).padStart(2, '0');

  const KIND = { tip: ['TIP', 'tip'], check: ['확인', 'check'], warn: ['주의', 'warn'], key: ['핵심', 'key'], info: ['참고', 'info'], must: ['중요', 'warn'], ok: ['TIP', 'tip'], attitude: ['태도', 'info'] };
  const badge = (kind, label) => { const k = KIND[kind] || KIND.info; return '<span class="bdg ' + k[1] + '">' + esc(label || k[0]) + '</span>'; };

  const B = {
    h3: b => '<h3 class="h3">' + fm(b.text) + '</h3>',
    p: b => '<p class="p">' + fm(b.text) + '</p>',
    list: b => '<ul class="ul ' + (b.style || 'dot') + '">' + A(b.items).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul>',
    callout: b => {
      const k = KIND[b.kind] || KIND.tip;
      return '<div class="co ' + k[1] + '"><span class="lb">' + esc(b.label || k[0]) + '</span><div class="tx">' + (b.title ? '<b class="ttl">' + fm(b.title) + '</b>' : '') + (b.text ? '<span>' + fm(b.text) + '</span>' : '') + (b.items ? '<ul>' + A(b.items).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul>' : '') + '</div></div>';
    },
    cards: b => '<div class="cards c' + (b.cols || 3) + '">' + A(b.items).map((c, i) => '<div class="card' + (c.hl ? ' hl' : '') + '">' + (c.tag ? '<span class="ctag">' + esc(c.tag) + '</span>' : '') + (c.n != null ? '<span class="cn">' + esc(c.n === true ? i + 1 : c.n) + '</span>' : '') + '<b class="ct">' + fm(c.title) + '</b>' + (c.text ? '<p>' + fm(c.text) + '</p>' : '') + (c.items ? '<ul>' + A(c.items).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul>' : '') + (c.foot ? '<small>' + fm(c.foot) + '</small>' : '') + '</div>').join('') + '</div>',
    kpis: b => '<div class="kpis k' + Math.min(4, A(b.items).length) + '">' + A(b.items).map(k => '<div class="kpi ' + (k.tone || '') + '"><small>' + fm(k.label) + '</small><b>' + fm(k.value) + '</b>' + (k.sub ? '<span>' + fm(k.sub) + '</span>' : '') + '</div>').join('') + '</div>',
    table: b => {
      const al = b.align || [], w = b.w || [];
      const th = A(b.head).map((h, i) => '<th class="' + (al[i] || '') + '"' + (w[i] ? ' style="width:' + w[i] + '"' : '') + '>' + fm(h) + '</th>').join('');
      const tr = A(b.rows).map(r => '<tr' + (r.hl ? ' class="hl"' : '') + '>' + A(r.c || r).map((c, i) => '<td class="' + (al[i] || '') + (b.first && i === 0 ? ' fst' : '') + '">' + fm(c) + '</td>').join('') + '</tr>').join('');
      return '<div class="tbw">' + (b.cap ? '<div class="tcap"><b>' + fm(b.cap) + '</b>' + (b.unit ? '<span>' + esc(b.unit) + '</span>' : '') + '</div>' : '') + '<table class="tb"><thead><tr>' + th + '</tr></thead><tbody>' + tr + '</tbody></table>' + (b.note ? '<div class="tnote">' + fm(b.note) + '</div>' : '') + '</div>';
    },
    steps: b => '<div class="steps s' + Math.min(5, A(b.items).length) + '">' + A(b.items).map((s, i) => '<div class="step"><span class="sn">STEP ' + esc(s.n || i + 1) + '</span><b>' + fm(s.title) + '</b>' + (s.text ? '<p>' + fm(s.text) + '</p>' : '') + '</div>').join('') + '</div>',
    flow: b => '<div class="flow">' + A(b.items).map((s, i) => '<div class="fl' + (s.hl ? ' hl' : '') + '"><b>' + fm(s.title || s) + '</b>' + (s.text ? '<small>' + fm(s.text) + '</small>' : '') + '</div>').join('') + '</div>' + (b.note ? '<div class="tnote">' + fm(b.note) + '</div>' : ''),
    qa: b => keepHead(b.title ? '<div class="qgrp"><span class="qn">' + esc(b.no || '') + '</span>' + fm(b.title) + '</div>' : '', A(b.items).map(q => '<div class="qa"><div class="qrow">' + av('o') + '<div class="qcol"><div class="qwho">' + esc(q.who || '담당자') + '</div><div class="qq' + (q.star ? ' star' : '') + '">' + (q.star ? '★ ' : '') + fm(q.q) + '</div></div></div><div class="qrow r"><div class="qcol"><div class="qwho r">' + esc(q.ans || '대표님') + '</div><div class="qaw">' + (q.short ? '<div class="qshort">' + fm(q.short) + '</div>' : '') + A(q.a).map(x => '<p>' + fm(x) + '</p>').join('') + '</div></div>' + av('c') + '</div>' + (q.note ? '<div class="qnote">' + badge(q.note.kind, q.note.label) + '<span>' + fm(q.note.text) + '</span></div>' : '') + '</div>')),
    check: b => '<div class="chk c' + A(b.cols).length + '">' + A(b.cols).map(c => '<div class="chc"><b>' + fm(c.title) + '</b><ul>' + A(c.items).map(x => '<li><i></i><span>' + fm(x) + '</span></li>').join('') + '</ul></div>').join('') + '</div>',
    dont: b => '<div class="dont"><b>' + fm(b.title || '절대 하지 말 것') + '</b><ul>' + A(b.items).map(x => '<li><i>×</i><span>' + fm(x) + '</span></li>').join('') + '</ul></div>',
    bars: b => {
      const mx = Math.max(1, ...A(b.items).map(x => +x.value || 0));
      return '<div class="chart"><div class="tcap"><b>' + fm(b.title) + '</b>' + (b.unit ? '<span>' + esc(b.unit) + '</span>' : '') + '</div>' + A(b.items).map(x => '<div class="br"><span class="bl">' + fm(x.label) + '</span><div class="bt"><i class="' + (x.hl ? 'hl' : '') + '" style="width:' + Math.max(2, (+x.value || 0) / mx * 100) + '%"></i></div><b class="bv">' + fm(x.text != null ? x.text : x.value) + '</b></div>').join('') + (b.note ? '<div class="tnote">' + fm(b.note) + '</div>' : '') + '</div>';
    },
    cols: b => {
      const mx = Math.max(1, ...A(b.items).map(x => +x.value || 0));
      return '<div class="chart"><div class="tcap"><b>' + fm(b.title) + '</b>' + (b.unit ? '<span>' + esc(b.unit) + '</span>' : '') + '</div><div class="cl">' + A(b.items).map(x => '<div class="cc"><b>' + fm(x.text != null ? x.text : x.value) + '</b><div class="cbar"><i class="' + (x.hl ? 'hl' : x.dash ? 'dash' : '') + '" style="height:' + Math.max(3, (+x.value || 0) / mx * 100) + '%"></i></div><span>' + fm(x.label) + '</span></div>').join('') + '</div>' + (b.note ? '<div class="tnote">' + fm(b.note) + '</div>' : '') + '</div>';
    },
    dark: b => '<div class="dk"><div class="dkh"><span>' + fm(b.label) + '</span>' + (b.big ? '<b>' + fm(b.big) + '</b>' : '') + '</div>' + (b.split ? '<div class="split">' + A(b.split).map(s => '<i style="flex:' + (s.w || 1) + '" class="' + (s.tone || '') + '">' + fm(s.t) + '</i>').join('') + '</div>' : '') + (b.items ? '<div class="dki k' + A(b.items).length + '">' + A(b.items).map(x => '<div><small>' + fm(x.k) + '</small><b>' + fm(x.v) + '</b>' + (x.s ? '<span>' + fm(x.s) + '</span>' : '') + '</div>').join('') + '</div>' : '') + (b.text ? '<p>' + fm(b.text) + '</p>' : '') + '</div>',
    summary: b => '<div class="sum"><span>' + esc(b.label || 'ONE LINE SUMMARY') + '</span><b>' + fm(b.text) + '</b>' + (b.sub ? '<small>' + fm(b.sub) + '</small>' : '') + '</div>',
    timeline: b => '<div class="tl">' + A(b.items).map(x => '<div class="tli"><i></i><div><span>' + fm(x.when) + '</span><b>' + fm(x.title) + '</b>' + (x.text ? '<p>' + fm(x.text) + '</p>' : '') + '</div></div>').join('') + '</div>',
    quote: b => '<div class="qt"><span>' + fm(b.label || '') + '</span><p>' + fm(b.text) + '</p></div>',
    gap: b => '<div style="height:' + (b.h || 10) + 'px"></div>',
    say: b => '<div class="say"><i>' + esc(b.n) + '</i><div>' + String(b.text || '').split(/(?<=[.?!])\s+(?=\S)/).map(x => '<p>' + fm(x) + '</p>').join('') + '</div></div>'
  };
  // 제목 + 첫 항목은 한 덩어리로 (제목만 쪽 끝에 남지 않게)
  const keepHead = (head, items) => head ? '<div class="keep">' + head + (items[0] || '') + '</div>' + items.slice(1).join('') : items.join('');
  const blocks = list => A(list).map(b => (B[b.t] ? '<div class="blk' + (b.keep === false || b.t === 'qa' ? ' nokeep' : '') + '">' + B[b.t](b) + '</div>' : '')).join('');

  /* ───────── 그림(SVG) ───────── */
  const svg = (vb, inner, cls) => '<svg class="' + (cls || '') + '" viewBox="' + vb + '" xmlns="http://www.w3.org/2000/svg">' + inner + '</svg>';
  // 사람 그림: 담당자(o) · 대표님(c) — 64×64
  const person = k => k === 'o'
    ? '<circle cx="32" cy="32" r="32" fill="#dbe8fb"/><path d="M6 64C6 47 19 42 32 42s26 5 26 22z" fill="#27487f"/><path d="M25 42l7 11 7-11z" fill="#fff"/><path d="M30.4 47h3.2l1 11-2.6 2-2.6-2z" fill="#e0574f"/><rect x="28" y="35" width="8" height="8" rx="3" fill="#f0c49c"/><circle cx="32" cy="28" r="12.5" fill="#f8d5b2"/><path d="M19.5 27c-1-13 25-14 25 0-4-6-20-7-25 0z" fill="#2a2a3b"/><circle cx="27.2" cy="29" r="3.6" fill="#fff" fill-opacity=".5" stroke="#2a2a3b" stroke-width="1.3"/><circle cx="36.8" cy="29" r="3.6" fill="#fff" fill-opacity=".5" stroke="#2a2a3b" stroke-width="1.3"/><path d="M30.8 29h2.4" stroke="#2a2a3b" stroke-width="1.3"/><path d="M28 34.5q4 3 8 0" stroke="#b5654f" stroke-width="1.5" fill="none" stroke-linecap="round"/><rect x="40" y="48" width="7" height="9" rx="1.5" fill="#fff"/><rect x="41.5" y="50" width="4" height="1.6" fill="#9db6e0"/>'
    : '<circle cx="32" cy="32" r="32" fill="#ffe7c8"/><path d="M6 64C6 47 19 42 32 42s26 5 26 22z" fill="#a9682f"/><path d="M25 42l7 9 7-9z" fill="#fff"/><rect x="28" y="35" width="8" height="8" rx="3" fill="#eab98e"/><circle cx="32" cy="28" r="12.5" fill="#f4caa2"/><path d="M19.5 27c-.5-12 25-12 25 0-3-4-8-6-12.5-6s-9 2-12.5 6z" fill="#c9c9d3"/><path d="M26 25.8q2-1.4 4 0M34 25.8q2-1.4 4 0" stroke="#7a6a5a" stroke-width="1.2" fill="none" stroke-linecap="round"/><circle cx="28" cy="29.5" r="1.3" fill="#3a2f28"/><circle cx="36" cy="29.5" r="1.3" fill="#3a2f28"/><path d="M27.2 33.8q4.8 4.4 9.6 0" stroke="#b5654f" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="24" cy="32.5" r="2" fill="#f0a08a" fill-opacity=".5"/><circle cx="40" cy="32.5" r="2" fill="#f0a08a" fill-opacity=".5"/>';
  const av = k => '<span class="av ' + k + '">' + svg('0 0 64 64', person(k)) + '</span>';
  const bubble = (x, y, w, h, fill, stroke, tail, txt, tc) => '<g><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="14" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.6"/>' + (tail === 'l' ? '<path d="M' + (x + 22) + ' ' + (y + h - 1) + 'l-8 14 20-13z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.6" stroke-linejoin="round"/><path d="M' + (x + 17) + ' ' + (y + h - 1.6) + 'h20" stroke="' + fill + '" stroke-width="3"/>' : '<path d="M' + (x + w - 22) + ' ' + (y + h - 1) + 'l8 14-20-13z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.6" stroke-linejoin="round"/><path d="M' + (x + w - 37) + ' ' + (y + h - 1.6) + 'h20" stroke="' + fill + '" stroke-width="3"/>') + '<text x="' + (x + w / 2) + '" y="' + (y + h / 2 + 7) + '" text-anchor="middle" font-size="21" font-weight="900" fill="' + tc + '" font-family="Sora,Noto Sans KR,sans-serif">' + txt + '</text></g>';
  const scene = () => svg('0 0 420 230', '<ellipse cx="210" cy="212" rx="190" ry="10" fill="#000" fill-opacity=".06"/>'
    + bubble(34, 12, 112, 52, '#fff', '#27487f', 'l', 'Q.', '#27487f')
    + bubble(250, 40, 138, 52, '#27487f', '#27487f', 'r', 'A.', '#ffd9a3')
    + '<g transform="translate(18,94) scale(1.75)">' + person('o') + '</g><g transform="translate(290,112) scale(1.75)">' + person('c') + '</g>'
    + '<circle cx="190" cy="120" r="5" fill="#f08a4b"/><circle cx="210" cy="108" r="3.5" fill="#f6b27d"/><circle cx="224" cy="124" r="2.6" fill="#f6b27d"/>', 'scn');
  // 기관·맥락 아이콘 (70×70)
  const ICON = {
    shield: '<path d="M35 5l25 9v22c0 16-12 26-25 30C22 62 10 52 10 36V14z" fill="currentColor"/><path d="M24 35l8 8 15-17" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    tech: '<circle cx="35" cy="28" r="18" fill="currentColor"/><rect x="26" y="45" width="18" height="7" rx="3" fill="currentColor"/><rect x="29" y="54" width="12" height="6" rx="3" fill="currentColor"/><path d="M28 28l5 6 9-11" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    factory: '<path d="M8 60V30l16 10V30l16 10V18h10v42z" fill="currentColor"/><rect x="48" y="8" width="8" height="14" fill="currentColor"/><rect x="16" y="46" width="7" height="8" fill="#fff"/><rect x="30" y="46" width="7" height="8" fill="#fff"/><rect x="44" y="46" width="7" height="8" fill="#fff"/>',
    store: '<path d="M8 28L14 10h42l6 18c0 5-4 8-8 8s-8-3-8-8c0 5-4 8-8 8s-8-3-8-8c0 5-4 8-8 8s-8-3-8-8c0 5-4 8-8 8s-8-3-8-8z" fill="currentColor"/><rect x="14" y="38" width="42" height="24" fill="currentColor" fill-opacity=".75"/><rect x="28" y="46" width="14" height="16" fill="#fff"/>',
    heart: '<path d="M35 60C12 44 6 32 6 22 6 13 13 8 21 8c6 0 11 3 14 8 3-5 8-8 14-8 8 0 15 5 15 14 0 10-6 22-29 38z" fill="currentColor"/><path d="M20 30h12l4-8 5 14 4-6h6" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  const icon = k => svg('0 0 70 70', ICON[k] || ICON.shield, 'ico');
  const KIND_ICON = { jaedan: 'shield', shinbo: 'shield', kibo: 'tech', kosmes: 'factory', semas: 'store', miso: 'heart' };
  // 가이드 표지 그림
  const ART = {
    ledger: svg('0 0 200 200', '<g fill="#fff"><rect x="22" y="120" width="26" height="58" rx="4" fill-opacity=".35"/><rect x="62" y="96" width="26" height="82" rx="4" fill-opacity=".55"/><rect x="102" y="70" width="26" height="108" rx="4" fill-opacity=".78"/><rect x="142" y="34" width="26" height="144" rx="4"/></g><path d="M20 106l42-24 40-6 40-30 34-18" stroke="#fff" stroke-width="3" fill="none" stroke-dasharray="2 7" stroke-linecap="round"/><circle cx="176" cy="28" r="7" fill="#fff"/>', 'art'),
    tax: svg('0 0 200 200', '<circle cx="100" cy="100" r="78" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/><circle cx="100" cy="100" r="56" fill="#fff" fill-opacity=".14"/><text x="100" y="124" text-anchor="middle" font-size="76" font-weight="900" fill="#fff" font-family="Sora,sans-serif">%</text><g fill="#fff"><circle cx="38" cy="162" r="14" fill-opacity=".85"/><circle cx="68" cy="172" r="11" fill-opacity=".55"/><circle cx="164" cy="42" r="12" fill-opacity=".8"/></g>', 'art'),
    route: svg('0 0 200 200', '<path d="M24 172h40v-34h40v-34h40V70h32" stroke="#fff" stroke-width="3" fill="none" stroke-dasharray="3 7" stroke-linecap="round"/><g fill="#fff"><rect x="20" y="150" width="46" height="26" rx="4" fill-opacity=".4"/><rect x="62" y="118" width="46" height="58" rx="4" fill-opacity=".6"/><rect x="104" y="84" width="46" height="92" rx="4" fill-opacity=".8"/><rect x="146" y="50" width="40" height="126" rx="4"/><path d="M166 50V22l22 8-22 8" /></g>', 'art')
  };
  const PLAN_ART = svg('0 0 300 300', '<g fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.6"><rect x="30" y="30" width="240" height="240"/><rect x="70" y="70" width="160" height="160"/><rect x="110" y="110" width="80" height="80"/><path d="M30 30l80 80M270 30l-80 80M30 270l80-80M270 270l-80-80"/></g><rect x="130" y="130" width="40" height="40" fill="#fff" fill-opacity=".9"/>', 'art');
  const ROAD_ART = svg('0 -20 460 320', '<path d="M10 288h90V236h90v-54h90v-56h90V70h80" stroke="#fff" stroke-opacity=".5" stroke-width="3" fill="none" stroke-dasharray="3 8" stroke-linecap="round"/><g fill="#fff"><rect x="10" y="248" width="90" height="40" rx="5" fill-opacity=".22"/><rect x="100" y="196" width="90" height="92" rx="5" fill-opacity=".34"/><rect x="190" y="142" width="90" height="146" rx="5" fill-opacity=".5"/><rect x="280" y="86" width="90" height="202" rx="5" fill-opacity=".7"/><rect x="370" y="30" width="80" height="258" rx="5"/></g><path d="M410 30V-6" stroke="#fff" stroke-width="3"/><path d="M410 -6l30 10-30 10z" fill="#ffd36b"/>', 'art');
  const DIAG_ART = svg('0 0 300 150', '<g fill="#e6d4a3"><rect x="10" y="96" width="30" height="48" rx="4" fill-opacity=".3"/><rect x="58" y="76" width="30" height="68" rx="4" fill-opacity=".45"/><rect x="106" y="56" width="30" height="88" rx="4" fill-opacity=".6"/><rect x="154" y="40" width="30" height="104" rx="4" fill-opacity=".8"/><rect x="202" y="18" width="30" height="126" rx="4"/></g><path d="M10 70l48-18 48-6 48-24 48-14 50-6" stroke="#fff" stroke-width="2.4" fill="none" stroke-dasharray="2 6" stroke-linecap="round"/>', 'art');

  const lg = br => '<div class="lg"><img src="' + esc(br.logo || '') + '" alt=""></div>';
  const statsH = (c, cls) => c.stats ? '<div class="' + (cls || 'cv-stats') + ' s' + A(c.stats).length + '">' + A(c.stats).map(s => '<div><small>' + fm(s.label) + '</small><b>' + fm(s.value) + '</b>' + (s.sub ? '<span>' + fm(s.sub) + '</span>' : '') + '</div>').join('') + '</div>' : '';
  const metaH = c => '<div class="cv-meta">' + A(c.meta).map(m => '<div><small>' + esc(m[0]) + '</small><b>' + fm(m[1]) + '</b></div>').join('') + '</div>';
  const footH = (c, br) => '<div class="cv-foot">' + fm(c.foot || (br.ko || '') + (br.tel ? ' · 대표전화 ' + br.tel : '')) + '</div>';
  const chipsH = c => c.chips ? '<div class="cv-chips">' + A(c.chips).map((x, i) => '<span class="' + (i === 0 ? 'g' : '') + '">' + fm(x) + '</span>').join('') + '</div>' : '';

  function cover(d) {
    const c = d.cover || {}, br = d.brand || {}, th = d.theme || 'diag';
    if (th === 'script') {
      // 책 표지 구성: 위 남색 면에 큰 제목 · 옅은 부제 상자 · 대표 이름, 아래 밝은 면에 건물 선화와 발행처
      const meta = k => (A(c.meta).find(m => new RegExp(k).test(m[0])) || [])[1] || '';
      const who = [meta('상호'), meta('대표')].filter(Boolean).join(' · ');
      const org = meta('방문|기관');
      return '<section class="cover cvx cv-script"><div class="bk-top">' + '<div class="bk-brand">' + lg(br) + '<span>HUNDRED CONSULTING</span></div>'
        + (c.kicker ? '<div class="bk-kick">' + fm(c.kicker) + '</div>' : '') + '<h1>' + fm(c.title) + '</h1>'
        + (c.lead ? '<div class="bk-sub">' + fm(c.lead) + '</div>' : '')
        + (who ? '<div class="bk-who">' + fm(who) + '</div>' : '') + '</div>'
        + '<div class="bk-low"><div class="bk-art">' + SKYLINE + '</div><div class="bk-foot"><div><b>POLICY FUND CONSULTING</b><span>' + esc(org ? org : 'Script & Practice') + '</span></div><em>헌드레드컨설팅</em></div></div></section>';
    }
    if (th === 'guide') {
      const ac = d.accent || 'fin', no = c.no || (c.kicker || '').replace(/.*GUIDE\s*0?(\d).*/i, '0$1').replace(/^[^0]\S*$/, '01');
      return '<section class="cover cvx cv-guide ac-' + ac + '"><aside><div class="gd-no">' + esc(no) + '</div><div class="gd-vert">HUNDRED GUIDE</div><div class="gd-art">' + (ART[c.motif || (ac === 'tax' ? 'tax' : ac === 'road' ? 'route' : 'ledger')]) + '</div></aside>'
        + '<main><div class="gd-top">' + lg(br) + '<span>KNOWLEDGE GUIDE</span></div>'
        + '<div class="gd-kick">' + fm(c.kicker || '') + '</div><h1>' + fm(c.title) + '</h1>'
        + (c.lead ? '<div class="cv-lead">' + fm(c.lead) + '</div>' : '')
        + (c.chips ? '<ul class="gd-list">' + A(c.chips).map((x, i) => '<li><i>' + pad(i + 1) + '</i>' + fm(x) + '</li>').join('') + '</ul>' : '')
        + statsH(c, 'gd-stats') + metaH(c) + footH(c, br) + '</main></section>';
    }
    if (th === 'plan') {
      return '<section class="cover cvx cv-plan"><div class="pl-art">' + PLAN_ART + '</div><div class="pl-top">' + lg(br) + '<span>PROJECT EXECUTION PLAN</span></div>'
        + '<div class="pl-head"><div class="pl-kick">' + fm(c.kicker || '') + '</div><h1>' + fm(c.title) + '</h1>' + (c.lead ? '<div class="cv-lead">' + fm(c.lead) + '</div>' : '') + '</div>'
        + '<div class="pl-low"><div class="pl-tab">' + A(c.meta).map(m => '<div><small>' + esc(m[0]) + '</small><b>' + fm(m[1]) + '</b></div>').join('') + '</div>' + statsH(c, 'pl-stats') + chipsH(c) + footH(c, br) + '</div></section>';
    }
    if (th === 'road') {
      return '<section class="cover cvx cv-road"><div class="rd-top">' + lg(br) + '<span>GROWTH ROADMAP</span></div><div class="rd-head"><div class="rd-kick">' + fm(c.kicker || '') + '</div><h1>' + fm(c.title) + '</h1>' + (c.lead ? '<div class="cv-lead">' + fm(c.lead) + '</div>' : '') + chipsH(c) + '</div>'
        + '<div class="rd-art">' + ROAD_ART + '</div><div class="rd-low">' + statsH(c, 'rd-stats') + metaH(c) + footH(c, br) + '</div></section>';
    }
    // diag (통합 리포트): 좌 제목 · 우 숫자 패널
    return '<section class="cover cvx cv-diag"><i class="dg-bar"></i><div class="dg-in"><div class="dg-top">' + lg(br) + '<span>' + esc(br.en || 'HUNDRED CONSULTANCY') + '</span></div>'
      + '<div class="dg-main"><div class="dg-l"><div class="dg-kick">' + fm(c.kicker || '') + '</div><h1>' + fm(c.title) + '</h1>' + (c.lead ? '<div class="cv-lead">' + fm(c.lead) + '</div>' : '') + chipsH(c) + '</div>'
      + '<div class="dg-r">' + (c.stats ? A(c.stats).map(s => '<div><small>' + fm(s.label) + '</small><b>' + fm(s.value) + '</b>' + (s.sub ? '<span>' + fm(s.sub) + '</span>' : '') + '</div>').join('') : '') + '</div></div>'
      + '<div class="dg-art">' + DIAG_ART + '</div>' + metaH(c) + footH(c, br) + '</div></section>';
  }

  const SKYLINE = (() => {
    const b = [[6, 46, 26, 54], [36, 30, 30, 70], [70, 56, 22, 44], [96, 12, 34, 88], [134, 40, 26, 60], [164, 24, 28, 76], [196, 52, 24, 48], [224, 36, 30, 64]];
    let s = '';
    b.forEach(([x, y, w, h]) => {
      s += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#fff" stroke="#24345a" stroke-width="1.1"/>';
      for (let r = y + 7; r < y + h - 8; r += 9) for (let c = x + 5; c < x + w - 4; c += 7) s += '<rect x="' + c + '" y="' + r + '" width="3.4" height="4.6" fill="#24345a" fill-opacity=".72"/>';
    });
    return '<svg viewBox="0 0 262 104" preserveAspectRatio="xMidYMax meet">' + s + '<path d="M0 100h262" stroke="#24345a" stroke-width="1.6"/></svg>';
  })();
  // 스크립트 구성 손질: 실전 상담 스크립트를 먼저, 성공 공략법(거절 대응)은 그 뒤에 하나로. 긴 설명은 번호 상자. 억지 쪽 나눔 없음
  function arrangeScript(d) {
    const talk = t => /(전화|방문|실전|상담)[^|]{0,14}스크립트|Q&A|예상 질문|질문 및 답변/.test(t);
    const attack = t => /공략|거절 (대응|멘트)|반론/.test(t) && !talk(t);
    const secs = A(d.sections).map(s => Object.assign({}, s, { newPage: false, no: undefined }));
    const hits = secs.filter(s => attack(String(s.title || '')));
    let out = secs.filter(s => !attack(String(s.title || '')));
    if (hits.length) {
      const merged = { title: '성공 공략법 · 거절 대응', sub: '담당자가 어렵다고 할 때, 이렇게 이어서 말씀하세요', blocks: [] };
      hits.forEach(h => { const f = A(h.blocks)[0]; if (hits.length > 1 && !(f && (f.t === 'h3' || (f.t === 'qa' && f.title))) && h.sub) merged.blocks.push({ t: 'h3', text: h.sub }); merged.blocks.push(...A(h.blocks)); });
      let at = -1; out.forEach((s, i) => { if (talk(String(s.title || ''))) at = i; });
      out.splice(at >= 0 ? at + 1 : Math.max(0, out.length - 1), 0, merged);
    }
    out = out.map(s => {
      if (!/대표님의 상황|사업 소개|상황 설명/.test(String(s.title || '')) || A(s.blocks).filter(b => b.t === 'p').length < 2) return s;
      let n = 0;
      return Object.assign({}, s, { blocks: A(s.blocks).map(b => (b.t === 'p' ? { t: 'say', n: ++n, text: b.text } : b)) });
    });
    return Object.assign({}, d, { sections: out, pageBreak: '' });
  }
  const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ', 'ⅩⅢ', 'ⅩⅣ'];
  const TOC_NOTE = {
    script: ['이렇게 읽으세요', '처음부터 다 외우지 않으셔도 됩니다. ★ 표시 질문만 먼저 읽고, 나머지는 상담 전날 한 번 훑어보세요.'],
    plan: ['문서 안내', '본 계획서는 계약 이후의 수행 범위·일정·산출물 관리 기준을 정리한 문서이며, 협의 결과에 따라 일부 조정될 수 있습니다.'],
    road: ['읽는 순서', '각 단계는 앞 단계가 마무리된 뒤 이어 진행할 때 가장 효율적입니다. 시기와 순서는 업체 상황에 따라 조정됩니다.'],
    diag: ['함께 보세요', '자세한 재무 수치와 판정은 「기업종합진단 보고서」, 핵심 8문항 진단은 「재무제표 분석 리포트」를 참고해 주세요.'],
    guide: ['활용 팁', '한 번에 다 읽기보다 지금 필요한 장부터 펼쳐 보세요. 대표님 업체에 적용할 부분은 담당 컨설턴트가 함께 짚어 드립니다.']
  };
  function toc(d) {
    if (d.toc === false) return '';
    const th = d.theme || 'diag', n = A(d.sections).length, nt = d.tocNote || TOC_NOTE[th] || TOC_NOTE.diag;
    return '<section class="toc tc-' + th + '"><div class="t-h"><div class="t-en">CONTENTS</div><h2>목차</h2><p>' + fm(d.tocSub || '') + '</p></div><div class="t-list n' + Math.min(n, 12) + '">'
      + A(d.sections).map((s, i) => '<div class="t-row"><b>' + (th === 'plan' ? ROMAN[i] || pad(i + 1) : esc(s.no || pad(i + 1))) + '</b><div><span>' + fm(String(s.title || '').replace(/^\s*\d+[.)]\s*/, '')) + '</span><small>' + fm(s.sub || '') + '</small></div></div>').join('')
      + '</div><div class="t-note"><em>' + esc(nt[0]) + '</em><p>' + fm(nt[1]) + '</p></div></section>';
  }
  function section(s, i, d) {
    const th = d.theme || 'diag', no = th === 'plan' ? (ROMAN[i] || pad(i + 1)) : (s.star ? '★' : esc(s.no || pad(i + 1)));
    const head = '<div class="sec-h"><div class="no">' + no + '</div><div><h2>' + fm(String(s.title || '').replace(/^\s*\d+[.)]\s*/, '')) + '</h2>' + (s.sub ? '<p>' + fm(s.sub) + '</p>' : '') + '</div></div>';
    const list = A(s.blocks), first = list[0];
    // 첫 블록이 질문 묶음이면 머리 + 묶음 제목 + 첫 질문까지만 묶는다
    let body;
    if (first && first.t === 'qa') {
      const items = A(first.items);
      body = '<div class="keep">' + head + blocks([Object.assign({}, first, { items: items.slice(0, 1) })]) + '</div>' + (items.length > 1 ? blocks([Object.assign({}, first, { title: '', items: items.slice(1) })]) : '') + blocks(list.slice(1));
    } else body = '<div class="keep">' + head + blocks(list.slice(0, 1)) + '</div>' + blocks(list.slice(1));
    return '<section class="sec' + ((d.pageBreak === 'section' || s.newPage) ? ' np' : '') + (s.star ? ' star' : '') + '">' + body + '</section>';
  }
  function back(d) {
    const b = d.back || {}, br = d.brand || {}, th = d.theme || 'diag';
    return '<section class="backc cvx bk-' + th + '"><i class="blob b1"></i><i class="blob b2"></i><div class="cv-grid"></div><div class="bk-in"><img src="' + esc(br.logo || '') + '" alt=""><div class="bk-ko">' + esc(br.ko || '') + '</div><h2>' + fm(b.title || '') + '</h2><p>' + fm(b.sub || '') + '</p>' + (br.tel ? '<div class="bk-tel">대표전화 <b>' + esc(br.tel) + '</b></div>' : '') + '<small>' + fm(b.foot || '') + '</small></div></section>';
  }
  /* ───────── 기관 스크립트 전용 지면(플레이북) — 다른 문서 틀(dockit.css)을 쓰지 않는다 ───────── */
  const PB_TALK = /(전화|방문|실전|상담)[^|]{0,14}스크립트|Q&A|예상 질문|질문 및 답변/;
  const PB_ATTACK = /공략|거절 (대응|멘트)|반론/;
  const bare = t => String(t || '').replace(/^\s*\d+[.)]\s*/, '');
  const unq = t => String(t || '').trim().replace(/^["“']+|["”']+$/g, '');
  const sentences = t => String(t || '').split(/(?<=[.?!])\s+(?=\S)/);
  const PB_CSS = `
@page{size:A4;margin:13mm 14mm 15mm;background:#fff;@bottom-right{content:counter(page);font:700 9pt 'Sora',sans-serif;color:#a8863c}@bottom-left{content:"헌드레드컨설팅 · 대외비";font:500 7.5pt 'Noto Sans KR',sans-serif;color:#9aa3b5}}
@page full{margin:0;@bottom-right{content:none}@bottom-left{content:none}}
*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'Noto Sans KR',sans-serif;color:#1c2538;font-size:10.5pt;line-height:1.65;word-break:keep-all;overflow-wrap:break-word}
b{font-weight:800}.ph{font-style:normal;color:#c0392b;font-weight:700}.dim{color:#8b93a6}
.full{page:full;width:210mm;height:296.5mm;overflow:hidden;position:relative;break-after:page}
.cov{background:#14213d;color:#fff}
.cov-top{padding:17mm 18mm 0}
.cov-logo{height:27mm;display:block}
.cov-kick{margin-top:17mm;font-size:11pt;font-weight:700;color:#d9bd77;letter-spacing:.04em}
.cov h1{margin-top:5mm;font-size:37pt;line-height:1.28;font-weight:900;letter-spacing:-.02em}.cov h1 b{color:#e8cd86}
.cov-lead{margin-top:9mm;display:inline-block;max-width:150mm;border:1px solid rgba(217,189,119,.55);padding:4mm 6mm;font-size:11.5pt;color:#e9edf6}
.cov-who{margin-top:9mm;font-size:15pt;font-weight:800}
.cov-low{position:absolute;left:0;right:0;bottom:0;height:98mm;background:#f6f2e8;color:#14213d}
.cov-art{position:absolute;left:18mm;right:18mm;bottom:27mm;height:64mm}.cov-art svg{width:100%;height:100%}
.cov-foot{position:absolute;left:18mm;right:18mm;bottom:9mm;display:flex;justify-content:space-between;align-items:flex-end;border-top:1.4px solid #14213d;padding-top:3mm}
.cov-foot b{display:block;font:800 9pt 'Sora',sans-serif;letter-spacing:.26em}.cov-foot span{font-size:10pt;color:#4b5670}.cov-foot em{font-style:normal;font-weight:900;font-size:13pt}

.pre{break-after:page}
.pre-h{border-bottom:2.4pt solid #14213d;padding-bottom:3mm}
.pre-h small{font:800 8.5pt 'Sora',sans-serif;letter-spacing:.2em;color:#a8863c}
.pre-h h2{font-size:19pt;font-weight:900;line-height:1.3;margin-top:1mm}
.pre-lead{margin-top:3mm;font-size:10pt;color:#2d374d}
.pre-lead b{background:#fbf0cc;padding:0 1mm}
.cmp{margin-top:4mm;border:1px solid #d8d2c0;border-radius:3mm;overflow:hidden;break-inside:avoid}
.cmp-r{display:flex;border-top:1px solid #d8d2c0}.cmp-r:first-child{border-top:0}
.cmp-q{width:34mm;flex:none;background:#14213d;color:#e8cd86;font-weight:800;font-size:10pt;padding:3.5mm 4mm;display:flex;align-items:center;line-height:1.45}
.cmp-a,.cmp-b{flex:1;padding:2.4mm 4mm;font-size:9.5pt;line-height:1.6}
.cmp-a{background:#f1f2f5;color:#3c465e}.cmp-b{background:#f6f2e8;color:#1c2538}
.cmp-a small,.cmp-b small{display:block;font:800 8pt 'Noto Sans KR',sans-serif;margin-bottom:.8mm}
.cmp-a small{color:#7b8499}.cmp-b small{color:#a8863c}
.pre-ask{margin-top:3mm;background:#14213d;color:#fff;border-radius:3mm;padding:3mm 6mm;font-size:10pt;break-inside:avoid}
.pre-ask b{color:#e8cd86}
.pre-t{margin-top:2.5mm;font-size:12.5pt;font-weight:900;border-left:3pt solid #c9a54e;padding-left:3mm;break-after:avoid}
.rx{display:flow-root;break-inside:avoid;border-top:1px solid #e4e0d3;padding:1.8mm 0}
.rx:first-of-type{border-top:0}
.rx .n{float:left;width:9mm;height:9mm;border-radius:50%;background:#14213d;color:#e8cd86;font:800 10pt 'Sora',sans-serif;display:flex;align-items:center;justify-content:center}
.rx .c{margin-left:13mm}
.rx .say-c{font-size:10.5pt;font-weight:800;color:#8b3a2c}.rx.st .say-c{color:#14213d}
.rx .say-r{margin-top:.8mm;font-size:9.5pt;color:#2d374d;line-height:1.6}
.rx .say-r b{color:#14213d}
.rx figure{margin-top:2mm;display:flex;gap:4mm;align-items:center;background:#f6f2e8;border-radius:2.5mm;padding:2.5mm 3.5mm}
.rx figure img{width:40mm;flex:none;display:block}
.rx figcaption{font-size:8.5pt;color:#4b5670;line-height:1.55}
.rx figcaption b{display:block;color:#14213d;font-size:9pt}
.pre-end{margin-top:1.5mm;text-align:center;font-size:10.5pt;font-weight:800;color:#14213d;break-inside:avoid}

.tbn{margin-top:3mm;text-align:center;break-inside:avoid}
.tbn img{display:block;margin:0 auto}.trtop{display:flex;gap:6mm;align-items:center}.trtop .pre-lead{flex:1;margin-top:0}.trtop .tbn{flex:none;width:84mm;margin-top:0}.tbn .b1{width:66mm}.trtop .tbn{width:84mm}.tbn .b2{width:100%;border:1px solid #d8d2c0}
.tbn figcaption{font-size:8.5pt;color:#6b7489;margin-top:1mm;text-align:right}.tbn .b1+figcaption{text-align:right}
.ckg{display:grid;grid-template-columns:1fr 1fr 1fr;gap:2mm 2.6mm;margin-top:2mm}
.ck{display:flex;gap:2mm;align-items:flex-start;border:1px solid #e4e0d3;border-radius:2.5mm;padding:1.6mm 2.2mm;break-inside:avoid}
.ck i{flex:none;width:6mm;height:6mm;border-radius:50%;background:#14213d;color:#e8cd86;font:800 8.5pt 'Sora',sans-serif;font-style:normal;display:flex;align-items:center;justify-content:center;margin-top:.5mm}
.ck b{display:block;font-size:9pt;line-height:1.45;color:#14213d}.ck p{font-size:8pt;color:#4b5670;line-height:1.5;margin-top:.5mm}
.two{display:flex;gap:3mm;margin-top:2.5mm}
.two>div{flex:1;background:#14213d;color:#fff;border-radius:3mm;padding:2.6mm 4.5mm}
.two em{font:800 12pt 'Sora',sans-serif;font-style:normal;color:#e8cd86}
.two b{display:block;font-size:10pt;margin-top:1mm;color:#fff}.two p{font-size:8.3pt;color:#d4daea;line-height:1.55;margin-top:1mm}
.trust .pre-end{margin-top:2mm;font-size:10.5pt}

.mb{position:relative;padding:2.2mm;border-radius:1mm;overflow:hidden}.mb-bg{position:absolute;left:0;top:0;width:100%;height:100%}.mb-in{position:relative}
.mb-in{background:#fff;border-radius:2.4mm;padding:2.6mm 3mm 2.4mm;text-align:left}
.mb-h{display:flex;align-items:center;gap:1.6mm;justify-content:center}.mb-h b{font-size:9.2pt;white-space:nowrap;font-weight:900;color:#111}
.mb-in ul{list-style:none;margin:1.2mm 0 0 4mm}.mb-in li{font-size:7.4pt;white-space:nowrap;font-weight:700;color:#222;line-height:1.55}.mb-in li:before{content:"- "}
.tbl{margin-top:1mm}
.lt{border:1px solid #cfd4dc;text-align:left;background:#fff}
.lt-t{font-size:9pt;font-weight:900;padding:1.2mm 2.4mm;color:#111}
.lt table{width:100%;border-collapse:collapse;font-size:7.9pt;line-height:1.42}
.lt th{background:#e7eaf0;font-weight:700;padding:1mm;border:1px solid #cfd4dc;color:#222}
.lt td{border:1px solid #cfd4dc;padding:.5mm 2.2mm;color:#222;vertical-align:middle}
.lt td.mid{text-align:center;font-weight:500;background:#fff;white-space:nowrap}.lt td.sm{font-size:8pt;white-space:normal;line-height:1.4}
.lt td.ct div+div{margin-top:.3mm}

.board{height:266mm;display:flex;flex-direction:column;gap:6mm;break-after:page;overflow:hidden}
.bd-h{display:flex;align-items:flex-end;justify-content:space-between;border-bottom:2.4pt solid #14213d;padding-bottom:3mm}
.bd-h h2{font-size:24pt;font-weight:900;line-height:1.2}.bd-h p{font-size:9.5pt;color:#6b7489;text-align:right}
.nums{display:flex;background:#14213d;color:#fff;border-radius:3mm}
.nums div{flex:1;padding:4.5mm 5mm;border-left:1px solid rgba(255,255,255,.14)}.nums div:first-child{border:0}
.nums small{display:block;font-size:8.5pt;color:#d9bd77;font-weight:700}.nums b{display:block;font-size:15pt;line-height:1.35;margin-top:1mm}.nums span{display:block;font-size:8pt;color:#b9c1d6;line-height:1.4}
.lab{font-size:9pt;font-weight:900;color:#a8863c;letter-spacing:.08em;margin-bottom:2.5mm}
.route{flex:1;display:flex;flex-direction:column}
.route ol{list-style:none;flex:1;display:flex;flex-direction:column}
.route li{flex:1;display:flex;gap:5mm;position:relative;align-items:flex-start;min-height:0}
.route li i{font:800 10pt 'Sora',sans-serif;font-style:normal;width:9mm;height:9mm;border-radius:50%;background:#14213d;color:#e8cd86;display:flex;align-items:center;justify-content:center;flex:none;position:relative;z-index:1}
.route li:not(:last-child):before{content:"";position:absolute;left:4.4mm;top:9mm;bottom:0;border-left:1.6px solid #d9bd77}
.route li>div{flex:1;padding-top:.6mm}.route li b{font-size:11.5pt}
.route li p{margin-top:1mm;font-size:10.5pt;color:#3c465e}.route li p span{background:#fbf0cc;padding:0 1mm}
.bd-low{display:flex;gap:6mm}
.bd-low>div{flex:1;border-radius:3mm;padding:5mm 5.5mm;list-style:none}
.bd-no{background:#fbefed}.bd-no .lab{color:#b4412f}.bd-kit{background:#f6f2e8}
.bd-low ul{list-style:none}.bd-low li{font-size:9.5pt;line-height:1.55;padding-left:5mm;position:relative;margin-top:1.6mm}
.bd-no li:before{content:"×";position:absolute;left:0;color:#b4412f;font-weight:900}
.bd-kit li:before{content:"";position:absolute;left:0;top:1.4mm;width:2.8mm;height:2.8mm;border:1.4px solid #14213d;border-radius:.6mm}

.part{margin-top:9mm}.part:first-of-type{margin-top:0}
.keep{break-inside:avoid;display:flow-root}
.ph-h{display:flex;gap:5mm;align-items:stretch;margin-bottom:5mm;break-after:avoid}
.ph-n{background:#14213d;color:#e8cd86;font:800 8pt 'Sora',sans-serif;letter-spacing:.2em;width:32mm;flex:none;border-radius:2mm;display:flex;flex-direction:column;align-items:center;justify-content:center}
.ph-n b{font-size:21pt;letter-spacing:0;line-height:1.2}
.ph-t{flex:1;border-bottom:2pt solid #14213d;padding-bottom:2.5mm}
.ph-t h2{font-size:19pt;font-weight:900;line-height:1.3}.ph-t p{font-size:9.5pt;color:#6b7489}
.bk{margin-top:4mm}.whole{break-inside:avoid}
.ind{margin-left:37mm}
p.tx{font-size:11pt}
h3.sub{font-size:12.5pt;font-weight:900;margin-top:6mm;border-left:3pt solid #c9a54e;padding-left:3mm;line-height:1.4;break-after:avoid}

.row{display:flow-root;break-inside:avoid;border-top:1px solid #e4e0d3;padding:3.6mm 0 3.2mm}
.row:first-child{border-top:0}
.row .k{float:left;width:32mm;text-align:center;font:800 24pt 'Sora',sans-serif;color:#c9a54e;line-height:1.1}
.row .k small{display:block;font:700 8pt 'Noto Sans KR',sans-serif;color:#8b93a6;margin-top:1mm}
.row .v{margin-left:37mm}.row .v b.t{display:block;font-size:12.5pt;line-height:1.5}.row .v p{font-size:10.5pt;color:#3c465e}
.row .v ul{list-style:none;font-size:10pt;color:#3c465e}.row .v li:before{content:"· "}.row .v small{display:block;font-size:8.5pt;color:#8b93a6;margin-top:1mm}

.memo{display:flow-root;break-inside:avoid;margin-top:5mm}
.memo .k{float:left;width:32mm;text-align:center;font-size:9pt;font-weight:900;color:#a8863c;padding-top:3.6mm}
.memo .v{margin-left:37mm;background:#f6f2e8;border-radius:2.5mm;padding:3.6mm 5mm;font-size:10.5pt}
.memo .v>b{display:block;font-size:11.5pt}.memo ul{list-style:none}.memo li:before{content:"· ";color:#a8863c}
.memo.warn .k{color:#b4412f}.memo.warn .v{background:#fbefed}
.memo.key .v{background:#14213d;color:#fff}.memo.key .v>b{color:#e8cd86}

.say{display:flow-root;break-inside:avoid;padding:3.4mm 0;border-top:1px dashed #d8d2c0}
.say .k{float:left;width:32mm;text-align:center;font-size:9.5pt;font-weight:900;color:#14213d;line-height:1.45}
.say .k i{display:block;font:800 8pt 'Sora',sans-serif;font-style:normal;color:#c9a54e;letter-spacing:.14em}
.say .v{margin-left:37mm;font-size:12.5pt;line-height:1.85;font-weight:500}.say .v p+p{margin-top:.6mm}

.chap{display:flex;align-items:center;gap:4mm;margin:6mm 0 1mm;font-size:12pt;font-weight:900;break-after:avoid}
.chap i{font:800 8pt 'Sora',sans-serif;font-style:normal;background:#c9a54e;color:#14213d;border-radius:10mm;padding:.8mm 3.5mm;letter-spacing:.08em}
.chap:after{content:"";flex:1;border-top:1.4px solid #c9a54e}
.q{display:flow-root;break-inside:avoid;padding:4.2mm 0 3.6mm;border-bottom:1px solid #e4e0d3}
.q .rail{float:left;width:32mm}
.q .no{font:800 19pt 'Sora',sans-serif;color:#14213d;line-height:1.1}.q .no em{font-style:normal;color:#c9a54e;font-size:14pt;margin-left:1mm}
.q .coach{margin-top:2.4mm;border-top:1.6pt solid #c9a54e;padding-top:1.8mm;font-size:8.5pt;line-height:1.55;color:#5a6378}
.q .coach b{display:block;color:#a8863c;font-size:8pt}.q .coach.warn b{color:#b4412f}.q .coach.warn{border-color:#b4412f}
.q .main{margin-left:37mm}
.who{font-size:8pt;font-weight:900;color:#8b93a6;letter-spacing:.06em}
.ask{font-size:12pt;font-weight:800;line-height:1.55}
.ans{margin-top:2.6mm;border-left:3pt solid #14213d;padding-left:4mm}
.ans .one{font-size:12.5pt;font-weight:900;line-height:1.6}.ans .one span{background:#fbf0cc;padding:0 1mm;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.ans p{margin-top:1.4mm;font-size:10.5pt;color:#333d55}
.q.hit .ask{background:#fbefed;border-radius:2mm;padding:2.4mm 4mm;color:#8f2f20}
.q.hit .who{color:#b4412f}.q.hit .ans{border-color:#c9a54e}

table.tb{width:100%;border-collapse:collapse;font-size:10pt;border-top:2pt solid #14213d}
.tb th{background:#f6f2e8;text-align:left;padding:2.2mm 3mm;font-size:9pt}.tb td{padding:2.4mm 3mm;border-bottom:1px solid #e4e0d3;vertical-align:top}
.tb tr{break-inside:avoid}.cap{font-weight:900;font-size:11pt;margin-bottom:2mm}.tnote{font-size:8.5pt;color:#8b93a6;margin-top:1.6mm}
.ticks{display:flex;gap:6mm}.ticks>div{flex:1;border-top:2pt solid #14213d;padding-top:2.6mm}
.ticks b{font-size:11pt}.ticks ul{list-style:none}.ticks li{position:relative;padding:2.2mm 0 2.2mm 8mm;border-bottom:1px solid #e4e0d3;font-size:10.5pt;break-inside:avoid}
.ticks li:before{content:"";position:absolute;left:0;top:3.4mm;width:4mm;height:4mm;border:1.6px solid #14213d;border-radius:.8mm}
.ticks.no>div{border-color:#b4412f}.ticks.no b{color:#b4412f}.ticks.no li:before{content:"×";border:0;top:1.6mm;color:#b4412f;font-weight:900;font-size:13pt}

.end{background:#14213d;color:#fff;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 24mm;break-before:page;break-after:auto}
.end img{height:34mm}.end h2{margin-top:14mm;font-size:21pt;font-weight:900;line-height:1.5}.end p{margin-top:4mm;color:#b9c1d6}
.end .tel{margin-top:16mm;border-top:1px solid rgba(217,189,119,.5);padding-top:5mm;color:#d9bd77;font-weight:800}.end small{position:absolute;bottom:14mm;left:24mm;right:24mm;color:#8791ab;font-size:8pt}
`;

  const pbMemo = (cls, label, title, text, items) => '<div class="memo ' + cls + '"><div class="k">' + esc(label) + '</div><div class="v">' + (title ? '<b>' + fm(title) + '</b>' : '') + (text ? '<span>' + fm(text) + '</span>' : '') + (A(items).length ? '<ul>' + A(items).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul>' : '') + '</div></div>';
  const pbRow = (k, sub, title, text, items, foot) => '<div class="row"><div class="k">' + esc(k) + (sub ? '<small>' + fm(sub) + '</small>' : '') + '</div><div class="v"><b class="t">' + fm(title) + '</b>' + (text ? '<p>' + fm(text) + '</p>' : '') + (A(items).length ? '<ul>' + A(items).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul>' : '') + (foot ? '<small>' + fm(foot) + '</small>' : '') + '</div></div>';
  const pbTable = (cap, head, rows, note) => (cap ? '<div class="cap">' + fm(cap) + '</div>' : '') + '<table class="tb">' + (A(head).length ? '<thead><tr>' + A(head).map(h => '<th>' + fm(h) + '</th>').join('') + '</tr></thead>' : '') + '<tbody>' + A(rows).map(r => '<tr>' + A(r.c || r).map(c => '<td>' + fm(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>' + (note ? '<div class="tnote">' + fm(note) + '</div>' : '');
  const sayLabel = (t, i) => i === 0 ? '사업 소개' : /상환|자금 용도|운전자금|조달/.test(t) ? '자금과 상환' : /체납|신용|사업장|임대|근로자|직원/.test(t) ? '사업장·신용' : /매출|실적|이익/.test(t) ? '매출과 실적' : '이어서';

  // 질문 한 개: 왼쪽 여백에 번호와 코치 메모, 오른쪽에 대화
  const pbQ = (q, n, hit) => {
    const note = q.note || {};
    const warn = note.kind === 'warn' || note.kind === 'must';
    return '<div class="q' + (hit ? ' hit' : '') + '"><div class="rail"><div class="no">' + pad(n) + (q.star ? '<em>★</em>' : '') + '</div>'
      + (note.text ? '<div class="coach' + (warn ? ' warn' : '') + '"><b>' + (warn ? '꼭 지키기' : '코치 메모') + '</b>' + fm(note.text) + '</div>' : '') + '</div>'
      + '<div class="main"><div class="who">' + (hit ? '담당자가 이렇게 나오면' : esc(q.who || '담당자')) + '</div><div class="ask">' + fm(q.q) + '</div>'
      + '<div class="ans"><div class="who">' + (hit ? '이렇게 받으세요' : esc(q.ans || '대표님')) + '</div>' + (q.short ? '<div class="one"><span>' + fm(unq(q.short)) + '</span></div>' : '') + A(q.a).map(x => '<p>' + fm(x) + '</p>').join('') + '</div></div></div>';
  };

  // 블록 하나 → 나눌 수 있는 조각들 (첫 조각은 머리와 붙는다)
  function pbPieces(b, st) {
    const wrap = h => ['<div class="bk' + ((h.match(/<tr|<li/g) || []).length <= 14 ? ' whole' : '') + '">' + h + '</div>'];
    switch (b.t) {
      case 'h3': return ['<h3 class="sub">' + fm(b.text) + '</h3>'];
      case 'p': return wrap('<p class="tx ind">' + fm(b.text) + '</p>');
      case 'say': return ['<div class="say"><div class="k"><i>' + pad(b.n) + '</i>' + sayLabel(String(b.text), b.n - 1) + '</div><div class="v">' + sentences(b.text).map(x => '<p>' + fm(x) + '</p>').join('') + '</div></div>'];
      case 'callout': {
        const label = { warn: '하지 마세요', must: '꼭 지키기', key: '꼭 기억', check: '확인', info: '참고' }[b.kind] || '현장 요령';
        return [pbMemo(b.kind === 'warn' || b.kind === 'must' ? 'warn' : b.kind === 'key' ? 'key' : '', label, b.title, b.text, b.items)];
      }
      case 'cards': return A(b.items).map((c, i) => '<div class="bk">' + pbRow(String(i + 1), c.tag || '핵심', c.title, c.text, c.items, c.foot) + '</div>');
      case 'steps': return A(b.items).map((s, i) => pbRow(String(i + 1), '단계', s.title, s.text));
      case 'flow': return A(b.items).map((s, i) => pbRow(String(i + 1), '순서', s.title || s, s.text));
      case 'timeline': return A(b.items).map((s, i) => pbRow(String(i + 1), s.when, s.title, s.text));
      case 'qa': {
        const out = A(b.items).map(q => pbQ(q, ++st.q, st.hit));
        if (b.title && out.length) out[0] = '<div class="chap">' + (st.hit ? '' : '<i>장면 ' + (++st.ch) + '</i>') + fm(bare(b.title)) + '</div>' + out[0];
        return out;
      }
      case 'table': return wrap(pbTable(b.cap, b.head, b.rows, b.note));
      case 'check': return wrap('<div class="ticks">' + A(b.cols).map(c => '<div class="' + '"><b>' + fm(c.title) + '</b><ul>' + A(c.items).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul></div>').join('') + '</div>');
      case 'dont': return wrap('<div class="ticks no"><div><b>' + fm(b.title || '절대 하지 말 것') + '</b><ul>' + A(b.items).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul></div></div>');
      case 'list': return wrap('<div class="ticks"><div><ul>' + A(b.items).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul></div></div>');
      case 'kpis': return wrap(pbTable('', [], A(b.items).map(k => [k.label, '**' + k.value + '**', k.sub || ''])));
      case 'bars': case 'cols': return wrap(pbTable(b.title, [], A(b.items).map(k => [k.label, String(k.text != null ? k.text : k.value)]), b.note));
      case 'dark': return [pbMemo('key', '핵심', [b.label, b.big].filter(Boolean).join(' · '), b.text, A(b.items).map(x => x.k + ' : ' + x.v))];
      case 'summary': return [pbMemo('key', '한 줄', b.text, b.sub)];
      case 'quote': return [pbMemo('', b.label || '한마디', '', b.text)];
      default: return [];
    }
  }

  // 한 장 작전판: 본문에서 뽑아 상담 직전에 이것만 본다
  function pbBoard(d, secs) {
    const c = d.cover || {};
    const talk = secs.find(s => PB_TALK.test(String(s.title || '')));
    const all = secs.reduce((a, s) => a.concat(A(s.blocks)), []);
    let route = A(talk && talk.blocks).filter(b => b.t === 'qa' && A(b.items).length).map(b => {
      const q = A(b.items).find(x => x.star && x.short) || A(b.items).find(x => x.short) || {};
      return { title: bare(b.title) || '질문 답변', line: unq(q.short) };
    });
    if (route.length < 2) route = secs.map(s => ({ title: bare(s.title), line: s.sub || '' }));
    route = route.slice(0, 6);
    let no = all.filter(b => b.t === 'dont').reduce((a, b) => a.concat(A(b.items)), []);
    all.filter(b => b.t === 'check').forEach(b => A(b.cols).forEach(col => { if (/하지|금지/.test(col.title || '')) no = no.concat(A(col.items)); }));
    if (!no.length) all.filter(b => b.t === 'callout' && b.kind === 'warn').forEach(b => { no = no.concat(A(b.items).length ? A(b.items) : [b.text].filter(Boolean)); });
    let kit = [];
    all.filter(b => b.t === 'table' && /서류|준비/.test(String(b.cap || '') + A(b.head).join(''))).forEach(b => A(b.rows).forEach(r => { const row = A(r.c || r); kit.push(row[row.length > 1 && String(row[0]).length < 7 ? 1 : 0]); }));
    if (!kit.length) all.filter(b => b.t === 'check').forEach(b => A(b.cols).forEach(col => { if (!/하지|금지/.test(col.title || '')) kit = kit.concat(A(col.items)); }));
    const meta = A(c.meta).find(m => /준비/.test(m[0]));
    if (!kit.length && meta) kit = [meta[1]];
    const nums = A(c.stats).filter(s => s && s.value).slice(0, 4);
    const list = (cls, label, items) => items.length ? '<div class="' + cls + '"><div class="lab">' + label + '</div><ul>' + items.slice(0, 5).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul></div>' : '';
    return '<section class="board"><div class="bd-h"><h2>상담 작전판</h2><p>들어가기 직전에는 이 한 장만 보세요.<br>★ 표시 질문이 가장 중요합니다.</p></div>'
      + (nums.length ? '<div><div class="lab">외워 갈 숫자</div><div class="nums">' + nums.map(s => '<div><small>' + fm(s.label) + '</small><b>' + fm(s.value) + '</b>' + (s.sub ? '<span>' + fm(s.sub) + '</span>' : '') + '</div>').join('') + '</div></div>' : '')
      + '<div class="route"><div class="lab">상담은 이 순서로 흘러갑니다</div><ol>' + route.map((r, i) => '<li><i>' + (i + 1) + '</i><div><b>' + fm(r.title) + '</b>' + (r.line ? '<p><span>' + fm(r.line) + '</span></p>' : '') + '</div></li>').join('') + '</ol></div>'
      + '<div class="bd-low">' + list('bd-no', '이 말은 하지 마세요', no) + list('bd-kit', '가방에 챙길 것', kit.filter(Boolean)) + '</div></section>';
  }

  // 표지 다음 장: 읽는 사람이 "이 업체 믿고 맡기겠다" 싶게 읽히도록 쓴 공통 안내 (모든 기관 공통)
  function pbIntro() {
    const st = (n, t, r, extra) => '<div class="rx st"><div class="n">' + n + '</div><div class="c"><div class="say-c">' + t + '</div><div class="say-r">' + r + '</div>' + (extra || '') + '</div></div>';
    const cmp = (q, a, b) => '<div class="cmp-r"><div class="cmp-q">' + q + '</div><div class="cmp-a"><small>짧게 답하신 경우</small>' + a + '</div><div class="cmp-b"><small>사업을 풀어서 답하신 경우</small>' + b + '</div></div>';
    return '<section class="pre"><div class="pre-h"><small>BEFORE YOU READ</small><h2>방문 전에, 이 이야기부터 읽어 주세요</h2></div>'
      + '<p class="pre-lead">상담장에서 담당자가 살펴보는 것은 서류만이 아닙니다. <b>“이 대표님이 자기 사업을 얼마나 깊이 알고, 앞으로 어떻게 키워 가려 하는가”</b>를 함께 봅니다. 질문 순서는 기관마다, 담당자마다 다르고 때로는 짧게 묻고 넘어가기도 합니다. 그래서 질문을 기다리기보다, 대표님이 사업 이야기를 차분히 먼저 풀어 주실 수 있을 때 좋은 인상이 남습니다.</p>'
      + '<div class="pre-t">같은 사업장, 다른 이야기</div>'
      + '<div class="cmp">'
      + cmp('자금, 어디에 쓰실 계획인가요?', '“운영자금입니다.”', '“신제품 매입비로 쓰려고 합니다. 지금 매출이 이 정도 나오고 있어서, 매입을 늘리면 그만큼 더 판매할 수 있다고 봅니다.”')
      + cmp('어떤 사업을 하고 계세요?', '“그냥 도소매 합니다.”', '“인터넷 도소매로, 요즘 수요가 늘고 있는 제품을 판매합니다. 매출 추이는 이렇고, 이를 위해 이런 노력을 해 왔고, 지금은 직원도 더 뽑으려고 공고를 올려 두었습니다.”')
      + '</div>'
      + '<div class="pre-ask">두 분 모두 같은 가게를 운영하십니다. 다만 나라 자금은 <b>사업성과 성장 가능성을 보여 주신 만큼</b> 차등해서 지급되기 때문에, 이야기를 어떻게 풀어내시느냐가 결과를 가릅니다.</div>'
      + '<div class="pre-t">이 스크립트는 이렇게 읽으시면 됩니다</div>'
      + st(1, '외우지 않으셔도 됩니다', '문장을 그대로 외우실 필요는 없습니다. 질문마다 붙은 <b>코치 메모</b>에는 담당자가 그 질문으로 무엇을 확인하려는지 적어 두었습니다. 의도를 알고 나면 질문 순서가 바뀌어도 대표님의 말로 편안하게 답하실 수 있습니다.')
      + st(2, '먼저 상담 작전판 한 장만 보세요', '<b>상담 작전판</b>(뒤쪽)에 꼭 기억할 숫자와 상담의 흐름을 담았습니다. 시간이 넉넉하지 않으시면 이 장과 ★ 표시 질문만 보셔도 충분합니다.')
      + st(3, '두세 번 읽으시면 내 말이 됩니다', '처음에는 낯설어도 두세 번 읽다 보면, 대표님이 평소 하시던 이야기 위에 정리된 표현이 자연스럽게 얹힙니다. 떨리는 것은 누구나 마찬가지이고, 준비한 만큼 편안해집니다.')
      + st(4, '문서는 읽고 가시고, 상담장에는 대표님의 말로', '심사는 대표님 본인의 사업 의지를 보는 자리입니다. 그래서 이 문서는 미리 읽어 두시는 용도이고, 상담장에서는 대표님의 말씀으로 이야기하시는 것이 가장 좋습니다. 헌드레드컨설팅이 어떤 기준으로 일하는지는 다음 쪽에 정리했습니다.')
      + '</section>'
      + pbTrust();
  }

  // 소진공 안내(배너·판단기준 표)를 같은 내용으로 벡터 재조판: 확대·인쇄해도 선명하다
  function pbBanner() {
    const li = t => '<li>' + t + '</li>';
    return '<div class="mb"><svg class="mb-bg" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="hz" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="18" fill="#ffc800"/><rect x="9" width="9" height="18" fill="#1a1a1a"/></pattern></defs><rect width="100%" height="100%" fill="url(#hz)"/></svg><div class="mb-in"><div class="mb-h"><svg viewBox="0 0 40 36" width="30" height="27"><path d="M20 3 38 33H2Z" fill="#ffc800" stroke="#222" stroke-width="3" stroke-linejoin="round"/><rect x="18.3" y="13" width="3.4" height="11" rx="1.4" fill="#222"/><circle cx="20" cy="28" r="2" fill="#222"/></svg><b>정책자금 제3자 부당개입이 아닌 경우</b></div><ul>'
      + li('단순 신청 대행') + li('플랫폼 내 정책자금 신청 단기 인력 구인 공고') + li('상호 계약에 의한 계약금, 수수료 지급') + li('컨설팅 업체 등의 단순 모객 연락') + '</ul></div></div>';
  }
  function pbLawTable() {
    const r = (n, t, l, lead) => '<tr>' + (lead || '') + '<td class="ct"><div>' + n + ' ' + t + '</div><div>- ' + l + '</div></td></tr>';
    const sa = '형법 제347조에 의한 사기에 해당';
    return '<div class="lt"><div class="lt-t">불법 브로커 신고 유형 및 판단기준</div><table>'
      + '<tr><th colspan="2">구분</th><th>내용</th></tr>'
      + '<tr><td colspan="2" class="mid">정의</td><td class="ct">정책자금 신청업체에 재직하지 아니하면서 정책자금 신청·대출과정에서 사업자의 피해를 유발하고 정책목적을 훼손하는 행위</td></tr>'
      + r('①', '(계약 불이행) 성공 조건부 계약을 체결하고, 수수료를 선지급 받은 후 대출 실패 시 선지급금 반환청구에 응하지 않는 경우', sa, '<td rowspan="6" class="mid">유형</td><td class="mid sm">피해<br>유발<br>행위</td>')
      + r('②', '(대출심사 허위 대응) 재무제표 분석, 사업계획 과대포장 등 허위로 신청서류를 작성해주고 수수료를 요구하는 경우', sa, '<td rowspan="5" class="mid sm">정책<br>목적<br>훼손</td>')
      + r('③', '(허위 대출약속) 지원자격이 안되는 기업(요건미흡 등)을 대상으로 정책자금을 받아주겠다며 대가를 요구하는 경우', sa)
      + r('④', '(부정청탁) 정부기관, 공공기관 직원 등과의 인적 네트워크를 통해 정책자금 지원이 가능하도록 하겠다고 약속하고, 착수금 등을 요구하는 경우', sa + ', 청탁금지법 제5조에 의한 부정청탁의 금지 위반')
      + r('⑤', '(정부기관 등 사칭) 제3자가 정부 공무원이나 공공기관 직원의 명함을 임의로 사용하거나 허위로 정책자금 관련 기관 직원을 사칭하는 경우', sa + ', 형법 제118조에 의한 공무원자격사칭에 해당')
      + r('⑥', '(부당 보험영업 행위) 보험계약 모집 시 보험계약자에게 정책자금 신청 등을 대행해 주거나, 대행을 약속하고 보험을 모집하는 경우', '보험업법 제98조에 의한 특별이익의 제공 금지 위반')
      + '</table></div>';
  }

  // 부당개입 안내 쪽: 소진공 판단기준 표 + 헌드레드컨설팅의 답
  function pbTrust() {
    const ck = (n, t, p) => '<div class="ck"><i>' + n + '</i><div><b>' + t + '</b><p>' + p + '</p></div></div>';
    return '<section class="pre trust"><div class="pre-h"><small>HOW WE WORK</small><h2>안심하셔도 되는 이유, 이렇게 일합니다</h2></div>'
      + '<div class="trtop"><p class="pre-lead">최근 소진공과 지역 신용보증재단은 <b>‘제3자 부당개입’ 관리를 강화</b>하고 있습니다. 대표님께서 안심하고 상담에 임하실 수 있도록, 어떤 경우가 부당개입인지와 헌드레드컨설팅이 어떻게 일하는지 분명히 안내드립니다.</p><figure class="tbn">' + pbBanner() + '<figcaption>출처 : 소상공인시장진흥공단 홈페이지</figcaption></figure></div>'
      + '<figure class="tbn tbl">' + pbLawTable() + '<figcaption>출처 : 소상공인시장진흥공단 홈페이지</figcaption></figure>'
      + '<div class="pre-t">위 여섯 가지에, 헌드레드컨설팅은 이렇게 답합니다</div>'
      + '<div class="ckg">'
      + ck(1, '비용은 계약서의 기준대로 정산합니다', '계약 불이행·해지 시에는 정산 기준에 따라 반환 청구에 성실히 임합니다.')
      + ck(2, '허위사실로 신청서를 작성하지 않습니다', '재무·사업계획은 대표님의 실제 자료와 사실로 정리합니다.')
      + ck(3, '요건이 안 되는 업체를 받아 주겠다며 대가를 요구하지 않습니다', '지원 자격이 되는지 먼저 살피고, 되는 범위에서만 안내합니다.')
      + ck(4, '인적 네트워크로 가능하다고 약속하지 않습니다', '개인적 연결로 승인을 약속하는 일은 없습니다.')
      + ck(5, '공무원사칭을 하지 않습니다', '기관과의 연락과 상담은 대표님 본인 명의로 이루어집니다.')
      + ck(6, '보험 가입을 요구하거나 끼워 팔지 않습니다', '정책자금 상담과 무관한 상품 가입을 권하지 않습니다.')
      + '</div>'
      + '<div class="two"><div><em>01</em><b>정식 사업자등록을 갖춘 경영자문 컨설팅</b><p>대표님과의 상호 동의에 따라 계약을 체결하고, 법령과 지침을 지키는 범위 안에서만 자문과 행정 지원 업무를 수행합니다.</p></div>'
      + '<div><em>02</em><b>신청과 결정의 주체는 대표님입니다</b><p>컨설팅을 받는 것 자체는 문제가 되지 않습니다. 다만 심사에서는 신청과 결정의 주체가 대표자 본인인지를 중요하게 봅니다. 대표님이 직접 판단하고 준비해 신청하셨다는 점이 상담에서 분명히 드러나야 합니다.</p></div></div>'
      + '<div class="pre-end">준비된 대표님의 이야기는 담당자에게 신뢰로 전해집니다.</div></section>';
  }

  /* ───────── 기관 스크립트 가로 슬라이드(덱) ───────── */
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mixHex = (a, b, r) => { const x = hexRgb(a), y = hexRgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * r).toString(16).padStart(2, '0')).join(''); };
  const DK_THEME = {
    jaedan: { p: '#14429b', p2: '#2d6cdf', dk: '#0d2b66', bg: '#eaf2ff', bg2: '#d9e8fc', acc: '#e8780c', line: '#bcd2f3', en: 'CREDIT GUARANTEE FOUNDATION' },
    kibo:   { p: '#0f3d73', p2: '#0f95a0', dk: '#0a2b52', bg: '#e8f6f6', bg2: '#d2eeed', acc: '#e8780c', line: '#b3dcdc', en: 'TECHNOLOGY GUARANTEE FUND' },
    shinbo: { p: '#0b6b4f', p2: '#14a37a', dk: '#064a37', bg: '#e9f7f0', bg2: '#d3efe1', acc: '#e07a10', line: '#b5dfc9', en: 'CREDIT GUARANTEE FUND' },
    kosmes: { p: '#2a2f8f', p2: '#5b63e0', dk: '#1b1f66', bg: '#eceeff', bg2: '#dde0fb', acc: '#e8780c', line: '#c3c8f3', en: 'SME PROMOTION AGENCY' },
    semas:  { p: '#0a5aa8', p2: '#1b9ae0', dk: '#073d73', bg: '#e6f4fd', bg2: '#d0eafa', acc: '#e8780c', line: '#b2d9f2', en: 'SMALL BUSINESS CORPORATION' },
    miso:   { p: '#b5520a', p2: '#f2992e', dk: '#6f3204', bg: '#fff3e3', bg2: '#fde5c4', acc: '#1f5fbf', line: '#f4cf9c', en: 'MICROFINANCE' }
  };
  const dkKind = d => {
    const pats = [['kibo', /기술보증|기보/], ['shinbo', /신용보증기금|신보(?!증)/], ['jaedan', /신용보증재단|지역신용|재단/], ['kosmes', /중소벤처|중진공|중소기업진흥/], ['semas', /소상공인|소진공/], ['miso', /미소/]];
    const fields = [d.fileTitle, d.docName, (d.cover || {}).title, (d.cover || {}).kicker];
    for (const f of fields) for (const p of pats) if (p[1].test(String(f || ''))) return p[0];
    return 'jaedan';
  };
  // 등각 투영 일러스트(표지) — 계단, 탑, 서버, 톱니, 사람들
  function dkScene(t) {
    const S = 20, ox = 330, oy = 262, K = 0.866;
    const pt = (x, y, z) => [ox + (x - y) * K * S, oy + (x + y) * 0.5 * S - z * S];
    const P = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    const poly = (a, f) => '<polygon points="' + P(a) + '" fill="' + f + '"/>';
    const box = (x, y, z, w, d, h, c) => poly([pt(x, y, z + h), pt(x + w, y, z + h), pt(x + w, y + d, z + h), pt(x, y + d, z + h)], c[0]) + poly([pt(x, y + d, z + h), pt(x + w, y + d, z + h), pt(x + w, y + d, z), pt(x, y + d, z)], c[1]) + poly([pt(x + w, y, z + h), pt(x + w, y + d, z + h), pt(x + w, y + d, z), pt(x + w, y, z)], c[2]);
    const pale = [mixHex(t.bg2, '#ffffff', .55), mixHex(t.bg2, t.p2, .25), mixHex(t.bg2, t.p2, .45)];
    const mid = [mixHex(t.bg2, t.p2, .3), mixHex(t.bg2, t.p2, .55), mixHex(t.bg2, t.p, .55)];
    const strong = [mixHex(t.p2, '#ffffff', .15), t.p2, t.p];
    const orange = ['#ffb35c', '#f28a16', '#d9730d'];
    let s = '';
    s += poly([pt(-9, -3, -.5), pt(9, -3, -.5), pt(9, 15, -.5), pt(-9, 15, -.5)], mixHex(t.bg2, '#ffffff', .35));
    s += box(-7, -1, 0, 16, 14, .5, pale);
    [[7, 0], [7.2, 3], [-6, 1]].forEach(a => { s += box(a[0], a[1], .5, 1.3, 1.3, 5.2, mid); for (let i = 0; i < 6; i++) s += poly([pt(a[0], a[1] + 1.3, 1 + i * .8), pt(a[0] + 1.3, a[1] + 1.3, 1 + i * .8), pt(a[0] + 1.3, a[1] + 1.3, 1.25 + i * .8), pt(a[0], a[1] + 1.3, 1.25 + i * .8)], '#ffffff'); });
    s += box(1.5, 3, .5, 4, 3.4, 8, pale);
    const a0 = pt(2.4, 6.4, .5), a1 = pt(4.6, 6.4, .5);
    s += '<path d="M' + a0[0].toFixed(1) + ',' + (a0[1] - 2).toFixed(1) + ' L' + a0[0].toFixed(1) + ',' + (a0[1] - 100).toFixed(1) + ' Q' + ((a0[0] + a1[0]) / 2).toFixed(1) + ',' + (a0[1] - 134).toFixed(1) + ' ' + a1[0].toFixed(1) + ',' + (a1[1] - 100).toFixed(1) + ' L' + a1[0].toFixed(1) + ',' + (a1[1] - 2).toFixed(1) + 'Z" fill="' + mixHex(t.p2, t.bg2, .3) + '"/>';
    s += box(1.2, 2.7, 8.5, 4.6, 4, .6, mid);
    s += box(2.4, 3.4, 9.1, 2.2, 2, 1.8, strong);
    for (let i = 0; i < 6; i++) s += box(-5 + i * 1.05, 7, .5, 1.05, 3, .6 * (i + 1), i % 2 ? pale : mid);
    s += box(-5.5, 10.2, .5, 7.5, 1.4, .5, strong);
    s += box(5.6, 8.6, .5, 1.1, 1.1, 1.1, orange) + box(-6.6, 8.6, .5, 1, 1, 1, orange);
    const person = (x, y, z, c, h) => { const p = pt(x, y, z); return '<rect x="' + (p[0] - 4).toFixed(1) + '" y="' + (p[1] - h).toFixed(1) + '" width="8" height="' + (h * .62).toFixed(1) + '" rx="3" fill="' + c + '"/><rect x="' + (p[0] - 3.2).toFixed(1) + '" y="' + (p[1] - h * .38).toFixed(1) + '" width="6.4" height="' + (h * .38).toFixed(1) + '" fill="' + t.dk + '"/><circle cx="' + p[0].toFixed(1) + '" cy="' + (p[1] - h - 4).toFixed(1) + '" r="4.6" fill="#f3c9a5"/>'; };
    [[3.4, 6.9, 8.5, t.p, 24], [5.8, 10.2, .5, '#ffffff', 22], [-.4, 11, .5, t.p2, 22], [2.8, 11.6, .5, '#ffffff', 22], [-3.4, 4.6, .5, t.p, 22], [8.4, 5.2, .5, '#ffffff', 22], [6.4, 6.2, 1.4, t.p2, 21]].forEach(a => { s += person(a[0], a[1], a[2], a[3], a[4]); });
    const gear = (cx, cy, r, f) => { let g = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + f + '"/>'; for (let i = 0; i < 8; i++) g += '<rect x="' + (cx - r * .2) + '" y="' + (cy - r * 1.22) + '" width="' + r * .4 + '" height="' + r * .5 + '" rx="2" fill="' + f + '" transform="rotate(' + i * 45 + ' ' + cx + ' ' + cy + ')"/>'; return g + '<circle cx="' + cx + '" cy="' + cy + '" r="' + r * .42 + '" fill="' + t.bg + '"/>'; };
    s += gear(150, 76, 40, mixHex(t.bg2, t.p2, .35)) + gear(246, 36, 20, mixHex(t.bg2, t.p2, .3));
    s += '<g transform="translate(470 126)"><rect width="74" height="56" rx="4" fill="#fff" stroke="' + t.line + '"/><rect x="10" y="30" width="9" height="16" fill="' + t.p2 + '"/><rect x="24" y="20" width="9" height="26" fill="' + t.acc + '"/><rect x="38" y="25" width="9" height="21" fill="' + t.p2 + '"/><rect x="52" y="12" width="9" height="34" fill="' + t.p + '"/></g>';
    return '<svg viewBox="0 0 640 540" xmlns="http://www.w3.org/2000/svg">' + s + '</svg>';
  }
  const dkCubes = t => '<svg class="cubes" viewBox="0 0 180 60" xmlns="http://www.w3.org/2000/svg"><g fill="' + mixHex(t.bg2, '#ffffff', .2) + '"><rect x="6" y="10" width="26" height="26" rx="3"/><rect x="44" y="22" width="22" height="22" rx="3"/><rect x="82" y="6" width="30" height="30" rx="3"/><rect x="124" y="20" width="24" height="24" rx="3"/><rect x="156" y="4" width="20" height="20" rx="3"/></g></svg>';

  /* ───────── 기관별 일러스트 (평면 벡터) ───────── */
  const aR = (x, y, w, h, f, rx, extra) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + f + '"' + (rx ? ' rx="' + rx + '"' : '') + (extra || '') + '/>';
  const aC = (x, y, r, f, extra) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '"' + (extra || '') + '/>';
  const aP = (pts, f, extra) => '<polygon points="' + pts + '" fill="' + f + '"' + (extra || '') + '/>';
  const aL = (d, c, w) => '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round"/>';
  const SKIN = ['#f2c7a5', '#e7b48f', '#f7d3b8'], HAIR = ['#3b2b25', '#6b4a2b', '#222a35', '#8a5a2b'];
  // 사람: x,y = 발 중앙, s = 크기, o = {shirt, pants, hair, skin, apron, helmet, bag, arm}
  function aPerson(x, y, s, o) {
    o = o || {};
    const sk = o.skin || SKIN[0], hr = o.hair || HAIR[0], sh = o.shirt || '#2d6cdf', pn = o.pants || '#2a3550';
    let g = '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">';
    g += aR(-8, -26, 6.5, 26, pn, 2) + aR(1.5, -26, 6.5, 26, pn, 2) + aR(-9, -3, 8.5, 4, '#222', 1.5) + aR(1, -3, 8.5, 4, '#222', 1.5);
    g += aR(-10, -54, 20, 31, sh, 6);
    if (o.apron) g += aR(-7, -45, 14, 22, o.apron, 3);
    g += aR(-14.5, -52, 5.5, 22, sh, 3) + aR(9, -52, 5.5, 22, sh, 3) + aC(-11.7, -29.5, 3.2, sk) + aC(11.8, -29.5, 3.2, sk);
    g += aR(-3, -60, 6, 8, sk, 2) + aC(0, -68, 9, sk);
    if (o.helmet) g += '<path d="M-10 -69 a10 10 0 0 1 20 0 z" fill="' + o.helmet + '"/>' + aR(-11, -70, 22, 3, o.helmet, 1.5);
    else g += '<path d="M-9.5 -70 a9.5 9.5 0 0 1 19 0 q-9 -4 -19 0z" fill="' + hr + '"/>';
    g += aC(-3.4, -67.5, 1.1, '#2b2b2b') + aC(3.4, -67.5, 1.1, '#2b2b2b');
    if (o.bag) g += aR(11, -38, 11, 14, o.bag, 2) + aL('M13 -38 q4 -7 7 0', '#555', 1.4);
    if (o.tablet) g += aR(8, -44, 13, 9, '#e9eefc', 1.5) + aR(9.5, -42.5, 10, 6, o.tablet, 1);
    return g + '</g>';
  }
  function aShop(x, y, w, h, o) {
    o = o || {};
    const wall = o.wall || '#fff', aw = o.awning || '#e8780c', aw2 = o.awning2 || '#fff';
    let g = aR(x, y, w, h, wall, 3) + aR(x, y, w, h * .16, o.roof || '#2a3550', 3);
    const n = Math.max(4, Math.round(w / 16)), sw = w / n, ay = y + h * .16;
    for (let i = 0; i < n; i++) g += aP((x + i * sw) + ',' + ay + ' ' + (x + (i + 1) * sw) + ',' + ay + ' ' + (x + (i + 1) * sw - 2) + ',' + (ay + h * .17) + ' ' + (x + i * sw + 2) + ',' + (ay + h * .17), i % 2 ? aw2 : aw) + aC(x + i * sw + sw / 2, ay + h * .17, sw / 2 - 1.5, i % 2 ? aw2 : aw);
    const wy = ay + h * .27;
    g += aR(x + w * .08, wy, w * .5, h * .34, o.glass || '#cfe3f8', 2) + aR(x + w * .08 + 3, wy + 3, w * .5 - 6, h * .34 - 6, '#eef6ff', 1.5);
    g += aR(x + w * .66, wy - 2, w * .26, h * .56, o.door || '#9a6b3d', 2) + aC(x + w * .66 + w * .2, wy + h * .28, 1.6, '#f0d27a');
    g += aR(x + w * .12, y + h * .04, w * .5, h * .08, '#fff', 2, ' opacity=".9"') + aR(x + w * .16, y + h * .06, w * .42, 2.2, aw, 1);
    if (o.plants) g += aR(x + w * .1, y + h - 8, 9, 8, '#c97b4a', 1.5) + aC(x + w * .1 + 4.5, y + h - 12, 6, '#3f9a5b') + aR(x + w * .86, y + h - 8, 9, 8, '#c97b4a', 1.5) + aC(x + w * .86 + 4.5, y + h - 12, 6, '#52b36e');
    return g;
  }
  const aTree = (x, y, s, c) => '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' + aR(-3, -22, 6, 22, '#8a5a2b', 2) + aC(0, -34, 16, c || '#3f9a5b') + aC(-12, -26, 11, c || '#46a862') + aC(12, -26, 11, c || '#46a862') + '</g>';
  const aGear = (cx, cy, r, f, hole) => { let g = aC(cx, cy, r, f); for (let i = 0; i < 10; i++) g += aR(cx - r * .17, cy - r * 1.2, r * .34, r * .42, f, 2, ' transform="rotate(' + i * 36 + ' ' + cx + ' ' + cy + ')"'); return g + aC(cx, cy, r * .42, hole); };
  const aCoin = (x, y, r, f) => aC(x, y, r, f) + aC(x, y, r * .72, 'none', ' stroke="#fff" stroke-width="1.6" opacity=".7"') + aR(x - r * .12, y - r * .42, r * .24, r * .84, '#fff', 1, ' opacity=".8"');
  const aDoc = (x, y, w, h, c) => aR(x, y, w, h, '#fff', 3, ' stroke="' + c + '" stroke-width="1.6"') + [0, 1, 2, 3].map(i => aR(x + 6, y + 8 + i * 8, w - 12 - (i % 2) * 8, 2.6, c, 1, ' opacity=".55"')).join('');
  const aBars = (x, y, w, h, t) => aR(x, y, w, h, '#fff', 4, ' stroke="' + t.line + '" stroke-width="1.5"') + [0.35, 0.55, 0.45, 0.8, 0.65, 0.95].map((v, i) => aR(x + 10 + i * ((w - 20) / 6), y + h - 8 - (h - 22) * v, (w - 20) / 6 - 5, (h - 22) * v, i % 3 === 1 ? t.acc : t.p2, 1.5)).join('') + aL('M' + (x + 10) + ' ' + (y + h * .55) + ' L' + (x + w * .4) + ' ' + (y + h * .4) + ' L' + (x + w * .6) + ' ' + (y + h * .5) + ' L' + (x + w - 12) + ' ' + (y + h * .18), t.dk, 2.2);

  // 장면: kind → 구성이 다른 그림 (viewBox 0 0 640 480)
  function dkArt(t, kind, v) {
    const pale = mixHex(t.bg2, '#ffffff', .5), soft = mixHex(t.bg2, t.p2, .3), mid = mixHex(t.bg2, t.p2, .55);
    const ground = mixHex(t.bg2, t.p, .12);
    let s = aC(330, 250, 220, mixHex(t.bg2, '#ffffff', .35)) + aC(520, 120, 70, mixHex(t.bg2, '#ffffff', .55));
    s += aR(40, 392, 570, 18, ground, 9) + aR(20, 404, 600, 40, mixHex(t.bg2, t.p, .2), 6);
    if (kind === 'kibo' || kind === 'kosmes') {
      // 공장·기술: 톱니바퀴, 로봇 팔, 컨베이어, 굴뚝, 엔지니어
      s += aGear(118, 96, 48, soft, t.bg) + aGear(196, 54, 26, mid, t.bg) + aGear(560, 70, 30, soft, t.bg);
      s += aR(110, 212, 330, 180, '#fff', 4) + aP('110,212 170,172 170,212', pale) + aP('170,212 230,172 230,212', pale) + aP('230,212 290,172 290,212', pale) + aP('290,212 350,172 350,212', pale) + aP('350,212 410,172 410,212', pale) + aR(410, 172, 30, 40, pale);
      [[130, 232], [200, 232], [270, 232], [340, 232]].forEach((a, i) => { s += aR(a[0], a[1], 48, 40, '#dbe8fb', 3) + aR(a[0] + 4, a[1] + 4, 40, 32, '#eef6ff', 2) + aL('M' + (a[0] + 8) + ' ' + (a[1] + 28) + ' l10 -10 l8 6 l14 -16', i % 2 ? t.acc : t.p2, 2); });
      s += aR(130, 320, 90, 72, t.p, 4) + aR(138, 330, 74, 36, '#0d1b3d', 3) + aL('M142 358 l12 -12 l10 8 l14 -14 l12 6 l16 -10', '#6fe0c9', 2) + aC(142, 376, 3.5, t.acc) + aC(154, 376, 3.5, '#5bd18a');
      s += aR(440, 150, 22, 120, soft, 3) + aR(476, 126, 22, 144, mid, 3) + aR(436, 146, 30, 8, t.p, 2) + aR(472, 122, 30, 8, t.p, 2);
      [[451, 126, 12], [457, 104, 16], [466, 80, 20], [487, 100, 13], [494, 76, 17]].forEach(a => { s += aC(a[0], a[1], a[2], '#fff', ' opacity=".85"'); });
      s += aR(30, 372, 580, 14, '#2a3550', 3) + Array.from({ length: 24 }, (_, i) => aC(40 + i * 24, 379, 4, '#44506e')).join('');
      [[470, 332, 34, 40, t.acc], [510, 346, 26, 26, t.p2], [548, 338, 30, 34, t.acc]].forEach(b => { s += aR(b[0], b[1], b[2], b[3], b[4], 3) + aR(b[0] + 4, b[1] + b[3] / 2 - 2, b[2] - 8, 3, '#fff', 1, ' opacity=".6"'); });
      // 로봇 팔
      s += aR(340, 338, 50, 34, t.dk, 4) + aR(358, 270, 14, 70, t.p, 4, ' transform="rotate(-18 365 340)"') + aR(318, 262, 14, 62, t.p2, 4, ' transform="rotate(32 325 300)"') + aC(365, 338, 9, t.acc) + aC(326, 270, 8, t.acc) + aR(300, 252, 28, 8, t.dk, 3) + aR(300, 252, 5, 20, t.dk, 2) + aR(323, 252, 5, 20, t.dk, 2);
      s += aPerson(268, 392, 1.7, { shirt: t.p, helmet: '#ffc83d', tablet: t.p2 }) + aPerson(412, 392, 1.7, { shirt: '#ffffff', helmet: '#ff8a3d', skin: SKIN[1], apron: t.p2 }) + aPerson(584, 392, 1.6, { shirt: t.p2, helmet: '#ffc83d', pants: '#1f2a44' });
      if (kind === 'kosmes') s += aBars(470, 196, 120, 78, t) + aCoin(500, 300, 14, t.acc) + aCoin(520, 308, 14, '#f4b942') + aCoin(540, 300, 14, t.acc);
      else s += aC(560, 190, 30, '#fff5cf') + '<path d="M552 205 h16 v6 h-16z M548 168 a13 13 0 1 1 24 0 c0 8 -6 10 -6 17 h-12 c0 -7 -6 -9 -6 -17z" fill="' + t.acc + '"/>' + aDoc(470, 220, 64, 80, t.p2);
    } else if (kind === 'shinbo') {
      // 금융·비즈니스: 빌딩·은행, 차트, 코인, 재무제표, 돋보기, 사람
      s += aR(60, 150, 110, 242, mid, 4) + aR(184, 118, 120, 274, soft, 4) + aR(318, 190, 100, 202, pale, 4);
      [[60, 150, 110], [184, 118, 120], [318, 190, 100]].forEach(b => { for (let r = 0; r < 9; r++) for (let c = 0; c < 4; c++) { const xx = b[0] + 12 + c * ((b[2] - 24) / 4), yy = b[1] + 14 + r * 24; if (yy < 380) s += aR(xx, yy, (b[2] - 24) / 4 - 6, 14, (r + c) % 5 === 0 ? t.acc : '#fff', 2, ' opacity=".9"'); } });
      s += aP('430,236 520,196 610,236', t.p) + aR(438, 236, 164, 14, t.dk, 2) + [0, 1, 2, 3].map(i => aR(450 + i * 38, 250, 18, 112, '#fff', 3)).join('') + aR(430, 362, 180, 14, t.dk, 3) + aR(420, 376, 200, 14, t.p, 3) + aC(520, 222, 10, '#fff');
      s += aBars(66, 40, 190, 104, t) + aDoc(300, 36, 74, 94, t.p2) + aDoc(332, 52, 74, 94, t.acc);
      s += '<g transform="translate(470 70)"><circle r="30" fill="#fff" stroke="' + t.line + '" stroke-width="2"/><path d="M0 0 L0 -26 A26 26 0 0 1 24 8 Z" fill="' + t.p2 + '"/><path d="M0 0 L24 8 A26 26 0 0 1 -18 18 Z" fill="' + t.acc + '"/><path d="M0 0 L-18 18 A26 26 0 0 1 0 -26Z" fill="' + t.dk + '"/></g>';
      s += aCoin(268, 372, 16, '#f4b942') + aCoin(268, 356, 16, t.acc) + aCoin(268, 340, 16, '#f4b942') + aCoin(300, 376, 16, t.acc) + aCoin(300, 360, 16, '#f4b942');
      s += aL('M80 330 L130 280 L170 300 L240 220', t.acc, 5) + aP('240,206 258,228 232,232', t.acc);
      s += aPerson(430, 392, 1.7, { shirt: '#ffffff', pants: t.dk, tablet: t.p2 }) + aPerson(488, 392, 1.7, { shirt: t.p, skin: SKIN[1], bag: '#6b4a2b' }) + aPerson(572, 392, 1.6, { shirt: t.p2, pants: '#2a3550', hair: HAIR[1] });
      s += '<g transform="translate(398 292)"><circle r="20" fill="#e9f4ff" stroke="' + t.dk + '" stroke-width="5"/><path d="M14 14 L34 34" stroke="' + t.dk + '" stroke-width="7" stroke-linecap="round"/></g>';
    } else if (kind === 'semas') {
      // 전통시장: 줄지은 가게 천막, 등, 상자, 오토바이 배달
      for (let i = 0; i < 5; i++) {
        const x = 40 + i * 118, col = [t.acc, t.p2, '#e0556b', '#3aa56a', '#f4b942'][i];
        s += aR(x, 190, 104, 202, '#fff', 3) + aR(x, 190, 104, 22, t.dk, 3);
        for (let k = 0; k < 6; k++) s += aP((x + k * 17.3) + ',212 ' + (x + (k + 1) * 17.3) + ',212 ' + (x + (k + 1) * 17.3 - 2) + ',240 ' + (x + k * 17.3 + 2) + ',240', k % 2 ? '#fff' : col) + aC(x + k * 17.3 + 8.6, 240, 7.4, k % 2 ? '#fff' : col);
        s += aR(x + 10, 258, 84, 64, mixHex(t.bg2, '#fff', .4), 3) + aR(x + 8, 322, 88, 44, '#a97844', 3);
        for (let k = 0; k < 6; k++) s += aC(x + 20 + k * 13, 318, 6.4, [t.acc, '#3aa56a', '#e0556b'][(k + i) % 3]);
        s += aR(x + 20, 195, 64, 12, '#fff', 2, ' opacity=".9"') + aL('M' + x + ' 190 l8 -26 M' + (x + 104) + ' 190 l-8 -26', t.dk, 2);
        s += aL('M' + (x + 52) + ' 150 v16', '#7b4b2a', 2) + aC(x + 52, 180, 12, col) + aR(x + 46, 168, 12, 4, '#7b4b2a', 1);
      }
      s += aPerson(120, 392, 1.8, { shirt: '#ffffff', apron: t.acc, hair: HAIR[2] }) + aPerson(332, 392, 1.8, { shirt: t.p2, skin: SKIN[1], bag: '#e0556b', hair: HAIR[1] }) + aPerson(512, 392, 1.7, { shirt: '#f4b942', apron: '#fff' });
      s += aC(598, 420, 15, '#222') + aC(548, 420, 15, '#222') + aR(552, 394, 40, 14, t.acc, 4) + aR(588, 380, 8, 28, t.dk, 2) + aR(526, 384, 28, 22, '#fff', 3) + aC(598, 420, 7, '#999') + aC(548, 420, 7, '#999');
      s += aL('M40 128 Q320 80 600 128', '#c0a070', 2) + [0, 1, 2, 3, 4, 5, 6].map(i => aC(70 + i * 86, 118 + Math.sin(i * 0.9) * 12, 10, i % 2 ? t.acc : '#e0556b')).join('');
    } else if (kind === 'miso') {
      // 동네 가게 + 돼지저금통·동전·하트
      s += aShop(40, 160, 190, 232, { awning: t.p2, awning2: '#fff', roof: t.dk, plants: true }) + aShop(252, 190, 150, 202, { awning: '#e0556b', awning2: '#fff', roof: t.dk, wall: '#fff8ec', plants: true });
      s += aTree(440, 392, 1.5, '#3f9a5b');
      s += '<g transform="translate(500 330)">' + '<ellipse cx="0" cy="0" rx="62" ry="48" fill="#f6a1b5"/>' + aC(-52, -4, 18, '#f6a1b5') + aC(-58, -8, 4, '#222') + aR(-40, -60, 14, 18, '#f6a1b5', 4) + aR(26, -62, 14, 18, '#f6a1b5', 4) + aR(-30, 36, 12, 18, '#f08aa5', 3) + aR(24, 36, 12, 18, '#f08aa5', 3) + aR(-12, -50, 26, 6, '#c9627f', 3) + aC(-48, 6, 5, '#e8869f') + aL('M60 -10 q18 -4 14 12', '#e8869f', 4) + '</g>';
      s += aCoin(440, 188, 22, '#f4b942') + aCoin(480, 160, 17, t.acc) + aCoin(560, 196, 20, '#f4b942') + '<path d="M575 120 c-10 -14 -30 -4 -22 12 c4 8 22 18 22 18 s18 -10 22 -18 c8 -16 -12 -26 -22 -12z" fill="#e0556b"/>';
      s += aPerson(150, 392, 1.9, { shirt: t.p2, apron: '#fff', hair: HAIR[3] }) + aPerson(340, 392, 1.8, { shirt: '#ffffff', skin: SKIN[2], bag: t.acc, hair: HAIR[0] });
    } else {
      // 재단(기본): 소상공인 거리 — 가게 3곳, 사장님과 손님, 보증 방패
      s += aShop(36, 176, 170, 216, { awning: t.acc, awning2: '#fff', roof: t.dk, plants: true }) + aShop(222, 150, 190, 242, { awning: t.p2, awning2: '#fff', roof: t.p, plants: true, glass: '#d4ecff' }) + aShop(428, 190, 170, 202, { awning: '#3aa56a', awning2: '#fff', roof: t.dk, wall: '#fffaf0', plants: false });
      s += aTree(612, 392, 1.3, '#3f9a5b') + aTree(18, 392, 1.1, '#52b36e');
      s += '<g transform="translate(320 66)"><path d="M0 -34 L34 -22 V8 C34 24 18 36 0 44 C-18 36 -34 24 -34 8 V-22 Z" fill="' + t.p + '"/><path d="M-14 4 l10 10 l20 -22" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></g>';
      s += aPerson(120, 392, 1.9, { shirt: '#ffffff', apron: t.acc, hair: HAIR[2] }) + aPerson(300, 392, 1.8, { shirt: t.p, skin: SKIN[1], bag: '#f4b942', hair: HAIR[1] }) + aPerson(500, 392, 1.8, { shirt: '#f4b942', apron: '#fff' }) + aPerson(556, 392, 1.6, { shirt: t.p2, pants: '#2a3550' });
      s += aCoin(250, 130, 18, '#f4b942') + aCoin(270, 108, 14, t.acc) + aBars(430, 70, 120, 70, t);
    }
    return '<svg viewBox="0 0 640 480" xmlns="http://www.w3.org/2000/svg">' + s + '</svg>';
  }
  // 쪽 머리 오른쪽 작은 그림: 쪽마다 다르게
  function dkMini(t, kind, i) {
    const pick = i % 4;
    const set = kind === 'kibo' || kind === 'kosmes' ? [
      aGear(40, 36, 22, mixHex(t.bg2, t.p2, .4), t.bg) + aGear(80, 22, 12, mixHex(t.bg2, t.p2, .3), t.bg) + aR(110, 26, 40, 8, t.p, 3) + aC(150, 30, 6, t.acc),
      aR(20, 40, 120, 10, t.dk, 3) + aR(34, 14, 10, 28, t.p2, 3) + aR(34, 12, 36, 8, t.p, 3, ' transform="rotate(-18 40 16)"') + aC(40, 16, 6, t.acc) + aR(96, 22, 26, 20, t.acc, 3),
      aR(30, 12, 54, 38, '#fff', 4, ' stroke="' + t.line + '"') + aL('M38 40 l10 -12 l8 6 l14 -16', t.p2, 3) + aC(120, 28, 18, '#fff5cf') + '<path d="M114 38 h12 v4 h-12z M110 20 a10 10 0 1 1 20 0 c0 6 -4 8 -4 12 h-12 c0 -4 -4 -6 -4 -12z" fill="' + t.acc + '"/>',
      aR(24, 26, 60, 24, t.p2, 3) + aR(34, 8, 12, 20, t.dk, 2) + aR(58, 12, 12, 16, t.dk, 2) + aC(40, 4, 6, '#fff') + aC(64, 6, 5, '#fff') + aCoin(120, 36, 14, t.acc)
    ] : kind === 'shinbo' ? [
      aBars(20, 6, 90, 48, t) + aCoin(126, 40, 12, '#f4b942'),
      aCoin(30, 40, 13, '#f4b942') + aCoin(30, 28, 13, t.acc) + aCoin(30, 16, 13, '#f4b942') + aDoc(60, 6, 40, 48, t.p2) + aDoc(86, 14, 40, 40, t.acc),
      aP('20,26 70,6 120,26', t.p) + aR(28, 26, 84, 8, t.dk, 2) + [0, 1, 2, 3].map(k => aR(34 + k * 20, 34, 9, 16, '#fff', 2)).join(''),
      aL('M12 48 L48 30 L70 38 L130 8', t.acc, 4) + aP('130,0 142,14 124,16', t.acc) + aC(100, 40, 14, '#e9f4ff', ' stroke="' + t.dk + '" stroke-width="3"')
    ] : [
      aShop(14, 4, 64, 50, { awning: t.acc, awning2: '#fff', roof: t.dk, plants: false }) + aShop(86, 14, 56, 40, { awning: t.p2, awning2: '#fff', roof: t.p, plants: false }),
      aR(24, 24, 40, 28, t.acc, 4) + aL('M32 24 q12 -22 24 0', '#fff', 3) + aCoin(100, 34, 16, '#f4b942') + aCoin(124, 22, 11, t.acc),
      aR(14, 38, 126, 8, '#a97844', 3) + [0, 1, 2, 3, 4].map(k => aC(30 + k * 22, 32, 8, [t.acc, '#3aa56a', '#e0556b', '#f4b942', t.p2][k])).join('') + aL('M10 20 Q76 -2 142 20', '#c0a070', 2) + [0, 1, 2].map(k => aC(30 + k * 40, 18, 7, k % 2 ? t.acc : '#e0556b')).join(''),
      '<g transform="translate(60 30)"><ellipse rx="30" ry="22" fill="#f6a1b5"/><circle cx="-26" cy="-2" r="9" fill="#f6a1b5"/><rect x="-14" y="-28" width="7" height="10" rx="2" fill="#f6a1b5"/><rect x="-10" y="-24" width="14" height="4" rx="2" fill="#c9627f"/></g>' + aCoin(116, 24, 12, '#f4b942')
    ];
    return '<svg class="mini" viewBox="0 0 160 60" xmlns="http://www.w3.org/2000/svg">' + set[pick] + '</svg>';
  }

  const DK_CSS = `
@page{size:297mm 210mm;margin:0}
*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'Noto Sans KR',sans-serif;color:#1d2740;word-break:keep-all;overflow-wrap:break-word;background:#fff;counter-reset:sl}
b{font-weight:800}.ph{font-style:normal;color:#c0392b;font-weight:700}
.sl{width:297mm;height:209.4mm;position:relative;overflow:hidden;break-after:page;background:var(--bg);counter-increment:sl}
.sl:last-child{break-after:auto}
.blob{position:absolute;border-radius:50%;background:var(--bg2)}
.cubes{position:absolute;right:8mm;top:5mm;width:62mm;opacity:.9}
.tab{position:absolute;left:0;top:9mm;height:15mm;display:flex;align-items:stretch;color:#fff}
.tab b{background:var(--dk);font:900 20pt 'Sora','Noto Sans KR',sans-serif;width:20mm;display:flex;align-items:center;justify-content:center}
.tab span{background:var(--p);font-size:15pt;font-weight:900;padding:0 14mm 0 6mm;display:flex;align-items:center;clip-path:polygon(0 0,100% 0,calc(100% - 7mm) 100%,0 100%)}
.tsub{position:absolute;left:12mm;top:26.5mm;font-size:9.5pt;color:var(--p);font-weight:700}
.body{position:absolute;left:12mm;right:12mm;top:33mm;bottom:13mm;display:flex;gap:5mm}
.col{flex:1;min-width:0;display:flex;flex-direction:column;gap:3.2mm;font-size:9pt;overflow:hidden}
.col.wide{flex:2}.col>*{flex:none}
.ft{position:absolute;left:12mm;right:12mm;bottom:5mm;display:flex;justify-content:space-between;font-size:7.5pt;color:var(--p);opacity:.75}
.ft i{font-style:normal;font:700 8pt 'Sora','Noto Sans KR',sans-serif}.ft i:before{content:counter(sl)}
.cd{background:#fff;border:1px solid var(--line);border-radius:3.2mm;overflow:hidden;break-inside:avoid;font-size:1em}
.cd .bd{padding:2.4mm 3.4mm 2.8mm}
.cd .hd{background:var(--p);color:#fff;font-weight:800;font-size:1.06em;padding:1.9mm 3.4mm;line-height:1.45;display:flex;gap:2.2mm;align-items:flex-start}
.cd .hd i{font:800 .9em 'Sora','Noto Sans KR',sans-serif;font-style:normal;background:var(--acc);color:#fff;border-radius:10mm;padding:.1mm 2.2mm;flex:none;margin-top:.2mm}
.cd.hit .hd{background:#a8402f}.cd.hit .hd i{background:#fff;color:#a8402f}
.cd.key{background:var(--p);border-color:var(--p);color:#fff}.cd.key .hd{background:var(--dk)}.cd.key .bd{color:#e9eefc}
.cd.warn .hd{background:#a8402f}
.cd.chap{background:transparent;border:0;overflow:visible}
.chip{display:inline-block;background:var(--acc);color:#fff;font-weight:900;font-size:.95em;border-radius:10mm;padding:.8mm 3.6mm}
.nt{font-size:.86em;line-height:1.55;color:#4a5878;border-left:2.2pt solid var(--acc);padding-left:2.2mm;margin-bottom:1.8mm}
.nt b{color:var(--acc);margin-right:1mm}.nt.w{border-color:#a8402f}.nt.w b{color:#a8402f}
.who{font-size:.8em;font-weight:900;color:var(--p2);letter-spacing:.04em;margin-bottom:.6mm}
.one{font-size:1.12em;font-weight:900;line-height:1.5;color:var(--acc)}
.cd p{font-size:1em;line-height:1.58;color:#2c3752}.cd p+p{margin-top:1mm}
.cd ul{list-style:none}.cd li{font-size:1em;line-height:1.55;padding-left:3.4mm;position:relative;color:#2c3752}.cd li:before{content:"";position:absolute;left:.4mm;top:1.7mm;width:1.6mm;height:1.6mm;border-radius:50%;background:var(--acc)}
.cd.key li,.cd.key p{color:#e9eefc}
.st{width:1em;height:1em;fill:currentColor;vertical-align:-.13em}.num{font:800 1.5em 'Sora','Noto Sans KR',sans-serif;color:var(--acc);line-height:1.1}
.tb{width:100%;border-collapse:collapse;font-size:.95em}.tb th{background:var(--bg2);text-align:left;padding:1.6mm 2.4mm;font-size:.9em}.tb td{padding:1.8mm 2.4mm;border-top:1px solid var(--line);vertical-align:top}
.cap{font-weight:900;margin-bottom:1.2mm}.tnote{font-size:.85em;color:#6b7489;margin-top:1mm}
.stp{display:flex;gap:2.4mm;padding:1.2mm 0;align-items:flex-start}.stp i{flex:none;width:5.4mm;height:5.4mm;border-radius:50%;background:var(--p);color:#fff;font:800 .85em 'Sora','Noto Sans KR',sans-serif;font-style:normal;display:flex;align-items:center;justify-content:center;margin-top:.3mm}
.stp b{display:block}.stp span{font-size:.92em;color:#4a5878}
.body.g{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:auto;gap:4.5mm;align-content:start;font-size:9pt;overflow:hidden}
.body.g .cd{display:flex;flex-direction:column;margin:0}
.body.g .cd.wide{grid-column:span 2}.body.g .cd.tall{grid-row:span 2;height:auto}
.body.g .cd .bd{flex:1}
.ic{width:1.2em;height:1.2em;fill:currentColor;flex:none}
.cd .hd{background:var(--bg2);color:var(--dk);font-size:1.02em;padding:1.8mm 3.2mm;align-items:center;border-bottom:1px solid var(--line)}
.cd .hd .qn{font:800 .86em 'Sora','Noto Sans KR',sans-serif;background:var(--p);color:#fff;border-radius:10mm;min-width:7.4mm;height:6.2mm;padding:0 2.2mm;display:inline-flex;align-items:center;justify-content:center;flex:none}
.cd .hd .qn .ic{width:1.05em;height:1.05em}
.cd .hd span{flex:1}.cd .hd .sr{color:var(--acc);font-style:normal;display:flex}.cd .hd .sr .st{width:1.2em;height:1.2em}
.cd.hit .hd{background:#fbe8e3;color:#8f2f20}.cd.hit .hd .qn{background:#a8402f}
.cd.warn .hd{background:#fbe8e3;color:#8f2f20}.cd.warn .hd .qn{background:#a8402f}
.cd.key{background:var(--p)}.cd.key .hd{background:var(--dk);color:#fff;border:0}.cd.key .hd .qn{background:var(--acc)}
.cp{background:var(--p);color:#fff;font-size:.82em;font-weight:800;padding:.9mm 3.2mm;letter-spacing:.01em}
.cd .bd{padding:2.4mm 3.2mm}
.mm{display:flex;gap:1.8mm;align-items:flex-start;background:var(--bg);border-radius:2mm;padding:1.4mm 2.2mm;margin-bottom:1.8mm;font-size:.88em;line-height:1.5;color:#3d4c6c}
.mm .ic{color:var(--acc);margin-top:.2mm}.mm b{color:var(--p)}.mm.w{background:#fbe8e3}.mm.w .ic,.mm.w b{color:#a8402f}
.one{background:#fff3e1;border-left:2.4pt solid var(--acc);border-radius:1.6mm;padding:1.5mm 2.6mm;margin-bottom:1.8mm;font-size:1.05em;font-weight:800;line-height:1.5;color:#b85a00}
.one small{display:block;font-size:.72em;font-weight:800;color:#c98a3c;margin-bottom:.2mm}
.cd p{font-size:.95em;line-height:1.55}
.tg{display:inline-block;background:var(--bg2);color:var(--p);font-weight:800;font-size:.8em;border-radius:10mm;padding:.2mm 2.4mm;margin-bottom:1.2mm}
.ft2{font-size:.82em!important;color:#6b7489!important}
.pr{display:flex;gap:2.6mm;align-items:stretch}.pi{flex:1;position:relative;background:var(--bg);border-radius:2.4mm;padding:2.4mm 2.6mm}
.pi:not(:last-child):after{content:"";position:absolute;right:-2.6mm;top:50%;margin-top:-1.6mm;border-left:2.2mm solid var(--acc);border-top:1.6mm solid transparent;border-bottom:1.6mm solid transparent}
.pi i{display:inline-flex;width:6mm;height:6mm;border-radius:50%;background:var(--p);color:#fff;font:800 .85em 'Sora','Noto Sans KR',sans-serif;font-style:normal;align-items:center;justify-content:center}
.pi b{display:block;margin-top:1mm;font-size:.95em;line-height:1.4}.pi span{display:block;margin-top:.6mm;font-size:.85em;color:#4a5878;line-height:1.5}


.deco{position:absolute;right:6mm;bottom:9mm;width:120mm;opacity:.5;z-index:0}.deco svg{width:100%;display:block}
.body{z-index:1}.cd{position:relative}
.toc{display:grid;grid-template-columns:1fr 1fr;gap:4mm 5mm;width:150mm;align-content:start}
.toc .tc{background:#fff;border:1px solid var(--line);border-radius:3.2mm;padding:3mm 4mm;display:flex;gap:3.4mm;align-items:center}
.toc .tc i{flex:none;width:10mm;height:10mm;border-radius:50%;background:var(--p);color:#fff;font:800 12pt 'Sora','Noto Sans KR',sans-serif;font-style:normal;display:flex;align-items:center;justify-content:center}
.toc .tc b{display:block;font-size:10.5pt;line-height:1.35;color:var(--dk)}.toc .tc span{display:block;font-size:8pt;color:#4a5878;line-height:1.45;margin-top:.5mm}
.tocart{position:absolute;right:-8mm;bottom:2mm;width:150mm;opacity:.95}.tocart svg{width:100%;display:block}

.minia{position:absolute;right:10mm;top:4mm;width:50mm;z-index:0}.mini{width:100%;display:block}
.body.g{align-content:space-evenly;grid-auto-rows:var(--rh,76mm)}
.body.g .cd{height:auto}
.cd.q{display:grid;grid-template-rows:5.4mm 12.6mm 11.5mm 16.5mm 1fr}
.cd.q .cp{display:flex;align-items:center}
.cd.q .hd{height:12.6mm;overflow:hidden;align-items:center;padding-top:0;padding-bottom:0}
.cd.q .rw{padding:1.4mm 3.2mm 0;min-height:0;overflow:hidden}
.cd.q .rw .mm,.cd.q .rw .one{margin:0;height:100%}
.cd.q .rw .mm{align-items:center}.cd.q .rw .one{display:flex;flex-direction:column;justify-content:center}
.cd.q .bd{padding-top:1.8mm;min-height:0;overflow:hidden}
.cd:not(.q) .hd{min-height:10.5mm}
.route b{min-height:2.95em}
.cp{display:block}
.cd:not(.q) .cp{display:block}
.end2{background:var(--bg)}
.end2 .blob.a{width:210mm;height:210mm;right:-50mm;top:-30mm;opacity:.75}
.end2 .art{position:absolute;right:4mm;top:34mm;width:172mm}.end2 .art svg{width:100%;display:block}
.end2 .ec{position:absolute;left:18mm;top:44mm;width:110mm}
.end2 .lg{display:inline-block;background:var(--dk);border-radius:6mm;padding:5mm 9mm}.end2 .lg img{height:22mm;display:block}
.end2 h2{margin-top:12mm;font-size:24pt;line-height:1.38;font-weight:900;color:var(--dk)}
.end2 p{margin-top:5mm;font-size:11pt;line-height:1.7;color:#33415f;border-left:3pt solid var(--acc);padding-left:4mm}
.end2 .tel{margin-top:10mm;font-weight:800;color:var(--p);font-size:11pt}

.cov .blob.a{width:230mm;height:230mm;right:-60mm;top:-40mm;background:var(--bg2);opacity:.7}
.cov .blob.b{width:120mm;height:120mm;left:-40mm;bottom:-50mm;opacity:.8}
.cov .art{position:absolute;right:2mm;top:30mm;width:176mm}.cov .art svg{width:100%;display:block}
.cov .kick{position:absolute;left:16mm;top:22mm;font-size:11pt;font-weight:800;color:var(--p);letter-spacing:.02em}
.cov h1{position:absolute;left:16mm;top:34mm;width:140mm;font-size:34pt;line-height:1.28;font-weight:900;color:var(--dk);letter-spacing:-.01em}
.cov h1 b{color:var(--p2)}
.cov .lead{position:absolute;left:16mm;top:112mm;width:98mm;font-size:10.5pt;line-height:1.7;color:#33415f;border-left:3pt solid var(--acc);padding-left:4mm}
.cov .whoc{position:absolute;left:16mm;bottom:42mm;font-size:15pt;font-weight:900;color:var(--dk)}
.cov .bar{position:absolute;left:16mm;bottom:12mm;display:flex;align-items:center;background:var(--dk);border-radius:6mm;padding:3.4mm 9mm}
.cov .bar img{height:15mm;display:block}.cov .bar span{border-left:1px solid rgba(255,255,255,.45);padding-left:5mm;font-weight:700}
.cov .en{position:absolute;right:10mm;bottom:9mm;font:800 7.5pt 'Sora','Noto Sans KR',sans-serif;letter-spacing:.24em;color:var(--p);opacity:.6}
.stats{display:flex;gap:3.2mm}.stats>div{flex:1;background:var(--p);color:#fff;border-radius:3.2mm;padding:2.6mm 3.6mm}
.stats small{display:block;font-size:.82em;color:#cfe0ff;font-weight:700}.stats b{display:block;font-size:1.5em;line-height:1.3;margin-top:.4mm;color:#fff}.stats span{font-size:.8em;color:#cfe0ff}
.route{display:flex;gap:3.2mm}.route>div{flex:1;position:relative;background:#fff;border:1px solid var(--line);border-radius:3.2mm;padding:3mm 3.2mm 2.6mm}
.route>div:not(:last-child):after{content:"";position:absolute;right:-3.4mm;top:50%;margin-top:-1.6mm;border-left:2.4mm solid var(--acc);border-top:1.6mm solid transparent;border-bottom:1.6mm solid transparent}
.route i{display:block;font:800 1.5em 'Sora','Noto Sans KR',sans-serif;font-style:normal;color:var(--acc)}
.route b{display:block;font-size:.98em;line-height:1.4;margin-top:.6mm}.route p{margin-top:1mm;font-size:.9em;color:#33415f;line-height:1.5}.route p span{background:#fff0c9;padding:0 .8mm}
.two2{display:flex;gap:3.2mm}.two2>.cd{flex:1}
.mb{position:relative;padding:2.2mm;border-radius:1mm;overflow:hidden}.mb-bg{position:absolute;left:0;top:0;width:100%;height:100%}.mb-in{position:relative;background:#fff;border-radius:2.4mm;padding:2.6mm 3mm 2.4mm;text-align:left}
.mb-h{display:flex;align-items:center;gap:1.6mm;justify-content:center}.mb-h b{font-size:9.2pt;font-weight:900;color:#111;white-space:nowrap}
.mb-in ul{list-style:none;margin:1.2mm 0 0 4mm}.mb-in li{font-size:7.4pt;font-weight:700;color:#222;line-height:1.55;white-space:nowrap;padding:0}.mb-in li:before{content:"- ";position:static;background:none;width:auto;height:auto}
.lt{border:1px solid #cfd4dc;text-align:left;background:#fff}.lt-t{font-size:8.6pt;font-weight:900;padding:1.1mm 2.4mm;color:#111}
.lt table{width:100%;border-collapse:collapse;font-size:7.3pt;line-height:1.4}.lt th{background:#e7eaf0;font-weight:700;padding:.9mm;border:1px solid #cfd4dc;color:#222}
.lt td{border:1px solid #cfd4dc;padding:.6mm 2mm;color:#222;vertical-align:middle}.lt td.mid{text-align:center;white-space:nowrap}.lt td.sm{font-size:7pt;white-space:normal;line-height:1.35}.lt td.ct div+div{margin-top:.2mm}
.srcf{font-size:7.6pt;color:#6b7489;text-align:right;margin-top:.8mm}
.cmp{display:flex;gap:2.4mm;align-items:stretch}.cmp>div{flex:1;border-radius:2.6mm;padding:2.2mm 3mm;font-size:.95em;line-height:1.55}
.cmp .a{background:#eef0f5;color:#3c465e}.cmp .b{background:#fff;border:1px solid var(--line)}.cmp small{display:block;font-weight:800;font-size:.85em;margin-bottom:.5mm}.cmp .a small{color:#7b8499}.cmp .b small{color:var(--acc)}
.qrow{font-weight:900;color:var(--dk);margin:1mm 0 .8mm}
.ans6{display:grid;grid-template-columns:1fr 1fr;gap:2.4mm}.ans6 .cd .bd{padding:1.8mm 2.6mm}.ans6 b{display:flex;gap:1.8mm;line-height:1.4}.ans6 b i{flex:none;width:4.6mm;height:4.6mm;border-radius:50%;background:var(--p);color:#fff;font:800 .85em 'Sora','Noto Sans KR',sans-serif;font-style:normal;display:flex;align-items:center;justify-content:center}.ans6 p{margin-top:.6mm;font-size:.9em;color:#4a5878;line-height:1.5}
.end{background:var(--dk);color:#fff;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center}
.end img{height:26mm}.end h2{margin-top:12mm;font-size:21pt;font-weight:900;line-height:1.5}.end p{margin-top:3mm;color:#cdd8f0}.end .tel{margin-top:12mm;border-top:1px solid rgba(255,255,255,.4);padding-top:4mm;font-weight:800}.end small{position:absolute;bottom:10mm;color:#9fb0d6;font-size:8pt}
`;
  const DK_STAR = '<svg class="st" viewBox="0 0 24 24"><path d="M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18.3 5.5 22l1.7-7.4-5.7-5L9 8.9z"/></svg>';
  const dkLen = h => String(h).replace(/<[^>]+>/g, '').length;
  const dkCard = (cls, hd, bd) => '<div class="cd' + (cls ? ' ' + cls : '') + '">' + (hd ? '<div class="hd">' + hd + '</div>' : '') + '<div class="bd">' + bd + '</div></div>';
  const dkPc = (h, wide, extra, chip) => ({ h, w: dkLen(h) + 150 + (extra || 0), wide: !!wide, chip: !!chip });
  const dkUl = it => A(it).length ? '<ul>' + A(it).map(x => '<li>' + fm(x) + '</li>').join('') + '</ul>' : '';

  const DK_IC = {
    q: '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-2h2v2zm1.6-6.1l-.9.9c-.5.5-.7.9-.7 1.7h-2v-.5c0-.8.3-1.5.8-2l1.2-1.3a1.7 1.7 0 10-2.9-1.2H8.1a3.9 3.9 0 117.8 0c0 .7-.3 1.8-1.3 2.4z"/>',
    bulb: '<path d="M9 21h6v-1H9v1zm3-19a7 7 0 00-4 12.7V17h8v-2.3A7 7 0 0012 2z"/>',
    warn: '<path d="M12 2L1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2V9h2v4z"/>',
    check: '<path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>',
    doc: '<path d="M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM8 12h8v1.5H8V12zm0 3.5h8V17H8v-1.5z"/>',
    chat: '<path d="M4 4h16v12H8l-4 4V4z"/>',
    flag: '<path d="M5 2v20h2v-8h11l-2-4 2-4H7V2H5z"/>',
    pin: '<path d="M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6.5a2.5 2.5 0 010 5z"/>',
    star: '<path d="M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18.3 5.5 22l1.7-7.4-5.7-5L9 8.9z"/>'
  };
  const ic = n => '<svg class="ic" viewBox="0 0 24 24">' + (DK_IC[n] || DK_IC.doc) + '</svg>';
  const dkGrid = (cls, hd, bd, o) => '<div class="cd ' + (cls || '') + '">' + (o && o.cp ? '<div class="cp">' + o.cp + '</div>' : '') + (hd ? '<div class="hd">' + hd + '</div>' : '') + '<div class="bd">' + bd + '</div></div>';
  const dkP = (h, cells, chip) => { const wide = (cells || 1) >= 2, txt = String(h).replace(/<[^>]+>/g, ''), blocks = (String(h).match(/<p>|class="mm|class="one|<li>|class="pi"|<tr/g) || []).length; return { h, cells: cells || 1, chip: !!chip, est: 12 + Math.ceil(txt.length / (wide ? 86 : 41)) * 4.9 + blocks * (wide ? 1.6 : 2.4) }; };
  const chipHtml = t => '<div class="cp">' + t + '</div>';

  function dkQ(q, n, hit, chapter) {
    const note = q.note || {}, warn = note.kind === 'warn' || note.kind === 'must';
    const h = '<div class="cd q' + (hit ? ' hit' : '') + '"><div class="cp">' + (chapter || (hit ? '거절 대응' : '질문과 답변')) + '</div>'
      + '<div class="hd"><b class="qn">' + (hit ? ic('warn') : 'Q' + pad(n)) + '</b><span>' + fm(q.q) + '</span>' + (q.star ? '<em class="sr">' + DK_STAR + '</em>' : '') + '</div>'
      + '<div class="rw">' + (note.text ? '<div class="mm' + (warn ? ' w' : '') + '">' + ic(warn ? 'warn' : 'bulb') + '<span><b>' + (warn ? '꼭 지키기' : '코치 메모') + '</b> ' + fm(note.text) + '</span></div>' : '') + '</div>'
      + '<div class="rw">' + (q.short ? '<div class="one"><small>' + (hit ? '이렇게 받으세요' : esc(q.ans || '대표님')) + '</small>' + fm(unq(q.short)) + '</div>' : '') + '</div>'
      + '<div class="bd">' + A(q.a).map(x => '<p>' + fm(x) + '</p>').join('') + '</div></div>';
    return dkP(h);
  }
  function dkPieces(b, st) {
    const card = (cls, icon, title, body, cells) => dkP(dkGrid((cells >= 2 ? 'wide ' : '') + cls, '<b class="qn">' + ic(icon) + '</b><span>' + title + '</span>', body), cells);
    switch (b.t) {
      case 'h3': return [dkP(chipHtml(fm(b.text)), 0, true)];
      case 'p': return [card('', 'doc', '안내', '<p>' + fm(b.text) + '</p>')];
      case 'say': return [card('', 'chat', '말씀 ' + pad(b.n) + ' · ' + sayLabel(String(b.text), b.n - 1), sentences(b.text).map(x => '<p>' + fm(x) + '</p>').join(''))];
      case 'callout': {
        const label = { warn: '하지 마세요', must: '꼭 지키기', key: '꼭 기억', check: '확인', info: '참고' }[b.kind] || '현장 요령';
        const cls = b.kind === 'warn' || b.kind === 'must' ? 'warn' : b.kind === 'key' ? 'key' : '';
        return [card(cls, cls === 'warn' ? 'warn' : cls === 'key' ? 'flag' : 'bulb', label + (b.title ? ' · ' + fm(b.title) : ''), (b.text ? '<p>' + fm(b.text) + '</p>' : '') + dkUl(b.items), 2)];
      }
      case 'cards': return A(b.items).map((c, i) => dkP(dkGrid('', '<b class="qn">' + (i + 1) + '</b><span>' + fm(c.title) + '</span>', '<div class="tg">' + esc(c.tag || '핵심') + '</div>' + (c.text ? '<p>' + fm(c.text) + '</p>' : '') + dkUl(c.items) + (c.foot ? '<p class="ft2">' + fm(c.foot) + '</p>' : ''))));
      case 'steps': case 'flow': case 'timeline': {
        const it = A(b.items);
        return [dkP('<div class="cd wide proc"><div class="hd"><b class="qn">' + ic('flag') + '</b><span>진행 순서</span></div><div class="bd"><div class="pr">' + it.map((x, i) => '<div class="pi"><i>' + (i + 1) + '</i><b>' + fm((b.t === 'timeline' && x.when ? x.when + ' · ' : '') + (x.title || x)) + '</b>' + (x.text ? '<span>' + fm(x.text) + '</span>' : '') + '</div>').join('') + '</div></div></div>', 2)];
      }
      case 'qa': {
        const out = A(b.items).map((q, i) => dkQ(q, ++st.q, st.hit, i === 0 && b.title ? (st.hit ? '' : '장면 ' + (++st.ch) + ' · ') + fm(bare(b.title)) : ''));
        return out;
      }
      case 'table': { const big = A(b.rows).length > 5; return [dkP('<div class="cd wide ' + (big ? 'tall' : '') + '"><div class="bd">' + pbTable(b.cap, b.head, b.rows, b.note) + '</div></div>', big ? 4 : 2)]; }
      case 'kpis': return [dkP('<div class="cd wide"><div class="bd">' + pbTable('', [], A(b.items).map(k => [k.label, '**' + k.value + '**', k.sub || ''])) + '</div></div>', 2)];
      case 'bars': case 'cols': return [dkP('<div class="cd wide"><div class="bd">' + pbTable(b.title, [], A(b.items).map(k => [k.label, String(k.text != null ? k.text : k.value)]), b.note) + '</div></div>', 2)];
      case 'check': return A(b.cols).map(c => card(/하지|금지/.test(c.title || '') ? 'warn' : '', /하지|금지/.test(c.title || '') ? 'warn' : 'check', fm(c.title), dkUl(c.items)));
      case 'dont': return [card('warn', 'warn', fm(b.title || '절대 하지 말 것'), dkUl(b.items))];
      case 'list': return [card('', 'check', '체크', dkUl(b.items))];
      case 'dark': return [card('key', 'flag', fm([b.label, b.big].filter(Boolean).join(' · ') || '핵심'), (b.text ? '<p>' + fm(b.text) + '</p>' : '') + dkUl(A(b.items).map(x => x.k + ' : ' + x.v)), 2)];
      case 'summary': return [card('key', 'flag', fm(b.text), b.sub ? '<p>' + fm(b.sub) + '</p>' : '', 2)];
      case 'quote': return [card('', 'chat', esc(b.label || '한마디'), '<p>' + fm(b.text) + '</p>')];
      default: return [];
    }
  }
  // 칸 규칙: 2열 x 2행(4칸). 소제목은 다음 카드에 붙고, 넓은 카드는 2칸, 큰 표는 4칸
  function dkPlace(pieces) {
    const ps = []; let pend = '';
    pieces.forEach(p => { if (p.chip) { pend += p.h; return; } ps.push(pend ? Object.assign({}, p, { h: p.h.replace('<div class="hd">', pend + '<div class="hd">'), est: p.est + 5 }) : p); pend = ''; });
    const rows = [];
    for (let i = 0; i < ps.length;) {
      const p = ps[i], q = ps[i + 1];
      if (p.cells < 2 && q && q.cells < 2) { rows.push({ list: [p, q], h: Math.max(p.est, q.est), span: 1 }); i += 2; } else { rows.push({ list: [p], h: p.est, span: p.cells >= 4 ? 2 : 1 }); i++; }
    }
    const slides = []; let cur = null;
    rows.forEach(r => {
      const need = r.span;
      if (!cur || (cur.rows + need > 2)) { cur = { list: [], rows: 0 }; slides.push(cur); }
      cur.list.push(...r.list.map(p => p.h)); cur.rows += need;
    });
    return slides;
  }
  const dkSlide = (th, no, title, sub, inner, cls) => '<section class="sl ' + (cls || '') + '"><i class="blob" style="width:90mm;height:90mm;right:-30mm;top:-34mm"></i><div class="minia">' + dkMini(th, DK_KIND, DK_I++) + '</div>'
    + '<div class="tab"><b>' + no + '</b><span>' + fm(title) + '</span></div>' + (sub ? '<div class="tsub">' + fm(sub) + '</div>' : '')
    + (/^<div class="body g"/.test(inner) ? inner : '<div class="body">' + inner + '</div>') + '<div class="ft"><span>헌드레드컨설팅 · 대외비</span><i></i></div></section>';
  const dkGridBody = (list, rows) => { const R = Math.max(1, rows || 1); const rh = Math.min(80, (163 - (R - 1) * 4.5) / R); return '<div class="body g" style="--rh:' + rh.toFixed(1) + 'mm">' + list.join('') + '</div>'; };
  let DK_KIND = 'jaedan', DK_I = 0, DK_DECO = '';
  const dkCols = (a, b, wide) => wide ? '<div class="col wide">' + a.join('') + '</div>' : '<div class="col">' + a.join('') + '</div><div class="col">' + b.join('') + '</div>';

  // 한 장 작전판
  function dkBoard(d, secs, th) {
    const c = d.cover || {};
    const talk = secs.find(s => PB_TALK.test(String(s.title || '')));
    const all = secs.reduce((a, s) => a.concat(A(s.blocks)), []);
    let route = A(talk && talk.blocks).filter(b => b.t === 'qa' && A(b.items).length).map(b => {
      const q = A(b.items).find(x => x.star && x.short) || A(b.items).find(x => x.short) || {};
      return { title: bare(b.title) || '질문 답변', line: unq(q.short) };
    });
    if (route.length < 2) route = secs.map(s => ({ title: bare(s.title), line: s.sub || '' }));
    route = route.slice(0, 6);
    let no = all.filter(b => b.t === 'dont').reduce((a, b) => a.concat(A(b.items)), []);
    all.filter(b => b.t === 'check').forEach(b => A(b.cols).forEach(col => { if (/하지|금지/.test(col.title || '')) no = no.concat(A(col.items)); }));
    if (!no.length) all.filter(b => b.t === 'callout' && b.kind === 'warn').forEach(b => { no = no.concat(A(b.items).length ? A(b.items) : [b.text].filter(Boolean)); });
    let kit = [];
    all.filter(b => b.t === 'table' && /서류|준비/.test(String(b.cap || '') + A(b.head).join(''))).forEach(b => A(b.rows).forEach(r => { const row = A(r.c || r); kit.push(row[row.length > 1 && String(row[0]).length < 7 ? 1 : 0]); }));
    if (!kit.length) all.filter(b => b.t === 'check').forEach(b => A(b.cols).forEach(col => { if (!/하지|금지/.test(col.title || '')) kit = kit.concat(A(col.items)); }));
    const meta = A(c.meta).find(m => /준비/.test(m[0]));
    if (!kit.length && meta) kit = [meta[1]];
    const nums = A(c.stats).filter(s => s && s.value).slice(0, 4);
    const inner = '<div class="col" style="flex:1">'
      + (nums.length ? '<div class="stats">' + nums.map(s => '<div><small>' + fm(s.label) + '</small><b>' + fm(s.value) + '</b>' + (s.sub ? '<span>' + fm(s.sub) + '</span>' : '') + '</div>').join('') + '</div>' : '')
      + '<div class="chip" style="align-self:flex-start">상담은 이 순서로 흘러갑니다</div>'
      + '<div class="route">' + route.map((r, i) => '<div><i>' + (i + 1) + '</i><b>' + fm(r.title) + '</b>' + (r.line ? '<p><span>' + fm(r.line) + '</span></p>' : '') + '</div>').join('') + '</div>'
      + '<div class="two2">' + (no.length ? dkCard('warn', '<i>하지 마세요</i><span>이 말은 하지 마세요</span>', dkUl(no.slice(0, 5))) : '') + (kit.filter(Boolean).length ? dkCard('', '<i>준비</i><span>가방에 챙길 것</span>', dkUl(kit.filter(Boolean).slice(0, 6))) : '') + '</div></div>';
    return dkSlide(th, '★', '상담 작전판', '들어가기 직전에는 이 한 장만 보세요. ★ 표시 질문이 가장 중요합니다.', inner);
  }
  // 표지 다음: 읽기 전에 · 안심 안내 (모든 기관 공통)
  function dkIntro(th) {
    const st = (n, t, r) => dkCard('', '<i>' + n + '</i><span>' + t + '</span>', '<p>' + r + '</p>');
    const cmp = (q, a, b) => '<div class="qrow">' + q + '</div><div class="cmp"><div class="a"><small>짧게 답하신 경우</small>' + a + '</div><div class="b"><small>사업을 풀어서 답하신 경우</small>' + b + '</div></div>';
    const s1 = dkSlide(th, '00', '방문 전에, 이 이야기부터 읽어 주세요', '읽고 들어가시는 것과, 그냥 가시는 것의 차이',
      '<div class="col" style="flex:1.12">'
      + dkCard('', '', '<p>상담장에서 담당자가 살펴보는 것은 서류만이 아닙니다. <b>“이 대표님이 자기 사업을 얼마나 깊이 알고, 앞으로 어떻게 키워 가려 하는가”</b>를 함께 봅니다. 질문 순서는 기관마다, 담당자마다 다르고 때로는 짧게 묻고 넘어가기도 합니다. 그래서 질문을 기다리기보다, 대표님이 사업 이야기를 차분히 먼저 풀어 주실 수 있을 때 좋은 인상이 남습니다.</p>')
      + dkCard('', '<i>같은 사업장</i><span>다른 이야기</span>', cmp('자금, 어디에 쓰실 계획인가요?', '“운영자금입니다.”', '“신제품 매입비로 쓰려고 합니다. 지금 매출이 이 정도 나오고 있어서, 매입을 늘리면 그만큼 더 판매할 수 있다고 봅니다.”') + cmp('어떤 사업을 하고 계세요?', '“그냥 도소매 합니다.”', '“인터넷 도소매로, 요즘 수요가 늘고 있는 제품을 판매합니다. 매출 추이는 이렇고, 이를 위해 이런 노력을 해 왔고, 지금은 직원도 더 뽑으려고 공고를 올려 두었습니다.”'))
      + dkCard('key', '', '<p>두 분 모두 같은 가게를 운영하십니다. 다만 나라 자금은 <b>사업성과 성장 가능성을 보여 주신 만큼</b> 차등해서 지급되기 때문에, 이야기를 어떻게 풀어내시느냐가 결과를 가릅니다.</p>')
      + '</div><div class="col">'
      + st(1, '외우지 않으셔도 됩니다', '문장을 그대로 외우실 필요는 없습니다. 질문마다 붙은 <b>코치 메모</b>에는 담당자가 그 질문으로 무엇을 확인하려는지 적어 두었습니다. 의도를 알고 나면 질문 순서가 바뀌어도 대표님의 말로 편안하게 답하실 수 있습니다.')
      + st(2, '먼저 상담 작전판 한 장만 보세요', '<b>상담 작전판</b>에 꼭 기억할 숫자와 상담의 흐름을 담았습니다. 시간이 넉넉하지 않으시면 이 장과 ★ 표시 질문만 보셔도 충분합니다.')
      + st(3, '두세 번 읽으시면 내 말이 됩니다', '처음에는 낯설어도 두세 번 읽다 보면, 대표님이 평소 하시던 이야기 위에 정리된 표현이 자연스럽게 얹힙니다. 떨리는 것은 누구나 마찬가지이고, 준비한 만큼 편안해집니다.')
      + st(4, '문서는 읽고 가시고, 상담장에는 대표님의 말로', '심사는 대표님 본인의 사업 의지를 보는 자리입니다. 그래서 이 문서는 미리 읽어 두시는 용도이고, 상담장에서는 대표님의 말씀으로 이야기하시는 것이 가장 좋습니다. 헌드레드컨설팅이 어떤 기준으로 일하는지는 다음 장에 정리했습니다.')
      + '</div>');
    const ck = (n, t, p) => '<div class="cd"><div class="bd"><b><i>' + n + '</i>' + t + '</b><p>' + p + '</p></div></div>';
    const src = '<div class="srcf">출처 : 소상공인시장진흥공단 홈페이지</div>';
    const s2 = dkSlide(th, '00', '안심하셔도 되는 이유, 이렇게 일합니다', '최근 소진공과 지역 신용보증재단은 ‘제3자 부당개입’ 관리를 강화하고 있습니다',
      '<div class="col" style="flex:1.15"><div style="width:96mm;align-self:flex-start">' + pbBanner() + src + '</div>' + pbLawTable() + src + '</div>'
      + '<div class="col" style="flex:1"><div class="chip" style="align-self:flex-start">위 여섯 가지에, 헌드레드컨설팅은 이렇게 답합니다</div><div class="ans6">'
      + ck(1, '비용은 계약서의 기준대로 정산합니다', '계약 불이행·해지 시에는 정산 기준에 따라 반환 청구에 성실히 임합니다.')
      + ck(2, '허위사실로 신청서를 작성하지 않습니다', '재무·사업계획은 대표님의 실제 자료와 사실로 정리합니다.')
      + ck(3, '요건이 안 되는 업체를 받아 주겠다며 대가를 요구하지 않습니다', '지원 자격이 되는지 먼저 살피고, 되는 범위에서만 안내합니다.')
      + ck(4, '인적 네트워크로 가능하다고 약속하지 않습니다', '개인적 연결로 승인을 약속하는 일은 없습니다.')
      + ck(5, '공무원사칭을 하지 않습니다', '기관과의 연락과 상담은 대표님 본인 명의로 이루어집니다.')
      + ck(6, '보험 가입을 요구하거나 끼워 팔지 않습니다', '정책자금 상담과 무관한 상품 가입을 권하지 않습니다.')
      + '</div>'
      + dkCard('key', '<i>01</i><span>정식 사업자등록을 갖춘 경영자문 컨설팅</span>', '<p>대표님과의 상호 동의에 따라 계약을 체결하고, 법령과 지침을 지키는 범위 안에서만 자문과 행정 지원 업무를 수행합니다.</p>')
      + dkCard('key', '<i>02</i><span>신청과 결정의 주체는 대표님입니다</span>', '<p>컨설팅을 받는 것 자체는 문제가 되지 않습니다. 다만 심사에서는 신청과 결정의 주체가 대표자 본인인지를 중요하게 봅니다. 대표님이 직접 판단하고 준비해 신청하셨다는 점이 상담에서 분명히 드러나야 합니다.</p>')
      + '</div>');
    return s1 + s2;
  }

  function dkToc(th, secs) {
    const items = secs.map((x, i) => '<div class="tc"><i>' + (i + 1) + '</i><div><b>' + fm(bare(x.title)) + '</b>' + (x.sub ? '<span>' + fm(x.sub) + '</span>' : '') + '</div></div>').join('');
    return dkSlide(th, '목차', '이 문서의 구성', '왼쪽 위에서부터 차례로 읽으시면 됩니다', '<div class="toc">' + items + '</div><div class="tocart">' + DK_DECO + '</div>');
  }

  function deck(d) {
    const kind = dkKind(d), th = DK_THEME[kind];
    DK_KIND = kind; DK_I = 0; DK_DECO = dkArt(th, kind);
    const c = d.cover || {}, br = d.brand || {}, b = d.back || {};
    const secs = A(d.sections).concat(d.closing ? [d.closing] : []);
    const meta = k => (A(c.meta).find(m => new RegExp(k).test(m[0])) || [])[1] || '';
    const who = [meta('상호'), meta('대표')].filter(Boolean).join(' · ');
    const logo = esc(br.logo || '');
    const cov = '<section class="sl cov"><i class="blob a"></i><i class="blob b"></i><div class="art">' + dkArt(th, kind) + '</div>'
      + (c.kicker ? '<div class="kick">' + fm(c.kicker) + '</div>' : '') + '<h1>' + fm(c.title) + '</h1>' + (c.lead ? '<div class="lead">' + fm(c.lead) + '</div>' : '')
      + (who ? '<div class="whoc">' + fm(who) + '</div>' : '') + '<div class="bar"><img src="' + logo + '" alt=""></div></section>';
    const st = { q: 0, ch: 0, hit: false };
    const parts = secs.map((s, i) => {
      const title = bare(s.title);
      st.hit = PB_ATTACK.test(title) && !PB_TALK.test(title);
      const pieces = A(s.blocks).reduce((a, x) => a.concat(dkPieces(x, st)), []);
      return dkPlace(pieces).map(sl => dkSlide(th, i + 1, title, s.sub, dkGridBody(sl.list, sl.rows))).join('');
    }).join('');
    const who2 = meta('상호') || '';
    const end = '<section class="sl end2"><i class="blob a"></i><div class="art">' + dkArt(th, kind) + '</div><div class="ec"><div class="lg"><img src="' + logo + '" alt=""></div>'
      + '<h2>' + (who2 ? fm(who2) + ' 대표님의<br>사업을 응원합니다' : '대표님의 사업을<br>응원합니다') + '</h2><p>상담을 마치신 뒤에도 궁금한 점은<br>담당 컨설턴트에게 언제든 문의해 주세요.</p>'
      + (br.tel ? '<div class="tel">대표전화 ' + esc(br.tel) + '</div>' : '') + '</div></section>';
    const css = '--p:' + th.p + ';--p2:' + th.p2 + ';--dk:' + th.dk + ';--bg:' + th.bg + ';--bg2:' + th.bg2 + ';--acc:' + th.acc + ';--line:' + th.line;
    const fit = '<script>(function(){function over(bd){var e=bd.querySelectorAll(".bd,.rw,.hd,.cd");for(var i=0;i<e.length;i++){if(e[i].scrollHeight>e[i].clientHeight+1)return true;}return false;}function ok(l){for(var i=0;i<l.length;i++){if(l[i].scrollHeight>l[i].clientHeight+1)return false;}return true;}function go(){try{document.querySelectorAll(".body").forEach(function(bd){var g=bd.classList.contains("g");if(g){var s=9;bd.style.fontSize=s+"pt";while(over(bd)&&s>6.2){s-=.2;bd.style.fontSize=s+"pt";}}else{var l=bd.querySelectorAll(".col");var s=7;while(s<9.6){for(var i=0;i<l.length;i++)l[i].style.fontSize=(s+.2)+"pt";if(!ok(l))break;s+=.2;}for(var j=0;j<l.length;j++)l[j].style.fontSize=s+"pt";}});}catch(e){}}if(document.fonts&&document.fonts.ready){document.fonts.ready.then(go);}window.addEventListener("load",go);})();</script>';
    const out = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(d.fileTitle || d.docName || '') + '</title><meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800;900&family=Sora:wght@600;800&display=swap" rel="stylesheet">'
      + '<style>' + DK_CSS + '</style></head><body class="dk" style="' + css + '">' + cov + dkIntro(th) + dkBoard(d, secs, th) + dkToc(th, secs) + parts + end + fit + '</body></html>';
    return out.replace(/물고 ?늘어져/g, "차분히 이어 가서").replace(/★/g, DK_STAR).replace(/[🀀-🫿←-⇿☀-➿️‍]/gu, '');
  }

  function playbook(d) {
    const c = d.cover || {}, br = d.brand || {}, b = d.back || {};
    const secs = A(d.sections).concat(d.closing ? [d.closing] : []);
    const meta = k => (A(c.meta).find(m => new RegExp(k).test(m[0])) || [])[1] || '';
    const who = [meta('상호'), meta('대표')].filter(Boolean).join(' · ');
    const logo = esc(br.logo || '');
    const cov = '<section class="full cov"><div class="cov-top"><img class="cov-logo" src="' + logo + '" alt="">'
      + (c.kicker ? '<div class="cov-kick">' + fm(c.kicker) + '</div>' : '') + '<h1>' + fm(c.title) + '</h1>'
      + (c.lead ? '<div class="cov-lead">' + fm(c.lead) + '</div>' : '') + (who ? '<div class="cov-who">' + fm(who) + '</div>' : '') + '</div>'
      + '<div class="cov-low"><div class="cov-art">' + SKYLINE + '</div><div class="cov-foot"><div><b>POLICY FUND CONSULTING</b><span>' + fm(meta('방문|기관') || d.docName || '') + '</span></div><em>헌드레드컨설팅</em></div></div></section>';
    const st = { q: 0, ch: 0, hit: false };
    const parts = secs.map((s, i) => {
      const title = bare(s.title);
      st.hit = PB_ATTACK.test(title) && !PB_TALK.test(title);
      const pieces = A(s.blocks).reduce((a, x) => a.concat(pbPieces(x, st)), []);
      const head = '<div class="ph-h"><div class="ph-n">PART<b>' + (i + 1) + '</b></div><div class="ph-t"><h2>' + fm(title) + '</h2>' + (s.sub ? '<p>' + fm(s.sub) + '</p>' : '') + '</div></div>';
      // 머리 + 첫 조각(소제목이면 그 다음 것까지)은 한 덩어리
      let n = 1;
      while (n < 3 && /^<(h3|div class="memo)/.test(pieces[n - 1] || '')) n++;
      return '<section class="part"><div class="keep">' + head + pieces.slice(0, n).join('') + '</div>' + pieces.slice(n).join('') + '</section>';
    }).join('');
    const end = '<section class="full end"><img src="' + logo + '" alt=""><h2>' + fm(b.title || '') + '</h2><p>' + fm(b.sub || '') + '</p>' + (br.tel ? '<div class="tel">' + esc(br.ko || '') + ' · 대표전화 ' + esc(br.tel) + '</div>' : '') + '<small>' + fm(b.foot || '') + '</small></section>';
    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(d.fileTitle || d.docName || '') + '</title><meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800;900&family=Sora:wght@600;800&display=swap" rel="stylesheet">'
      + '<style>' + PB_CSS + '</style></head><body class="dkdoc playbook">' + cov + pbIntro() + pbBoard(d, secs) + parts + end + '</body></html>';
  }

  // 표지의 담당 컨설턴트 칸은 모든 문서에서 뺀다 (2026-12-23 대표 지시)
  // 내부 구분 이름(부실형·풍부형)은 고객 문서에 남기지 않는다 (2026-12-24 대표 지시)
  const INNER = /(부실형|풍부형)\s*(\([^)]*\))?\s*(버전)?/g;
  const noInner = v => {
    if (typeof v === 'string') return v.replace(INNER, '').trim() === v.trim() ? v : v.replace(INNER, '').replace(/\s{2,}/g, ' ').trim();
    if (Array.isArray(v)) { for (let i = v.length - 1; i >= 0; i--) { if (typeof v[i] === 'string' && v[i].length < 30 && /부실형|풍부형/.test(v[i])) v.splice(i, 1); else v[i] = noInner(v[i]); } return v; }
    if (v && typeof v === 'object') for (const k of Object.keys(v)) v[k] = noInner(v[k]);
    return v;
  };
  const noManager = d => { noInner(d); const c = d && d.cover; if (c) ['meta', 'stats'].forEach(k => { if (Array.isArray(c[k])) c[k] = c[k].filter(x => !/담당|컨설턴트/.test(String(Array.isArray(x) ? x[0] : (x && x.label) || ''))); }); return d; };
  const CSS_ID = 'dockit-css';
  function html(d, o) {
    o = o || {}; noManager(d); if (d.theme === 'script') return deck(arrangeScript(d));
    const br = d.brand || {}, th = d.theme || 'diag';
    return '<!doctype html><html lang="ko" class="th-' + th + (d.accent ? ' ac-' + d.accent : '') + '"><head><meta charset="utf-8"><title>' + esc(d.fileTitle || d.docName || '') + '</title>'
      + '<meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800;900&family=Sora:wght@500;600;700;800&display=swap" rel="stylesheet">'
      + (o.cssHref ? '<link rel="stylesheet" href="' + esc(o.cssHref) + '">' : '<style id="' + CSS_ID + '">' + (o.css || '') + '</style>')
      + '<style>@page{background:' + ({ script: '#fbfaf7', road: '#fbfefd', guide: '#fff', plan: '#fff' }[th] || '#fdfaf2') + ';@bottom-left{content:"' + esc((br.en || 'HUNDRED CONSULTANCY') + ' · ' + (d.docName || '')).replace(/"/g, '') + '"}}</style>'
      + '</head><body class="dkdoc th-' + th + '">' + cover(d) + toc(d) + A(d.sections).map((s, i) => section(s, i, d)).join('') + (d.closing ? '<section class="sec">' + '<div class="sec-h"><div class="no">★</div><div><h2>' + fm(d.closing.title) + '</h2>' + (d.closing.sub ? '<p>' + fm(d.closing.sub) + '</p>' : '') + '</div></div>' + blocks(d.closing.blocks) + '</section>' : '') + back(d) + '</body></html>';
  }
  const api = { html, noManager, esc, fm, deck: { arrangeScript, dkKind, DK_THEME, dkArt, dkMini, bare, unq, sentences, pad, A, sayLabel, mixHex, PB_TALK, PB_ATTACK } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.QWDoc = api;
})(typeof window !== 'undefined' ? window : globalThis);
