# 单作品离线展示页：第二轮审阅证据

## 提交身份与完整补丁

- 被审阅的实现提交：`e8e9c85f0b8a03ac3874648c54ec97bc30d9fc66`。
- 直接父提交：`e80e9547c7776c2b78ae0689b4e6596666c88a5e`。
- [完整补丁](verification/work-offline-preview-2026-12-19/implementation.patch)包含该提交的全部 7 个文件、1106 行新增和 4 行删除；不是节选，也不只包含导出函数。
- 补丁 SHA-256：`aaa8102e4381c81c7afc5afbfd20161df135cfc3727819dbfd79c14428ca0d49`。
- [补丁校验记录](verification/work-offline-preview-2026-12-19/implementation-verification.txt)确认补丁与 Git 差异逐字节相同，在父提交的临时索引中应用后，得到实现提交的同一棵树：`60fc6affa561407953d2409de541536d5d64cfdf`。

生成完整补丁的原命令：

```bash
git diff --binary --full-index --no-ext-diff \
  e80e9547c7776c2b78ae0689b4e6596666c88a5e \
  e8e9c85f0b8a03ac3874648c54ec97bc30d9fc66
```

本轮只补充可审阅证据、复跑驱动及文档入口，不改产品实现、工作流、测试断言、依赖或锁文件。下述输出是在上述实现提交上重新实际执行产生的证据，不冒充第一轮未留存的历史输出，也不冒充 GitHub Actions 的远端运行结果。

| 实现提交中的文件 | 完整改动范围 |
| --- | --- |
| `.github/workflows/ci.yml` | 拆分图库相关 smoke job，新增离线浏览器验证及始终上传证据，扩展总门禁；全部变化见下一节。 |
| `README.md` | 新增离线展示页的用户步骤、支持/拒绝的资源、与备份恢复的区别、复跑命令及 CI 证据位置。 |
| `package.json` | 只新增 `smoke:work-offline-preview` 命令，没有新增依赖。 |
| `src/components/WorkLightbox.vue` | 详情加入下载按钮、忙碌/成功/失败反馈；截取当前成稿及文字，生成 HTML Blob 并下载，清理临时 URL，关闭/切换详情时失效旧任务。 |
| `src/features/work-offline-preview/offlineHtml.js` | 新增单作品静态 HTML、中文安全文件名、文字转义、内嵌图像、SVG 白名单/本地片段引用校验、栅格签名及实际解码检查、限制性 CSP。 |
| `src/features/work-offline-preview/offlineHtml.test.js` | 新增导出边界与安全单测，包含非默认场景、重复色槽、输入不变、危险 SVG、远程/损坏图片等断言。 |
| `scripts/smoke-work-offline-preview.mjs` | 新增真实 UI 创建保存、下载、保存状态不变、隐私负向探针、停服后离线 `file:` 打开、正文/资源核对，以及结构化证据。 |

## 工作流的全部变化

以下对应完整补丁中的 `.github/workflows/ci.yml`，不是只列新冒烟命令：

1. 从 `gallery-smokes` 移出原有 ZIP 与多作品 HTML 导出验证，建立独立 `gallery-export-smokes`，补上自己的 `npm ci` 与 Chromium 安装。在该 job 加入单作品离线展示页验证，使用 `pipefail`、`tee` 保存完整合并输出，随后 `if: always()` 上传 `work-offline-preview-${{ github.sha }}`。
2. 将原有未保存恢复 smoke 移入独立 `unsaved-work-recovery-smoke`，补上自己的依赖和浏览器安装。原运行命令、证据环境变量、`always()` 上传及产物名保留。
3. 将原有单作品备份恢复 smoke 移入独立 `work-backup-restore-smoke`，同样补上安装步骤，保留原命令与证据上传。
4. `test-and-build.needs` 从 6 项扩为 9 项；为上述三个 job 增加结果环境变量，并逐项断言全部为 `success`。不是仅新增 job 而不接入门禁。
5. 原有 smoke 命令没有删除。`quality`、六分片 E2E、commission/artwork/delivery job、触发器、权限及 Pages 的主分支 push 条件均未修改。

本地复跑展开 E2E 的六个矩阵分片，共 **64 个 shell 步骤**：

| Job | 展开后的 shell 步骤数 |
| --- | ---: |
| `quality` | 5 |
| `end-to-end` | 18（6 × 3） |
| `commission-smokes` | 6 |
| `artwork-smokes` | 9 |
| `gallery-smokes` | 7 |
| `gallery-export-smokes` | 5 |
| `unsaved-work-recovery-smoke` | 3 |
| `work-backup-restore-smoke` | 3 |
| `delivery-smokes` | 5 |
| `test-and-build` | 1 |
| `deploy-pages` | 2 |

## 实现与验收断言索引

导出入口为 `src/components/WorkLightbox.vue:146`，静态页面生成入口为 `src/features/work-offline-preview/offlineHtml.js:150`。调用只传入当前作品的标题、正文、图像和语言，不序列化应用状态或浏览器存储。标题与正文作为文本转义；图像嵌入同一个 HTML，页面不包含运行脚本或登录逻辑。

