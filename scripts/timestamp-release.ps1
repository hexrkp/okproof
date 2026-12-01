<#
.SYNOPSIS
  Timestamps a published release tarball with OpenTimestamps and attaches the proof to the release.

.DESCRIPTION
  A maintainer runs this by hand after a release. It is NOT run by CI and nothing calls it.

  OpenTimestamps anchors the tarball's hash to a public ledger, so anyone can later show that exactly these bytes
  existed by that date, without trusting the maintainer or GitHub. Sigstore already records each release's build
  attestation in a public transparency log; this adds a second, independent date for the file itself.

  It first checks that the tarball is the one this repository's release workflow built (gh attestation verify),
  stamps it, and uploads <tarball>.ots to the same release. The GitHub token is pinned to the okproof account for
  this one run; it does not rely on gh auth switch.

  Needs: gh, and the OpenTimestamps client (pip install opentimestamps-client). A stamp is "pending" for a few
  hours until it is anchored; run `ots upgrade <file>.ots` later and re-upload to include the final proof.

.PARAMETER Version
  The release to stamp, without the v (for example 0.4.0).

.PARAMETER Repo
  owner/name. Default okproof/okproof.

.PARAMETER Account
  The gh login whose token is used for the upload. Default okproof.

.EXAMPLE
  .\scripts\timestamp-release.ps1 -Version 0.4.0
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
  [string]$Repo = 'okproof/okproof',
  [string]$Account = 'okproof'
)

$ErrorActionPreference = 'Stop'
foreach ($tool in 'gh', 'ots') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "$tool is required. For ots: pip install opentimestamps-client"
  }
}

$dir = Join-Path ([System.IO.Path]::GetTempPath()) ("okproof-ots-" + [System.Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir | Out-Null
$env:GH_TOKEN = (gh auth token -u $Account)
try {
  $who = gh api user --jq .login
  if ($who -ne $Account) { throw "the token resolves to '$who', expected '$Account'" }

  $tarball = "okproof-$Version.tgz"
  gh release download "v$Version" -R $Repo -p $tarball -D $dir
  $path = Join-Path $dir $tarball
  if (-not (Test-Path $path)) { throw "the release has no asset named $tarball" }

  Write-Host "Checking that $tarball was built by $Repo's release workflow..."
  gh attestation verify $path --repo $Repo --signer-workflow "$Repo/.github/workflows/release.yml"
  if ($LASTEXITCODE -ne 0) { throw 'attestation check failed; not timestamping a file that is not the official build' }

  ots stamp $path
  $proof = "$path.ots"
  if (-not (Test-Path $proof)) { throw 'ots did not write a proof file' }

  gh release upload "v$Version" $proof -R $Repo --clobber
  Write-Host "Uploaded $tarball.ots to v$Version. It is pending until it is anchored; later run: ots upgrade $tarball.ots, then upload again."
}
finally {
  Remove-Item Env:GH_TOKEN -ErrorAction SilentlyContinue
  Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
}
