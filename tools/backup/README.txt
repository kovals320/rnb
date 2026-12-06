Rose&Bloom backup (Windows)

Install (once):
1. Extract this folder to a permanent place, e.g. C:\RoseBloomBackup  (NOT inside OneDrive)
2. Right-click install.ps1 -> "Run with PowerShell"
   It registers a daily task at 21:30 (runs later if the PC was off) and makes a first backup.

External disk:
Create a folder named RoseBloom-Backup at the root of the disk (e.g. E:\RoseBloom-Backup).
Whenever the disk is connected during a backup, everything is copied to it.
To copy right now: Task Scheduler -> "RoseBloom Backup" -> Run, or run rnb-backup.ps1.

Where:
%OneDrive%\RoseBloom-Backup\data\    rnb-YYYY-MM-DD_HHMM.json  (all tables; last 60 + first of each month)
%OneDrive%\RoseBloom-Backup\photos\  job photos
%OneDrive%\RoseBloom-Backup\backup.log

rnb-backup.config.json contains the backup key - it can read all app data. Do not share it.
