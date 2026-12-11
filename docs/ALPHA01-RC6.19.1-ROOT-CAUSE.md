# RC6.19 真实注册故障根因报告

日期：2026-12-11。状态：**已定位到首次云端写入的访问墓碑校验；未修改代码、未部署、未改动 163 账户数据**。

## 0. 邮件链路排除

- Resend Free 套餐已人工确认：100 封/天、3000 封/月、10 req/s。
- 163 最新邮件状态 Delivered；验证码与注册邮件链路正常。
- 故障发生在邮件送达之后的账户初始化写入，不是 SMTP/Resend/收件问题。

## 1. 事故与账户真实状态

日本时间 17:46—17:47（UTC 08:46—08:47）真实 iPhone Safari 注册。

| 项目 | 实际值 |
|---|---|
| Auth 用户 | 已创建：`079af851-8ee0-4ebc-834d-5ea016de9fe7` |
| 邮箱确认 | 已确认：`2026-12-11T08:45:51.910Z` |
| 密码 | **已保存**：`encrypted_password` 存在，长度 60 |
| last_sign_in | `2026-12-11T08:47:35.158Z`（密码登录被 GoTrue 接受） |
| app_metadata | `food_passport_password_set=true`、`food_passport_registration=complete`、`food_passport_password_required=false` |
| Profile | 存在：昵称 `hiyan`，UID `4865484397`，revision `0`，snapshot `null` |
| uid_registry | 存在：UID `4865484397`，创建于 `08:45:52.138Z` |
| profile.updated_at | `08:47:11.875Z`（昵称已写入） |
| sessions / refresh tokens | 2 / 2（未撤销） |

结论：**账户没有丢失，密码有效，UID 已生成，昵称已保存。失败发生在“首次云端状态写入”阶段，而不是账户创建、验证码、密码或 JWT 签发。**

## 2. 失败链路

客户端流程：

1. 邮箱验证 → 创建 Auth 用户、UID（08:45:51—08:45:52）。
2. 首次设密 → 密码写入、metadata 更新（08:46:04）。
3. `enterSession`：因 `registration=password_set`，只渲染“密码已设置，请确认昵称”，**不触发状态写入**。
4. 保存昵称：
   - `fp_account_nickname` 成功（profile 昵称 `hiyan`，08:47:11.875）。
   - 随后 `enterSession` 进入合并/同步，调用 `POST /api/account/state`。
   - `fp_account_write` 拒绝，Worker 返回 503 `account_unavailable` → 界面显示“账户服务暂时不可用”。
5. 手动密码登录：
   - GoTrue 接受密码（`last_sign_in=08:47:35.158`）。
   - 登录成功后的 `enterSession` 再次执行同一个状态写入，再次 503。

因此：

- **昵称接口本身成功**；
- **密码登录本身成功**；
- 失败接口是 **`POST /api/account/state`（`fp_account_write`）**；
- Worker 把 PostgREST 400/22023 统一转换成 503 `account_unavailable`，掩盖了真实原因。

## 3. 根因：首次写入携带 visitTombstones

`fp_account_write` 的现有校验要求：每个 `visitTombstones` 必须存在于**旧的云端 snapshot.visits** 中。

新账户的旧 snapshot 为 `null`，但客户端 `accountSnapshot` 会保留本地 guest 的 `visitTombstones`；`syncAccount` 首次写入时将这些墓碑一并发送。数据库因此抛出：

```text
SQLSTATE 22023
message: invalid visit tombstone
```

已本地真实复现：

- 首次写入普通 snapshot（无墓碑）→ 成功，revision 1。
- 首次写入带任意 `visitTombstones` 的 snapshot → **`invalid visit tombstone`**。
- 客户端 `accountSnapshot` / `syncAccount` 确实会把 guest 的 `visitTombstones` 写入首次 payload。
- 生产 profile 仍为 `revision=0`、`snapshot=null`，证明写入没有成功。

这解释了全部现象：

- 密码设置阶段不写入 → 不报错；
- 昵称保存成功后才进入合并写入 → 第一次 503；
- 密码登录成功 → 再次进入同一合并写入 → 再次 503；
- 账户、UID、昵称都已在数据库中。

## 4. 每个接口与错误码

| 接口 / 阶段 | 结果 | 说明 |
|---|---|---|
| OTP / verify | 成功 | Auth 用户与 UID 创建 |
| `POST /api/account/password-set` | 成功 | 密码写入、metadata complete |
| `POST /api/account/nickname` | 成功 | profile 昵称 `hiyan` |
| `GET /api/account/session` | 成功 | 读取 profile/UID |
| `POST /api/account/state`（写） | **失败** | PostgREST 400 / SQLSTATE 22023 `invalid visit tombstone` → Worker 503 `account_unavailable` |
| `POST /api/account/password-login` | 成功 | GoTrue 200，`last_sign_in` 更新 |
| 登录后的 `POST /api/account/state` | **失败** | 同一 22023 → 503 |
| `PUT /auth/v1/user`（locale） | 未发现失败 | 首次 `enterSession` 已通过，昵称页正常渲染 |
| JWT / Cookie | 未发现失败 | 昵称 RPC 与 state RPC 均以用户 token 到达 PostgREST；否则会是 401 而非 22023 |

