#!/usr/bin/env bash
# Runs terraform fmt -check and validate on every module and environment without touching remote state.
set -euo pipefail
cd "$(dirname "$0")/../infra/terraform"
terraform fmt -check -recursive
for dir in modules/* envs/* bootstrap; do
  [ -d "$dir" ] || continue
  echo "validate $dir"
  (cd "$dir" && terraform init -backend=false -input=false >/dev/null && terraform validate)
done
