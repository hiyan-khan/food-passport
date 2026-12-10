# Google OAuth 品牌验证公开页面核查

日期：2026-12-09（日本时间）  
状态：**RC6.8 生产只读核查；RC6.10 候选已生成公开草案页，未部署、待正式文案确认**。

## 1. 实际访问结果

| 用途 | 地址 | 当前结果 |
| --- | --- | --- |
| RC6.8 正式站点首页 | `https://foodpassport.net/` | HTTP 401（RC6.8 仍为 Basic Auth） |
| RC6.8 隐私/条款候选 | `/privacy`、`/terms` | HTTP 401（RC6.8） |
| RC6.10 公开首页（候选） | `https://foodpassport.net/` | 构建后本地验证 200；待部署 |
| RC6.10 隐私政策（候选） | `https://foodpassport.net/privacy.html` | 构建后本地验证 200；待部署 |
| RC6.10 使用条款（候选） | `https://foodpassport.net/terms.html` | 构建后本地验证 200；待部署 |
| 公开源码/项目介绍 | `https://github.com/hiyan-khan/food-passport` | HTTP 200 |

公开草案页由 `data/global/about.json` 现有草案生成，三语并列，保留
`draftNotice`、`privacy@foodpassport.net`、`feedback@foodpassport.net`；
未虚构运营主体、地址或电话。

## 2. 缺项（待负责人确认）

1. 正式运营主体、注册地址/联系方式、数据保留期限及生效日期尚未确认；
   当前页面明确标注“草案/尚未生效”。
2. 需要确认正式隐私政策和服务条款文案后，再去掉草案提示并更新版本。
3. 部署后才可把 Google Cloud OAuth consent screen 的公开首页、隐私政策和
   服务条款 URL 指向上述地址；当前未部署。
4. `noindex` 暂时保留，不提交搜索引擎收录。

## 3. 边界

全站 Basic Auth 在 RC6.10 候选中仅保留给管理/诊断路径，普通访客可访问站点和
公开法务页；三个 Auth Hook、邀请名单、账户 API 认证/限流不变。
