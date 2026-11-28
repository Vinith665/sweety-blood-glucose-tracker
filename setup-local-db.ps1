$ErrorActionPreference = "Stop"

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Run this script from an elevated PowerShell window."
}

$projectRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $projectRoot ".env"
if (Test-Path $envPath) {
  throw "A .env file already exists. Move it aside before running this setup."
}

$dataPath = "C:\Program Files\PostgreSQL\16\data"
$hbaPath = Join-Path $dataPath "pg_hba.conf"
$pgCtl = "C:\Program Files\PostgreSQL\16\bin\pg_ctl.exe"
$psql = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
foreach ($requiredPath in @($hbaPath, $pgCtl, $psql)) {
  if (!(Test-Path $requiredPath)) {
    throw "Required PostgreSQL file not found: $requiredPath"
  }
}

$appPassword = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
$jwtSecret = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
$originalHba = [System.IO.File]::ReadAllBytes($hbaPath)
$originalHbaText = [System.IO.File]::ReadAllText($hbaPath)
$sqlPath = Join-Path $env:TEMP ("sweety-db-" + [guid]::NewGuid().ToString("N") + ".sql")
$temporaryAuthEnabled = $false

try {
  # Temporarily allow only local postgres-admin access while creating the app role.
  [System.IO.File]::WriteAllText(
    $hbaPath,
    "host all postgres 127.0.0.1/32 trust`r`n" + $originalHbaText,
    [System.Text.Encoding]::ASCII
  )
  $temporaryAuthEnabled = $true
  & $pgCtl reload -D $dataPath
  if ($LASTEXITCODE -ne 0) { throw "Could not reload PostgreSQL authentication rules." }
  Start-Sleep -Seconds 2

  $sqlText = @"
SELECT format('CREATE ROLE sweety LOGIN') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sweety') \gexec
ALTER ROLE sweety WITH PASSWORD '$appPassword';
SELECT 'CREATE DATABASE sweety OWNER sweety' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'sweety') \gexec
ALTER DATABASE sweety OWNER TO sweety;
"@
  [System.IO.File]::WriteAllText($sqlPath, $sqlText, [System.Text.Encoding]::ASCII)
  & $psql -h 127.0.0.1 -U postgres -d postgres -w -v ON_ERROR_STOP=1 -f $sqlPath
  if ($LASTEXITCODE -ne 0) { throw "Could not create the Sweety database role and database." }
} finally {
  if ($temporaryAuthEnabled) {
    [System.IO.File]::WriteAllBytes($hbaPath, $originalHba)
    & $pgCtl reload -D $dataPath
    if ($LASTEXITCODE -ne 0) {
      throw "PostgreSQL authentication could not be restored. Check pg_hba.conf immediately."
    }
  }
  if (Test-Path $sqlPath) { Remove-Item -LiteralPath $sqlPath -Force }
}

$envText = "DATABASE_URL=postgres://sweety:$appPassword@127.0.0.1:5432/sweety`r`nJWT_SECRET=$jwtSecret`r`nPORT=4000`r`n"
[System.IO.File]::WriteAllText($envPath, $envText, [System.Text.Encoding]::ASCII)

Push-Location $projectRoot
try {
  & npm.cmd run db:init
  if ($LASTEXITCODE -ne 0) { throw "Sweety tables could not be initialized." }
} finally {
  Pop-Location
}

Write-Output "Sweety database, app role, environment file, and tables are ready."
