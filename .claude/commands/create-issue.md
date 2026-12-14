You are an AI assistant tasked with creating well‑structured GitHub issues for feature requests, bug reports, or improvement ideas. Your goal is to turn the provided feature description into a comprehensive GitHub issue that follows a consistent structure.

First, you will be given a feature description:

<feature_description>
#$ARGUMENTS
</feature_description>

## Issue Template Structure

Use the following structure when creating GitHub issues:

### **Required Sections (ALL issues must include):**

1. **Title** - Must start with a unique emoji (check existing issues first to avoid duplicates) + clear, concise description
2. **Problem/Context** - What needs to be solved and why?
3. **Expected Behavior** - What should happen?
4. **Current Behavior** (for bugs) - What actually happens?
5. **Acceptance Criteria** - Checklist of what "done" looks like

### **Optional Sections (use based on issue type and context):**

**For Bugs:**
- **Reproduction Steps** - Step-by-step instructions to reproduce
- **Link to Reproduction** - CodeSandbox/repo link (strongly encouraged)
- **Environment Info** - OS, Node version, pnpm version, Next.js version, etc.
- **Error Messages/Logs** - Stack traces, console output

**For Features:**
- **Proposed Solution** - Your suggested approach
- **Technical Approach** - Architecture, patterns, dependencies
- **Implementation Plan** - Multi-step breakdown
- **UI/UX Mockups** - Screenshots, Figma links, design notes
- **Alternative Approaches** - What else was considered and why rejected

**For Complex Changes:**
- **Database Changes** - Schema changes, migrations, RLS policies
- **Breaking Changes** - Impact on existing code/users
- **Security Considerations** - Auth implications, data exposure, API security
- **Testing Strategy** - Unit/integration/e2e test coverage needed (implementers should use the [TDD skill](.claude/skills/test-driven-development/SKILL.md) when building new logic)
- **Performance Impact** - Database queries, real-time features, optimization needs
- **Documentation Updates** - READMEs, guides, API docs that need updating

**General (use when relevant):**
- **Dependencies/Blockers** - Related issues or prerequisites
- **Affected Areas** - Which parts of codebase (Auth, Database, UI, API, Middleware, etc.)
- **Additional Context** - Screenshots, logs, external references

## Process

Follow these steps to complete the task, make a todo list and think ultrahard:

1. **Research the repository:**

   - Examine the repository's structure, existing issues, and documentation.
   - Look for any CONTRIBUTING.md, ISSUE_TEMPLATE.md, or similar files that might contain guidelines for creating issues.
   - Note the project's coding style, naming conventions, and any specific requirements for submitting issues.
   - Review existing issues to find a unique emoji for the title.
   - Understand the codebase architecture to inform which optional sections are needed.

2. **Analyze the feature description:**

   - Determine if this is a bug, enhancement, documentation, or dependency update.
   - Identify which sections from the template structure above are relevant based on:
     - Issue type (bug vs feature)
     - Complexity (simple vs complex changes)
     - Technical scope (database, auth, UI, API, etc.)
   - Consider what information and explicit tests will be most helpful for implementers.

3. **Present a plan:**

   - Based on your repository research and feature analysis, outline a step-by-step plan for creating the GitHub issue.
   - For *each step in the plan*, include clear instructions on how that step should be tested or verified, not just at the end.
   - List which required and optional sections you'll include and why.
   - Suggest the emoji and title format.
   - Identify appropriate labels (bug, enhancement, documentation, dependencies).
   - Present this plan in <plan> tags.

4. **Create the GitHub issue:**

   - Once the plan is approved, draft the GitHub issue content.
   - Follow the template structure, including only relevant sections (don't add empty sections).
   - **Important**: Include an emoji at the beginning of the issue title that is unique compared to other issues.
   - Use appropriate Markdown formatting to enhance readability.
   - Make acceptance criteria specific, measurable, and testable.
   - Add context and details that would be helpful for developers implementing this.

5. **Final output:**

   Check the feature description for `mode: draft` or `mode: create`:

   **Mode: `create`** (default when no mode specified):
   - Present the complete GitHub issue content in <github_issue> tags.
   - Do not include any explanations or notes outside of these tags in your final output.
   - Use the GitHub CLI `gh issue create` to create the actual issue.

   **Mode: `draft`**:
   - Do NOT create the issue on GitHub. Instead, output the issue data as JSON inside `<issue_draft>` tags.
   - Include the full markdown body (everything that would go in the issue) and all labels you would apply.
   - Format:
     ```
     <issue_draft>
     {
       "title": "🔧 The issue title with emoji",
       "body": "Full markdown body content",
       "labels": ["enhancement", "priority: high", "photo-capture"]
     }
     </issue_draft>
     ```
   - Include all labels: type (bug, enhancement, documentation, dependencies), priority (priority: critical/high/medium/low), area labels, and `Claude Implement` for auto-implementable types (bug, content).

## Important Guidelines

- **TDD for new logic**: This codebase commonly uses [test-driven development](.claude/skills/test-driven-development/SKILL.md) (RED-GREEN-REFACTOR) when building new logic. When the issue involves server actions, utilities, hooks, or validation, note that implementers should follow the TDD skill.
- **Testing at every step**: At each stage of your plan and implementation, specify how that step should be tested; avoid aggregating all tests at the end as a generic catch-all.
- **Emoji uniqueness**: Always check existing issues and choose a unique, descriptive emoji
- **Clarity**: Write for both maintainers and potential contributors
- **Specificity**: Make acceptance criteria measurable and testable
- **Context**: Include enough detail for someone unfamiliar with the request
- **Completeness**: For bugs, reproduction steps and environment info are critical
- **Scope**: Use "Affected Areas" to help with triage and assignment
- **Relevance**: Only include sections that add value—avoid empty or boilerplate sections

Remember to think carefully about the feature description and how to best present it as a GitHub issue. Consider the perspective of both the project maintainers and potential contributors who might work on this feature.

In `create` mode, your final output should consist of only the content within the <github_issue> tags, ready to be copied and pasted directly into GitHub. Use the GitHub CLI `gh issue create` to create the actual issue. Assign the appropriate label: `bug`, `enhancement`, `documentation`, or `dependencies`.

In `draft` mode, your final output should consist of only the content within the <issue_draft> tags as structured JSON. Do NOT run `gh issue create`.