单测从 `src/features/work-offline-preview/offlineHtml.test.js:42` 开始，覆盖中文、换行、HTML 转义、CSP、非默认场景、重复色槽、源对象未修改、安全文件名；从第 138 行覆盖危险 SVG，从第 162 行覆盖本地 PNG/SVG、Blob、拒绝远程资源、失败响应、伪造格式及损坏栅格解码。现有其他测试未改写或删减。

浏览器脚本使用正式首页 `/momos-atelier/` 及主导航“作品集”，不是测试专用页面。只为空响应外部 Google Fonts，不替换业务请求。无关作品和私有哨兵会注入存储以测试排除边界，但**被导出的中文作品通过正式界面复制、输入并点击保存产生**，不是通过注入存储伪造。

| 待确认事实 | `scripts/smoke-work-offline-preview.mjs` 中的实际断言 |
| --- | --- |
| 从正式界面创建并保存中文作品 | 第 347、371 行：打开 `cloud-tea`，确认不是默认 `sakura-dream` 场景，点击“复制作品”；修改标题、两行中文正文及第三行文本探针、五个色槽，点击“保存副本”，等待“副本已保存。”且草稿状态隐藏；刷新重开比较全部内容与成稿。 |
| 从作品详情真实下载 HTML | 第 257、411 行：监听下载事件，确认 UTF-8、中文安全文件名、内容非空；详情无导出错误。 |
| 不泄露其他作品或浏览器私有数据 | 第 257 行：对两个导出文件各检查 8 个禁止值，共 16 项排除断言，包括无关作品、配置/会话哨兵、私有键名及作品存储键。不是只检查当前作品可见。 |
| 不改变保存状态或原作 | 第 411、418 行：导出前后完整 `localStorage`/`sessionStorage` 快照全等；比较原作标题、正文、场景、实际配色和原作存储；刷新后再重开已保存副本与编辑器，比较标题、正文、全部色槽，并再次比较存储。 |
| 本地图片同样可独立展示 | 第 439 行：通过正式“添加本地图片”输入合成 160 × 120 PNG，在详情确认解码尺寸并下载；存储仍与导出前全等。 |
| 确实停服后在断网的新上下文打开本地文件 | 第 477、483、487 行：关闭作者上下文，停止 Vite 并确认进程退出；分别新建两个 `offline: true` 上下文，直接 `goto(file:)`；第 285 行检查协议及 `navigator.onLine === false`。 |
| 中文正文与资源完全对应 | 第 285 行：标题/正文逐字比较，保留换行；SVG 几何与成稿配色快照相同；PNG data URL 字节相同且实际解码尺寸为 160 × 120；检查 CSP、无脚本/事件/外链/CSS 请求，图片完成解码。 |
| 不能带浏览器异常通过 | 第 491 行：console/page/request/HTTP 错误均为 0，下载 2 次、本地文档请求 2 次、额外资源请求 0 次。 |

输入使用可公开的合成数据：标题为 `云端茶会 · 离线展示 <>&"' ☁`；正文包含中文换行与作为普通文本显示的 HTML/脚本探针；色槽依次为 `#246b78`、`#246b78`、`#fff6db`、`#ef996f`、`#b9d8b2`。重复色槽用于检测去重或错位，特殊字符用于检测转义，均非真实个人数据。

## 实际执行证据

- [全部工作流命令、环境、退出码与日志哈希](verification/work-offline-preview-2026-12-19/workflow-results.json)。每一步的 `log` 指向保存完整 stdout/stderr 的文件，不是摘录成功行。
- [直接解析工作流的复跑驱动](verification/work-offline-preview-2026-12-19/run-workflow.py)。命令来自 YAML，矩阵仅展开 shard；`runner.temp` 替换为本机临时证据目录，门禁结果来自前置 job 的实际成功结果，没有预填 `success`。

浏览器输出、截图、安全扫描与最终统计随实际运行结果归档在同一证据目录；以记录中的实际开始/结束时间和退出码为准。

## 复跑与范围边界

在仓库根目录，使用 Node 22、Python 3 和 PyYAML：

```bash
python3 docs/verification/work-offline-preview-2026-12-19/run-workflow.py
```

有已有记录时使用 `--resume`，通过的步骤复用，失败步骤保留原日志并新增 attempt。若要完全重新执行，请在独立检出中使用空的证据输出目录，避免覆盖这次已提交的记录。

- 每个 shell 使用 `bash --noprofile --norc -e -o pipefail -c` 执行 YAML 中的原始命令；所有重复安装步骤均实际执行，不去重，也不替换为仅跑新增测试。
- 环境设置 `CI=true`；因本机曾出现 npm 可选原生绑定缺失，显式设置 `NPM_CONFIG_INCLUDE=optional` 并使用新的 `.tmp/review-npm-cache`。没有改依赖或跳过断言。
- 本地只执行 `run`，不执行 checkout/setup-node/upload-artifact/GitHub API/Pages 等 Actions，也不模拟独立 runner、并行调度和 6 分钟 job 超时。为覆盖全部 shell 命令，额外执行 `deploy-pages` 的 `npm ci` 与 `npm run build`，这不代表发生部署。
- 当前 feature 分支不满足 `push main` 的 Pages 部署条件。此处只证明本地 shell 命令和真实浏览器断言的结果；远端 CI 是否成功、产物是否上传及 Pages 是否部署须另看对应 Actions 运行，不能从本地结果推断。
