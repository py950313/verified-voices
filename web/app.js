// Verified Voices web app. Plain ES modules, no build step.
// Everything a task creator wrote is rendered with textContent, never as HTML.

const T = {
  en: {
    'nav.create': 'Create a task', 'nav.agents': 'For AI agents',
    'foot.disclaimer': 'Not an investment or financial service. Answers are linked to a verified, unique ME ID, which does not prove the owner is the one typing right now.',
    'home.title': 'Ask verified humans. Pay them in MEC.',
    'home.lead': 'Every answer comes from a real person with an ME ID, one answer per ID. Countries come from the ID document checked at KYC, so nobody can fake where they are from. Rewards are paid by the contract, on chain.',
    'home.stats': 'Real usage on this network', 'stat.tasks': 'tasks', 'stat.answers': 'verified answers', 'stat.countries': 'countries',
    'net.testnet': 'Testnet: rewards are test MEC with no value.',
    'connect': 'Connect ME Pass', 'connected': 'Connected', 'no_wallet': 'ME Pass extension not found. Install the official Meta Earth Wallet extension (desktop Chrome) and reload.',
    'reward': 'Reward', 'slots': 'Answers', 'deadline': 'Deadline', 'per_answer': 'per answer',
    'checking': 'Checking your ME ID…', 'eligible': 'You can answer this task.',
    'consent.title': 'Before you answer',
    'consent.body': [
      'Collected: your answers, your ME ID number, and the country on your ID document (from the KYC record on chain).',
      'Purpose: to give the task creator anonymous, aggregated results and to stop duplicate answers. The creator sees counts by country and unsigned text answers, never your ME ID or address. Countries with fewer than 5 answers are not shown separately.',
      'The task creator may be outside Taiwan (for example the Meta Earth team).',
      'On chain, it is public that your address claimed this task. Your answers are stored off chain; only a salted hash goes on chain.',
      'Answers are kept for 90 days after the task deadline, then deleted. You can ask for access, correction or deletion at any time.',
      'Attention and consistency questions check answer quality. If they fail twice, the answer is marked low quality and your credit score drops.',
    ],
    'consent.agree': 'I have read this and agree.',
    'submit': 'Submit answers', 'sign_claim': 'Sign and claim', 'retry': 'Some answers look inconsistent or missed an instruction. Please read the highlighted questions again.',
    'low_quality': 'Accepted, but marked low quality: your credit score will drop by 20 when you claim.',
    'claim_ready': 'Answers accepted. Sign one transaction in ME Pass to record your answer and receive the reward. The signature also proves you own this address.',
    'claimed': 'Done. Your answer is recorded on chain.',
    'deny.no_me_id': 'This address has no ME ID. Only ME ID verified people can answer.',
    'deny.kyc_level_too_low': 'This task needs advanced ME ID verification.',
    'deny.region_not_allowed': 'This task is limited to other countries.',
    'deny.credit_too_low': 'Your credit score is below what this task requires.',
    'deny.already_claimed': 'This ME ID has already answered this task.',
    'deny.task_closed': 'This task is closed.', 'deny.task_expired': 'This task has ended.', 'deny.task_full': 'All answers have been collected.',
    'create.title': 'Create a task', 'create.lead': 'Write the questions, set the reward, and pay with ME Pass. The reward is held by the contract; anything unused goes back to you when the task closes.',
    'create.questions': 'Questions (JSON)', 'create.slots': 'Number of answers', 'create.reward': 'Reward per answer (MEC, 0 allowed)', 'create.days': 'Open for (days)',
    'create.regions': 'Only these ID countries (optional, comma separated, e.g. twn,phl)', 'create.pay': 'Pay and create',
    'create.total': 'Total to escrow', 'create.waiting': 'Waiting for the transaction to be confirmed…',
    'create.done': 'Task created. Keep the private results link: it is the only way to see the results.',
    'results.title': 'Results', 'results.exclude': 'Exclude low-quality answers', 'results.byCountry': 'By ID-document country',
    'results.suppressed': 'answers from countries with fewer than {n} answers are counted in the total only.', 'results.close': 'Close and refund unused reward',
    'results.all': 'All answers', 'results.none': 'Not enough answers yet to show a breakdown without identifying anyone (minimum {n}).',
    'results.other': 'Other countries', 'results.unlabelled': 'No country on record', 'results.low': 'low quality',
    'agents.title': 'For AI agents',
  },
  zh: {
    'nav.create': '建立任務', 'nav.agents': '給 AI agent',
    'foot.disclaimer': '本服務不是投資或金融服務。每份答案都綁一個經驗證且唯一的 ME ID，但這不代表當下作答的一定是本人。',
    'home.title': '問經過驗證的真人，用 MEC 付報酬。',
    'home.lead': '每份答案都來自有 ME ID 的真人，一個 ID 只能答一次。國別來自 KYC 審核過的證件，無法謊報。報酬由合約在鏈上發放。',
    'home.stats': '這條鏈上的真實使用量', 'stat.tasks': '個任務', 'stat.answers': '份驗證過的答案', 'stat.countries': '個國家',
    'net.testnet': '測試網：報酬是沒有價值的測試 MEC。',
    'connect': '連接 ME Pass', 'connected': '已連接', 'no_wallet': '找不到 ME Pass 擴充功能。請在桌面版 Chrome 安裝官方 Meta Earth Wallet 擴充後重新整理。',
    'reward': '報酬', 'slots': '名額', 'deadline': '截止', 'per_answer': '每份',
    'checking': '正在查詢你的 ME ID…', 'eligible': '你可以作答這個任務。',
    'consent.title': '作答前請閱讀',
    'consent.body': [
      '蒐集的資料：你的答案、ME ID 編號，以及證件國別（取自鏈上的 KYC 紀錄）。',
      '目的：提供出題方不具名的彙總結果，並防止重複作答。出題方只看得到各國統計和不具名的文字答案，看不到你的 ME ID 或地址。答案少於 5 份的國家不會單獨顯示。',
      '出題方可能在台灣境外（例如 Meta Earth 團隊）。',
      '鏈上會公開「你的地址領取了這個任務」。答案存在鏈下，鏈上只有加鹽的雜湊值。',
      '答案保存到任務截止後 90 天，之後刪除。你隨時可以要求查詢、更正或刪除（個資法第 3 條）。',
      '注意力題與一致性題用來檢查作答品質。連續兩次沒通過，答案會標為低品質，信用分數會被扣分。',
    ],
    'consent.agree': '我已閱讀並同意。',
    'submit': '送出答案', 'sign_claim': '簽署並領取', 'retry': '有些答案前後不一致，或沒照題目指示作答。請重新看一下標示的題目。',
    'low_quality': '已收下，但標為低品質：領取時信用分數會扣 20 分。',
    'claim_ready': '答案已通過。在 ME Pass 簽一筆交易，就會記錄你的作答並發放報酬。這筆簽章同時證明你擁有這個地址。',
    'claimed': '完成，你的作答已記錄在鏈上。',
    'deny.no_me_id': '這個地址沒有 ME ID，只有通過 ME ID 驗證的人能作答。',
    'deny.kyc_level_too_low': '這個任務需要 ME ID 進階認證。',
    'deny.region_not_allowed': '這個任務限定其他國家的證件。',
    'deny.credit_too_low': '你的信用分數低於這個任務的門檻。',
    'deny.already_claimed': '這個 ME ID 已經答過這個任務。',
    'deny.task_closed': '這個任務已關閉。', 'deny.task_expired': '這個任務已截止。', 'deny.task_full': '名額已滿。',
    'create.title': '建立任務', 'create.lead': '寫好題目、設定報酬，用 ME Pass 付款。報酬由合約保管，任務結束時沒用完的會退回給你。',
    'create.questions': '題目（JSON）', 'create.slots': '名額', 'create.reward': '每份報酬（MEC，可以是 0）', 'create.days': '開放天數',
    'create.regions': '只限這些證件國別（選填，用逗號分隔，例如 twn,phl）', 'create.pay': '付款並建立',
    'create.total': '要存入的總額', 'create.waiting': '等待交易確認…',
    'create.done': '任務已建立。請保存私密結果連結，這是看結果的唯一方式。',
    'results.title': '結果', 'results.exclude': '排除低品質答案', 'results.byCountry': '依證件國別',
    'results.suppressed': '份答案來自少於 {n} 份的國家，只計入總數。', 'results.close': '關閉任務並退回未用完的報酬',
    'results.all': '全部答案', 'results.none': '答案還不夠多，無法在不暴露個人的情況下顯示分組（至少 {n} 份）。',
    'results.other': '其他國家', 'results.unlabelled': '未標示國家', 'results.low': '低品質',
    'agents.title': '給 AI agent',
  },
};

