# RC6.25 正式发布验收报告

日期：2026-12-28（北京时间；生产部署完成时间 2026-12-27T21:59:44Z，即日本时间 2026-12-28 06:59）。负责人已完成独立预览人工验收，并正式授权 RC6.25 生产发布。本报告记录生产构建、部署、上线后验证、兼容性边界、遗留事项与回滚方案。

## 一、范围与源码

- 发布候选提交：`99f3805429b74adabf897daa533772db331ed85c`（分支 `development/restaurant-exploration-rc6.25`，基于 `2e372de06bc739cd49c5ccba75c6a7c487271844`），已验收预览部署 `ef18ab76-99db-400a-9585-9adb72349130`、构建 `3eac4deead7ae5df6c32`。
- PR [#22](https://github.com/hiyan-khan/food-passport/pull/22) 合并代码与数据：PR checks（`Data and code checks` run `52177241887`、`Cloudflare Pages`）全部成功，无冲突；合并提交 `b16e6f6f02cbe1e3b3b6d88971d80f76deae3116`（2026-12-27T21:56:57Z），合并树 `92cf7cf5aa0edc246dab491e3ad60e53bd45d4c4` 与 `99f3805` 一致。
- PR [#23](https://github.com/hiyan-khan/food-passport/pull/23) 登记生产包：`release/rc6.25-files.json`（447 文件 SHA-256）与 `release/releases.json` 的 `rc6.25` 条目；合并提交 `701e589dfb4475f52423cb84510e757763226a2d`，部署前 `origin/main` 即此提交。
- 未新增功能或修改已验收产品设计。发布期间未改动 `server/`、`supabase/`、`app/account/`、`functions/`，未修改生产环境变量、Cloudflare Access、DNS、域名绑定、Supabase 数据库、认证权限或任何真实用户数据。

## 二、本地与构建验证

最终回归日志保存在仓库外 `..\rc625-supplement-20261228\`（提交 `99f3805`，包含三个补充文件后的复跑）：

| 项目 | 结果 |
| --- | --- |
| Node.js 完整回归 `npm test` | 303/303 通过，0 失败、0 跳过 |
| `npm run data:validate` | 通过；238 个唯一稳定 ID / 238 条记录，248 个国家/地区，39 个地方料理节点 |
| `npm run data:build` | 通过；232 家可搜索门店，1 条纪念条目，数据版本 `tokyo-2026-12-27-rc6.25` |
| workerd 真实运行时 `test:workers` | 4 个测试文件 / 13 项通过 |
| workerd 构建冒烟 `test:built` | 1 个文件 / 3 项通过 |
| 隔离 PostgreSQL `test:postgres` | 1/1 通过 |
| 管理后台浏览器 `test:admin-ui` | 17 项通过（隔离 fixture） |
| 探索 UI `tests/exploration-ui.mjs` | 8 组通过：desktop/android/firefox/webkit/iphone 五环境 + denied/timeout/restricted 三类定位失败 |
| 品牌与 PWA `tests/brand-ui.mjs` | 5 环境通过；RC6.24 `cb3b3979a7c650646eb4` → RC6.25 `3eac4deead7ae5df6c32` PWA 升级（重新打开、已有标签页）及等待中 Worker/更新提示/账户对话框保护/单标签确认/本地数据保留通过；最终完整重跑通过 |
| Edge 与游客 `tests/alpha-ui.mjs` | 通过（游客浏览、站内游客提示、护照/印章预览、三语内存偏好、邀请限制提示、纠错草稿、390px 布局） |

- 浏览器测试均为 Playwright 桌面与设备模拟，不等同真实手机测试。
- 已接受遗留：`brand-ui` 偶发 `image.decode()` 图片解码时序异常，列入后续稳定性任务；最终完整复跑通过，未在本轮扩大范围修改产品源码。
- 构建复现：从 `99f3805` 的 LF Git 源码在独立临时目录重建，构建标识 `3eac4deead7ae5df6c32`，447 个文件与仓库 `dist/` 清单及逐文件 SHA-256 零差异；`_worker.js` SHA-256 `99AB6753138D6717AC330386A46F8E37A673B1EA9FAB64F924E09F008B489A49`；在重建产物上复跑 `test:built` 3/3 与 `data:validate` 通过。
- 为保持已验收产物与构建标识不变，manifest 版本字符串仍为 `2026-12-27-alpha-0.1-rc6.25-preview`；正式发布状态通过本报告、`CHANGELOG.md`、`docs/FEATURE-STATUS.md`、`docs/PRODUCT-ROADMAP.md` 与 `release/releases.json` 登记。

## 三、生产产物与部署

- 生产 ZIP：仓库外 `..\culipassia-alpha01-rc6.25-99f3805.zip`，53,288,837 字节，447 条正斜杠路径，不含 `functions/` 或 Wrangler 配置。
- ZIP SHA-256：`E069891BA6284E7B2B8C6C600868F7ACE37AE54791209916A8C809750CF49B7A`。
- 预览产物未直接上传生产；生产包由 `99f3805` LF 源码重新构建并登记后，经 `scripts/deploy-cloudflare.mjs verify rc6.25` 与部署 dry-run 校验，使用 Wrangler CLI `--no-bundle` 从独立临时目录部署。
- 上传统计：445 个静态文件 + Worker（19 个新文件、426 个已存在）。
- 生产部署：`f6bd7389-de0e-4697-9561-11c0e4652a75`，固定 URL `https://f6bd7389.food-passport-dyk.pages.dev/`；Cloudflare API 确认其为项目 `food-passport` 的 canonical production deployment，部署阶段 `success`。
- 部署前生产为 RC6.24：`affed55e-ce72-4606-a4cd-74663e900598`（构建 `cb3b3979a7c650646eb4`，源码 `1b3c4801057c1ab0d7fdb697ae1cf4da68f498d2`）；上线后确认该部署仍存在且成功，可回滚。
- 生产配置：域名绑定仍为 `food-passport-dyk.pages.dev`、`culipassia.com`、`foodpassport.net`，两正式域名状态 `active`；生产分支仍为 `main`，Direct Upload；生产环境变量 17 项键名与类型前后完全一致（仅比较键名与类型，未记录或输出密钥值）。

## 四、上线后验证

结构化结果、截图与日志保存在仓库外 `..\rc625-production\` 与 `..\rc625-release-20261228\`（`production-deploy.log`、`production-postflight.log`、`cloudflare-postflight.json`、`results.json`、`screenshots/`）。

### 1. 版本、入口与静态资源

- `https://culipassia.com/version.json`：200，`build` 与 `x-food-passport-build` 均为 `3eac4deead7ae5df6c32`，`manifestVersion` 为 `2026-12-27-alpha-0.1-rc6.25-preview`，`cache-control: no-store`，`x-robots-tag` 含 `noindex`。
- 主域名 `/`：200，响应头构建号与 HTML `food-passport-build` meta 一致，`no-store` 与 `noindex` 生效。
- 公开静态资源 71 项（`assets/brand/` 全部 17 个正式品牌文件、`app/` 脚本样式、`data/` 数据、根入口及 PWA/版本/法律/清单文件等）逐一 GET：全部 200，SHA-256 与 `release/rc6.25-files.json` 一致，0 失败。
- 根路径 `/favicon.ico` 仍被既有 Cloudflare Access 规则 302 到登录页（发布前既有配置，本次未改）；页面实际引用的 `/assets/brand/v1.0/03_Web_Favicon/` 等品牌图标均已公开 200 且字节正确。`/privacy` 返回的 HTML 因 Cloudflare Email Protection 重写 `mailto` 邮箱而与本地清单字节不同，已验证正文与定位披露正确。

### 2. 法律与隐私披露

- `/privacy.html` 308 → `/privacy`，200；三语页面已披露新版首访定位行为：“首次访问时会在浏览器允许的情况下请求定位”“精确坐标仅在当前页面内存中计算近似直线距离”“不持久保存、不上传服务器”“不根据位置自动切换城市或限制目录”，旧措辞“仅在你主动点击定位时申请浏览器权限”已不存在；英日文对应表述存在。
- `/terms` 200，哈希与清单一致。
- **隐私政策草案仍未生效**：`docs/legal/PRIVACY-POLICY-DRAFT.md` 仍为 RC6.22 审核草案（未生效，部分旧定位措辞仍待法务确认更新）；应用内 `/privacy` 为 Alpha 内测条款与三语隐私说明界面。运营主体/地址、正式生效日期、保留期限、跨境安排等待法务确认事项未解决，本报告不宣称隐私政策正式生效。
- `robots.txt` 200：`User-agent: * / Disallow: /` 并指向 `https://culipassia.com/sitemap.xml`；`sitemap.xml` 200，包含主域 `/`、`privacy.html`、`terms.html` 三条。

### 3. 域名、PWA 与访问保护

- 旧域 `https://foodpassport.net/`、`/privacy`、`/terms` 均 301 到 `https://culipassia.com/` 对应路径；因既有跳转规则仅覆盖页面路径，旧域 `/version.json`、`/api/account/*`、`/robots.txt`、`/sitemap.xml` 仍由同一部署直接返回（与发布前配置一致，本次未改）；旧域 `/admin/` 302 到 Cloudflare Access 登录页。
- 旧域 `POST/GET /api/account/status` 200；`/api/account/session` 匿名 `{"authenticated":false}`；`/api/account/state` 匿名 401 `authentication_required`；匿名调用 `/api/account/review` 返回 405 `invalid_action`。
- 管理/诊断/内部路径在正式主域均 302 到 `tight-poetry-e14f.cloudflareaccess.com`：`/admin/`、`/admin/index.html`、`/admin/admin.mjs`、`/api/diagnostic/status`、`/api/admin/reviews`、`/api/admin/account-directory`、`/brand-preview/`、`/favicon.ico`、`/_worker.js`；固定部署 URL 与 `food-passport-dyk.pages.dev` 根路径同样受 Access 302 保护。`/brand-preview/` 受既有 Access 保护，不能以其 HTTP 状态证明不存在；生产包含动画/预览的结论依据部署文件清单、447 文件校验清单与源码检查。
- 正式站 PWA：Service Worker 已激活并控制页面，作用域 `https://culipassia.com/`，缓存名 `food-passport-public:https%3A%2F%2Fculipassia.com%2F:3eac4deead7ae5df6c32`；刷新与离线状态下已有页面可用，注入的本地存储 fixture 在刷新及离线恢复后保留，无 pageerror。RC6.24 → RC6.25 的 PWA 升级路径已在本地隔离测试通过；真实手机上的生产 PWA 更新未在本轮执行。

### 4. 生产浏览器验收（游客、只读/内存模拟）

结果来自 `..\rc625-production\results.json` 与截图（均为无个人信息游客页面）：

- **桌面与 iPhone 模拟深浅色**：Chromium 141（1366×900，light/dark）与 WebKit 26（iPhone 13，light/dark）四组：应用就绪、HTML build meta 为 `3eac4deead7ae5df6c32`、正式 Logo 解码成功、地球仪画布渲染、无横向溢出、目录显示 232 家、自动定位仅调用 1 次、进入“我的”后登录/注册弹窗展示“使用 Google 登录”与隐私政策/服务条款两个链接、无 pageerror。
- **四项排序**：标签固定为“推荐 / 在你附近 / 评分 / 价格”（英日对应本地化）；“评分”按钮始终禁用；位置授权后选择“在你附近”不清空人数、不隐式设置距离；切到“价格”或“推荐”不改变总数；进入详情显示距离，返回后保持“在你附近”排序、数量（197）与首项不变（`tokyo-fr-2fe6bdb277089cfd`）。
- **四项高级筛选**：高级筛选区固定四项（饮食、料理做法、人均上限、距离），无已移除的旧 `#directory-nearby/#filter-local/#filter-dish/#global-halal/#global-vegetarian` 元素；配合模拟定位（35.6812345, 139.7612345）验证：距离 1km → 6 家；vegan → 7 家；vegan+steamed → 1 家；vegan+steamed/fried → 2 家；随机结果仍满足 vegan；叠加 halal_certified → 0 家并显示空状态；人均上限 2000 → 1 家；折叠计数与重置恢复 232 家正常。
- **搜索与随机一致**：搜索 `Samarkand` → 2 家且卡片数与结果数一致；清空恢复 232；带饮食限制随机不放松条件。
- **三语与深浅色**：en-US / ja-JP / zh-CN 切换后 `documentElement.lang` 与四项排序标签正确，三语×深浅色 6 张截图已保存；无横向溢出。
- **定位隐私**：模拟授权后 localStorage/sessionStorage 不含模拟坐标（35.6812345 / 139.7612345），仅保存布尔标记 `culipassia-location-auto-requested`；拒绝（0 次调用）、超时（首次 1 次后不再重复）、受限（首次 1 次后不再重复）均能正常浏览 232 家、无隐藏半径、刷新后不重复请求，无 pageerror。

## 五、兼容性、账户与边界说明

- 源码差异 `2e372de..b16e6f6` 未涉及 `server/`、`supabase/`、`app/account/`、`functions/`；品牌 V1.0 17 文件、护照 359 文件与 RC6.24 零差异；`legacyFavorites` 56 项无差异；受保护字段 0 差异（`preflight-compat.json`）；公开目录 233 条记录（232 可搜索 + 1 纪念条目）稳定 ID 无增删；原有用户数据键、账户数据库结构、邀请与权限机制保持不变。
- 账户只读检查：`/api/account/status` 返回 `available:true, googleEnabled:true, passwordEnabled:true, emailUiEnabled:false, captchaRequired:false`；游客会话未认证、匿名状态接口 401；游客“我的”页显示登录入口及 Google 登录按钮。
- **未执行的真实账户/真机项（本轮未获明确授权的测试账户，不写真实用户数据）**：真实 Google OAuth 重新登录、邀请注册新账户、收藏/打卡/护照/印章/云端同步的真实写入与跨设备同步、账户删除、真实 iPhone/Android 真机及真机 PWA 升级。以上能力依据未改动的服务端/数据库代码、本地与 workerd/隔离 PostgreSQL 回归、浏览器模拟与生产只读接口核验，不宣称已在生产完成真实写入或真机验证。
- 本轮未创建或修改任何真实用户记录，未执行数据库迁移，未修改 Supabase/Resend/Access/DNS。

## 六、回滚方案

- 回滚目标：RC6.24 生产部署 `affed55e-ce72-4606-a4cd-74663e900598`（构建 `cb3b3979a7c650646eb4`，`release/releases.json` 已登记 ZIP 与清单）。
- 方式一：`node scripts/deploy-cloudflare.mjs verify rc6.24` 后执行 `node scripts/deploy-cloudflare.mjs rollback rc6.24 --yes`（使用已登记 RC6.24 包重新部署）；方式二：Cloudflare Pages 控制台将生产回滚到部署 `affed55e-ce72-4606-a4cd-74663e900598`。
- 更早历史回滚部署 `2cd6d77b-2f89-48ae-8aa7-dcf3e02c20ca`（RC6.24 之前基线）经 API 确认仍存在且成功。
- RC6.25 未修改数据库、Auth、RLS、环境变量或邀请逻辑，回滚只需切换静态站点部署，不清理或降级用户数据；本地持久化键与账户结构保持兼容。回滚后按既有 RC6.24 PWA 流程验证版本切换与本地数据保留。

## 七、已知遗留与接受事项

- 232 家公开门店中 216 家仍待逐项内容核验；35 家缺可靠坐标；价格与饮食/料理做法证据覆盖有限（仅 2 家价格证据、0 家核实清真认证、无核实整店素食/纯素；严格筛选常出现空状态属设计行为）。
- Culipassia 自有评分系统尚未开放，“评分”排序禁用；第三方评分抓取/同步/转换已取消。
- 隐私政策仍为审核草案未生效，运营主体/地址、生效日期、保留期限、跨境安排待法务确认；`docs/legal/PRIVACY-POLICY-DRAFT.md` 仍为 RC6.22 文本（含旧定位措辞），正式生效前需更新，不得对外称已生效。
- `brand-ui` 偶发图片解码时序问题列为后续稳定性任务。
- 真实 iPhone/Android 真机、真机 PWA 升级、真实 Google 登录与授权测试账户的写入/同步链路未在本轮执行；既有手机系统图标缓存与社交抓取缓存未宣称刷新。
- 根路径 `/favicon.ico` 受既有 Access 规则保护；`/brand-preview/` 受既有 Access 保护；旧域仅页面路径 301 的既有跳转范围未改动。

## 八、证据索引

- `..\rc625-supplement-20261228\`：最终本地回归日志（Node、数据校验/构建、Workers、构建冒烟、PostgreSQL、管理后台、探索 UI、品牌/PWA、alpha UI）。
- `..\rc625-release-20261228\`：部署前 Cloudflare/HTTP 快照、兼容性预检、GitHub PR #22/#23 合并结果、`source-blobs.json`、`rc6.25-files.json`、`production-deploy.log`、`production-postflight.log`、`cloudflare-postflight.json`。
- `..\rc625-production\`：上线后浏览器与 HTTP 验收脚本 `postflight.mjs`、结构化结果 `results.json`、`screenshots/`（各环境地球仪/游客账户/三语深浅色/PWA 离线截图）。
- `..\culipassia-alpha01-rc6.25-99f3805.zip`：已部署生产 ZIP；`..\culipassia-alpha01-rc6.24-1b3c480-local.zip`：回滚产物参考。
- `release/releases.json`、`release/rc6.25-files.json`：正式发布登记与文件清单。
