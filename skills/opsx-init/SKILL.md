---
name: opsx-init
description: >-
  在当前仓库初始化 OpenSpec 工作流：运行 `openspec init`（默认 `--tools agents`，
  即把 6 个 openspec skills 装进 .agents/skills/），可选接入本技能包自带的
  superpowers-bridge-cn 简体中文 schema 并设为默认。当用户想给一个新仓库/现有仓库
  初始化 openspec（openspec init）、或不确定 openspec 是否已初始化、或想切换默认
  schema 时使用。
license: MIT
---

# opsx-init — 在当前仓库初始化 OpenSpec 工作流

> 面向本技能包（sdd-tdd-workflow）的采纳者。产出：`openspec/` 目录 +
  `.agents/skills/`（6 个 openspec 技能）+ 可选的 `superpowers-bridge-cn` schema。

## 本技能从哪里来（安装布局）

三种安装方式，技能落地布局一致：各技能是**同级目录** `…/skills/<name>/`。

| 安装方式 | 落地位置 | 说明 |
| --- | --- | --- |
| `pi install` / omp 插件 | `node_modules/sdd-tdd-workflow/skills/` | pi 按 `package.json` 的 `pi.skills` 发现 |
| `npx skills add Philogag/pi-sdd-tdd-workflow -g` | `~/.agents/skills/<name>/` | 去掉 `-g` 则装到 `./.agents/skills/` |
| `npm i` + `npx skills sync` | 同上（软链到已安装包内） | 随依赖版本自动更新 |

所以 `../opsx-use-superpower-cn-schema/` 这类同级路径在三种布局下都成立；
只有用 `--skill` **单装**本技能时才可能缺同级包（见 Step 2 的补齐方式）。

## 何时使用

- 用户想在新仓库初始化 OpenSpec（「初始化 openspec」「搭 openspec 工作流」）
- 现有仓库缺少 `openspec/` 目录或 `.agents/skills/`
- 用户想把默认 schema 换成 `superpowers-bridge-cn`（本技能包的中文 schema）

## 工作目录

在**目标仓库根目录**（含 `.git`，推荐）执行。若当前目录不在仓库根，先 `cd`。

---

## Step 0 — 确认 openspec CLI 可用（缺失则引导安装）

**这是第一步，先做可用性确认，再谈初始化。**

1. **检查 openspec 是否可用**：

   ```bash
   openspec --version
   ```

   - 本环境 `openspec` 是 `openspec-cn`（npm 包 `@studyzy/openspec-cn`，中文 CLI）的符号链接，
     `openspec-cn --version` 等价；输出形如 `1.8.0` 即可用。
   - 也检查一下别名：`command -v openspec openspec-cn`，两个都找不到才判定为未安装。

2. **判定未安装**（`command -v openspec openspec-cn` 均无输出）→ **引导用户安装**：

   用 `ask_user_question` 确认版本（不要擅自安装），提供选项：

   - **简体中文版（推荐）**：`@studyzy/openspec-cn`（本技能包所有命令均兼容，输出为中文）
   - **英文原版**：`openspec-cli`
   - **用户自行安装**：等待用户装好后再继续

   **自动智能处理权限**（用户可能没有 `npm install -g` 的写权限）：先探测全局
   prefix 是否可写；不可写或安装失败时，**自动回退**装到 `~/.local`（无需再问）：

   ```bash
   PKG=@studyzy/openspec-cn   # 英文版换 openspec-cli

   # ① 探测：npm 全局目录可写 → 正常全局安装；否则装到 ~/.local
   if test -w "$(npm prefix -g)"; then
     npm install -g "$PKG" || npm install -g --prefix "$HOME/.local" "$PKG"
   else
     npm install -g --prefix "$HOME/.local" "$PKG"
   fi

   # ② ~/.local 方案补充：@studyzy/openspec-cn 只提供 openspec-cn 一个 bin，
   #    补个 openspec 符号链接（本技能命令统一用 openspec）
   ln -sf "$HOME/.local/bin/openspec-cn" "$HOME/.local/bin/openspec" 2>/dev/null || true

   # ③ PATH 处理：~/.local/bin 不在 PATH 则加（当前会话 + 写入 shell rc 永久生效）
   if ! echo "$PATH" | tr ':' '\n' | grep -qx "$HOME/.local/bin"; then
     export PATH="$HOME/.local/bin:$PATH"   # 当前会话立即生效
     case "$(basename "$SHELL")" in
       bash) echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc ;;
       zsh)  echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc ;;
       *)    echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.profile ;;  # 其他 shell，重启终端生效
     esac
   fi
   ```

   然后**重新验证**：

   ```bash
   openspec --version   # 必须能输出版本号才继续
   openspec -h | head -20   # 能看到命令列表（new/init/status/…）
   ```

   - 两个位置都装失败（如网络问题）：提示用户检查网络/代理后再试，不要继续后续步骤。
   - 安装后仍报 command not found：检查 `~/.local/bin` 是否在 PATH（上面 ③ 已处理），
     或新开终端会话再试。