let lang = (() => { try { return localStorage.getItem('lang') || (navigator.language.startsWith('zh') ? 'zh' : 'en'); } catch { return 'en'; } })();
const t = (k, vars = {}) => {
  const v = T[lang][k] ?? T.en[k] ?? k;
  return typeof v === 'string' ? v.replace(/\{(\w+)\}/g, (_, n) => vars[n] ?? '') : v;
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
const mount = (...nodes) => app.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false));
const msg = (kind, text) => h('div', { class: `msg ${kind}` }, text);

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body };
}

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
const fmtTime = (s) => new Date(s * 1000).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const regionName = (r) => r === 'other' ? t('results.other') : r === 'me_earth' ? t('results.unlabelled') : r.toUpperCase();

// ---- ME Pass ----
const wallet = { address: null };
async function connectWallet() {
  if (!window.meWallet) throw new Error(t('no_wallet'));
  const r = await window.meWallet.connect(JSON.stringify({ appName: 'Verified Voices' }));
  const a = r?.addressList?.[0];
  wallet.address = typeof a === 'string' ? a : a?.address;
  if (!wallet.address) throw new Error('ME Pass did not return an address');
  return wallet.address;
}
async function execContract(contract, msgObj, funds = []) {
  const p = { initiatingAddress: wallet.address, transactionType: 'ContractExecution', contractAddress: contract, msg: JSON.stringify(msgObj) };
  if (funds.length) p.funds = JSON.stringify(funds);
  const r = await window.meWallet.requestTransaction(JSON.stringify(p));
  if (!r?.txHash) throw new Error(r?.code || r?.message || 'transaction was not sent');
  return r.txHash;
}
function connectBlock(onConnected) {
  const status = h('span', { class: 'muted' });
  const btn = h('button', { onclick: async () => {
    btn.disabled = true;
    try { const a = await connectWallet(); status.textContent = `${t('connected')}: ${a}`; status.className = 'mono'; btn.hidden = true; await onConnected(a); }
    catch (e) { status.replaceWith(msg('bad', e.message)); btn.disabled = false; }
  } }, t('connect'));
  if (wallet.address) queueMicrotask(() => onConnected(wallet.address));
  return h('div', { class: 'row' }, wallet.address ? h('span', { class: 'mono' }, `${t('connected')}: ${wallet.address}`) : btn, status);
}

