<#
.SYNOPSIS
  MAINTAINER SCRIPT. Creates the starter issues from docs/good-first-issues.md on GitHub.

.DESCRIPTION
  Run this yourself as a repository admin after `gh auth login`. It is NOT run by CI. It writes to GitHub
  (labels and issues), so run it once with -DryRun first.

  Every "## N. Title" section in docs/good-first-issues.md becomes one issue (the section text,
  without the heading, is the body). Each issue gets the labels "good first issue" and
  "help wanted". Missing labels are created. An open issue with exactly the same title is skipped,
  so running the script twice does not create duplicates.

.PARAMETER Repo
  owner/name. Default okproof/okproof.

.PARAMETER File
  Markdown source. Default docs/good-first-issues.md in this repository.

.PARAMETER DryRun
  Print what would be created; change nothing.

.EXAMPLE
  .\scripts\create-issues.ps1 -DryRun
  .\scripts\create-issues.ps1
#>
[CmdletBinding()]
param(
  [string]$Repo = 'okproof/okproof',
  [string]$File,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

if (-not $File) {
  $here = Split-Path -Parent $MyInvocation.MyCommand.Path
  $File = Join-Path (Split-Path -Parent $here) 'docs\good-first-issues.md'
}

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'The GitHub CLI (gh) is required: https://cli.github.com' }
if (-not (Test-Path -LiteralPath $File)) { throw "Not found: $File" }

$labels = @(
  @{ Name = 'good first issue'; Color = '7057ff'; Description = 'Good for newcomers' },
  @{ Name = 'help wanted'; Color = '008672'; Description = 'Extra attention is needed' }
)

$text = [System.IO.File]::ReadAllText($File, [System.Text.Encoding]::UTF8) -replace "`r`n", "`n"
$chunks = [regex]::Split($text, '(?m)^## \d+\.\s+') | Select-Object -Skip 1
if (-not $chunks) { throw "No '## N. Title' sections found in $File" }

$issues = foreach ($chunk in $chunks) {
  $nl = $chunk.IndexOf("`n")
  [pscustomobject]@{
    Title = $chunk.Substring(0, $nl).Trim()
    Body  = $chunk.Substring($nl + 1).Trim() + "`n`nSee [CONTRIBUTING.md](https://github.com/$Repo/blob/main/CONTRIBUTING.md) for sign-off, the CLA phrase and the checklist."
  }
}

Write-Host "Repository: $Repo"
Write-Host "Issues to create: $(@($issues).Count)"
foreach ($i in $issues) { Write-Host "  - $($i.Title)" }

if ($DryRun) {
  Write-Host 'Dry run: nothing was sent to GitHub.'
  return
}

# Labels: create only the missing ones.
$have = @(gh label list --repo $Repo --limit 200 --json name | ConvertFrom-Json | ForEach-Object { $_.name })
if ($LASTEXITCODE -ne 0) { throw 'Could not list labels. Run `gh auth status` and check you can write to the repository.' }
foreach ($l in $labels) {
  if ($have -notcontains $l.Name) {
    Write-Host "Creating label '$($l.Name)'"
    gh label create $l.Name --repo $Repo --color $l.Color --description $l.Description | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not create label '$($l.Name)'" }
  }
}

# Skip titles that already exist as open issues.
$open = @(gh issue list --repo $Repo --state open --limit 200 --json title | ConvertFrom-Json | ForEach-Object { $_.title })

foreach ($i in $issues) {
  if ($open -contains $i.Title) { Write-Host "Skipping (already open): $($i.Title)"; continue }
  $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("okproof-issue-" + [guid]::NewGuid().ToString('N') + '.md')
  try {
    [System.IO.File]::WriteAllText($tmp, $i.Body, (New-Object System.Text.UTF8Encoding($false)))
    $url = gh issue create --repo $Repo --title $i.Title --body-file $tmp --label 'good first issue' --label 'help wanted'
    if ($LASTEXITCODE -ne 0) { throw "Could not create: $($i.Title)" }
    Write-Host "Created: $url"
  } finally {
    Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
  }
}
