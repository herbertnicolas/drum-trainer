<#
Sets up the Drum Trainer environment on Windows, with everything on D:\ (task 1.0).

How to run: open PowerShell as administrator, go to the project folder and use
  powershell -ExecutionPolicy Bypass -File scripts\setup-environment.ps1

What it does:
  - Node.js in D:\dev\nodejs (official zip, verified by SHA-256)
  - Git in D:\dev\git, only if you do not have Git yet
  - PostgreSQL in D:\dev\postgresql and data in D:\dev\pgdata, local connections only
  - the app's database user and databases, with the password stored in the project's .env

It does not change PATH or other installations. Safe to run again: it skips what already exists.
#>
#Requires -RunAsAdministrator
[CmdletBinding()]
param(
    [int]$PostgresPort = 5432,
    [string]$NodeVersion = '26.15.1',
    [string]$PostgresVersion = '18'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ProjectDir = Split-Path -Parent $PSScriptRoot
$DevDir = 'D:\dev'
$NodeDir = "$DevDir\nodejs"
$GitDir = "$DevDir\git"
$PostgresDir = "$DevDir\postgresql"
$PostgresDataDir = "$DevDir\pgdata"
$ServiceName = 'drum-trainer-postgresql'
$EnvFile = Join-Path $ProjectDir '.env'

function Write-Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }

function Write-TextFile([string]$Path, [string]$Text) {
    [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding $false))
}

function Read-Password([string]$Prompt) {
    while ($true) {
        $secure = Read-Host $Prompt -AsSecureString
        $password = (New-Object Net.NetworkCredential '', $secure).Password
        if ($password -match '^[A-Za-z0-9_-]{8,}$') { return $password }
        Write-Host 'Use 8 or more characters: unaccented letters, digits, _ or -.' -ForegroundColor Yellow
    }
}

function New-RandomPassword {
    $bytes = New-Object byte[] 24
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    $generator.GetBytes($bytes)
    $generator.Dispose()
    return -join ($bytes | ForEach-Object { $_.ToString('x2') })
}

function Invoke-Sql([string]$Command, [string]$Database = 'postgres') {
    # The command goes through standard input so passwords do not show up in the process list.
    $output = $Command | & "$PostgresDir\bin\psql.exe" -h localhost -p $PostgresPort -U postgres -d $Database -X -q -t -A -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL rejected a command. See the message above.' }
    return ($output | Out-String).Trim()
}

function Wait-Postgres {
    foreach ($i in 1..30) {
        & "$PostgresDir\bin\pg_isready.exe" -h localhost -p $PostgresPort -q
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep -Seconds 1
    }
    throw "PostgreSQL did not respond on port $PostgresPort."
}

