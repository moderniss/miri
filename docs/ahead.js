/*ahead*/ // 콜로모 다음 편 미리 번역
(() => {
  if (window.__ahead) { window.__ahead.open(); return; }
  const $ = s => document.querySelector(s);
  const btn = $('#translate'), nextBtn = $('#next'), prevBtn = $('#prev'), navBox = $('#navContainer');
  const changed = '콜로모 사이트가 업데이트되어 미리 번역이 제대로 작동하지 않을 수 있습니다.';
  const lost = ['#translate', '#next', '#prev', '#navContainer', '#slot', '#output', '#alerts', '#loading-progress-message'].filter(q => !$(q));
  if (lost.length || !btn.closest('.container')) {
    alert(lost.length > 5 ? '콜로모 번역기 페이지에서 실행해 주세요.' : changed + '\n\n없어진 부분: ' + (lost.join(', ') || '.container'));
    return;
  }

  const push = history.pushState.bind(history), repl = history.replaceState.bind(history);
  const cur = () => location.pathname === '/' ? '' : (location.pathname + location.search).slice(1);
  const busy = () => btn.textContent.trim() === '번역 중지';
  const out = () => $('#output');

  // snaps: 읽은 편들의 화면. at: 보고 있는 snap 번호(-1이면 콜로모 화면). live: 콜로모가 처리 중인 주소.
  let on = true, snaps = [], at = -1, live = cur();
  let oldOut = null, expecting = false, want = false, err = '', noNext = '', stopped = false;
  let wasBusy = false, selfNav = false, retried = '', lock = null, locking = false;
  const slot = $('#slot'), options = btn.closest('.container'), home = document.createComment('');
  const stale = new Set();  // 새 설정으로 다시 번역할 편
  let redoing = '', typedAt = 0, healedAt = 0;
  let movedAt = 0, purging = 0, restore = null, stallAt = 0;
  const clamp = n => Math.min(100, Math.max(1, Math.round(n) || 1));
  // 101은 '최신화까지'입니다. 요청을 많이 쓰므로 저장하지 않고, 새로 실행하면 마지막에 고른 편 수로 시작합니다.
  let depth = clamp(localStorage.getItem('ah-depth')), failedAt = 0;
  // 실패하면 10초, 30초, 90초 뒤에 다시 시도합니다. 세 번 더 실패하면 멈춥니다.
  // odd: 사이트가 바뀐 것으로 보이는 이유. askedAt: 다음 편 버튼을 누른 시각.
  let odd = '', askedAt = 0, emptyAt = 0, blindAt = 0;
  const firstOut = out();
  let errAt = 0, tries = 0, triedUrl = '';

  // ---------- 동시 번역 ----------
  // jobs: 보낸 번역 요청과 받은 내용. 콜로모가 다른 편으로 옮겨가도 계속 받고, 그 편으로 돌아오면 이어서 건네줍니다.
  // ahead: live 다음으로 미리 요청을 보내 둔 편. liveJob: live가 지금 받고 있는 요청.
  const sleepers = [], cooling = new Map(), recent = new Map(), kin = new Set();
  const jobs = new Map(), resting = new Map();
  let ahead = [], liveJob = null, scouting = null, scoutUrl = '', scoutErr = '', scoutAt = 0, navs = 0, hooked = 0;
  let par = Math.max(1, +localStorage.getItem('ah-par') || 1);
  // cap: 지금 실제로 동시에 보내는 편 수. 서버가 느려지면 절반으로 줄이고, 요청이 순조롭게 끝날 때마다 한 편씩 par까지 늘립니다.
  let cap = par, slowAt = 0;
  // picks: 앱에서 고른 편들. 다음 편으로 이어 가지 않고 고른 편만 차례로 번역합니다. lost: 건너뛴 편.
  let picks = null, drained = false, trail = false;
  // closing: 'on'이면 이미 요청을 보낸 편까지만 끝내는 중, 'done'이면 다 끝내고 멈춤. solo: 앱이 시작해 첫 편을 화면으로 읽는 사람이 없음.
  let closing = '', solo = false;
  const pickAfter = url => picks.list[picks.list.indexOf(url) + 1];
  // steady: 느려져도 줄이지 않기를 고른 상태
  let steady = localStorage.getItem('ah-steady') === '1';
  const slower = () => { if (steady) return; if (Date.now() - slowAt > 60e3) { slowAt = Date.now(); cap = Math.max(1, cap >> 1); } };
  const running = () => [...jobs.values()].filter(j => !j.end);
  const keyList = () => {
    try { return [...new Set(JSON.parse(localStorage.getItem('settings')).ai.apiKeyss.split('\n').map(k => k.trim()).filter(k => /^(AIzaSy|AQ)/.test(k)))]; } catch { return []; }
  };
  const load = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // ---------- 키별 요청 수와 쉬는 키 ----------
  // 하루 한도는 미국 태평양 시간 자정에 초기화됩니다. 키는 저장하지 않고, 구별용 짧은 값만 남깁니다.
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const mark = key => { let h = 5381; for (const c of key) h = (h * 33 ^ c.charCodeAt()) >>> 0; return h.toString(36); };
  // 같은 모델을 다르게 적은 이름(models/…, 대문자, 뒤에 붙은 말)을 하나로 셉니다.
  const canon = m => { const s = decodeURIComponent(m).toLowerCase().replace(/^.*\//, ''); return /helium/.test(s) ? 'gemini-helium' : /hydrogen/.test(s) ? 'gemini-4-hydrogen' : s; };
  const usage = () => { const u = load('ah-use'); return u.day === today() ? u : { day: today(), sent: {}, full: {}, track: 1 }; };
  const tally = (key, model) => { const u = usage(), m = u.sent[mark(key)] ??= {}; m[model] = (m[model] || 0) + 1; save('ah-use', u); const now = Date.now(); recent.set(model + key, [...(recent.get(model + key) || []).filter(t => now - t < 60e3), now]); };
  // 구글이 처리하지 않고 거절했거나 연결되지 않은 요청은 하루 한도에 들지 않으므로 도로 뺍니다.
  const untally = (key, model) => { const u = usage(), m = u.sent[mark(key)]; if (m?.[model] > 0) { m[model]--; save('ah-use', u); } };
  // 요청을 왜 보냈는지도 셉니다. ep: 편마다 처음, left: 빠진 문단만 다시, again: 실패한 뒤 다시.
  const tallyWhy = (why, n) => { const u = usage(), h = u.how ??= {}; h[why] = Math.max(0, (h[why] || 0) + n); save('ah-use', u); };
  // 한도만 쓰고 번역이 남지 않은 요청. block: 검열에 막힘, stop: 받다가 멈추거나 옮겨서 버림, cut: 중간에 끊기거나 번역이 한 줄도 없음. no: 구글이 받지 않아 한도에 안 드는 요청.
  const tallyLost = (why, n = 1) => { if (!n) return; const u = usage(), l = u.lost ??= {}; l[why] = (l[why] || 0) + n; save('ah-use', u); };
  // 콜로모에 건넸지만 아직 저장되지 않은 답의 수. 그 편이 끝내 저장되지 않으면 모두 낭비입니다.
  const unsaved = new Map(), keptAt = new Map(), wasted = (url, why) => { tallyLost(why, unsaved.get(url) || 0); unsaved.delete(url); };
  // 아직 결과를 모르는 요청의 수. 받는 중이거나, 받았지만 아직 저장되지 않은 것입니다.
  let nameOut = 0;
  const pending = () => {
    // 저장되지 않은 채 10분 넘게 남은 답은 쓰이지 않은 것으로 봅니다.
    for (const url of [...unsaved.keys()]) if (Date.now() - keptAt.get(url) > 6e5) wasted(url, 'stop');
    return nameOut + [...jobs.values()].filter(j => j.open()).length + [...unsaved.values()].reduce((a, b) => a + b, 0);
  };
  // 결과를 모르는 채로 페이지를 닫거나 새로 열면 그 답은 버려집니다.
  addEventListener('pagehide', e => { if (!e.persisted) tallyLost('stop', pending()); });
  const LOST = { block: '검열에 막힘', stop: '받다가 버림', cut: '끊기거나 빈 답' };
  const spentToday = () => {
    const u = usage(), total = keyList().map(mark).reduce((t, id) => t + Object.values(u.sent[id] || {}).reduce((a, b) => a + b, 0), 0), l = u.lost || {}, lost = Math.min(total, (l.block || 0) + (l.stop || 0) + (l.cut || 0));
    const wait = Math.min(total - lost, pending());
    return { total, good: total - lost - wait, wait, lost, no: l.no || 0, why: Object.keys(LOST).filter(k => l[k]).map(k => LOST[k] + ' ' + l[k] + '번').join(' · '), late: !u.track && total > 0 };
  };
  const asks = new Map();
  const paras = body => { try { return [...JSON.parse(body).contents.map(c => c.parts.map(p => p.text || '').join('')).join('\n').matchAll(/<p id="(\w+)">([^]*?)<\/p>/g)]; } catch { return []; } };
  // 콜로모는 한 문단이라도 빠지면 그 문단만 다시 보내므로, 같은 편에서 문단 수가 줄었으면 그런 요청입니다.
  const whyOf = (url, n) => {
    const a = asks.get(url);
    if (a && n < a.n) return 'left';
    asks.set(url, { n, ok: false });
    return a && !a.ok ? 'again' : 'ep';
  };
  // 오늘 적게 쓴 키부터 씁니다. 횟수가 같으면 목록 순서를 지킵니다.
  const evenly = (keys, model) => { const u = usage(), n = k => u.sent[mark(k)]?.[model] || 0; return [...keys].sort((a, b) => n(a) - n(b)); };
  const rest = (key, model, ms) => resting.set(model + key, Date.now() + ms);
  // 거절 이유에 맞춰 키를 쉬게 합니다. 번역 요청과 이름 검사가 함께 씁니다.
  const refuse = (key, model, code, body) => {
    const broken = code < 500 && code !== 429 && /API.key|PERMISSION_DENIED|CONSUMER_SUSPENDED|authentication/i.test(body);
    if (broken) rest(key, model, 36e5);
    else if (code === 429 && /PerDay|per day/i.test(body)) { const u = usage(); u.full[mark(key) + model] = 1; save('ah-use', u); }
    else if (code === 429) {
      // 분당 한도는 구글이 알려 준 시간만큼, 없으면 1분 쉽니다.
      const ms = Math.min(90, Math.max(3, +body.match(/"retryDelay":\s*"([\d.]+)s"/)?.[1] + 1 || 60)) * 1e3;
      // 1분 동안 두 번도 안 보낸 키가 걸렸다면 다른 키와 한 프로젝트라서 한도를 나눠 쓰는 것입니다.
      // 그런 키들은 하나가 걸리면 함께 쉬게 해서, 거절될 요청을 키마다 보내 보지 않습니다.
      if ((recent.get(model + key) || []).length < 3) kin.add(model + key);
      for (const k of kin.has(model + key) ? keyList().filter(k => kin.has(model + k)) : [key]) {
        rest(k, model, ms);
        cooling.set(model + k, Date.now() + ms);
      }
    }
    else if (code > 499) rest(key, model, 180e3);
    return broken;
  };
  const usable = (key, model) => !(resting.get(model + key) > Date.now()) && !usage().full[mark(key) + model];

  // ---------- 헛되이 나가는 요청 막기 ----------
  // 콜로모는 검열로 막힌 글도 키만 바꿔 모든 키와 모델로 다시 보냅니다. 글이 막힌 것이라 결과는 같고 요청만 듭니다.
  // 그래서 한 편이 연달아 실패하면, 그 뒤의 요청은 보내지 않고 같은 실패로 바로 답합니다. 다시 시도하면 새로 셉니다.
  // 검열에 걸리면 콜로모가 글을 잘게 나눠 보내며 통과하기도 하므로, 번역된 것이 있으면 다시 세되 한 편에 CUT번까지만 보냅니다.
  const misses = new Map(), LIMIT = 10, CUT = 20, EACH = { block: 5, busy: 4 };
  const missOf = url => { if (!misses.has(url)) misses.set(url, { row: 0, by: {}, all: 0 }); return misses.get(url); };
  const missed = (url, model, kind, why = '') => { const m = missOf(url); m.why = why; m.row++; if (kind === 'block') m.all ||= 1; m.by[model + ' ' + kind] = (m.by[model + ' ' + kind] || 0) + 1; };
  const spent = (url, model) => {
    const m = missOf(url), kinds = Object.keys(EACH), kind = kinds.find(k => m.by[model + ' ' + k] >= EACH[k]);
    return kind || m.all >= CUT && 'block' || m.row >= LIMIT && (Object.keys(m.by).some(k => k.endsWith(' block')) ? 'block' : 'busy') || '';
  };
  const answer = kind => kind === 'block' ? new Response('data: {"candidates":[{"finishReason":"PROHIBITED_CONTENT"}]}\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
    : new Response(kind === 'full' ? '{"error":{"message":"quota PerDay"}}' : '{"error":{"message":"overloaded"}}', { status: kind === 'full' ? 429 : 503 });
  const censored = () => /검열/.test(err);

  // ---------- 작품별 노트 ----------
  // 주소에서 마지막의 편 번호를 뺀 것을 작품으로 봅니다. 편이 ?id= 로만 구별되는 사이트는 작품을 알 수 없어 빈 값입니다.
  const workOf = url => {
    try {
      const u = new URL(url), p = u.pathname.split('/').filter(Boolean);
      // 52shuku는 여러 소설이 한 폴더에 있어 소설마다 나눕니다. 예전 노트를 나눈 뒤에만(splitNotes) 새 이름을 씁니다.
      const s = /^(?:www\.)?52shuku\.(?:net|vip)$/.test(u.hostname) && localStorage.getItem('ah-split') && u.pathname.match(/^\/(.+?)(?:_\d+)?\.html$/);
      if (s) return u.hostname + '/' + s[1];
      if (u.search && p.length < 3) return '';
      if (p.length > 1) p.pop();
      return p.length ? u.hostname + '/' + p.join('/') : '';
    } catch { return ''; }
  };
  const noteOf = url => load('ah-notes')[workOf(url)] || '';
  // 콜로모의 번역 노트와 같은 자리(지시문의 맨 끝)에 작품 노트를 이어 붙입니다.
  // 노트에는 聖剣《エクスカリバー》=성검《엑스칼리버》처럼 적고, 보낼 때 본문과 같은 루비 태그로 바꿉니다.
  const toRuby = t => t.replace(/([^《》=]+)《([^《》]+)》/g, '<ruby>$1<rt>$2</rt></ruby>');
  const withNote = (body, url) => {
    const n = noteOf(url).trim().split('\n').map(l => /^[^《》=]+《[^《》]+》=/.test(l) ? toRuby(l) : l).join('\n');
    if (!n) return body;
    try {
      const b = JSON.parse(body);
      if (b.messages) { if (b.messages[0].role === 'system') b.messages[0].content += '\n' + n; else b.messages.unshift({ role: 'system', content: n }); }
      else if (b.systemInstruction) b.systemInstruction.parts[0].text += '\n' + n;
      else b.systemInstruction = { role: 'user', parts: [{ text: n }] };
      return JSON.stringify(b);
    } catch { return body; }
  };
  const drop = url => { for (const [id, j] of jobs) if (!url || j.url === url) { j.cut(); jobs.delete(id); } };

  // ---------- 화면 ----------
  const css = document.createElement('style');
  css.textContent = `
#ah-view{position:fixed;inset:0;z-index:8;overflow-y:auto;overscroll-behavior:contain;background:var(--bg-color,rgb(245,247,242))}
#ah-view[hidden],#ah-ui [hidden]{display:none!important}
#ah-end{padding-bottom:6rem}
#ah-view #translate,#ah-redo{display:none}
#ah-view #ah-redo{display:flex}
#ah-ui{position:fixed;right:.75rem;bottom:calc(.75rem + env(safe-area-inset-bottom));z-index:9;display:flex;flex-direction:column;align-items:flex-end;gap:.5rem;font-size:14px;line-height:1.3}
#ah-pill{min-height:40px;padding:0 1rem;border-radius:20px;background:#add8a8;color:#10240f;border:1px solid rgba(34,66,65,.5)}
#ah-panel{display:flex;flex-direction:column;gap:.375rem;width:13.5rem;padding:.75rem;border-radius:10px;background:var(--bg-color,rgb(245,247,242));color:var(--font-color,#000);border:1px solid rgba(34,66,65,.5)}
#ah-panel button,#ah-end button{min-height:48px;border-radius:6px;background:#add8a8;color:#10240f;border:1px solid rgba(34,66,65,.5)}
#ah-panel .ah-row,#ah-end .ah-row{display:flex;gap:.375rem}
.ah-row>button{flex:1}
#ah-panel select{flex:2;width:0;min-height:48px;background:transparent;color:inherit;text-align:center;font-size:16px;border:1px solid rgba(34,66,65,.5);border-radius:6px}
#ah-panel button:disabled{opacity:.4}
#ah-panel .ah-plain{background:transparent;color:inherit}
#ah-note textarea,#ah-note input[type=text]{width:100%;font-size:16px;padding:.5rem;border:1px solid rgba(34,66,65,.5);border-radius:6px;background:transparent;color:inherit}
#ah-note textarea{height:8rem;margin:.5rem 0}
#ah-note select{width:100%;min-height:48px;font-size:16px;padding:.5rem;border:1px solid rgba(34,66,65,.5);border-radius:6px;background:Canvas;color:CanvasText}
#ah-note p{margin:.5rem 0;text-indent:0;white-space:pre-line}
#ah-note button{width:100%;min-height:48px;margin-top:.5rem;border-radius:6px;background:#add8a8;color:#10240f;border:1px solid rgba(34,66,65,.5)}
#ah-note button:disabled{opacity:.4}
#ah-note [hidden]{display:none!important}
.ah-name{display:grid;grid-template-columns:28px 1fr;gap:.25rem .5rem;align-items:center;padding:.5rem 0;border-top:1px solid rgba(34,66,65,.3)}
.ah-name input[type=checkbox]{all:revert;width:24px;height:24px;margin:0;accent-color:#3c7a37}
.ah-name label{display:block;min-height:32px;line-height:32px;font-size:16px}
.ah-name input[type=text],.ah-name small{grid-column:2}
#ah-panel .ah-tick{display:flex;align-items:center;gap:.5rem;min-height:40px}
#ah-panel .ah-tick input{all:revert;flex:none;width:22px;height:22px;margin:0;accent-color:#3c7a37}
#ah-panel .ah-tick small{display:block;font-size:12px;opacity:.7}
#ah-pack{display:grid;gap:.375rem}
#ah-pack>div:first-child{max-height:14rem;overflow-y:auto}
#ah-ver{text-align:center;font-size:12px;opacity:.7}
#ah-use summary{min-height:36px;padding:.5rem 0;cursor:pointer}
#ah-use summary{display:flex;justify-content:space-between;align-items:center;gap:.5rem;list-style:none}
#ah-use summary::-webkit-details-marker{display:none}
#ah-use summary b::after{content:'▾';display:inline-block;margin-left:.4rem;font-weight:400}
#ah-use[open] summary b::after{transform:rotate(180deg)}
#ah-use div{display:grid;gap:.5rem;padding-bottom:.25rem}
#ah-use nav{display:flex;flex-wrap:wrap;gap:.25rem}
#ah-use nav button{min-height:32px;padding:0 .6rem;font-size:12px;background:transparent;color:inherit;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:16px}
#ah-use nav button[aria-pressed=true]{background:#add8a8;color:#10240f}
#ah-use .ah-split{display:flex;gap:1rem;padding:0}
#ah-use ol{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin:0;padding:0;list-style:none}
#ah-use li{--c:#4f9a49;position:relative;height:36px;margin:0;border-radius:5px;text-align:center;font-size:14px;line-height:1;background:linear-gradient(to top,color-mix(in srgb,var(--c) 45%,transparent) var(--n),color-mix(in srgb,currentColor 9%,transparent) var(--n))}
#ah-use li small{position:absolute;top:3px;left:4px;font-size:9px;line-height:1;opacity:.7}
#ah-use li b{position:absolute;inset:auto 0 5px;font-weight:600}
#ah-use b{font-variant-numeric:tabular-nums}
#ah-use .ah-full{--c:#d2502a;box-shadow:inset 0 0 0 2px var(--c)}
#ah-use .ah-none b{opacity:.45}
#ah-use p{margin:0;text-indent:0;font-size:12px;line-height:1.4;opacity:.75}
#ah-panel{max-height:calc(100vh - 5.5rem);max-height:calc(100dvh - 5.5rem);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none}
#ah-panel>*{flex-shrink:0}
#ah-ui button:focus-visible,#ah-end button:focus-visible{outline:2px solid rgb(84,134,80);outline-offset:2px}`;
  document.head.append(css);

  const el = (tag, id, text, fn) => {
    const e = document.createElement(tag);
    if (id) e.id = id;
    if (text) e.textContent = text;
    if (fn) { e.type = 'button'; e.addEventListener('click', fn); }
    return e;
  };
  const row = (...b) => { const r = el('div'); r.className = 'ah-row'; r.append(...b); return r; };

  const view = el('div', 'ah-view'), holder = el('div'), end = el('div', 'ah-end');
  const endNext = el('button', '', '다음 편', () => goNext());
  end.className = 'container';
  end.append(row(el('button', '', '이전 편', () => goPrev()), endNext));
  view.append(holder, end);
  view.hidden = true;
  const redoBtn = el('button', 'ah-redo', '', () => redo());
  redoBtn.className = 'flex-0 button border transition';
  btn.after(redoBtn);
  options.before(home);

  const shown = () => at >= 0 ? snaps[at].url : live;
  const noteBox = el('details', 'ah-note'), mine = el('textarea'), say = el('p'), found = el('div');
  const checkBtn = el('button', '', '이름 검사 (요청 1번)', () => check()), putBtn = el('button', '', '고른 이름을 노트에 넣기', () => putNames());
  const allBtn = el('button', '', '모두 고르기', () => found.querySelectorAll('[type=checkbox]').forEach(c => { if (c.closest('details').open) c.checked = true; }));
  // 이름 검사에 쓸 모델. 고르지 않으면 번역 모델을 따르고, 번역 모델이 자동이면 Helium을 씁니다.
  const NAMERS = [['', '번역 모델과 같게'], ['gemini-helium', 'Helium'], ['gemini-4-hydrogen', '4 Hydrogen'], ['gemini-3.8-flash', '3.8 플래시'], ['gemini-3-flash-preview', '3.0 플래시'], ['gemini-3.5-flash-lite', '3.5 플래시 라이트'], ['gemini-3.1-flash-lite', '3.1 플래시 라이트']];
  const nameModel = () => localStorage.getItem('ah-namemodel') || $('#model')?.value.replace(/\u200b/g, '').trim() || 'gemini-helium';
  const namer = el('select'), namerBox = el('label', '', '이름 검사 모델 ');
  NAMERS.forEach(m => { const o = el('option', '', m[1]); o.value = m[0]; namer.append(o); });
  namer.value = localStorage.getItem('ah-namemodel') || '';
  namer.addEventListener('change', () => localStorage.setItem('ah-namemodel', namer.value));
  namerBox.append(namer);
  let noteKey = null, checking = '';  // checking: 지금 이름을 검사하는 작품
  noteBox.className = options.querySelector('details')?.className || '';
  mine.ariaLabel = '이 작품의 번역 노트';
  mine.placeholder = '이 작품에만 쓰는 노트. 위의 번역 노트에 더해집니다.\n예시:\n田中=다나카\n聖剣《エクスカリバー》=성검《엑스칼리버》';
  say.setAttribute('role', 'status');
  noteBox.append(el('summary', '', '이 작품 노트 · 이름 검사'), mine, namerBox, checkBtn, say, found, allBtn, putBtn);
  const saveNote = () => {
    const n = load('ah-notes');
    if (mine.value.trim()) n[noteKey] = mine.value; else delete n[noteKey];
    save('ah-notes', n);
  };
  mine.addEventListener('input', () => { saveNote(); text(say, '저장했습니다. 다음에 보내는 번역부터 적용됩니다.'); });
  (slot.closest('.container > *') || btn).before(noteBox);
  // 이름 검사의 상태와 결과는 작품마다 저장해, 다른 작품을 보거나 앱을 닫았다 와도 남게 합니다.
  const named = work => {
    const r = load('ah-named')[work];
    return r?.busy && checking !== work ? { say: '이름 검사가 중간에 끊겼습니다. 이미 보낸 요청은 돌아오지 않습니다.', list: [], busy: false } : r || null;
  };
  const setNamed = (work, r) => {
    const a = load('ah-named');
    delete a[work];
    if (r) a[work] = r;
    for (const k of Object.keys(a).slice(0, -20)) delete a[k];
    save('ah-named', a);
    if (noteKey === work) drawNamed();
  };
  const drawNamed = () => {
    const r = named(noteKey);
    const all = (r?.list || []).map((x, i) => {
      const d = el('div', 'ah-name'), c = el('input'), v = el('input'), src = el('label', '', x.source);
      d.className = 'ah-name';
      c.type = 'checkbox';
      c.checked = x.pick;
      c.id = src.htmlFor = 'ah-n' + i;
      v.type = 'text';
      v.value = x.best;
      v.ariaLabel = x.source + '의 표기';
      d.dataset.source = x.source;
      if (x.kind) src.append(el('small', '', ' ' + x.kind));
      d.append(c, src, el('small', '', x.info), ...(x.ex || []).map(s => el('small', '', '“' + s.t + '”')), v);
      return d;
    }), same = all.filter((d, i) => !r.list[i].pick), fold = el('details');
    // 표기가 갈리지 않은 것은 접어 둡니다.
    fold.append(el('summary', '', '표기가 같은 이름 ' + same.length + '개'), ...same);
    found.replaceChildren(...all.filter(d => !same.includes(d)), ...(same.length ? [fold] : []));
    if (r) text(say, r.say);
  };
  const showNote = () => {
    const k = workOf(shown());
    if (k !== noteKey) {
      noteKey = k;
      mine.value = noteOf(shown());
      text(say, k ? '' : live ? '이 사이트는 주소로 작품을 구별할 수 없어 작품 노트를 쓸 수 없습니다.' : '소설을 열면 쓸 수 있습니다.');
      drawNamed();
    }
    mine.disabled = !k;
    checkBtn.disabled = !k || !!checking;
    allBtn.hidden = putBtn.hidden = !found.firstChild;
  };

  // ---------- 이름 검사 ----------
  // 한자로 쓰고 다르게 읽는 표기는 작가의 의도이므로, 지우지 않고 글자《읽기》로 바꿔 둡니다.
  const plain = t => (t || '').replace(/<ruby[^>]*>([^]*?)<\/ruby>/g, (_, x) => {
    x = x.replace(/<rp>[^<]*<\/rp>/g, '');
    return x.replace(/<rt>[^<]*<\/rt>/g, '').replace(/<[^>]*>/g, '') + '《' + [...x.matchAll(/<rt>([^<]*)<\/rt>/g)].map(m => m[1]).join('') + '》';
  }).replace(/<[^>]*>/g, '');
  // 그 이름에 붙은 글자《읽기》 표기를 많이 나온 순서로 모읍니다.
  const readings = (t, w) => {
    const n = {};
    for (const p of t.split(w + '《').slice(1)) { const r = p.split('》')[0]; if (r.length < 40) n[w + '《' + r + '》'] = (n[w + '《' + r + '》'] || 0) + 1; }
    return Object.keys(n).sort((a, b) => n[b] - n[a]);
  };
  const read = (store, url) => db(store, 'readonly', s => s.get(url));
  // 번역된 편 중 가장 뒤에서부터 10편을 모읍니다.
  const gather = async url => {
    const work = workOf(url), eps = [];
    for (let n = 0; n < 200; n++) {
      const next = (await read('episode', url))?.next;
      if (!next || workOf(next) !== work || await read('translation', next) === undefined) break;
      url = next;
    }
    for (let n = 0, size = 0; url && workOf(url) === work && n < 10; n++) {
      const ja = plain(await read('original', url)), ko = plain(await read('translation', url));
      if (ja && ko) {
        size += ja.length + ko.length;
        if (size > 2e5 && eps.length) break;
        eps.unshift({ ja, ko });
      }
      url = (await read('episode', url))?.prev;
    }
    return eps;
  };
  const KINDS = ['인명', '지명', '조직', '종족', '기술', '물건', '기타'];
  const askNames = async (eps, url, got) => {
    const model = nameModel(), called = NAMERS.find(m => m[0] === model)?.[1] || model, common = $('#note')?.value || '';
    const prompt = `아래는 한 소설의 원문과 한국어 번역이다. 인물, 지명, 조직, 종족, 기술 같은 고유명사와 작품 고유 용어를 찾아라.
글자《읽기》는 루비 문자다. 예: 聖剣《エクスカリバー》는 聖剣라고 쓰고 エクスカリバー라고 읽는다. 글자와 읽기의 느낌이 다른 것은 작가의 의도이므로 하나로 합치지 않는다.

source: 원문 표기. 원문에 나오는 글자 그대로. 루비가 달린 이름은 글자《읽기》 전체.
used: 번역문에서 그 이름을 옮긴 한국어 표기를 빠짐없이. 조사와 호칭(님, 씨 등)은 빼고, 번역문에 나오는 글자 그대로.
best: 앞으로 통일할 표기 하나. 기존 노트에 있으면 노트를 따른다. source에 루비가 있으면 best도 반드시 글자《읽기》로 쓰고, 글자는 글자대로 읽기는 읽기대로 옮긴다. 예: 성검《엑스칼리버》.
번역 표기가 둘 이상으로 갈린 것을 먼저, 그다음 자주 나오는 것부터 최대 40개. 일부러 다르게 부른 별명과 한 번만 나오는 말장난 루비는 뺀다. 일반 명사는 뺀다.
kind: 그 이름의 종류. 인명, 지명, 조직, 종족, 기술, 물건, 기타 중 하나.

[기존 노트]
${common}
${noteOf(url)}

` + eps.map((e, i) => `[${i + 1} 원문]\n${e.ja}\n\n[${i + 1} 번역]\n${e.ko}`).join('\n\n');
    const str = { type: 'STRING' };
    const body = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      safetySettings: ['HARASSMENT', 'HATE_SPEECH', 'SEXUALLY_EXPLICIT', 'DANGEROUS_CONTENT', 'CIVIC_INTEGRITY'].map(c => ({ category: 'HARM_CATEGORY_' + c, threshold: 'OFF' })),
      generationConfig: {
        // 생각하는 정도를 받지 않는 모델에는 보내지 않습니다.
        ...(/^gemini-(?![12]\b)/.test(model) ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
        responseMimeType: 'application/json',
        responseSchema: { type: 'ARRAY', items: { type: 'OBJECT', properties: { source: str, used: { type: 'ARRAY', items: str }, best: str, kind: { type: 'STRING', enum: KINDS } }, required: ['source', 'used', 'best', 'kind'] } }
      }
    });
    const list = keyList(), busyKeys = running().map(j => j.key);
    if (!list.length) throw new Error('구글 AI 스튜디오 API 키가 필요합니다. 설정에서 키를 저장해 주세요.');
    const keys = evenly(list.filter(k => usable(k, model)), model).sort((a, b) => busyKeys.includes(a) - busyKeys.includes(b));
    let why = '모든 키가 오늘 ' + called + ' 한도를 다 썼거나 잠시 쉬는 중입니다.';
    // 거절되면 다른 키로 두 번까지만 더 보냅니다.
    for (const key of keys.slice(0, 3)) {
      tallyWhy('name', 1);
      tally(key, model);
      nameOut = 1;
      // 답을 조금씩 받습니다. 전체 시간이 아니라 아무것도 오지 않은 시간이 5분일 때만 끊습니다.
      const quit = new AbortController();
      let timer, r, t = '', out = '', end = '';
      const wait = () => { clearTimeout(timer); timer = setTimeout(() => quit.abort(new DOMException('', 'TimeoutError')), 300e3); };
      try {
        wait();
        r = await mail('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':streamGenerateContent?alt=sse&key=',
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: quit.signal }, key);
        if (!r.ok) t = await r.text();
        else {
          const rd = r.body.getReader(), dec = new TextDecoder();
          for (let x; !(x = await rd.read()).done;) {
            wait();
            const lines = (t + dec.decode(x.value, { stream: true })).split('\n');
            t = lines.pop();
            for (const l of lines) take(l);
          }
          take(t);
        }
      } catch (e) {
        // 답을 다 받지 못한 요청도 한도에는 들어가므로 낭비로 셉니다.
        // 연결조차 안 된 것은 구글이 받지 않았으므로 세지 않습니다.
        if (!r && e.name === 'TypeError') { tallyWhy('name', -1); untally(key, model); throw new Error('인터넷에 연결하지 못했습니다.'); }
        tallyLost('cut');
        throw e;
      } finally { clearTimeout(timer); nameOut = 0; }
      function take(l) {
        if (!l.startsWith('data:')) return;
        const d = JSON.parse(l.slice(5)), c = d.candidates?.[0];
        end = c?.finishReason || d.promptFeedback?.blockReason || end;
        out += (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
        got((out.match(/"source"/g) || []).length);
      }
      if (r.ok) {
        if (!out) { tallyLost('block'); throw new Error(called + ' 모델이 답을 주지 않았습니다. (' + (end || '차단됨') + ')'); }
        try { return JSON.parse(out); } catch (e) { tallyLost('cut'); throw e; }
      }
      tallyWhy('name', -1);
      tallyLost('no');
      untally(key, model);
      const broken = refuse(key, model, r.status, t);
      why = r.status === 429 ? '요청 한도를 넘었습니다.' : r.status > 499 ? called + ' 서버가 붐빕니다. 잠시 뒤 다시 해 주세요.' : '요청이 거절됐습니다. (' + r.status + ')';
      if (!broken && r.status < 500 && r.status !== 429) break;
    }
    throw new Error(why);
  };
  const check = async (url = shown()) => {
    const work = workOf(url), busy = t => setNamed(work, { say: t, list: [], busy: true });
    if (!work || checking) return;
    checking = work;
    busy('번역된 편을 모으는 중…');
    render();
    try {
      const eps = await gather(url);
      if (!eps.length) throw new Error('번역이 끝난 편이 없습니다.');
      busy(eps.length + '편을 검사하는 중… 몇 분 걸릴 수 있습니다.');
      let seen = 0;
      const list = await askNames(eps, url, n => { if (n > seen) { seen = n; busy(eps.length + '편에서 이름 ' + n + '개를 찾는 중…'); } });
      const ja = eps.map(e => e.ja).join('\n'), ko = eps.map(e => e.ko).join('\n');
      // 답을 그대로 믿지 않고, 원문과 번역문에 실제로 나오는지 세어 확인합니다.
      const fix = x => {
        // 모델이 루비를 빠뜨리고 답해도 원문에 루비가 있으면 되살립니다.
        const source = x.source && !x.source.includes('《') && readings(ja, x.source)[0] || x.source;
        if (!source?.includes('《')) return { ...x, kind: KINDS.includes(x.kind) ? x.kind : '기타' };
        // 읽기가 답에 함께 있는 것만 받아, 글자가 같은 다른 단어의 루비가 섞이지 않게 합니다.
        const told = [...x.used, x.best || ''], reads = w => w.split('《')[1]?.replace('》', '');
        const used = [...new Set(told.flatMap(w => w.includes('《') || !w ? [w] : [...readings(ko, w).filter(r => told.includes(reads(r))), w]))];
        // 글자와 읽기가 같아진 것은 원래 글자의 느낌이 사라진 번역이므로 통일할 표기로 권하지 않습니다.
        const whole = w => w?.includes('《') && w.split('《')[0].trim() !== reads(w);
        const often = w => ko.split(w).length;
        return { source, used, kind: KINDS.includes(x.kind) ? x.kind : '기타', best: whole(x.best) ? x.best : used.filter(whole).sort((p, q) => often(q) - often(p))[0] || x.best };
      };
      const names = [...new Map(list.map(fix).map(x => [x.source, x])).values()].filter(x => x.source && x.best && ja.includes(x.source)).map(x => {
        let left = ko;
        const used = [...new Set([...x.used, x.best])].filter(Boolean).sort((a, b) => b.length - a.length)
          .map(w => { const p = left.split(w); left = p.join('\n'); return [w, p.length - 1]; }).filter(w => w[1]).sort((a, b) => b[1] - a[1]);
        // 루비가 있는 이름은 글자《읽기》끼리만 비교합니다. 띄어쓰기만 다른 것은 갈린 것으로 보지 않습니다.
        const ruby = x.source.includes('《');
        return { ...x, used, split: new Set(used.map(w => w[0]).filter(w => !ruby || w.includes('《')).map(w => w.replace(/\s/g, ''))).size > 1 };
      }).filter(x => x.used.length).sort((a, b) => b.split - a.split);
      const n = names.filter(x => x.split).length;
      checking = '';
      // 예시는 저장된 번역문에서 찾으므로 요청이 들지 않습니다. 표기마다 하나씩, 모두 세 개까지 고릅니다.
      const rows = ko.split('\n').map(l => l.trim()).filter(Boolean);
      const shows = x => {
        const out = [], forms = x.used.map(w => w[0]);
        for (const w of x.split ? forms.slice(0, 3) : forms.slice(0, 1)) {
          // '리제트'가 든 문장을 '리제'의 예로 들지 않게, 더 긴 표기를 지우고도 남는지 봅니다.
          const longer = forms.filter(f => f !== w && f.includes(w)).sort((a, b) => b.length - a.length);
          const has = l => longer.reduce((t, f) => t.split(f).join('\n'), l).includes(w);
          const l = rows.find(l => l.length > w.length + 6 && has(l)) || rows.find(has);
          if (!l) continue;
          const i = l.indexOf(w), a = Math.max(0, i - 24), b = Math.min(l.length, i + w.length + 36);
          out.push({ w, t: (a ? '…' : '') + l.slice(a, b) + (b < l.length ? '…' : '') });
        }
        return out;
      };
      names.sort((a, b) => b.split - a.split || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
      setNamed(work, { list: names.map(x => ({ source: x.source, kind: x.kind, ex: shows(x), pick: x.split, best: x.best, info: (x.split ? '갈림: ' : '') + x.used.map(w => w[0] + ' ' + w[1] + '번').join(' · ') })), busy: false, say: !names.length ? '노트에 넣을 이름을 찾지 못했습니다.' : eps.length + '편에서 이름 ' + names.length + '개를 찾았고, ' +
        (n ? n + '개는 표기가 갈렸습니다. 확인하고 고친 뒤 노트에 넣으세요.' : '표기가 갈린 것은 없습니다. 필요한 것만 골라 넣으세요.') });
    } catch (e) {
      checking = '';
      setNamed(work, { list: [], busy: false, say: '검사하지 못했습니다. ' + (e.name === 'TimeoutError' ? '5분 동안 응답이 없어 그만뒀습니다. 요청 1번은 쓴 것으로 셉니다.' : e instanceof SyntaxError ? '답을 읽을 수 없습니다. 다시 해 주세요.' : e.message) });
    } finally { checking = ''; render(); }
  };
  // 고른 이름을 그 작품의 노트에 넣고, 다 쓴 검사 결과는 지웁니다. 지금 연 소설과 다른 작품이어도 됩니다.
  const putIn = (url, list) => {
    const work = workOf(url), n = load('ah-notes');
    let lines = (n[work] || '').split('\n').filter(l => l.trim());
    for (const x of list) lines = [...lines.filter(l => !l.startsWith(x.source + '=') && !l.startsWith(x.source.split('《')[0] + '=')), x.source + '=' + x.best];
    n[work] = lines.join('\n');
    save('ah-notes', n);
    if (noteKey === work) mine.value = n[work];
    setNamed(work, null);
  };
  const putNames = () => {
    const list = [...found.querySelectorAll('.ah-name')].filter(r => r.querySelector('[type=checkbox]').checked).map(r => ({ source: r.dataset.source, best: r.querySelector('[type=text]').value.trim() })).filter(x => x.best), n = list.length;
    if (!n) { text(say, '넣을 이름을 골라 주세요.'); return; }
    putIn(shown(), list);
    text(say, n + '개를 노트에 넣었습니다. 다음에 보내는 번역부터 적용됩니다.\n이미 번역한 편은 아래의 “이 편 다시 번역”을 눌러야 바뀝니다.');
    render();
  };

  const ui = el('div', 'ah-ui'), panel = el('div', 'ah-panel');
  const pill = el('button', 'ah-pill', '', () => { panel.hidden = !panel.hidden; fillPar(); render(); });
  const navRow = row(el('button', '', '이전 편', () => goPrev()), el('button', '', '다음 편', () => goNext()));
  const notice = el('div');
  const noteBtn = el('button', '', '작품 노트 · 이름 검사', () => {
    panel.hidden = true;
    noteBox.open = true;
    noteBox.scrollIntoView({ block: 'start' });
  });
  const useBox = el('details', 'ah-use'), useSum = el('summary'), useList = el('div');
  useBox.append(useSum, useList);
  useBox.addEventListener('toggle', () => { if (useBox.open) useBox.scrollIntoView({ block: 'nearest' }); });
  // 칸은 무료 키의 하루 한도로 알려진 20번을 가득 찬 것으로 그립니다. 실제 한도는 키마다 다를 수 있습니다.
  const perDay = 20;
  let useDrawn = '', useModel = '';
  const showUse = () => {
    const u = usage(), ids = keyList().map(mark), sums = {}, counts = {}, fulls = {}, day = spentToday();
    for (const id of ids) {
      const c = counts[id] = {}, f = fulls[id] = new Set();
      for (const m in u.sent[id]) c[canon(m)] = (c[canon(m)] || 0) + u.sent[id][m];
      // 아직 답이 오지 않은 요청은 거절될 수 있으므로 칸에 채우지 않습니다.
      for (const j of running()) if (j.out && !j.parts.length && mark(j.key) === id && c[canon(j.model)]) c[canon(j.model)]--;
      for (const k in u.full) if (k.startsWith(id + 'gemini') || k.startsWith(id + 'models')) f.add(canon(k.slice(id.length)));
      for (const m in c) sums[m] = (sums[m] || 0) + c[m];
      for (const m of f) sums[m] ??= 0;
    }
    // 한도는 모델마다 따로라서 칸에는 한 모델만 보여 주고, 위의 모델 이름을 눌러 바꿉니다.
    const models = Object.keys(sums).sort((a, b) => sums[b] - sums[a]), now = models.includes(useModel) ? useModel : models[0];
    const sig = JSON.stringify([ids, u, now, counts, day]);
    if (sig === useDrawn) return;
    useDrawn = sig;
    useSum.replaceChildren(el('span', '', '오늘 보낸 요청'), el('b', '', day.total + '번'));
    const west = +new Date().toLocaleString('en', { timeZone: 'America/Los_Angeles', timeZoneName: 'shortOffset' }).match(/GMT([+-]\d+)/)[1];
    const hour = (((-west * 60 - new Date().getTimezoneOffset()) / 60) % 24 + 24) % 24;
    const tabs = el('nav'), grid = el('ol');
    tabs.append(...models.map(m => {
      const t = el('button', '', m.replace('gemini-', '').replace(/-/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase()) + ' ' + sums[m], () => { useModel = m; showUse(); });
      t.ariaPressed = m === now;
      return t;
    }));
    let over = 0;
    const counted = Object.values(u.how || {}).reduce((a, b) => a + b, 0);
    grid.append(...ids.map((id, i) => {
      const n = counts[id][now] || 0, full = fulls[id].has(now), c = el('li');
      over += full;
      c.className = full ? 'ah-full' : n ? '' : 'ah-none';
      c.style.setProperty('--n', Math.min(100, n / perDay * 100) + '%');
      c.title = i + 1 + '번 키: ' + n + '번' + (full ? ' (한도 끝)' : '');
      c.ariaLabel = c.title;
      c.append(el('small', '', i + 1 + ''), el('b', '', n + ''));
      return c;
    }));
    const split = el('div');
    split.className = 'ah-split';
    split.append(...[['성공', day.good], ...(day.wait ? [['진행 중', day.wait]] : []), ['낭비', day.lost], ['거절', day.no]].map(([t, n]) => { const s = el('span', '', t + ' '); s.append(el('b', '', n + '')); return s; }));
    useList.replaceChildren(split, ...(day.why ? [el('small', '', '낭비: ' + day.why + (day.late ? ' (업데이트한 뒤부터)' : ''))] : []), ...(models.length ? [tabs] : []), grid,
      el('p', '', '작은 숫자는 키 번호' + (over ? ' · 빨간 테두리 ' + over + '개는 구글이 오늘 한도가 끝났다고 한 키' : '') + ' · 매일 ' + hour + '시 초기화 · 거절된 요청은 한도에 안 듦'),
      u.how && el('p', '', (counted < day.total ? '업데이트한 뒤: ' : '') + ['번역 ' + (u.how.ep || 0) + '편', u.how.left && '남은 문단 다시 요청 ' + u.how.left + '번', u.how.again && '실패 뒤 다시 요청 ' + u.how.again + '번', u.how.name && '이름 검사 ' + u.how.name + '번'].filter(Boolean).join(' · ')));
  };
  const again = el('button', '', '다시 시도', () => retry());
  const count = el('select', 'ah-count'), label = el('label', '', '미리 번역할 편 수');
  label.htmlFor = 'ah-count';
  for (let n = 1; n < 102; n++) count.add(new Option(n > 100 ? '최신화까지' : n + '편', n));
  const setDepth = n => {
    depth = n;
    if (n > 100) noNext = '';
    else localStorage.setItem('ah-depth', n);
    count.value = n;
    render();
  };
  count.addEventListener('change', () => setDepth(+count.value));
  count.value = depth;
  const parCount = el('select', 'ah-par'), parLabel = el('label', '', '동시에 번역할 편 수'), parRow = row(parCount);
  parLabel.htmlFor = 'ah-par';
  parCount.addEventListener('change', () => {
    par = cap = +parCount.value;
    localStorage.setItem('ah-par', par);
    if (depth < par) setDepth(par);
    render();
  });
  const steadyBox = el('input'), steadyRow = el('label', '', '');
  steadyBox.type = 'checkbox';
  steadyBox.checked = steady;
  steadyRow.className = 'ah-tick';
  steadyRow.append(steadyBox, '느려져도 줄이지 않기');
  const setSteady = v => {
    steady = steadyBox.checked = !!v;
    localStorage.setItem('ah-steady', steady ? '1' : '');
    if (steady) cap = par;
    render();
    setTimeout(kick, 0);
  };
  steadyBox.addEventListener('change', () => setSteady(steadyBox.checked));
  const fillPar = () => {
    const most = Math.max(1, keyList().length);
    par = Math.min(par, most);
    cap = Math.min(cap, par);
    parCount.replaceChildren(...Array.from({ length: most }, (_, i) => new Option(i + 1 + '편', i + 1)));
    parCount.value = par;
    parRow.hidden = parLabel.hidden = steadyRow.hidden = most < 2;
  };
  fillPar();
  const less = el('button', '', '−', () => setDepth(depth - 1)), more = el('button', '', '+', () => setDepth(depth + 1));
  less.ariaLabel = '한 편 줄이기';
  more.ariaLabel = '한 편 늘리기';
  const power = el('button', '', '', () => toggle());
  power.className = 'ah-plain';
  const guide = el('button', '', '사용법 보기', () => open('https://moderniss.github.io/miri/', '_blank', 'noopener'));
  guide.className = 'ah-plain';
  // 고른 작품의 번역만 파일 하나로 받아 안드로이드 앱에서 가져옵니다. API 키와 설정은 넣지 않습니다.
  const packBox = el('div', 'ah-pack');
  packBox.hidden = true;
  const head1 = t => (t || '').slice(0, 5000).match(/<h1[^>]*>([^]*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '').trim() || '';
  const packBtn = el('button', '', '앱으로 내보내기', async () => {
    if (!packBox.hidden) { packBox.hidden = true; return; }
    packBtn.disabled = true;
    try {
      const keys = (await db('translation', 'readonly', s => s.getAllKeys())).filter(k => /^https?:/.test(k)), works = new Map();
      if (!keys.length) { alert('저장된 번역이 없습니다.'); return; }
      for (const k of keys) { const w = workOf(k) || new URL(k).hostname; if (!works.has(w)) works.set(w, []); works.get(w).push(k); }
      const here = workOf(shown()), all = [...works].sort((a, b) => (b[0] === here) - (a[0] === here) || b[1].length - a[1].length), list = el('div'), on = new Set(works.has(here) ? [here] : []);
      const allBtn1 = el('button', '', '모두 고르기', () => { const full = on.size === all.length; on.clear(); if (!full) all.forEach(x => on.add(x[0])); list.querySelectorAll('input').forEach((c, i) => { c.checked = on.has(all[i][0]); }); tell(); });
      const goBtn = el('button', '', '', async () => {
        goBtn.disabled = allBtn1.disabled = true;
        try { await packUp(all.filter(x => on.has(x[0])), names, t => text(goBtn, t)); packBox.hidden = true; } catch (e) { alert('내보내지 못했습니다. ' + e.message); } finally { allBtn1.disabled = false; tell(); }
      });
      const tell = () => { goBtn.disabled = !on.size; text(goBtn, on.size ? on.size + '개 작품 내보내기' : '작품을 고르세요'); text(allBtn1, on.size === all.length ? '모두 풀기' : '모두 고르기'); };
      const names = new Map();
      for (const [w, urls] of all) {
        let t = '';
        for (const u of urls.slice(0, 3)) if (!t) t = head1(await read('translation', u));
        names.set(w, t || head1(await read('original', urls[0])) || w);
      }
      list.append(...all.map(([w, urls]) => {
        const l = el('label'), c = el('input'), t = el('span', '', names.get(w));
        l.className = 'ah-tick';
        c.type = 'checkbox';
        c.checked = on.has(w);
        c.addEventListener('change', () => { if (c.checked) on.add(w); else on.delete(w); tell(); });
        t.append(el('small', '', urls.length + '편'));
        l.append(c, t);
        return l;
      }));
      allBtn1.className = 'ah-plain';
      packBox.replaceChildren(list, ...(all.length > 1 ? [allBtn1] : []), goBtn);
      tell();
      packBox.hidden = false;
      goBtn.scrollIntoView({ block: 'nearest' });
    } catch (e) { alert('저장된 번역을 읽지 못했습니다. ' + e.message); } finally { packBtn.disabled = false; }
  });
  const packUp = async (works, names, say) => {
    const keys = works.flatMap(x => x[1]), notes = load('ah-notes'), mine1 = new Set(keys.map(workOf));
    let file = new Blob([JSON.stringify({ miri: 1, notes: Object.fromEntries(Object.entries(notes).filter(([w]) => mine1.has(w))) }) + '\n']), rows = [];
    for (const [i, url] of keys.entries()) {
      const ko = await read('translation', url), e = await read('episode', url) || {};
      if (typeof ko === 'string' && ko) rows.push(JSON.stringify({ url, ko, ja: await read('original', url), prev: e.prev, next: e.next }) + '\n');
      if (rows.length > 49 || i === keys.length - 1) { file = new Blob([file, ...rows]); rows = []; say('모으는 중… ' + (i + 1) + '/' + keys.length); }
    }
    const a = el('a');
    a.href = URL.createObjectURL(file);
    a.download = '미리번역-' + (works.length === 1 ? names.get(works[0][0]).replace(/[\\/:*?"<>|\n]/g, ' ').trim().slice(0, 40) + '-' : '') + new Date().toLocaleDateString('en-CA') + '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
  };
  packBtn.className = 'ah-plain';
  // 지금 받는 편은 마저 끝내고 더 이어 가지 않게 합니다.
  const endBtn = el('button', '', '', () => { closing = closing ? '' : 'on'; render(); });
  panel.append(notice, navRow, label, row(less, count, more), parLabel, parRow, steadyRow, noteBtn, useBox, again, guide, packBtn, packBox, endBtn, power, el('small', 'ah-ver', '버전 1월 2일 20:45'));
  panel.hidden = true;
  ui.append(panel, pill);
  document.body.append(view, ui);

  const ready = () => !(oldOut || scouting || busy() || err || stale.has(live)) && finished();
  const failText = () => '번역 실패' + (censored() ? ': 구글 검열에 막힘' : (misses.get(live)?.why || '') + (tries < 3 || triedUrl !== live ? ' · 곧 재시도' : ''));
  const status = () => {
    if (!on) return '미리 번역 꺼짐';
    if (odd) return '⚠ 사이트 변경 확인';
    if (closing === 'done' && !busy()) { const n = picks ? picks.done : at >= 0 ? snaps.length - at : 0; return n ? n + '편 준비됨 · 멈춤' : '멈춤'; }
    const slow = busy() && Date.now() - stallAt < 8e3, held = running().length > 0 && running().every(j => j.hold);
    if (picks && !stopped) {
      if (picks.over && (picks.done || !err)) return picks.done + '편 준비됨';
      const p = $('#loading-progress-message').textContent.match(/^\d+/), many = running().length;
      const doing = err ? failText() : slow ? '응답 없어 키 변경' : held ? '한도 풀리길 대기' : many > 1 ? many + '편 번역 중' : busy() ? (p ? p[0] + '%' : '이번 편 번역 중') : '불러오는 중';
      return picks.done ? picks.done + '편 준비됨 · ' + doing : doing;
    }
    if (at >= 0) {
      const done = snaps.length - 1 - at + (ready() ? 1 : 0);
      const p = $('#loading-progress-message').textContent.match(/^\d+/);
      const many = running().length;
      const doing = err ? failText() : want ? '넘어가는 중…' : slow ? '응답 없어 키 변경' : held ? '한도 풀리길 대기' : many > 1 ? many + '편 번역 중' : oldOut || expecting || scouting ? '불러오는 중' :
        busy() ? (p ? p[0] + '%' : '번역 중') : noNext === 'last' ? '마지막' : noNext ? '확인 실패' : '';
      return done ? done + '편 준비됨' + (doing && ' · ' + doing) : '다음 편 ' + doing;
    }
    if (slow) return '응답 없어 키 변경';
    if (err) return failText();
    if (busy()) return held ? '한도 풀리길 대기' : '이번 편 번역 중';
    if (expecting) return '다음 편 찾는 중';
    if (noNext) return noNext === 'last' ? '다음 편 없음' : '다음 편 확인 실패';
    return stopped ? '번역 중지됨' : '미리 번역 대기';
  };
  const text = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  const render = () => {
    text(pill, status());
    showNote();
    if (!panel.hidden) showUse();
    text(parLabel, '동시에 번역할 편 수' + (cap < par ? ' (느려서 ' + cap + '편)' : ''));
    notice.hidden = !odd;
    text(notice, odd && changed + ' (' + odd + ')');
    less.disabled = depth < 2;
    more.disabled = depth > 100;
    text(endNext, want ? '불러오는 중…' : '다음 편');
    if (at >= 0) text(redoBtn, slot.value.trim() === snaps[at].url ? '이 편 다시 번역' : '번역 시작');
    text(power, on ? '미리 번역 끄기' : '미리 번역 켜기');
    text(endBtn, closing ? '미리 번역 이어서 하기' : '번역 중인 편까지만 하고 멈추기');
    endBtn.hidden = !on || !closing && !(busy() || running().length);
    navRow.hidden = at < 0;
    again.hidden = !on || !(err || noNext);
  };

  // ---------- 저장소 (콜로모의 IndexedDB) ----------
  const db = async (store, mode, run) => {
    const d = await new Promise((ok, no) => {
      const r = indexedDB.open('data');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    try {
      return await new Promise((ok, no) => {
        const r = run(d.transaction(store, mode).objectStore(store));
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
      });
    } finally { d.close(); }
  };
  // 폴더에 하나였던 52shuku 노트를, 이미 번역한 소설마다 한 번만 복사합니다. 예전 노트는 그대로 둡니다. 앱에서는 앱(core.js)이 합니다.
  const splitNotes = async () => {
    if (window.__miri || localStorage.getItem('ah-split') || !(await indexedDB.databases()).some(d => d.name === 'data')) return;
    const keys = await db('translation', 'readonly', s => s.getAllKeys());
    const n = load('ah-notes');
    for (const u of keys) {
      const m = /^https?:\/\/((?:www\.)?52shuku\.(?:net|vip)\/.+)\/([^/]+?)(?:_\d+)?\.html/.exec(u);
      if (m && n[m[1]]) n[m[1] + '/' + m[2]] ??= n[m[1]];
    }
    localStorage.setItem('ah-notes', JSON.stringify(n));
    localStorage.setItem('ah-split', '1');
    render();
  };
  // 콜로모는 번역이 중단되면 덜 된 번역도 완성본처럼 저장하므로, 우리가 중단시킨 편은 지웁니다.
  const purge = async url => {
    purging++;
    let hit = false;
    try {
      for (let n = 0; n < 10 && !hit; n++) {
        await new Promise(r => setTimeout(r, 150));
        if (await db('translation', 'readonly', s => s.get(url)) === undefined) continue;
        await db('translation', 'readwrite', s => s.delete(url));
        hit = true;
      }
    } finally { purging--; }
    // 지운 편을 이미 다시 열어 둔 상태라면 처음부터 번역하게 합니다.
    if (hit && at < 0 && cur() === url && !busy()) fire();
  };

  // ---------- 이동 ----------
  const remember = url => { try { localStorage.setItem('lastUrl', url); } catch {} };
  const clearFlags = () => { oldOut = null; expecting = want = stopped = false; err = noNext = ''; };
  const keep = () => { if (at >= 0) snaps[at].top = view.scrollTop - holder.offsetTop; };
  const hide = () => {
    keep();
    at = -1;
    home.after(options);
    view.hidden = true;
    document.documentElement.style.overflow = '';
  };
  const leave = (cutOff = busy()) => {
    if (on && cutOff && !hooked && /^https?:/.test(live)) purge(live);
    hide();
    snaps = [];
    ahead = [];
    scouting = liveJob = null;
    clearFlags();
  };
  const show = (i, top) => {
    keep();
    at = i;
    if (options.parentNode !== view) view.prepend(options);
    slot.value = snaps[i].url;
    want = false;
    holder.replaceChildren(snaps[i].page);
    view.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    view.scrollTop = holder.offsetTop + (top ?? snaps[i].top);
    remember(snaps[i].url);
    render();
  };
  const reveal = () => {
    hide();
    want = false;
    push(null, '', '/' + live);
    remember(live);
    slot.value = live;
    out().scrollLeft = 0;
    out().scrollIntoView({ behavior: 'instant' });
    render();
  };
  // 주소를 바꾼 뒤 콜로모가 그 주소를 읽어 처리하게 합니다.
  const fire = () => { navs++; movedAt = Date.now(); selfNav = true; try { dispatchEvent(new PopStateEvent('popstate')); } finally { selfNav = false; } };
  const go = url => { leave(); live = url; (url === cur() ? repl : push)(null, '', '/' + url); fire(); render(); };
  const retry = () => {
    if (noNext) { noNext = ''; render(); return; }
    misses.delete(live);
    if (redoing === live) stale.add(live);
    reload();
  };
  // 콜로모가 처리 중이던 편을 다시 불러오게 합니다.
  const reload = () => {
    err = '';
    if (at < 0) { fire(); return; }
    jump(live);
    render();
  };
  // 읽는 화면과 주소는 그대로 두고 콜로모만 다른 편으로 보냅니다.
  const jump = url => {
    if (at < 0) { repl(null, '', '/' + url); fire(); return; }
    const typed = slot.value;
    repl(null, '', '/' + url);
    fire();
    repl(null, '', '/' + snaps[at].url);
    remember(snaps[at].url);
    slot.value = typed;
  };
  // 이미 번역된 편을 지금 설정으로 다시 번역하게 합니다. 확인은 이미 받았으므로 콜로모의 확인창은 생략합니다.
  const force = url => {
    const typed = slot.value, ask = window.confirm;
    navs++;
    slot.value = url;
    window.confirm = () => true;
    btn.click();
    window.confirm = ask;
    if (at >= 0) slot.value = typed;
  };
  const more1 = () => picks ? !picks.over && !!pickAfter(ahead[ahead.length - 1] || live) : noNext !== 'last' && (depth > 100 || snaps.length - at + ahead.length < depth);
  const room = () => on && !closing && par > 1 && !want && running().length < cap && ahead.length < par * 3 && more1() && ![...jobs.values()].some(j => j.fail);
  // 다음 편들을 차례로 열어 번역 요청만 보내 두고, 받던 편으로 돌아옵니다.
  const scout = async () => {
    const t = scouting = {};
    const until = async ok => {
      for (const limit = Date.now() + 30e3; scouting === t && Date.now() < limit;) {
        if (ok()) return true;
        await new Promise(r => sleepers.push(r));
      }
      return false;
    };
    const after = async url => picks ? pickAfter(url) : (await db('episode', 'readonly', s => s.get(url)).catch(() => 0))?.next;
    let url = await after(ahead[ahead.length - 1] || live), moved = false;
    if (scouting !== t) return;
    while (url && room() && (moved || liveJob && !liveJob.end)) {
      const o = out(), h = hooked;
      scoutErr = '';
      scoutUrl = url;
      moved = true;
      jump(url);
      let ok = await until(() => hooked !== h || scoutErr || (out() !== o && !busy() && finished()));
      if (ok && hooked === h && !scoutErr && stale.has(url)) { force(url); ok = await until(() => hooked !== h || scoutErr); }
      if (scouting !== t) return;
      if (!ok || scoutErr) { scoutAt = Date.now() + 60e3; break; }
      ahead.push(url);
      url = await after(url);
      if (scouting !== t) return;
    }
    if (moved) {
      const o = out();
      scoutErr = '';
      scoutUrl = '';
      if (redoing === live) stale.add(live);
      jump(live);
      await until(() => out() !== o || scoutErr);
      if (scouting !== t) return;
      err = scoutErr;
      wasBusy = true;
    } else scoutAt = Date.now() + 2e3;
    scouting = null;
    render();
  };
  // 고른 편 중 다음 편으로 갑니다. 미리 요청을 보내 둔 편은 그대로 이어받습니다.
  const nextPick = () => {
    const url = pickAfter(live), rest = ahead[0] === url ? ahead.slice(1) : [];
    drop(live);
    if (!url || closing && ahead[0] !== url) { picks.over = true; render(); return; }
    picks.out = out();
    go(url);
    ahead = rest;
  };
  const goNext = () => {
    panel.hidden = true;
    if (at < 0) return;
    if (at < snaps.length - 1) { show(at + 1, 0); push(null, '', '/' + snaps[at].url); return; }
    if (err) retry();
    if (oldOut || scouting) { want = true; render(); } else reveal();
  };
  const goPrev = async () => {
    panel.hidden = true;
    if (at > 0) { show(at - 1); push(null, '', '/' + snaps[at].url); return; }
    if (at < 0) return;
    let url = live;
    for (let i = snaps.length + 1; i-- && url;) url = (await db('episode', 'readonly', s => s.get(url)))?.prev;
    if (url) go(url); else alert('이전 편을 찾지 못했습니다.');
  };
  // 읽는 편을 지금 설정으로 다시 번역합니다. 새 번역이 끝나기 전에는 기존 번역을 지우지 않습니다.
  const redo = () => {
    if (at < 0) return;
    const v = slot.value.trim(), url = snaps[at].url;
    if (v !== url) {
      if (/^https?:/.test(v)) { go(v); return; }
      const twice = busy();
      leave();
      btn.click();
      if (twice) btn.click();
      return;
    }
    const next = snaps.slice(at + 1).map(s => s.url);
    if (ready()) next.push(live);
    if (next.length && confirm('미리 번역한 다음 ' + next.length + '편도 새 설정으로 다시 번역할까요?\n\n확인: 같이 다시 번역 (요청을 더 씁니다)\n취소: 이 편만 다시 번역')) next.forEach(u => stale.add(u));
    stale.add(url);
    drop();
    go(url);
  };
  const toggle = () => {
    panel.hidden = true;
    if (on && at >= 0) go(snaps[at].url);
    on = !on;
    picks = null;
    if (!on) drop();
    if (on) noNext = '';
    guard();
    render();
  };

  // 지금 화면을 읽기용으로 떠 둡니다. 콜로모가 원래 요소를 버리면 그때 진짜 요소로 바꿔 끼웁니다.
  const mount = () => {
    const o = out(), behind = at >= 0, url = behind ? live : cur(), y = o.getBoundingClientRect().top, x = o.scrollLeft;
    const page = el('div'), copy = o.cloneNode(true);
    page.append(copy);
    snaps.push({ url, page, top: 0 });
    oldOut = o;
    wasBusy = true;
    if (behind) return;
    show(snaps.length - 1, 0);
    if (restore?.url === url) view.scrollTop = holder.offsetTop + restore.top;
    else view.scrollTop += copy.getBoundingClientRect().top - y;
    restore = null;
    copy.scrollLeft = x;
  };
  const swap = () => {
    if (!oldOut || oldOut.isConnected) return;
    const s = snaps[snaps.length - 1], copy = s && s.page.firstChild;
    if (copy) {
      const x = copy.scrollLeft, y = view.scrollTop;
      copy.replaceWith(oldOut);
      oldOut.scrollLeft = x;
      if (at === snaps.length - 1) view.scrollTop = y;
    }
    oldOut = null;
  };

  history.pushState = function (s, t, u) {
    if (expecting) {
      const typed = at < 0 ? '' : slot.value;
      clearFlags();
      odd = '';
      mount();
      drop(live);
      navs++;
      liveJob = null;
      live = String(u).slice(1);
      ahead = ahead[0] === live ? ahead.slice(1) : [];
      repl(s, t, u);
      // 콜로모가 새 주소를 읽은 다음, 주소창은 읽고 있는 편으로 되돌립니다.
      setTimeout(() => {
        if (at < 0) return;
        repl(null, '', '/' + snaps[at].url);
        remember(snaps[at].url);
        slot.value = typed || snaps[at].url;
        render();
      }, 0);
      return;
    }
    navs++;
    picks = null;
    leave();
    live = String(u).slice(1);
    return push(s, t, u);
  };

  addEventListener('popstate', e => {
    if (selfNav) return;
    navs++;
    picks = null;
    // 콜로모의 처리가 먼저 실행되므로, 번역 중이었는지는 직전 확인값으로 판단합니다.
    const u = cur(), cutOff = wasBusy;
    hide();
    const s = snaps.find(s => s.url === u);
    leave(cutOff);
    restore = s ? { url: u, top: s.top } : null;
    live = u;
  }, true);

  document.addEventListener('click', e => {
    // 주소가 아닌 글을 번역할 때는 다음 편이 없으므로 쉽니다.
    if (e.target === btn && !busy() && !scouting) live = /^https?:/.test(slot.value.trim()) ? (live || cur()) : '';
    if (!e.isTrusted) return;
    if (e.target === btn && !busy()) { navs++; drop(live); }
    const b = e.target.closest?.('button,a');
    if (!b) return;
    if (b === btn && busy()) stopped = true;
    if (b === nextBtn || b.hasAttribute('href')) expecting = false;
    if (b === prevBtn && at < 0 && snaps.length) {
      e.stopImmediatePropagation();
      e.preventDefault();
      show(snaps.length - 1);
      push(null, '', '/' + snaps[at].url);
    }
  }, true);

  addEventListener('keyup', e => {
    if (at < 0 || e.target !== document.body || !/^Arrow(Left|Right)$/.test(e.key)) return;
    e.stopImmediatePropagation();
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) return;
    e.key === 'ArrowLeft' ? goPrev() : goNext();
  }, true);

  new MutationObserver(list => {
    for (const m of list) for (const n of m.addedNodes) {
      const t = n.textContent || '';
      if (scouting) { scoutErr = t || 'error'; n.remove(); continue; }
      if (expecting) {
        expecting = false;
        const last = t.includes('다음 편을 찾지 못했습니다');
        noNext = last ? 'last' : 'error';
        failedAt = Date.now();
        if (last) n.remove();
      } else err = t || 'error';
      render();
    }
  }).observe($('#alerts'), { childList: true });

  // 번역 요청을 대신 보내고 받은 내용을 콜로모에 건네줍니다. 구글·OpenAI로 가는 요청만 다루며, 키와 내용은 다른 곳으로 보내지 않습니다.
  // 오래 응답하지 않으면 연결 실패로 처리합니다. 콜로모는 이때 번역된 줄을 유지한 채 다음 키로 넘어갑니다.
  // 다른 편으로 옮기는 순간부터 다음 번역 요청이 나갈 때까지 콜로모가 저장하려는 번역은 덜 된 것이므로 막습니다.
  let cutting = false;
  const rawPut = IDBObjectStore.prototype.put;
  // 옮긴 직후에는 내용도 확인합니다. 원문의 마지막 줄이 비어 있는 번역은 도중에 끊긴 것입니다.
  const rawGet = IDBObjectStore.prototype.get, sources = new Map();
  const torn = (v, k) => {
    const a = sources.get(k)?.trim().split('\n'), b = typeof v === 'string' ? v.split('\n') : [];
    return on && !stopped && Date.now() - movedAt < 5e3 && !!a && a.length === b.length && !b[b.length - 1].trim();
  };
  const note = (k, v) => { if (typeof v === 'string') { sources.delete(k); sources.set(k, v); if (sources.size > 8) sources.delete(sources.keys().next().value); } };
  IDBObjectStore.prototype.get = function (k) {
    const r = rawGet.call(this, k);
    if (this.name === 'original') r.addEventListener('success', () => note(k, r.result));
    return r;
  };
  IDBObjectStore.prototype.put = function (v, k) {
    if (this.name === 'original') note(k, v);
    const no = this.name === 'translation' && (cutting || torn(v, k));
    if (this.name === 'translation' && !no) unsaved.delete(k);
    return no ? this.get(k) : rawPut.call(this, v, k);
  };
  const rawFetch = window.fetch;
  // 키는 기록에 남기 쉬운 주소 대신 머리글에 담아 보냅니다. 머리글에 담을 수 없는 글자가 섞인 키와 다른 서비스는 그대로 둡니다.
  const mail = (u, o, key) => key && /^https:\/\/generativelanguage\.googleapis\.com\//.test(u) && /^[\x21-\x7e]+$/.test(key)
    ? rawFetch(u.replace(/([?&])key=[^&]*(&|$)/, (_, a, b) => b ? a : '').replace(/[?&]$/, ''), { ...o, headers: { ...o.headers, 'x-goog-api-key': key } })
    : rawFetch(key ? u.replace(/([?&]key=)[^&]*/, (_, p) => p + encodeURIComponent(key)) : u, o);
  const start = (u, o) => {
    const j = { url: scoutUrl || live, parts: [], wake: [], end: false, fail: false, served: -1, key: '', at: Date.now(), lag: 0 };
    const asked = decodeURIComponent(u.match(/[?&]key=([^&]*)/)?.[1] || ''), model = u.match(/models\/([^:?]+)/)?.[1] || '', tried = new Set();
    j.n = paras(o.body).length;
    j.model = model;
    const why = asked && whyOf(j.url, j.n);
    const sent = n => { tallyWhy(why, n); (n > 0 ? tally : untally)(j.key, model); j.out = n > 0; if (n < 0) tallyLost('no'); if (n < 0 && why === 'ep') asks.delete(j.url); };
    let c, timer, kill, stall, dead = false, waits = 0;
    // 실제로 재 보니 첫 응답이 205초, 중간 멈춤이 179초 걸리고도 정상으로 끝난 요청이 있어 5분까지 기다립니다.
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { stallAt = Date.now(); if (asked) rest(j.key, model, 180e3); kill(new TypeError('Failed to fetch')); c.abort(); }, 300e3);
    };
    const finish = e => { clearTimeout(timer); j.end = true; j.error = e; j.fail = !!e; if (!e && j.lag < 20e3) cap = Math.min(par, cap + 1); j.wake.splice(0).forEach(f => f()); };
    // 받는 중이거나 다 받고도 쓰지 않은 요청을 버리면 낭비로 셉니다.
    j.open = () => !!j.out && !dead && (!j.end || !j.fail && j.served === -1);
    j.cut = () => { if (j.open()) tallyLost('stop'); dead = true; c?.abort(); };
    // 콜로모는 늘 목록의 앞 키부터 고르므로, 다른 편이 쓰지 않는 키 중 오늘 가장 적게 쓴 것으로 바꿉니다.
    // 쓸 수 있는 키가 없으면 콜로모가 고른 키를 그대로 씁니다.
    const choose = () => {
      const used = running().filter(x => x !== j).map(x => x.key);
      const good = evenly((asked ? [...new Set([...keyList(), asked])] : []).filter(k => !tried.has(k) && usable(k, model)), model);
      return good.find(k => !used.includes(k)) || good[0] || asked;
    };
    const pump = async rd => {
      // 끝난 까닭만 봅니다. 글이 하나도 없이 끝났으면 막힌 것으로 셉니다.
      const dec = new TextDecoder();
      let tail = '', said = false, end = '';
      const peek = v => {
        tail = (tail + dec.decode(v, { stream: true })).slice(-4000);
        said ||= /"text"\s*:\s*"[^"]/.test(tail);
        end = tail.match(/"(?:finishReason|blockReason)"\s*:\s*"(\w+)"/)?.[1] || end;
      };
      try {
        for (;;) {
          const r = await Promise.race([rd.read(), stall]);
          if (r.done) break;
          if (asked) peek(r.value);
          arm();
          j.lag = Math.max(j.lag, Date.now() - j.at);
          j.at = Date.now();
          j.parts.push(r.value);
          j.wake.splice(0).forEach(f => f());
        }
        if (asked) { if (/^(?:STOP|MAX_TOKENS)$/.test(end) && said) { Object.assign(missOf(j.url), { row: 0, by: {} }); if (asks.has(j.url)) asks.get(j.url).ok = true; percent(j); if (j.n && !j.got) { tallyLost('cut'); j.out = false; } } else { const busy = /RESOURCE|INTERNAL|UNAVAILABLE|DEADLINE/.test(end); tallyLost(busy ? 'cut' : 'block'); j.out = false; missed(j.url, model, busy ? 'busy' : 'block'); } }
        finish();
      } catch (e) { if (asked && !dead) { tallyLost('cut'); j.out = false; } finish(e); }
    };
    // 쓸 수 있는 키가 하나도 없고 분당 한도에 걸린 키가 있으면, 가장 먼저 풀리는 때까지 보내지 않고 기다립니다.
    const settle = async () => {
      if (!asked) return false;
      const keys = [...new Set([...keyList(), asked])], until = k => cooling.get(model + k) || 0;
      if (waits > 2 || keys.some(k => !tried.has(k) && usable(k, model))) return false;
      const t = Math.min(...keys.map(until).filter(t => t > Date.now()));
      if (t === Infinity) return false;
      waits++;
      clearTimeout(timer);
      j.key = '';
      j.hold = true;
      while (Date.now() < t && !dead) await new Promise(r => sleepers.push(r));
      j.hold = false;
      if (dead) throw new DOMException('Aborted', 'AbortError');
      for (const k of keys) if (until(k) && until(k) <= Date.now()) tried.delete(k);
      return true;
    };
    j.head = (async () => {
      for (;;) {
        try { await settle(); } catch (e) { finish(e); throw e; }
        const key = j.key = choose();
        c = new AbortController();
        j.at = Date.now();
        stall = new Promise((_, no) => { kill = no; });
        stall.catch(() => {});
        arm();
        if (asked) { sent(1); const m = missOf(j.url); if (m.all) m.all++; }
        try {
          const r = await Promise.race([mail(u, { ...o, signal: c.signal }, key), stall]);
          if (r.ok && r.body) { pump(r.body.getReader()); return { status: r.status, headers: r.headers }; }
          const body = await Promise.race([r.text(), stall]);
          if (asked) sent(-1);
          if (r.status > 499) { slower(); if (asked) missed(j.url, model, 'busy', ' (구글 서버 오류 ' + r.status + ')'); }
          const broken = asked && refuse(key, model, r.status, body);
          tried.add(key);
          // 잘못됐거나 정지된 키는 콜로모가 번역 전체를 멈추므로, 알리지 않고 남은 키로 계속합니다.
          if (broken && choose() !== asked) continue;
          // 바꿔 쓴 키의 한도 초과를 알리면 콜로모가 엉뚱한 키를 기록하므로 다른 키로 계속합니다.
          // 서버 오류는 콜로모가 그 편에서만 기억하므로 그대로 알립니다. 한 번 알릴 때마다 요청은 하나만 나갑니다.
          if (key !== asked && r.status < 500 && !broken) continue;
          // 분당 한도는 잠깐이면 풀리므로 콜로모에 실패로 알리지 않고, 다른 키로 보내거나 기다립니다.
          if (waits < 3 && cooling.get(model + key) > Date.now()) continue;
          finish(new Error(r.status));
          return { status: r.status, body };
        } catch (e) {
          // 연결이 안 되면 콜로모는 쉬지 않고 모든 키로 다시 보내므로, 과부하와 똑같이 셉니다.
          if (asked && !dead) { const late = Date.now() - j.at > 290e3; if (!late) sent(-1); else { tallyLost('cut'); j.out = false; } missed(j.url, model, 'busy', late ? ' (구글 응답 없음)' : ' (구글에 연결되지 않음)'); }
          finish(e);
          throw e;
        }
      }
    })();
    j.head.catch(() => {});
    return j;
  };
  window.fetch = async (u, o) => {
    if (!on || !/^https:\/\/(?:(?:generativelanguage|aiplatform)\.googleapis|api\.openai)\.com\//.test(u)) return rawFetch(u, o);
    const id = u.replace(/([?&]key=)[^&]*/, '') + o.body, run = navs, signal = o.signal;
    // 이미 끊긴 번역이 늦게 보내는 요청은 내보내지 않습니다. 같은 편을 새로 시작한 번역까지 끊기 때문입니다.
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    cutting = false;
    let j = jobs.get(id);
    const key = decodeURIComponent(u.match(/[?&]key=([^&]*)/)?.[1] || ''), model = u.match(/models\/([^:?]+)/)?.[1] || '';
    if (key && (!j || j.served === run)) {
      // 모든 키가 오늘 한도를 다 썼으면 물어볼 것도 없습니다.
      const none = [...new Set([...keyList(), key])].every(k => usage().full[mark(k) + model]), kind = none ? 'full' : spent(scoutUrl || live, model);
      if (kind === 'full') drained = true;
      if (kind) { hooked++; return answer(kind); }
      // 빠진 줄이 ◇◇◇ 같은 기호뿐이면 번역할 것이 없으므로, 구글에 묻지 않고 원문 그대로 채웁니다.
      const left = paras(o.body), was = asks.get(scoutUrl || live);
      if (was && left.length && left.length < was.n && left.every(p => !/[\p{L}\p{N}]/u.test(p[2].replace(/<[^>]*>|&#?\w+;/g, '')))) {
        hooked++;
        return new Response('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: left.map(p => p[0]).join('\n') + '\n' }] }, finishReason: 'STOP' }] }) + '\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
      }
    }
    // 받는 도중에 노트를 고쳐도 이미 보낸 요청은 그대로 씁니다. 다시 번역을 누르면 새 노트로 보냅니다.
    if (!j || j.served === run) { j = start(u, { ...o, body: withNote(o.body, scoutUrl || live) }); jobs.set(id, j); }
    hooked++;
    if (!scoutUrl) liveJob = j;
    const forget = () => { if (jobs.get(id) === j) jobs.delete(id); };
    // 사용자가 중지했거나 콜로모가 시간 초과로 끊은 것이면 요청도 끊습니다.
    // 다른 편으로 옮겨간 것이면 조용히 멈춰서, 덜 된 번역이 완성본으로 저장되지 않게 합니다.
    const gone = new Promise((_, no) => {
      const quit = () => { cutting = on && !stopped; setTimeout(() => {
        if (navs !== run) return;
        j.cut();
        forget();
        no(new DOMException('Aborted', 'AbortError'));
      }, 30); };
      if (signal?.aborted) quit(); else signal?.addEventListener('abort', quit);
    });
    gone.catch(() => {});
    const hold = p => Promise.race([p, gone]).then(v => signal?.aborted ? gone : v, e => { if (signal?.aborted) return gone; throw e; });
    let r, i = 0;
    try { r = await hold(j.head); } catch (e) { forget(); throw e; }
    if (r.body !== undefined) { forget(); return new Response(r.body, { status: r.status }); }
    return new Response(new ReadableStream({
      async pull(q) {
        try {
          while (i >= j.parts.length && !j.end) await hold(new Promise(f => j.wake.push(f)));
          await hold();
          if (i < j.parts.length) { q.enqueue(j.parts[i++]); return; }
          if (j.served === -1 && j.out && !j.fail) { unsaved.set(j.url, (unsaved.get(j.url) || 0) + 1); keptAt.set(j.url, Date.now()); }
          j.served = run;
          j.fail = false;
          if (j.error) q.error(j.error); else q.close();
        } catch (e) { q.error(e); }
      }
    }), { status: r.status, headers: r.headers });
  };

  // 번역 중에만 화면이 꺼지지 않게 합니다.
  const wake = async need => {
    if (locking || !navigator.wakeLock) return;
    if (need && !lock && document.visibilityState === 'visible') {
      locking = true;
      try { const l = await navigator.wakeLock.request('screen'); lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); } catch {}
      locking = false;
    } else if (!need && lock) { lock.release(); lock = null; }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && on && !busy() && /인터넷 연결/.test(err) && retried !== live) {
      retried = live;
      retry();
    }
  });

  // 번역 중에 새로고침하거나 닫으면 그 편의 진행분이 사라지므로 먼저 묻습니다.
  addEventListener('beforeunload', e => {
    if (!on || !(busy() || running().length)) return;
    e.preventDefault();
    e.returnValue = '';
  });
  // 당겨서 새로고침을 막고, 저장된 번역이 자동 정리 대상이 되지 않게 요청합니다.
  const guard = () => { document.documentElement.style.overscrollBehaviorY = on ? 'contain' : ''; };
  guard();
  navigator.storage?.persist?.().catch(() => {});

  // 설정을 입력하는 동안에는 쓰다 만 내용으로 다음 편을 번역하지 않게 기다립니다.
  const typing = () => { typedAt = Date.now(); };
  options.addEventListener('focusin', typing);
  options.addEventListener('input', typing);
  const editing = () => !!document.activeElement?.matches('details :is(input,textarea)') && Date.now() - typedAt < 30e3;
  const finished = () => !navBox.classList.contains('hidden') && !!out().querySelector(':scope > .translation');
  // 주요 기능이 예상과 다르게 움직이면 사이트가 바뀐 것으로 보고 알립니다.
  const inspect = b => {
    if (expecting) { if (Date.now() - askedAt > 45e3) { expecting = false; stopped = true; odd = '다음 편 버튼이 반응하지 않음'; } return; }
    // 요청이 나가기 직전에도 잠깐 이렇게 보이므로, 10초 넘게 이어질 때만 알립니다.
    if (!b || hooked || out() === firstOut || out().querySelectorAll('.translation').length < 4) blindAt = 0;
    else if (Date.now() - (blindAt ||= Date.now()) > 10e3) odd = '번역 요청을 확인할 수 없음';
    // 번역이 끝났는데 결과나 이동 버튼을 찾지 못하는 상태가 이어지는 경우
    if (b || err || stopped || oldOut || purging || !hooked || !/^https?:/.test(live) || finished()) emptyAt = 0;
    else if (Date.now() - (emptyAt ||= Date.now()) > 20e3) odd = '번역 결과를 찾을 수 없음';
  };
  const tick = () => {
    const b = busy();
    if (b && !wasBusy) { err = ''; stopped = false; }
    wasBusy = b;
    swap();
    // 45초 동안 아무것도 오지 않는 요청이 있으면 서버가 느린 것으로 봅니다.
    if (running().some(j => !j.hold && Date.now() - j.at > 45e3)) slower();
    if (scouting) { wake(on); render(); return; }
    inspect(b);
    // 다음 편 주소를 못 가져온 경우는 번역 요청을 쓰지 않으므로 1분 뒤 다시 확인합니다.
    if (noNext === 'error' && Date.now() - failedAt > 60e3) noNext = '';
    // 오래전에 읽은 화면은 메모리에서 비웁니다. 번역은 콜로모 저장소에 남아 있습니다.
    while (at > 10) { snaps.shift(); at--; }
    if (!err) errAt = 0;
    else if (on && !b && !stopped && !oldOut) {
      if (triedUrl !== live) { triedUrl = live; tries = 0; }
      errAt ||= Date.now();
      if (censored() || tries > 2) wasted(live, censored() ? 'block' : 'cut');
      if (!censored() && tries < 3 && Date.now() - errAt > [10e3, 30e3, 90e3][tries]) { tries++; errAt = 0; retry(); render(); return; }
      // 고른 편 중 하나만 안 되면 건너뜁니다. 구글이 응답하지 않거나 한도가 끝났으면 나머지도 안 되므로 멈춥니다.
      if (picks && !picks.over && (censored() || tries > 2 && !drained && !misses.get(live)?.row && picks.bad < 1)) {
        if (!censored()) picks.bad++;
        picks.lost.push(live);
        nextPick();
        return;
      }
    }
    if (redoing && !b && !err && redoing === live) redoing = '';
    if (want && !oldOut) reveal();
    // 본문을 가져오는 중에 이동하면 콜로모의 늦은 응답이 화면을 비울 수 있어, 비었으면 다시 불러옵니다.
    if (!b && !oldOut && !err && !stopped && !purging && /^https?:/.test(live) && !navBox.classList.contains('hidden') &&
      !out().textContent.trim() && Date.now() - healedAt > 2e3) {
      healedAt = Date.now();
      reload();
      render();
      return;
    }
    if (stale.has(live) && !b && !oldOut && !err && !purging && finished()) {
      stale.delete(live);
      redoing = live;
      force(live);
      wasBusy = true;
      render();
      return;
    }
    if (picks && !picks.over && on && !b && !oldOut && !err && !stopped && !purging && out() !== picks.out && finished()) {
      picks.done++;
      picks.bad = 0;
      nextPick();
      return;
    }
    // 이미 요청을 보낸 편까지 모두 저장했으면 멈춥니다.
    if (closing === 'on' && !b && !oldOut && !expecting && !purging && !running().length && (picks ? picks.over : !err && !stale.has(live) && !ahead.length && finished())) { closing = 'done'; render(); return; }
    if (on && !picks && (!closing || ahead.length) && (at < 0 || depth > 100 || snaps.length - at < depth) && !oldOut && !b && !expecting && !err && !noNext && !stopped && !purging && /^https?:/.test(live) && finished() && !editing()) {
      expecting = true;
      askedAt = Date.now();
      nextBtn.click();
    }
    if ((at >= 0 || picks || solo) && b && !oldOut && !expecting && !err && !purging && Date.now() > scoutAt && liveJob && !liveJob.end && !editing() && room()) scout();
    wake(on && (b || running().length > 0));
    render();
  };
  // 화면을 오래 건드리지 않거나 탭이 뒤로 가면 브라우저가 페이지의 타이머를 1분에 한 번까지 늦춥니다.
  // 워커의 타이머는 덜 늦춰지므로 워커가 깨워 주게 하고, 워커를 쓸 수 없으면 보통 타이머를 씁니다.
  // 할 일이 없으면 워커를 멈추고 1초에 한 번만 살핍니다. 번역이 시작되면 바로 원래대로 돌아옵니다.
  let tickAt = 0, lastWork = Date.now(), pace = -1, alarm = null;
  const active = () => busy() || running().length > 0 || scouting || purging || expecting || want || sleepers.length > 0 || on && (!!err || noNext === 'error');
  const setPace = ms => { if (pace !== ms) { pace = ms; alarm?.postMessage(ms); } };
  const beat = () => {
    const now = Date.now();
    if (active()) lastWork = now;
    const idle = now - lastWork > 10e3;
    setPace(idle ? 0 : sleepers.length ? 100 : 300);
    sleepers.splice(0).forEach(f => f());
    if (now - tickAt < (idle ? 950 : 290)) return;
    tickAt = now;
    try { tick(); } catch (e) { odd = e.message; text(pill, status()); }
  };
  try { alarm = new Worker(URL.createObjectURL(new Blob(['let t;onmessage=e=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data)}']))); alarm.onmessage = beat; } catch {}
  let loopAt = 0;
  const loop = () => { clearTimeout(loopAt); beat(); loopAt = setTimeout(loop, pace ? 300 : 1000); };
  const kick = () => { lastWork = Date.now(); loop(); };
  document.addEventListener('click', kick, true);
  loop();
  db('episode', 'readonly', s => s.count()).catch(() => { odd = '저장소를 열 수 없음'; });

  window.__ahead = {
    open: () => { panel.hidden = false; fillPar(); render(); },
    // 안드로이드 앱이 페이지를 새로 열지 않고 번역을 시작합니다. 0편이면 미리 번역 없이 열기만 합니다.
    go: (url, many, side, follow) => {
      reset(many > 0, side);
      trail = on && !!follow;
      if (on) setDepth(many);
      solo = on;
      go(url);
    },
    // 앱에서 읽는 사람이 다른 편으로 옮기면, 받던 번역은 그대로 두고 미리 번역할 범위만 따라 옮깁니다.
    // here: 이미 그 편, moved: 옮김, wait: 그 편을 받는 중이라 조금 뒤에 다시, go: 그 편에서 새로 시작해야 함
    trail: () => trail,
    failed: () => err ? live : '',
    follow: (url, many) => {
      if (!on || !trail || closing === 'done') return 'go';
      closing = '';
      if (many !== depth) setDepth(many);
      if (at >= 0 ? snaps[at].url === url : live === url) return 'here';
      const i = snaps.findIndex(s => s.url === url);
      if (i >= 0 && (at >= 0 || i < snaps.length)) { show(i, 0); push(null, '', '/' + url); return 'moved'; }
      if (url !== live) return ahead.includes(url) && !err && busy() ? 'wait' : 'go';
      if (oldOut || scouting) { want = true; render(); } else reveal();
      return 'moved';
    },
    // 받는 중인 편의 번역된 문단을 [문단 번호, 글]로 돌려줍니다. 끝나기 전에 읽을 수 있게 하는 것입니다.
    peek: url => {
      const got = new Map();
      for (const j of jobs.values()) {
        if (j.url !== url) continue;
        const dec = new TextDecoder();
        let raw = '', text = '';
        for (const p of j.parts) raw += dec.decode(p, { stream: true });
        for (const l of raw.split('\n')) if (l.startsWith('data:')) try { for (const p of JSON.parse(l.slice(5)).candidates?.[0]?.content?.parts || []) if (!p.thought) text += p.text || ''; } catch {}
        for (const m of text.matchAll(/<p id="([A-Za-z]+)">([^]*?)<\/p>/g)) got.set([...m[1]].reduce((n, c) => (n + 1) * 52 + c.charCodeAt() - (c < 'a' ? 65 : 71), -1), m[2]);
      }
      return [...got].sort((a, b) => a[0] - b[0]);
    },
    // 고른 편만 번역합니다. redo는 그중 이미 번역되어 있어 새로 번역할 편입니다.
    list: (urls, redo, side) => {
      reset(true, side);
      picks = { list: [...new Set(urls)], done: 0, lost: [], bad: 0, out: out() };
      redo.forEach(u => stale.add(u));
      go(picks.list[0]);
    },
    picks: () => picks && { total: picks.list.length, done: picks.done, lost: picks.lost, run: picks.over || err ? [] : [...new Set([live, ...running().map(j => j.url)])], todo: picks.over ? [] : picks.list.slice(picks.list.indexOf(live)) },
    // 새 편은 더 시작하지 않고, 이미 요청을 보낸 편까지만 끝내고 멈춥니다. false를 주면 취소하고 계속합니다.
    finish: yes => { if (!on) return; if (yes === false) closing = ''; else if (closing !== 'done') closing = 'on'; render(); },
    spent: spentToday,
    // 응답이 느려도 동시에 보내는 수를 줄이지 않을지. 번역 중에 바꿔도 바로 적용됩니다.
    steady: v => setSteady(v),
    // 지금 받는 편들과 진행률, 고른 수만큼 동시에 받지 못하는 까닭을 알려 줍니다.
    // 이름 검사. 지금 연 소설과 상관없이 주소로 작품을 정합니다.
    check: url => checking ? (checking === workOf(url) ? 'ok' : 'busy') : !workOf(url) ? 'none' : (check(url), 'ok'),
    names: url => named(workOf(url)) || { say: '', list: [], busy: false },
    put: putIn,
    naming: () => checking ? { work: checking, say: load('ah-named')[checking]?.say || '' } : null,
    namedOf: work => named(work)?.say || '',
    side: () => {
      const urls = [...new Set([live, ...ahead, ...running().map(j => j.url)])].filter(u => /^https?:/.test(u)), list = [];
      for (const url of urls) {
        const j = [...jobs.values()].filter(j => j.url === url).pop();
        if (!j) { if (url === live && on && (busy() || oldOut || scouting) && !finished()) list.push({ url, s: 'open' }); continue; }
        list.push({ url, s: j.fail ? 'fail' : j.end ? 'got' : j.hold ? 'hold' : j.parts.length ? 'run' : 'ask', pct: percent(j) });
      }
      const n = running().length, r = list.filter(x => x.s !== 'got').length;
      const why = !on || closing === 'done' || !r || n >= par ? '' : closing ? '' : err ? failText() : running().some(j => j.hold) ? '분당 한도가 풀리기를 기다립니다' : list.some(x => x.s === 'fail') ? '막힌 화를 먼저 다시 시도합니다'
        : n >= cap && cap < par ? '구글 응답이 느려 잠시 ' + cap + '화로 줄였습니다' : !more1() ? '더 시작할 화가 없습니다' : ahead.length >= par * 3 ? '받아 둔 화부터 저장합니다' : scoutAt - Date.now() > 5e3 ? '다음 화를 열지 못해 곧 다시 합니다' : '다음 화를 여는 중입니다';
      return { par, n, steady, closing, first: solo && at < 0 && !picks && list.some(x => x.url === live && x.s !== 'open'), list, why };
    },
    // 받던 번역을 버리고 멈춥니다. navs를 먼저 올려야 덜 된 번역이 완성본으로 저장되지 않습니다.
    stop: () => {
      if (busy()) wasted(live, 'stop');
      navs++;
      if (busy()) btn.click();
      reset(false);
      ahead = [];
      scouting = liveJob = null;
      scoutUrl = '';
      stopped = true;
      render();
    }
  };
  // 그 편의 문단 중 몇 %를 받았는지 셉니다. 새로 온 조각만 읽습니다.
  const percent = j => {
    if (!j.n) return 0;
    j.dec ||= new TextDecoder();
    for (j.read ||= 0; j.read < j.parts.length; j.read++) {
      const t = (j.tail || '') + j.dec.decode(j.parts[j.read], { stream: true }), m = [...t.matchAll(/(?:<|\\u003c)p id=/g)], last = m[m.length - 1];
      j.got = (j.got || 0) + m.length;
      j.tail = t.slice(Math.max(last ? last.index + last[0].length : 0, t.length - 12));
    }
    const all = Math.max(j.n, asks.get(j.url)?.n || 0);
    return j.end && !j.fail ? 100 : Math.min(99, Math.round((all - j.n + (j.got || 0)) / all * 100));
  };
  const reset = (run, side) => {
    drop();
    setTimeout(kick, 0);
    stale.clear();
    misses.clear();
    picks = null;
    drained = trail = solo = false;
    closing = '';
    redoing = odd = triedUrl = scoutUrl = '';
    tries = errAt = scoutAt = 0;
    on = run;
    guard();
    if (on) { fillPar(); par = cap = Math.min(Math.max(1, side || 1), Math.max(1, keyList().length)); }
  };
  render();
  splitNotes().catch(() => {});
})();

//sig:xo3lxc4ziT+1DKeICHs0TsTKbs7WC0ELtMMvX4heNMq7Joc6LMp99vE1YTgbi58iSAVns3OpO0RX6uuBF/A0FQ==