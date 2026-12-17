#!/usr/bin/env bash
# .agents/skills is the source of truth. This mirrors it to .claude/skills (Claude Code)
# and .kiro/steering (Kiro). Run after editing any skill, then commit the result.
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf .claude/skills .kiro/steering
mkdir -p .claude/skills .kiro/steering

for dir in .agents/skills/*/; do
  name="$(basename "$dir")"
  mkdir -p ".claude/skills/$name"
  cp "$dir/SKILL.md" ".claude/skills/$name/SKILL.md"
  # Kiro steering: same frontmatter plus an inclusion mode, so the agent loads it when relevant.
  awk 'NR==1 && $0=="---" {print; print "inclusion: auto"; next} {print}' "$dir/SKILL.md" > ".kiro/steering/$name.md"
done
echo "Synced $(ls .agents/skills | wc -l) skills."
