#Requires -Version 7.0
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'whats-new-workflow.ps1')

function Get-PMContext {
  $branch = & git branch --show-current
  if ($LASTEXITCODE -ne 0) { throw 'Unable to determine the current branch.' }
  $status = & git status --short
  if ($LASTEXITCODE -ne 0) { throw 'Unable to read the working-tree state.' }
  [pscustomobject]@{ Branch = "$branch".Trim(); Status = @($status) }
}

function Get-PMStatuses {
  param([string]$RootPath)
  $readme = Get-Content -LiteralPath (Join-Path $RootPath 'PM\README.md') -Raw
  foreach ($match in [regex]::Matches($readme, '(?m)^- `(?<folder>[a-e]_[a-z-]+)/`: (?<description>[^\r\n]+)')) {
    [pscustomobject]@{
      Folder = $match.Groups['folder'].Value
      Description = $match.Groups['description'].Value
    }
  }
}

function Get-PMTasks {
  param([string]$RootPath, [object[]]$Statuses)
  foreach ($status in $Statuses) {
    foreach ($file in Get-ChildItem -LiteralPath (Join-Path $RootPath "PM\$($status.Folder)") -Filter '*.md' -File) {
      $content = Get-Content -LiteralPath $file.FullName -Raw
      $branch = [regex]::Matches($content, '(?m)^Working branch: (?<value>[^\r\n]+)\r?$')
      $date = [regex]::Matches($content, '(?m)^Production deployment date: (?<value>[^\r\n]+)\r?$')
      if ($branch.Count -ne 1 -or $date.Count -ne 1) {
        throw "Task '$($file.FullName)' must have exactly one working-branch field and one production-deployment-date field."
      }
      [pscustomobject]@{
        Path = $file.FullName
        Name = $file.BaseName
        Status = $status.Folder
        Branch = $branch[0].Groups['value'].Value.Trim()
        DeploymentDate = $date[0].Groups['value'].Value.Trim()
      }
    }
  }
}

function Select-PMOption {
  param([string]$Prompt, [object[]]$Options)
  for ($i = 0; $i -lt $Options.Count; $i++) {
    Write-Host "$($i + 1)) $($Options[$i])"
  }
  Write-Host '0) Cancel'
  while ($true) {
    $inputValue = Read-Host $Prompt
    $number = 0
    if ([int]::TryParse($inputValue, [ref]$number) -and $number -ge 0 -and $number -le $Options.Count) {
      return ($number - 1)
    }
    Write-Warning 'Enter one of the displayed numbers.'
  }
}

function Confirm-PMAction {
  param([string]$Prompt)
  (Read-Host "$Prompt [y/N]") -match '^(y|yes)$'
}

function Write-PMBanner {
  param([string]$Text)
  if ($Host.UI.SupportsVirtualTerminal) {
    Write-Host "`e[48;2;255;165;0m`e[30m $Text `e[0m"
  }
  else {
    Write-Host " $Text " -BackgroundColor DarkYellow -ForegroundColor Black
  }
}

function Invoke-PMGit {
  param([string[]]$Arguments)
  $output = & git @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) { throw "git $($Arguments -join ' ') failed:`n$($output -join "`n")" }
  ($output -join "`n").Trim()
}

function Invoke-PMGitHub {
  param([string[]]$Arguments)
  $output = & gh @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) { throw "gh $($Arguments -join ' ') failed:`n$($output -join "`n")" }
  ($output -join "`n").Trim()
}

function Select-PMTask {
  param([object[]]$Tasks)
  $index = Select-PMOption -Prompt 'Choose the task for this work' -Options @(
    $Tasks | ForEach-Object { "$($_.Name) [$($_.Status)], branch: $($_.Branch)" }
  )
  if ($index -ge 0) { return $Tasks[$index] }
}

function Get-PMChangeFingerprint {
  $parts = @((Invoke-PMGit @('rev-parse', 'HEAD')), (Invoke-PMGit @('diff', '--binary', 'HEAD')))
  $untracked = & git ls-files --others --exclude-standard -z
  if ($LASTEXITCODE -ne 0) { throw 'Unable to inspect untracked files.' }
  foreach ($file in (($untracked -join "`n") -split "`0" | Where-Object { $_ })) {
    $parts += "$file $((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash)"
  }
  $parts -join "`n"
}

