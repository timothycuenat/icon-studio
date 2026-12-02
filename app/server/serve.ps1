param(
  [Parameter(Mandatory = $true)][string]$Root,
  [Parameter(Mandatory = $true)][string]$Library,
  [string]$Export = "",
  [int]$Port = 4173
)

$ErrorActionPreference = "Stop"
$Root = [IO.Path]::GetFullPath($Root)
$Library = [IO.Path]::GetFullPath($Library)
New-Item -ItemType Directory -Force -Path (Split-Path $Library) | Out-Null
if ([string]::IsNullOrWhiteSpace($Export)) { $Export = Join-Path (Split-Path (Split-Path (Split-Path $Library))) "output" }
$Export = [IO.Path]::GetFullPath($Export)

function Get-Mime([string]$path) {
  switch ([IO.Path]::GetExtension($path).ToLowerInvariant()) {
    ".html" { "text/html; charset=utf-8" }
    ".js" { "text/javascript; charset=utf-8" }
    ".css" { "text/css; charset=utf-8" }
    ".svg" { "image/svg+xml" }
    ".png" { "image/png" }
    ".json" { "application/json; charset=utf-8" }
    ".webp" { "image/webp" }
    ".jpg" { "image/jpeg" }
    ".jpeg" { "image/jpeg" }
    ".woff" { "font/woff" }
    ".woff2" { "font/woff2" }
    ".map" { "application/json" }
    ".ico" { "image/x-icon" }
    default { "application/octet-stream" }
  }
}

function Send-Bytes($res, [int]$code, [byte[]]$bytes, [string]$contentType) {
  $res.StatusCode = $code
  $res.ContentType = $contentType
  $res.ContentLength64 = $bytes.Length
  $res.Headers["Cache-Control"] = "no-cache"
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
  $res.OutputStream.Close()
}

function Send-Text($res, [int]$code, [string]$text, [string]$contentType) {
  Send-Bytes $res $code ([Text.Encoding]::UTF8.GetBytes($text)) $contentType
}

function Get-ExportedPngs {
  if (-not (Test-Path -LiteralPath $Export)) { return @() }
  $out = @()
  foreach ($dir in Get-ChildItem -LiteralPath $Export -Directory) {
    if ($dir.Name -notmatch '^[a-z0-9][a-z0-9-]*$') { continue }
    # un dossier verrouille (supprime mais encore ouvert ailleurs) est ignore
    foreach ($f in @(Get-ChildItem -LiteralPath $dir.FullName -File -Filter "*.png" -ErrorAction SilentlyContinue)) {
      if ($f.Name -match '^[a-z0-9][a-z0-9-]*\.png$') { $out += "$($dir.Name)/$($f.Name)" }
    }
  }
  return $out
}

function Read-Body($req) {
  $len = [int]$req.ContentLength64
  if ($len -le 0) { return "" }
  $buf = New-Object byte[] $len
  $read = 0
  while ($read -lt $len) {
    $n = $req.InputStream.Read($buf, $read, $len - $read)
    if ($n -le 0) { break }
    $read += $n
  }
  return [Text.Encoding]::UTF8.GetString($buf, 0, $read)
}

$listener = New-Object System.Net.HttpListener
$chosen = $null
foreach ($candidate in $Port..($Port + 10)) {
  $tryListener = New-Object System.Net.HttpListener
  $tryListener.Prefixes.Add("http://127.0.0.1:$candidate/")
  try {
    $tryListener.Start()
    $listener = $tryListener
    $chosen = $candidate
    break
  } catch {
    $tryListener.Close()
  }
}
if (-not $chosen) { throw "Aucun port libre a partir de $Port" }

