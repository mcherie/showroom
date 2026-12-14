# Kickoff prompt

Paste this as the first message of a Claude Code session opened in this folder.

---

Build Showroom from start to finish, hands-off. Read `docs/PLAN.md` first and follow it
exactly: its rules, decisions, build order and fallbacks. I will not steer the build
closely; my job is to check the work, and I have only four steering notes.

1. Read `docs/PLAN.md`, `AGENTS.md` and the Kilter skills in `.claude/skills/`.
2. Do step 0: commit what is here, set up beads with
   `bd init --prefix showroom --skip-agents --skip-hooks --non-interactive`, and write
   beads for every step in the build order, each with its finish line.
3. Work through the beads in order until step 13's smoke test passes on the Kilter Portal.

Do not ask me questions. On a blocker, take the fallback in the plan, write it in
`docs/decisions.md`, and keep going. Keep a short running status in `docs/STATUS.md`.
