// Verified Voices web app. Plain ES modules, no build step.
// Everything a task creator wrote is rendered with textContent, never as HTML.
import { APP as T, HOME } from './i18n.js';
import { initChrome, setChromeLang, homeStrings, pickLang } from './chrome.js';
import { mountHome } from './home.js';

// Interface language: a #lang= link, then the saved choice (the old 'zh' and 'en' values included),
// then the browser's languages.
let lang = (() => {
  const fromHash = location.hash.match(/[#&?]lang=([A-Za-z-]+)/)?.[1];
  if (fromHash && HOME[fromHash]) return fromHash;
  let saved = null;
  try { saved = localStorage.getItem('vv-lang') || localStorage.getItem('lang'); } catch {}
  if (saved === 'zh') saved = 'zh-TW';
  return saved && HOME[saved] ? saved : pickLang();
})();
// Working-page strings; a language without them shows the English ones (see mount).
const t = (k, vars = {}) => {
  const v = T[lang]?.[k] ?? T.en[k] ?? k;
  return typeof v === 'string' ? v.replace(/\{(\w+)\}/g, (m, n) => (n in vars ? vars[n] : m)) : v;
};

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const app = document.getElementById('app');
let leaveHome = null;
// Working pages sit in one column. In a language without working-page strings the column is English,
// marked so, and laid out left to right.
const mount = (...nodes) => {
  leaveHome?.(); leaveHome = null;
  const page = h('div', { class: 'wrap page' }, nodes.flat(Infinity).filter((n) => n != null && n !== false));
  if (!T[lang]) { page.lang = 'en'; page.dir = 'ltr'; }
  app.replaceChildren(page);
};
// Failures interrupt a screen reader (alert); progress and other notices are read politely (status).
const msg = (kind, text) => {
  const el = h('div', { class: `msg ${kind}`, role: kind === 'bad' ? 'alert' : 'status' }, text);
  // A failure can appear below the fold (the create form is long), so it is brought into view.
  if (kind === 'bad') requestAnimationFrame(() => el.isConnected && el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  return el;
};
// Progress of a payment or claim: the wallet step can take a while (ME Pass may ask for the
// password), and the chain step 5 to 20 seconds, so each is shown as it happens.
function stepper(keys) {
  const items = keys.map((k) => h('li', { class: 'step' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', {}, t(`step.${k}`))));
  const el = h('ol', { class: 'steps', 'aria-label': t('step.label') }, items);
  return {
    el,
    set(i, state) {
      items[i].className = `step ${state}`;
      if (state === 'active') items[i].setAttribute('aria-current', 'step'); else items[i].removeAttribute('aria-current');
    },
    reset() { items.forEach((_, i) => this.set(i, '')); },
  };
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Never rejects: a request that did not reach the server comes back as status 0, so every caller
// handles it through the same status check as any other failure.
async function api(path, opts = {}) {
  try {
    const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
    const body = await r.json().catch(() => ({}));
    return { status: r.status, body };
  } catch {
    return { status: 0, body: { error: t('err.network') } };
  }
}
// The server's error texts are English. The failures anyone can run into get a message in the
// page language; the rest (input errors, mostly for task creators) are shown as sent.
const errText = (r) => r.status === 0 ? t('err.network') : r.status === 429 ? t('err.busy') : r.status >= 500 ? t('err.chain') : r.body?.error || t('err.generic');
const denyText = (e) => (e.reason && T.en[`deny.${e.reason}`] ? t(`deny.${e.reason}`) : e.reason || e.error || t('err.generic'));
const statusName = (s) => (T.en[`status.${s}`] ? t(`status.${s}`) : s);

// ---- money: umec has 8 decimals; strings only, no floats ----
const toUmec = (mec) => {
  const m = String(mec).trim().match(/^(\d{1,12})(?:\.(\d{0,8}))?$/);
  if (!m) throw new Error('amount');
  return (BigInt(m[1]) * 100000000n + BigInt((m[2] || '').padEnd(8, '0'))).toString();
};
const fmtMec = (umec) => {
  const v = BigInt(umec);
  const frac = (v % 100000000n).toString().padStart(8, '0').replace(/0+$/, '');
  return `${v / 100000000n}${frac ? '.' + frac : ''} MEC`;
};
const uiLocale = () => (T[lang] ? lang : 'en-GB');
const fmtTime = (s) => new Date(s * 1000).toLocaleString(uiLocale(), { dateStyle: 'medium', timeStyle: 'short' });
// The chain stores ISO 3166 alpha-3 codes; the name comes from Intl in the page language.
const A3 = 'AFG AF ALB AL DZA DZ AND AD AGO AO ARG AR ARM AM AUS AU AUT AT AZE AZ BHR BH BGD BD BLR BY BEL BE BEN BJ BTN BT BOL BO BIH BA BWA BW BRA BR BRN BN BGR BG BFA BF BDI BI KHM KH CMR CM CAN CA CHL CL CHN CN COL CO CRI CR CIV CI HRV HR CUB CU CYP CY CZE CZ COD CD DNK DK DOM DO ECU EC EGY EG SLV SV EST EE ETH ET FIN FI FRA FR GAB GA GEO GE DEU DE GHA GH GRC GR GTM GT GIN GN HTI HT HND HN HKG HK HUN HU ISL IS IND IN IDN ID IRN IR IRQ IQ IRL IE ISR IL ITA IT JAM JM JPN JP JOR JO KAZ KZ KEN KE KOR KR KWT KW KGZ KG LAO LA LVA LV LBN LB LBY LY LTU LT LUX LU MAC MO MDG MG MWI MW MYS MY MDV MV MLI ML MLT MT MEX MX MDA MD MNG MN MNE ME MAR MA MOZ MZ MMR MM NAM NA NPL NP NLD NL NZL NZ NIC NI NER NE NGA NG MKD MK NOR NO OMN OM PAK PK PAN PA PNG PG PRY PY PER PE PHL PH POL PL PRT PT QAT QA ROU RO RUS RU RWA RW SAU SA SEN SN SRB RS SGP SG SVK SK SVN SI SOM SO ZAF ZA ESP ES LKA LK SDN SD SWE SE CHE CH SYR SY TWN TW TJK TJ TZA TZ THA TH TGO TG TUN TN TUR TR TKM TM UGA UG UKR UA ARE AE GBR GB USA US URY UY UZB UZ VEN VE VNM VN YEM YE ZMB ZM ZWE ZW'.split(' ');
const ALPHA2 = Object.fromEntries(A3.flatMap((x, i) => (i % 2 ? [] : [[x, A3[i + 1]]])));
const countryName = (code) => {
  const a2 = ALPHA2[String(code).toUpperCase()];
  try { return (a2 && new Intl.DisplayNames([uiLocale()], { type: 'region' }).of(a2)) || code.toUpperCase(); } catch { return code.toUpperCase(); }
};
const regionName = (r) => r === 'other' ? t('results.other') : r === 'me_earth' ? t('results.unlabelled') : countryName(r);

// ---- ME Pass ----
const wallet = { address: null };
// ME Pass reports a failure as a code (TX_USER_REJECTED, TX_SESSION_EXPIRED...), returned or thrown.
function walletError(e) {
  const code = String(e?.code || e?.message || (typeof e === 'string' ? e : ''));
  if (/USER_REJECTED/.test(code)) return t('wallet.rejected');
  if (/TIMEOUT|EXPIRED|LOCKED/i.test(code)) return t('wallet.timeout');
  return code ? `${t('wallet.failed')} (${code})` : t('wallet.failed');
}
// While ME Pass has a request open (its window may be asking for the password), a fixed notice says
// so; otherwise the page only shows a greyed-out button.
async function walletCall(fn) {
  const note = h('div', { class: 'wallet-wait', role: 'status' }, t('wallet.waiting'));
  document.body.append(note);
  try { return await fn(); } finally { note.remove(); }
}
// The header button and the connect blocks on pages share one connection: whichever connects
// tells the others through this event.
function walletChanged() {
  document.querySelectorAll('[data-wallet]').forEach((b) => {
    b.textContent = wallet.address ? `${wallet.address.slice(0, 7)}…${wallet.address.slice(-4)}` : homeStrings(lang).connect;
    b.classList.toggle('on', !!wallet.address);
    b.title = wallet.address || '';
  });
  window.dispatchEvent(new CustomEvent('walletchange', { detail: wallet.address }));
}
async function connectWallet() {
  if (!window.meWallet) throw new Error(t('no_wallet'));
  let r;
  try { r = await walletCall(() => window.meWallet.connect(JSON.stringify({ appName: 'Verified Voices' }))); } catch (e) { throw new Error(walletError(e)); }
  const a = r?.addressList?.[0];
  wallet.address = typeof a === 'string' ? a : a?.address;
  if (!wallet.address) throw new Error(r?.code ? walletError(r) : t('wallet.no_address'));
  walletChanged();
  return wallet.address;
}
async function execContract(contract, msgObj, funds = []) {
  if (!window.meWallet) throw new Error(t('no_wallet'));
  const p = { initiatingAddress: wallet.address, transactionType: 'ContractExecution', contractAddress: contract, msg: JSON.stringify(msgObj) };
  if (funds.length) p.funds = JSON.stringify(funds);
  let r;
  try { r = await walletCall(() => window.meWallet.requestTransaction(JSON.stringify(p))); } catch (e) { throw new Error(walletError(e)); }
  if (!r?.txHash) throw new Error(walletError(r));
  return r.txHash;
}
// `onConnected` reports its own failures; a failed connection is shown here and can be retried.
function connectBlock(onConnected) {
  const status = h('span', { class: 'muted' });
  const failed = h('div');
  const done = (a) => { status.textContent = `${t('connected')}: ${a}`; status.className = 'mono'; btn.hidden = true; };
  const btn = h('button', { type: 'button', onclick: async () => {
    btn.disabled = true;
    failed.replaceChildren();
    let a;
    try { a = await connectWallet(); } catch (e) { failed.replaceChildren(msg('bad', String(e.message || e))); btn.disabled = false; return; }
    if (btn.hidden) return; // already handled through the walletchange event
    done(a);
    await onConnected(a);
  } }, t('connect'));
  if (wallet.address) { done(wallet.address); queueMicrotask(() => onConnected(wallet.address)); }
  // Connected from the header while this page is open.
  const onChange = (ev) => {
    if (!btn.isConnected) return window.removeEventListener('walletchange', onChange);
    if (ev.detail && btn.hidden === false && !btn.disabled) { done(ev.detail); onConnected(ev.detail); }
  };
  window.addEventListener('walletchange', onChange);
  return h('div', { class: 'connect' }, h('div', { class: 'row' }, btn, status), failed);
}

let info = null;
// Counts navigations. A page that awaited the server checks it before drawing, so a slow answer
// for a page the visitor has already left cannot replace the page they are on now.
let routeSeq = 0;
// Set once the visitor has typed or chosen something on the page (see the language switch).
let dirty = false;

// ---- pages ----
// Transaction link: the block explorer when the server names one, otherwise the raw transaction
// from the chain's public REST.
const txUrl = (hash) => info?.explorer ? `${info.explorer}/transactions/${hash}` : info?.rest ? `${info.rest}/cosmos/tx/v1beta1/txs/${hash}` : '#/evidence';
function home(focus) {
  // The numbers come from the contract on ME Hub (/api/evidence), the same source as the on-chain
  // record page, so the two always agree.
  const evidence = api('/api/evidence').then((r) => (r.status === 200 ? r.body : null));
  leaveHome?.();
  leaveHome = mountHome(app, { lang, network: info?.network, evidence, txUrl, focus });
  const tag = document.getElementById('nettag');
  if (tag && info && info.network !== 'testnet') tag.hidden = true;
}

const explorerLink = (base, kind, value, label = value) =>
  base ? h('a', { href: `${base}/${kind}/${value}`, target: '_blank', rel: 'noopener', class: 'mono' }, label)
    : kind === 'transactions' && info?.rest ? h('a', { href: txUrl(value), target: '_blank', rel: 'noopener', class: 'mono' }, label)
    : h('span', { class: 'mono' }, label);

async function evidencePage() {
  const seq = routeSeq;
  const r = await api('/api/evidence');
  if (seq !== routeSeq) return;
  if (r.status !== 200) return mount(h('h1', {}, t('ev.title')), msg('bad', errText(r)));
  const e = r.body;
  const short = (x) => `${x.slice(0, 10)}…${x.slice(-6)}`;
  mount(
    h('h1', {}, t('ev.title')),
    h('p', {}, t('ev.lead')),
    h('div', { class: 'grid' },
      h('div', { class: 'card' }, h('div', { class: 'stat' }, e.task_count ?? e.tasks?.length ?? 0), t('ev.tasks')),
      h('div', { class: 'card' }, h('div', { class: 'stat' }, e.claims_on_chain ?? 0), t('ev.claims')),
      h('div', { class: 'card' }, h('div', { class: 'stat' }, e.network), h('div', { class: 'muted' }, e.chain_id))),
    h('p', {}, `${t('ev.contract')}: `, explorerLink(e.explorer, 'accountDetails', e.contract || '-')),
    msg(e.chain_identity ? 'ok' : '', t(e.chain_identity ? 'chainid.on' : 'chainid.off')),
    e.tasks?.length ? h('div', { class: 'scroll-x' }, h('table', { class: 'ev' },
      h('tr', {}, [t('ev.task'), t('ev.status'), t('ev.answers'), t('ev.reward'), t('deadline')].map((x) => h('th', {}, x))),
      e.tasks.map((x) => h('tr', {}, h('td', {}, `#${x.id}`), h('td', {}, statusName(x.status)), h('td', {}, `${x.claimed} / ${x.slots}`), h('td', {}, fmtMec(x.reward_per_slot_umec)), h('td', {}, fmtTime(x.deadline)))))) : null,
    e.task_count > (e.tasks?.length ?? 0) ? h('p', { class: 'muted' }, t('ev.latest', { n: e.tasks.length })) : null,
    h('h2', {}, t('ev.txs')),
    e.recent_txs?.length ? h('div', { class: 'scroll-x' }, h('table', { class: 'ev' },
      h('tr', {}, [t('ev.time'), t('ev.action'), t('ev.task'), t('ev.tx')].map((x) => h('th', {}, x))),
      e.recent_txs.map((x) => h('tr', {}, h('td', {}, x.time ? new Date(x.time).toLocaleString(uiLocale()) : '-'), h('td', {}, x.action), h('td', {}, x.task_id ? `#${x.task_id}` : ''), h('td', {}, explorerLink(e.explorer, 'transactions', x.hash, short(x.hash))))))) : h('p', { class: 'muted' }, t(e.recent_txs ? 'ev.txs.none' : 'ev.txs.unavailable')),
  );
}

function summaryCard(id, token, excludeLow, partial) {
  const box = h('div', { class: 'card' });
  const issues = (list) => h('ol', {}, list.map((x) => h('li', {}, h('strong', {}, x.issue), ` (${x.mentions} ${t('ai.mentions')})`, h('div', { class: 'muted' }, x.example))));
  const failed = h('div', {});
  const skipped = (n) => (n > 0 ? h('p', { class: 'muted' }, t('ai.skipped', { n })) : null);
  const run = async () => {
    btn.disabled = true;
    btn.textContent = t('ai.making');
    failed.replaceChildren();
    // A failed call (model error, rate limit, network) leaves the button usable for another try.
    const r = await api(`/api/tasks/${id}/summary?exclude_low=${excludeLow ? 1 : 0}&lang=${lang.startsWith('zh') ? 'zh' : 'en'}`, { method: 'POST', headers: { 'x-task-token': token }, body: '{}' });
    if (r.status !== 200) {
      failed.replaceChildren(...[msg('bad', r.body.error || errText(r)), skipped(r.body.answers_without_ai_notice)].filter(Boolean));
      btn.disabled = false;
      btn.textContent = t('ai.retry');
      return;
    }
    const s = r.body.summary;
    const parts = [
      h('h2', {}, t('ai.title')),
      s.overall?.length ? [h('h3', {}, t(partial ? 'results.shown' : 'ai.overall')), issues(s.overall)] : null,
      (s.by_group || []).filter((g) => g.issues?.length && g.group !== 'all').map((g) => [h('h3', {}, regionName(g.group)), issues(g.issues)]),
      s.note ? h('p', { class: 'muted' }, s.note) : null,
      skipped(r.body.answers_without_ai_notice),
      h('p', { class: 'muted' }, `${t('ai.note')} ${r.body.model}${r.body.cached ? ' · ' + t('ai.cached', { n: r.body.answers }) : ''}`),
    ];
    box.replaceChildren(...parts.flat(Infinity).filter(Boolean));
  };
  const btn = h('button', { class: 'secondary', onclick: run }, t('ai.make'));
  box.append(h('h2', {}, t('ai.title')), btn, failed);
  return box;
}

async function taskPage(id) {
  const seq = routeSeq;
  const r = await api(`/api/tasks/${id}`);
  if (seq !== routeSeq) return;
  if (r.status !== 200) return mount(msg('bad', r.status === 404 ? t('err.task_not_found') : errText(r)));
  const task = r.body;
  const area = h('div');
  // A task that takes no more answers says so before anyone installs or connects a wallet. Closed
  // and full come from the chain; the deadline is compared with this device's clock, which may be
  // wrong, so that case only adds a notice and the backend still decides after connecting.
  const over = task.status !== 'open' ? 'task_closed' : task.claimed >= task.slots ? 'task_full' : null;
  const slotsEl = h('strong', { id: 'slots-count' }, `${task.claimed} / ${task.slots}`);
  const check = async (address) => {
    area.replaceChildren(msg('', t('checking')));
    const e = await api(`/api/tasks/${id}/eligibility`, { method: 'POST', body: JSON.stringify({ address }) });
    if (e.status !== 200) return area.replaceChildren(msg('bad', errText(e)), h('button', { type: 'button', class: 'secondary', onclick: () => check(address) }, t('try_again')));
    if (!e.body.eligible) return area.replaceChildren(msg('bad', denyText(e.body)));
    area.replaceChildren(answerForm(task, address));
  };
  mount(
    h('h1', {}, task.title),
    task.description ? h('p', {}, task.description) : null,
    h('div', { class: 'grid' },
      h('div', { class: 'card' }, h('div', { class: 'muted' }, t('reward')), h('strong', {}, fmtMec(task.reward_per_slot_umec)), ' ', t('per_answer')),
      h('div', { class: 'card' }, h('div', { class: 'muted' }, t('slots')), slotsEl),
      h('div', { class: 'card' }, h('div', { class: 'muted' }, t('deadline')), h('strong', {}, fmtTime(task.deadline)))),
    over ? msg('warn', t(`deny.${over}`)) : [Date.now() / 1000 >= task.deadline ? msg('warn', t('deny.task_expired')) : null, connectBlock(check)],
    area,
  );
}

// The backend signs claims that stay valid for 540 seconds (PROOF_TTL in server/src/service.ts).
// Counted here from when the answer came back, so it does not depend on this device's clock.
const CLAIM_WINDOW_MS = 8 * 60 * 1000;

function answerForm(task, address) {
  const form = h('form', { class: 'card' });
  const status = h('div');
  const qEls = {};
  for (const q of task.questions) {
    // The question text names its radio group or text box for screen readers.
    const label = `q-${q.id}`;
    const box = h('div', { class: 'q' });
    if (q.type === 'choice') {
      box.setAttribute('role', 'radiogroup');
      box.setAttribute('aria-labelledby', label);
      box.append(h('label', { id: label }, q.text));
      q.options.forEach((o, i) => box.append(h('label', { class: 'opt' }, h('input', { type: 'radio', name: q.id, value: String(i), required: true }), o)));
    } else {
      box.append(h('label', { for: `${label}-text` }, q.text), h('textarea', { id: `${label}-text`, name: q.id, required: true, maxlength: String(q.maxLength || 1000) }));
    }
    qEls[q.id] = box;
    form.append(box);
  }
  const consent = h('input', { type: 'checkbox', required: true });
  // Sent with the answer so the backend knows this respondent saw the AI line of the notice.
  const aiNotice = !!info?.aiSummary;
  const notice = noticeLines(aiNotice);
  form.append(
    h('div', { class: 'consent card' }, h('strong', {}, t('consent.title')),
      h('ul', {}, notice.map((x) => h('li', {}, x))),
      h('p', { class: 'small' }, h('a', { href: '#/privacy', target: '_blank', rel: 'noopener' }, t('consent.more'))),
      h('label', { class: 'opt' }, consent, t('consent.agree'))),
    h('button', { type: 'submit' }, t('submit')), status,
  );
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const answers = {};
    for (const q of task.questions) answers[q.id] = q.type === 'choice' ? Number(fd.get(q.id)) : String(fd.get(q.id) || '');
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    // aria-invalid goes on the radio group or on the text box itself.
    const mark = (box, on) => { box?.classList.toggle('flag', on); const el = box?.querySelector('textarea') ?? box; if (on) el?.setAttribute('aria-invalid', 'true'); else el?.removeAttribute('aria-invalid'); };
    Object.values(qEls).forEach((e) => mark(e, false));
    const blank = task.questions.filter((q) => q.type !== 'choice' && !answers[q.id].trim()).map((q) => q.id);
    if (blank.length) {
      blank.forEach((id) => mark(qEls[id], true));
      qEls[blank[0]]?.querySelector('textarea')?.focus();
      status.replaceChildren(msg('warn', t('answer.empty')));
      btn.disabled = false;
      return;
    }
    const r = await api(`/api/tasks/${task.task_id}/submit`, { method: 'POST', body: JSON.stringify({ address, answers, consent: consent.checked, ai_notice: aiNotice }) });
    if (r.status === 422 && r.body.retry) {
      r.body.problems.forEach((p) => mark(qEls[p], true));
      qEls[r.body.problems[0]]?.querySelector('input, textarea')?.focus();
      status.replaceChildren(msg('warn', t('retry')));
      btn.disabled = false;
      return;
    }
    if (r.status !== 200) {
      // 403 carries the same reason codes as the eligibility check (the task filled up meanwhile, for example).
      status.replaceChildren(msg('bad', r.status === 403 && r.body.reason ? denyText(r.body) : errText(r)));
      btn.disabled = false;
      return;
    }
    const issued = performance.now();
    const failed = h('div');
    const claimBtn = h('button', { type: 'button', onclick: async () => {
      failed.replaceChildren();
      // The contract refuses an expired claim, so the answers are sent again for a fresh one.
      if (performance.now() - issued > CLAIM_WINDOW_MS) {
        status.replaceChildren(msg('warn', t('claim.expired')));
        btn.hidden = false;
        btn.disabled = false;
        return;
      }
      claimBtn.disabled = true;
      const steps = stepper(['sign', 'chain', 'done']);
      failed.replaceChildren(steps.el);
      steps.set(0, 'active');
      let tx;
      try { tx = await execContract(r.body.contract, r.body.msg); } catch (e) { steps.set(0, 'error'); failed.append(msg('bad', String(e.message || e))); claimBtn.disabled = false; return; }
      steps.set(0, 'done');
      steps.set(1, 'active');
      // The transaction is out. Telling the backend is only a nudge (it reads the claims from the
      // chain whenever results are opened), so a failure here must not look like a failed claim.
      // A transaction can be accepted by the wallet and still fail in the block (proof expired, task
      // full or paused meanwhile), so "done" is only shown once the chain has the claim.
      failed.append(msg('', t('claim.confirming')));
      let confirmed = false;
      for (let i = 0; i < 6 && !confirmed; i++) {
        await sleep(i ? 5000 : 6000);
        const e = await api(`/api/tasks/${task.task_id}/eligibility`, { method: 'POST', body: JSON.stringify({ address }) });
        confirmed = e.status === 200 && e.body.reason === 'already_claimed';
      }
      api(`/api/tasks/${task.task_id}/claimed`, { method: 'POST', body: '{}' });
      const slotsEl = document.getElementById('slots-count');
      if (confirmed && slotsEl) slotsEl.textContent = `${task.claimed + 1} / ${task.slots}`;
      steps.set(1, confirmed ? 'done' : 'warn');
      if (confirmed) steps.set(2, 'done');
      form.replaceWith(h('div', { class: 'card' }, steps.el, confirmed ? msg('ok', t('claimed')) : msg('warn', t('claim.unconfirmed')), h('div', { class: 'mono' }, `tx ${tx}`)));
    } }, t('sign_claim'));
    btn.hidden = true;
    status.replaceChildren(...[r.body.low_quality ? msg('warn', t('low_quality')) : null, msg('ok', t('claim_ready')), claimBtn, failed].filter(Boolean));
  });
  return form;
}

const TEMPLATE = {
  title: 'ME Pass: where do you get stuck?',
  description: 'Help the ME team decide what to fix first. 2 minutes.',
  questions: [
    { id: 'freq', type: 'choice', text: 'How often do you open ME Pass?', options: ['Every day', 'Every week', 'Less often'], consistency: { group: 'freq', key: ['d', 'w', 'r'] } },
    { id: 'feature', type: 'choice', text: 'Which feature did you use most last month?', options: ['Transfer', 'Staking', 'Mini apps', 'Bridge', 'None'] },
    { id: 'attn', type: 'choice', text: 'To show you are reading, choose "Blue".', options: ['Red', 'Blue', 'Green'], attention: { expected: 1 } },
    { id: 'freq2', type: 'choice', text: 'In a normal week, on how many days do you use ME Pass?', options: ['0 to 1', '2 to 5', '6 to 7'], consistency: { group: 'freq', key: ['r', 'w', 'd'] } },
    { id: 'stuck', type: 'text', text: 'What was the last thing in ME Pass that confused you or did not work?' },
  ],
};

// Form editor for the task definition. Settings the form has no field for (consistency groups,
// maxLength, conditions) are kept as they are and written back, so a template loses nothing; JSON
// that the form cannot represent stays in the JSON editor.
function questionBuilder(initial) {
  const fromDef = (def) => {
    if (!def || typeof def !== 'object' || typeof def.title !== 'string' || !Array.isArray(def.questions)) return null;
    const { title, description, questions, ...rest } = def;
    const qs = [];
    for (const q of questions) {
      if (!q || typeof q !== 'object' || !['choice', 'text'].includes(q.type) || typeof q.text !== 'string') return null;
      const { id, type, text, options, attention, ...extra } = q;
      if (type === 'choice' && !(Array.isArray(options) && options.every((o) => typeof o === 'string'))) return null;
      if (attention != null && !(type === 'choice' && Number.isInteger(attention.expected))) return null;
      qs.push({ id: typeof id === 'string' ? id : '', type, text, options: type === 'choice' ? [...options] : ['', ''], expected: attention ? attention.expected : null, extra });
    }
    return { title, description: typeof description === 'string' ? description : '', rest, qs };
  };
  let st = fromDef(initial);
  const toDef = () => {
    const used = new Set(st.qs.map((q) => q.id).filter(Boolean));
    let k = 1;
    const fresh = () => { while (used.has(`q${k}`)) k++; used.add(`q${k}`); return `q${k}`; };
    st.qs.forEach((q) => { if (!q.id) q.id = fresh(); });
    return {
      title: st.title.trim(),
      ...(st.description.trim() ? { description: st.description.trim() } : {}),
      ...st.rest,
      questions: st.qs.map((q) => ({
        id: q.id, type: q.type, text: q.text.trim(),
        ...(q.type === 'choice' ? { options: q.options.map((o) => o.trim()).filter(Boolean) } : {}),
        ...(q.type === 'choice' && q.expected != null ? { attention: { expected: q.expected } } : {}),
        ...(q.type === 'choice' ? q.extra : Object.fromEntries(Object.entries(q.extra).filter(([key]) => key !== 'consistency'))),
      })),
    };
  };
  const root = h('div', { class: 'builder' });
  const json = h('textarea', { class: 'code', id: 'c-def', spellcheck: 'false', 'aria-label': t('create.questions') });
  const note = h('div');
  let mode = st ? 'form' : 'json';
  if (!st) json.value = JSON.stringify(initial, null, 2);

  const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
  const render = () => {
    if (mode === 'json') {
      root.replaceChildren(json, note, h('button', { type: 'button', class: 'link', onclick: () => {
        let def;
        try { def = JSON.parse(json.value); } catch (e) { return note.replaceChildren(msg('bad', `${t('create.bad_json')}: ${e.message}`)); }
        const next = fromDef(def);
        if (!next) return note.replaceChildren(msg('warn', t('b.json.unsupported')));
        st = next; mode = 'form'; note.replaceChildren(); render();
      } }, t('b.form')));
      return;
    }
    const title = h('input', { value: st.title, maxlength: '200', oninput: (e) => (st.title = e.target.value) });
    const desc = h('input', { value: st.description, maxlength: '1000', oninput: (e) => (st.description = e.target.value) });
    const cards = st.qs.map((q, i) => {
      const attention = h('select', { onchange: (e) => (q.expected = e.target.value === '' ? null : Number(e.target.value)) });
      const fillAttention = () => {
        attention.replaceChildren(h('option', { value: '' }, t('b.attention.none')),
          ...q.options.map((o, j) => (o.trim() ? h('option', { value: String(j), selected: q.expected === j }, t('b.attention.is', { o: o.trim() })) : null)).filter(Boolean));
        if (q.expected != null && !q.options[q.expected]?.trim()) q.expected = null;
      };
      fillAttention();
      const move = (d) => { const j = i + d; [st.qs[i], st.qs[j]] = [st.qs[j], st.qs[i]]; render(); };
      return h('div', { class: 'qcard' },
        h('div', { class: 'qhead' },
          h('strong', {}, t('b.q', { n: i + 1 })),
          h('select', { 'aria-label': t('b.q', { n: i + 1 }), onchange: (e) => { q.type = e.target.value; render(); } },
            h('option', { value: 'choice', selected: q.type === 'choice' }, t('b.type.choice')),
            h('option', { value: 'text', selected: q.type === 'text' }, t('b.type.text'))),
          h('span', { class: 'qtools' },
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('b.up'), title: t('b.up'), disabled: i === 0, onclick: () => move(-1) }, '↑'),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('b.down'), title: t('b.down'), disabled: i === st.qs.length - 1, onclick: () => move(1) }, '↓'),
            h('button', { type: 'button', class: 'icon-btn danger', 'aria-label': t('b.remove'), title: t('b.remove'), onclick: () => { st.qs.splice(i, 1); render(); } }, '×'))),
        field(t('b.text'), h('input', { value: q.text, maxlength: '500', oninput: (e) => (q.text = e.target.value) })),
        q.type === 'choice' ? [
          field(t('b.options'), h('textarea', { rows: String(Math.max(3, q.options.length)), oninput: (e) => { q.options = e.target.value.split('\n'); fillAttention(); } }, q.options.join('\n'))),
          field(t('b.attention'), attention),
          q.extra.consistency ? h('p', { class: 'muted small' }, t('b.consistency', { g: q.extra.consistency.group })) : null,
        ] : null,
      );
    });
    const opts = t('b.attention.opts').split('|');
    const add = (kind) => {
      if (kind === 'attention') st.qs.push({ id: '', type: 'choice', text: t('b.attention.text', { o: opts[1] }), options: [...opts], expected: 1, extra: {} });
      else st.qs.push({ id: '', type: kind, text: '', options: kind === 'choice' ? ['', ''] : ['', ''], expected: null, extra: {} });
      render();
      [...root.querySelectorAll('.qcard')].pop()?.querySelector('input')?.focus();
    };
    root.replaceChildren(...[
      field(t('b.title'), title), field(t('b.desc'), desc),
      ...cards,
      h('div', { class: 'add-row' }, h('span', { class: 'muted' }, t('b.add')),
        h('button', { type: 'button', class: 'secondary', onclick: () => add('choice') }, `+ ${t('b.add.choice')}`),
        h('button', { type: 'button', class: 'secondary', onclick: () => add('text') }, `+ ${t('b.add.text')}`),
        h('button', { type: 'button', class: 'secondary', onclick: () => add('attention') }, `+ ${t('b.add.attention')}`)),
      st.qs.some((q) => q.expected != null) ? null : h('p', { class: 'muted small' }, t('b.tip')),
      h('button', { type: 'button', class: 'link', onclick: () => { json.value = JSON.stringify(toDef(), null, 2); mode = 'json'; render(); } }, t('b.json')),
    ].flat(Infinity).filter((x) => x != null && x !== false));
  };
  render();
  return {
    el: root,
    // The task as the backend expects it, or an error the creator can act on.
    def() {
      if (mode === 'json') {
        try { return JSON.parse(json.value); } catch (e) { throw new Error(`${t('create.bad_json')}: ${e.message}`); }
      }
      if (!st.title.trim()) throw new Error(t('b.need.title'));
      if (!st.qs.length) throw new Error(t('b.need.questions'));
      st.qs.forEach((q, i) => {
        if (!q.text.trim()) throw new Error(t('b.need.text', { n: i + 1 }));
        if (q.type === 'choice' && q.options.filter((o) => o.trim()).length < 2) throw new Error(t('b.need.options', { n: i + 1 }));
      });
      // Blank option lines are dropped, so an attention answer index is counted among the kept ones.
      st.qs.forEach((q) => {
        if (q.type !== 'choice') return;
        const keep = q.options.map((o, j) => (o.trim() ? j : -1)).filter((j) => j >= 0);
        if (q.expected != null) q.expected = keep.indexOf(q.expected) >= 0 ? keep.indexOf(q.expected) : null;
        q.options = q.options.filter((o) => o.trim());
      });
      return toDef();
    },
  };
}

// A sent payment whose task is not confirmed yet: { path, secret, tx, at }. The secret is the only
// way to turn the payment into a results link, so it is kept in this browser until the backend
// has confirmed the task; a reload, a click on another page or a slow node must not lose it.
const pendingOrder = {
  get() { try { return JSON.parse(localStorage.getItem('pendingOrder')); } catch { return null; } },
  set(v) { try { if (v) localStorage.setItem('pendingOrder', JSON.stringify(v)); else localStorage.removeItem('pendingOrder'); } catch {} },
};
// The links of the task created last, kept until the tab is reloaded: they are shown only once,
// and re-drawing the page (language switch, back and forward) must not drop them.
let created = null;

function createPage() {
  const builder = questionBuilder(TEMPLATE);
  const steps = stepper(['order', 'sign', 'chain', 'done']);
  steps.el.hidden = true;
  const slots = h('input', { id: 'c-slots', type: 'number', min: '1', max: '10000', value: '20' });
  const reward = h('input', { id: 'c-reward', inputmode: 'decimal', value: '0.01' });
  const days = h('input', { id: 'c-days', type: 'number', min: '1', max: '90', value: '7' });
  const regions = h('input', { id: 'c-regions', placeholder: 'twn,phl' });
  const total = h('div', { class: 'muted' });
  const status = h('div');
  const upd = () => {
    const n = Number(slots.value);
    if (!Number.isInteger(n) || n < 1 || n > 10000) { total.textContent = t('create.bad_slots'); return; }
    try { total.textContent = `${t('create.total')}: ${fmtMec((BigInt(toUmec(reward.value)) * BigInt(n)).toString())}`; } catch { total.textContent = ''; }
  };
  slots.oninput = reward.oninput = upd; upd();
  let watching = false;
  // After a task is created the pay button stays off, so a second click cannot pay for a copy.
  let done = false;
  const ready = () => { pay.disabled = done || watching || !wallet.address; };
  const showDone = (b) => (done = true, ready(), status.replaceChildren(msg('ok', t('create.done')),
    h('p', {}, `${t('create.share')}: `, h('a', { class: 'mono', href: b.task_url }, b.task_url)),
    h('p', {}, `${t('create.private')}: `, h('a', { class: 'mono', href: b.results_url }, b.results_url))));
  const discard = (order) => h('button', { type: 'button', class: 'secondary', onclick: () => {
    if (!confirm(t('create.discard_confirm'))) return;
    if (pendingOrder.get()?.secret === order.secret) pendingOrder.set(null);
    status.replaceChildren();
  } }, t('create.discard'));
  // Asks the backend until the payment shows in contract state (about two minutes a round).
  const watch = async (order) => {
    watching = true;
    ready();
    steps.el.hidden = false;
    steps.set(0, 'done'); steps.set(1, 'done'); steps.set(2, 'active'); steps.set(3, '');
    status.replaceChildren(msg('', `${t('create.waiting')} ${order.tx}`));
    // An order older than an hour (found again on a later visit) is asked about once, not for minutes.
    const rounds = Date.now() - order.at > 3600 * 1000 ? 1 : 24;
    for (let i = 0; i < rounds; i++) {
      if (i) await sleep(5000);
      // The visitor left this page: stop, and leave the order for the page that is drawn next.
      if (!status.isConnected) return;
      const c = await api(order.path, { method: 'POST', body: JSON.stringify({ secret: order.secret }) });
      if (!status.isConnected) return;
      if (c.status === 200) {
        pendingOrder.set(null);
        created = c.body;
        steps.set(2, 'done'); steps.set(3, 'done');
        watching = false;
        ready();
        return showDone(created);
      }
      // 402 is "not on chain yet"; no answer, 429 and 5xx pass. The rest will not change by
      // waiting: the order is unknown here, or its payment does not match it.
      const dead = [403, 404, 409].includes(c.status);
      if (dead) {
        steps.set(2, 'error');
        pendingOrder.set(null);
        watching = false;
        ready();
        return status.replaceChildren(msg('bad', errText(c)));
      }
    }
    watching = false;
    ready();
    status.replaceChildren(msg('warn', `${t('create.pending')} ${order.tx}`), h('div', { class: 'row' },
      h('button', { type: 'button', class: 'secondary', onclick: () => watch(order) }, t('create.check')), discard(order)));
  };
  const pay = h('button', { type: 'button', disabled: true, onclick: async () => {
    pay.disabled = true;
    status.replaceChildren();
    let o, tx;
    let at = 0;
    steps.reset();
    try {
      let def, umec;
      def = builder.def();
      try { umec = toUmec(reward.value); } catch { throw new Error(t('create.bad_reward')); }
      const nSlots = Number(slots.value), nDays = Number(days.value);
      if (!Number.isInteger(nSlots) || nSlots < 1 || nSlots > 10000) throw new Error(t('create.bad_slots'));
      if (!Number.isInteger(nDays) || nDays < 1 || nDays > 90) throw new Error(t('create.bad_days'));
      const reg = regions.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (reg.length && def && typeof def === 'object') def.conditions = { ...(def.conditions || {}), regions: reg };
      // The backend allows at most 90 days by its own clock; a few minutes less, so the longest
      // choice still passes when this device's clock runs a little fast.
      const open = Math.min(nDays * 86400, 90 * 86400 - 300);
      steps.el.hidden = false;
      steps.set(0, 'active');
      const order = await api('/api/orders', { method: 'POST', body: JSON.stringify({ source: 'web', task: def, slots: nSlots, reward_per_slot_umec: umec, deadline: Math.floor(Date.now() / 1000) + open }) });
      if (order.status !== 402) throw new Error(errText(order));
      o = order.body;
      steps.set(0, 'done');
      at = 1;
      steps.set(1, 'active');
      tx = await execContract(o.payment.contract, o.payment.msg, o.payment.funds);
    } catch (e) {
      if (!steps.el.hidden) steps.set(at, 'error');
      status.replaceChildren(msg('bad', String(e.message || e)));
      ready();
      return;
    }
    const order = { path: o.confirm.path, secret: o.secret, tx, at: Date.now() };
    pendingOrder.set(order);
    watch(order);
  } }, t('create.pay'));
  mount(
    h('h1', {}, t('create.title')), h('p', { class: 'lead' }, t('create.lead')),
    h('section', { class: 'card' }, h('h2', {}, t('b.section.q')), h('p', { class: 'muted small' }, t('create.langhint')), builder.el),
    h('section', { class: 'card' }, h('h2', {}, t('b.section.pay')),
      h('div', { class: 'grid' }, h('div', {}, h('label', { for: 'c-slots' }, t('create.slots')), slots), h('div', {}, h('label', { for: 'c-reward' }, t('create.reward')), reward), h('div', {}, h('label', { for: 'c-days' }, t('create.days')), days)),
      h('label', { for: 'c-regions' }, t('create.regions')), regions, h('div', { class: 'total' }, total)),
    h('section', { class: 'card paybox' }, connectBlock(async () => ready()), pay, steps.el, status),
  );
  const waiting = pendingOrder.get();
  if (typeof waiting?.path === 'string' && waiting.path.startsWith('/api/orders/') && waiting.secret) watch(waiting);
  else if (created) showDone(created);
}

async function resultsPage(id, token, excludeLow = false) {
  const seq = routeSeq;
  const r = await api(`/api/tasks/${id}/results?exclude_low=${excludeLow ? 1 : 0}`, { headers: { 'x-task-token': token } });
  if (seq !== routeSeq) return;
  if (r.status !== 200) return mount(msg('bad', r.status === 403 ? t('err.token') : r.status === 404 ? t('err.task_not_found') : errText(r)));
  const d = r.body;
  // The overall breakdown leaves out answers of groups under the k-anonymity floor (they are only
  // counted), so it is not called "all answers" when some are missing from it.
  const partial = !!d.overall && d.overall.n < d.total;
  const toggle = h('input', { type: 'checkbox', checked: excludeLow, onchange: () => { routeSeq++; resultsPage(id, token, toggle.checked); } });
  const groupView = (g) => h('div', { class: 'card' },
    h('h2', {}, g.group === 'all' ? t(partial ? 'results.shown' : 'results.all') : regionName(g.group), ` (${g.n})`),
    d.questions.map((q) => q.type === 'choice'
      ? h('div', {}, h('strong', {}, q.text), h('table', {}, q.options.map((o, i) => {
          const n = g.choices[q.id][i];
          return h('tr', {}, h('td', {}, o), h('td', { style: 'width:45%' }, h('div', { class: 'vbar', style: `width:${g.n ? (100 * n) / g.n : 0}%` })), h('td', {}, String(n)));
        })))
      : h('div', {}, h('strong', {}, q.text), h('ul', { class: 'texts' }, (g.texts[q.id] || []).map((x) => h('li', {}, x))))));
  const closeFailed = h('div');
  const closeBtn = h('button', { type: 'button', class: 'secondary', onclick: async () => {
    closeBtn.disabled = true;
    closeFailed.replaceChildren();
    try {
      if (!wallet.address) await connectWallet();
      const c = await api(`/api/tasks/${id}/close-msg`, { headers: { 'x-task-token': token } });
      if (c.status !== 200) throw new Error(errText(c));
      const tx = await execContract(c.body.contract, c.body.msg);
      // The unused escrow is what the contract refunds; the page is reloaded so the status line shows it.
      closeBtn.replaceWith(msg('ok', `${t('results.closed_refund', { amount: fmtMec(d.chain.escrow) })} tx ${tx}`));
      const seq = ++routeSeq;
      setTimeout(() => { if (seq === routeSeq) resultsPage(id, token, excludeLow); }, 8000);
    } catch (e) { closeFailed.replaceChildren(msg('bad', String(e.message || e))); closeBtn.disabled = false; }
  } }, t('results.close'));
  mount(
    h('h1', {}, `${t('results.title')}: ${d.title}`),
    h('p', { class: 'muted' }, `${d.total} / ${d.chain.slots} · ${d.lowQuality} ${t('results.low')} · ${statusName(d.chain.status)} · ${t('results.escrow')} ${fmtMec(d.chain.escrow)}`),
    h('label', { class: 'opt' }, toggle, t('results.exclude')),
    d.exclusionRefused ? msg('warn', t('results.exclude_refused', { n: d.minGroup })) : null,
    d.overall ? groupView(d.overall) : msg('warn', t('results.none', { n: d.minGroup })),
    info?.aiSummary && d.overall && d.questions.some((q) => q.type === 'text') ? summaryCard(id, token, excludeLow, partial) : null,
    d.groups.length ? h('h2', {}, t('results.byCountry')) : null,
    d.groups.map(groupView),
    d.suppressed ? h('p', { class: 'muted' }, `${d.suppressed} ${t('results.suppressed', { n: d.minGroup })}`) : null,
    d.chain.status === 'open' ? [closeBtn, closeFailed] : null,
  );
}

function agentsPage() {
  const base = location.origin;
  mount(
    h('h1', {}, t('agents.title')),
    h('p', {}, t('agents.lead')),
    h('pre', {}, `POST ${base}/api/orders
{ "task": { "title": "...", "questions": [...] },
  "slots": 20, "reward_per_slot_umec": "1000000", "deadline": <unix seconds> }

-> 402 { "order_id", "secret",
         "payment": { "contract", "msg": { "create_task": {..., "order_commit": sha256(secret)} }, "funds" } }

Sign MsgExecuteContract with your own key, then:
POST ${base}/api/orders/<order_id>/confirm  { "secret": "..." }
-> 200 { "task_id", "token", "results_url" }

GET ${base}/api/tasks/<id>/results  (header x-task-token: <token>)`),
    h('p', { class: 'muted' }, t('agents.note')),
  );
}

// Where respondents send access, correction and deletion requests (named in the consent notice).
const CONTACT = 'pyblockchain.tw@gmail.com';
// The consent notice lines with the server's k-anonymity floor (BEACON_MIN_GROUP, 5 unless configured)
// and the contact address filled in.
function noticeLines(withAi) {
  return [...t('consent.body'), ...(withAi ? [t('consent.ai')] : [])].map((x) => x.replace('{n}', info?.minGroup ?? 5).replace('{contact}', CONTACT));
}

// The consent notice as its own page, so it can be read before or after answering.
function privacyPage() {
  const withAi = !!info?.aiSummary;
  mount(
    h('h1', {}, t('privacy.title')),
    h('p', {}, t('privacy.lead')),
    h('ul', {}, [...noticeLines(withAi), ...(withAi ? [] : [t('privacy.ai_off')]), t('privacy.creator')].map((x) => h('li', {}, x))),
    h('p', {}, h('a', { href: `mailto:${CONTACT}` }, CONTACT)),
  );
}

// ---- router ----
async function route() {
  const seq = ++routeSeq;
  dirty = false;
  const hash = location.hash.slice(1) || '/';
  const [path, query] = hash.replace(/^[^/].*$/, '/').split('?');
  const params = new URLSearchParams(query || '');
  setChromeLang(lang);
  walletChanged();
  document.querySelectorAll('[data-nav]').forEach((a) => (a.dataset.nav === path ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = path === '/' || path === '/answer' || path.startsWith('/faq/') ? 'Verified Voices' : `${document.querySelector(`[data-nav="${path}"]`)?.textContent || ''} · Verified Voices`.replace(/^ · /, '');
  // Asked again on the next navigation if the server could not be reached this time.
  if (!info) {
    const r = await api('/api/info');
    if (r.status === 200) info = r.body;
    if (seq !== routeSeq) return;
  }
  netbar(path);
  let m;
  try {
    if ((m = path.match(/^\/task\/(\d+)$/))) return await taskPage(m[1]);
    if ((m = path.match(/^\/results\/(\d+)$/))) return await resultsPage(m[1], params.get('token') || '');
    if (path === '/create') return createPage();
    if (path === '/agents') return agentsPage();
    if (path === '/privacy') return privacyPage();
    if (path === '/evidence') return await evidencePage();
    if ((m = path.match(/^\/faq\/(\w+)$/))) return home(m[1]);
    return home(path === '/answer' ? 'answer' : null);
  } catch (e) {
    mount(msg('bad', String(e.message || e)));
  }
}

// The home page says "testnet" in its own badge; the working pages get this line instead.
function netbar(path) {
  const bar = document.getElementById('netbar');
  bar.hidden = info?.network !== 'testnet' || path === '/' || path === '/answer' || path.startsWith('/faq/');
  document.getElementById('netbartext').textContent = t('net.testnet') + (info?.devIdentities ? ` ${t('net.dev')}` : '');
  if (!T[lang]) { bar.lang = 'en'; } else bar.removeAttribute('lang');
}
// Switching language draws the page again, which would empty a half-filled form or drop a claim
// that is waiting for a signature, so the visitor is asked first.
app.addEventListener('input', (ev) => { if (ev.target.type !== 'checkbox') dirty = true; });
initChrome({ lang, onLang: (l) => {
  if (l === lang) return;
  if (dirty && !confirm(t('lang.confirm'))) return;
  lang = l;
  try { localStorage.setItem('vv-lang', lang); } catch {}
  route();
} });
document.querySelectorAll('[data-wallet]').forEach((b) => b.addEventListener('click', async () => {
  if (wallet.address) return;
  b.disabled = true;
  try { await connectWallet(); } catch (e) { alert(String(e.message || e)); } finally { b.disabled = false; }
}));
window.addEventListener('hashchange', route);
route();