function Invoke-PMCommit {
  param([string]$RootPath, [object]$Task, [string]$Branch)
  $messagePath = Join-Path ([IO.Path]::GetTempPath()) "kap-commit-$([guid]::NewGuid()).txt"
  try {
    Write-Host (Invoke-PMGit @('status', '--short'))
    Write-Host (Invoke-PMGit @('diff', '--stat'))
    Write-Host (Invoke-PMGit @('diff', '--cached', '--stat'))
    $prompt = @"
Prepare a commit in the local repository at $RootPath on branch $Branch.

1. Inspect git status --short, git diff, git diff --cached, and the contents of
   untracked files. All working-tree changes are candidates, including task edits.
   Report unrelated changes or uncertainty rather than inventing task associations.
2. Read PM\README.md. The only task document authorized for updates is:
   $($Task.Path)
3. Update that task with factual notes about completed work, validation actually
   performed, and remaining work. Keep requirements and implementation notes
   distinct. Do not claim unperformed tests, promotions, or deployments.
4. Do not move task files or change their working-branch or deployment-date fields.
   Folder-based status remains unchanged until promotion/deployment succeeds.
5. Write a concise factual commit message as plain text to:
   $messagePath
   Do not include Markdown fences. Do not stage, commit, push, or merge anything.
6. Leave all changes and the message for the user's explicit review and approval.
"@
    Set-Clipboard -Value $prompt
    Write-Host 'AI prompt copied to the clipboard. Paste it into AI and review its task edits and commit message.' -ForegroundColor Cyan
    Read-Host 'Press Enter when AI preparation and your review are complete' | Out-Null
    if (-not (Test-Path -LiteralPath $messagePath)) { throw "AI commit message file is missing: $messagePath" }
    $message = Get-Content -LiteralPath $messagePath -Raw
    if ([string]::IsNullOrWhiteSpace($message)) { throw 'The AI commit message is empty.' }
    $current = Get-PMContext
    if ($current.Branch -ne $Branch) { throw 'Branch changed during AI preparation; commit stopped.' }
    if (-not $current.Status.Count) { throw 'There are no working-tree changes to commit.' }
    Write-Host (Invoke-PMGit @('status', '--short'))
    Write-Host (Invoke-PMGit @('diff', '--stat'))
    Write-Host (Invoke-PMGit @('diff', '--cached', '--stat'))
    Write-Host 'Review full changes with git diff and git diff --cached, including untracked file contents.' -ForegroundColor Cyan
    $fingerprint = Get-PMChangeFingerprint
    Write-Host ''
    Write-PMBanner 'SUGGESTED COMMIT MESSAGE'
    if ($Host.UI.SupportsVirtualTerminal) {
      Write-Host "`e[38;2;255;165;0m$($message.TrimEnd())`e[0m"
    }
    else {
      Write-Host $message.TrimEnd() -ForegroundColor DarkYellow
    }
    if (-not (Confirm-PMAction 'Stage ALL working-tree changes, including AI-edited task files, and commit with this message?')) {
      Write-Host 'Commit declined. Your file edits remain; nothing was staged or committed by this flow.'
      return $false
    }
    $confirmed = Get-PMContext
    if ($confirmed.Branch -ne $Branch -or (Get-PMChangeFingerprint) -ne $fingerprint) {
      throw 'Repository state changed during approval; commit stopped.'
    }
    Invoke-PMGit @('add', '--all') | Out-Host
    Invoke-PMGit @('commit', '--file', $messagePath, '--trailer', 'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>') | Out-Host
    return $true
  }
  finally {
    if (Test-Path -LiteralPath $messagePath) { Remove-Item -LiteralPath $messagePath }
  }
}

