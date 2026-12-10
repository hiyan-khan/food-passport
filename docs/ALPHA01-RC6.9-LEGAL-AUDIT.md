# Google OAuth 品牌验证公开页面核查

日期：2026-12-09（日本时间）  
状态：**RC6.8 生产只读核查。RC6.10 候选将取消全站 Basic Auth，但以下隐私/
条款缺项仍需在部署后复验；管理路径保护不变。**

## 1. 实际访问结果

| 用途 | 地址 | 当前结果 |
| --- | --- | --- |
| 正式站点首页 | `https://foodpassport.net/` | HTTP 401（Basic Auth） |
| 隐私政策候选 | `https://foodpassport.net/privacy` | HTTP 401（Basic Auth） |
| 使用条款候选 | `https://foodpassport.net/terms` | HTTP 401（Basic Auth） |
| 法务目录候选 | `https://foodpassport.net/legal/privacy`、`/legal/terms` | HTTP 401（Basic Auth） |
| About 数据 | `https://foodpassport.net/data/global/about.json` | HTTP 401（Basic Auth） |
| 公开源码/项目介绍 | `https://github.com/hiyan-khan/food-passport` | HTTP 200 |

站内 `About Food Passport` 弹窗包含草案版介绍、使用条款、隐私政策和来源，但它是
登录后的页面内容，没有独立、可公开访问的 URL。

## 2. 缺项

Google OAuth 品牌验证如要求公开的首页、隐私政策和服务条款，目前缺：

1. 公开可访问的品牌首页（当前域名首页被 Basic Auth 保护）。
2. 独立公开隐私政策 URL。
3. 独立公开服务条款 URL。
4. 与 OAuth 应用名称、域名和隐私联系人一致的正式文案（现有 about.json 仍标记
   `draftNotice: 尚未生效`，运营主体、保留期限和正式联系方式待确认）。

## 3. 最小补齐方案（需单独批准）

- 生成静态 `privacy.html`、`terms.html` 和公开首页文案；仅对这三个精确路径绕过
  Basic Auth，其他站点/API/账户路径继续要求 Basic Auth。
- 使用 `foodpassport.net` 正式域名，文案中明确 Food Passport、运营主体、
  privacy@foodpassport.net、数据类别、保留期限、Supabase/Cloudflare/Resend/
  Google 处理者及用户权利。
- 将 About 弹窗的隐私/条款链接指向新公开 URL，并做真实浏览器 200/无缓存检查。
- 在 Google Cloud OAuth consent screen 填入公开首页、隐私政策和服务条款 URL。

在上述页面和正式文案获批前，不将 `draftNotice` 改成正式生效，也不解除全站
Basic Auth。
