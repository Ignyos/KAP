#Requires -Version 7.0

function Get-WhatsNewReview {
  param([Parameter(Mandatory = $true)][string]$Path)

  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    return [pscustomobject]@{ Text = $null; Notices = $null; Warnings = @("Notice file is missing: $Path") }
  }

  Get-WhatsNewTextReview -Text (Get-Content -LiteralPath $Path -Raw)
}

function Get-WhatsNewTextReview {
  param([Parameter(Mandatory = $true)][AllowEmptyString()][string]$Text)

  $warnings = [System.Collections.Generic.List[string]]::new()
  try {
    $document = [System.Text.Json.JsonDocument]::Parse($Text)
  }
  catch {
    $warnings.Add("Notice JSON cannot be parsed: $($_.Exception.Message)")
    return [pscustomobject]@{ Text = $Text; Notices = $null; Warnings = @($warnings) }
  }
  try {
    if ($document.RootElement.ValueKind -ne [System.Text.Json.JsonValueKind]::Array) {
      $warnings.Add('Notice JSON must be an array.')
      return [pscustomobject]@{ Text = $Text; Notices = $null; Warnings = @($warnings) }
    }

    $notices = [System.Collections.Generic.List[object]]::new()
    foreach ($element in $document.RootElement.EnumerateArray()) {
      if ($element.ValueKind -ne [System.Text.Json.JsonValueKind]::Object) {
        $notices.Add($null)
        continue
      }
      $notice = @{}
      foreach ($property in @('id', 'type', 'title', 'message')) {
        $value = [System.Text.Json.JsonElement]::new()
        if ($element.TryGetProperty($property, [ref]$value)) {
          $notice[$property] = if ($value.ValueKind -eq [System.Text.Json.JsonValueKind]::String) {
            $value.GetString()
          }
          else {
            $value.ValueKind
          }
        }
      }
      $notices.Add($notice)
    }
  }
  finally {
    $document.Dispose()
  }

  $ids = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  foreach ($notice in $notices) {
    if ($notice -isnot [System.Collections.IDictionary]) {
      $warnings.Add('Every notice must be an object.')
      continue
    }
    $id = $notice['id']
    $date = [DateTime]::MinValue
    if ($id -isnot [string] -or $id -notmatch '^\d{14}$' -or
        -not [DateTime]::TryParseExact($id, 'yyyyMMddHHmmss', [Globalization.CultureInfo]::InvariantCulture,
          [Globalization.DateTimeStyles]::None, [ref]$date)) {
      $warnings.Add("Invalid notice ID: $id")
    }
    elseif (-not $ids.Add($id)) {
      $warnings.Add("Duplicate notice ID: $id")
    }
    elseif ($date -gt [DateTime]::UtcNow) {
      $warnings.Add("Notice ID $id is future-dated; dismissing it can suppress earlier IDs.")
    }
    if ($notice['type'] -isnot [string] -or $notice['type'] -cne 'new-feature') {
      $warnings.Add("Unsupported notice type: $($notice['type'])")
    }
    foreach ($field in @('title', 'message')) {
      if ($notice[$field] -isnot [string] -or [string]::IsNullOrWhiteSpace($notice[$field])) {
        $warnings.Add("Notice $id has an invalid $field.")
      }
    }
  }
  [pscustomobject]@{ Text = $Text; Notices = @($notices); Warnings = @($warnings) }
}

function Show-WhatsNewReview {
  param([Parameter(Mandatory = $true)][object]$Review)

  if ($null -eq $Review.Text) {
    Write-Host 'No notice file is available for review.'
  }
  else {
    Write-Host 'Current notice file:'
    Write-Host $Review.Text
  }
  foreach ($warning in $Review.Warnings) { Write-Warning $warning }
}
