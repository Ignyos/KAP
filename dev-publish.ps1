[CmdletBinding()]
param(
  [string]$CommitMessage = 'chore: dev publish',
  [switch]$SkipBuild,
  [switch]$NoPush,
  [string]$RequiredBranch = 'dev'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Invoke-Git {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$Args,
    [switch]$CaptureOutput,
    [switch]$AllowFailure
  )

  if ($CaptureOutput) {
    $output = & git @Args 2>&1
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0 -and -not $AllowFailure) {
      throw "Git command failed: git $($Args -join ' ')`n$($output -join "`n")"
    }
    return (($output -join "`n").Trim())
  }

  & git @Args
  $exitCode = $LASTEXITCODE
  if ($exitCode -ne 0 -and -not $AllowFailure) {
    throw "Git command failed: git $($Args -join ' ')"
  }
}

$scriptDir = Split-Path -Parent $PSCommandPath
Push-Location $scriptDir
try {
  $branch = Invoke-Git -Args @('rev-parse', '--abbrev-ref', 'HEAD') -CaptureOutput
  if ([string]::IsNullOrWhiteSpace($branch)) {
    throw 'Unable to determine current branch.'
  }

  if ($branch -ne $RequiredBranch) {
    throw "Current branch '$branch' does not match required branch '$RequiredBranch'."
  }

  $workingTreeDiff = Invoke-Git -Args @('status', '--porcelain') -CaptureOutput
  if ([string]::IsNullOrWhiteSpace($workingTreeDiff)) {
    Write-Host 'No local changes detected. Nothing to publish.' -ForegroundColor Yellow
    return
  }

  if (-not $SkipBuild) {
    Write-Host 'Running build script...' -ForegroundColor Cyan
    & (Join-Path $scriptDir 'build.ps1')
    if ($LASTEXITCODE -ne 0) {
      throw 'Build failed.'
    }
  }

  Invoke-Git -Args @('add', '-A')

  $staged = Invoke-Git -Args @('diff', '--cached', '--name-only') -CaptureOutput
  if ([string]::IsNullOrWhiteSpace($staged)) {
    Write-Host 'No staged changes to commit. Nothing to publish.' -ForegroundColor Yellow
    return
  }

  Invoke-Git -Args @('commit', '-m', $CommitMessage)

  if ($NoPush) {
    Write-Host 'NoPush enabled; skipping push.' -ForegroundColor Yellow
    return
  }

  Invoke-Git -Args @('push', 'origin', $branch)
  Write-Host "Published changes to $branch. Dev deployment workflow should start automatically." -ForegroundColor Green
}
finally {
  Pop-Location
}