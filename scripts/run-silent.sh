#!/usr/bin/env bash
# run-silent: Context-efficient command runner for AI coding agents
# Shows minimal output on success, full output on failure
#
# Usage: ./scripts/run-silent.sh "description" "command"
# Example: ./scripts/run-silent.sh "Type check" "pnpm type-check"

set -euo pipefail

if [[ $# -lt 2 ]]; then
    echo "Usage: run-silent <description> <command>"
    echo "Example: run-silent 'Type check' 'pnpm type-check'"
    exit 1
fi

description="$1"
command="$2"
tmp_file=$(mktemp)

cleanup() { rm -f "$tmp_file"; }
trap cleanup EXIT

# Disable errexit for the command execution so we can capture failures
set +e
eval "$command" > "$tmp_file" 2>&1
exit_code=$?
set -e

if [[ $exit_code -eq 0 ]]; then
    printf "✓ %s\n" "$description"
else
    printf "✗ %s\n" "$description"
    cat "$tmp_file"
fi

exit $exit_code
