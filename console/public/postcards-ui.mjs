// Culipassia Admin Console – Phase 3 Postcard AI operations page.
// Trilingual (zh-CN / ja-JP / en-US) and light/dark compatible using the
// existing console CSS variables. Secrets are never displayed or editable.

import { locale } from './i18n.mjs';

let range = 'month';
const LABELS = {
  zh: {
    title: '明信片 AI 服务', intro: '管理 AI 生图开关、供应商与模型、默认用户额度、并发与预算，并查看成功率、耗时和估算费用。密钥仍只保存在 Worker Secrets，不会在此显示。',
    refresh: '刷新', range: '统计范围', today: '今日', yesterday: '昨日', week: '最近 7 天', month: '最近 30 天', all: '累计',
    unavailable: '云端持久化尚未配置或数据库迁移尚未执行；当前只能查看环境变量默认配置。', errorLoad: '加载明信片管理数据失败：',
    config: 'AI 服务配置', aiEnabled: '启用 AI 生图（关闭后仅保留程序纯文字排版）', provider: '供应商', model: '模型', resolution: '分辨率',
    dailyLimit: '默认每日额度（每账户）', maxConcurrent: '每账户最大并发任务', totalBudget: '全局估算预算上限（日元）', fx: '估算汇率（USD→JPY）',
    save: '保存 AI 配置', confirmSave: '确认保存并立即应用到新任务？', saved: 'AI 配置已保存。',
    effective: '当前生效状态', ready: '可用', notReady: '不可用/未就绪', providerNote: 'Qwen / Wan 适配保留但暂未启用；仅 Gemini 可在本页选择。',
    protectedMode: '受保护测试环境', consent: '照片处理授权提示',
    candidatesDisabled: '候选供应商未启用', candidatesEnabled: '候选供应商可由管理员启用',
    stats: '运行统计', statsUnavailable: '统计暂不可用：', jobs: '任务总数', successRate: '成功率', avgDuration: '平均耗时', todayCost: '今日估算费用', aiJobs: 'AI 生图', textOnly: '纯文字',
    totalCost: '区间估算费用', active: '进行中任务', succeeded: '成功', failed: '失败',
    providers: '按供应商 / 模型', failures: '失败原因', daily: '每日趋势', users: '用户额度与用量', audit: '配置与额度审计',
    provider: '供应商', model: '模型', resolution: '分辨率', avgMs: '平均耗时', costJpy: '估算费用（¥）', errorCode: '错误码', count: '次数',
    day: '日期', user: '用户', uid: 'UID', nickname: '昵称', usedToday: '今日已用', jobsShort: '任务', dailyLimitShort: '每日额度',
    maxConcurrentShort: '并发', override: '单独额度', saveLimit: '保存额度', clearLimit: '清除单独额度', limitSaved: '用户额度已保存。',
    limitConfirm: '确认修改此用户的额度？', clearConfirm: '确认清除此用户的单独额度，恢复使用默认值？', noData: '暂无记录', actions: '操作',
    noteBudget: '费用为列表价估算，实际扣费以供应商账单为准。', threshold: '估算汇率与预算仅作服务端守卫，不构成账单金额。',
    confirm: '确认', cancel: '取消', open: '已开启', closed: '已关闭', localConfig: '环境变量默认值', persisted: '云端配置', updatedAt: '更新时间', updatedBy: '更新人'
  },
  ja: {
    title: 'ポストカード AI サービス', intro: 'AI 画像生成のスイッチ、プロバイダー・モデル、既定の利用枠、同時実行数、予算を管理し、成功率・所要時間・推定費用を確認します。シークレットは Worker Secrets にのみ保存され、ここには表示されません。',
    refresh: '更新', range: '集計期間', today: '今日', yesterday: '昨日', week: '過去 7 日', month: '過去 30 日', all: '累計',
    unavailable: 'クラウド永続化が未設定、または DB マイグレーション未適用です。現在は環境変数の既定設定のみ表示しています。', errorLoad: 'ポストカード管理データの読み込みに失敗しました：',
    config: 'AI サービス設定', aiEnabled: 'AI 画像生成を有効にする（OFF の場合はプログラム文字レイアウトのみ）', provider: 'プロバイダー', model: 'モデル', resolution: '解像度',
    dailyLimit: '既定の 1 日あたり利用枠（ユーザー単位）', maxConcurrent: 'ユーザーあたり最大同時実行', totalBudget: '全体推定予算上限（円）', fx: '推定為替（USD→JPY）',
    save: 'AI 設定を保存', confirmSave: '保存して新しいタスクに適用しますか？', saved: 'AI 設定を保存しました。',
    effective: '現在の有効状態', ready: '利用可能', notReady: '利用不可 / 未準備', providerNote: 'Qwen / Wan のアダプターは保持していますが無効です。この画面では Gemini のみ選択できます。',
    protectedMode: '保護されたテスト環境', consent: '写真処理の同意表示',
    candidatesDisabled: '候補プロバイダーは無効', candidatesEnabled: '候補プロバイダーは管理者が有効化可能',
    stats: '運用統計', statsUnavailable: '統計は利用できません：', jobs: 'タスク数', successRate: '成功率', avgDuration: '平均所要時間', todayCost: '本日の推定費用', aiJobs: 'AI 画像', textOnly: 'テキストのみ',
    totalCost: '期間の推定費用', active: '実行中タスク', succeeded: '成功', failed: '失敗',
    providers: 'プロバイダー / モデル別', failures: '失敗理由', daily: '日別推移', users: 'ユーザー利用枠と利用状況', audit: '設定・利用枠監査ログ',
    provider: 'プロバイダー', model: 'モデル', resolution: '解像度', avgMs: '平均時間', costJpy: '推定費用（¥）', errorCode: 'エラーコード', count: '回数',
    day: '日付', user: 'ユーザー', uid: 'UID', nickname: 'ニックネーム', usedToday: '本日の利用', jobsShort: 'タスク', dailyLimitShort: '1 日枠',
    maxConcurrentShort: '同時実行', override: '個別枠', saveLimit: '利用枠を保存', clearLimit: '個別枠を解除', limitSaved: 'ユーザー利用枠を保存しました。',
    limitConfirm: 'このユーザーの利用枠を変更しますか？', clearConfirm: '個別枠を解除して既定値に戻しますか？', noData: '記録なし', actions: '操作',
    noteBudget: '費用は定価からの推定です。実際の請求はプロバイダーの請求書を確認してください。', threshold: '推定為替と予算はサーバー側のガードであり、請求額ではありません。',
    confirm: '確認', cancel: 'キャンセル', open: '有効', closed: '無効', localConfig: '環境変数の既定値', persisted: 'クラウド設定', updatedAt: '更新日時', updatedBy: '更新者'
  },
  en: {
    title: 'Postcard AI Service', intro: 'Manage the AI image switch, provider/model, default user quota, concurrency and budget, and review success rate, latency and estimated cost. Secrets stay in Worker Secrets and are never shown here.',
    refresh: 'Refresh', range: 'Range', today: 'Today', yesterday: 'Yesterday', week: 'Last 7 days', month: 'Last 30 days', all: 'All time',
    unavailable: 'Cloud persistence is not configured or the database migration is not applied yet; only environment defaults are visible.', errorLoad: 'Failed to load postcard admin data: ',
    config: 'AI Service Config', aiEnabled: 'Enable AI image generation (off keeps programmatic text layout only)', provider: 'Provider', model: 'Model', resolution: 'Resolution',
    dailyLimit: 'Default daily quota (per user)', maxConcurrent: 'Max concurrent jobs per user', totalBudget: 'Global estimated budget cap (JPY)', fx: 'Estimate FX (USD→JPY)',
    save: 'Save AI config', confirmSave: 'Save and apply to new jobs immediately?', saved: 'AI config saved.',
    effective: 'Effective status', ready: 'Ready', notReady: 'Unavailable / not ready', providerNote: 'Qwen / Wan adapters are retained but disabled; only Gemini is selectable here.',
    protectedMode: 'Protected test environment', consent: 'Photo processing consent notice',
    candidatesDisabled: 'Candidate providers disabled', candidatesEnabled: 'Candidate providers may be enabled by admin',
    stats: 'Runtime statistics', statsUnavailable: 'Statistics unavailable: ', jobs: 'Total jobs', successRate: 'Success rate', avgDuration: 'Avg duration', todayCost: 'Today est. cost', aiJobs: 'AI image', textOnly: 'Text-only',
    totalCost: 'Range est. cost', active: 'Active jobs', succeeded: 'Succeeded', failed: 'Failed',
    providers: 'By provider / model', failures: 'Failure reasons', daily: 'Daily trend', users: 'User quotas & usage', audit: 'Config & quota audit',
    provider: 'Provider', model: 'Model', resolution: 'Resolution', avgMs: 'Avg ms', costJpy: 'Est. cost (¥)', errorCode: 'Error code', count: 'Count',
    day: 'Date', user: 'User', uid: 'UID', nickname: 'Nickname', usedToday: 'Used today', jobsShort: 'Jobs', dailyLimitShort: 'Daily quota',
    maxConcurrentShort: 'Concurrency', override: 'Override', saveLimit: 'Save quota', clearLimit: 'Clear override', limitSaved: 'User quota saved.',
    limitConfirm: 'Update this user quota?', clearConfirm: 'Clear this user override and restore defaults?', noData: 'No records', actions: 'Actions',
    noteBudget: 'Costs are list-price estimates; provider invoices are authoritative.', threshold: 'FX and budget are server-side guards, not billed amounts.',
    confirm: 'Confirm', cancel: 'Cancel', open: 'On', closed: 'Off', localConfig: 'Environment defaults', persisted: 'Cloud config', updatedAt: 'Updated at', updatedBy: 'Updated by'
  }
};
function lang() { return locale === 'ja-JP' ? 'ja' : locale === 'en-US' ? 'en' : 'zh'; }
function L(key) { return LABELS[lang()][key] || LABELS.zh[key] || key; }
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = text; if (cls) n.className = cls; return n; };
const num = (value, digits = 0) => value == null || !Number.isFinite(Number(value)) ? '—' : Number(value).toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });
const dt = (value) => value ? new Date(value).toLocaleString(locale, { timeZone: 'Asia/Tokyo', hour12: false }) : '—';

