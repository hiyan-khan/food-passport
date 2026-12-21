import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const about = JSON.parse(await readFile(new URL("../data/global/about.json", import.meta.url), "utf8"));
const privacy = await readFile(new URL("../docs/legal/PRIVACY-POLICY-DRAFT.md", import.meta.url), "utf8");
const terms = await readFile(new URL("../docs/legal/TERMS-OF-USE-DRAFT.md", import.meta.url), "utf8");

test("the in-app approved legal text covers password, UID, Turnstile and the four stamp categories in all three languages", () => {
  assert.equal(about.status, "alpha-approved");
  assert.match(about.version, /^Alpha 0\.1 RC\d+(?:\.\d+)*$/);
  const expectations = {
    "zh-CN": [/密码/, /UID/, /Turnstile/, /uid_registry/, /地方特色料理章/],
    "ja-JP": [/パスワード/, /UID/, /Turnstile/, /uid_registry/, /地方料理スタンプ/],
    "en-US": [/password/i, /UID/, /Turnstile/, /uid_registry/, /local-cuisine stamps/i]
  };
  for (const [locale, patterns] of Object.entries(expectations)) {
    const text = JSON.stringify(about.locales[locale]);
    for (const pattern of patterns) assert.match(text, pattern, `${locale} ${pattern}`);
    assert.match(text, /support@culipassia\.com/i, locale);
  }
});

test("the trilingual privacy and terms drafts are clearly non-final and cover retention and rollback-relevant data", () => {
  for (const document of [privacy, terms]) {
    assert.match(document, /不生效/);
    assert.match(document, /未発効/);
    assert.match(document, /not in effect/i);
    assert.match(document, /support@culipassia\.com/);
    assert.match(document, /feedback@culipassia\.com/);
  }
  assert.match(privacy, /uid_registry/);
  assert.match(privacy, /600 秒/);
  assert.match(privacy, /600 seconds/);
  assert.match(privacy, /オフラインキャッシュ/);
  assert.match(privacy, /地方特色料理章/);
  assert.match(privacy, /地方料理スタンプ/);
  assert.match(privacy, /local-cuisine stamps/i);
  assert.match(terms, /12/);
  assert.match(terms, /转让/);
  assert.match(terms, /譲渡/);
  assert.match(terms, /transferable/i);
  assert.match(terms, /暂停地方特色料理章/);
  assert.match(terms, /地方料理スタンプの停止/);
  assert.match(terms, /Pausing local-cuisine stamps/i);
});
