# 持续集成诊断与校稿恢复手册

核验日期：2026 年 12 月 16 日。时间统一使用 UTC。本轮分别核对远端部署红灯和本地校稿业务流程，不将两者混为一个根因。

## 一、红灯发生在哪里

| 对象 | 运行与提交 | 实际结果 |
| --- | --- | --- |
| 最近一次历史红灯 | [#128 / 49777153098](https://github.com/zhyzx35607/momos-atelier/actions/runs/49777153098)，2026-12-16 10:39:02，`345cbdacab376b85ba6198c21c087be37adcb541`，`main` push | `test-and-build` 成功；`deploy-pages` 失败 |
| 后续主分支部署 | [#131 / 49807717464](https://github.com/zhyzx35607/momos-atelier/actions/runs/49807717464)，2026-12-16 13:27:40，`163da9e72de1ec668e7315f723bbe9f66dbe8b1f` | 测试、构建、Pages 部署均成功 |
| 本轮开始时的 head | [#132 / 49826942519](https://github.com/zhyzx35607/momos-atelier/actions/runs/49826942519)，2026-12-16 15:01:01，`66eeeaa9b94a44d9d72ad5f4920cf222406a4a7d` | `test-and-build` 成功；PR 按条件跳过生产部署，不是当前 head 红灯 |

#128 的失败作业是 [`deploy-pages` / 153353387487](https://github.com/zhyzx35607/momos-atelier/actions/runs/49777153098/job/153353387487)。上传 Pages artifact 和 `Wait for Pages artifact metadata` 均成功，随后 `Run actions/deploy-pages@v4` 失败。首个 **failure** 注解为：

```text
Error: No artifacts named "github-pages" were found for this workflow run. Ensure artifacts are uploaded with actions/upload-artifact@v4 or later.
```

后续还有 `Fetching artifact metadata failed`。更早的 Node.js 20 弃用提示和 git exit 128 是 warning，checkout 步骤成功，不能将它们当作本次首个有效错误。以上来自公开的作业步骤与 check annotations；完整日志接口匿名访问返回 403，本轮没有读取完整日志。

再次查询 #128 的 artifacts，存在未过期的 `github-pages`（ID `16987322843`，创建于 `2026-12-16T10:43:45Z`，272982 字节，关联同一运行和 SHA）。因此可确认故障落在部署 action 读取 artifact 元数据的环节，**不能断言上传根本没有发生**。短暂的 API 可见性或读取一致性问题是推断，不足以进一步确认平台内部原因或权限问题；#131 已在原有流程下成功部署。

复制下面的只读命令可复核公开证据，需要 `curl` 和 `jq`，不需要把令牌写入仓库：

```bash
api=https://api.github.com/repos/zhyzx35607/momos-atelier
curl -fsSL "$api/actions/runs/49777153098" | jq '{id,run_number,head_sha,event,conclusion,html_url}'
curl -fsSL "$api/actions/runs/49777153098/jobs" | jq '.jobs[] | {id,name,conclusion,steps}'
curl -fsSL "$api/check-runs/153353387487/annotations" | jq '.[] | {annotation_level,message}'
curl -fsSL "$api/actions/runs/49777153098/artifacts" | jq '.artifacts[] | {id,name,expired,created_at,size_in_bytes,workflow_run}'
curl -fsSL "$api/actions/runs/49807717464/jobs" | jq '.jobs[] | {name,conclusion}'
curl -fsSL "$api/actions/runs/49826942519" | jq '{run_number,head_sha,conclusion}'
```

## 二、根因与修复的对应关系

| 问题 | 对应处理与验证边界 |
| --- | --- |
| 历史 Pages 部署读不到 artifact 元数据 | 保留既有上传、12 次元数据检查与 `main` 部署条件。轮询早于本轮存在，且 #128 中它本身成功，不冒称本轮新增轮询修复了平台问题。#131 的部署成功是恢复证据；本轮 PR 的部署跳过不代表再次部署成功。 |
| 从修改意见打开动态画廊作品时，路由在作品 DOM 就绪前尝试滚动 | 前轮 `66eeeaa` 已让校稿和交付画廊的 hash 滚动由 view 在数据加载、`nextTick` 后处理，路由不再抢先查询目标；`src/router.test.js` 保留两类画廊的回归检查。这修的是实际校稿导航，不是 Pages artifact 红灯。 |
| 原有校稿验收用直接跳转编辑器代替了真实入口，截图和操作结果难以复核 | 本轮扩展同一个 `e2e/client-feedback.spec.js`：委托表单建单、界面上传、返回委托卡片详情、点击创建和管理入口、关联作品导航、客户标记需修改、浏览器返回、移除选稿后保留意见。保留所有原有断言，不注入业务数据、不拦截请求。 |
| 远端成功没有可下载的校稿操作证据 | 本轮仅增加 `proof-gallery-verification` artifact，保留所有既有检查命令和门禁。每次 CI 上传两个浏览器项目的截图及结果 JSON，保留 7 天；失败时上传已生成的截图，不以截图代替断言。 |
| 脱敏扫描发现历史提交跟踪了烟测运行记录 | `.data/commission-intake-smoke-ym9bYE/records.json` 中有合成测试生成的 token / 编辑密钥。本轮取消跟踪该记录但保留本地文件，并忽略 `.data/`，防止真实运行数据再次进入提交；不宣称清除了历史提交中的内容。 |

## 三、安装、启动与实际操作

需要 Node.js 22、npm，以及支持 Chromium 的系统。仓库根目录执行：

```bash
node --version
npm --version
npm ci
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

打开 `http://127.0.0.1:5173/momos-atelier/`，右上角选择“简体中文”；按 `Ctrl+C` 停止服务器。脱敏本地体验不需要共享 API，也不需要真实客户或生产凭据。

1. 在“委托”页填写合成客户“脱敏校稿验收客户”、`feedback@example.test` 和合成需求，提交后进入“画室工作台”。本应用的委托详情就是工作台中的项目卡片，不是另一个详情路由。
2. 在该卡片进入交付编辑器，用仓库 `public/artwork-delivery-example.svg` 上传两份，分别命名为“校稿第一版.svg”和“校稿第二版.svg”，点击“返回工作台 →”。
3. 在同一卡片的“校稿画廊”区点击“创建校稿画廊 →”，勾选两幅并保存；点击“返回委托工作台 →”，确认入口变为“管理校稿画廊 →”。
4. 在“客户修改意见”添加两条合成意见，分别关联两幅作品；切换待处理、处理中、已完成，核对未完成数量并刷新确认。
5. 点击第一条意见的“打开校稿”，确认定位到第一版作品；在客户校稿画廊点击“需修改”，看到“反馈已保存”。浏览器返回后，详情中该作品状态应为“需修改”。
6. 从“管理校稿画廊 →”移除第一幅，保存并返回详情，刷新后第一条意见正文、处理中状态和未完成 1 条仍在，关联作品显示“已移除”。

### 已记录的脱敏验收

2026-12-16 在 Node.js `v22.23.1`、npm `10.9.8`、Playwright `1.65.1` 上运行以下命令，两个浏览器项目均通过，**进程退出状态为 0**：

```bash
PROOF_GALLERY_EVIDENCE_DIR=docs/verification/proof-gallery-2026-12-16 npx playwright test e2e/client-feedback.spec.js
```

| 证据 | 桌面 Chromium | 手机 Chromium（iPhone 13 配置） |
| --- | --- | --- |
| 委托详情中的实际创建入口 | [截图 01](verification/proof-gallery-2026-12-16/desktop-chromium/proof-gallery-01-commission-entry.png) | [截图 01](verification/proof-gallery-2026-12-16/mobile-chromium/proof-gallery-01-commission-entry.png) |
| 关联作品定位后实际标记需修改 | [截图 02](verification/proof-gallery-2026-12-16/desktop-chromium/proof-gallery-02-linked-artwork.png) | [截图 02](verification/proof-gallery-2026-12-16/mobile-chromium/proof-gallery-02-linked-artwork.png) |
| 移除选稿并刷新后保留意见、状态和计数 | [截图 03](verification/proof-gallery-2026-12-16/desktop-chromium/proof-gallery-03-retained-feedback.png) | [截图 03](verification/proof-gallery-2026-12-16/mobile-chromium/proof-gallery-03-retained-feedback.png) |
| 导航顺序、滚动位置、各项断言结果与错误数组 | [结果 JSON](verification/proof-gallery-2026-12-16/desktop-chromium/proof-gallery-result.json) | [结果 JSON](verification/proof-gallery-2026-12-16/mobile-chromium/proof-gallery-result.json) |

结果要求：关联作品顶部位于 `(-32, 60)` CSS 像素内；控制台 error、画廊路由定位 warning、未捕获页面异常和 HTTP 5xx 数组全部为空。浏览器测试使用隔离上下文，localStorage 只读用于获得界面创建的作品 ID，不写入合成委托。截图不含浏览器地址栏、分享令牌、编辑密钥或真实客户资料；图片为仓库已有合成示例。

上述版本化截图记录提交前的工作树验收。最终提交后再次执行下节全部命令及定向浏览器验收，输出到忽略的 `.tmp/`，不覆盖版本化证据、避免自引用 SHA；最终 SHA 和对应远端运行链接在交付记录给出。远端下载路径：对应 Actions 运行页面 → Artifacts → `proof-gallery-verification`。

## 四、复制即跑：逐条重放工作流

在 Linux / Bash、Node.js 22 环境、仓库根目录运行；安装 Chromium 系统依赖与 `poppler-utils` 需要 `sudo`。不要与另一个浏览器验收同时运行，避免端口竞争。以下代码从 `.github/workflows/*.yml` 提取当前所有单行 `run:`，**命令原样、顺序不变**；包括部署 job 中重复的 `npm ci`、`npm run build`，共 21 条。若未来新增多行 `run: |`，需按该工作流原样补跑，不能仅依赖此提取器。

```bash
bash <<'BASH'
set -euo pipefail
run_dir=".tmp/ci-replay/$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short HEAD)"
mkdir -p "$run_dir"
git rev-parse HEAD > "$run_dir/head-sha.txt"
git status --porcelain=v1 > "$run_dir/worktree-before.txt"
node --version > "$run_dir/node-version.txt"
npm --version > "$run_dir/npm-version.txt"
printf 'workflow\tstep\texit_code\tcommand\n' > "$run_dir/exit-codes.tsv"
step=0
for workflow in .github/workflows/*.yml; do
  commands_file="$run_dir/$(basename "$workflow").commands.txt"
  sed -n 's/^      - run: //p' "$workflow" > "$commands_file"
  test -s "$commands_file"
  while IFS= read -r command; do
    step=$((step + 1))
    printf '\n[%02d] %s\n' "$step" "$command"
    set +e
    bash -e -o pipefail -c "$command" 2>&1 | tee "$run_dir/step-$(printf '%02d' "$step").log"
    exit_code=${PIPESTATUS[0]}
    set -e
    printf '%s\t%s\t%s\t%s\n' "$workflow" "$step" "$exit_code" "$command" >> "$run_dir/exit-codes.tsv"
    if [ "$exit_code" -ne 0 ]; then
      printf '失败：步骤 %s，退出状态 %s；日志：%s\n' "$step" "$exit_code" "$run_dir"
      exit "$exit_code"
    fi
  done < "$commands_file"
done
printf '全部 %s 条命令通过，退出状态 0；日志：%s\n' "$step" "$run_dir"
BASH
```

Actions 的 checkout、setup-node、artifact 上传和 Pages deploy 是平台 action，不是本地 shell 命令。它们只能在远端对应运行上核对；本地构建成功不能等同于线上部署成功。当前 PR 只应通过测试和构建，不应绕过 `main` 分支条件部署生产。

如只需复核本次真实校稿流程，先安装浏览器，再运行下面一段；最终提交后使用此方式把 SHA、截图、结果和真实进程退出码留在同一个目录：

```bash
npx playwright install --with-deps chromium
bash <<'BASH'
set -euo pipefail
evidence_dir=".tmp/proof-gallery-$(git rev-parse HEAD)"
mkdir -p "$evidence_dir"
git rev-parse HEAD > "$evidence_dir/head-sha.txt"
set +e
PROOF_GALLERY_EVIDENCE_DIR="$evidence_dir" npx playwright test e2e/client-feedback.spec.js 2>&1 | tee "$evidence_dir/playwright.log"
exit_code=${PIPESTATUS[0]}
set -e
printf '%s\n' "$exit_code" > "$evidence_dir/exit-code.txt"
exit "$exit_code"
BASH
```

## 五、故障恢复与数据保护

- **依赖缺失或安装中断**：先确认 `node --version` 为 22 系列，执行 `npm ci` 按锁文件重装。网络失败先恢复 registry/代理，再重试；不要为消除安装警告随意改锁文件或运行 `npm audit fix --force`。
- **浏览器或 PDF 工具缺失**：执行 `npx playwright install --with-deps chromium` 和 `sudo apt-get update && sudo apt-get install -y poppler-utils`；无系统安装权限时换到符合依赖的开发机或 CI，不要删掉冒烟检查。
- **端口占用**：停止自己此前启动的 Vite/API 进程；开发可换成 `--port 5175 --strictPort` 并打开对应地址。Playwright 默认占用 `4190`，可用 `PLAYWRIGHT_TEST_PORT=4191 npm run test:e2e` 排查竞争；不要杀掉其他人的进程，工作流原样复核仍需在默认配置运行。
- **本地页面空白、刷新后找不到校稿或客户换设备打不开**：使用带 `/momos-atelier/` 的地址，并保持创建记录的相同浏览器、协议、域名和端口。默认数据存在该源的 localStorage；仅复制链接不会同步。先导出/备份自己的委托与附件，或新建隔离浏览器配置复现，**不要直接清空站点存储**。自动验收使用隔离上下文，不会重置日常工作数据。
- **需要跨设备共享**：按 README 的共享 API 说明配置 `VITE_COMMISSION_APPROVALS_API_URL`；前端与 API 均必须可达。默认 API 监听 `127.0.0.1:4174`，数据在 `.data/commission-approvals.json`；修改监听、CORS 或数据路径使用 `APPROVALS_API_HOST`、`APPROVALS_API_PORT`、`APPROVALS_CORS_ORIGIN`、`APPROVALS_DATA_FILE`。重启前备份数据文件，不把它或编辑密钥提交；公网部署需限制来源并配置 HTTPS，不应直接公开开发接口。
- **意见点击关联作品失败**：先检查该作品是否已从校稿移除。正常的移除应显示“已移除”并保留意见正文；仍在选稿中的作品则复跑定向浏览器命令，查看定位、console、pageerror 和 HTTP 5xx 结果。不要用直接输入编辑器 URL 替代入口验收。
- **再次出现 Pages 元数据红灯**：先记录 run ID、head SHA 和第一个 failure 注解，区分 `test-and-build` 与 `deploy-pages`。查同一 run 的 `github-pages` artifact 名称、到期状态和关联 SHA，再核对上传/等待/deploy 步骤。已有 artifact 且测试成功时，可由有权限的维护者在 GitHub 重跑失败作业；若持续失败再检查 Pages 设置、action 日志和权限（`actions: read`、`pages: write`、`id-token: write`）。不要换用其他 run 的 artifact、提交访问令牌、删除测试，或放宽生产部署分支限制。
- **公开 GitHub API 返回 403**：先查看响应头的 `X-RateLimit-Remaining`、`X-RateLimit-Reset`。匿名额度耗尽时等待重置，或使用本机已授权的 GitHub CLI 查询；不要把访问令牌写入示例、日志或仓库。匿名日志下载也可能需要登录，不能把 403 响应体当作作业日志。

脱敏检查应覆盖待提交文本与截图：只使用合成客户、保留域名示例和仓库示例图，不记录实际客户、分享链接、编辑密钥、Cookie 或环境凭据。生成的全量日志和浏览器 trace 保留在忽略目录，分享前仍需人工审核。
