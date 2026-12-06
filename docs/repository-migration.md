# Food Passport 仓库与 Pages 改名方案

| 职责 | 当前仓库 | 目标仓库 | Pages |
|---|---|---|---|
| 源码 | `hiyan-khan/tokyo-food-globe` | `hiyan-khan/food-passport` | Actions 项目站点，默认分支 `main` |
| 发布 | `hiyan1118/tokyofoodpassport.github.io` | `hiyan1118/food-passport` | Actions 项目站点，默认分支 `main` |

2026-12-06 UTC，GitHub API 对两个现仓库都返回账号角色 `admin: true`；当前两份 GitHub App 安装授权均未提供 `administration`，管理员 Actions 设置查询返回 HTTP 403。两个目标名查询返回 404，当前未发现占用。确认最终可用性由有设置权限的账号在改名时完成。两个站点均未配置自定义域名。

现行发布仓库工作流每次检出源码仓库的 `main`、V0.1、V0.2 和 Issue #5 分支，再按测试时得到的 SHA 重新检出。工作流中还写有旧站点校验 URL、r20 和 r13 的文件清单。验收分支 CI 仅上传 `dist/` 产物，独立 Cloud 预览使用该构建。

## 迁移顺序

1. 最终验收后，由有仓库管理权限的账号固定下表回滚 SHA，并保留已部署的 Pages 工件。先在暂存部署中用 `/food-passport/` 子路径验证模块、图片、PWA、数据加载、详情及原站迁移。
2. 准备发布仓库工作流的改名切换，更新所有 `checkout.repository`、站点验证 URL、构建产物拷贝路径及 Git 远程。选择固定源码 SHA；正式发布仓库使用 `dist/` 产物，旧版静态入口使用固定历史构建。更新 README、贡献和 Issue 链接。
3. 协调改名源码及发布仓库。两个 GitHub Pages 主机名按所有者保持一致，项目站点路径切换到 `/food-passport/`。GitHub 仓库链接一般会重定向，项目 Pages URL 需要单独迁移。旧发布路径应保留一份轻量入口或独立旧版工件；迁移旧分享路径（含 r20、r13 A/B）时保留路径、参数与锚点。若选择用同名发布壳保留旧地址，需评估 GitHub 旧仓库自动重定向被同名占用后失效的影响。源码旧名保留 GitHub 重定向，不创建第二份源码。
4. 以同一 GitHub Pages origin 验证原有 IndexedDB、LocalStorage、护照、访问、成就与收藏。原来安装的 PWA 入口仍指向旧 scope，旧入口保留迁移指引。独立 Cloud 预览使用单独 origin，接受用户主动导出的备份文件以验证已有 V0.2 数据。
5. 新旧入口和资产全部通过验证后切换正式部署。若切换失败，恢复旧工作流与固定 SHA 产物；缓存版本与站点 artifact 一同回滚。保留用户本地数据。

| 回滚资料 | 固定提交 |
|---|---|
| 正式根目录源码 | `79a47a6b1155138d0191caefb06e9dd9c7fa428c` |
| V0.1/r20 | `89266919ba936c6bda7ddadea83c771da2937e1b` |
| V0.2/r13 源分支基线 | `629508cc04b48c3cde513fc6d30dea7c70e6884a` |
| 发布端现行部署工作流 | `e651120dcad6c3aebd72b567fc73544be5a5777f` |

在验收开始前实测正式根目录、r20、r13 A/B 当前返回 HTTP 200。验收期的发布只走独立 Cloud 预览。
