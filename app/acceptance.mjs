import { enabledAwardCandidates } from "./passport/model.mjs";

const copy = {
  "zh-CN": { mode: "验收测试 · 独立数据", badge: "验收测试", toggle: "Debug 调试信息", undo: "撤销测试打卡", prompt: "撤销这次测试打卡？失去依据的印章也会移除。", undone: "已撤销这次测试打卡" },
  "ja-JP": { mode: "受け入れテスト · 独立データ", badge: "受け入れテスト", toggle: "デバッグ情報", undo: "テスト訪問を取り消す", prompt: "このテスト訪問を取り消しますか？根拠を失うスタンプも削除されます。", undone: "テスト訪問を取り消しました" },
  "en-US": { mode: "Acceptance test · Isolated data", badge: "Acceptance test", toggle: "Debug information", undo: "Undo test visit", prompt: "Undo this test visit? Stamps without another qualifying visit will be removed.", undone: "Test visit undone" }
};
export const acceptanceText = (locale) => copy[locale] || copy["zh-CN"];

export function markTestVisit(visit, row, namespace, config) {
  visit.acceptanceNamespace = namespace;
  visit.awardIds = enabledAwardCandidates(row, config).map(({ type, subjectId }) => `${type}:${subjectId}`);
}

export function undoTestVisit(state, visitId, namespace) {
  if (!namespace || !state.visits.some((visit) => visit.id === visitId && visit.acceptanceNamespace === namespace)) return state;
  const visits = state.visits.filter((visit) => visit.id !== visitId);
  const removed = new Set();
  const awards = state.awards.flatMap((award) => {
    if (award.sourceVisitId !== visitId) return [award];
    const replacement = visits.find((visit) => visit.acceptanceNamespace === namespace && visit.awardIds?.includes(award.id));
    if (replacement) return [{ ...award, sourceVisitId: replacement.id }];
    removed.add(award.id);
    return [];
  });
  return { ...state, visits, awards, placements: state.placements.filter((stamp) => !removed.has(stamp.awardId)) };
}

export function mountDebug({ namespace, globe, labels, catalog }) {
  const panel = document.createElement("details");
  panel.id = "acceptance-debug";
  panel.style.cssText = "margin:8px 0;color:inherit;";
  const heading = document.createElement("summary");
  const data = document.createElement("pre");
  data.style.cssText = "white-space:pre-wrap;font-size:.78rem;";
  panel.append(heading, data);
  document.querySelector(".global-menu-section")?.before(panel);
  const badge = document.createElement("small");
  badge.id = "acceptance-badge";
  badge.style.cssText = "display:block;margin-top:3px;font:400 .65rem system-ui;color:var(--gold,#e6c384);";
  document.querySelector(".brand-name")?.append(badge);
  const update = () => {
    const { mode, badge: badgeText, toggle } = labels();
    badge.textContent = badgeText;
    badge.title = mode;
    heading.textContent = toggle;
    if (!panel.open) return;
    const camera = globe();
    const ready = (name) => Math.round(performance.getEntriesByName(name).at(-1)?.startTime || 0);
    const parse = Math.round(performance.getEntriesByName("catalog-json-parse").reduce((sum, mark) => sum + mark.duration, 0));
    const { version, count } = catalog();
    data.textContent = [
      mode,
      namespace,
      `Zoom ${camera.zoom.toFixed(2)} · Layer ${camera.level} · Focus ${camera.focus || "—"} · Coverage ${Math.round(camera.coverage * 100)}%`,
      `Camera ${camera.center.lat.toFixed(2)}, ${camera.center.lon.toFixed(2)} · Labels ${camera.visibleLabels}`,
      `List filter ${camera.filter ? `${camera.filter.kind}/${camera.filter.id} (${camera.filter.open ? "open" : "closed"})` : "—"}`,
      `Data ${version || "—"} · Verified open ${count}`,
      `Catalog ${ready("catalog-ready")} ms · Map ${ready("pixel-map-ready")} ms · Interactive ${ready("app-ready")} ms · JSON parse ${parse} ms`
    ].join("\n");
  };
  update();
  window.addEventListener("food-passport:language", update);
  panel.addEventListener("toggle", update);
  // The diagnostic display only samples while it is open.
  setInterval(() => { if (panel.open) update(); }, 250);
}
