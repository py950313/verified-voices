// Verified Voices web app. Plain ES modules, no build step.
// Everything a task creator wrote is rendered with textContent, never as HTML.

const T = {
  en: {
    'nav.create': 'Create a task', 'nav.agents': 'For AI agents',
    'foot.disclaimer': 'Not an investment or financial service. Answers are linked to a verified, unique ME ID, which does not prove the owner is the one typing right now.',
    'home.title': 'Ask verified humans. Pay them in MEC.',
    'home.lead': 'Every answer comes from a real person with an ME ID, one answer per ID. Countries come from the ID document checked at KYC, so nobody can fake where they are from. Rewards are paid by the contract, on chain.',
    'home.stats': 'Real usage on this network', 'home.stats.test': 'Usage on the test network (demo identities allowed)', 'stat.answers.test': 'paid answers', 'stat.tasks': 'tasks', 'stat.answers': 'verified answers', 'stat.countries': 'countries',
    'net.testnet': 'Testnet: rewards are test MEC with no value.',
    'connect': 'Connect ME Pass', 'connected': 'Connected', 'no_wallet': 'ME Pass extension not found. Install the official ME Pass extension (listed as "Meta Earth Wallet" in the Chrome Web Store, desktop Chrome) and reload.',
    'reward': 'Reward', 'slots': 'Answers', 'deadline': 'Deadline', 'per_answer': 'per answer',
    'checking': 'Checking your ME ID…', 'eligible': 'You can answer this task.',
    'consent.title': 'Before you answer',
    'consent.body': [
      'Collected: your answers, your ME ID number, and the country on your ID document (from the KYC record on chain).',
      'Purpose: to give the task creator anonymous, aggregated results and to stop duplicate answers. The creator sees counts by country and unsigned text answers, never your ME ID or address. Countries with fewer than {n} answers are not shown separately.',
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
    'deny.dev_identity_not_on_chain': 'This is a demo identity. The contract now checks ME IDs on chain, so only real ME IDs can answer.',
    'deny.region_not_allowed': 'This task is limited to other countries.',
    'deny.credit_too_low': 'Your credit score is below what this task requires.',
    'deny.already_claimed': 'This ME ID has already answered this task.',
    'deny.task_closed': 'This task is closed.', 'deny.task_expired': 'This task has ended.', 'deny.task_full': 'All answers have been collected.',
    'create.title': 'Create a task', 'create.lead': 'Write the questions, set the reward, and pay with ME Pass. The reward is held by the contract; anything unused goes back to you when the task closes.',
    'create.questions': 'Questions (JSON)', 'create.slots': 'Number of answers', 'create.reward': 'Reward per answer (MEC, 0 allowed)', 'create.days': 'Open for (days)',
    'create.regions': 'Only these ID countries (optional, comma separated, e.g. twn,phl)', 'create.pay': 'Pay and create',
    'create.total': 'Total to escrow', 'create.waiting': 'Waiting for the transaction to be confirmed…',
    'create.done': 'Task created. Keep the private results link: it is the only way to see the results.',
    'results.title': 'Results', 'results.exclude': 'Exclude low-quality answers', 'results.exclude_refused': 'Not applied: so few low-quality answers that comparing the two views would reveal what those people answered. It works once there are none or at least {n} in each country.', 'results.byCountry': 'By ID-document country',
    'results.suppressed': 'answers from countries with fewer than {n} answers are counted in the total only.', 'results.close': 'Close and refund unused reward', 'results.closed_refund': 'Task closed; {amount} returned to your wallet.',
    'results.all': 'All answers', 'results.none': 'Not enough answers yet to show a breakdown without identifying anyone (minimum {n}).',
    'results.other': 'Other countries', 'results.unlabelled': 'No country on record', 'results.low': 'low quality',
    'agents.title': 'For AI agents',
    'nav.evidence': 'On-chain record',
    'consent.ai': 'If the task creator asks for an AI summary, text answers have contact details and ID numbers removed and are then processed by an AI service (Anthropic, USA) to produce the summary. They are not used to train models.',
    'chainid.on': 'The contract checks every respondent\'s ME ID on ME Hub itself before paying.',
    'chainid.off': 'ME IDs are checked by the backend, which signs each claim; the contract verifies that signature.',
    'ai.title': 'AI summary of text answers', 'ai.make': 'Summarise with AI', 'ai.making': 'Summarising…',
    'ai.overall': 'Across all answers', 'ai.mentions': 'answers', 'ai.cached': 'Saved summary of {n} answers',
    'ai.note': 'Made from de-identified text of groups shown above. Check against the answers before acting on it.',
    'ai.skipped': '{n} answers were given before the AI notice was shown and are not included.', 'ai.retry': 'Try again',
    'ev.title': 'On-chain record', 'ev.lead': 'Everything below is read from ME Hub, not from our database.',
    'ev.contract': 'Contract', 'ev.tasks': 'Tasks', 'ev.claims': 'Paid answers (claims)', 'ev.txs': 'Recent transactions',
    'ev.task': 'Task', 'ev.status': 'Status', 'ev.answers': 'Answers', 'ev.reward': 'Reward', 'ev.action': 'Action', 'ev.time': 'Time', 'ev.tx': 'Transaction',
    'ev.txs.none': 'No transactions yet.', 'ev.txs.unavailable': 'The node did not return the transaction list. The numbers above still come from the contract.', 'ev.latest': 'Showing the latest {n} tasks.',
    'home.evidence': 'See the on-chain record',
    'deny.me_id_inactive': 'The ME ID of this address is not active.',
    'deny.contract_paused': 'Answering is paused for now. Please come back later.',
    'results.shown': 'Answers in the groups shown',
    'err.network': 'Cannot reach the server. Check your connection and try again.',
    'err.busy': 'Too many requests. Wait a minute and try again.',
    'err.chain': 'ME Hub could not be reached just now. Try again in a moment.',
    'err.task_not_found': 'This task does not exist on this site.',
    'err.token': 'This results link is not valid. Use the full private link you got when the task was created.',
    'err.generic': 'Something went wrong. Try again.',
    'try_again': 'Try again',
    'wallet.rejected': 'The request was declined in ME Pass.',
    'wallet.no_address': 'ME Pass did not return an address.',
    'wallet.failed': 'ME Pass reported an error',
    'wallet.timeout': 'ME Pass did not answer in time. If it is locked, open ME Pass, unlock it and try again.',
    'wallet.waiting': 'Waiting for ME Pass: check its window. If it asks for your password, unlock it there.',
    'claim.expired': 'The claim was not signed in time and is no longer valid. Submit your answers again.',
    'lang.confirm': 'Changing the language reloads this page and clears what you have entered. Continue?',
    'net.dev': 'Demo identities are active.',
    'status.open': 'open', 'status.closed': 'closed', 'results.escrow': 'in escrow',
    'create.hint': 'choice: options[], optional attention {expected}, consistency {group, key[]}. text: free answer.',
    'create.bad_json': 'The questions are not valid JSON', 'create.bad_reward': 'The reward must be a number of MEC with at most 8 decimals.',
    'create.share': 'Link for respondents', 'create.private': 'Private results link',
    'create.pending': 'The payment was sent, but the task is not confirmed on chain yet. Before paying again, look at the transaction in ME Pass; if it went through, check again here to get your results link.',
    'create.check': 'Check again',
    'create.discard': 'Discard this order',
    'create.discard_confirm': 'Forget this order? If its payment went through, the results link can no longer be retrieved here.',
    'create.bad_slots': 'Answers wanted must be a whole number from 1 to 10000.',
    'create.bad_days': 'Days open must be a whole number from 1 to 90.',
    'b.title': 'Task title', 'b.desc': 'Short description (optional)', 'b.q': 'Question {n}',
    'b.type.choice': 'Multiple choice', 'b.type.text': 'Free text', 'b.text': 'Question text',
    'b.options': 'Options, one per line', 'b.attention': 'Attention check', 'b.attention.none': 'No: an ordinary question',
    'b.attention.is': 'Yes: the right answer is "{o}"', 'b.consistency': 'Consistency check, group "{g}"',
    'b.add.choice': 'Multiple choice', 'b.add.text': 'Free text', 'b.add.attention': 'Attention check',
    'b.add': 'Add a question', 'b.attention.text': 'To show you are reading, choose "{o}".', 'b.attention.opts': 'Red|Blue|Green',
    'b.up': 'Move up', 'b.down': 'Move down', 'b.remove': 'Remove',
    'b.json': 'Edit as JSON (advanced)', 'b.form': 'Back to the form',
    'b.json.unsupported': 'This JSON uses settings the form cannot show, so it stays in JSON.',
    'b.need.title': 'Give the task a title.', 'b.need.questions': 'Add at least one question.',
    'b.need.text': 'Question {n} has no text.', 'b.need.options': 'Question {n} needs at least two options.',
    'b.tip': 'Add one attention check: a respondent who fails the checks twice is marked low quality and loses credit.',
    'b.section.q': 'Questions', 'b.section.pay': 'Reward and audience',
    'step.label': 'Progress', 'step.order': 'Prepare the order', 'step.sign': 'Confirm in ME Pass', 'step.chain': 'Recorded on chain', 'step.done': 'Done',
    'wallet.connect': 'Connect ME Pass', 'wallet.short': 'ME Pass',
    'f1.t': 'One ME ID, one answer', 'f1.d': 'Each respondent has passed ME ID KYC, and the contract pays one answer per ID and per address.',
    'f2.t': 'Country from the ID document', 'f2.d': 'Results are grouped by the country the KYC issuer wrote on chain, which nobody can fake.',
    'f3.t': 'Paid by the contract', 'f3.d': 'Rewards sit in escrow on ME Hub and are paid when a respondent claims; what is left goes back to you.',
    'how.title': 'How it works', 'how.1': 'Write the questions and set a reward per answer.', 'how.2': 'Pay with ME Pass; the contract holds the reward.',
    'how.3': 'Share the link. Verified people answer and claim their reward.', 'how.4': 'Read the results by country, with small groups hidden.',
    'answer.empty': 'Please write an answer (spaces alone do not count).',
    'claim.confirming': 'Transaction sent. Waiting for ME Hub to confirm it…',
    'claim.unconfirmed': 'The transaction was sent but is not confirmed on chain yet. Check it in ME Pass; if it failed, open this task again.',
    'agents.lead': 'Agents create tasks over HTTP with a 402 Payment Required step, or through the MCP server in the repository (tools: create_task, get_task_status, get_results, close_task, budget_status).',
    'agents.note': 'The payment is verified from contract state, not from a transaction hash, and only the holder of the secret can turn it into a results token.',
  },
  zh: {
    'nav.create': '建立任務', 'nav.agents': '給 AI agent',
    'foot.disclaimer': '本服務不是投資或金融服務。每份答案都綁一個經驗證且唯一的 ME ID，但這不代表當下作答的一定是本人。',
    'home.title': '問經過驗證的真人，用 MEC 付報酬。',
    'home.lead': '每份答案都來自有 ME ID 的真人，一個 ID 只能答一次。國別來自 KYC 審核過的證件，無法謊報。報酬由合約在鏈上發放。',
    'home.stats': '這條鏈上的真實使用量', 'home.stats.test': '測試網上的使用量（可能含示範身分）', 'stat.answers.test': '份已發放報酬的答案', 'stat.tasks': '個任務', 'stat.answers': '份驗證過的答案', 'stat.countries': '個國家',
    'net.testnet': '測試網：報酬是沒有價值的測試 MEC。',
    'connect': '連接 ME Pass', 'connected': '已連接', 'no_wallet': '找不到 ME Pass 擴充功能。請在桌面版 Chrome 安裝官方 ME Pass 擴充（Chrome 商店名稱為 Meta Earth Wallet）後重新整理。',
    'reward': '報酬', 'slots': '名額', 'deadline': '截止', 'per_answer': '每份',
    'checking': '正在查詢你的 ME ID…', 'eligible': '你可以作答這個任務。',
    'consent.title': '作答前請閱讀',
    'consent.body': [
      '蒐集的資料：你的答案、ME ID 編號，以及證件國別（取自鏈上的 KYC 紀錄）。',
      '目的：提供出題方不具名的彙總結果，並防止重複作答。出題方只看得到各國統計和不具名的文字答案，看不到你的 ME ID 或地址。答案少於 {n} 份的國家不會單獨顯示。',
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
    'deny.dev_identity_not_on_chain': '這是示範身分。合約目前會在鏈上查核 ME ID，只有真實的 ME ID 能作答。',
    'deny.region_not_allowed': '這個任務限定其他國家的證件。',
    'deny.credit_too_low': '你的信用分數低於這個任務的門檻。',
    'deny.already_claimed': '這個 ME ID 已經答過這個任務。',
    'deny.task_closed': '這個任務已關閉。', 'deny.task_expired': '這個任務已截止。', 'deny.task_full': '名額已滿。',
    'create.title': '建立任務', 'create.lead': '寫好題目、設定報酬，用 ME Pass 付款。報酬由合約保管，任務結束時沒用完的會退回給你。',
    'create.questions': '題目（JSON）', 'create.slots': '名額', 'create.reward': '每份報酬（MEC，可以是 0）', 'create.days': '開放天數',
    'create.regions': '只限這些證件國別（選填，用逗號分隔，例如 twn,phl）', 'create.pay': '付款並建立',
    'create.total': '要存入的總額', 'create.waiting': '等待交易確認…',
    'create.done': '任務已建立。請保存私密結果連結，這是看結果的唯一方式。',
    'results.title': '結果', 'results.exclude': '排除低品質答案', 'results.exclude_refused': '未套用：低品質答案太少，兩種檢視一比對就會看出那幾個人的答案。每個國家都沒有或至少 {n} 筆時才能排除。', 'results.byCountry': '依證件國別',
    'results.suppressed': '份答案來自少於 {n} 份的國家，只計入總數。', 'results.close': '關閉任務並退回未用完的報酬', 'results.closed_refund': '任務已關閉，{amount} 已退回你的錢包。',
    'results.all': '全部答案', 'results.none': '答案還不夠多，無法在不暴露個人的情況下顯示分組（至少 {n} 份）。',
    'results.other': '其他國家', 'results.unlabelled': '未標示國家', 'results.low': '低品質',
    'agents.title': '給 AI agent',
    'nav.evidence': '鏈上紀錄',
    'consent.ai': '如果出題方要求 AI 摘要，文字答案會先移除聯絡方式與證號，再交給 AI 服務（Anthropic，美國）整理成摘要，不會用來訓練模型。',
    'chainid.on': '合約在發放報酬前，會自己到 ME Hub 查核每位作答者的 ME ID。',
    'chainid.off': 'ME ID 由後端查核並簽署證明，合約驗證這份簽章。',
    'ai.title': 'AI 整理文字答案', 'ai.make': '用 AI 整理', 'ai.making': '整理中…',
    'ai.overall': '全部答案', 'ai.mentions': '份提到', 'ai.cached': '已儲存的摘要（{n} 份答案）',
    'ai.note': '只用上方已顯示分組的去識別化文字整理。採取行動前請對照原始答案。',
    'ai.skipped': '有 {n} 份答案是在顯示 AI 告知之前作答的，沒有納入。', 'ai.retry': '再試一次',
    'ev.title': '鏈上紀錄', 'ev.lead': '以下資料都直接從 ME Hub 讀取，不是來自我們的資料庫。',
    'ev.contract': '合約', 'ev.tasks': '任務數', 'ev.claims': '已發放報酬的答案（領取）', 'ev.txs': '最近的交易',
    'ev.task': '任務', 'ev.status': '狀態', 'ev.answers': '答案', 'ev.reward': '報酬', 'ev.action': '動作', 'ev.time': '時間', 'ev.tx': '交易',
    'ev.txs.none': '還沒有交易。', 'ev.txs.unavailable': '節點沒有回傳交易列表。上面的數字仍然直接來自合約。', 'ev.latest': '只列出最新的 {n} 個任務。',
    'home.evidence': '查看鏈上紀錄',
    'deny.me_id_inactive': '這個地址的 ME ID 目前不是有效狀態。',
    'deny.contract_paused': '目前暫停作答，請稍後再來。',
    'results.shown': '已顯示分組的答案',
    'err.network': '連不上伺服器，請檢查網路後再試一次。',
    'err.busy': '請求太頻繁，請等一分鐘再試。',
    'err.chain': '目前連不上 ME Hub，請稍後再試。',
    'err.task_not_found': '這個網站上沒有這個任務。',
    'err.token': '這個結果連結無效。請使用建立任務時拿到的完整私密連結。',
    'err.generic': '發生錯誤，請再試一次。',
    'try_again': '再試一次',
    'wallet.rejected': '這次請求在 ME Pass 被拒絕了。',
    'wallet.no_address': 'ME Pass 沒有回傳地址。',
    'wallet.failed': 'ME Pass 回報錯誤',
    'wallet.timeout': 'ME Pass 沒有及時回應。如果錢包鎖著，請打開 ME Pass 解鎖後再試一次。',
    'wallet.waiting': '等待 ME Pass：請看它跳出的視窗；如果要求輸入密碼，請在那裡解鎖。',
    'claim.expired': '沒有在時限內簽署，這次領取已經失效。請再送出一次答案。',
    'lang.confirm': '切換語言會重新載入這一頁，已填的內容會清空。要繼續嗎？',
    'net.dev': '目前啟用示範身分。',
    'status.open': '開放中', 'status.closed': '已關閉', 'results.escrow': '合約保管中',
    'create.hint': 'choice 題：options[]，可加 attention {expected}（注意力題）或 consistency {group, key[]}（一致性題）。text 題：自由作答。',
    'create.bad_json': '題目不是有效的 JSON', 'create.bad_reward': '報酬必須是數字（MEC），最多 8 位小數。',
    'create.share': '給作答者的連結', 'create.private': '私密結果連結',
    'create.pending': '付款已送出，但鏈上還沒確認到這個任務。再付一次之前，請先在 ME Pass 查看那筆交易；如果交易已經成功，在這裡再查一次就能拿到結果連結。',
    'create.check': '再查一次',
    'create.discard': '放棄這筆訂單',
    'create.discard_confirm': '要忘掉這筆訂單嗎？如果付款其實成功了，這裡就無法再取得結果連結。',
    'create.bad_slots': '名額必須是 1 到 10000 的整數。',
    'create.bad_days': '開放天數必須是 1 到 90 的整數。',
    'b.title': '任務標題', 'b.desc': '簡短說明（選填）', 'b.q': '第 {n} 題',
    'b.type.choice': '單選題', 'b.type.text': '開放式回答', 'b.text': '題目',
    'b.options': '選項，一行一個', 'b.attention': '注意力題', 'b.attention.none': '否：一般題目',
    'b.attention.is': '是：正確答案為「{o}」', 'b.consistency': '一致性檢查，群組「{g}」',
    'b.add.choice': '單選題', 'b.add.text': '開放式回答', 'b.add.attention': '注意力題',
    'b.add': '新增題目', 'b.attention.text': '為了確認你有在看題目，請選「{o}」。', 'b.attention.opts': '紅色|藍色|綠色',
    'b.up': '上移', 'b.down': '下移', 'b.remove': '刪除',
    'b.json': '用 JSON 編輯（進階）', 'b.form': '回到表單',
    'b.json.unsupported': '這段 JSON 有表單無法顯示的設定，所以維持 JSON 編輯。',
    'b.need.title': '請填任務標題。', 'b.need.questions': '至少要有一題。',
    'b.need.text': '第 {n} 題沒有題目文字。', 'b.need.options': '第 {n} 題至少要有兩個選項。',
    'b.tip': '建議加一題注意力題：檢查連續失敗兩次的作答會標成低品質，並扣信用分數。',
    'b.section.q': '題目', 'b.section.pay': '報酬與對象',
    'step.label': '進度', 'step.order': '建立訂單', 'step.sign': '在 ME Pass 確認', 'step.chain': '寫入鏈上', 'step.done': '完成',
    'wallet.connect': '連接 ME Pass', 'wallet.short': 'ME Pass',
    'f1.t': '一個 ME ID 只答一次', 'f1.d': '每位作答者都通過 ME ID 的 KYC，合約對同一個 ID、同一個地址只付一次報酬。',
    'f2.t': '國別來自證件', 'f2.d': '結果依 KYC 機構寫上鏈的證件國別分組，作答者無法謊報。',
    'f3.t': '報酬由合約發放', 'f3.d': '報酬存在 ME Hub 的合約裡，作答者領取時由合約付款；沒用完的退回給你。',
    'how.title': '怎麼運作', 'how.1': '寫好題目，設定每份答案的報酬。', 'how.2': '用 ME Pass 付款，報酬由合約保管。',
    'how.3': '分享連結，通過驗證的真人作答並領取報酬。', 'how.4': '依國別看結果，人數太少的分組會自動隱藏。',
    'answer.empty': '請填寫答案（只有空白不算）。',
    'claim.confirming': '交易已送出，等待 ME Hub 確認…',
    'claim.unconfirmed': '交易已送出，但鏈上還沒確認。請在 ME Pass 查看；如果失敗了，請重新打開這個任務。',
    'agents.lead': 'Agent 可以透過 HTTP 建立任務（中間有一步 402 Payment Required），也可以用 repo 裡的 MCP server（工具：create_task、get_task_status、get_results、close_task、budget_status）。',
    'agents.note': '付款是從合約狀態驗證的，不看交易雜湊；只有持有 secret 的人能換到結果 token。',
  },
};

let lang = (() => {
  let saved = null;
  try { saved = localStorage.getItem('lang'); } catch {}
  return saved === 'zh' || saved === 'en' ? saved : navigator.language.startsWith('zh') ? 'zh' : 'en';
})();
const t = (k, vars = {}) => {
  const v = T[lang][k] ?? T.en[k] ?? k;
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
const mount = (...nodes) => app.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false));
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
const fmtTime = (s) => new Date(s * 1000).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const regionName = (r) => r === 'other' ? t('results.other') : r === 'me_earth' ? t('results.unlabelled') : r.toUpperCase();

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
  const b = document.getElementById('wallet');
  if (b) {
    b.textContent = wallet.address ? `${wallet.address.slice(0, 7)}…${wallet.address.slice(-4)}` : t('wallet.connect');
    b.classList.toggle('on', !!wallet.address);
    b.title = wallet.address || '';
  }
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
async function home() {
  const seq = routeSeq;
  const r = await api('/api/stats');
  if (seq !== routeSeq) return;
  if (r.status !== 200) return mount(h('h1', {}, t('home.title')), msg('bad', errText(r)));
  const s = r.body;
  // Testnet answers may come from labelled development identities, so they are not called verified.
  const real = s.network === 'mainnet';
  const feature = (icon, k) => h('div', { class: 'feature' }, svgIcon(icon), h('h3', {}, t(`${k}.t`)), h('p', {}, t(`${k}.d`)));
  mount(
    h('section', { class: 'hero' },
      h('h1', {}, t('home.title')),
      h('p', { class: 'lead' }, t('home.lead')),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/create' }, t('nav.create')), h('a', { class: 'btn ghost', href: '#/agents' }, t('nav.agents')))),
    h('div', { class: 'features' }, feature('id', 'f1'), feature('globe', 'f2'), feature('coins', 'f3')),
    h('h2', {}, t(real ? 'home.stats' : 'home.stats.test')),
    h('div', { class: 'stats' },
      h('div', { class: 'card' }, h('div', { class: 'stat' }, s.tasks ?? 0), h('div', { class: 'muted' }, t('stat.tasks'))),
      h('div', { class: 'card' }, h('div', { class: 'stat' }, s.verified_answers ?? 0), h('div', { class: 'muted' }, t(real ? 'stat.answers' : 'stat.answers.test'))),
      h('div', { class: 'card' }, h('div', { class: 'stat' }, s.countries ?? 0), h('div', { class: 'muted' }, t('stat.countries')))),
    h('h2', {}, t('how.title')),
    h('ol', { class: 'how' }, [1, 2, 3, 4].map((n) => h('li', {}, t(`how.${n}`)))),
    h('div', { class: 'card chain' },
      h('p', {}, `${t('ev.contract')}: `, explorerLink(info?.explorer, 'accountDetails', s.contract || '-'), ` (${s.network})`),
      h('p', { class: 'muted' }, t(info?.chainIdentity ? 'chainid.on' : 'chainid.off')),
      h('a', { href: '#/evidence' }, t('home.evidence'))),
  );
}

// Outline icons (Lucide shapes, ISC license, see THIRD_PARTY_NOTICES.md), decorative: the heading next to each says the same thing.
const ICONS = {
  id: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h2M15 12h2M7 16h10"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82"/>',
};
function svgIcon(name) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'icon' })) el.setAttribute(k, v);
  el.innerHTML = ICONS[name];
  return el;
}

