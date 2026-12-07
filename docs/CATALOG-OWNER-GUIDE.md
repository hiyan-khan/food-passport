# 美食护照餐厅目录维护手册

## 发布权限和数据边界

GitHub 公开仓库保留站点、数据契约、迁移结构和已经公开的离线城市包。完整审核材料、未发布对象、用户数据、Secret key 和 PAT 存放在私有位置。将工作用的资料放在仓库外或被忽略的 .private-catalog。不要推送本地早期迁移分支，因为它包含完整内部目录快照。新公开分支省略私有种子 SQL。已部署开发库的早期迁移版本以实际迁移历史为准，不可直接在这个开发库运行 db push 重放。

Supabase 管理的发布指针是在线版本。静态包是该版本的公开归档和离线副本。日常变更只走批次，切勿分别修改 GitHub 目录与 Supabase 的公开表。授权管理员执行录入和发布；只有项目负责人可明确批准批次。站点及一般 API 角色无法读取审核表、调用审核函数或写入公开目录。审批不由机器人自动执行。负责人应使用自己的 Supabase 登录身份，通过 Dashboard 审批，并保留自己的批准记录。数据库所有者具备恢复权限，应避免向普通维护者共享所有者凭证。

## 1. 收集与批量提交

从公开 endpoint fp_catalog_heads 获取指定城市的 version，再按 city_id、version 从 fp_catalog_releases 导出 package 字段作为基线文件。使用下面的私有 JSON 格式，一批可以包含多条增改及营业状态调整。

```json
{
  "cityId": "tokyo",
  "baseVersion": "<从当前发布清单读取>",
  "version": "tokyo-YYYY-MM-DD-r1",
  "changes": [
    {
      "id": "<既有稳定 ID>",
      "action": "edit",
      "patch": { "station_names": "<经核验的新值>" },
      "evidence": "<核验日期、来源及说明，仅供审核>"
    }
  ]
}
```

- 新店使用 add，patch 提供完整公开字段，包括名称、地址、料理归类、分店信息、三语介绍以及营业核验来源和日期。ID 只分配一次。换品牌显示文字和更名不改变 ID。分店是独立门店，同品牌使用相同 brand_id。
- 更新公开字段使用 edit，仅提交改动字段。
- 营业变更使用 status，填写 status 和 evidence。迁址填写 replacedBy，并确保继任门店存在于该批的目标版本。永久歇业若需继续显示纪念条目，填写 memorial 为 true 及所需公开字段。普通歇业、未确认及迁址旧店会从新公开包移除，旧 ID、核验记录和历史版本仍保留。
- 审核备注、联系信息、图片原件和未许可的素材不得写进 patch。提交前逐项检查对外字段。待收集原始材料可以先保存在自己的私有工作目录。

运行 `node scripts/prepare-catalog-batch.mjs <私有批次.json> <当前公开城市包.json>`。它检查 ID、版本、关系和格式，输出 .private-catalog 下的 collect SQL。用目标开发项目的 Dashboard SQL Editor 运行脚本，将回显的 id、version、state、digest 保存到私有审核记录。

```sql
-- collected → submitted
select fp_internal.catalog_submit('<批次 ID>');
select id, city_id, base_version, version, state, digest, review_material
from fp_internal.catalog_batches where id = '<批次 ID>';
```

## 2. 负责人审批与发布

负责人查看整个批次的变更、来源和预期公开字段，并记录批次 ID 与摘要。需要修改时，制作新版本、重新提交并审核，已批准摘要不可用于不同内容。确认同意整批后，负责人亲自在 Dashboard 运行：

```sql
-- submitted → approved
select fp_internal.catalog_approve('<批次 ID>', '<已审核的摘要>', '<负责人标识>');
```

维护者在审批后运行：

```sql
-- approved → imported。此时公开指针仍为旧版
select fp_internal.catalog_import('<批次 ID>');
-- imported → published。仅在当前公开版仍为所审核基线时切换
select fp_internal.catalog_publish('<批次 ID>');
```

发布只使用已入库批次的准确候选数据。SQL 使用事务及每城市活动指针行锁。任意语句失败则仍显示旧发布版本。两个批次基线相同且并发发布时，先成功者更新指针，后者需要重新基于新版制作并审核。同一已发布批次重试不会重复发布。状态记录、公开包及审核回执分别存放，历史批次可追溯。

发布成功后，从 fp_catalog_releases 导出新版本的 package，核对城市、版本、总数、样例稳定 ID 和 sha256 回执。将公开包归档在 Git 的独立发布分支或公开工件仓，只有已经发布并确认公开的包才可推送。打包 Web 或 App 时可将该归档用作离线快照。在线兼容版的客户端读取实时指针与不可变包，日常目录发布不需要重新构建网页。首次上线新城市时，由维护者先配置城市、地理分类及初始版本，再处理该城市后续批次。

## 3. 回滚与升级

从 Dashboard 读取该城市的当前版本和历史版本。确认原因及目标后执行：

```sql
select fp_internal.catalog_rollback('tokyo', '<当前版本>', '<已发布历史版本>', '<回滚原因>');
```

回滚会在同一个事务里切换指针和兼容目录，再写入事件记录。保留原始数据和审核材料。网页版可刷新读取回滚版本。处于离线状态的设备继续显示最近可用包，联网后获取指针变化。

## 4. 容量和托管

单城市候选包在本地限制为 1 MiB，私有审核包 512 KiB。优先使用有授权的外链图片，必要时只发布缩略图，将原图和私有证据放在受控位置。发布脚本不上传二进制图片。按月观测数据库大小、流量、版本增长，到任一额度 70% 暂停扩大并检查用量。在确认备份和回滚保留期前不要清理历史。Supabase Free 闲置时可能暂停，客户端先回退缓存，再回退静态内置包。正式接收个人资料前补齐备份和恢复演练。

固定预览用独立 Cloudflare Pages Free 的 HTTPS 地址。构建时只注入 FOOD_PASSPORT_DEV_PUBLISHABLE_KEY，并使用 `node scripts/generate-data.mjs --acceptance food-passport-acceptance-catalog-development --offline`，同时令 FOOD_PASSPORT_BUILD_CLOUD_PREVIEW=1。只上传 dist，审核目录和所有私钥均不在上传范围内。

固定预览验收且确认其他使用方后，在 Supabase Dashboard 撤销本次专用测试 Secret key 和临时迁移 PAT，移除本机对应变量和写入 MCP 配置。普通维护流程通过负责人 Dashboard 审批和受限管理员发布，保留站点公开 Publishable key。固定站点可访问后关闭旧临时隧道。若测试 Secret 为共享凭证，先迁移其他使用方，再由负责人撤销。Cloudflare 部署短期 token 在固定地址验收后也可撤销。已有静态部署无需常驻部署 token。
