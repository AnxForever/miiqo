# 米可兔 Agent 成长手册

从普通画布的创作菜单进入。创作者可以核对米可兔记住了什么、某个手法的依据和这一轮还有哪些画面值得检查。复用现有 Base UI、Motion、React Flow、Tiptap 和图标。新增依赖为零。

## 界面与操作

```text
米可兔  成长手册                         刷新  关闭
       3 条偏好 · 1 项个人技能
      创作偏好     导演经验     近期复盘
最近一轮   12 月 27 日 16:20             已完成
画面验收   1 / 2              1 项生成异常
展开画面记录
  ✓  图片  雨巷入口     已查看      定位
  ○  视频  推门         待查看      定位   检查
  !  图片  屋檐         生成失败    定位
```

桌面手册宽 590px，上限 96vw × 86dvh，内容独立滚动。标题、刷新和页签固定。面板切换以 120ms、cubic-bezier(.2,0,0,1) 从下方 3px 淡入。展开由键盘和触屏共用的原生控件完成，定位使用画布已有的 240ms 平移。系统减少动态效果时直接切换、定位。窄屏长标题换行，操作允许折行，保留文字状态和焦点环。

## 逐项依据与验收（2026-12-27）

|功能|调研与本地证据|采用的行为与验证|
|---|---|---|
|偏好|[记忆管理](https://help.openai.com/en/articles/8590148-memory-in-chatgpt) 与 creative-memory.ts|按主题、个人或本画布查看，展示聊天确认、手动来源。画布同主题优先。手动更正展示原值，保存携带 revision。409 保留输入，核对最新值后再提交。遗忘需确认，旧记录保持失效，后续明确确认可重新学习。|
|导演经验|director-learning.ts、director-tools.ts 和 [Frame.io 作品审阅](https://help.frame.io/en/articles/9105251-commenting-on-your-media)|按手法、场景、反例检索。每张独立画布取最新结论，至少 3 份认可且认可率达到 80% 才成为个人技能。平局计入分母，弃权单列。复盘依据含观察与局限，仅当前画布的作品可定位。|
|画面复盘|历史缺口为只有总数。[审阅中的时间定位](https://help.frame.io/en/articles/9105251-commenting-on-your-media) 与 tasks.settled、tool.end|最近六轮，按事件顺序配对生成和查看。保留任务原有顺序、节点名称、媒体类型、结果与时间。区分生成失败、查看成功和用户认可。重复通知去重，同节点重新生成时只匹配最新一版。旧记录保留汇总。定位失败留在原处。检查先写入草稿。|
|A/B 盲投|[Frame.io 对比](https://help.frame.io/en/articles/9952618-comparison-viewer)、[媒体时间轴](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/timeupdate_event)|图片通过滑杆对齐，视频共享较短时长，等待、出错或隐藏时同步暂停。按故事、构图、情绪、节奏、总体逐项选择，提交前隐藏试验版身份。|
|插话|[VS Code 待处理消息](https://code.visualstudio.com/docs/chat/chat-overview) 与 Pi 收件箱|排队后只可变为已读、已撤回、已丢弃之一。撤回成功才从队列移除。文字可撤回并追加到所属会话草稿，带附件时提供撤回。已读冲突保留服务端结果。|
|恢复|历史缺口为预算耗尽时有无效继续按钮。[中断与恢复](https://docs.langchain.com/oss/javascript/langgraph/interrupts) 与 engine.resume|超时、失败或主动停止可重新编辑原消息。中断、步数上限可继续。预算用尽仅提供标明金额的追加操作。忙碌或请求提交期间阻止重复操作。|
|CLI 授权|[设备码确认](https://www.rfc-editor.org/rfc/rfc8628)、[细粒度授权](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)、configureAutomation|个人登录授予账号权限。定时协作使用单画布凭据，1 到 168 小时，生成另设 1 到 100000 根胡萝卜累计上限。终端确认并持有凭据，网页只查元数据、确认撤销。授权后用 canvas status 和 canvas graph 检查。个人成长手册使用账号登录。|
|CLI 分发|[GitHub Release 下载规则](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) 与 release-docker.yml|版本、包及校验值一起核对。开发包可以离线安装。2026-12-27 检查最新公开包和清单均返回 404，发布后复核。|

## 状态与接口

- `GET /api/v1/canvas/:id/agent/growth` 校验站点、登录用户和画布权限。打开或切换画布时重新加载。读取失败显示重试，空手册可以创建偏好、发起复盘或盲投。
- `PUT /api/v1/canvas/:id/agent/growth` 接受 save、forget、forget_method 和当前 revision。保存中锁定提交。迁移 9 记录手工覆盖，聊天决定仍可追溯。
- `DELETE /api/v1/agent/runs/:rid/interject/:mid` 由运行服务核对消息状态。重复撤回返回同一结果。按事件顺序回放时只影响指定消息。
- `growth-book.tsx`、`message-list.tsx`、`steer-tray.tsx`、`shot-compare.tsx` 与 `automation-panel.tsx` 使用站点现有中英文文案、浅色和深色主题变量。
