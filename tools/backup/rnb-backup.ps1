# Rose&Bloom - nightly backup to OneDrive + external disk.
# Saves all app data (JSON) and photos to "%OneDrive%\RoseBloom-Backup".
# If a drive with a "RoseBloom-Backup" folder at its root is connected, everything is copied there too.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfg = Get-Content (Join-Path $here 'rnb-backup.config.json') -Raw | ConvertFrom-Json
$oneDrive = if ($env:OneDrive) { $env:OneDrive } else { $env:OneDriveConsumer }
if (-not $oneDrive) { throw 'OneDrive folder not found' }
$root = Join-Path $oneDrive 'RoseBloom-Backup'
$dataDir = Join-Path $root 'data'
$photoDir = Join-Path $root 'photos'
$log = Join-Path $root 'backup.log'
New-Item -ItemType Directory -Force -Path $dataDir, $photoDir | Out-Null

function Log($m) { $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m"; Write-Host $line; Add-Content -Path $log -Value $line -Encoding UTF8 }

try {
  # 1. Data
  $stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
  $file = Join-Path $dataDir "rnb-$stamp.json"
  $tmp = "$file.part"
  Invoke-WebRequest -UseBasicParsing -Uri $cfg.url -Headers @{ 'x-rnb-backup' = $cfg.secret } -OutFile $tmp -TimeoutSec 300
  $json = Get-Content $tmp -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($json.error -or -not $json.tables) { throw "server error: $($json.error)" }
  Move-Item $tmp $file -Force
  $c = $json.counts
  Log "data OK: $($c.rnb_assignments) jobs, $($c.rnb_clients) clients, $($c.rnb_profiles) people -> $(Split-Path $file -Leaf)"

  # 2. Photos (only new ones are downloaded; photos never change)
  $new = 0; $fail = 0
  foreach ($p in $json.photos) {
    if (-not $p.url) { $fail++; continue }
    $dest = Join-Path $photoDir ($p.path -replace '/', '\')
    if (Test-Path $dest) { continue }
    New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
    try { Invoke-WebRequest -UseBasicParsing -Uri $p.url -OutFile $dest -TimeoutSec 120; $new++ } catch { $fail++; Remove-Item $dest -ErrorAction SilentlyContinue }
  }
  Log "photos: $($json.photos.Count) total, $new new, $fail failed"

  # 3. Retention: keep the last 60 daily files + the first file of every month forever
  $files = Get-ChildItem $dataDir -Filter 'rnb-*.json' | Sort-Object Name -Descending
  $monthly = $files | Group-Object { $_.Name.Substring(4, 7) } | ForEach-Object { ($_.Group | Sort-Object Name)[0].FullName }
  $files | Select-Object -Skip 60 | Where-Object { $monthly -notcontains $_.FullName } | Remove-Item

  # 4. External disk
  $ext = Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Root -and (Test-Path (Join-Path $_.Root 'RoseBloom-Backup')) -and ($_.Root -ne ([IO.Path]::GetPathRoot($root))) } | Select-Object -First 1
  if ($ext) {
    $target = Join-Path $ext.Root 'RoseBloom-Backup'
    robocopy $root $target /E /XO /R:1 /W:2 /NP /NFL /NDL /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { Log "external disk $($ext.Root): COPY FAILED (robocopy $LASTEXITCODE)" } else { Log "external disk $($ext.Root): copied" }
  } else { Log 'external disk: not connected (skipped)' }
  exit 0
} catch {
  Log "BACKUP FAILED: $($_.Exception.Message)"
  if (Test-Path "$file.part") { Remove-Item "$file.part" -ErrorAction SilentlyContinue }
  exit 1
}