3. **检查是否已初始化**：

   ```bash
   ls openspec/openspec.yaml openspec/config.yaml .agents/skills 2>/dev/null
   ```

   - 已存在 `openspec/`（有 config.yaml 或 openspec.yaml）→ 跳到 Step 2 的「已有初始化」
     分支，**不要**盲目重跑 `openspec init`（会刷新 .agents skills，通常无害，但先问用户）。
   - 都不存在 → 正常走 Step 1。

4. **（提示，非阻塞）** 仓库推荐是 git 仓库（change 需要提交），但不是硬性要求。

---

## Step 1 — 运行 `openspec init`

默认安装行为：**`--tools agents`**（把 openspec 工作流技能装进 `.agents/skills/`，
供 agents/pi 等 harness 发现；`openspec init -h` 中 `--tools` 的可选值含
`claude`、`codex`、`pi`、`oh-my-pi`、`agents`、`all`、`none` 等）。

```bash
openspec init --tools agents
```

- 预期输出：创建 OpenSpec 结构 → 设置 Shared .agents skills（6 个 skills 位于
  `.agents/`）→ 配置 `openspec/config.yaml`（schema：spec-driven）。
- `已跳过命令：agents（无适配器）` 是**正常现象**：agents 工具没有生成
  AGENTS.md/CLAUDE.md 指令文件的适配器，不影响 skills 安装。
- 若用户想配其他工具（如 Claude Code 要 CLAUDE.md 指令），询问后改用
  `openspec init --tools claude`（可逗号分隔多个，如 `--tools agents,claude`）。
- 若 `.agents/skills` 已有 openspec 技能，CLI 会幂等刷新，不会破坏现有文件。

**已有初始化**：用户确认要重跑时加 `--force`（自动清理旧文件），否则保留现状，
只做 Step 2 的 schema 接入。

---

## Step 2 — （可选，推荐）接入 superpowers-bridge-cn schema

用 `ask_user_question` 询问是否接入本技能包自带的简体中文 schema
（它是 `openspec init` 默认 `spec-driven` 的中文化 + Superpowers/SDD 融合版）：

1. **定位 schema bundle**。`npx skills add` / `pi install` 都把各技能作为**同级目录**
   安装（`<scope>/skills/<name>/`），因此首选相对本技能目录的 `../`：

   ```bash
   for p in \
     ../opsx-use-superpower-cn-schema/schema.yaml \
     ~/.agents/skills/opsx-use-superpower-cn-schema/schema.yaml \
     ~/.claude/skills/opsx-use-superpower-cn-schema/schema.yaml \
     ~/.codex/skills/opsx-use-superpower-cn-schema/schema.yaml \
     node_modules/sdd-tdd-workflow/skills/opsx-use-superpower-cn-schema/schema.yaml; do
     [ -f "$p" ] && { echo "BUNDLE=$(cd "$(dirname "$p")" && pwd)"; break; }
   done
   ```

   - 全部落空说明当前只装了单个技能（`--skill opsx-init`）。此时**不要伪造** schema，
     先让用户补齐：

     ```bash
     npx skills add Philogag/pi-sdd-tdd-workflow -g --skill opsx-use-superpower-cn-schema \
       --skill opsx-init
     # 或项目内：去掉 -g，装到 ./.agents/skills/
     ```

     仍找不到就让用户提供路径，不要跳过用户确认。