const explorerLink = (base, kind, value, label = value) =>
  base ? h('a', { href: `${base}/${kind}/${value}`, target: '_blank', rel: 'noopener', class: 'mono' }, label) : h('span', { class: 'mono' }, label);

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
      h('div', { class: 'card' }, h('div', { class: 'muted' }, e.chain_id), h('strong', {}, e.network))),
    h('p', {}, `${t('ev.contract')}: `, explorerLink(e.explorer, 'accountDetails', e.contract || '-')),
    msg(e.chain_identity ? 'ok' : '', t(e.chain_identity ? 'chainid.on' : 'chainid.off')),
    e.tasks?.length ? h('table', { class: 'ev' },
      h('tr', {}, [t('ev.task'), t('ev.status'), t('ev.answers'), t('ev.reward'), t('deadline')].map((x) => h('th', {}, x))),
      e.tasks.map((x) => h('tr', {}, h('td', {}, `#${x.id}`), h('td', {}, statusName(x.status)), h('td', {}, `${x.claimed} / ${x.slots}`), h('td', {}, fmtMec(x.reward_per_slot_umec)), h('td', {}, fmtTime(x.deadline))))) : null,
    e.task_count > (e.tasks?.length ?? 0) ? h('p', { class: 'muted' }, t('ev.latest', { n: e.tasks.length })) : null,
    h('h2', {}, t('ev.txs')),
    e.recent_txs?.length ? h('table', { class: 'ev' },
      h('tr', {}, [t('ev.time'), t('ev.action'), t('ev.task'), t('ev.tx')].map((x) => h('th', {}, x))),
      e.recent_txs.map((x) => h('tr', {}, h('td', {}, x.time ? new Date(x.time).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-GB') : '-'), h('td', {}, x.action), h('td', {}, x.task_id ? `#${x.task_id}` : ''), h('td', {}, explorerLink(e.explorer, 'transactions', x.hash, short(x.hash)))))) : h('p', { class: 'muted' }, t(e.recent_txs ? 'ev.txs.none' : 'ev.txs.unavailable')),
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
    const r = await api(`/api/tasks/${id}/summary?exclude_low=${excludeLow ? 1 : 0}&lang=${lang}`, { method: 'POST', headers: { 'x-task-token': token }, body: '{}' });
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
  // The notice states the server's k-anonymity floor (BEACON_MIN_GROUP), 5 unless configured.
  const notice = [...t('consent.body'), ...(aiNotice ? [t('consent.ai')] : [])].map((x) => x.replace('{n}', info?.minGroup ?? 5));
  form.append(
    h('div', { class: 'consent card' }, h('strong', {}, t('consent.title')),
      h('ul', {}, notice.map((x) => h('li', {}, x))),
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
    h('section', { class: 'card' }, h('h2', {}, t('b.section.q')), builder.el),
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
          return h('tr', {}, h('td', {}, o), h('td', { style: 'width:45%' }, h('div', { class: 'bar', style: `width:${g.n ? (100 * n) / g.n : 0}%` })), h('td', {}, String(n)));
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

// ---- router ----
async function route() {
  const seq = ++routeSeq;
  dirty = false;
  const hash = location.hash.slice(1) || '/';
  const [path, query] = hash.split('?');
  const params = new URLSearchParams(query || '');
  document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.getElementById('lang').textContent = lang === 'zh' ? 'English' : '中文';
  walletChanged();
  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
  // Asked again on the next navigation if the server could not be reached this time.
  if (!info) {
    const r = await api('/api/info');
    if (r.status === 200) info = r.body;
    if (seq !== routeSeq) return;
  }
  netbar();
  let m;
  try {
    if ((m = path.match(/^\/task\/(\d+)$/))) return await taskPage(m[1]);
    if ((m = path.match(/^\/results\/(\d+)$/))) return await resultsPage(m[1], params.get('token') || '');
    if (path === '/create') return createPage();
    if (path === '/agents') return agentsPage();
    if (path === '/evidence') return await evidencePage();
    return await home();
  } catch (e) {
    mount(msg('bad', String(e.message || e)));
  }
}

function netbar() {
  const bar = document.getElementById('netbar');
  bar.hidden = info?.network !== 'testnet';
  bar.textContent = t('net.testnet') + (info?.devIdentities ? ` ${t('net.dev')}` : '');
}
// Switching language draws the page again, which would empty a half-filled form or drop a claim
// that is waiting for a signature, so the visitor is asked first.
app.addEventListener('input', (ev) => { if (ev.target.type !== 'checkbox') dirty = true; });
document.getElementById('lang').addEventListener('click', () => {
  if (dirty && !confirm(t('lang.confirm'))) return;
  lang = lang === 'zh' ? 'en' : 'zh';
  try { localStorage.setItem('lang', lang); } catch {}
  route();
});
document.getElementById('wallet').addEventListener('click', async (ev) => {
  if (wallet.address) return;
  const b = ev.currentTarget;
  b.disabled = true;
  try { await connectWallet(); } catch (e) { alert(String(e.message || e)); } finally { b.disabled = false; }
});
window.addEventListener('hashchange', route);
route();
