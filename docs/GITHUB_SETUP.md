# GitHub setup checklist

## Branch protection (recommended)
GitHub → **Settings → Branches → Add branch protection rule**

- Branch name pattern: `main`
- ✅ Require a pull request before merging
- ✅ Require status checks to pass before merging
  - Select: **QA** and **Lint (Ruff)** (and **Visual Regression (PR)** once baselines exist)
- ✅ Require branches to be up to date before merging
- ✅ Block force pushes

## Dependabot PRs
Dependabot PR checks can fail if the PR branch is behind `main`.
On the PR page, click **Update branch** to rebase onto the latest `main`, then re-run checks.
