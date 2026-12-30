# Admin V2 运营数据接入核查

## 历史数据只读核查

正式库只读事务中，当前打卡记录为 0，印章为 4，盖章为 4。两条初始旅程印章不依赖打卡，另外两条国家印章包含来源打卡 ID，当前打卡表未找到对应记录。四条盖章均有记录。未发现打卡删除标记。现有快照无法确定缺失来源的时间及原因。应用支持独立领取初始印章，历史同步或迁移的具体情况需要备份或审计记录进一步核实。未修改数据或重新发奖。

## 接入与权限

Cloudflare Web Analytics 的 page-load count 为 PV。HTTP 请求包含资源和 API，不能当作 PV。当前数据源没有按所选期间去重的 UV。Functions 请求和错误来自 Pages Functions invocation 数据集，HTTP 5xx 另行统计。数据集可用性取决于账户权限、套餐、区域和保留期。未接入或无数据时显示不可用。

正式 Pages Production 环境需要 ADMIN_CF_ANALYTICS_TOKEN（账户 Analytics Read，涉及 HTTP 分析时还需目标 Zone Analytics Read），ADMIN_CF_ACCOUNT_ID，ADMIN_CF_ZONE_ID。ADMIN_CF_FUNCTION_SCRIPT 可选，用于指定实际 Functions scriptName，默认 food-passport。ADMIN_CF_READ_TOKEN 需要目标账户 Pages Read。

ADMIN_GITHUB_TOKEN 使用仅允许目标三个仓库读取的 fine-grained token，授予 Contents、Actions、Issues、Pull requests Read。私有仓库无权限时不可用。公开 Web 仓库的发布登记仅作为非实时回退。

ADMIN_RESEND_READ_KEY 需要 Resend Full access。官方不提供仅用于读取邮件及用量的发送密钥，Full access 同时拥有写权限，需负责人评估并通过 Pages Secret 配置。代码仅调用 GET。保留原发送密钥，不发送测试邮件。

所有 Secret 仅在 Cloudflare Pages Production 配置。配置更新后重新部署才能生效。凭据不得提交到 Git。

## 参考

- https://developers.cloudflare.com/pages/functions/metrics/
- https://developers.cloudflare.com/analytics/graphql-api/
- https://resend.com/docs/dashboard/api-keys/permissions
- https://resend.com/changelog/account-usage-api

