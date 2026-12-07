function Move-PMTaskDocuments {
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
  $documents = & git ls-files --cached --others --exclude-standard -- '*.md'
  if ($LASTEXITCODE -ne 0) { throw 'Unable to list documentation for link updates.' }
  $updates = @{}
  foreach ($document in $documents) {
    $source = [IO.Path]::GetFullPath((Join-Path $RootPath $document))
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { continue }
    $original = Get-Content -LiteralPath $source -Raw
    $updated = [regex]::Replace($original, '\]\((?:<(?<angle>[^>\r\n]+)>|(?<plain>[^\s)]+))(?<title>\s+"[^"\r\n]*")?\)', {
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
