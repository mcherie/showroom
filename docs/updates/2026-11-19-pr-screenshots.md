# Update: Before-and-After Screenshots on Pull Requests

**Date:** November 19, 2026
**Affects:** `docs/development.md` (new "Screenshots on Pull Requests" section), `CLAUDE.md` (one routing line)
**Requires:** on GitHub, a `gh` CLI whose `gh pr edit --help` lists `--attach`. On Forgejo, `tea`, `curl`, `jq` and a token with `write:issue` scope.

## Why

A reviewer reading a UI diff has to picture the result. Screenshots in the PR description show it, and taking them makes the author, person or agent, look at the change once more before asking for review. rangle.io has run this convention on every PR that changes a page, and the template now ships it.

The GitHub CLI's `--attach` flag uploads images to the PR itself and rewrites the body's markdown references to point at them. The images never enter the repository, so no branch carries binary files and nothing needs cleaning up after merge.

Projects on our Forgejo contribution model (Paddington's `git.paddington.io`) get the same result another way. Forgejo's issue attachments API uploads each image to the PR, and `tea` sets the description that references the uploads. The section below covers both.

## The Change

### 1. `docs/development.md`

Add this section after `## CI/CD`. If your project has no `docs/development.md`, put it in whichever doc holds your contribution or PR conventions. Replace `pnpm build` and `pnpm start` with your project's production build commands, and name whatever covers the page in your app in step 3.

````markdown
## Screenshots on Pull Requests

A pull request that changes what a page shows carries before-and-after screenshots in its description. They make the change easy to see in review, and looking at them helps whoever made it, person or agent, catch their own mistakes.

The GitHub CLI uploads the images to the PR itself with `--attach`, so they stay out of the repo and are never committed to any branch. This needs a `gh` version whose `gh pr edit --help` lists `--attach`.

1. Take before from where your branch meets `main` (`git merge-base origin/main HEAD`) and after from your branch's head. A second worktree at the merge base lets you build both without switching branches. A fresh worktree has no dependencies or env files, so create it with `pnpm worktree:add` (see the 2026-11-19 worktree setup update), or run `pnpm install` and copy your env files into it before building. Build each as a production build (`pnpm build`, then `pnpm start`). Never shoot the dev server, which is not what visitors see. Use the same records in before and after, and the same user if the app has sign-in.

2. Shoot each part of a page that changes, cropped to that part, at 1280 and 390 pixels wide with a device scale factor of 2. Save the images outside the checkout, or anywhere git will not pick them up, since they are not committed.

3. Look at every image before you upload it. Check that it shows the change you meant, that nothing covers it (the cookie consent banner, until you dismiss it, a fixed header, a toast or a dialog left open), and that it shows nothing that should stay private, such as a secret, an email address, a customer's name or unreleased client material. Shoot local data, never a production database. Treat an upload as permanent, so this check is the one that matters.

4. Write the PR description to a body file. Add a `## Screenshots` section after the opening section. Open it with one line naming the before and after commits and saying both are production builds. Show the main view, and put the rest in `<details>` blocks. Reference each image by its local path with markdown image syntax and alt text, such as `![Hero after, 1280 wide](./hero-after-1280.png)`. Use markdown references rather than `<img>` tags, because gh documents rewriting markdown references only.

5. Run one command that sets the body and attaches every image it references. gh uploads the files and rewrites each reference to point at the uploaded image, keeping the alt text in the body:
   ```bash
   gh pr edit <n> --body-file pr-body.md \
     --attach ./hero-before-1280.png \
     --attach ./hero-after-1280.png
   ```
   For a new PR, `gh pr create` takes the same `--body-file` and `--attach` flags. If some uploads fail, gh still updates the PR with the ones that succeeded and exits non-zero, so rerun the same command with all the files, since the body file references every image by its local path. When the PR changes again, take new shots and rerun the same command with the new files.

If you cannot take screenshots, for example because no browser is available, say so under `## Screenshots` so the reviewer knows to check the deploy preview instead.

### On Forgejo

If the project lives on Forgejo (such as Paddington's `git.paddington.io`), steps 1 to 4 are the same, and step 5 changes. `gh` does not speak the Forgejo API, and `tea` can set a PR description but cannot attach files. Upload each image through the issue attachments API instead (a PR is an issue in Forgejo, so the PR number works as the issue index), then set the description with `tea`.

The PR must exist first, because uploads need its number. Open it with `tea pr create`, then run this with a token that has `write:issue` scope in `FORGEJO_TOKEN`:

```bash
cp pr-body.md pr-body.forgejo.md
for f in hero-before-1280.png hero-after-1280.png; do
  url=$(curl -sS -X POST -H "Authorization: token $FORGEJO_TOKEN" \
    -F "attachment=@./$f" \
    "https://git.paddington.io/api/v1/repos/<owner>/<repo>/issues/<n>/assets" \
    | jq -r .browser_download_url)
  sed -i.bak "s#(./$f)#($url)#" pr-body.forgejo.md
done
tea pr edit --login paddington --repo <owner>/<repo> <n> \
  --description-file pr-body.forgejo.md
```

The loop rewrites a copy, so `pr-body.md` keeps the local paths for the next run. Before you run `tea pr edit`, check that `pr-body.forgejo.md` has no `./` image paths left and no `null` URLs. A `null` means that upload failed, so rerun the loop. Each run uploads new copies, and earlier uploads stay listed on the PR, so rerun only when the shots changed.
````

If your project is only on GitHub, leave out the "On Forgejo" subsection. If it is only on Forgejo, keep it and change the instance URL and `--login` name to yours.

### 2. `CLAUDE.md`

Agents need to know the convention exists before they open a PR, so one line goes in always-loaded memory. Add it to the routing list ("Where Things Live" in the template):

```markdown
- **PR screenshots** → a PR that changes what a page shows carries before-and-after screenshots in its description; steps in `docs/development.md` (Screenshots on Pull Requests)
```

## Adopting Into an Existing Project

1. On GitHub, check the CLI: `gh pr edit --help | grep -- --attach`. If nothing prints, upgrade `gh` (`brew upgrade gh`). On Forgejo, check that `tea pr edit --help` lists `--description-file`, and mint a token with `write:issue` scope in the instance's user settings under Applications.
2. Paste the section from step 1 into `docs/development.md`, with your build commands and covering elements.
3. Add the routing line from step 2 to `CLAUDE.md`. If the project keeps agent instructions in `AGENTS.md`, put it there instead.
4. If your agents take screenshots with a browser skill (such as the browser test skill from the 2026-03-25 update), no change is needed there. The section names the widths and scale, and any tool that sets a viewport can shoot them.

## Verification

```bash
grep -n "Screenshots on Pull Requests" docs/development.md
grep -n "PR screenshots" CLAUDE.md
```

Then open the next PR that changes a page. Its description should have a `## Screenshots` section whose images load from `github.com/user-attachments/...` URLs (on Forgejo, `<instance>/attachments/...` URLs), and `git log --stat` on the branch should show no image files.

## Gotchas

- **The dev server is not what ships.** It adds the Next.js dev indicator and can render differently from a production build, so shots from it can show a difference visitors never see.
- **`<img>` tags are not rewritten.** Only markdown image references to an attached file's local path become upload URLs. A raw `<img src="./x.png">` stays a broken local path. The Forgejo loop has the same limit, because its `sed` matches only the `(./file.png)` form.
- **Forgejo attachment links follow the instance's sign-in rule.** On an instance that requires sign-in to view (Paddington's does), only signed-in users see the images. Reviewers on the instance are unaffected, but a link pasted into Slack shows nothing to someone without an account.

## CLAUDE.md Update

Add the routing line in section 2. The full procedure stays in `docs/development.md` so it loads only when an agent opens a PR.
