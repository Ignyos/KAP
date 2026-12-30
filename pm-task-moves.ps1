$script:PMInlineLinkPattern = '\]\((?:<(?<angle>[^>\r\n]+)>|(?<plain>[^\s)]+))(?<title>\s+"[^"\r\n]*")?\)'

function Get-PMTaskMoves {
  param([string]$RootPath, [string[]]$Paths, [string]$DestinationFolder, [string]$DeploymentDate)
  $moves = @{}
  foreach ($path in $Paths) {
    $source = [IO.Path]::GetFullPath($path)
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw "Task not found: $source" }
    $target = Join-Path $RootPath "PM\$DestinationFolder\$([IO.Path]::GetFileName($source))"
    if (Test-Path -LiteralPath $target) { throw "Destination already exists: $target" }
    if ($moves.ContainsValue($target)) { throw "Duplicate destination: $target" }
    $content = Get-Content -LiteralPath $source -Raw
    if ([regex]::Matches($content, '(?m)^Production deployment date: [^\r\n]+\r?$').Count -ne 1) {
      throw "Task '$source' must have exactly one production-deployment-date field."
    }
    $moves[$source] = $target
  }
  return $moves
}

function Get-PMTaskIncomingLinks {
  param([string]$RootPath, [string[]]$Targets)
  $targetPaths = @{}
  foreach ($target in $Targets) { $targetPaths[[IO.Path]::GetFullPath($target)] = $true }
  $documents = & git -c core.quotepath=false ls-files --cached --others --exclude-standard -- '*.md'
  if ($LASTEXITCODE -ne 0) { throw 'Unable to list documentation for link checks.' }
  $patterns = @(
    $script:PMInlineLinkPattern,
    '(?m)^\s{0,3}\[[^\]\r\n]+\]:\s*(?:<(?<angle>[^>\r\n]+)>|(?<plain>[^\s]+))'
  )
  foreach ($document in $documents) {
    $source = [IO.Path]::GetFullPath((Join-Path $RootPath $document))
    if ($targetPaths.ContainsKey($source) -or -not (Test-Path -LiteralPath $source -PathType Leaf)) { continue }
    $content = [string](Get-Content -LiteralPath $source -Raw)
    foreach ($pattern in $patterns) {
      foreach ($match in [regex]::Matches($content, $pattern)) {
        $link = if ($match.Groups['angle'].Success) { $match.Groups['angle'].Value } else { $match.Groups['plain'].Value }
        if ($link -match '^[a-zA-Z][a-zA-Z0-9+.-]*:' -or $link.StartsWith('#') -or $link.StartsWith('/')) { continue }
        $path = [uri]::UnescapeDataString(($link -split '[?#]', 2)[0])
        if ([string]::IsNullOrWhiteSpace($path)) { continue }
        $resolved = [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $source) $path))
        if ($targetPaths.ContainsKey($resolved)) {
          [pscustomobject]@{ Source = $source; Target = $resolved }
        }
      }
    }
  }
}

function Move-PMTaskDocuments {
  param([string]$RootPath, [string[]]$Paths, [string]$DestinationFolder, [string]$DeploymentDate)
  $moves = Get-PMTaskMoves -RootPath $RootPath -Paths $Paths -DestinationFolder $DestinationFolder -DeploymentDate $DeploymentDate
  $documents = & git ls-files --cached --others --exclude-standard -- '*.md'
  if ($LASTEXITCODE -ne 0) { throw 'Unable to list documentation for link updates.' }
  $updates = @{}
  foreach ($document in $documents) {
    $source = [IO.Path]::GetFullPath((Join-Path $RootPath $document))
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { continue }
    $original = Get-Content -LiteralPath $source -Raw
    $updated = [regex]::Replace($original, $script:PMInlineLinkPattern, {
      param($match)
      $isWrapped = $match.Groups['angle'].Success
      $link = if ($isWrapped) { $match.Groups['angle'].Value } else { $match.Groups['plain'].Value }
      if ($link -match '^[a-zA-Z][a-zA-Z0-9+.-]*:' -or $link.StartsWith('#') -or $link.StartsWith('/')) { return $match.Value }
      $parts = $link -split '#', 2
      $resolved = [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $source) $parts[0]))
      if (-not $moves.ContainsKey($resolved) -and -not $moves.ContainsKey($source)) { return $match.Value }
      $linkTarget = if ($moves.ContainsKey($resolved)) { $moves[$resolved] } else { $resolved }
      $linkSource = if ($moves.ContainsKey($source)) { $moves[$source] } else { $source }
      $relative = [IO.Path]::GetRelativePath((Split-Path -Parent $linkSource), $linkTarget).Replace('\', '/')
      if ($parts.Count -eq 2) { $relative += "#$($parts[1])" }
      if ($isWrapped) { $relative = "<$relative>" }
      return "]($relative$($match.Groups['title'].Value))"
    })
    if ($moves.ContainsKey($source)) {
      $updated = [regex]::Replace($updated, '(?m)^Production deployment date: [^\r\n]+', "Production deployment date: $DeploymentDate")
    }
    if ($updated -ne $original) { $updates[$source] = $updated }
  }
  foreach ($source in $updates.Keys) {
    [IO.File]::WriteAllText($source, $updates[$source], [Text.UTF8Encoding]::new($false))
  }
  foreach ($source in $moves.Keys) { Move-Item -LiteralPath $source -Destination $moves[$source] }
}
