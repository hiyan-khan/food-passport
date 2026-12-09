# Alpha 0.1 构建包与回滚记录

日期：2026-12-09（日本时间）  
状态：**RC2 已批准并推送，等待负责人手动部署**。当前正式生产仍为 RC1 部署。

## 构建包

| 版本 | 源码提交 | ZIP | SHA-256 | 状态 |
|---|---|---|---|---|
| RC1 | `2990316` | `food-passport-alpha01-rc1-2990316.zip` | `E15A0384F57AA9F1FC463133AD5A2AAC98ABE1757748000EE67DAD5530FA7E73` | 已部署过；保留用于回滚 |
| RC2 | `9d9bf9a` | `food-passport-alpha01-rc2-otpfix.zip` | `FDD6A0B2E89BF87889AC0FE94BECDEC24FE0569F28322C39E6042D54053B0E13` | 已批准并推送；等待部署 |

两个 ZIP 当前保存在源码工作目录的上一级：

```text
C:\Users\Administrator\Documents\ChatGPT\美食护照\
```

ZIP 体积较大，未提交到 Git；以文件本身和上述 SHA-256 作为回滚依据。不要删除或覆盖任一包。

## Cloudflare 部署

| 部署 | Deployment ID | 说明 |
|---|---|---|
| RC1 初始受限候选 | `61662bb2-b372-4629-bd90-69f245576ab3` | 原始受限候选；账户开关关闭 |
| RC1 开启账户后的生产 | `5d86a0f7-d376-4f44-8bd8-5afcf16af8f7` | 出现验证码 503；当前生产 |
| RC2 | 待部署 | 修复 Workers `redirect` 运行时错误 |

## 回滚顺序

1. 保持 `RESTRICTED_SITE_PASSWORD` 与网站访问保护不变。
2. 如 RC2 异常，先将 `ACCOUNT_ENABLED=false`，再重新部署 RC2 或回滚到 `5d86a0f7-d376-4f44-8bd8-5afcf16af8f7`。
3. 需要回到原始受限候选时，使用 RC1 ZIP 或部署 `61662bb2-b372-4629-bd90-69f245576ab3`。
4. **不要单独关闭 Send Email Hook。** 关闭前必须先关闭账户接口并确认匿名访问仍为 401。
5. 不执行逆向数据库迁移，不修改官方收件 DNS，不解除访问保护。
6. 回滚后重新核对匿名 401、Basic Auth 后 `/api/account/status`、以及 `ACCOUNT_ENABLED` 状态。

## 发布验收测试门槛

从 RC2 起，发布验收必须同时记录：

- Node.js 回归：`node --test`
- Cloudflare Workers 真实运行时：`pnpm run test:workers`（workerd）
- 实际构建产物冒烟：在 workerd 中加载 `dist/_worker.js`，核对匿名 401、Basic Auth 后状态接口和关键账户路径
- 构建源提交、ZIP SHA-256、Cloudflare Deployment ID

仅通过 Node.js 模拟测试不能作为上线依据。