Write-Host "Icon Studio : http://127.0.0.1:$chosen/"
Write-Host "Banque : $Library"
Write-Host "Export : $Export"
Write-Host "Ferme cette fenetre pour quitter."
Start-Process "http://127.0.0.1:$chosen/"

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response
    try {
      $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
      if ($path -eq "/api/export" -and $req.HttpMethod -eq "GET") {
        $json = @{ files = @(Get-ExportedPngs) } | ConvertTo-Json -Compress
        Send-Text $res 200 $json "application/json; charset=utf-8"
        continue
      }
      if ($path -eq "/api/export" -and $req.HttpMethod -eq "POST") {
        $parsed = (Read-Body $req) | ConvertFrom-Json
        $keep = @{}
        foreach ($k in @($parsed.keep)) { if ($k) { $keep[[string]$k] = $true } }
        foreach ($file in @($parsed.files)) {
          if (-not $file) { continue }
          $parts = $file.path -split "/"
          if ($parts.Count -ne 2 -or $parts[0] -notmatch '^[a-z0-9][a-z0-9-]*$' -or $parts[1] -notmatch '^[a-z0-9][a-z0-9-]*\.png$') { throw "path" }
          $folder = Join-Path $Export $parts[0]
          New-Item -ItemType Directory -Force -Path $folder | Out-Null
          try {
            [IO.File]::WriteAllBytes((Join-Path $folder $parts[1]), [Convert]::FromBase64String($file.data))
          } catch {
            throw "$($file.path) est verrouille par un autre programme (explorateur, apercu...). Ferme-le puis clique Enregistrer."
          }
        }
        foreach ($rel in @(Get-ExportedPngs)) {
          if (-not $keep.ContainsKey($rel)) { Remove-Item -LiteralPath (Join-Path $Export $rel) -Force }
        }
        if (Test-Path -LiteralPath $Export) {
          foreach ($d in Get-ChildItem -LiteralPath $Export -Directory) {
            try {
              if (@(Get-ChildItem -LiteralPath $d.FullName -Force).Count -eq 0) { Remove-Item -LiteralPath $d.FullName -Force }
            } catch {}
          }
        }
        $json = @{ ok = $true; folder = $Export } | ConvertTo-Json -Compress
        Send-Text $res 200 $json "application/json; charset=utf-8"
        continue
      }
      if ($path -eq "/api/library") {
        if ($req.HttpMethod -eq "GET") {
          if (Test-Path -LiteralPath $Library) {
            Send-Bytes $res 200 ([IO.File]::ReadAllBytes($Library)) "application/json; charset=utf-8"
          } else {
            Send-Text $res 200 '{"version":1,"buttons":[]}' "application/json; charset=utf-8"
          }
        } elseif ($req.HttpMethod -eq "PUT") {
          $raw = Read-Body $req
          $parsed = $raw | ConvertFrom-Json
          if ($parsed.version -ne 1) { throw "version" }
          if (Test-Path -LiteralPath $Library) { Copy-Item -LiteralPath $Library -Destination "$Library.bak" -Force }
          $utf8 = New-Object System.Text.UTF8Encoding $false
          [IO.File]::WriteAllText($Library, $raw, $utf8)
          Send-Text $res 200 '{"ok":true}' "application/json; charset=utf-8"
        } else {
          Send-Text $res 405 "method" "text/plain; charset=utf-8"
        }
        continue
      }

      $rel = $path.TrimStart("/")
      if ([string]::IsNullOrWhiteSpace($rel)) { $rel = "index.html" }
      $rel = $rel -replace "/", [IO.Path]::DirectorySeparatorChar
      $full = [IO.Path]::GetFullPath((Join-Path $Root $rel))
      $rootFull = [IO.Path]::GetFullPath($Root)
      if (-not $rootFull.EndsWith([IO.Path]::DirectorySeparatorChar)) {
        $rootFull = $rootFull + [IO.Path]::DirectorySeparatorChar
      }
      if (-not $full.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
        Send-Text $res 403 "forbidden" "text/plain; charset=utf-8"
        continue
      }
      if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
        Send-Text $res 404 "not found" "text/plain; charset=utf-8"
        continue
      }
      Send-Bytes $res 200 ([IO.File]::ReadAllBytes($full)) (Get-Mime $full)
    } catch {
      Write-Host "Erreur : $($_.Exception.Message)"
      try { Send-Text $res 500 "$($_.Exception.Message)" "text/plain; charset=utf-8" } catch {}
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
