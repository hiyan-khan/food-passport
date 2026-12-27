// Real browser acceptance for the RC6.20 admin console. Not shipped.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, request } from "playwright";

const port = 4180;
const base = `http://127.0.0.1:${port}`;
const password = "e2e-test-password-1234567890-abcdef";
const credentials = { username: "foodpassport", password };
const screenshotDir = process.env.ADMIN_UI_SCREENSHOTS || join(tmpdir(), "food-passport-admin-ui");
const results = [];

function pass(name, detail = "") {
  results.push({ name, detail });
  console.log(`PASS ${name}${detail ? " — " + detail : ""}`);
}

async function waitForText(page, selector, expected, timeout = 5000) {
  await page.waitForFunction(([sel, value]) => {
    const node = document.querySelector(sel);
    return node && node.textContent.includes(value);
  }, [selector, expected], { timeout });
}

const server = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], {
  env: { ...process.env, E2E_PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"]
});
await new Promise((resolve) => {
  server.stdout.on("data", (chunk) => { if (String(chunk).includes("e2e server")) resolve(); });
});
await new Promise((resolve) => setTimeout(resolve, 300));

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  // Unauthorized API access and wrong browser credentials.
  const anon = await request.newContext();
  const anonApi = await anon.get(base + "/api/admin/invites");
  assert.equal(anonApi.status(), 401);
  await anon.dispose();
  const wrong = await browser.newContext({
    httpCredentials: { username: "foodpassport", password: "wrong-password" },
    viewport: { width: 1280, height: 900 }
  });
  const wrongPage = await wrong.newPage();
  let browserDenied = false;
  try {
    const response = await wrongPage.goto(base + "/admin/");
    browserDenied = response.status() === 401;
  } catch (error) {
    browserDenied = /ERR_INVALID_AUTH_CREDENTIALS/.test(String(error.message));
  }
  assert.equal(browserDenied, true);
  await wrong.close();
  pass("未授权访问拦截", "API 401，错误凭据被浏览器拒绝");

  const desktop = await browser.newContext({ httpCredentials: credentials, viewport: { width: 1280, height: 900 } });
  const page = await desktop.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const loaded = await page.goto(base + "/admin/");
  assert.equal(loaded.status(), 200);
  await waitForText(page, "#authStatus", "已连接");
  pass("Basic Auth 鉴权", "授权后加载管理页");

  // Alpha review queue: show untrusted evidence as text and decide manually.
  await page.locator('.tab[data-tab="reviews"]').click();
  await waitForText(page, "#reviewRows", "Merchant evidence");
  assert.equal(await page.locator("#reviewRows img").count(), 0);
  await page.locator("#reviewRows textarea").fill("Verified public restaurant evidence");
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#reviewRows").getByRole("button", { name: "通过" }).click();
  await waitForText(page, "#reviewStatus", "没有审核记录");
  await page.locator("#reviewFilter").selectOption("accepted");
  await waitForText(page, "#reviewRows", "Verified public restaurant evidence");
  assert.equal(await page.locator("#reviewRows button").count(), 0);
  pass("人工审核", "安全呈现内容，人工记录决定并防止重复审核");

  await page.locator('.tab[data-tab="users"]').click();
  await waitForText(page, "#userDirectoryRows", "1234567890");
  assert.match(await page.locator("#userDirectoryRows").innerText(), /Fixture Account/);
  pass("只读账户目录", "UID、昵称、注册、名单状态");
  await page.locator('.tab[data-tab="catalogue"]').click();
  await waitForText(page, "#catalogueRows", "Fixture Restaurant");
  assert.match(await page.locator("#catalogueRows").innerText(), /坐标/);
  await page.locator("#catalogueQuery").fill("no match");
  await waitForText(page, "#catalogueStatus", "显示 0 条");
  await page.locator("#catalogueQuery").fill("tokyo-fixture-alpha");
  await waitForText(page, "#catalogueRows", "Fixture Restaurant");
  pass("已发布餐厅审计", "稳定 ID、缺失字段、筛选搜索");

  // Preview and add with per-address language.
  await page.locator('.tab[data-tab="add"]').click();
  await page.locator("#emailInput").fill(
    "e2e1@example.com | ja-JP\ne2e2@example.com | en-US\ne2e3@example.com\ne2e1@example.com\nbad@@example.com");
  await page.locator("#previewButton").click();
  await page.waitForSelector("#previewBox:not([hidden])");
  const preview = await page.locator("#previewBox").textContent();
  assert.match(preview, /e2e1@example\.com（ja-JP）/);
  assert.match(preview, /e2e2@example\.com（en-US）/);
  assert.match(preview, /e2e3@example\.com（zh-CN）/);
  assert.match(preview, /bad@@example\.com/);
  pass("解析预览与逐地址语言", "ja-JP / en-US / 默认 zh-CN 均识别");

  await page.locator("#addButton").click();
  await page.waitForSelector("#addResult:not([hidden])");
  const addText = await page.locator("#addResult").textContent();
  assert.match(addText, /e2e1@example\.com/);
  assert.match(addText, /ja-JP/);
  assert.match(addText, /en-US/);
  assert.match(addText, /新增 3/);
  pass("批量添加", "新增 3，重复与无效被识别");

  await page.locator("#addButton").click();
  await page.waitForFunction(() => document.getElementById("addResult").textContent.includes("已存在 3"));
  pass("重复邀请", "再次提交返回已存在，不重复发信");
  assert.equal(await page.locator("#retryButton").isHidden(), true);

  // CSV import (client-side parsing into the textarea).
  const csv = "email,locale\ncsv1@example.com,ja-JP\ncsv2@example.com,en-US\n";
  const csvPath = `.admin-ui-${Date.now()}.csv`;
  await writeFile(csvPath, csv, "utf8");
  await page.locator("#csvFile").setInputFiles(csvPath);
  await page.waitForFunction(() => document.getElementById("emailInput").value.includes("csv1@example.com | ja-JP"));
  const imported = await page.locator("#emailInput").inputValue();
  assert.match(imported, /csv2@example\.com \| en-US/);
  pass("CSV 导入", "邮箱与语言列写入输入框");
  await rm(csvPath, { force: true });
  await page.locator("#emailInput").fill("");

  // List: search, resend, revoke, registered protection.
  await page.locator('.tab[data-tab="invites"]').click();
  await page.locator("#searchInput").fill("e2e1@");
  await page.waitForFunction(() => document.getElementById("inviteRows").textContent.includes("e2e1@example.com"));
  const row = page.locator("#inviteRows tr").first();
  await row.getByRole("button", { name: "重发邮件" }).click();
  await waitForText(page, "#toast", "已提交重发");
  pass("邮件重发", "行内重发返回已提交");

  await page.locator("#searchInput").fill("e2e2@");
  await page.waitForFunction(() => document.getElementById("inviteRows").textContent.includes("e2e2@example.com"));
  assert.equal(await page.locator("#inviteRows tr").first().getByRole("button", { name: "撤销" }).count(), 0);
  assert.match(await page.locator("#revokeNote").textContent(), /暂停邀请撤销/);
  pass("撤销邀请（已禁用）", "Alpha 初期服务端与界面均不提供撤销");

  await page.locator("#searchInput").fill("shulunfu@gmail");
  await page.waitForFunction(() => document.getElementById("inviteRows").textContent.includes("shulunfu@gmail.com"));
  const registeredRow = page.locator("#inviteRows tr").first();
  assert.equal(await registeredRow.getByRole("button", { name: "撤销" }).count(), 0);
  assert.match(await registeredRow.textContent(), /已注册/);
  pass("已注册保护", "不显示撤销按钮");

  // Queue drain and audit.
  await page.locator('.tab[data-tab="queue"]').click();
  await waitForText(page, "#queueStats", "排队");
  await page.locator("#drainButton").click();
  await waitForText(page, "#queueMessage", "已处理");
  pass("队列处理", "手动 drain 可处理排队邮件");

  await page.locator('.tab[data-tab="audit"]').click();
  await page.waitForFunction(() => document.querySelectorAll("#auditRows tr").length > 0);
  const auditText = await page.locator("#auditRows").textContent();
  assert.match(auditText, /resend/);
  assert.match(auditText, /invite/);
  assert.doesNotMatch(auditText, /revoke/);
  pass("审计记录", "邀请与重发出现；撤销已禁用");

  const exported = await page.request.get(base + "/api/admin/invites/export.csv");
  assert.equal(exported.status(), 200);
  const bytes = new Uint8Array(await exported.body());
  assert.deepEqual([...bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]);
  pass("CSV 导出", "200 且带 UTF-8 BOM");

  assert.deepEqual(errors, []);
  pass("桌面端无脚本错误", "无 pageerror");
  await desktop.close();

  // Mobile layout and a full add flow.
  const mobile = await browser.newContext({
    httpCredentials: credentials,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(base + "/admin/");
  await waitForText(mobilePage, "#authStatus", "已连接");
  const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
  await mobilePage.locator('.tab[data-tab="add"]').click();
  await mobilePage.locator("#emailInput").fill("mobile1@example.com | ja-JP");
  await mobilePage.locator("#previewButton").click();
  await mobilePage.waitForSelector("#previewBox:not([hidden])");
  await mobilePage.locator("#addButton").click();
  await mobilePage.waitForSelector("#addResult:not([hidden])");
  assert.match(await mobilePage.locator("#addResult").textContent(), /mobile1@example\.com/);
  await mkdir(screenshotDir, { recursive: true });
  await mobilePage.screenshot({ path: join(screenshotDir, "mobile-add.png"), fullPage: true });
  pass("iPhone 移动端布局", "390×844 无横向溢出，添加流程通过");
  await mobile.close();
} finally {
  await browser.close();
  server.kill();
}

console.log(`\n${results.length} browser checks passed.`);
