# 第三轮 CI 恢复记录

## 远程日志读取边界

- 目标运行：`50734778080`，工作流：`Momo's Atelier CI`。
- 用户提供的失败步骤：`commission-smokes / 验证委托草稿续填`；`test-and-build / Verify all CI jobs succeeded` 是依赖结果聚合，并非独立业务异常。
- 2026-12-22 在当前环境重新执行 `gh api repos/zhyzx35607/momos-atelier/actions/runs/50734778080/logs`：退出码 `4`，GitHub CLI 未登录，提示使用 `gh auth login` 或 `GH_TOKEN`。没有取得完整远程日志。
- 同日匿名读取运行、jobs 与 logs API 均返回 HTTP `403`，响应为 API 限流；上一轮读取完整日志还收到权限不足。本文不保存令牌、出口地址或认证文件。
- 因而远程草稿续填的首个异常**尚不能确认**，不得将下面的本地预览异常等同于该远程故障。需要具备 Actions 日志读取权限的身份重新读取完整日志及 `commission-draft-resume-<sha>` artifact。

## 首个有效的本地异常

原命令 `npm run smoke:commission-review` 在真实 Chromium 中间歇失败：

```text
AssertionError [ERR_ASSERTION]: 窄屏需求单预览没有横向溢出
innerWidth=390, clientWidth=390, scrollWidth=1132, bodyScrollWidth=1132
navWidth=1120, navCssWidth=1120px, navMaxWidth=none
matchesCompactNavigation=true, linksCssPosition=absolute, linksCssVisibility=hidden
```

这证明媒体查询已经切换到窄屏，但导航宽度仍为桌面宽度；不是预览文案断言或剪贴板失败。与之相邻的本地草稿续填命令通过，不足以说明远程失败已经解决。
