#Requires -Version 7.0
[CmdletBinding()]
param(
    [string]$UvPath = 'uv',
    [string]$NodePath = 'node',
    [string]$SurrealPath = 'surreal',
    [string]$PythonPath,
    [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA 'StudyBuddyNative\11.28-data'),
    [switch]$Install
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root 'frontend'
$children = [System.Collections.Generic.List[System.Diagnostics.Process]]::new()

function Resolve-Executable([string]$Name) {
    $command = Get-Command -Name $Name -CommandType Application -ErrorAction SilentlyContinue
    if (-not $command) { throw "Cannot find $Name. See study-buddy/README.md for Windows prerequisites." }
    return $command.Source
}

function Start-ServiceProcess {
    param([string]$Name, [string]$Executable, [string[]]$Arguments, [string]$Directory)

    # Start-Process joins its argument list. Quote Windows paths and other arguments containing spaces.
    $commandLine = ($Arguments | ForEach-Object { '"' + $_ + '"' }) -join ' '
    $process = Start-Process -FilePath $Executable -ArgumentList $commandLine -WorkingDirectory $Directory `
        -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDirectory "$Name.out.log") `
        -RedirectStandardError (Join-Path $logDirectory "$Name.err.log")
    $children.Add($process)
    Write-Host "Started $Name (PID $($process.Id))."
    return $process
}

function Wait-Http([string]$Url, [Diagnostics.Process]$Process, [int]$Seconds) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        if ($Process.HasExited) { throw "Process $($Process.Id) exited with code $($Process.ExitCode) before $Url was ready. See $logDirectory." }
        try {
            $response = Invoke-WebRequest -Uri $Url -TimeoutSec 3 -NoProxy -SkipHttpErrorCheck
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300) { return }
        } catch {
            if ($_.Exception -isnot [System.Net.Http.HttpRequestException] -and
                $_.Exception -isnot [System.OperationCanceledException] -and
                $_.Exception -isnot [System.TimeoutException]) { throw }
        }
        Start-Sleep -Milliseconds 400
    } while ($timer.Elapsed.TotalSeconds -lt $Seconds)
    throw "Timed out waiting for $Url. See $logDirectory."
}

$uv = Resolve-Executable $UvPath
$node = Resolve-Executable $NodePath
$surreal = Resolve-Executable $SurrealPath
if ($PythonPath) { $env:UV_PYTHON = Resolve-Executable $PythonPath }
$nodeDirectory = Split-Path -Parent $node
$env:PATH = $nodeDirectory + [IO.Path]::PathSeparator + $env:PATH

foreach ($port in 8000, 5055, 8502) {
    $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
    try { $probe.Start() }
    catch [Net.Sockets.SocketException] { throw "Required loopback port $port is already in use." }
    finally { $probe.Stop() }
}

$nativeData = [IO.Directory]::CreateDirectory($DataDirectory).FullName
$runtimeEnv = Join-Path $nativeData 'open-notebook.env'
$logDirectory = [IO.Directory]::CreateDirectory((Join-Path $nativeData 'logs')).FullName
if (-not (Test-Path -LiteralPath $runtimeEnv)) {
    $encryptionKey = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $settings = @(
        "OPEN_NOTEBOOK_ENCRYPTION_KEY=$encryptionKey"
        'SURREAL_URL=ws://127.0.0.1:8000/rpc'
        'SURREAL_USER=root'
        'SURREAL_PASSWORD=root'
        'SURREAL_PASS=root'
        'SURREAL_NAMESPACE=open_notebook'
        'SURREAL_DATABASE=open_notebook'
        'API_HOST=127.0.0.1'
        'API_PORT=5055'
        'API_RELOAD=false'
    )
    [IO.File]::WriteAllLines($runtimeEnv, $settings, [Text.UTF8Encoding]::new($false))
}

Push-Location -LiteralPath $root
try {
    # uv checks the lock and repairs an interrupted install; an existing python.exe alone is insufficient.
    & $uv sync --locked --no-dev
    if ($LASTEXITCODE -ne 0) { throw 'Installing the Python dependencies failed.' }

    $next = Join-Path $frontend 'node_modules\next\dist\bin\next'
    $installStamp = Join-Path $frontend 'node_modules\.study-buddy-install'
    $lockHash = (Get-FileHash -LiteralPath (Join-Path $frontend 'package-lock.json')).Hash
    $nodeVersion = & $node --version
    if ($LASTEXITCODE -ne 0) { throw 'Node.js could not start.' }
    $expectedStamp = "$lockHash $nodeVersion"
    $actualStamp = if (Test-Path -LiteralPath $installStamp) { [IO.File]::ReadAllText($installStamp) }
    if ($Install -or $actualStamp -ne $expectedStamp -or -not (Test-Path -LiteralPath $next)) {
        $npm = Resolve-Executable 'npm.cmd'
        Push-Location -LiteralPath $frontend
        try {
            & $npm ci --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw 'Installing the frontend dependencies failed.' }
            [IO.File]::WriteAllText($installStamp, $expectedStamp)
        } finally { Pop-Location }
    }

    $dbPath = (Join-Path $nativeData 'surrealdb').Replace('\', '/')
    $db = Start-ServiceProcess 'SurrealDB' $surreal @('start', '--user', 'root', '--pass', 'root', '--bind', '127.0.0.1:8000', "rocksdb:$dbPath") $root
    Wait-Http 'http://127.0.0.1:8000/health' $db 45

    $env:PYTHONPATH = $root
    # Forward slashes keep uv from treating backslashes in the env-file path as escapes.
    $runOptions = @('run', '--no-sync', '--env-file', $runtimeEnv.Replace('\', '/'))
    $api = Start-ServiceProcess 'API' $uv ($runOptions + @('python', 'run_api.py')) $root
    Wait-Http 'http://127.0.0.1:5055/health' $api 90

    $worker = Start-ServiceProcess 'worker' $uv ($runOptions + @('python', '-m', 'surreal_commands.cli.worker', '--import-modules', 'commands')) $root
    $env:INTERNAL_API_URL = 'http://127.0.0.1:5055'
    $site = Start-ServiceProcess 'website' $node @($next, 'dev', '--hostname', '127.0.0.1', '--port', '8502') $frontend
    Wait-Http 'http://127.0.0.1:8502/' $site 180
    if ($worker.HasExited) { throw "The background worker exited with code $($worker.ExitCode)." }

    Write-Host 'Open Notebook: http://127.0.0.1:8502/'
    Write-Host 'API docs: http://127.0.0.1:5055/docs'
    Write-Host "Service logs: $logDirectory"
    Write-Host 'Press Ctrl+C to stop the services started by this script.'
    while ($true) {
        Start-Sleep -Seconds 2
        foreach ($process in $children) {
            if ($process.HasExited) { throw "Process $($process.Id) exited with code $($process.ExitCode)." }
        }
    }
} finally {
    for ($index = $children.Count - 1; $index -ge 0; $index--) {
        $process = $children[$index]
        try {
            if (-not $process.HasExited) {
                $process.Kill($true)
                [void]$process.WaitForExit(5000)
            }
        } catch [InvalidOperationException] {
            # The process exited while the launcher was stopping it.
        } finally {
            $process.Dispose()
        }
    }
    Pop-Location
}