if (-not (Test-Path 'D:\')) { throw 'This computer has no D:\ drive.' }
if ($ProjectDir -notlike 'D:\*') {
    throw "The project is in $ProjectDir. Move the folder to D:\projects\drum-trainer and run again."
}

New-Item -ItemType Directory -Force $DevDir, "$DevDir\cache\npm", "$DevDir\cache\electron", "$DevDir\cache\electron-builder", "$DevDir\temp" | Out-Null
$env:TEMP = "$DevDir\temp"
$env:TMP = "$DevDir\temp"

Write-Step 'Node.js'
if (Test-Path "$NodeDir\node.exe") {
    Write-Host "Already in $NodeDir."
} elseif (Test-Path $NodeDir) {
    throw "$NodeDir exists but has no node.exe. Check the folder before continuing."
} else {
    $packageName = "node-v$NodeVersion-win-x64"
    $baseUrl = "https://nodejs.org/dist/v$NodeVersion"
    $zip = "$DevDir\temp\$packageName.zip"
    Invoke-WebRequest "$baseUrl/$packageName.zip" -OutFile $zip -UseBasicParsing
    Invoke-WebRequest "$baseUrl/SHASUMS256.txt" -OutFile "$zip.sha256" -UseBasicParsing
    $line = Get-Content "$zip.sha256" | Where-Object { $_ -match "\s$([regex]::Escape("$packageName.zip"))$" }
    $expectedHash = ("$line" -split '\s+')[0]
    if (-not $expectedHash -or (Get-FileHash $zip -Algorithm SHA256).Hash -ne $expectedHash) {
        throw 'The Node.js file does not match the official SHA-256.'
    }
    Expand-Archive $zip -DestinationPath "$DevDir\temp" -Force
    Move-Item "$DevDir\temp\$packageName" $NodeDir
    Remove-Item $zip, "$zip.sha256"
}

Write-Step 'Git'
if ((Test-Path "$GitDir\cmd\git.exe") -or (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host 'Already installed.'
} else {
    winget install --id Git.Git --exact --source winget --location $GitDir --silent --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw "winget could not install Git (code $LASTEXITCODE)." }
}

Write-Step 'PostgreSQL'
if (Test-Path "$PostgresDir\bin\psql.exe") {
    Write-Host "Already in $PostgresDir."
    if (Test-Path "$PostgresDataDir\postmaster.opts") {
        $adminPassword = Read-Password 'PostgreSQL administrator password (user postgres)'
    } else {
        throw "PostgreSQL is in $PostgresDir, but there is no data in $PostgresDataDir. The previous installation may have failed."
    }
} else {
    if (Get-NetTCPConnection -LocalPort $PostgresPort -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $PostgresPort is already in use, maybe by another PostgreSQL. Run again with -PostgresPort 5433."
    }
    $adminPassword = Read-Password 'Create a password for the PostgreSQL administrator (keep it safe)'
    $optionFile = "$DevDir\temp\postgres-options.txt"
    # Option file instead of arguments: the password stays out of winget's log.
    Write-TextFile $optionFile (@(
        'mode=unattended'
        'unattendedmodeui=minimal'
        "prefix=$PostgresDir"
        "datadir=$PostgresDataDir"
        "serverport=$PostgresPort"
        "servicename=$ServiceName"
        "superpassword=$adminPassword"
        'disable-components=pgAdmin,stackbuilder'
    ) -join "`r`n")
    try {
        winget install --id "PostgreSQL.PostgreSQL.$PostgresVersion" --exact --source winget --accept-package-agreements --accept-source-agreements --override "--optionfile $optionFile"
        if ($LASTEXITCODE -ne 0) { throw "winget could not install PostgreSQL (code $LASTEXITCODE)." }
    } finally {
        Remove-Item $optionFile -Force
    }
    if (-not (Test-Path "$PostgresDir\bin\psql.exe")) { throw "PostgreSQL was not installed in $PostgresDir." }
}

$env:PGPASSWORD = $adminPassword
$env:PGCLIENTENCODING = 'UTF8'
try {
    Wait-Postgres
    # The installer listens on every network interface; keep local connections only.
    if ((Invoke-Sql 'SHOW listen_addresses;') -ne 'localhost') {
        Invoke-Sql "ALTER SYSTEM SET listen_addresses = 'localhost';" | Out-Null
        Restart-Service $ServiceName
        Wait-Postgres
    }

    Write-Step 'App user and databases'
    if (Test-Path $EnvFile) {
        Write-Host "$EnvFile already exists; keeping the user and password."
    } else {
        $appPassword = New-RandomPassword
        $action = 'CREATE'
        if ((Invoke-Sql "SELECT 1 FROM pg_roles WHERE rolname = 'drum_trainer';") -eq '1') { $action = 'ALTER' }
        Invoke-Sql "$action ROLE drum_trainer LOGIN PASSWORD '$appPassword';" | Out-Null
        Write-TextFile $EnvFile (@(
            "DATABASE_URL=postgresql://drum_trainer:$appPassword@localhost:$PostgresPort/drum_trainer"
            "DATABASE_URL_TEST=postgresql://drum_trainer:$appPassword@localhost:$PostgresPort/drum_trainer_test"
        ) -join "`r`n")
    }
    foreach ($database in 'drum_trainer', 'drum_trainer_test') {
        if ((Invoke-Sql "SELECT 1 FROM pg_database WHERE datname = '$database';") -ne '1') {
            Invoke-Sql "CREATE DATABASE $database OWNER drum_trainer ENCODING 'UTF8' TEMPLATE template0;" | Out-Null
        }
    }

    Write-Step 'Verification'
    $listenAddresses = Invoke-Sql 'SHOW listen_addresses;'
    $dataDirectory = Invoke-Sql 'SHOW data_directory;'
    Write-Host "Node.js:    $(& "$NodeDir\node.exe" --version) in $NodeDir"
    Write-Host "PostgreSQL: $(Invoke-Sql 'SHOW server_version;'), data in $dataDirectory, listening on $listenAddresses"
    if ($listenAddresses -ne 'localhost') { throw 'PostgreSQL still accepts outside connections.' }
    if ($dataDirectory -notlike 'D:*') { throw 'The PostgreSQL data did not end up on D:\.' }
} finally {
    Remove-Item Env:PGPASSWORD
}

Write-Host "`nEnvironment ready. Double-click start.cmd to open the app." -ForegroundColor Green
