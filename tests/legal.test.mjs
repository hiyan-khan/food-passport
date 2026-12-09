import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const about = JSON.parse(await readFile(new URL("../data/global/about.json", import.meta.url), "utf8"));
const privacy = await readFile(new URL("../docs/legal/PRIVACY-POLICY-DRAFT.md", import.meta.url), "utf8");
const terms = await readFile(new URL("../docs/legal/TERMS-OF-USE-DRAFT.md", import.meta.url), "utf8");

test("the in-app legal draft covers password, UID and Turnstile in all three languages", () => {
  assert.equal(about.status, "draft");
  assert.match(about.version, /RC6/);
  const expectations = {
    "zh-CN": [/密码/, /UID/, /Turnstile/, /uid_registry/],
    "ja-JP": [/パスワード/, /UID/, /Turnstile/, /uid_registry/],
    "en-US": [/password/i, /UID/, /Turnstile/, /uid_registry/]
  };
  for (const [locale, patterns] of Object.entries(expectations)) {
    const text = JSON.stringify(about.locales[locale]);
    for (const pattern of patterns) assert.match(text, pattern, `${locale} ${pattern}`);
    assert.match(text, /draft|草案|未発効/i, locale);
  }
});

test("the trilingual privacy and terms drafts are clearly non-final and cover retention and rollback-relevant data", () => {
  for (const document of [privacy, terms]) {
    assert.match(document, /不生效/);
    assert.match(document, /未発効/);
    assert.match(document, /not in effect/i);
    assert.match(document, /privacy@foodpassport\.net/);
    assert.match(document, /feedback@foodpassport\.net/);
  }
  assert.match(privacy, /uid_registry/);
  assert.match(privacy, /600 秒/);
  assert.match(privacy, /600 seconds/);
  assert.match(privacy, /オフラインキャッシュ/);
  assert.match(terms, /12/);
  assert.match(terms, /转让/);
  assert.match(terms, /譲渡/);
  assert.match(terms, /transferable/i);
});
