import { bindDirectories, loadUsers, loadCatalogue } from "./directories.mjs";
import { bindReviews, loadReviews } from "./reviews.mjs";
const state = {
  query: "",
  status: "all",
  offset: 0,
  limit: 50,
  total: 0,
  auditOffset: 0,
  auditLimit: 50,
  auditTotal: 0,
  idempotencyKey: null,
  lastAddPayload: null,
  revokeEnabled: false
};

const $ = (id) => document.getElementById(id);
function newKey() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return id--;
}
const emailStatusLabels = {
  queued: ["排队中", "warn"], sending: ["发送中", "warn"], accepted: ["已受理", "ok"],
  delivered: ["已投递", "ok"], bounced: ["退信", "bad"], complained: ["投诉", "bad"],
  failed: ["失败", "bad"], unknown: ["未知", ""], skipped: ["未发送", ""], cancelled: ["已取消", "bad"]
};

function text(value) {
  return value == null || value === "" ? "—" : String(value);
}

function dateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function badge(label, tone) {
  const span = document.createElement("span");
  span.className = "badge" + (tone ? " " + tone : "");
  span.textContent = label;
  return span;
}

function toast(message, bad = false) {
  const box = $("toast");
  box.textContent = message;
  box.className = bad ? "toast bad" : "toast";
  box.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { box.hidden = true; }, 4500);
}

async function api(path, options = {}) {
  const headers = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.key) headers["Idempotency-Key"] = options.key;
  const response = await fetch(path, {
    method: options.method || "GET",
    headers,
    credentials: "same-origin",
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  if (!response.ok) {
    const error = new Error(data?.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

function setTab(name) {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("is-active", tab.dataset.tab === name);
  });
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("is-active", panel.id === `panel-${name}`);
  });
  if (name === "invites") loadInvites();
  if (name === "queue") loadQueue();
  if (name === "audit") loadAudit();
  if (name === "reviews") loadReviews();
  if (name === "users") loadUsers();
  if (name === "catalogue") loadCatalogue();
}

function setBusy(button, busy, label) {
  button.disabled = busy;
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = label || "处理中…";
  } else if (button.dataset.label) {
    button.textContent = button.dataset.label;
    delete button.dataset.label;
  }
}

async function loadInvites() {
  const params = new URLSearchParams({
    query: state.query, status: state.status, limit: String(state.limit), offset: String(state.offset)
  });
  try {
    const data = await api(`/api/admin/invites?${params}`);
    state.total = data.total || 0;
    state.revokeEnabled = data.revokeEnabled === true;
    $("revokeNote").hidden = state.revokeEnabled;
    renderOverview(data.overview || {}, data.stats || {});
    renderInvites(data.rows || []);
    const page = Math.floor(state.offset / state.limit) + 1;
    const pages = Math.max(1, Math.ceil(state.total / state.limit));
    $("pageLabel").textContent = `第 ${page} / ${pages} 页 · 共 ${state.total} 条`;
    $("prevPage").disabled = state.offset <= 0;
    $("nextPage").disabled = state.offset + state.limit >= state.total;
    $("exportLink").href = `/api/admin/invites/export.csv?${new URLSearchParams({ query: state.query, status: state.status })}`;
    $("authStatus").textContent = "已连接 · 管理权限有效";
  } catch (error) {
    try {
      await api("/api/admin/reviews?status=pending&offset=0");
      $("authStatus").textContent = "已连接 · 人工审核可用";
    } catch { $("authStatus").textContent = error.status === 401 ? "未授权" : "连接异常"; }
    toast(error.status === 401 ? "需要管理员登录" : `加载失败：${error.message}`, true);
  }
}

function renderOverview(overview, stats) {
  const box = $("inviteStats");
  box.replaceChildren();
  const items = [
    ["受邀总数", overview.total ?? 0],
    ["待注册", overview.pending ?? 0],
    ["已注册", overview.registered ?? 0],
    ["邮件失败", overview.emailFailed ?? 0],
    ["待发队列", stats.queued ?? 0]
  ];
  for (const [label, value] of items) {
    const card = document.createElement("div");
    card.className = "stat";
    const strong = document.createElement("b");
    strong.textContent = String(value);
    const span = document.createElement("span");
    span.textContent = label;
    card.append(strong, span);
    box.append(card);
  }
}

