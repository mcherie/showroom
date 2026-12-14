# Update: Browser Test Skill — Agent Browser + Accessibility Auditing

**Date:** March 25, 2026
**Affects:** `.claude/skills/browser-test/` (new directory with 3 files)
**Superseded by:** the 2026-11-20 browser skills update (`2026-11-20-browser-skills.md`), which rewrites `SKILL.md` and removes `references/commands.md` and `scripts/axe-audit.sh`. Apply that update instead of the file contents below.

## Purpose

Adds a Claude Code skill for headless browser automation via `agent-browser` and WCAG 2.1 AA accessibility auditing via axe-core injection. Useful for verifying a11y compliance before shipping, testing form flows, or extracting page content.

## Setup

Create the following directory structure:

```
.claude/skills/browser-test/
├── SKILL.md
├── references/
│   └── commands.md
└── scripts/
    └── axe-audit.sh
```

### File 1: `.claude/skills/browser-test/SKILL.md`

```markdown
---
name: browser-test
description: This skill should be used when the user asks to "test accessibility", "run a WCAG audit", "check a11y compliance", "scrape a website", "automate browser interactions", "fill a form", "take a screenshot", or needs to interact with web pages programmatically. Also triggers on mentions of agent-browser, axe-core, or accessibility testing.
allowed-tools: Bash(npx agent-browser:*), Bash(./scripts/axe-audit.sh:*), Bash(bash *axe-audit.sh:*)
---

# Browser Test — Agent Browser + Accessibility Auditing

Rust-native headless browser automation CLI for AI agents, extended with WCAG 2.1 AA accessibility auditing via axe-core injection.

## Quick Start

\`\`\`bash
npx agent-browser open <url>        # Navigate to page
npx agent-browser snapshot -i       # Get interactive elements with refs
npx agent-browser click @e1         # Click element by ref
npx agent-browser fill @e2 "text"   # Fill input by ref
npx agent-browser close             # Close browser
\`\`\`

## Core Workflow

1. **Navigate:** \`npx agent-browser open <url>\`
2. **Snapshot:** \`npx agent-browser snapshot -i\` — returns elements with refs like \`@e1\`, \`@e2\`
3. **Interact** using refs from the snapshot
4. **Re-snapshot** after navigation or significant DOM changes

For the full command reference, consult **\`references/commands.md\`**.

## Accessibility Audit

Run a WCAG 2.1 AA compliance audit on any page using the bundled script:

\`\`\`bash
# Audit a single URL (outputs JSON to stdout)
bash scripts/axe-audit.sh https://example.com

# Audit and save results to file
bash scripts/axe-audit.sh https://example.com /tmp/audit-results.json
\`\`\`

The script opens the URL, waits for network idle, injects axe-core from CDN, and runs WCAG 2.1 AA rules. Output is structured JSON with violations, passes, incomplete checks, and node-level details.

### Impact Levels

| Impact Level | Meaning | Action |
|-------------|---------|--------|
| **critical** | Prevents access entirely (screen reader can't navigate) | Fix before shipping |
| **serious** | Significant barrier (missing labels, no alt text) | Fix before shipping |
| **moderate** | Degraded experience (poor contrast, missing landmarks) | Fix during release |
| **minor** | Inconvenience (redundant ARIA, suboptimal order) | Track and address |

### Multi-Page Audit

\`\`\`bash
URLS=(
  "https://example.com"
  "https://example.com/about"
  "https://example.com/intake"
)

for url in "\${URLS[@]}"; do
  slug=\$(echo "\$url" | sed 's|https\\?://||;s|/|_|g')
  bash scripts/axe-audit.sh "\$url" "/tmp/a11y-\${slug}.json"
done

npx agent-browser close
\`\`\`

## Notes

- Agent Browser v0.22.2+ required. Install: \`npx agent-browser --version\`
- Refs (\`@e1\`) are stable per page load but change on navigation — always re-snapshot after navigating
- Use \`fill\` instead of \`type\` to ensure existing text is cleared
- Add \`--headed\` to see the browser window for debugging
```

### File 2: `.claude/skills/browser-test/references/commands.md`