export async function renderPostcardsAdmin({ root, api, notice }) {
  root.replaceChildren();
  root.append(el('div', 'CULIPASSIA / POSTCARD AI · PHASE 3', 'eyebrow'), el('h1', L('title')), el('p', L('intro'), 'muted'));
  const toolbar = el('div', null, 'toolbar');
  const rangeSelect = el('select'); rangeSelect.setAttribute('aria-label', L('range'));
  for (const key of ['today', 'yesterday', 'week', 'month', 'all']) {
    const option = el('option', L(key)); option.value = key; option.selected = range === key; rangeSelect.append(option);
  }
  rangeSelect.onchange = () => { range = rangeSelect.value; void renderPostcardsAdmin({ root, api, notice }); };
  const refresh = el('button', L('refresh'), 'outline'); refresh.onclick = () => void renderPostcardsAdmin({ root, api, notice });
  toolbar.append(rangeSelect, refresh);
  root.append(toolbar);
  let overview;
  try {
    overview = await api('/api/postcards/overview?range=' + encodeURIComponent(range));
  } catch (error) {
    const box = el('section', null, 'card');
    box.append(el('h2', L('stats')), el('p', L('errorLoad') + (error?.message || 'error'), 'error'));
    root.append(box);
    return;
  }
  const card = (title) => { const section = el('section', null, 'card'); if (title) section.append(el('h2', title)); root.append(section); return section; };
  const table = (parent, heads, rows) => {
    if (!rows.length) { parent.append(el('p', L('noData'), 'empty')); return; }
    const wrap = el('div', null, 'tablewrap'), t = el('table'), thead = el('thead'), tr = el('tr');
    heads.forEach((h) => tr.append(el('th', h))); thead.append(tr); t.append(thead);
    const body = el('tbody');
    for (const row of rows) {
      const r = el('tr');
      for (const value of row) { const td = el('td'); if (value instanceof Node) td.append(value); else td.textContent = value ?? '—'; r.append(td); }
      body.append(r);
    }
    t.append(body); wrap.append(t); parent.append(wrap);
  };
  if (!overview.available) {
    const warning = card(L('effective'));
    warning.append(el('p', L('unavailable'), 'error'));
    if (overview.persistence_error) warning.append(el('p', 'persistence_error: ' + overview.persistence_error, 'hint'));
  }
  const chips = el('p', null, 'hint');
  chips.textContent = [
    overview.persistence_configured ? L('persisted') : L('localConfig'),
    overview.protected_test_mode ? L('protectedMode') + ': ' + L('open') : L('protectedMode') + ': ' + L('closed'),
    overview.photo_consent_required ? L('consent') + ': ' + L('open') : L('consent') + ': ' + L('closed'),
    overview.candidate_providers_enabled ? L('candidatesEnabled') : L('candidatesDisabled'),
    overview.updated_at ? L('updatedAt') + ' ' + dt(overview.updated_at) : ''
  ].filter(Boolean).join(' · ');
  root.append(chips);

  // Effective status
  const eff = card(L('effective'));
  const effPublic = overview.effective?.public || {};
  const statusGrid = el('div', null, 'grid metrics');
  const metric = (label, value, source) => { const c = el('section', null, 'card'); c.append(el('div', label, 'caption'), el('div', value, 'metric'), el('small', source || '', 'muted')); statusGrid.append(c); return c; };
  metric(L('ready'), overview.effective?.ready ? L('ready') : L('notReady'), (overview.effective?.errors || []).join(' · ') || '—');
  metric(L('provider'), effPublic.provider || '—', (effPublic.model || '') + ' · ' + (effPublic.resolution || ''));
  metric(L('dailyLimit'), num(overview.config?.daily_limit), L('maxConcurrentShort') + ': ' + num(overview.config?.max_concurrent));
  metric(L('totalBudget'), '¥' + num(overview.config?.total_budget_jpy), L('threshold'));
  eff.append(statusGrid);
  eff.append(el('p', L('providerNote'), 'hint'), el('p', L('noteBudget'), 'hint'));

  // Config form
  const formCard = card(L('config'));
  const fields = el('div', null, 'fields'); formCard.append(fields);
  const field = (label, value, kind = 'input', options = []) => {
    const l = el('label', label), n = el(kind);
    if (kind === 'select') for (const [v, text] of options) { const o = el('option', text); o.value = v; n.append(o); }
    if (kind === 'input') n.type = 'number';
    if (kind === 'checkbox') { n.checked = Boolean(value); n.style.width = 'auto'; }
    else n.value = value ?? '';
    l.append(n); fields.append(l); return n;
  };
  const aiEnabled = field(L('aiEnabled'), overview.config?.ai_enabled !== false, 'checkbox');
  const providers = overview.providers || [];
  const provider = field(L('provider'), overview.config?.provider, 'select', providers.map((p) => [p.provider, p.label + (p.admin_enabled ? '' : ' (' + L('closed') + ')')]));
  for (const option of provider.options) {
    const item = providers.find((p) => p.provider === option.value);
    if (item && !item.admin_enabled) option.disabled = true;
  }
  const model = field(L('model'), overview.config?.model, 'select');
  const resolution = field(L('resolution'), overview.config?.resolution, 'select');
  const syncModels = () => {
    const item = providers.find((p) => p.provider === provider.value) || providers.find((p) => p.provider === 'gemini') || providers[0];
    model.replaceChildren();
    for (const entry of item?.models || []) { const o = el('option', entry.label + ' · ' + entry.id); o.value = entry.id; model.append(o); }
    if ([...model.options].some((o) => o.value === overview.config?.model)) model.value = overview.config.model;
    syncResolutions();
  };
  const syncResolutions = () => {
    const item = providers.find((p) => p.provider === provider.value) || providers.find((p) => p.provider === 'gemini') || providers[0];
    const entry = (item?.models || []).find((m) => m.id === model.value) || (item?.models || [])[0];
    resolution.replaceChildren();
    for (const value of entry?.resolutions || ['1K']) { const o = el('option', value); o.value = value; resolution.append(o); }
    if ([...resolution.options].some((o) => o.value === overview.config?.resolution)) resolution.value = overview.config.resolution;
  };
  syncModels();
  provider.onchange = syncModels; model.onchange = syncResolutions;
  const dailyLimit = field(L('dailyLimit'), overview.config?.daily_limit);
  dailyLimit.min = '1'; dailyLimit.max = '1000'; dailyLimit.step = '1';
  const maxConcurrent = field(L('maxConcurrent'), overview.config?.max_concurrent);
  maxConcurrent.min = '1'; maxConcurrent.max = '10'; maxConcurrent.step = '1';
  const totalBudget = field(L('totalBudget'), overview.config?.total_budget_jpy);
  totalBudget.min = '0'; totalBudget.step = '0.01';
  const fx = field(L('fx'), overview.config?.fx_usd_jpy);
  fx.min = '1'; fx.step = '0.01';
  const actions = el('div', null, 'actions');
  const save = el('button', L('save')); save.type = 'button';
  save.disabled = !overview.available;
  save.onclick = async () => {
    if (!confirm(L('confirmSave'))) return;
    save.disabled = true;
    try {
      const result = await api('/api/postcards/config', {
        ai_enabled: aiEnabled.checked, provider: provider.value, model: model.value, resolution: resolution.value,
        daily_limit: Number(dailyLimit.value), max_concurrent: Number(maxConcurrent.value),
        total_budget_jpy: Number(totalBudget.value), fx_usd_jpy: Number(fx.value)
      });
      notice(result?.ok ? L('saved') : (result?.errors || []).join(' · '));
      await renderPostcardsAdmin({ root, api, notice });
    } catch (error) { notice(error?.message || 'save_failed'); save.disabled = false; }
  };
  actions.append(save); formCard.append(actions);

  // Statistics
  const stats = overview.stats || {};
  const statsCard = card(L('stats'));
  if (!stats.available) {
    statsCard.append(el('p', L('statsUnavailable') + (stats.error || 'unavailable'), 'hint'));
  } else {
    const totals = stats.totals || {};
    const grid = el('div', null, 'grid metrics');
    const addMetric = (label, value, source) => { const c = el('section', null, 'card'); c.append(el('div', label, 'caption'), el('div', value, 'metric'), el('small', source || '', 'muted')); grid.append(c); };
    const hasAiBreakdown = totals.ai_jobs != null;
    const jobsDetail = L('succeeded') + ' ' + num(totals.succeeded) + ' · ' + L('failed') + ' ' + num(totals.failed) +
      (hasAiBreakdown ? ' · ' + L('aiJobs') + ' ' + num(totals.ai_jobs) + ' + ' + L('textOnly') + ' ' + num(totals.text_only_jobs) : '');
    addMetric(L('jobs'), num(totals.jobs), jobsDetail);
    const successValue = hasAiBreakdown ? totals.ai_success_rate : totals.success_rate;
    const successDetail = hasAiBreakdown
      ? 'AI ' + num(totals.ai_succeeded) + '/' + num(totals.ai_jobs) + ' · ' + L('active') + ': ' + num(totals.ai_active)
      : L('active') + ': ' + num(totals.active);
    addMetric(L('successRate'), (Number(successValue || 0) * 100).toFixed(1) + '%', successDetail);
    const avgMs = hasAiBreakdown ? totals.ai_avg_duration_ms : totals.avg_duration_ms;
    addMetric(L('avgDuration'), Number(avgMs || 0) ? (Number(avgMs) / 1000).toFixed(2) + 's' : '—', (hasAiBreakdown ? 'AI · ' : '') + L('avgMs') + ': ' + num(avgMs));
    addMetric(L('todayCost'), '¥' + num(totals.today_estimated_cost_jpy, 2), L('totalCost') + ': ¥' + num(totals.total_estimated_cost_jpy, 2));
    statsCard.append(grid);
    statsCard.append(el('p', L('noteBudget'), 'hint'));
    const providerTable = el('div'); statsCard.append(el('h3', L('providers')), providerTable);
    table(providerTable, [L('provider'), L('model'), L('resolution'), L('jobsShort'), L('succeeded'), L('failed'), L('avgMs'), L('costJpy')],
      (stats.providers || []).map((p) => [p.provider || '—', p.model || '—', p.resolution || '—', num(p.jobs), num(p.succeeded), num(p.failed), num(p.avg_duration_ms), num(p.estimated_cost_jpy, 2)]));
    const detailGrid = el('div', null, 'fields');
    const failBox = el('div'), dailyBox = el('div');
    detailGrid.append(failBox, dailyBox); statsCard.append(detailGrid);
    failBox.append(el('h3', L('failures')));
    table(failBox, [L('errorCode'), L('count')], (stats.failures || []).map((f) => [f.error_code, num(f.count)]));
    dailyBox.append(el('h3', L('daily')));
    table(dailyBox, [L('day'), L('jobsShort'), L('succeeded'), L('failed'), L('costJpy')],
      (stats.daily || []).map((d) => [d.day, num(d.jobs), num(d.succeeded), num(d.failed), num(d.estimated_cost_jpy, 2)]));

    const usersBox = el('div'); statsCard.append(el('h3', L('users')), usersBox);
    const rows = (stats.users || []).map((u) => {
      const dailyInput = el('input'); dailyInput.type = 'number'; dailyInput.min = '1'; dailyInput.max = '1000'; dailyInput.style.width = '84px';
      dailyInput.value = u.daily_limit_override ?? ''; dailyInput.placeholder = String(u.daily_limit ?? '');
      const concurrentInput = el('input'); concurrentInput.type = 'number'; concurrentInput.min = '1'; concurrentInput.max = '10'; concurrentInput.style.width = '64px';
      concurrentInput.value = u.max_concurrent_override ?? ''; concurrentInput.placeholder = String(u.max_concurrent ?? '');
      const controls = el('div');
      const saveBtn = el('button', L('saveLimit')); saveBtn.type = 'button';
      saveBtn.onclick = async () => {
        if (!confirm(L('limitConfirm'))) return;
        saveBtn.disabled = true;
        try {
          await api('/api/postcards/limits', {
            user_id: u.user_id,
            daily_limit: dailyInput.value === '' ? null : Number(dailyInput.value),
            max_concurrent: concurrentInput.value === '' ? null : Number(concurrentInput.value)
          });
          notice(L('limitSaved'));
          await renderPostcardsAdmin({ root, api, notice });
        } catch (error) { notice(error?.message || 'limit_save_failed'); saveBtn.disabled = false; }
      };
      const clearBtn = el('button', L('clearLimit'), 'outline'); clearBtn.type = 'button';
      clearBtn.onclick = async () => {
        if (!confirm(L('clearConfirm'))) return;
        clearBtn.disabled = true;
        try {
          await api('/api/postcards/limits', { user_id: u.user_id, daily_limit: null, max_concurrent: null });
          notice(L('limitSaved'));
          await renderPostcardsAdmin({ root, api, notice });
        } catch (error) { notice(error?.message || 'limit_save_failed'); clearBtn.disabled = false; }
      };
      controls.append(dailyInput, concurrentInput, saveBtn, clearBtn);
      return [
        [u.nickname || '—', u.uid || '—'].join(' / '), u.user_id,
        num(u.used_today ?? u.today_used), num(u.jobs), num(u.succeeded), num(u.failed), '¥' + num(u.estimated_cost_jpy, 2),
        num(u.daily_limit), String(u.max_concurrent ?? '—'), controls
      ];
    });
    table(usersBox, [L('user'), L('uid'), L('usedToday'), L('jobsShort'), L('succeeded'), L('failed'), L('costJpy'), L('dailyLimitShort'), L('maxConcurrentShort'), L('override')], rows);
    const auditBox = el('div'); statsCard.append(el('h3', L('audit')), auditBox);
    table(auditBox, [L('updatedAt'), 'Actor', 'Action', 'Target', 'Detail'],
      (stats.audit || []).map((a) => [dt(a.at), a.actor, a.action, a.target || '—', typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail || {})]));
  }
}