function renderInvites(rows) {
  const body = $("inviteRows");
  body.replaceChildren();
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.textContent = "没有匹配的邀请记录。";
    tr.append(td);
    body.append(tr);
    return;
  }
  for (const row of rows) {
    const tr = document.createElement("tr");

    const email = document.createElement("td");
    email.className = "mono";
    email.textContent = row.email;

    const invited = document.createElement("td");
    invited.textContent = dateTime(row.invitedAt);

    const registered = document.createElement("td");
    registered.textContent = row.registered ? dateTime(row.registeredAt) : "—";

    const status = document.createElement("td");
    status.append(badge(row.registered ? "已注册" : "待注册", row.registered ? "ok" : ""));

    const mail = document.createElement("td");
    const [label, tone] = emailStatusLabels[row.emailStatus] || ["—", ""];
    mail.append(badge(label, tone));
    if (row.queued) mail.append(document.createTextNode(" "));

    const actions = document.createElement("td");
    actions.className = "actions";
    const resend = document.createElement("button");
    resend.className = "button ghost";
    resend.textContent = "重发邮件";
    resend.addEventListener("click", () => resendInvite(row.email, resend));
    actions.append(resend);

    if (row.emailId) {
      const refresh = document.createElement("button");
      refresh.className = "button ghost";
      refresh.textContent = "刷新状态";
      refresh.addEventListener("click", () => refreshEmailStatus(row.emailId, refresh));
      actions.append(refresh);
    }

    if (!row.registered && state.revokeEnabled) {
      const revoke = document.createElement("button");
      revoke.className = "button danger";
      revoke.textContent = "撤销";
      revoke.addEventListener("click", () => revokeInvite(row.email, revoke));
      actions.append(revoke);
    }

    tr.append(email, invited, registered, status, mail, actions);
    body.append(tr);
  }
}

async function resendInvite(email, button) {
  const locale = $("localeSelect").value || "zh-CN";
  setBusy(button, true);
  try {
    const data = await api("/api/admin/invites/resend", {
      method: "POST", body: { email, locale }, key: newKey()
    });
    toast(`已提交重发：${email}（${emailStatusLabels[data.emailStatus]?.[0] || data.emailStatus}）`);
    loadInvites();
  } catch (error) {
    toast(`重发失败：${error.message}`, true);
  } finally {
    setBusy(button, false);
  }
}

async function refreshEmailStatus(id, button) {
  setBusy(button, true);
  try {
    const data = await api("/api/admin/invites/status", { method: "POST", body: { id } });
    toast(`邮件状态：${emailStatusLabels[data.emailStatus]?.[0] || data.emailStatus || "未知"}`);
    loadInvites();
  } catch (error) {
    toast(`状态查询失败：${error.message}`, true);
  } finally {
    setBusy(button, false);
  }
}

async function revokeInvite(email, button) {
  if (!confirm(`确认撤销 ${email} 的注册资格？此操作不会影响已注册账户。`)) return;
  setBusy(button, true);
  try {
    await api("/api/admin/invites/revoke", { method: "POST", body: { email } });
    toast(`已撤销：${email}`);
    loadInvites();
  } catch (error) {
    const message = error.status === 409 ? "该邮箱已注册，不能撤销邀请" : `撤销失败：${error.message}`;
    toast(message, true);
  } finally {
    setBusy(button, false);
  }
}

function parsedInput() {
  const textValue = $("emailInput").value;
  return textValue;
}

async function preview() {
  const button = $("previewButton");
  setBusy(button, true);
  try {
    const data = await api("/api/admin/invites/preview", {
      method: "POST",
      body: { text: parsedInput(), locale: $("localeSelect").value }
    });
    renderPreview(data);
  } catch (error) {
    toast(`解析失败：${error.message}`, true);
  } finally {
    setBusy(button, false);
  }
}

function renderPreview(data) {
  const box = $("previewBox");
  box.hidden = false;
  box.replaceChildren();
  const title = document.createElement("h3");
  title.textContent = "解析结果";
  box.append(title);
  const items = data.items || (data.valid || []).map((email) => ({ email, locale: "zh-CN" }));
  box.append(listBlock("有效邮箱", items.map((item) => `${item.email}（${item.locale}）`)));
  box.append(listBlock("无效输入", data.invalid || []));
  box.append(listBlock("重复（已自动去重）", data.duplicates || []));
  if (items.length > 100) {
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = "超过单次 100 个上限，请分批添加。";
    box.append(note);
  }
}