```markdown
# Agent Browser Command Reference

Full command reference for \`npx agent-browser\`. All commands use the \`npx agent-browser\` prefix.

## Navigation

\`\`\`bash
open <url>        # Navigate to URL
back              # Go back
forward           # Go forward
reload            # Reload page
close             # Close browser
\`\`\`

## Snapshot (page analysis)

\`\`\`bash
snapshot            # Full accessibility tree
snapshot -i         # Interactive elements only (recommended)
snapshot -c         # Compact output
snapshot -d 3       # Limit depth to 3
snapshot -s "#main" # Scope to CSS selector
snapshot -i -c -d 5 # Combine options
snapshot -i --json  # Machine-readable output
\`\`\`

## Interactions (use @refs from snapshot)

\`\`\`bash
click @e1           # Click
dblclick @e1        # Double-click
focus @e1           # Focus element
fill @e2 "text"     # Clear and type
type @e2 "text"     # Type without clearing
press Enter         # Press key
press Control+a     # Key combination
hover @e1           # Hover
check @e1           # Check checkbox
uncheck @e1         # Uncheck checkbox
select @e1 "value"  # Select dropdown
scroll down 500     # Scroll page
scrollintoview @e1  # Scroll element into view
drag @e1 @e2        # Drag and drop
upload @e1 file.pdf # Upload files
\`\`\`

## Get information

\`\`\`bash
get text @e1        # Get element text
get html @e1        # Get innerHTML
get value @e1       # Get input value
get attr @e1 href   # Get attribute
get title           # Get page title
get url             # Get current URL
get count ".item"   # Count matching elements
get box @e1         # Get bounding box
\`\`\`

## Check state

\`\`\`bash
is visible @e1      # Check if visible
is enabled @e1      # Check if enabled
is checked @e1      # Check if checked
\`\`\`

## Screenshots & PDF

\`\`\`bash
screenshot          # Screenshot to stdout
screenshot path.png # Save to file
screenshot --full   # Full page
pdf output.pdf      # Save as PDF
\`\`\`

## Wait

\`\`\`bash
wait @e1                     # Wait for element
wait 2000                    # Wait milliseconds
wait --text "Success"        # Wait for text
wait --url "/dashboard"      # Wait for URL pattern
wait --load networkidle      # Wait for network idle
wait --fn "window.ready"     # Wait for JS condition
\`\`\`

## JavaScript evaluation

\`\`\`bash
eval "document.title"                    # Simple expression
eval --stdin <<'EOF'                     # Complex JS (recommended)
JSON.stringify(Array.from(document.querySelectorAll("a")).map(a => a.href))
EOF
\`\`\`

**Important:** Use async IIFE for promises — top-level await is not supported:
\`\`\`bash
eval --stdin <<'EOF'
(async () => { /* async code here */ })()
EOF
\`\`\`

## Browser settings

\`\`\`bash
set viewport 1920 1080      # Set viewport size
set device "iPhone 14"       # Emulate device
set geo 37.7749 -122.4194   # Set geolocation
set offline on              # Toggle offline mode
\`\`\`

## Cookies & Storage

\`\`\`bash
cookies                     # Get all cookies
cookies set name value      # Set cookie
cookies clear               # Clear cookies
storage local               # Get all localStorage
storage local key           # Get specific key
storage local set k v       # Set value
storage local clear         # Clear all
\`\`\`

## Global flags

\`\`\`bash
--json              # Machine-readable output
--headed            # Show browser window
--session <name>    # Isolated session
--timeout <ms>      # Command timeout
\`\`\`

## Notes

- Refs (\`@e1\`, \`@e2\`) are stable per page load but change on navigation — always re-snapshot after navigating.
- Use \`fill\` instead of \`type\` for input fields to ensure existing text is cleared.
- Use \`--headed\` for debugging to see the browser window.
```

### File 3: `.claude/skills/browser-test/scripts/axe-audit.sh`

```bash
#!/bin/bash
# WCAG 2.1 AA Accessibility Audit using Agent Browser + axe-core
# Usage: ./axe-audit.sh <url> [output-file]
# Returns structured JSON with violations, passes, and incomplete checks.

set -euo pipefail

URL="${1:?Usage: axe-audit.sh <url> [output-file]}"
OUTPUT_FILE="${2:-}"

# Open the page
npx agent-browser open "$URL" > /dev/null 2>&1

# Wait for page to fully load
npx agent-browser wait --load networkidle > /dev/null 2>&1

# Inject axe-core and run WCAG 2.1 AA audit
RESULT=$(npx agent-browser eval --stdin <<'EVALEOF'
(async () => {
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/axe-core@4/axe.min.js';
  document.head.appendChild(script);
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = () => reject(new Error('Failed to load axe-core'));
  });
  const results = await axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }
  });
  return JSON.stringify({
    url: window.location.href,
    timestamp: new Date().toISOString(),
    summary: {
      violations: results.violations.length,
      passes: results.passes.length,
      incomplete: results.incomplete.length,
      inapplicable: results.inapplicable.length
    },
    violations: results.violations.map(v => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      helpUrl: v.helpUrl,
      tags: v.tags.filter(t => t.startsWith('wcag')),
      nodes: v.nodes.map(n => ({
        html: n.html.substring(0, 200),
        target: n.target,
        failureSummary: n.failureSummary
      }))
    })),
    incomplete: results.incomplete.map(v => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      nodes: v.nodes.length
    }))
  }, null, 2);
})()
EVALEOF
)

# Strip outer quotes if present (agent-browser wraps eval output in quotes)
CLEAN_RESULT=$(echo "$RESULT" | sed 's/^"//;s/"$//' | awk '{gsub(/\\n/, "\n"); print}' | sed 's/\\"/"/g')

if [ -n "$OUTPUT_FILE" ]; then
  echo "$CLEAN_RESULT" > "$OUTPUT_FILE"
  echo "Audit saved to $OUTPUT_FILE"
else
  echo "$CLEAN_RESULT"
fi
```

Make the script executable:

```bash
chmod +x .claude/skills/browser-test/scripts/axe-audit.sh
```

## Verification

```bash
# Verify skill is detected
npx agent-browser --version  # Should show v0.22.2+

# Quick audit test
bash .claude/skills/browser-test/scripts/axe-audit.sh https://example.com
```
