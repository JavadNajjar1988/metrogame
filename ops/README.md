# MetroGame operations

Production runs on the existing Docker host with PostgreSQL 16, the metro_app role,
the private metro-pg-net network, Nginx, Certbot, Python cryptography and systemd.
The application image is separate from this deployment tooling.

## Installation and reports

Keep /opt/metro-ops root-only. Copy the scripts and public receiver.pem and
receiver.htpasswd from the initialized Windows receiver. Run bash install.
Never copy the Windows recovery.dpapi or database credentials into Git.
Use systemctl list-timers 'metro-*' and journalctl -u metro-monitor -u metro-backup
-u metro-restore-check. Nginx logs are /var/log/nginx/metrogame-{access,error}.log.
Container logs are capped at four 10 MB files. Monitor thresholds are 95% CPU,
92% RAM, 88% disk, three server errors in five minutes, eight hours since backup,
48 hours since a successful drill and 36 hours remaining on a certificate.

## Recovery

Server dumps are under /var/backups/metrogame/auto, with a restricted plaintext
window of seven days and encrypted copies for 30 days. Older manual dumps are
outside this policy. Scheduled backups run at 00:10, 06:10, 12:10 and 18:10 UTC.
The daily 03:35 UTC drill restores the newest dump into a fresh database and
checks the schema, forced row isolation, triggers and a rolled-back write.
Source drift after a snapshot is reported but is expected during active use.
The received and sample drills require exact equality with the source.

Windows task MetroGame-Encrypted-Backup runs client.py --task at sign-in and
every five minutes in the logged-in user session. Files are in
%LOCALAPPDATA%/MetroGameBackup. Only the newest available copy is fetched
after an outage. Preserve that Windows user profile and recovery.dpapi.
The private key is bound to the profile. A copy of the encrypted files alone
cannot be restored. Keep the receiver folder outside source control.
For a recovery drill, pipe client.py recover binary stdout through a binary-safe
SSH channel to /opt/metro-ops/restore-check received on the database host.
Do not pass the binary dump through Windows PowerShell text pipelines.
For disaster recovery provision the metro_app role and a compatible PostgreSQL
server, restore into a NEW database with pg_restore --exit-on-error -1, verify
row counts and isolation, point the protected environment file at the new
database and release a compatible app image. Retain the prior database.
No test or timer overwrites metro_live.

## Deployment

Run /opt/metro-ops/release metro-pg:TAG with a tested, backward-compatible image.
The optional second argument drill forces rollback after the proxy switch.
The previous container remains stopped. Sessions are held in memory so users
may need to log in again. Schema rollback is separate. The domain job waits for
the apex metrogamenet.ir A record to resolve solely to 45.11.186.123 with no AAAA,
then requests a certificate and switches to HTTPS. The host renewal timer
saba-certbot-renew.timer renews all configured certificates and reloads Nginx.