function Invoke-PMNoticePreparation {
  param([string]$RootPath, [string]$Branch, [string]$Head, [string]$Base)

  $path = Join-Path $RootPath 'docs\whats-new.json'
  $expectedHead = $Head
  $review = Get-WhatsNewReview -Path $path
  Show-WhatsNewReview -Review $review
  $hasWarnings = $review.Warnings.Count -gt 0

  if (Confirm-PMAction 'Add a new feature notice on this working branch?') {
    if ($null -eq $review.Notices) {
      Write-Warning 'The notice file must be a readable JSON array before a notice can be added. Fix it and retry.'
      return $false
    }
    $title = Read-Host 'Notice title'
    $message = Read-Host 'Notice message'
    if ([string]::IsNullOrWhiteSpace($title) -or [string]::IsNullOrWhiteSpace($message)) {
      Write-Warning 'A title and message are required. No notice was added.'
      return $false
    }

    $id = [DateTime]::UtcNow.ToString('yyyyMMddHHmmss', [Globalization.CultureInfo]::InvariantCulture)
    $notice = [ordered]@{ id = $id; type = 'new-feature'; title = $title; message = $message }
    $json = ConvertTo-Json -InputObject $notice -Compress
    $closingIndex = $review.Text.LastIndexOf(']')
    $separator = if ($review.Notices.Count) { ',' } else { '' }
    $proposed = $review.Text.Substring(0, $closingIndex).TrimEnd() + $separator + "`n  " + $json + "`n" + $review.Text.Substring($closingIndex)
    $proposedReview = Get-WhatsNewTextReview -Text $proposed
    Write-Host "`nProposed notice:"
    Write-Host (ConvertTo-Json -InputObject $notice)
    foreach ($warning in $proposedReview.Warnings) { Write-Warning $warning }
    $hasWarnings = $hasWarnings -or $proposedReview.Warnings.Count -gt 0

    $baseText = & git show "${Base}:docs/whats-new.json" 2>&1
    if ($LASTEXITCODE -ne 0) {
      Write-Warning 'Unable to compare the notice ID with origin/dev; review published notice history manually.'
      $hasWarnings = $true
    }
    else {
      $baseReview = Get-WhatsNewTextReview -Text ($baseText -join "`n")
      foreach ($warning in $baseReview.Warnings) { Write-Warning "origin/dev: $warning" }
      $hasWarnings = $hasWarnings -or $baseReview.Warnings.Count -gt 0
      if ($null -eq $baseReview.Notices) {
        Write-Warning 'Unable to compare the notice ID with origin/dev; review published notice history manually.'
        $hasWarnings = $true
      }
      else {
        $existing = @($review.Notices) + @($baseReview.Notices)
        foreach ($entry in $existing) {
          if ($entry -is [System.Collections.IDictionary] -and $entry['id'] -is [string] -and
              [string]::CompareOrdinal($id, $entry['id']) -le 0) {
            Write-Warning "The new ID $id is not later than $($entry['id']); it may be suppressed."
            $hasWarnings = $true
            break
          }
        }
      }
    }
    Write-Host 'Removed notices and browser dismissal histories cannot be checked here; review previously published IDs.'
    if (-not (Confirm-PMAction 'Write and commit this notice on the working branch?')) {
      Write-Host 'Notice creation declined; no notice was written.'
      return $false
    }
    $current = Get-PMContext
    if ($current.Branch -ne $Branch -or $current.Status.Count -or (Invoke-PMGit @('rev-parse', 'HEAD')) -ne $Head) {
      throw 'Working branch changed during notice approval; notice creation stopped.'
    }
    Set-Content -LiteralPath $path -Value $proposed -NoNewline -Encoding utf8
    $current = Get-PMContext
    if ($current.Branch -ne $Branch -or $current.Status.Count -ne 1 -or
        $current.Status[0] -notmatch '^\s*M\s+docs/whats-new\.json$' -or
        (Invoke-PMGit @('rev-parse', 'HEAD')) -ne $Head) {
      throw 'Repository changed while preparing the notice; review the working tree before retrying.'
    }
    Invoke-PMGit @('add', '--', 'docs/whats-new.json') | Out-Host
    Invoke-PMGit @('commit', '-m', 'docs: add feature notice',
      '--trailer', 'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>',
      '--only', '--', 'docs/whats-new.json') | Out-Host
    $expectedHead = Invoke-PMGit @('rev-parse', 'HEAD')
    $review = $proposedReview
  }

  if ($hasWarnings) {
    if (-not (Confirm-PMAction 'Notice validation reported warnings. Continue promotion anyway?')) {
      Write-Host 'Promotion stopped; any notice commit remains on the working branch.'
      return $false
    }
  }
  $current = Get-PMContext
  if ($current.Branch -ne $Branch -or $current.Status.Count -or (Invoke-PMGit @('rev-parse', 'HEAD')) -ne $expectedHead) {
    throw 'Working branch changed during notice preparation; promotion stopped.'
  }
  return $true
}

