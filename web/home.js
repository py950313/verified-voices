// Home page: hero with a self-playing demo card, live on-chain numbers, features and FAQ.
// All strings here are ours (i18n.js); nothing a task creator wrote is shown on this page.
import { HOME, FAQ, FAQ_IDS } from './i18n.js';
import { applyStrings, homeStrings, isCalm, onCalm, copyText } from './chrome.js';

// Country names in the visitor's language: the chain stores ISO 3166 alpha-3, Intl wants alpha-2.
const A2 = { CHN: 'CN', IDN: 'ID', NGA: 'NG', IND: 'IN', TWN: 'TW', USA: 'US' };
const DEMO = [['CHN', 86, 12], ['IDN', 64, 9], ['NGA', 36, 5]];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Draws the home page into `app`. `evidence` resolves to /api/evidence (or null), `txUrl` turns a
 * hash into a link. `focus` is 'answer', a FAQ id, or nothing. Returns a function that stops timers
 * and observers when the visitor leaves the page.
 */
export function mountHome(app, { lang, network, evidence, txUrl, focus }) {
  const root = document.getElementById('tpl-home').content.firstElementChild.cloneNode(true);
  app.replaceChildren(root);
  const $ = (id) => root.querySelector('#' + id);
  const t = homeStrings(lang);
  const cname = (a3) => { try { return new Intl.DisplayNames([lang], { type: 'region' }).of(A2[a3]) || a3; } catch { return a3; } };
  const cleanups = [];

  // The contract strip names the network; the strings default to testnet.
  if (network === 'mainnet') root.querySelectorAll('[data-i="s3"], [data-i="asof"]').forEach((el) => { el.dataset.i += '_main'; });
  applyStrings(root, lang);
  $('idsub').textContent = `${t.kycadv} · ${cname('IDN')}`;
  $('rows').innerHTML = DEMO.map(([c, w, n]) => `<div class="row"><span>${esc(cname(c))}</span><div class="t"><b data-w="${w}"></b></div><em>${n}</em></div>`).join('')
    + `<div class="row"><span>${esc(t.other)}</span><div class="t"><b data-w="40"></b></div><em>5</em></div>`;
  $('flags').innerHTML = ['CHN', 'IDN', 'NGA', 'IND'].map((c) => `<span>${esc(cname(c))}</span>`).join('') + '<span>…</span>';
  const F = FAQ[lang] || FAQ.en;
  $('faqlist').lang = FAQ[lang] ? lang : 'en';
  $('faqlist').innerHTML = FAQ_IDS.map((k) => `<details id="faq-${k}"><summary>${F[k][0]}<span class="pm" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 5v14M5 12h14"/></svg></span></summary><div class="a">${F[k][1]}</div></details>`).join('');

  // ---- stage: one 600-wide composition scaled as a piece; stacked on phones ----
  const box = $('stagebox'), stage = $('stage'), phone = matchMedia('(max-width: 640px)');
  function fit() {
    if (phone.matches) { stage.style.removeProperty('--s'); stage.style.left = stage.style.right = ''; return; }
    const W = +getComputedStyle(box).getPropertyValue('--W') || 600, s = Math.min(1, box.clientWidth / W);
    stage.style.setProperty('--s', s);
    const rtl = document.documentElement.dir === 'rtl';
    stage.style.left = rtl ? 'auto' : '0'; stage.style.right = rtl ? '0' : 'auto'; stage.style.transformOrigin = rtl ? 'top right' : 'top left';
  }
  const ro = new ResizeObserver(fit);
  ro.observe(box);
  cleanups.push(() => ro.disconnect());

  // ---- demo: plays once, then rests on the finished scene; the visitor takes over any time ----
  let timers = [], shown = null;
  const at = (ms, f) => timers.push(setTimeout(f, ms));
  const opts = [...root.querySelectorAll('.stage .opt')];
  const place = (el) => {
    const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect(), k = s.width / stage.offsetWidth, c = $('cursor');
    c.style.left = (r.left - s.left + r.width * .7) / k + 'px'; c.style.top = (r.top - s.top + r.height * .55) / k + 'px';
  };
  const bars = (on) => root.querySelectorAll('.chart .row .t b').forEach((b, i) => setTimeout(() => (b.style.width = on ? b.dataset.w + '%' : '0'), on && !isCalm() ? i * 140 : 0));
  function finished() {
    timers.forEach(clearTimeout); timers = [];
    $('q').textContent = t.q; $('caret').classList.add('done'); $('claimBtn').classList.remove('pressed');
    ['idchip', 'toast', 'chart'].forEach((id) => $(id).classList.add('in')); bars(true);
    $('cursor').style.opacity = '0'; $('replay').classList.toggle('show', !isCalm() && !phone.matches);
  }
  function play() {
    timers.forEach(clearTimeout); timers = [];
    if (isCalm() || phone.matches) return finished();
    $('replay').classList.remove('show'); opts.forEach((o) => o.setAttribute('aria-pressed', 'false'));
    ['idchip', 'toast', 'chart'].forEach((id) => $(id).classList.remove('in')); bars(false);
    $('q').textContent = ''; $('caret').classList.remove('done');
    const c = $('cursor'); c.style.transition = 'none'; c.style.left = '60%'; c.style.top = '640px'; c.offsetHeight; c.style.transition = ''; c.style.opacity = '1';
    const chars = [...t.q], per = Math.max(22, Math.min(45, 1800 / chars.length));
    chars.forEach((ch, i) => at(400 + i * per, () => ($('q').textContent += ch)));
    const t0 = 600 + chars.length * per;
    at(t0, () => place(opts[1]));
    at(t0 + 1150, () => opts[1].setAttribute('aria-pressed', 'true'));
    at(t0 + 1500, () => $('idchip').classList.add('in'));
    at(t0 + 1900, () => place($('claimBtn')));
    at(t0 + 3050, () => $('claimBtn').classList.add('pressed'));
    at(t0 + 3300, () => $('claimBtn').classList.remove('pressed'));
    at(t0 + 3500, () => $('toast').classList.add('in'));
    at(t0 + 4100, () => { $('chart').classList.add('in'); bars(true); });
    at(t0 + 5200, () => { opts[1].setAttribute('aria-pressed', 'false'); finished(); });
  }
  cleanups.push(() => timers.forEach(clearTimeout));
  $('replay').onclick = () => { hideAnswer(); play(); };
  stage.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && timers.length) finished(); });
  stage.addEventListener('focusin', () => { if (timers.length) finished(); });

  // ---- inline answers inside the card; "Full answer" goes to the FAQ ----
  function showAnswer(k) {
    finished();
    shown = k;
    opts.forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.faq === k)));
    $('anstext').textContent = t['a_' + k];
    $('anstext').lang = ('a_' + k) in (HOME[lang] || {}) ? lang : 'en';
    $('anslink').href = '#/faq/' + k; $('anslink').dataset.go = k;
    $('ans').classList.add('open'); $('claimrow').classList.toggle('folded', k !== 'claim');
  }
  function hideAnswer() {
    shown = null;
    $('ans').classList.remove('open'); $('claimrow').classList.remove('folded');
    opts.forEach((o) => o.setAttribute('aria-pressed', 'false'));
  }
  function go(k) {
    const d = $('faq-' + k);
    if (!d) return;
    d.open = true; d.classList.remove('flash'); void d.offsetWidth; d.classList.add('flash');
    d.scrollIntoView({ behavior: isCalm() ? 'auto' : 'smooth', block: 'center' });
    // Recorded without a hashchange, so the page is not drawn again.
    history.replaceState(null, '', '#/faq/' + k);
    d.querySelector('summary').focus({ preventScroll: true });
  }
  stage.addEventListener('click', (e) => {
    const o = e.target.closest('.opt, #claimBtn');
    if (o) { if (shown === o.dataset.faq) hideAnswer(); else showAnswer(o.dataset.faq); return; }
    const a = e.target.closest('a[data-faq], #anslink');
    if (a) { e.preventDefault(); go(a.dataset.faq || a.dataset.go); }
  });
  root.querySelector('.path [data-faq]').addEventListener('click', (e) => { e.preventDefault(); go('install'); });
  cleanups.push(onCalm(() => { if (!shown) play(); }));

  // ---- scroll reveal and tile glow ----
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); } }), { threshold: .12 });
  root.querySelectorAll('.inview').forEach((el, i) => { el.style.transitionDelay = (i % 4) * 70 + 'ms'; io.observe(el); });
  cleanups.push(() => io.disconnect());
  root.querySelectorAll('.tile').forEach((tile) => tile.addEventListener('pointermove', (e) => {
    const r = tile.getBoundingClientRect();
    tile.style.setProperty('--mx', e.clientX - r.left + 'px'); tile.style.setProperty('--my', e.clientY - r.top + 'px');
  }));

  // ---- on-chain strip: numbers, contract and transactions read from ME Hub through /api/evidence ----
  root.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copyText($(b.dataset.copy).textContent, b)));
  $('pause').onclick = () => {
    const p = $('ticker').classList.toggle('paused');
    $('pause').setAttribute('aria-pressed', String(p));
    $('pauseicon').innerHTML = p ? '<path d="M7 5v14l12-7z"/>' : '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>';
  };
  evidence.then((e) => {
    if (!root.isConnected || !e) return;
    $('n-tasks').textContent = String(e.task_count ?? 0);
    $('n-claims').textContent = String(e.claims_on_chain ?? 0);
    $('caddr').textContent = e.contract || '–';
    const txs = (e.recent_txs || []).filter((x) => /^[0-9A-Fa-f]{64}$/.test(x.hash));
    if (!txs.length) return;
    const item = (x, hidden) => `<a href="${esc(txUrl(x.hash))}" target="_blank" rel="noopener"${hidden ? ' tabindex="-1"' : ''}><span class="k">${esc(x.action || 'tx')}</span>${x.task_id ? ` · task <b>#${esc(x.task_id)}</b>` : ''} · ${x.hash.slice(0, 8)}…</a>`;
    const row = (hidden) => `<span${hidden ? ' aria-hidden="true"' : ''} style="display:inline-flex;gap:44px">${txs.map((x) => item(x, hidden)).join('')}</span>`;
    $('track').innerHTML = row(false) + row(true);
    $('ticker').hidden = false;
  });

  fit();
  play();
  if (focus === 'answer') requestAnimationFrame(() => $('answer').scrollIntoView({ behavior: isCalm() ? 'auto' : 'smooth', block: 'center' }));
  else if (focus && FAQ_IDS.includes(focus)) requestAnimationFrame(() => go(focus));
  return () => cleanups.forEach((f) => f());
}
