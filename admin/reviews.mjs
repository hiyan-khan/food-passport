const $ = id => document.getElementById(id);
const types = { correction: "餐厅纠错", merchant: "商家认证申请", feedback: "反馈" };
let offset = 0, sequence = 0;

async function call(path, body) {
  const options = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
  const response = await fetch(path, { ...options, credentials: "same-origin" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}
function cell(text) {
  const td = document.createElement("td");
  td.textContent = text;
  td.style.whiteSpace = "pre-wrap";
  return td;
}
function actionCell(row) {
  const td = cell(row.review_note || "");
  if (row.status !== "pending") return td;
  const note = document.createElement("textarea");
  note.placeholder = "填写审核依据（必填）";
  note.maxLength = 1000;
  note.rows = 3;
  td.append(note);
  const buttons = [["accepted", "通过"], ["rejected", "拒绝"]].map(([status, title]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = title;
    button.className = "button ghost";
    button.addEventListener("click", async () => {
      if (!note.value.trim()) { note.focus(); return; }
      if (!confirm("确认记录人工审核结果？此操作不会自动发布资料或授予认证。")) return;
      buttons.forEach(item => item.disabled = true);
      try {
        await call("/api/admin/reviews", { requestId: row.request_id, status, note: note.value.trim() });
        await loadReviews();
      } catch {
        $("reviewStatus").textContent = "无法保存审核结果，请刷新后确认最新状态。";
        buttons.forEach(item => item.disabled = false);
      }
    });
    td.append(button);
    return button;
  });
  return td;
}
export async function loadReviews() {
  const current = ++sequence;
  $("reviewStatus").textContent = "正在读取…";
  try {
    const params = new URLSearchParams({ status: $("reviewFilter").value, offset: String(offset) });
    const data = await call("/api/admin/reviews?" + params);
    if (current !== sequence) return;
    $("reviewRows").replaceChildren(...data.rows.map(row => {
      const tr = document.createElement("tr");
      tr.append(cell(new Date(row.created_at).toLocaleString() + "\n" + types[row.kind]),
        cell((row.restaurant_id || "—") + "\n" + row.account_id), cell(row.message), actionCell(row));
      return tr;
    }));
    $("reviewStatus").textContent = data.rows.length ? "第 " + (offset / 50 + 1) + " 页" : "没有审核记录。";
    $("prevReview").disabled = offset === 0;
    $("nextReview").disabled = !data.hasMore;
  } catch {
    if (current !== sequence) return;
    $("reviewRows").replaceChildren();
    $("reviewStatus").textContent = "审核服务尚未配置或暂时不可用。";
    $("prevReview").disabled = true;
    $("nextReview").disabled = true;
  }
}
export function bindReviews() {
  $("reviewFilter").addEventListener("change", () => { offset = 0; loadReviews(); });
  $("refreshReviews").addEventListener("click", loadReviews);
  $("prevReview").addEventListener("click", () => { offset = Math.max(offset - 50, 0); loadReviews(); });
  $("nextReview").addEventListener("click", () => { offset += 50; loadReviews(); });
}
