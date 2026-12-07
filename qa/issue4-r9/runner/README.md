# Issue 4 r9 Playwright 验收

使用 Node.js 22 和 Playwright 1.58.2。脚本直接访问固定 GitHub Pages 预览，通过鼠标、触摸、滚轮和表单执行测试。护照使用每次新建的浏览器目录，关闭后在同一隔离目录重开，完成后清理。目录请求故障和网络模拟仅在当前测试上下文生效。

```sh
npm ci
npx playwright install chromium firefox webkit

for suite in release search globe geography srilanka passport touch memorial language cache perf; do
  npm test -- "$suite"
done
```

每组分别在 `artifacts/<suite>/` 保存在线断言、控制台、截图和交互组录屏。设置 `FP_QA_ARTIFACTS` 可换输出位置。任何失败断言会返回非零状态，各组继续记录独立用例。性能组可用 `FP_PERF_PROFILE=Chromium`、`Firefox` 或 `WebKit` 运行指定引擎。系统已有的 Chromium 可通过 `FP_CHROMIUM=/usr/bin/chromium` 使用。仅当系统需独立信任库时，设置 `FP_FIREFOX_NSS` 指向含可信根的 NSS 配置目录。可通过 `FP_WEBKIT` 指定环境自带的 WebKit 启动包装器。

`cases.json` 是报告使用的去重验收结论。重新执行时可对照断言和同名证据。性能时间会受浏览器、缓存和主机负载影响。条件未满足而失败的查找路径，与引擎缺依赖等未执行用例分开记录。