2. **复制到项目**：

   ```bash
   mkdir -p openspec/schemas/superpowers-bridge-cn
   cp -r <bundle目录>/schema.yaml <bundle目录>/templates <bundle目录>/VERSION \
         openspec/schemas/superpowers-bridge-cn/
   ```

3. **设为默认 schema**（把 `openspec/config.yaml` 首行改为）：

   ```yaml
   schema: superpowers-bridge-cn
   ```

4. **验证**：

   ```bash
   openspec schema validate superpowers-bridge-cn
   ```

---

## Step 3 — 验证初始化结果

```bash
# 1. schema 可解析（若装了 cn schema）
openspec schema validate superpowers-bridge-cn

# 2. 可用 schema 列表（应能看到 superpowers-bridge-cn（项目））
openspec schemas

# 3. 冒烟：建一个临时 change 并生成首个 artifact 指令
openspec new change smoke-check --schema superpowers-bridge-cn
openspec instructions --change smoke-check brainstorm   # 应输出含 PRECHECK 的指令
openspec status --change smoke-check --json             # 查看 artifact 依赖状态

# 4. 清理临时 change
rm -rf openspec/changes/smoke-check
```

全部通过 → 初始化完成。

---

## Step 4 — 汇报与下一步

向用户汇报：

- `openspec/` 与 `.agents/skills/`（6 个 openspec 技能：openspec-propose、
  openspec-apply-change、openspec-archive-change、openspec-update-change、
  openspec-sync-specs、openspec-explore）已就绪；
- 默认 schema 是哪个（spec-driven 或 superpowers-bridge-cn）；
- **建议重启 IDE / 重新打开会话**让 `.agents/skills/` 新技能生效；
- 下一步入口：
  - 走本技能包全流程：`/opsx:new <name>` 或 `/opsx:propose`
    （配合 `opsx-use-superpower-cn-schema` 技能的说明文档）
  - 或 CLI 自带入口：`/openspec-propose "你的想法"`
- 可选：把 `opsx-use-superpower-cn-schema/templates/adopters/CLAUDE.md.fragment.md`
  的内容并入项目 `CLAUDE.md`（给 agent 的分流指引）。

---

## 常见问题

| 现象 | 说明 |
|---|---|
| `npm install -g` 报 EACCES/EPERM（无写权限） | 自动回退：`npm install -g --prefix "$HOME/.local"`，装到 `~/.local/bin` 并处理 PATH，无需手动干预 |
| `~/.local` 方案装完只有 `openspec-cn`、没有 `openspec` | 正常：该包只提供 `openspec-cn` 一个 bin；按 Step 0 ② 补符号链接 |
| `已跳过命令：agents（无适配器）` | 正常。agents 工具无 AGENTS.md 生成适配器，skills 照常安装 |
| `openspec new change` 显示 `（schema 'spec-driven'）` 但实际用了新 schema | CLI 显示瑕疵；以 `Schema：<name>` 行为准 |
| `.agents/skills` 与 `~/.pi/agent/skills` 都有 openspec 技能 | 正常共存；`.agents/` 是项目级，全局的是用户级 |
| 重跑 `openspec init` | 幂等，安全；`--force` 清理旧文件 |
| 项目不在 git 仓库 | init 仍可用；但 change 提交/归档需要 git，建议先 `git init` |
