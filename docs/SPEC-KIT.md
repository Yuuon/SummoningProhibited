# 在 Codex 中使用 Spec Kit

从当前工作树根目录打开 Codex。先读[项目宪章](../.specify/memory/constitution.md)和[房间工程规格](TECHNICAL-SPEC.md)的依据与职责。
本次接入使用 Specify CLI 1.5.1 的 Codex 集成。已有工作树包含项目技能，无需再次初始化。
在终端用 `specify integration list` 核对集成，在 Codex 输入 `$speckit-` 查看技能。

1. 有明确授权的一项改动时，用 `$speckit-specify` 说明玩家入口、预期结果、不可改变的行为和验收反例。必要时用 `$speckit-clarify` 澄清。
2. 用 `$speckit-plan` 对照宪章与现有接口，再用 `$speckit-tasks`、`$speckit-analyze` 检查覆盖和冲突。可用 `$speckit-checklist` 核对需求质量。
3. 只在已获实施授权时用 `$speckit-implement`。用 `$speckit-converge` 核对剩余缺口，按项目流程做专项与独立审查。新发现的范围另行确认。
4. 仅在项目原则有明确变更时使用 `$speckit-constitution`。功能规格不替代权威剧情稿或人工审批。

项目技能位于 `.agents/skills/`，功能资料位于 `specs/`。本机当前功能指针 `.specify/feature.json` 不入库。
功能目录与 Git 分支互相独立。沿用原有隔离工作树和审核流程，未安装 Git 扩展或自动化挂钩。