let info = null;

// ---- pages ----
async function home() {
  const s = (await api('/api/stats')).body;
  mount(
    h('h1', {}, t('home.title')),
    h('p', {}, t('home.lead')),
    h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/create' }, t('nav.create')), h('a', { href: '#/agents' }, t('nav.agents'))),
    h('h2', {}, t('home.stats')),
    h('div', { class: 'grid' },
      h('div', { class: 'card' }, h('div', { class: 'stat' }, s.tasks ?? 0), t('stat.tasks')),
      h('div', { class: 'card' }, h('div', { class: 'stat' }, s.verified_answers ?? 0), t('stat.answers')),
      h('div', { class: 'card' }, h('div', { class: 'stat' }, s.countries ?? 0), t('stat.countries'))),
    h('p', { class: 'muted' }, 'Contract: ', h('span', { class: 'mono' }, s.contract || '-'), ` (${s.network})`),
  );
}

async function taskPage(id) {
  const r = await api(`/api/tasks/${id}`);
  if (r.status !== 200) return mount(msg('bad', r.body.error || 'not found'));
  const task = r.body;
  const area = h('div');
  mount(
    h('h1', {}, task.title),
    task.description ? h('p', {}, task.description) : null,
    h('div', { class: 'grid' },
      h('div', { class: 'card' }, h('div', { class: 'muted' }, t('reward')), h('strong', {}, fmtMec(task.reward_per_slot_umec)), ' ', t('per_answer')),
      h('div', { class: 'card' }, h('div', { class: 'muted' }, t('slots')), h('strong', {}, `${task.claimed} / ${task.slots}`)),
      h('div', { class: 'card' }, h('div', { class: 'muted' }, t('deadline')), h('strong', {}, fmtTime(task.deadline)))),
    connectBlock(async (address) => {
      area.replaceChildren(msg('', t('checking')));
      const e = (await api(`/api/tasks/${id}/eligibility`, { method: 'POST', body: JSON.stringify({ address }) })).body;
      if (!e.eligible) return area.replaceChildren(msg('bad', t(`deny.${e.reason}`) || e.reason || e.error));
      area.replaceChildren(answerForm(task, address));
    }),
    area,
  );
}