function Invoke-PMPromotion {
  param([string]$RootPath, [object]$Task, [string]$Branch, [object[]]$Statuses)
  $context = Get-PMContext
  if ($context.Branch -ne $Branch -or $Branch -in @('', 'dev', 'main') -or $context.Status.Count) {
    throw 'Promotion requires a clean working branch.'
  }
  Invoke-PMGit @('fetch', 'origin', 'dev') | Out-Host
  $head = Invoke-PMGit @('rev-parse', 'HEAD')
  $base = Invoke-PMGit @('rev-parse', 'origin/dev')
  & git merge-base --is-ancestor $head $base
  if ($LASTEXITCODE -eq 0) {
    Write-Host 'origin/dev already contains this branch; no promotion is needed.'
    return
  }
  if ($LASTEXITCODE -ne 1) { throw 'Unable to compare the working branch with origin/dev.' }
  if (-not (Invoke-PMNoticePreparation -RootPath $RootPath -Branch $Branch -Head $head -Base $base)) { return }
  $context = Get-PMContext
  if ($context.Branch -ne $Branch -or $context.Status.Count) {
    throw 'Working branch changed during notice preparation; promotion stopped.'
  }
  $head = Invoke-PMGit @('rev-parse', 'HEAD')
  $conflicts = & git merge-tree --write-tree $base $head 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Promotion conflict check failed. No branch was pushed or PR created:`n$($conflicts -join "`n")"
  }
  Write-Host (Invoke-PMGit @('log', '--oneline', "$base..$head"))
  Write-Host (Invoke-PMGit @('diff', '--stat', "$base...$head"))
  if (-not (Confirm-PMAction "Push '$Branch', create a PR into dev, and merge it after this clean conflict check?")) {
    Write-Host 'Promotion declined; nothing was pushed or merged.'
    return
  }
  $current = Get-PMContext
  if ($current.Branch -ne $Branch -or $current.Status.Count -or (Invoke-PMGit @('rev-parse', 'HEAD')) -ne $head) {
    throw 'Working branch changed during approval; promotion stopped.'
  }
  Invoke-PMGit @('fetch', 'origin', 'dev') | Out-Host
  if ((Invoke-PMGit @('rev-parse', 'origin/dev')) -ne $base) {
    throw 'origin/dev changed during approval; check conflicts and review again.'
  }
  Invoke-PMGit @('push', '--set-upstream', 'origin', $Branch) | Out-Host
  $pr = Invoke-PMGitHub @('pr', 'create', '--base', 'dev', '--head', $Branch,
    '--title', "Promote $($Task.Name) to dev", '--body', "Promote branch $Branch for testing. Task: $([IO.Path]::GetRelativePath($RootPath, $Task.Path)).")
  if ($pr -notmatch '^https://\S+$') { throw "PR creation did not return a URL. Inspect GitHub before retrying: $pr" }
  Invoke-PMGit @('fetch', 'origin', 'dev') | Out-Host
  if ((Invoke-PMGit @('rev-parse', 'origin/dev')) -ne $base) {
    throw "origin/dev changed after PR creation. Review $pr before merging."
  }
  Invoke-PMGitHub @('pr', 'merge', $pr, '--merge', '--match-head-commit', $head) | Out-Host
  if ((Invoke-PMGitHub @('pr', 'view', $pr, '--json', 'state', '--jq', '.state')) -ne 'MERGED') {
    throw "PR merge is not confirmed. Check $pr before retrying."
  }
  Write-Host "Promotion merged: $pr" -ForegroundColor Green
  Invoke-PMGit @('fetch', 'origin', 'dev') | Out-Host
  $current = Get-PMContext
  if ($current.Branch -ne $Branch -or $current.Status.Count) {
    throw 'Repository changed after the PR merge. Promotion succeeded; update local dev and task status manually.'
  }
  Invoke-PMGit @('merge-base', '--is-ancestor', 'dev', 'origin/dev') | Out-Null
  Invoke-PMGit @('switch', 'dev') | Out-Host
  Invoke-PMGit @('merge', '--ff-only', 'origin/dev') | Out-Host
  if ((Get-PMContext).Status.Count) { throw 'dev is not clean; task-status update stopped.' }
  $devTasks = @(Get-PMTasks -RootPath $RootPath -Statuses $Statuses)
  $matching = @($devTasks | Where-Object { $_.Name -eq $Task.Name })
  if ($matching.Count -ne 1) { throw 'Cannot uniquely locate the promoted task on dev; update its status manually.' }
  $promotedTask = $matching[0]
  if ($promotedTask.Status -eq 'd_in-review') { return }
  $review = $Statuses | Where-Object { $_.Folder -eq 'd_in-review' }
  Move-PMTask -RootPath $RootPath -Task $promotedTask -Destination $review
  if (Test-Path -LiteralPath $promotedTask.Path) { return }
  Write-Host (Invoke-PMGit @('status', '--short'))
  Write-Host (Invoke-PMGit @('diff', '--stat'))
  $fingerprint = Get-PMChangeFingerprint
  if (-not (Confirm-PMAction 'Commit and push this task-status update to dev?')) {
    Write-Warning 'Promotion succeeded, but the status move is uncommitted on local dev.'
    return
  }
  if ((Get-PMContext).Branch -ne 'dev' -or (Get-PMChangeFingerprint) -ne $fingerprint) {
    throw 'Repository changed during status approval; status commit stopped.'
  }
  Invoke-PMGit @('add', '--all') | Out-Host
  Invoke-PMGit @('commit', '-m', "chore: move $($Task.Name) to In review",
    '--trailer', 'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>') | Out-Host
  Invoke-PMGit @('push', 'origin', 'dev') | Out-Host
}

