<#
.SYNOPSIS
  MAINTAINER SCRIPT. Creates or updates the repository ruleset that protects the default branch.

.DESCRIPTION
  Run this yourself as the repository admin (a repository admin) after `gh auth login`. It is NOT run by CI
  and nothing in the repository calls it. It writes to GitHub, so read -DryRun output first.

  The ruleset it applies:
    - block deletion and force pushes (non_fast_forward)
    - require signed commits on main (required_signatures; GitHub signs squash merges made in the web UI)
    - require linear history
    - require a pull request: stale approvals dismissed on push, review conversations resolved,
      the approving review count and code-owner review set by parameters
    - require the status checks below, with branches up to date before merging

  The check names are the job names in .github/workflows (what GitHub reports as the context):
    test (ubuntu-latest, 20)        ci.yml, matrix
    test (ubuntu-latest, 22)        ci.yml, matrix
    test (windows-latest, 22)       ci.yml, matrix include
    Analyze (javascript-typescript) codeql.yml
    signoff                         dco.yml
    review                          dependency-review.yml
    action                          self-test.yml
  If you rename a job or change the CI matrix, change $Checks here, or merges will wait forever
  for a check that no longer exists.

  An existing ruleset with the same name is updated in place; otherwise one is created.

.PARAMETER Repo
  owner/name. Default okproof/okproof.

.PARAMETER RulesetName
  Name of the ruleset to create or update. Default "Protect main".

.PARAMETER RequiredApprovingReviewCount
  Approvals needed before merging. Default 1: GitHub does not let an author approve their own
  pull request, so the second CODEOWNERS account approves (see docs/maintainers.md). Use 0 only if
  there is no second CODEOWNERS account that can review.

.PARAMETER RequireCodeOwnerReview
  Require an approving review from a code owner (.github/CODEOWNERS). On by default; both
  CODEOWNERS accounts can approve each other's pull requests. Pass -RequireCodeOwnerReview:$false to turn it off.

.PARAMETER NoBypass
  Remove the repository-admin bypass (which only applies through a pull request). Use once a second
  admin exists so nobody can skip the rules.

.PARAMETER DryRun
  Print the JSON and what would happen; write nothing.

.EXAMPLE
  .\scripts\apply-rulesets.ps1 -DryRun
  .\scripts\apply-rulesets.ps1
  .\scripts\apply-rulesets.ps1 -RequiredApprovingReviewCount 1 -RequireCodeOwnerReview -NoBypass
#>
[CmdletBinding()]
param(
  [string]$Repo = 'okproof/okproof',
  [string]$RulesetName = 'Protect main',
  [ValidateRange(0, 6)][int]$RequiredApprovingReviewCount = 1,
  [switch]$RequireCodeOwnerReview = $true,
  [switch]$NoBypass,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'The GitHub CLI (gh) is required: https://cli.github.com' }

$Checks = @(
  'test (ubuntu-latest, 20)',
  'test (ubuntu-latest, 22)',
  'test (windows-latest, 22)',
  'Analyze (javascript-typescript)',
  'signoff',
  'review',
  'action'
)

$checkJson = ($Checks | ForEach-Object { '          { "context": "' + $_ + '" }' }) -join ",`r`n"
$codeOwner = if ($RequireCodeOwnerReview) { 'true' } else { 'false' }
$bypass = if ($NoBypass) { '[]' } else { '[ { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request" } ]' }

$json = @"
{
  "name": "$RulesetName",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": $bypass,
  "conditions": { "ref_name": { "include": [ "~DEFAULT_BRANCH" ], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_linear_history" },
    { "type": "required_signatures" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": $RequiredApprovingReviewCount,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": $codeOwner,
        "require_last_push_approval": false,
        "required_review_thread_resolution": true,
        "allowed_merge_methods": [ "squash", "merge", "rebase" ]
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": true,
        "do_not_enforce_on_create": false,
        "required_status_checks": [
$checkJson
        ]
      }
    }
  ]
}
"@

Write-Host "Repository:        $Repo"
Write-Host "Ruleset:           $RulesetName"
Write-Host "Approving reviews: $RequiredApprovingReviewCount"
Write-Host "Code-owner review: $codeOwner"
Write-Host "Admin bypass:      $(if ($NoBypass) { 'none' } else { 'via pull request only' })"
Write-Host "Required checks:   $($Checks -join '; ')"

if ($RequiredApprovingReviewCount -ge 1 -or $RequireCodeOwnerReview) {
  Write-Warning 'With required approvals or code-owner review, the author of a PR cannot approve it. Make sure a second person can review, or you will lock yourself out of merging.'
}

if ($DryRun) {
  Write-Host ''
  Write-Host $json
  Write-Host ''
  Write-Host 'Dry run: nothing was sent to GitHub.'
  return
}

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("okproof-ruleset-" + [guid]::NewGuid().ToString('N') + '.json')
try {
  # UTF-8 without a BOM: Windows PowerShell 5.1 would add one with Set-Content or Out-File.
  [System.IO.File]::WriteAllText($tmp, $json, (New-Object System.Text.UTF8Encoding($false)))

  $existing = gh api "repos/$Repo/rulesets" | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw 'Could not list rulesets. Are you logged in as a repository admin (gh auth status)?' }
  $match = @($existing | Where-Object { $_.name -eq $RulesetName }) | Select-Object -First 1

  if ($match) {
    Write-Host "Updating ruleset $($match.id)..."
    gh api --method PUT "repos/$Repo/rulesets/$($match.id)" --input $tmp | Out-Null
  } else {
    Write-Host 'Creating ruleset...'
    gh api --method POST "repos/$Repo/rulesets" --input $tmp | Out-Null
  }
  if ($LASTEXITCODE -ne 0) { throw 'GitHub rejected the ruleset. Re-run with -DryRun and check the JSON and your permissions.' }
  Write-Host "Done. Verify with: gh api repos/$Repo/rulesets"
} finally {
  Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
}