function answerForm(task, address) {
  const form = h('form', { class: 'card' });
  const status = h('div');
  const qEls = {};
  for (const q of task.questions) {
    const box = h('div', { class: 'q' }, h('label', {}, q.text));
    if (q.type === 'choice') q.options.forEach((o, i) => box.append(h('label', { class: 'opt' }, h('input', { type: 'radio', name: q.id, value: String(i), required: true }), o)));
    else box.append(h('textarea', { name: q.id, required: true, maxlength: String(q.maxLength || 1000) }));
    qEls[q.id] = box;
    form.append(box);
  }
  const consent = h('input', { type: 'checkbox', required: true });
  form.append(
    h('div', { class: 'consent card' }, h('strong', {}, t('consent.title')), h('ul', {}, t('consent.body').map((x) => h('li', {}, x))), h('label', { class: 'opt' }, consent, t('consent.agree'))),
    h('button', { type: 'submit' }, t('submit')), status,
  );
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const answers = {};
    for (const q of task.questions) answers[q.id] = q.type === 'choice' ? Number(fd.get(q.id)) : String(fd.get(q.id) || '');
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    Object.values(qEls).forEach((e) => e.classList.remove('flag'));
    const r = await api(`/api/tasks/${task.task_id}/submit`, { method: 'POST', body: JSON.stringify({ address, answers, consent: consent.checked }) });
    if (r.status === 422 && r.body.retry) {
      r.body.problems.forEach((p) => qEls[p]?.classList.add('flag'));
      status.replaceChildren(msg('warn', t('retry')));
      btn.disabled = false;
      return;
    }
    if (r.status !== 200) { status.replaceChildren(msg('bad', r.body.error || 'error')); btn.disabled = false; return; }
    const claimBtn = h('button', { type: 'button', onclick: async () => {
      claimBtn.disabled = true;
      try {
        const tx = await execContract(r.body.contract, r.body.msg);
        await new Promise((ok) => setTimeout(ok, 6000));
        await api(`/api/tasks/${task.task_id}/claimed`, { method: 'POST', body: '{}' });
        form.replaceWith(h('div', { class: 'card' }, msg('ok', t('claimed')), h('div', { class: 'mono' }, `tx ${tx}`)));
      } catch (e) { status.append(msg('bad', String(e.message || e))); claimBtn.disabled = false; }
    } }, t('sign_claim'));
    btn.hidden = true;
    status.replaceChildren(r.body.low_quality ? msg('warn', t('low_quality')) : null, msg('ok', t('claim_ready')), claimBtn);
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

function createPage() {
  const q = h('textarea', { class: 'code' }, JSON.stringify(TEMPLATE, null, 2));
  const slots = h('input', { type: 'number', min: '1', max: '10000', value: '20' });
  const reward = h('input', { value: '0.01' });
  const days = h('input', { type: 'number', min: '1', max: '90', value: '7' });
  const regions = h('input', { placeholder: 'twn,phl' });
  const total = h('div', { class: 'muted' });
  const status = h('div');
  const upd = () => { try { total.textContent = `${t('create.total')}: ${fmtMec((BigInt(toUmec(reward.value)) * BigInt(slots.value || 0)).toString())}`; } catch { total.textContent = ''; } };
  slots.oninput = reward.oninput = upd; upd();
  const pay = h('button', { type: 'button', disabled: true, onclick: async () => {
    pay.disabled = true;
    try {
      const def = JSON.parse(q.value);
      const reg = regions.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (reg.length) def.conditions = { ...(def.conditions || {}), regions: reg };
      const order = await api('/api/orders', { method: 'POST', body: JSON.stringify({ source: 'web', task: def, slots: Number(slots.value), reward_per_slot_umec: toUmec(reward.value), deadline: Math.floor(Date.now() / 1000) + Number(days.value) * 86400 }) });
      if (order.status !== 402) throw new Error(order.body.error || 'order failed');
      const o = order.body;
      const tx = await execContract(o.payment.contract, o.payment.msg, o.payment.funds);
      status.replaceChildren(msg('', `${t('create.waiting')} ${tx}`));
      for (let i = 0; i < 20; i++) {
        await new Promise((ok) => setTimeout(ok, 5000));
        const c = await api(o.confirm.path, { method: 'POST', body: JSON.stringify({ secret: o.secret }) });
        if (c.status === 200) {
          return status.replaceChildren(msg('ok', t('create.done')),
            h('p', {}, 'Share: ', h('a', { href: c.body.task_url }, c.body.task_url)),
            h('p', {}, 'Private results: ', h('a', { href: c.body.results_url }, c.body.results_url)));
        }
        if (c.status !== 402) throw new Error(c.body.error || 'confirm failed');
      }
      throw new Error('timed out waiting for the payment');
    } catch (e) { status.append(msg('bad', String(e.message || e))); pay.disabled = false; }
  } }, t('create.pay'));
  mount(
    h('h1', {}, t('create.title')), h('p', {}, t('create.lead')),
    h('div', { class: 'card' },
      h('label', {}, t('create.questions')), q,
      h('p', { class: 'muted' }, 'choice: options[], optional attention {expected}, consistency {group, key[]}. text: free answer.'),
      h('div', { class: 'grid' }, h('div', {}, h('label', {}, t('create.slots')), slots), h('div', {}, h('label', {}, t('create.reward')), reward), h('div', {}, h('label', {}, t('create.days')), days)),
      h('label', {}, t('create.regions')), regions, total),
    connectBlock(async () => { pay.disabled = false; }), h('p'), pay, status,
  );
}

async function resultsPage(id, token, excludeLow = false) {
  const r = await api(`/api/tasks/${id}/results?exclude_low=${excludeLow ? 1 : 0}`, { headers: { 'x-task-token': token } });
  if (r.status !== 200) return mount(msg('bad', r.body.error || 'error'));
  const d = r.body;
  const qs = Object.fromEntries(d.questions.map((q) => [q.id, q]));
  const toggle = h('input', { type: 'checkbox', checked: excludeLow, onchange: () => resultsPage(id, token, toggle.checked) });
  const groupView = (g) => h('div', { class: 'card' },
    h('h2', {}, g.group === 'all' ? t('results.all') : regionName(g.group), ` (${g.n})`),
    d.questions.map((q) => q.type === 'choice'
      ? h('div', {}, h('strong', {}, q.text), h('table', {}, q.options.map((o, i) => {
          const n = g.choices[q.id][i];
          return h('tr', {}, h('td', {}, o), h('td', { style: 'width:45%' }, h('div', { class: 'bar', style: `width:${g.n ? (100 * n) / g.n : 0}%` })), h('td', {}, String(n)));
        })))
      : h('div', {}, h('strong', {}, q.text), h('ul', { class: 'texts' }, (g.texts[q.id] || []).map((x) => h('li', {}, x))))));
  const closeBtn = h('button', { class: 'secondary', onclick: async () => {
    try {
      if (!wallet.address) await connectWallet();
      const c = (await api(`/api/tasks/${id}/close-msg`, { headers: { 'x-task-token': token } })).body;
      const tx = await execContract(c.contract, c.msg);
      closeBtn.replaceWith(msg('ok', `tx ${tx}`));
    } catch (e) { closeBtn.after(msg('bad', String(e.message || e))); }
  } }, t('results.close'));
  mount(
    h('h1', {}, `${t('results.title')}: ${d.title}`),
    h('p', { class: 'muted' }, `${d.total} / ${d.chain.slots} · ${d.lowQuality} ${t('results.low')} · ${d.chain.status} · escrow ${fmtMec(d.chain.escrow)}`),
    h('label', { class: 'opt' }, toggle, t('results.exclude')),
    d.overall ? groupView(d.overall) : msg('warn', t('results.none', { n: d.minGroup })),
    d.groups.length ? h('h2', {}, t('results.byCountry')) : null,
    d.groups.map(groupView),
    d.suppressed ? h('p', { class: 'muted' }, `${d.suppressed} ${t('results.suppressed', { n: d.minGroup })}`) : null,
    d.chain.status === 'open' ? closeBtn : null,
  );
}

function agentsPage() {
  const base = location.origin;
  mount(
    h('h1', {}, t('agents.title')),
    h('p', {}, 'Agents create tasks over HTTP with a 402 Payment Required step, or through the MCP server in the repository (tools: create_task, get_task_status, get_results, close_task).'),
    h('pre', {}, `POST ${base}/api/orders
{ "task": { "title": "...", "questions": [...] },
  "slots": 20, "reward_per_slot_umec": "1000000", "deadline": <unix seconds> }

-> 402 { "order_id", "secret",
         "payment": { "contract", "msg": { "create_task": {..., "order_commit": sha256(secret)} }, "funds" } }

Sign MsgExecuteContract with your own key, then:
POST ${base}/api/orders/<order_id>/confirm  { "secret": "..." }
-> 200 { "task_id", "token", "results_url" }

GET ${base}/api/tasks/<id>/results  (header x-task-token: <token>)`),
    h('p', { class: 'muted' }, 'The payment is verified from contract state, not from a transaction hash, and only the holder of the secret can turn it into a results token.'),
  );
}

// ---- router ----
async function route() {
  const hash = location.hash.slice(1) || '/';
  const [path, query] = hash.split('?');
  const params = new URLSearchParams(query || '');
  document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.getElementById('lang').textContent = lang === 'zh' ? 'English' : '中文';
  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
  let m;
  try {
    if ((m = path.match(/^\/task\/(\d+)$/))) return await taskPage(m[1]);
    if ((m = path.match(/^\/results\/(\d+)$/))) return await resultsPage(m[1], params.get('token') || '');
    if (path === '/create') return createPage();
    if (path === '/agents') return agentsPage();
    return await home();
  } catch (e) {
    mount(msg('bad', String(e.message || e)));
  }
}

document.getElementById('lang').addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh';
  try { localStorage.setItem('lang', lang); } catch {}
  route();
});
window.addEventListener('hashchange', route);
function netbar() {
  const bar = document.getElementById('netbar');
  bar.hidden = info?.network !== 'testnet';
  bar.textContent = t('net.testnet') + (info?.devIdentities ? ' DEVELOPMENT IDENTITIES ACTIVE.' : '');
}
info = (await api('/api/info')).body;
window.addEventListener('hashchange', netbar);
document.getElementById('lang').addEventListener('click', netbar);
netbar();
route();