Worker 日志未持久化；以上 400/22023 由数据库函数与本地复现确定，Worker 的 503 映射由源码确定。

## 5. 为什么自动化测试没发现

- `tests/security-rpc-write-gate.test.mjs` 只测试了“已有云端 visits 后，删除 visit 并写墓碑”；没有测试“旧 snapshot 为 null 的首次写入携带墓碑”。
- Node 测试的 `syncAccount` 使用空 snapshot，未覆盖 guest 存在 tombstone 的真实状态。
- Worker 测试把 `fp_account_write` mock 成永远 200，未覆盖 PostgREST 400/22023。
- Playwright 合并场景的 fixture 没有 guest `visitTombstones`。
- 真实 iPhone 的 guest 数据（曾删除打卡）才是触发条件；模拟数据过于理想化。

## 6. 最小修复方案

### 6.1 数据库（推荐）

新增迁移，放宽首次写入的墓碑校验：

- 旧 snapshot 为 `null`（首次写入）时，允许 `visitTombstones`；只要求墓碑不出现在新 `visits` 中。
- 旧 snapshot 存在时，墓碑必须匹配旧 `visits` 或已存在的旧 `visitTombstones`。
- 奖项删除校验保持不变：仍必须提供对应 `sourceVisitId` 的墓碑。

拟修改 `fp_account_write` 的墓碑条件：

```sql
if jsonb_typeof(coalesce(p_snapshot->'visitTombstones', '[]'::jsonb)) is distinct from 'array'
    or exists (
      select 1 from jsonb_array_elements_text(coalesce(p_snapshot->'visitTombstones', '[]'::jsonb)) tomb
      where exists (
        select 1 from jsonb_array_elements(p_snapshot->'visits') current
        where current->>'id' = tomb
      )
      or (
        v_data.snapshot is not null
        and not exists (
          select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'visits', '[]'::jsonb)) old
          where old->>'id' = tomb
        )
        and not exists (
          select 1 from jsonb_array_elements_text(coalesce(v_data.snapshot->'visitTombstones', '[]'::jsonb)) oldtomb
          where oldtomb = tomb
        )
      )
    ) then
  raise exception using errcode = '22023', message = 'invalid visit tombstone';
end if;
```

### 6.2 客户端防御（可选）

首次写入（`remote.snapshot === null`）时过滤 `visitTombstones`：云端没有可删除的 visit，墓碑对首次写入无意义。数据库修复后可保留墓碑，二者不冲突。

### 6.3 可观测性

- `state_write` 失败时记录脱敏的 `upstreamStatus`（已有）和数据库错误码（如 `22023`），不记录 snapshot。
- 对 `invalid visit tombstone` 返回明确的 `invalid_snapshot` 400，而不是统一 503，避免再次误判为“账户服务不可用”。

### 6.4 回归测试

- 首次写入携带 `visitTombstones` 成功，revision 变为 1。
- 第二次写入仍携带同一墓碑成功。
- 首次写入后新增任意墓碑被拒绝。
- 奖项删除缺少墓碑仍被拒绝。
- 客户端 `syncAccount` 首次写入包含墓碑时不再 503。

## 7. 163 账户无损恢复

账户无需删除或重建：

1. 应用上述修复（RC6.19.1 候选，未部署前不操作）。
2. 用户用现有密码登录。
3. 客户端再次合并 guest 数据，首次 `state` 写入成功，revision 变为 1。
4. UID `4865484397`、昵称 `hiyan`、密码、邀请资格保持不变。
5. 若用户不想合并 guest 数据，可在合并提示中选择“使用云端”；同样不需要删除账户。

## 8. 冻结状态

- RC6.20.1 迁移/部署/Cron：**继续冻结**。
- 未发送真实邀请。
- 未回滚 RC6.19。
- 未删除或重建 163 账户。
- 未手工写入昵称/UID。
- 未修改 Auth Hook、同步机制、餐厅/护照/美术。

## 9. 如何最终确认

1. 确认注册前是否删除过打卡记录；若有，设备 guest 状态会包含 `visitTombstones`。
2. 或在下次密码登录时保持 `wrangler pages deployment tail 8a76575b` 运行；预期日志为 `stage=state_write`、`upstreamStatus=400`。
3. 修复后首次同步应返回 revision 1，profile.snapshot 非空。

## 10. 未直接读取的本地输入

服务器不保存 iPhone 的 guest 状态；本报告无法直接读取该设备是否确实有“已删除打卡”的 `visitTombstones`。但：

- 客户端代码会把 guest `visitTombstones` 写入首次 payload；
- 首次写入携带墓碑会确定性触发 22023；
- 生产账户的 `snapshot=null`、`revision=0` 与昵称已保存完全吻合。

如需百分之百确认，可让用户导出该设备的 guest 数据（不含密码/Token）并提供 `visitTombstones` 字段；或在修复候选部署前用一次受控复现验证。
