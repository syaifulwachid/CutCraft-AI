# Downloads and extracts FFmpeg & FFprobe (Windows Essentials with Intel QSV & libx264)
# into src-tauri/bin/ so CutCraft AI runs 100% offline and plug-and-play.

$binDir = Join-Path $PSScriptRoot "..\src-tauri\bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null

$zipPath = Join-Path $env:TEMP "ffmpeg-essentials.zip"
$extractDir = Join-Path $env:TEMP "ffmpeg-extract"

Write-Host "Downloading FFmpeg essentials for Windows..." -ForegroundColor Cyan
curl.exe -L --fail --progress-bar -o $zipPath "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
if ($LASTEXITCODE -ne 0) { Write-Error "FFmpeg download failed."; exit 1 }

if (Test-Path $extractDir) { Remove-Item -Recurse -Force $extractDir }
Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

$ffmpegExe = Get-ChildItem -Path $extractDir -Recurse -Filter "ffmpeg.exe" | Select-Object -First 1
$ffprobeExe = Get-ChildItem -Path $extractDir -Recurse -Filter "ffprobe.exe" | Select-Object -First 1

Copy-Item $ffmpegExe.FullName (Join-Path $binDir "ffmpeg.exe") -Force
Copy-Item $ffprobeExe.FullName (Join-Path $binDir "ffprobe.exe") -Force

Remove-Item -Force $zipPath -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $extractDir -ErrorAction SilentlyContinue

Write-Host "FFmpeg & FFprobe bundled successfully in $binDir" -ForegroundColor Green
