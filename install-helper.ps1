param([string] $DownloaderPath)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
$ffmpeg = (Get-Command ffmpeg.exe -ErrorAction SilentlyContinue).Source
if (-not $node -or -not $ffmpeg) { throw 'Install Node.js 22+ and FFmpeg and add them to PATH, then retry.' }
if ([int](& $node -p "process.versions.node.split('.')[0]") -lt 22) { throw 'Node.js 22+ is required.' }

$install = Join-Path $env:LOCALAPPDATA 'Smart Downloader'
New-Item -ItemType Directory -Path $install -Force | Out-Null
if ($DownloaderPath) {
    $ytDlp = (Get-Command (Resolve-Path -LiteralPath $DownloaderPath).Path -CommandType Application).Source
    & $ytDlp --version
    if ($LASTEXITCODE -ne 0) { throw 'The supplied yt-dlp executable did not run.' }
} else {
    $ytDlp = Join-Path $install 'yt-dlp.exe'
    $release = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
    $asset = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'yt-dlp_arm64.exe' } elseif ([Environment]::Is64BitOperatingSystem) { 'yt-dlp.exe' } else { 'yt-dlp_x86.exe' }

    Write-Host 'Downloading and verifying yt-dlp from its official GitHub release...'
    $checksums = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 30 -Uri "$release/SHA2-256SUMS").Content
    if ($checksums -is [byte[]]) { $checksums = [Text.Encoding]::UTF8.GetString($checksums) }
    $match = [regex]::Match($checksums, "(?m)^([a-fA-F0-9]{64})\s+\*?$([regex]::Escape($asset))\r?$")
    if (-not $match.Success) { throw "The release does not publish a checksum for $asset." }
    $staged = Join-Path $install ('yt-dlp-' + [guid]::NewGuid() + '.tmp')
    try {
        & curl.exe --fail --silent --show-error --location --connect-timeout 30 --max-time 1200 --output $staged "$release/$asset"
        if ($LASTEXITCODE -ne 0) { throw 'Could not download yt-dlp from GitHub.' }
        if ((Get-FileHash -LiteralPath $staged -Algorithm SHA256).Hash -ne $match.Groups[1].Value) {
            throw 'The downloaded yt-dlp file did not match its published SHA-256 checksum.'
        }
        Move-Item -LiteralPath $staged -Destination $ytDlp -Force
    } finally {
        if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged }
    }
}

$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'extension/manifest.json') -Raw | ConvertFrom-Json
$sha = [Security.Cryptography.SHA256]::Create()
try { $digest = $sha.ComputeHash([Convert]::FromBase64String($manifest.key)) } finally { $sha.Dispose() }
$alphabet = 'abcdefghijklmnop'
$extensionId = -join ($digest[0..15] | ForEach-Object { $alphabet[$_ -shr 4]; $alphabet[$_ -band 15] })

$folders = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders'
$downloads = $folders.'{374DE290-123F-4565-9164-39C4925E467B}'
if (-not $downloads) { $downloads = Join-Path $env:USERPROFILE 'Downloads' }
$output = Join-Path ([Environment]::ExpandEnvironmentVariables($downloads)) 'Smart Downloader'

# Only the local installer supplies executable paths. Store them in UTF-8 JSON to preserve Unicode.
foreach ($source in @('host.cjs', 'formats.cjs')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "helper/$source") -Destination $install -Force
}
$launcher = Join-Path $install 'launch.cmd'
$settings = Join-Path $install 'settings.json'
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText($settings, (@($ytDlp, $ffmpeg, $output) | ConvertTo-Json), $utf8)
$nodeForBatch = $node.Replace('%', '%%')
$launcherText = @"
@echo off
setlocal DisableDelayedExpansion
"$nodeForBatch" "%~dp0host.cjs" "%~dp0settings.json"
"@
[IO.File]::WriteAllText($launcher, $launcherText, [Text.Encoding]::Default)

$name = 'com.smart_downloader.host'
$hostManifest = Join-Path $install "$name.json"
$json = @{ name = $name; description = 'Smart Downloader Windows helper'; path = $launcher; type = 'stdio'; allowed_origins = @("chrome-extension://$extensionId/") } | ConvertTo-Json
[IO.File]::WriteAllText($hostManifest, $json, $utf8)
$registryKey = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name"
New-Item -Path $registryKey -Force | Out-Null
Set-Item -LiteralPath $registryKey -Value $hostManifest

Write-Host "Helper ready. Extension ID $extensionId"
Write-Host "Videos are saved in $output"