function Start-PMWorkingBranch {
  param([string]$RootPath, [object]$Task, [string]$TaskPath)
  if ($Task.Branch -ne 'Pending assignment') {
    Write-Host "This task already references '$($Task.Branch)'; no branch was created or switched."
    return
  }
  $fingerprint = Get-PMChangeFingerprint
  if (-not (Confirm-PMAction 'Create and switch to a new working branch for this task? Current changes will remain uncommitted')) {
    Write-Host 'Branch creation declined; no working branch was assigned.'
    return
  }
  $suggested = $Task.Name -replace '^([^.]+)\.', '$1/'
  $branch = (Read-Host "New branch name (Enter for $suggested)").Trim()
  if (-not $branch) { $branch = $suggested }
  & git check-ref-format --branch $branch 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0 -or $branch -in @('dev', 'main')) {
    throw "Invalid working branch name: $branch. No branch was created."
  }
  $tasks = @(Get-PMTasks -RootPath $RootPath -Statuses @(Get-PMStatuses -RootPath $RootPath))
  if (@($tasks | Where-Object { $_.Branch -eq $branch }).Count) {
    throw "Branch '$branch' is already assigned to a task. No branch was created."
  }
  if (-not (Confirm-PMAction "Create and switch to '$branch' from dev and assign it to '$($Task.Name)'?")) {
    Write-Host 'Branch creation declined; no working branch was assigned.'
    return
  }
  if ((Get-PMContext).Branch -ne 'dev' -or (Get-PMChangeFingerprint) -ne $fingerprint) {
    throw 'Repository state changed during branch approval; branch creation stopped.'
  }
  Invoke-PMGit @('switch', '-c', $branch) | Out-Host
  $content = Get-Content -LiteralPath $TaskPath -Raw
  $content = [regex]::Replace($content, '(?m)^Working branch: Pending assignment(?=\r?$)', {
    param($match)
    "Working branch: $branch"
  })
  [IO.File]::WriteAllText($TaskPath, $content, [Text.UTF8Encoding]::new($false))
  Write-Host "Assigned '$branch' to the task. Changes are not committed or pushed."
}

