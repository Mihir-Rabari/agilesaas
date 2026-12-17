# CLAUDE.md

Read [AGENTS.md](AGENTS.md) first. It holds the commands, rules and skill index for this repository and applies to Claude Code unchanged.

Skills are mirrored for Claude Code in `.claude/skills/<name>/SKILL.md`. They are generated from `.agents/skills` by `scripts/sync-skills.sh`. Edit the source files, not the mirror.

Before finishing any change, run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