function listBlock(label, values) {
  const wrap = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = `${label}（${values.length}）`;
  wrap.append(strong);
  if (values.length) {
    const list = document.createElement("ul");
    list.className = "mono";
    for (const value of values.slice(0, 30)) {
      const item = document.createElement("li");
      item.textContent = value;
      list.append(item);
    }
    wrap.append(list);
    if (values.length > 30) {
      const more = document.createElement("p");
      more.className = "hint";
      more.textContent = `另有 ${values.length - 30} 条未展开。`;
      wrap.append(more);
    }
  } else {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "无";
    wrap.append(empty);
  }
  return wrap;
}

async function addInvites() {
  const button = $("addButton");
  const payload = {
    text: parsedInput(),
    locale: $("localeSelect").value,
    sendEmail: $("sendEmail").checked
  };
  if (!state.idempotencyKey || JSON.stringify(payload) !== JSON.stringify(state.lastAddPayload)) {
    state.idempotencyKey = newKey();
    state.lastAddPayload = payload;
  }
  setBusy(button, true);
  $("retryButton").hidden = true;
  try {
    const data = await api("/api/admin/invites", {
      method: "POST", body: payload, key: state.idempotencyKey
    });
    renderAddResult(data);
    state.idempotencyKey = null;
    state.lastAddPayload = null;
    loadInvites();
  } catch (error) {
    if (error.status === 409) {
      toast("相同请求正在处理中，请稍后重试查询结果。", true);
    } else if (error.status === 429) {
      toast("已达到邀请或邮件发送上限，请稍后重试。", true);
    } else {
      toast(`添加失败：${error.message}`, true);
    }
    $("retryButton").hidden = false;
  } finally {
    setBusy(button, false);
  }
}

function renderAddResult(data) {
  const box = $("addResult");
  box.hidden = false;
  box.replaceChildren();
  const title = document.createElement("h3");
  title.textContent = data.requestId ? `处理完成 · 请求 ${data.requestId}` : "处理完成";
  box.append(title);
  const summary = document.createElement("p");
  const parts = data.summary || {};
  summary.textContent = `共 ${parts.total || 0} 条：新增 ${parts.added || 0}，已存在 ${parts.existing || 0}，无效 ${parts.invalid || 0}；邮件已受理 ${parts.emailSent || 0}，排队 ${parts.emailQueued || 0}，失败 ${parts.emailFailed || 0}。`;
  box.append(summary);

  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const label of ["邮箱", "语言", "结果", "邀请邮件", "说明"]) {
    const th = document.createElement("th");
    th.textContent = label;
    headRow.append(th);
  }
  head.append(headRow);
  const body = document.createElement("tbody");
  for (const row of data.results || []) {
    const tr = document.createElement("tr");
    const email = document.createElement("td");
    email.className = "mono";
    email.textContent = row.email;
    const locale = document.createElement("td");
    locale.textContent = row.locale || "—";
    const outcome = document.createElement("td");
    outcome.textContent = { added: "新增", existing: "已存在", invalid: "无效" }[row.outcome] || row.outcome;
    const mail = document.createElement("td");
    const [label, tone] = emailStatusLabels[row.emailStatus] || [row.emailStatus || "—", ""];
    mail.append(badge(label, tone));
    const reason = document.createElement("td");
    reason.textContent = row.reason || "—";
    tr.append(email, locale, outcome, mail, reason);
    body.append(tr);
  }
  table.append(head, body);
  box.append(table);
}

async function loadQueue() {
  try {
    const data = await api("/api/admin/invites/queue");
    const box = $("queueStats");
    box.replaceChildren();
    const stats = data.stats || {};
    const items = [["排队", "queued"], ["已受理", "accepted"], ["已投递", "delivered"], ["失败", "failed"],
      ["退信", "bounced"], ["已取消", "cancelled"]];
    for (const [label, key] of items) {
      const card = document.createElement("div");
      card.className = "stat";
      const strong = document.createElement("b");
      strong.textContent = String(stats[key] ?? 0);
      const span = document.createElement("span");
      span.textContent = label;
      card.append(strong, span);
      box.append(card);
    }
    $("queueMessage").textContent = stats.backlog != null
      ? `当前积压 ${stats.backlog} 封；最早排队：${stats.oldestQueuedAt ? dateTime(stats.oldestQueuedAt) : "—"}。`
      : "";
  } catch (error) {
    toast(`队列加载失败：${error.message}`, true);
  }
}

