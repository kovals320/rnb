# Registers the nightly Rose&Bloom backup task (21:30, runs later if the computer was off) and runs it once now.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$script = Join-Path $here 'rnb-backup.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Daily -At '21:30'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName 'RoseBloom Backup' -Action $action -Trigger $trigger -Settings $settings -Description 'Rose&Bloom nightly backup to OneDrive + external disk' -Force | Out-Null
Write-Host 'Scheduled task "RoseBloom Backup" registered (daily 21:30). Running first backup now...' -ForegroundColor Green
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script
Write-Host ''
Write-Host "Done. Backup folder: $env:OneDrive\RoseBloom-Backup" -ForegroundColor Green
Read-Host 'Press Enter to close'
