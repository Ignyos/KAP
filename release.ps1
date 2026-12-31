[CmdletBinding()]
param(
  [switch]$NoPush,
  [switch]$WhatIfMode
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot 'whats-new-workflow.ps1')
. (Join-Path $PSScriptRoot 'pm-task-moves.ps1')

function Get-ReleaseCandidateSnapshot {
  param([string]$RootPath)
  $folder = Join-Path $RootPath 'PM\e_release-candidate'
  if (-not (Test-Path -LiteralPath $folder -PathType Container)) { throw "Required status folder not found: $folder" }
  return @(Get-ChildItem -LiteralPath $folder -Filter '*.md' -File | Sort-Object Name | ForEach-Object {
    [pscustomobject]@{ Path = $_.FullName; Hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
  })
}

function Get-ReleaseCandidateFingerprint {
  param([object[]]$Candidates)
  return (($Candidates | ForEach-Object { "$($_.Path):$($_.Hash)" }) -join "`n")
}

function Get-PreviousDoneSnapshot {
  param([string]$RootPath)
  $folder = Join-Path $RootPath 'PM\f_done'
  if (-not (Test-Path -LiteralPath $folder -PathType Container)) { throw "Required status folder not found: $folder" }
  $tracked = & git -c core.quotepath=false ls-files --cached -- 'PM/f_done'
  if ($LASTEXITCODE -ne 0) { throw 'Unable to list tracked Done tasks.' }
  $trackedPaths = @{}
  foreach ($path in $tracked) { $trackedPaths[[IO.Path]::GetFullPath((Join-Path $RootPath $path))] = $true }
  return @(Get-ChildItem -LiteralPath $folder -Filter '*.md' -File | Sort-Object Name | ForEach-Object {
    if ($trackedPaths.ContainsKey($_.FullName)) {
      [pscustomobject]@{ Path = $_.FullName; Hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
    }
    else {
      Write-Warning "Skipping untracked or ignored Done task: $($_.FullName)"
    }
  })
}

function Invoke-Git {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$Args,
    [switch]$CaptureOutput,
    [switch]$AllowFailure
  )

  $commandText = "git " + ($Args -join " ")

  if ($WhatIfMode -and -not $CaptureOutput) {
    Write-Host "[WhatIf] $commandText" -ForegroundColor Yellow
    return
  }

  if ($CaptureOutput) {
    $output = & git @Args 2>&1
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
      if (-not $AllowFailure) {
        throw "Git command failed ($commandText): $($output -join "`n")"
      }
      # When AllowFailure is set and git fails, return empty string
      return ""
    }
    return (($output -join "`n").Trim())
  }

  & git @Args
  $exitCode = $LASTEXITCODE
  if ($exitCode -ne 0 -and -not $AllowFailure) {
    throw "Git command failed ($commandText)"
  }
}

function Confirm-YesNo {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Prompt,
    [switch]$DefaultNo
  )

  $suffix = if ($DefaultNo) { " [y/N]" } else { " [Y/n]" }
  $value = Read-Host ($Prompt + $suffix)
  if ([string]::IsNullOrWhiteSpace($value)) {
    return -not $DefaultNo
  }

  return $value -match "^(y|yes)$"
}

function Get-PreviousDoneBranches {
  param([object[]]$Tasks)

  $branches = @{}
  foreach ($task in $Tasks) {
    $content = [string](Get-Content -LiteralPath $task.Path -Raw)
    $matches = [regex]::Matches($content, '(?m)^Working branch: (?<value>[^\r\n]+)\r?$')
    if ($matches.Count -ne 1) {
      Write-Warning "Cannot identify a single working branch for $($task.Path); review it manually."
      continue
    }
    $branch = $matches[0].Groups['value'].Value.Trim()
    if ($branch -eq 'Pending assignment') { continue }
    $null = & git check-ref-format --branch $branch 2>&1
    if ($LASTEXITCODE -ne 0 -or $branch -in @('main', 'dev')) {
      Write-Warning "Skipping invalid or shared working branch '$branch'."
      continue
    }
    $branches[$branch] = $true
  }
  return @($branches.Keys | Sort-Object)
}

function Invoke-PreviousDoneBranchCleanup {
  param([string[]]$Branches, [string]$TaskCommit, [string]$ReleaseHead)

  if (-not $Branches.Count) { return }
  Write-Host 'Working branches associated with deleted Done tasks:' -ForegroundColor Cyan
  $Branches | ForEach-Object { Write-Host "  - $_" }
  Invoke-Git -Args @('fetch', 'origin', 'main', 'dev')
  if ((Invoke-Git -Args @('rev-parse', 'origin/main^{commit}') -CaptureOutput) -ne $TaskCommit) {
    Write-Warning 'origin/main changed after the task commit. No branches were deleted; review the listed branches manually.'
    return
  }
  $devHead = Invoke-Git -Args @('rev-parse', 'origin/dev^{commit}') -CaptureOutput
  & git merge-base --is-ancestor $TaskCommit $devHead
  if ($LASTEXITCODE -eq 1) {
    Write-Warning 'Post-release task changes are not synced to origin/dev. No branches were deleted; review the listed branches manually after syncing.'
    return
  }
  if ($LASTEXITCODE -ne 0) { throw 'Unable to verify that origin/dev contains the post-release task changes.' }
  if ((Invoke-Git -Args @('branch', '--show-current') -CaptureOutput) -ne 'main' -or
      (Invoke-Git -Args @('rev-parse', 'HEAD^{commit}') -CaptureOutput) -ne $TaskCommit -or
      -not [string]::IsNullOrWhiteSpace((Invoke-Git -Args @('status', '--porcelain') -CaptureOutput))) {
    Write-Warning 'The working tree changed. No branches were deleted; review the listed branches manually.'
    return
  }

  $assigned = @{}
  foreach ($tree in @('HEAD', 'origin/dev')) {
    $taskPaths = Invoke-Git -Args @('ls-tree', '-z', '-r', '--name-only', $tree, '--', 'PM') -CaptureOutput
    foreach ($taskPath in @($taskPaths -split [char]0 | Where-Object { $_ -match '^PM/[a-f]_[^/]+/.+\.md$' })) {
      $content = Invoke-Git -Args @('show', "${tree}:$taskPath") -CaptureOutput
      $matches = [regex]::Matches($content, '(?m)^Working branch: (?<value>[^\r\n]+)\r?$')
      if ($matches.Count -ne 1) {
        Write-Warning "Cannot verify working-branch assignments in ${tree}:$taskPath. No branches were deleted."
        return
      }
      $assigned[$matches[0].Groups['value'].Value.Trim()] = $true
    }
  }

  $remoteOutput = Invoke-Git -Args @('ls-remote', '--heads', 'origin') -CaptureOutput
  $remoteHeads = @{}
  foreach ($line in ($remoteOutput -split "`n")) {
    if (-not $line.Trim()) { continue }
    if ($line -notmatch '^(?<hash>[0-9a-f]+)\s+refs/heads/(?<branch>.+)$') {
      throw "Unable to parse origin branch listing: $line"
    }
    $remoteHeads[$Matches.branch] = $Matches.hash
  }
  $copies = @()
  foreach ($branch in $Branches) {
    if ($assigned.ContainsKey($branch)) {
      Write-Warning "Skipping '$branch': another task on main or origin/dev still references it."
      continue
    }
    $localHash = Invoke-Git -Args @('rev-parse', '--verify', "refs/heads/$branch") -CaptureOutput -AllowFailure
    foreach ($copy in @(
      @{ Location = 'local'; Hash = $localHash },
      @{ Location = 'origin'; Hash = $remoteHeads[$branch] }
    )) {
      if (-not $copy.Hash) { continue }
      $objectType = Invoke-Git -Args @('cat-file', '-t', $copy.Hash) -CaptureOutput -AllowFailure
      $included = $false
      if ($objectType -eq 'commit') {
        & git merge-base --is-ancestor $copy.Hash $ReleaseHead
        if ($LASTEXITCODE -eq 0) { $included = $true }
        elseif ($LASTEXITCODE -ne 1) { throw "Unable to verify $($copy.Location) branch '$branch'." }
      }
      $copies += [pscustomobject]@{ Branch = $branch; Location = $copy.Location; Hash = $copy.Hash; Included = $included }
    }
  }
  if (-not $copies.Count) {
    Write-Host 'No eligible local or origin branches were found.' -ForegroundColor Yellow
    return
  }
  Write-Host 'Branch copies available for cleanup (release ancestry is checked per copy):' -ForegroundColor Cyan
  $copies | ForEach-Object {
    $status = if ($_.Included) { 'included in release' } else { 'not verified in release' }
    Write-Host "  - $($_.Location): $($_.Branch) [$($_.Hash)] ($status)"
  }
  if (-not (Confirm-YesNo -Prompt 'Delete the listed eligible local and origin branch copies?' -DefaultNo)) { return }
  $unverified = @($copies | Where-Object { -not $_.Included })
  $deleteUnverified = $false
  if ($unverified.Count) {
    Write-Warning 'The following branch copies may contain unpublished work; squash-merged branches can also appear here:'
    $unverified | ForEach-Object { Write-Host "  - $($_.Location): $($_.Branch) [$($_.Hash)]" }
    $deleteUnverified = Confirm-YesNo -Prompt 'Also delete these unverified branch copies, including any unpublished work?' -DefaultNo
  }
  Invoke-Git -Args @('fetch', 'origin', 'main', 'dev')
  if ((Invoke-Git -Args @('rev-parse', 'origin/dev^{commit}') -CaptureOutput) -ne $devHead -or
      (Invoke-Git -Args @('rev-parse', 'origin/main^{commit}') -CaptureOutput) -ne $TaskCommit -or
      (Invoke-Git -Args @('branch', '--show-current') -CaptureOutput) -ne 'main' -or
      (Invoke-Git -Args @('rev-parse', 'HEAD^{commit}') -CaptureOutput) -ne $TaskCommit -or
      -not [string]::IsNullOrWhiteSpace((Invoke-Git -Args @('status', '--porcelain') -CaptureOutput))) {
    throw 'Repository or origin branches changed during branch cleanup approval. No branches were deleted.'
  }
  try {
    foreach ($copy in $copies) {
      if (-not $copy.Included -and -not $deleteUnverified) { continue }
      if ($copy.Location -eq 'local') {
        $current = Invoke-Git -Args @('rev-parse', '--verify', "refs/heads/$($copy.Branch)") -CaptureOutput -AllowFailure
        if ($current -ne $copy.Hash) { throw "Local branch '$($copy.Branch)' changed; remaining branch cleanup stopped." }
        Invoke-Git -Args @('branch', '-D', '--', $copy.Branch)
      }
      else {
        Invoke-Git -Args @('push', "--force-with-lease=refs/heads/$($copy.Branch):$($copy.Hash)", 'origin', ":refs/heads/$($copy.Branch)")
      }
    }
  }
  catch {
    Write-Warning 'Branch cleanup stopped; some branch copies may already have been deleted. Review the listed branches before continuing manually.'
    throw
  }
}

function Update-AssetVersionReferences {
  param(
    [Parameter(Mandatory = $true)]
    [string]$RootPath,
    [Parameter(Mandatory = $true)]
    [string]$Version,
    [switch]$WhatIfMode
  )

  $indexFiles = Get-ChildItem -Path $RootPath -Recurse -File -Filter "index.html"
  if (-not $indexFiles) {
    return
  }

  $pattern = '(?<attr>\b(?:src|href))="(?<path>[^"]+\.(?:css|js))(?:\?v=[^"]*)?"'
  $updatedFiles = @()

  foreach ($file in $indexFiles) {
    $originalContent = Get-Content -LiteralPath $file.FullName -Raw
    $updatedContent = [regex]::Replace(
      $originalContent,
      $pattern,
      {
        param($match)
        $attr = $match.Groups['attr'].Value
        $path = $match.Groups['path'].Value
        return ('{0}="{1}?v={2}"' -f $attr, $path, $Version)
      }
    )

    if ($updatedContent -ne $originalContent) {
      $updatedFiles += $file.FullName
      if ($WhatIfMode) {
        continue
      }
      Set-Content -LiteralPath $file.FullName -Value $updatedContent -Encoding utf8
    }
  }

  if ($updatedFiles.Count -gt 0) {
    if ($WhatIfMode) {
      Write-Host "[WhatIf] Would update asset versions in:" -ForegroundColor Yellow
    }
    else {
      Write-Host "Updated asset versions in:" -ForegroundColor Green
    }

    foreach ($path in $updatedFiles) {
      $relativePath = [IO.Path]::GetRelativePath($RootPath, $path)
      Write-Host "  - $relativePath"
    }
  }
}

function Invoke-BuildScript {
  param(
    [Parameter(Mandatory = $true)]
    [string]$RootPath,
    [switch]$WhatIfMode
  )

  $buildScriptPath = Join-Path $RootPath "build.ps1"
  if (-not (Test-Path -LiteralPath $buildScriptPath)) {
    throw "Required file not found: $buildScriptPath"
  }

  Write-Host "Running build script..." -ForegroundColor Cyan
  & $buildScriptPath -WhatIfMode:$WhatIfMode

  if ($LASTEXITCODE -ne 0) {
    throw "Build script failed: $buildScriptPath"
  }
}

function Write-ProdCname {
  param(
    [Parameter(Mandatory = $true)]
    [string]$RootPath,
    [Parameter(Mandatory = $true)]
    [string]$PublishDir,
    [string]$ProdCname,
    [switch]$WhatIfMode
  )

  if ([string]::IsNullOrWhiteSpace($ProdCname)) {
    Write-Warning 'PROD_CNAME is empty. Skipping production CNAME write.'
    return
  }

  $publishRoot = Join-Path $RootPath $PublishDir
  if (-not (Test-Path -LiteralPath $publishRoot)) {
    throw "Publish directory not found for CNAME write: $publishRoot"
  }

  $cnamePath = Join-Path $publishRoot 'CNAME'
  if ($WhatIfMode) {
    Write-Host "[WhatIf] Would write production CNAME: $cnamePath" -ForegroundColor Yellow
    return
  }

  Set-Content -LiteralPath $cnamePath -Value $ProdCname -NoNewline
  Write-Host "Wrote production CNAME: $cnamePath" -ForegroundColor Green
}

function Sync-ReleaseToDev {
  param(
    [Parameter(Mandatory = $true)]
    [string]$TagName,
    [switch]$LocalOnly
  )

  if ($LocalOnly) {
    $target = 'dev'
    Write-Host 'NoPush is enabled: remote sync is unavailable because the release has not been pushed.' -ForegroundColor Yellow
  }
  else {
    Invoke-Git -Args @('fetch', 'origin', 'main', 'dev')
    $target = 'origin/dev'
    $remoteMain = Invoke-Git -Args @('rev-parse', 'origin/main') -CaptureOutput
    $localMain = Invoke-Git -Args @('rev-parse', 'main') -CaptureOutput
    if ($remoteMain -ne $localMain) {
      throw 'origin/main does not match local main. Sync stopped; inspect the branches before retrying.'
    }
  }

  $targetCommit = Invoke-Git -Args @('rev-parse', '--verify', "$target^{commit}") -CaptureOutput
  $mainCommit = Invoke-Git -Args @('rev-parse', 'main^{commit}') -CaptureOutput
  & git merge-base --is-ancestor $mainCommit $targetCommit
  if ($LASTEXITCODE -eq 0) {
    Write-Host "$target already contains main; no sync is needed." -ForegroundColor Green
    return
  }
  if ($LASTEXITCODE -ne 1) {
    throw 'Unable to determine whether dev already contains main.'
  }

  $mergeCheck = & git merge-tree --write-tree $targetCommit $mainCommit 2>&1
  if ($LASTEXITCODE -eq 1) {
    Write-Warning "Main-to-dev sync has conflicts. No sync was performed.`n$($mergeCheck -join "`n")"
    throw 'Resolve the main-to-dev conflicts before syncing.'
  }
  if ($LASTEXITCODE -ne 0) {
    throw "Unable to check main-to-dev conflicts:`n$($mergeCheck -join "`n")"
  }

  Write-Host "Main-to-dev sync is conflict-free for $target at $targetCommit and main at $mainCommit." -ForegroundColor Cyan
  Write-Host "Review the main-only changes with: git log --oneline $target..main; git diff --stat $target main" -ForegroundColor Cyan
  if ($LocalOnly) {
    if (-not (Confirm-YesNo -Prompt 'Merge main into local dev only? No remote changes will be made.' -DefaultNo)) {
      Write-Host 'Local sync declined; no sync was performed.' -ForegroundColor Yellow
      return
    }
    $currentMain = Invoke-Git -Args @('rev-parse', 'main^{commit}') -CaptureOutput
    $currentDev = Invoke-Git -Args @('rev-parse', 'dev^{commit}') -CaptureOutput
    if ($currentMain -ne $mainCommit -or $currentDev -ne $targetCommit) {
      throw 'Local main or dev changed after the conflict check. Sync stopped; review the new branch state.'
    }
    Invoke-Git -Args @('switch', 'dev')
    try {
      Invoke-Git -Args @('merge', '--no-edit', 'main')
    }
    finally {
      $status = Invoke-Git -Args @('status', '--porcelain') -CaptureOutput
      if ([string]::IsNullOrWhiteSpace($status)) {
        Invoke-Git -Args @('switch', 'main')
      }
      else {
        Write-Warning 'The local dev worktree is not clean. Resolve the merge and return to main manually.'
      }
    }
    Write-Host 'Local dev now contains main. Nothing was pushed.' -ForegroundColor Green
    return
  }

  if (-not (Confirm-YesNo -Prompt "Create and merge a main-to-dev PR for release ${TagName}?" -DefaultNo)) {
    Write-Host 'Sync declined; no PR was created. Propagate main to dev separately.' -ForegroundColor Yellow
    return
  }

  Invoke-Git -Args @('fetch', 'origin', 'main', 'dev')
  $currentMain = Invoke-Git -Args @('rev-parse', 'origin/main') -CaptureOutput
  $currentDev = Invoke-Git -Args @('rev-parse', 'origin/dev') -CaptureOutput
  if ($currentMain -ne $mainCommit -or $currentDev -ne $targetCommit) {
    throw 'Remote main or dev changed after the conflict check. Sync stopped; review the new branch state.'
  }

  $prOutput = & gh pr create --base dev --head main --title "Sync main to dev after release $TagName" --body "Sync production release $TagName back to dev." 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Unable to create main-to-dev PR:`n$($prOutput -join "`n")"
  }
  $prUrl = ($prOutput | Select-Object -Last 1).ToString().Trim()
  if ($prUrl -notmatch '^https?://') {
    throw "PR creation did not return a URL. Inspect GitHub before retrying:`n$($prOutput -join "`n")"
  }

  Invoke-Git -Args @('fetch', 'origin', 'main', 'dev')
  $currentMain = Invoke-Git -Args @('rev-parse', 'origin/main') -CaptureOutput
  $currentDev = Invoke-Git -Args @('rev-parse', 'origin/dev') -CaptureOutput
  if ($currentMain -ne $mainCommit -or $currentDev -ne $targetCommit) {
    throw "Remote main or dev changed after PR creation. Review $prUrl before merging."
  }

  $mergeOutput = & gh pr merge $prUrl --merge --match-head-commit $mainCommit 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Unable to merge $prUrl. The PR remains available for review:`n$($mergeOutput -join "`n")"
  }
  $prState = & gh pr view $prUrl --json state --jq '.state' 2>&1
  if ($LASTEXITCODE -ne 0 -or ($prState -join '').Trim() -ne 'MERGED') {
    throw "Unable to confirm that $prUrl was merged. Check the PR before retrying:`n$($prState -join "`n")"
  }
  Write-Host "Main-to-dev sync merged: $prUrl" -ForegroundColor Green
}

$scriptDir = Split-Path -Parent $PSCommandPath
Push-Location $scriptDir
try {
  $repoRoot = Invoke-Git -Args @("rev-parse", "--show-toplevel") -CaptureOutput
  if ([string]::IsNullOrWhiteSpace($repoRoot)) {
    throw "Unable to determine repository root."
  }

  Set-Location $repoRoot

  $branchName = Invoke-Git -Args @("rev-parse", "--abbrev-ref", "HEAD") -CaptureOutput
  $isTestRun = $branchName -ne "main"
  if ($branchName -eq "HEAD") {
    $isTestRun = $true
    Write-Warning "Detached HEAD detected. Running in test mode."
  }

  if ($isTestRun) {
    Write-Warning "Branch '$branchName' is not 'main'. This run is test-only; commit, tag, and push are disabled."
  }

  $releaseNotesPath = Join-Path $repoRoot "RELEASE_NOTES.md"
  if (-not (Test-Path -LiteralPath $releaseNotesPath)) {
    if ($WhatIfMode) {
      Write-Host "[WhatIf] Would create missing release notes file: $releaseNotesPath" -ForegroundColor Yellow
    }
    else {
      Set-Content -LiteralPath $releaseNotesPath -Value "" -Encoding UTF8
      Write-Host "Created missing release notes file: RELEASE_NOTES.md" -ForegroundColor Yellow
    }
  }

  $releaseNotesStylePath = Join-Path $repoRoot "RELEASE_NOTES_STYLE.md"
  if (-not (Test-Path -LiteralPath $releaseNotesStylePath)) {
    throw "Required file not found: $releaseNotesStylePath"
  }

  $statusBefore = Invoke-Git -Args @("status", "--porcelain") -CaptureOutput
  if (-not [string]::IsNullOrWhiteSpace($statusBefore)) {
    Write-Warning "Working tree is not clean."
    if (-not (Confirm-YesNo -Prompt "Continue release anyway?" -DefaultNo)) {
      throw "Release cancelled by user."
    }
  }

  $reviewFolder = Join-Path $repoRoot 'PM\d_in-review'
  if (-not (Test-Path -LiteralPath $reviewFolder -PathType Container)) { throw "Required status folder not found: $reviewFolder" }
  $inReview = @(Get-ChildItem -LiteralPath $reviewFolder -Filter '*.md' -File | Sort-Object Name)
  if ($inReview.Count) {
    Write-Warning 'In-review tasks are not marked as release candidates. Their changes already merged into dev may still be included in production:'
    $inReview | ForEach-Object { Write-Host "  - $($_.Name)" }
  }
  $candidates = @(Get-ReleaseCandidateSnapshot -RootPath $repoRoot)
  $candidateFingerprint = Get-ReleaseCandidateFingerprint -Candidates $candidates
  $candidateList = if ($candidates.Count) {
    ($candidates | ForEach-Object { "- PM/e_release-candidate/$([IO.Path]::GetFileName($_.Path))" }) -join "`n"
  } else {
    Write-Warning 'No release candidate tasks were found. Review the diff for release changes.'
    '- None'
  }

  $timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-dd-HH-mm")
  $tagName = $timestamp

  Update-AssetVersionReferences -RootPath $repoRoot -Version $timestamp -WhatIfMode:$WhatIfMode
  Write-ProdCname -RootPath $repoRoot -PublishDir 'docs' -ProdCname 'kap.ignyos.com' -WhatIfMode:$WhatIfMode
  Invoke-BuildScript -RootPath $repoRoot -WhatIfMode:$WhatIfMode

  $releaseDir = Join-Path $repoRoot "release"
  if (-not $WhatIfMode -and -not (Test-Path -LiteralPath $releaseDir)) {
    New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null
  }
  $diffFileName = "rel-$timestamp.txt"
  $diffFilePath = Join-Path $releaseDir $diffFileName

  $lastTag = Invoke-Git -Args @("describe", "--tags", "--abbrev=0") -CaptureOutput -AllowFailure
  $isFirstRelease = [string]::IsNullOrWhiteSpace($lastTag)
  $diffBody = ""
  $diffSource = ""

  if ($isFirstRelease) {
    $diffSource = "initial repository state to HEAD"
    $diffBody = Invoke-Git -Args @("diff", "--root", "HEAD") -CaptureOutput
  }
  else {
    $diffSource = "$lastTag..HEAD"
    $diffBody = Invoke-Git -Args @("diff", "$lastTag..HEAD") -CaptureOutput
  }

  $diffHeader = @(
    "Release timestamp: $timestamp"
    "Diff source: $diffSource"
    "Generated at: $([DateTime]::Now.ToString("u"))"
    ""
  ) -join "`r`n"

  $diffContent = $diffHeader + $diffBody

  if ($WhatIfMode) {
    Write-Host "[WhatIf] Would write diff file: $diffFilePath" -ForegroundColor Yellow
  }
  else {
    Set-Content -LiteralPath $diffFilePath -Value $diffContent -Encoding UTF8
    Write-Host "Saved diff file: $diffFileName" -ForegroundColor Green
  }

  $aiPrompt = @"
You are updating release notes for this repository.

Use these files:
- Release candidate task documents (primary source):
$candidateList
- Diff input (verification and backup): release/$diffFileName
- Release notes target: RELEASE_NOTES.md
- Style guide: RELEASE_NOTES_STYLE.md

Instructions:
1) Read RELEASE_NOTES_STYLE.md and follow it exactly.
2) Read each release candidate task document and release/$diffFileName completely.
3) Use the task documents as the primary source and the diff to verify the changes and identify any additional release changes. Include only changes supported by the diff.
4) Keep language factual, concise, and user-facing.
5) Do not invent features or fixes not present in the diff.
6) Preserve existing formatting conventions in RELEASE_NOTES.md.
7) Do not preserve previous RELEASE_NOTES.md content, only new content is preserved
8) Do not output to the console, only update the RELEASE_NOTES.md file
"@

  if ($WhatIfMode) {
    Write-Host "[WhatIf] Would copy AI prompt to clipboard." -ForegroundColor Yellow
  }
  else {
    Set-Clipboard -Value $aiPrompt
    Write-Host "Release-notes prompt copied to clipboard." -ForegroundColor Green
  }

  Write-Host ""
  Write-Host "Paste the prompt into AI, apply RELEASE_NOTES.md updates, then continue." -ForegroundColor Cyan
  Read-Host "Press Enter when release notes are ready"

  if ((Get-ReleaseCandidateFingerprint -Candidates @(Get-ReleaseCandidateSnapshot -RootPath $repoRoot)) -cne $candidateFingerprint) {
    throw 'Release candidate tasks changed during release-note preparation; restart the release to review the candidate set.'
  }

  $noticeReview = Get-WhatsNewReview -Path (Join-Path $repoRoot 'docs\whats-new.json')
  Show-WhatsNewReview -Review $noticeReview
  if ($WhatIfMode) {
    Write-Host '[WhatIf] Would request approval of the notice file before release.' -ForegroundColor Yellow
  }
  elseif (-not (Confirm-YesNo -Prompt 'Approve this notice file for the release commit?' -DefaultNo)) {
    throw 'Release cancelled during notice review.'
  }
  if (-not $WhatIfMode -and (Get-WhatsNewReview -Path (Join-Path $repoRoot 'docs\whats-new.json')).Text -cne $noticeReview.Text) {
    throw 'Notice file changed during review; release stopped.'
  }
  if ((Get-ReleaseCandidateFingerprint -Candidates @(Get-ReleaseCandidateSnapshot -RootPath $repoRoot)) -cne $candidateFingerprint) {
    throw 'Release candidate tasks changed during release review; restart the release to review the candidate set.'
  }

  if ($isTestRun) {
    Write-Host ""
    Write-Host "Test run complete on branch '$branchName'. No commit, tag, or push was performed." -ForegroundColor Yellow
    return
  }

  $statusAfterNotes = Invoke-Git -Args @("status", "--porcelain") -CaptureOutput
  if ([string]::IsNullOrWhiteSpace($statusAfterNotes)) {
    Write-Warning "No file changes detected after release-notes step."
    if ($isFirstRelease) {
      Write-Host "No previous release tag detected; continuing with first-release tag/push." -ForegroundColor Cyan
    }
    else {
      if (-not (Confirm-YesNo -Prompt "Continue with tag/push anyway?" -DefaultNo)) {
        throw "Release cancelled by user."
      }
    }
  }
  else {
    Invoke-Git -Args @("add", "-A")
    Invoke-Git -Args @("commit", "-m", "release: $timestamp") -AllowFailure

    $stillDirty = Invoke-Git -Args @("status", "--porcelain") -CaptureOutput
    if (-not [string]::IsNullOrWhiteSpace($stillDirty)) {
      throw "Unable to create a clean release commit. Resolve git issues and rerun."
    }
  }

  if ($noticeReview.Warnings.Count -and -not $WhatIfMode) {
    $releaseHead = Invoke-Git -Args @('rev-parse', 'HEAD') -CaptureOutput
    if (-not (Confirm-YesNo -Prompt 'Notice validation reported warnings. Continue with release tagging and publishing?' -DefaultNo)) {
      Write-Warning 'Release stopped after the commit; no tag or push was performed.'
      return
    }
    if ((Invoke-Git -Args @('rev-parse', 'HEAD') -CaptureOutput) -ne $releaseHead -or
        -not [string]::IsNullOrWhiteSpace((Invoke-Git -Args @('status', '--porcelain') -CaptureOutput))) {
      throw 'Repository changed during notice warning approval; release stopped.'
    }
  }

  $localTagMatch = Invoke-Git -Args @("tag", "-l", $tagName) -CaptureOutput
  if (-not [string]::IsNullOrWhiteSpace($localTagMatch)) {
    throw "Tag already exists locally: $tagName"
  }

  $remoteTagMatch = Invoke-Git -Args @("ls-remote", "--tags", "origin", "refs/tags/$tagName") -CaptureOutput -AllowFailure
  if (-not [string]::IsNullOrWhiteSpace($remoteTagMatch)) {
    throw "Tag already exists on origin: $tagName"
  }

  Invoke-Git -Args @("tag", "-a", $tagName, "-m", "Release $tagName")

  if ($NoPush) {
    Write-Host "NoPush enabled; skipping push." -ForegroundColor Yellow
  }
  else {
    Invoke-Git -Args @("push", "origin", $branchName)
    Invoke-Git -Args @("push", "origin", $tagName)
  }

  Write-Host ""
  Write-Host "Release workflow complete. Tag: $tagName" -ForegroundColor Green
  $releaseHead = Invoke-Git -Args @('rev-parse', 'main^{commit}') -CaptureOutput
  if ($WhatIfMode) {
    Write-Host '[WhatIf] Would check main-to-dev sync conflicts and request approval.' -ForegroundColor Yellow
  }
  else {
    Sync-ReleaseToDev -TagName $tagName -LocalOnly:$NoPush
  }
  if (-not $WhatIfMode -and -not $NoPush -and $candidates.Count) {
    Write-Host 'Release candidates:' -ForegroundColor Cyan
    $candidates | ForEach-Object { Write-Host "  - $([IO.Path]::GetFileName($_.Path))" }
    if (Confirm-YesNo -Prompt 'Has production deployment succeeded? Move all listed release candidates to Done?' -DefaultNo) {
      do {
        $date = Read-Host 'Date of successful production deployment (YYYY-MM-DD)'
        $parsed = [datetime]::MinValue
        $validDate = [datetime]::TryParseExact($date, 'yyyy-MM-dd', [cultureinfo]::InvariantCulture,
          [Globalization.DateTimeStyles]::None, [ref]$parsed) -and $parsed.Date -le (Get-Date).Date
        if (-not $validDate) { Write-Warning 'Enter a valid deployment date that is not in the future.' }
      } while (-not $validDate)
      $currentBranch = Invoke-Git -Args @('branch', '--show-current') -CaptureOutput
      $currentHead = Invoke-Git -Args @('rev-parse', 'main^{commit}') -CaptureOutput
      $currentStatus = Invoke-Git -Args @('status', '--porcelain') -CaptureOutput
      $currentCandidates = Get-ReleaseCandidateFingerprint -Candidates @(Get-ReleaseCandidateSnapshot -RootPath $repoRoot)
      if ($currentBranch -ne 'main' -or $currentHead -ne $releaseHead -or
          -not [string]::IsNullOrWhiteSpace($currentStatus) -or $currentCandidates -cne $candidateFingerprint) {
        throw 'Repository or release candidates changed after release; no tasks were moved.'
      }
      $null = Get-PMTaskMoves -RootPath $repoRoot -Paths @($candidates.Path) -DestinationFolder 'f_done' -DeploymentDate $date
      $previousDone = @(Get-PreviousDoneSnapshot -RootPath $repoRoot)
      $doneFingerprint = Get-ReleaseCandidateFingerprint -Candidates $previousDone
      $deletePreviousDone = $false
      if ($previousDone.Count) {
        Write-Host 'Previous tracked Done tasks:' -ForegroundColor Cyan
        $previousDone | ForEach-Object { Write-Host "  - $([IO.Path]::GetFileName($_.Path))" }
        if (Confirm-YesNo -Prompt 'Delete the listed previous Done task documents?' -DefaultNo) {
          $invalidDates = @($previousDone | Where-Object {
            $content = [string](Get-Content -LiteralPath $_.Path -Raw)
            $matches = [regex]::Matches($content, '(?m)^Production deployment date: (?<date>[^\r\n]+)\r?$')
            $parsedDate = [datetime]::MinValue
            $matches.Count -ne 1 -or
              -not [datetime]::TryParseExact($matches[0].Groups['date'].Value, 'yyyy-MM-dd', [cultureinfo]::InvariantCulture,
                [Globalization.DateTimeStyles]::None, [ref]$parsedDate) -or $parsedDate.Date -gt (Get-Date).Date
          })
          $links = @(Get-PMTaskIncomingLinks -RootPath $repoRoot -Targets @($previousDone.Path))
          if ($invalidDates.Count) {
            Write-Warning 'Previous Done tasks need a valid production deployment date before cleanup:'
            $invalidDates | ForEach-Object { Write-Host "  - $([IO.Path]::GetFileName($_.Path))" }
          }
          if ($links.Count) {
            Write-Warning 'Previous Done tasks have incoming relative Markdown links. No previous tasks will be deleted; resolve these links before cleanup:'
            $links | ForEach-Object {
              Write-Host "  - $([IO.Path]::GetRelativePath($repoRoot, $_.Source)) -> $([IO.Path]::GetRelativePath($repoRoot, $_.Target))"
            }
          }
          if (-not $invalidDates.Count -and -not $links.Count) {
            $deletePreviousDone = $true
          }
        }
      }
      if ((Invoke-Git -Args @('branch', '--show-current') -CaptureOutput) -ne 'main' -or
          (Invoke-Git -Args @('rev-parse', 'HEAD^{commit}') -CaptureOutput) -ne $releaseHead -or
          -not [string]::IsNullOrWhiteSpace((Invoke-Git -Args @('status', '--porcelain') -CaptureOutput)) -or
          (Get-ReleaseCandidateFingerprint -Candidates @(Get-ReleaseCandidateSnapshot -RootPath $repoRoot)) -cne $candidateFingerprint -or
          (Get-ReleaseCandidateFingerprint -Candidates @(Get-PreviousDoneSnapshot -RootPath $repoRoot)) -cne $doneFingerprint) {
        throw 'Repository or task documents changed during cleanup review; no tasks were deleted or moved.'
      }
      $null = Get-PMTaskMoves -RootPath $repoRoot -Paths @($candidates.Path) -DestinationFolder 'f_done' -DeploymentDate $date
      $previousBranches = @()
      if ($deletePreviousDone) {
        $previousBranches = @(Get-PreviousDoneBranches -Tasks $previousDone)
        if ($previousBranches.Count) {
          Write-Host 'Associated working branches (branch deletion is reviewed separately after sync):' -ForegroundColor Cyan
          $previousBranches | ForEach-Object { Write-Host "  - $_" }
        }
        foreach ($task in $previousDone) { Remove-Item -LiteralPath $task.Path -ErrorAction Stop }
      }
      Move-PMTaskDocuments -RootPath $repoRoot -Paths @($candidates.Path) -DestinationFolder 'f_done' -DeploymentDate $date
      Invoke-Git -Args @('add', '-A')
      Write-Host 'Review the staged post-release task changes:' -ForegroundColor Cyan
      Invoke-Git -Args @('--no-pager', 'diff', '--cached', '--no-ext-diff')
      $reviewedTree = Invoke-Git -Args @('write-tree') -CaptureOutput
      $reviewedStatus = Invoke-Git -Args @('status', '--porcelain') -CaptureOutput
      if (-not (Confirm-YesNo -Prompt 'Commit these post-release task changes on main?' -DefaultNo)) {
        Write-Warning 'Post-release task changes remain staged and uncommitted on main. Review and commit them, then push and propagate them to dev separately.'
        return
      }
      if ((Invoke-Git -Args @('branch', '--show-current') -CaptureOutput) -ne 'main' -or
          (Invoke-Git -Args @('rev-parse', 'HEAD^{commit}') -CaptureOutput) -ne $releaseHead -or
          (Invoke-Git -Args @('write-tree') -CaptureOutput) -ne $reviewedTree -or
          (Invoke-Git -Args @('status', '--porcelain') -CaptureOutput) -cne $reviewedStatus -or
          -not [string]::IsNullOrWhiteSpace((Invoke-Git -Args @('diff', '--binary', '--no-ext-diff') -CaptureOutput)) -or
          -not [string]::IsNullOrWhiteSpace((Invoke-Git -Args @('ls-files', '--others', '--exclude-standard') -CaptureOutput))) {
        throw 'Repository changed during post-release task review. No post-release commit was made; review the staged and unstaged changes.'
      }
      try {
        Invoke-Git -Args @('commit', '-m', "docs: record deployment for release $tagName")
      }
      catch {
        Write-Warning 'The post-release commit failed. Review the repository state before committing, pushing, and propagating the task changes.'
        throw
      }
      $taskCommit = Invoke-Git -Args @('rev-parse', 'HEAD^{commit}') -CaptureOutput
      if ((Invoke-Git -Args @('rev-parse', 'HEAD^{tree}') -CaptureOutput) -ne $reviewedTree) {
        throw 'The post-release commit differs from the reviewed changes. Inspect the local commit before pushing or syncing.'
      }
      if (-not (Confirm-YesNo -Prompt 'Push the post-release task commit to main? This may trigger a production deployment.' -DefaultNo)) {
        Write-Warning 'The post-release task commit remains local. Push it to main and propagate it to dev separately.'
        return
      }
      try {
        if ((Invoke-Git -Args @('branch', '--show-current') -CaptureOutput) -ne 'main' -or
            (Invoke-Git -Args @('rev-parse', 'HEAD^{commit}') -CaptureOutput) -ne $taskCommit -or
            -not [string]::IsNullOrWhiteSpace((Invoke-Git -Args @('status', '--porcelain') -CaptureOutput))) {
          throw 'Repository changed during post-release push approval.'
        }
        Invoke-Git -Args @('fetch', 'origin', 'main')
        if ((Invoke-Git -Args @('rev-parse', 'origin/main^{commit}') -CaptureOutput) -ne $releaseHead) {
          throw 'origin/main changed after the release; inspect the branches before pushing.'
        }
        Invoke-Git -Args @('push', 'origin', 'main')
      }
      catch {
        Write-Warning 'The post-release task commit was not confirmed pushed. Inspect main and origin/main, then push and propagate the changes to dev.'
        throw
      }
      Write-Host 'Post-release task commit pushed. The release tag remains unchanged.' -ForegroundColor Green
      try {
        Sync-ReleaseToDev -TagName $tagName
      }
      catch {
        Write-Warning 'Post-release task changes were pushed to main but were not confirmed synced to dev. Inspect the sync state before retrying.'
        throw
      }
      if ($deletePreviousDone) {
        Invoke-PreviousDoneBranchCleanup -Branches $previousBranches -TaskCommit $taskCommit -ReleaseHead $releaseHead
      }
    }
    else {
      Write-Warning 'Deployment was not confirmed; release candidates remain in place. Move them to Done after confirming deployment.'
    }
  }
}
finally {
  Pop-Location
}
