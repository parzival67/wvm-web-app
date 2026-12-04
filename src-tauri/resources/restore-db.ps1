param(
    [Parameter(Mandatory = $true)][string]$DbHost,
    [Parameter(Mandatory = $true)][string]$DbPort,
    [Parameter(Mandatory = $true)][string]$DbName,
    [Parameter(Mandatory = $true)][string]$DbUser,
    [Parameter(Mandatory = $true)][string]$DbPassword,
    [Parameter(Mandatory = $true)][string]$DumpPath,
    [Parameter(Mandatory = $true)][string]$PgToolsDir,
    [string]$LogPath = ""
)

$ErrorActionPreference = "Stop"

function Write-Log {
    param([string]$Message)
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"
    Write-Output $line
    if ($LogPath) {
        Add-Content -Path $LogPath -Value $line -Encoding UTF8
    }
}

try {
    if (!(Test-Path $DumpPath)) {
        Write-Log "ERROR: Database dump file not found at $DumpPath"
        exit 1
    }

    $psql = Join-Path $PgToolsDir "psql.exe"
    $pgRestore = Join-Path $PgToolsDir "pg_restore.exe"
    if (!(Test-Path $psql) -or !(Test-Path $pgRestore)) {
        $psql = "psql"
        $pgRestore = "pg_restore"
    }

    $env:PGPASSWORD = $DbPassword
    $env:PGCONNECT_TIMEOUT = "8"

    Write-Log "Testing connection to PostgreSQL at ${DbHost}:${DbPort} as ${DbUser}..."
    $existsQuery = "SELECT 1 FROM pg_database WHERE datname = '$($DbName.Replace("'", "''"))';"
    $dbExists = & $psql -h $DbHost -p $DbPort -U $DbUser -d postgres -tAc $existsQuery 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Log "ERROR: Could not connect to PostgreSQL: $dbExists"
        exit 2
    }

    if (($dbExists | Out-String).Trim() -ne "1") {
        $safeDbIdent = '"' + $DbName.Replace('"', '""') + '"'
        Write-Log "Database '$DbName' does not exist. Creating it..."
        $createOut = & $psql -h $DbHost -p $DbPort -U $DbUser -d postgres -c "CREATE DATABASE $safeDbIdent;" 2>&1
        if ($LASTEXITCODE -ne 0) {
            Write-Log "ERROR: Failed to create database '$DbName': $createOut"
            exit 3
        }
        Write-Log "Database '$DbName' created successfully."
    } else {
        Write-Log "Database '$DbName' already exists. Restoring into it..."
    }

    Write-Log "Restoring dump '$DumpPath' into '$DbName'..."
    $restoreOut = & $pgRestore -h $DbHost -p $DbPort -U $DbUser -d $DbName --no-owner --no-privileges --clean --if-exists $DumpPath 2>&1
    $restoreExit = $LASTEXITCODE
    foreach ($line in $restoreOut) {
        if ($line) { Write-Log "$line" }
    }

    # pg_restore with --clean --if-exists exits 0 on clean restore; non-fatal warnings may exit 1 if objects didn't exist yet
    if ($restoreExit -gt 1) {
        Write-Log "ERROR: pg_restore failed with exit code $restoreExit."
        exit $restoreExit
    }

    Write-Log "Verifying restored tables in '$DbName'..."
    $verifyOut = & $psql -h $DbHost -p $DbPort -U $DbUser -d $DbName -tAc "SELECT (SELECT count(*) FROM machine), (SELECT count(*) FROM checkpoint);" 2>&1
    Write-Log "Restored counts (machines|checkpoints): $($verifyOut | Out-String)"
    Write-Log "Database restore completed successfully."
    exit 0
} catch {
    Write-Log "EXCEPTION: $($_.Exception.Message)"
    exit 99
} finally {
    $env:PGPASSWORD = $null
}
