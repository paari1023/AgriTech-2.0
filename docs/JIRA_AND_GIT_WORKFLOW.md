# Jira & GitHub Collaboration Workflow

## 1. Jira Structure (5-Developer Scrum)

- **Project Key:** `AGR`
- **Cadence:** 2-week sprints
- **Workflow Columns:** `TO DO` → `IN PROGRESS` → `IN REVIEW` → `DONE`
- **Epics:**
  1. Shared Foundation & DevOps (`shared`, `ui`, `ci`, `docker`)
  2. Identity & Governance (`identity`, `governance`)
  3. Crop & Land Management (`cropland`)
  4. Buyers & Sellers / Marketplace (`market`)
  5. Transport & Logistics (`logistics`)
  6. Storage & Inventory (`inventory`)
  7. Shared Payments & Escrow (`payment`)
- **Issue Types:** `Story` (user-facing feature), `Task` (engineering/infra), `Bug` (defects), `Subtask` (Backend / Frontend / Tests).
- **Priorities:** `Highest (P0)`, `High (P1)`, `Medium (P2)`, `Low (P3)`.

## 2. Avoiding Duplicate Work Between Jira and GitHub Issues

- **Jira is the single source of truth** for sprint planning, backlog stories, tasks, and assigned bugs.
- Do **not** mirror every Jira ticket as a GitHub Issue. Use GitHub Issues only for repository-level intake if external reviewers report something without Jira access, and link the resulting `AGR-xxx` key.

## 3. Connecting Jira ↔ GitHub

Install the official **GitHub for Jira** app and reference the Jira key in:
- **Branch name:** `feature/AGR-101-market-listings` or `fix/AGR-112-inventory-filter`
- **PR title:** `feat(market): add product listings [AGR-101]`
- **Commit message (optional):** `feat(market): add listing validation [AGR-101]`

Jira automatically links branches/PRs and moves issues to `IN REVIEW` when a PR opens and `DONE` when merged.

## 4. Branch Protection Settings (Configure in GitHub Settings)

Enable Rulesets / Branch Protection on both **`main`** and **`dev`**:
- Require a pull request before merging:
  - `dev`: minimum **1 approving review**
  - `main`: minimum **2 approving reviews** (including Tech Lead)
- Enable **"Require review from Code Owners"** once `.github/CODEOWNERS` handles are active.
- Enable **"Dismiss stale pull request approvals when new commits are pushed"**.
- Require CI status checks to pass (`go`, `frontend`, `frontend-e2e`, `Conventional Commit PR Title`).
- Block force pushes and branch deletions.
- Merge strategy:
  - Feature branches → `dev`: **Squash and Merge** (ensures linear Conventional Commit history).
  - `dev` → `main`: **Create a Merge Commit** (keeps `dev` and `main` histories synchronized).
