# Starts phpMyAdmin (local MySQL browser) on http://127.0.0.1:8080
# Uses a dedicated php.ini so your global PHP config is untouched.
$php = "C:\Program Files\php-8.5.3\php.exe"
$pma = Join-Path $PSScriptRoot "phpmyadmin"
$ini = Join-Path $pma "php-pma.ini"

if (-not (Test-Path $php)) { Write-Host "PHP not found at $php"; exit 1 }
if (-not (Test-Path $ini)) { Write-Host "php-pma.ini not found"; exit 1 }

if (Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue) {
  Write-Host "phpMyAdmin already running: http://127.0.0.1:8080"
} else {
  Start-Process -FilePath $php -ArgumentList '-c', "`"$ini`"", '-S', '127.0.0.1:8080', '-t', "`"$pma`"" -WindowStyle Hidden
  Start-Sleep -Seconds 3
  Write-Host "phpMyAdmin started: http://127.0.0.1:8080"
}
Write-Host "Login -> database 'pusms' (user 'pusms')"
