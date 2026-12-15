# Steering notes

Each steering note from the user: the note, the time, any fix it needed. (Four allowed.)

## Note 1 (2026-12-15 16:30 EST)

Ten items, in order, each with proof, then redeploy and run the smoke test again:

1. **Live notes:** the live site shows the notes already written by `claude -p` for both projects, carried over safely; never replace a person's note.
2. **Invite a client:** the team adds a client by email on Projects; Showroom creates the person in its Authentik (not in the team group) and shows a one-time link to copy. No email. The client sees only that project's published walkthroughs.
3. **Cookie banner:** remove it if PostHog is not configured; otherwise a small bar that never covers controls.
4. **IronSpector screenshots from its Vercel previews:** before and after for the 14 screen changes, signed in as a seeded test account only, look only, never production. Part of the capture recipe, for any project with Vercel previews. Garage, "Taken by Showroom", carried to the live site, docs/gathering.md updated. A preview that is gone keeps "Screenshot missing" with that reason.
5. **Screenshot source:** label every screenshot "From the PR" or "Taken by Showroom" on Correct and the walkthrough.
6. **README** for Showroom in place of the template's.
7. **GitHub token:** say exactly which read-only fine-grained token and permissions, on the form and in the README. Never set GITHUB_TOKEN in Kilter from `gh auth token` again; the user sets it.
8. **Google sign-in** in Showroom's Authentik, on only when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET exist in Kilter.
9. **decisions.md:** the ~13 short "release notes" sessions in Powerplant around 4:53 pm on Dec 14 are Showroom's own `claude -p` calls.
10. **Model for notes:** Kilter's Bifrost with ANTHROPIC_API_KEY as its Anthropic provider; check with one real note live. Else call Anthropic directly first in the chain and log why. If the key is refused, log it and keep the carried-over notes.

Fixes (all ten done 2026-12-15, live at Revision 7; proof in `docs/proof/note-1-*`):

- 1: `pnpm carry` through a team-only import. 46 notes by `claude -p` carried; the person's note on #1436 is byte for byte the same.
- 2: the used link first showed a dead password form; it now says to ask for a new one.
- 4: 10 of 14 screen changes have pictures by Showroom. #1470, #1489, #1493 and #1496 keep "Screenshot missing": their previews open, but sign-in says "Couldn't reach the server". In 8 of the 10 the page looks the same before and after, and the labels say so. #1475 has no before picture (no such build). A live re-gather used to overwrite the reason with "no browser"; it now keeps it.
- 8: proved on and off locally with made-up values, up to Google's address. Not tried with real Google values.
- 10: Bifrost runs as Showroom's own component (why: docs/decisions.md). It wrote the live note on rangle/agentic-next-template #11.
- Left for the user: the GITHUB_TOKEN in Kilter prod is still the one set on 2026-12-14; replace it with the fine-grained one.
