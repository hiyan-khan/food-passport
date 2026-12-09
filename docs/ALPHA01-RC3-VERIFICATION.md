# Alpha 0.1 RC3 构建包核验

日期：2026-12-09（日本时间）  
状态：**构建包已核验，等待 Cloudflare 授权后部署**。

## 构建包

```text
food-passport-alpha01-rc3-62cbe14.zip
SHA-256: 5B69340713F589894EA6403235E0BF9D41A68C8E2B6AD356D70164759326709E
```

- 运行时源码提交：`62cbe14`
- 静态文件：115
- ZIP entries：116（含目录项）

## ZIP 与构建产物一致性

- 解压 ZIP 后共 115 个文件。
- 与当前 `dist/` 逐文件 SHA-256 比对：**115/115 一致，0 差异**。
- ZIP 内 `_worker.js` SHA-256：`1D751B2AE838EB53A0E78BC2F2709E3DFE229928E4F008BC7CDFF3F038957FC9`。
- 当前构建 `dist/_worker.js` 同一哈希。
- 重新执行 `scripts/build-restricted.mjs` 后 `_worker.js` 哈希仍一致，说明该构建可复现。

## 源码提交对应

ZIP 内关键文件与 `62cbe14` 的 Git blob 一致：

```text
app/account/controller.mjs
app/passport/store.mjs
app/shell.mjs
app/account/copy.mjs
app/account/sync.mjs
app/passport/model.mjs
app/i18n.mjs
app/passport/themes.mjs
```

服务端源码未直接进入 ZIP；其打包结果 `_worker.js` 与 `dist/` 一致。以下服务端文件当前内容与 `62cbe14` 一致：

```text
server/account.mjs
server/account-email.mjs
server/account-locale.mjs
server/restricted-pages.mjs
```

CSS 在构建时会被压缩，因此不以源码 blob 直接比对；ZIP 内 CSS 由当前构建产物验证。

## 实际构建产物 workerd 冒烟

将 RC3 ZIP 解压到独立临时目录，使用 workerd 加载其中的 `_worker.js`：

```text
Test Files 1 passed
Tests 2 passed
```

- 匿名 `/api/account/status` → 401，含 `noindex`
- Basic Auth 后 `/api/account/status` → 200 `{"available":true}`

该测试直接加载 RC3 ZIP 内的 `_worker.js`，不是 Node 模拟。

## 测试时间线

RC3 构建时：

- Node.js 回归：103 通过
- workerd 运行时：4 通过
- 数据校验、受限构建通过

构建后新增、但不在 RC3 ZIP 内的测试：

- `932908f`：退出登录与会话恢复测试（测试 RC3 已包含的服务端 logout/refresh 代码）。
- 合并幂等性与账户隔离测试（测试 RC3 已包含的同步代码）。
- UI 文案完整性测试（测试本轮 UI 重构新增文案，**不属于 RC3**）。
- 账户中心 UI 浏览器测试（测试本轮 UI 重构，**不属于 RC3**）。

当前仓库总测试数会高于 RC3 构建时的 103；不能把后续测试数量误写成 RC3 包内新增代码。

## 结论

RC3 ZIP 的来源提交、文件完整性、`_worker.js` 哈希和实际构建产物 workerd 冒烟均通过。可以进入受限生产部署；部署前仍需 Cloudflare 授权和项目/分支核验。
