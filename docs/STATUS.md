# Status

Short running status of the Showroom build. Oldest first.

- 2026-12-14 16:30 — Step 0 under way: beads created for steps 0–13 (`bd list`, `.beads/issues.jsonl`).
- 2026-12-14 16:35 — Step 1 done: Drizzle schema (9 tables) applied on Kilter Postgres; Hot Takes demo and Redis removed. Starting step 2 (collector).
- 2026-12-14 16:45 — Step 2 done: collector (8 sources, cached GitHub client, `pnpm collect`). Trial gives 42 changes; re-run adds 0. Starting step 3.
- 2026-12-14 16:50 — Step 3 done: sort by kind (rules as data, 25 tests). Trial: 14 screen, 7 backend, 19 maintenance, 2 deps; 7 with a database change. Starting step 4 (evidence).
- 2026-12-14 17:00 — Step 4 done: evidence (PR screenshots reused, own Playwright capture, plain-words summaries). Every trial change has evidence or a stated gap. Trial capture took the plan fallback (decisions.md). Starting step 5 (notes).
- 2026-12-14 17:15 — Step 5 done: notes via claude -p (no Bifrost key; fallback logged), all 42 pass the plain-words check. Starting step 6 (team screens).

## Step 6: Projects, Gather, Correct screens (done)
Team screens with dev sign-in (local only). Added ironspector from the Projects form, gathered from the Gather screen (42 changes, 0 new), fixed the note on #1436, published. Proof: docs/proof/step-06-*.

## Step 7: Walkthrough (done)
Client walks every step of the published walkthrough (22 steps for ironspector: 14 screen, 7 backend, one Behind the scenes), approves, and pins a comment to a spot on a screenshot. Proof: docs/proof/step-07-*.

## Step 8: Release status (done)
Client and team Release status list every step with its sign-off and comments; the approval and pinned comment from step 7 show. Proof: docs/proof/step-08-*, docs/proof/step-07-08-walkthrough.txt.

## Step 9: Authentik sign-in (done locally)
Authentik OIDC sign-in with team and client roles. `pnpm smoke` signs in through Authentik as both test accounts: the client opens only its own published walkthrough; Projects and other releases are not found. Dev sign-in stays local only (needs SHOWROOM_DEV_SIGNIN=1). Proof: docs/proof/step-09*. Deployed Authentik is handled at step 13.

## Step 10: Garage storage (local done; deployed check at step 13)
Images live in Garage behind the storage interface (`src/storage/s3.ts`), chosen when Kilter provides GARAGE_* settings; local disk otherwise. Copied the 29 existing images with `scripts/storage-copy.mts`. Locally the walkthrough images load from Garage (`X-Showroom-Storage: Garage`). Proof: docs/proof/step-10-smoke.txt. Bead stays open until the same check passes deployed.

## Step 11: second repo (done)
Added rangle/agentic-next-template from the Projects form and gathered it from the Gather screen with no code change (6 changes: 2 screen, 2 backend, 2 behind the scenes). The pod has no browser or claude CLI, so a host `pnpm collect` of the same project added 4 own screenshots (into Garage) and claude -p notes. Proof: docs/proof/step-11-*.

## Step 12: docs/gathering.md (done)
`pnpm gathering:report` writes docs/gathering.md from the same data and stats as the Gather screen: every source, what it found, every gap and its fix (a fix is now required on every gap), plus the trial against the plan's known facts. Numbers match both Gather screens. Proof: docs/proof/step-12-gathering-matches.txt.

## Step 13: deployed to the Kilter Portal, smoke test passes (done)
https://showroom.kilter.cloud (Revision 4, commit edb4df5). The cluster has no shared Authentik, so Showroom runs its own as a Kilter component (`idp/`) reached through the app's domain (decisions.md). Ran the demo path on prod through the screens (`scripts/demo.mts`): added ironspector, gathered 42 changes, fixed one note, published; the client approved change 1 and pinned a comment on change 3; Release status shows both; added agentic-next-template and gathered it (6 changes) with no code change. `pnpm smoke` passes all 8 checks against the deployed app, images from Garage, so step 10 closes too. Proof: docs/proof/step-13*.

## Steering note 1 (done, 2026-12-15)
All ten items are live at https://showroom.kilter.cloud (Revision 7, commit cac5188). `pnpm smoke` passes 8 of 8 and `pnpm invite:check` 7 of 7 there. Live notes: 46 by `claude -p`, 1 by the model through Bifrost, 1 by a person (unchanged). Ten of 14 IronSpector screen changes have Showroom's own screenshots; the other four say why not. Waiting on the user: a fine-grained GITHUB_TOKEN in Kilter, and the two Google values if Google sign-in is wanted. Details and fixes: docs/steering-notes.md. Proof: docs/proof/note-1-*.