async function drainQueue() {
  const button = $("drainButton");
  setBusy(button, true);
  try {
    const data = await api("/api/admin/invites/queue/drain", { method: "POST", body: {} });
    await loadQueue();
    $("queueMessage").textContent = `已处理：发送 ${data.sent}，排队 ${data.queued}，失败 ${data.failed}，取消 ${data.cancelled || 0}。`;
  } catch (error) {
    toast(`队列处理失败：${error.message}`, true);
  } finally {
    setBusy(button, false);
  }
}

async function loadAudit() {
  const params = new URLSearchParams({ limit: String(state.auditLimit), offset: String(state.auditOffset) });
  try {
    const data = await api(`/api/admin/invites/audit?${params}`);
    state.auditTotal = data.total || 0;
    const body = $("auditRows");
    body.replaceChildren();
    for (const row of data.rows || []) {
      const tr = document.createElement("tr");
      const at = document.createElement("td");
      at.textContent = dateTime(row.at);
      const email = document.createElement("td");
      email.className = "mono";
      email.textContent = row.email || "—";
      const action = document.createElement("td");
      action.textContent = row.action;
      const actor = document.createElement("td");
      actor.textContent = row.actor;
      const result = document.createElement("td");
      result.textContent = row.result;
      tr.append(at, email, action, actor, result);
      body.append(tr);
    }
    if (!(data.rows || []).length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 5;
      td.textContent = "暂无审计记录。";
      tr.append(td);
      body.append(tr);
    }
    const page = Math.floor(state.auditOffset / state.auditLimit) + 1;
    const pages = Math.max(1, Math.ceil(state.auditTotal / state.auditLimit));
    $("auditPageLabel").textContent = `第 ${page} / ${pages} 页 · 共 ${state.auditTotal} 条`;
    $("prevAudit").disabled = state.auditOffset <= 0;
    $("nextAudit").disabled = state.auditOffset + state.auditLimit >= state.auditTotal;
  } catch (error) {
    toast(`审计加载失败：${error.message}`, true);
  }
}

function bind() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => setTab(tab.dataset.tab));
  });

  let searchTimer;
  $("searchInput").addEventListener("input", (event) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = event.target.value.trim();
      state.offset = 0;
      loadInvites();
    }, 250);
  });
  $("statusFilter").addEventListener("change", (event) => {
    state.status = event.target.value;
    state.offset = 0;
    loadInvites();
  });
  $("refreshInvites").addEventListener("click", loadInvites);
  $("prevPage").addEventListener("click", () => {
    state.offset = Math.max(0, state.offset - state.limit);
    loadInvites();
  });
  $("nextPage").addEventListener("click", () => {
    state.offset += state.limit;
    loadInvites();
  });

  $("previewButton").addEventListener("click", preview);
  $("addButton").addEventListener("click", addInvites);
  $("retryButton").addEventListener("click", addInvites);
  $("csvFile").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const converted = [];
      for (const line of lines) {
        const cells = line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
        const email = cells[0];
        if (!email || /^email$/i.test(email)) continue;
        const locale = ["zh-CN", "ja-JP", "en-US"].includes(cells[1]) ? cells[1] : "";
        converted.push(locale ? `${email} | ${locale}` : email);
      }
      const existing = $("emailInput").value.trim();
      $("emailInput").value = [existing, ...converted].filter(Boolean).join("\n");
      toast(`已导入 ${converted.length} 行，请先解析预览。`);
    } catch {
      toast("CSV 读取失败。", true);
    } finally {
      event.target.value = "";
    }
  });

  $("refreshQueue").addEventListener("click", loadQueue);
  $("drainButton").addEventListener("click", drainQueue);

  $("refreshAudit").addEventListener("click", loadAudit);
  $("prevAudit").addEventListener("click", () => {
    state.auditOffset = Math.max(0, state.auditOffset - state.auditLimit);
    loadAudit();
  });
  $("nextAudit").addEventListener("click", () => {
    state.auditOffset += state.auditLimit;
    loadAudit();
  });
}

async function probe() {
  try {
    await api("/api/admin/invites?limit=1");
    $("authStatus").textContent = "已连接 · 管理权限有效";
  } catch (error) {
    $("authStatus").textContent = error.status === 401 ? "未授权" : "连接异常";
  }
}

bind();
bindReviews();
bindDirectories();
const initialTab = location.hash.replace("#", "");
probe();
if (["invites", "add", "queue", "audit", "reviews", "users", "catalogue"].includes(initialTab)) setTab(initialTab);
else loadInvites();
window.addEventListener("hashchange", () => {
  const name = location.hash.replace("#", "");
  if (["invites", "add", "queue", "audit", "reviews", "users", "catalogue"].includes(name)) setTab(name);
});