function Move-PMTask {
  param([string]$RootPath, [object]$Task, [object]$Destination, [switch]$OfferWorkingBranch)
  if ($Task.Status -eq $Destination.Folder) {
    Write-Host 'The task is already in that status.'
    return
  }
  $target = Join-Path $RootPath "PM\$($Destination.Folder)\$([IO.Path]::GetFileName($Task.Path))"
  if (Test-Path -LiteralPath $target) { throw "Destination already exists: $target" }
  $date = $Task.DeploymentDate
  if ($Destination.Folder -eq 'e_done') {
    while ($true) {
      $date = Read-Host 'Date of successful production deployment (YYYY-MM-DD)'
      $parsed = [datetime]::MinValue
      if ([datetime]::TryParseExact($date, 'yyyy-MM-dd', [cultureinfo]::InvariantCulture,
          [Globalization.DateTimeStyles]::None, [ref]$parsed) -and $parsed.Date -le (Get-Date).Date) {
        break
      }
      Write-Warning 'Enter a valid deployment date that is not in the future.'
    }
  }
  Write-Host $Destination.Description
  if (-not (Confirm-PMAction "Confirm the task meets this definition and move '$($Task.Name)' to $($Destination.Folder)?")) {
    Write-Host 'Move declined; no files changed.'
    return
  }

  $documents = & git ls-files --cached --others --exclude-standard -- '*.md'
  if ($LASTEXITCODE -ne 0) { throw 'Unable to list documentation for link updates.' }
  $updates = @{}
  foreach ($document in $documents) {
    $source = Join-Path $RootPath $document
    if (-not (Test-Path -LiteralPath $source)) { continue }
    $original = Get-Content -LiteralPath $source -Raw
    $updated = [regex]::Replace($original, '\]\((?:<(?<angle>[^>\r\n]+)>|(?<plain>[^\s)]+))(?<title>\s+"[^"\r\n]*")?\)', {
      param($match)
      $isWrapped = $match.Groups['angle'].Success
      $link = if ($isWrapped) { $match.Groups['angle'].Value } else { $match.Groups['plain'].Value }
      if ($link -match '^[a-zA-Z][a-zA-Z0-9+.-]*:' -or $link.StartsWith('#') -or $link.StartsWith('/')) {
        return $match.Value
      }
      $parts = $link -split '#', 2
      $resolved = [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $source) $parts[0]))
      if ($resolved -ne $Task.Path -and $source -ne $Task.Path) { return $match.Value }
      $linkTarget = if ($resolved -eq $Task.Path) { $target } else { $resolved }
      $linkSource = if ($source -eq $Task.Path) { $target } else { $source }
      $relative = [IO.Path]::GetRelativePath((Split-Path -Parent $linkSource), $linkTarget).Replace('\', '/')
      if ($parts.Count -eq 2) { $relative += "#$($parts[1])" }
      if ($isWrapped) { $relative = "<$relative>" }
      return "]($relative$($match.Groups['title'].Value))"
    })
    if ($source -eq $Task.Path) {
      $updated = [regex]::Replace($updated, '(?m)^Production deployment date: [^\r\n]+', "Production deployment date: $date")
    }
    if ($updated -ne $original) { $updates[$source] = $updated }
  }
  foreach ($source in $updates.Keys) {
    [IO.File]::WriteAllText($source, $updates[$source], [Text.UTF8Encoding]::new($false))
  }
  Move-Item -LiteralPath $Task.Path -Destination $target
  Write-Host "Moved task to $target. Changes are not committed or pushed."
  if ($OfferWorkingBranch -and $Destination.Folder -eq 'c_in-progress') {
    Start-PMWorkingBranch -RootPath $RootPath -Task $Task -TaskPath $target
  }
}

