# Generating a Release Plan Report

Self-contained HTML release plan reports for client-facing distribution. Single file, no dependencies, opens in any browser.

## Overview

The template at `docs/release-plan-template.html` produces an interactive release plan with:

- Hero section with project metadata and Rangle branding
- KPI grid with milestone countdown
- Story map backbone with activity breakdown
- Persona cards, constraints, and roadmap timeline
- Chart.js burndown and progress charts (inlined for portability)
- Built-in customization guide (toggle off before sharing)

All content is driven by a single `RELEASE_PLAN_DATA` JavaScript object — edit the data, and the report re-renders.

## Quick Start

1. Copy the template:
   ```bash
   cp docs/release-plan-template.html ./release-plan.html
   ```

2. Open in a text editor and find the `RELEASE_PLAN_DATA` object (~line 923)

3. Update the sections:
   - `project` — name, tagline, client, team
   - `milestone` — target date for countdown
   - `sprint` — burndown actuals (update as work progresses)
   - `activities` — story map activities with user stories
   - `personas`, `constraints`, `roadmapData` — toggle via `config` flags

4. Set `config.showGuide: false` before sharing with clients

5. Open in a browser to verify, then distribute

## Customization

### Config Flags

Toggle sections on/off in `config`:

| Flag | Default | Controls |
|------|---------|----------|
| `showPersonas` | `true` | Persona cards section |
| `showConstraints` | `true` | Technical/business constraints |
| `showRoadmap` | `true` | Phase timeline |
| `showCharts` | `true` | Progress bar charts |
| `showBurndown` | `true` | Sprint burndown line chart |
| `showGuide` | `true` | Template usage guide banner |

### Theming

CSS variables in `:root` control the visual theme. The default uses Rangle branding (orange primary, Riforma display font). To adapt for a client:

- `--primary` — accent color
- `--font-display` — heading font family
- `--background-dark` — hero background

### Story Structure

Activities follow a story map pattern:

```javascript
activities: [
  {
    id: "activity-id",
    name: "Activity Name",
    shortName: "Short",
    icon: "🎯",
    stories: [
      { id: "S-001", title: "Story title", priority: "must", status: "done" },
      // priority: "must" | "should" | "could"
      // status: "done" | "progress" | "planned"
    ]
  }
]
```

## Distribution

### GitHub Gists (recommended for internal sharing)

```bash
gh gist create ./release-plan.html --public=false --desc "Project Name Release Plan"
```

Chart.js is already inlined (~200KB), so gist rendering works without CORS issues.

### Other Options

| Method | Command / Action |
|--------|-----------------|
| GitHub Pages | Push to repo, serve from `gh-pages` branch |
| Netlify | Drag and drop the HTML file |
| Email | Attach directly — it's a single file |

## Using Claude to Generate Reports

Provide Claude with:

1. The template file as reference
2. Your project data (stories, sprint progress, personas)
3. Any branding adjustments needed

Claude can populate the `RELEASE_PLAN_DATA` object from structured input like Jira exports, sprint boards, or meeting notes.

---

*Template: `docs/release-plan-template.html`*
