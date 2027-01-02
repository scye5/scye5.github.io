# 从 Obsidian 发布到 Blog

## 直接选取其他目录中的笔记

在主页仓库的 PowerShell 中运行 `.\bin\publish-notes.ps1 -Pick`。可按 Ctrl 多选 Markdown 文件。选择后立即在本地生成预览，不会修改原笔记。也可用 `-AddNote "D:\notes\课程\示例.md"` 指定文件。

选中的文件保存在本机忽略目录 `.quartz-local/selected-notes.json`。无须添加属性，脚本会从首行一级标题或文件名取标题，并以首次选择日为默认日期。明确标记 `publish: false` 或 `draft: true` 的笔记会跳过。对于手动选中的笔记，附件应放在对应笔记旁的 assets 子目录。

- `.\bin\publish-notes.ps1 -List` 列出额外选择的路径。
- `.\bin\publish-notes.ps1 -Publish` 同步并公开所有仍选中的文章，包括后续修改和 Blog 目录中已勾选的笔记。请先核对预览。
- `.\bin\publish-notes.ps1 -RemoveNote "D:\notes\课程\示例.md"` 从选择清单移除原路径，随后用 `-Publish` 正式撤下。即使原文件已移动，也可指定旧路径。

## 用 Blog 目录的属性发布

默认只扫描 D:\notes\Blog。使用独立的 Markdown 文件，文件名决定网址，请保持稳定。可在子目录分类，笔记文件名须唯一，推荐使用英文、数字和连字符。Quartz 会把公开笔记放在同一层。

```yaml
---
title: Einops for Deep Learning
date: 2026-12-30
description: "A practical PyTorch tutorial."
tags: [einops, pytorch, deep-learning]
publish: true
---
```

用 Obsidian 的复选框设置 publish，日期使用 YYYY-MM-DD。标题从属性读取，正文从二级标题开始。draft: true 会跳过该笔记。仅允许公开内容进入选中笔记的正文，勿包含私人批注、密钥、私人链接或不可信的 HTML。发布前检查代码块和图片元数据。取消发布不能清除 Git 历史或其他人的缓存。

笔记之间用 [[Other-Note]]，目标同样需要勾选发布。将公开附件放入 Blog/assets，使用 ![[assets/plot.png]] 或 ![说明](assets/plot.png)。支持 PNG、JPEG、WebP、GIF、AVIF 和 PDF。脚本检查常见的行内链接和双链，不处理参考式链接、原始 HTML 资源或代码生成的路径。

## 在主页仓库根目录运行

- 本地同步和预览：`node bin/publish-notes.mjs`。若 Docker 未运行，先执行 `docker compose up -d`，等待重建后打开 http://localhost:8080/blog/ 。
- 检查 Git 范围：`node bin/publish-notes.mjs --check`，更新本地生成物但不暂存、提交或推送。
- 发布：`node bin/publish-notes.mjs --publish` 或 `.\bin\publish-notes.ps1 -Publish`。首次包含 Blog 配置、发布工具和生成物，之后仅提交生成物和清单。脚本会检查 main 是否已同步，并拒绝已有暂存内容。推送后查看 https://github.com/scye5/scye5.github.io/actions/workflows/deploy.yml 。
- 撤回：取消 publish，再执行发布。要撤下最后一篇，额外加 `--allow-empty` 或 `-AllowEmpty`。脚本仅移除清单中的旧生成物。
- 工具要求 Git 和 Node.js 22.22+。首次运行需要网络下载锁定的 Quartz 5.6 和依赖。配置文件为 _quartz/quartz.config.yaml。源码、依赖和临时文件在 .quartz-local 内，不随主页提交。
- 不直接编辑 notes/、_posts/quartz/ 和 _quartz/generated.json。Blog 列表从索引读取，正文和资源在 notes/。原 al-folio 演示文章保留在 _posts，已从 _config.yml 排除。要改用另一来源，可设置 NOTES_SOURCE 环境变量指向另一个专门用于发布的文件夹。