function Invoke-PMWorkflow {
  param([string]$RootPath)
  $selectedPath = $null
  while ($true) {
    $context = Get-PMContext
    $statuses = @(Get-PMStatuses -RootPath $RootPath)
    if ($statuses.Count -ne 5) { throw 'Expected all five status definitions in PM\README.md.' }
    $tasks = @(Get-PMTasks -RootPath $RootPath -Statuses $statuses)
    Write-Host "`nBranch: $(if ($context.Branch) { $context.Branch } else { 'Detached HEAD' })"
    Write-Host "Status: $(if ($context.Status.Count) { 'dirty working tree' } else { 'clean working tree' })"
    $matches = @()
    if ($selectedPath) { $matches = @($tasks | Where-Object { $_.Path -eq $selectedPath }) }
    elseif ($context.Branch -notin @('', 'dev', 'main')) {
      $matches = @($tasks | Where-Object { $_.Branch -eq $context.Branch })
    }
    $task = $null
    if ($matches.Count -eq 1) {
      $task = $matches[0]
      Write-Host "Task: $($task.Name) [$($task.Status)]"
    }
    elseif ($context.Branch -notin @('', 'dev', 'main')) {
      Write-Warning 'No unique task matches this branch. Select a task before task-specific actions.'
    }

    $needsCommit = $context.Status.Count -gt 0 -and $context.Branch -notin @('', 'main')
    $suggestion = if ($needsCommit) { 'Review and commit changes with AI assistance?' }
    elseif ($context.Branch -eq 'dev') { 'Publish dev for testing?' }
    elseif ($context.Branch -eq 'main') { 'Prepare a production release?' }
    elseif (-not $context.Branch) { 'Detached HEAD: open the full menu?' }
    else { 'Promote this branch to dev for testing?' }
    Write-PMBanner $suggestion
    $yesDescription = if ($needsCommit) { 'Prepare an AI commit message and task notes, then review the commit' }
    elseif ($context.Branch -eq 'dev') { 'Publish dev for testing (build, commit, push)' }
    elseif ($context.Branch -eq 'main') { 'Run production release (prepare files, commit, tag, push)' }
    elseif (-not $context.Branch) { 'Open task management and other actions' }
    else { 'Review promotion to dev through a PR (push, create, merge)' }
    Write-Host "[Y]es:   $yesDescription"
    Write-Host '[N]o:    Exit without taking action'
    Write-Host '[O]ther: Task management and other actions (including changing task status)'
    do {
      $answer = Read-Host 'Choose Y, N, or O'
      if ($answer -notmatch '^(y|yes|n|no|o|other)$') { Write-Warning 'Choose Yes, No, or Other explicitly.' }
    } while ($answer -notmatch '^(y|yes|n|no|o|other)$')
    if ($answer -match '^(n|no)$') { return }
    $suggestedAction = $null
    if ($answer -match '^(y|yes)$' -and $context.Branch) {
      if ($needsCommit) {
        if ($null -eq $task) { $task = Select-PMTask -Tasks $tasks }
        if ($null -eq $task) { return }
        if (-not (Invoke-PMCommit -RootPath $RootPath -Task $task -Branch $context.Branch)) { return }
        continue
      }
      elseif ($context.Branch -eq 'dev') { $suggestedAction = 'Dev Publish (Build+Commit+Push)' }
      elseif ($context.Branch -eq 'main') { $suggestedAction = 'Release' }
      else {
        if ($null -eq $task) { $task = Select-PMTask -Tasks $tasks }
        if ($null -eq $task) { return }
        Invoke-PMPromotion -RootPath $RootPath -Task $task -Branch $context.Branch -Statuses $statuses
        return
      }
    }
    $actions = @('Select a task', 'Change task status (Backlog, Planned, In progress, In review, Done)')
    if ($context.Branch -eq 'dev') {
      $actions += @('Dev Publish (Build+Commit+Push)', 'Dev Publish (Build+Commit, No Push)')
    }
    if ($context.Branch -eq 'main') { $actions += 'Release' }
    $actions += 'Clean'
    $actions += 'Start a task (move to In progress and set up a working branch)'
    if ($needsCommit) { $actions += 'Review and commit changes with AI assistance' }
    if (-not $context.Status.Count -and $context.Branch -notin @('', 'dev', 'main')) {
      $actions += 'Promote working branch to dev for testing'
    }
    $choice = if ($suggestedAction) { [array]::IndexOf($actions, $suggestedAction) }
    else { Select-PMOption -Prompt 'Choose an action' -Options $actions }
    if ($choice -lt 0) { return }
    $action = $actions[$choice]
    if ($action -eq 'Review and commit changes with AI assistance') {
      if ($null -eq $task) { $task = Select-PMTask -Tasks $tasks }
      if ($null -eq $task) { return }
      if (-not (Invoke-PMCommit -RootPath $RootPath -Task $task -Branch $context.Branch)) { return }
      continue
    }
    if ($action -eq 'Promote working branch to dev for testing') {
      if ($null -eq $task) { $task = Select-PMTask -Tasks $tasks }
      if ($null -eq $task) { return }
      Invoke-PMPromotion -RootPath $RootPath -Task $task -Branch $context.Branch -Statuses $statuses
      return
    }
    $startingTask = $action -eq 'Start a task (move to In progress and set up a working branch)'
    if ($startingTask -and ($context.Branch -ne 'dev' -or $context.Status.Count)) {
      Write-Warning 'Start a task from a clean dev working tree. Review existing changes and switch to dev first; no changes were made.'
      continue
    }
    if ($choice -le 1 -or $startingTask) {
      if ($choice -eq 0 -or $startingTask -or $null -eq $task) {
        $selection = Select-PMOption -Prompt 'Choose a task' -Options @($tasks | ForEach-Object { "$($_.Name) [$($_.Status)]" })
        if ($selection -lt 0) { continue }
        $task = $tasks[$selection]
        $selectedPath = $task.Path
        Write-Host "Task: $($task.Name) [$($task.Status)], branch: $($task.Branch), deployment: $($task.DeploymentDate)"
      }
      if ($choice -eq 0) { continue }
      if ($startingTask) {
        $beforeStart = Get-PMContext
        if ($beforeStart.Branch -ne 'dev' -or $beforeStart.Status.Count) {
          Write-Warning 'Repository state changed; starting a task requires a clean dev working tree.'
          continue
        }
      }
      if ($startingTask -and $task.Status -eq 'c_in-progress') {
        Start-PMWorkingBranch -RootPath $RootPath -Task $task -TaskPath $task.Path
        $selectedPath = $null
        continue
      }
      $destination = if ($startingTask) {
        [array]::IndexOf(@($statuses.Folder), 'c_in-progress')
      } else {
        Select-PMOption -Prompt 'Choose destination status' -Options @($statuses | ForEach-Object { "$($_.Folder): $($_.Description)" })
      }
      if ($destination -ge 0) {
        $beforeMove = Get-PMContext
        $offerBranch = $beforeMove.Branch -eq 'dev' -and -not $beforeMove.Status.Count
        Move-PMTask -RootPath $RootPath -Task $task -Destination $statuses[$destination] -OfferWorkingBranch:$offerBranch
        if ($beforeMove.Branch -eq 'dev' -and $beforeMove.Status.Count -and
            $statuses[$destination].Folder -eq 'c_in-progress' -and -not (Test-Path -LiteralPath $task.Path)) {
          Write-Warning 'No branch was created: the working tree already had changes before the move. Review them before creating a working branch.'
        }
        $selectedPath = $null
      }
      continue
    }
    $prompt = if ($action -eq 'Clean') {
      "Run Clean? This deletes ALL contents of $(Join-Path $RootPath 'docs'), including application source files."
    }
    else {
      "Run ${action}? The invoked script may commit or push changes."
    }
    if (-not (Confirm-PMAction $prompt)) { return }
    $current = Get-PMContext
    if ($current.Branch -ne $context.Branch) { throw 'Branch changed after selection; workflow stopped.' }
    $global:LASTEXITCODE = 0
    if ($action -eq 'Clean') {
      & (Join-Path $RootPath 'clean.ps1')
    }
    elseif ($action -eq 'Release') {
      & (Join-Path $RootPath 'release.ps1')
    }
    elseif ($action -eq 'Dev Publish (Build+Commit, No Push)') {
      & (Join-Path $RootPath 'dev-publish.ps1') -RequiredBranch dev -NoPush
    }
    else {
      & (Join-Path $RootPath 'dev-publish.ps1') -RequiredBranch dev
    }
    if ($LASTEXITCODE -ne 0) { throw "$action failed (exit code $LASTEXITCODE)." }
    return
  }
}

Push-Location $PSScriptRoot
try {
  Invoke-PMWorkflow -RootPath $PSScriptRoot
}
finally {
  Pop-Location
}
