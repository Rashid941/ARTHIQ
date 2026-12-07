[CmdletBinding()]
param(
    [string]$DeviceSerial,
    [switch]$NoBrowser,
    [switch]$NoAndroidLaunch
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"
$watch = Join-Path $root "development-watch"
$logRoot = Join-Path $env:TEMP "arthiq-dev"
$null = New-Item -ItemType Directory -Path $logRoot -Force

function Test-ListeningPort {
    param([int]$Port)

    return $null -ne (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1)
}

function Test-HttpEndpoint {
    param([string]$Url)

    try {
        $response = Invoke-WebRequest -Uri $Url -TimeoutSec 3 -UseBasicParsing
        return [int]$response.StatusCode -ge 200 -and [int]$response.StatusCode -lt 300
    } catch {
        return $false
    }
}

function Start-ProcessLogged {
    param(
        [string]$Name,
        [string]$FilePath,
        [string[]]$ArgumentList,
        [string]$WorkingDirectory
    )

    $stdout = Join-Path $logRoot "$Name.out.log"
    $stderr = Join-Path $logRoot "$Name.err.log"
    return Start-Process -FilePath $FilePath -ArgumentList $ArgumentList -WorkingDirectory $WorkingDirectory `
        -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru
}

function Ensure-Service {
    param(
        [string]$Name,
        [int]$Port,
        [string]$HealthUrl,
        [string]$FilePath,
        [string[]]$ArgumentList,
        [string]$WorkingDirectory
    )

    if (Test-ListeningPort -Port $Port) {
        if (Test-HttpEndpoint -Url $HealthUrl) {
            Write-Host "${Name}: already running and responding on port $Port."
        } else {
            Write-Warning "${Name}: port $Port is occupied; not starting a duplicate. Health check did not respond."
        }
        return
    }

    if (-not (Test-Path -LiteralPath $FilePath)) {
        Write-Warning "${Name}: executable not found; skipped."
        return
    }

    $process = Start-ProcessLogged -Name $Name -FilePath $FilePath -ArgumentList $ArgumentList -WorkingDirectory $WorkingDirectory
    Write-Host "${Name}: started (pid $($process.Id)); waiting for port $Port."
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Seconds 1
        if ((Test-ListeningPort -Port $Port) -and (Test-HttpEndpoint -Url $HealthUrl)) {
            Write-Host "${Name}: ready on port $Port."
            return
        }
    }
    Write-Warning "${Name}: did not become healthy on port $Port. Check its local logs under $logRoot."
}

Write-Host "ARTHIQ development resume - repository: $root"

$python = Join-Path $backend "venv\Scripts\python.exe"
Ensure-Service -Name "FastAPI" -Port 8000 -HealthUrl "http://127.0.0.1:8000/api/health" `
    -FilePath $python -ArgumentList @("-m", "uvicorn", "app.main:app", "--reload", "--host", "0.0.0.0", "--port", "8000") `
    -WorkingDirectory $backend

$cmd = $env:ComSpec
Ensure-Service -Name "Expo Metro/Web" -Port 8081 -HealthUrl "http://127.0.0.1:8081/status" `
    -FilePath $cmd -ArgumentList @("/d", "/s", "/c", "npm run web -- --port 8081") `
    -WorkingDirectory $frontend

Ensure-Service -Name "PortWatch" -Port 18765 -HealthUrl "http://127.0.0.1:18765/" `
    -FilePath $python -ArgumentList @("server.py") -WorkingDirectory $watch

$adbCandidates = @()
if ($env:ANDROID_SDK_ROOT) { $adbCandidates += (Join-Path $env:ANDROID_SDK_ROOT "platform-tools\adb.exe") }
if ($env:ANDROID_HOME) { $adbCandidates += (Join-Path $env:ANDROID_HOME "platform-tools\adb.exe") }
if ($env:LOCALAPPDATA) { $adbCandidates += (Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe") }
$adbCommand = Get-Command adb.exe -ErrorAction SilentlyContinue
if ($adbCommand) { $adbCandidates += $adbCommand.Source }
$adb = $adbCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if (-not $adb) {
    Write-Warning "ADB was not found. Android launch and reverse mapping checks were skipped."
} else {
    $deviceLines = @(& $adb devices -l)
    if ($DeviceSerial) {
        $deviceLine = $deviceLines | Where-Object { $_ -match ("^" + [regex]::Escape($DeviceSerial) + "\s+device(?:\s|$)") } | Select-Object -First 1
    } else {
        $matches = @($deviceLines | Where-Object { $_ -match "^\S+\s+device\s+.*model:SM_E156B(?:\s|$)" })
        if ($matches.Count -eq 1) {
            $deviceLine = $matches[0]
            $DeviceSerial = ($deviceLine -split "\s+")[0]
        } elseif ($matches.Count -gt 1) {
            Write-Warning "Multiple SM_E156B devices are connected; pass -DeviceSerial to select one."
            $deviceLine = $null
        } else {
            $deviceLine = $null
        }
    }

    if (-not $deviceLine) {
        Write-Warning "Samsung SM_E156B is not connected as an ADB device; Android launch was skipped."
    } else {
        Write-Host "Android device connected: $DeviceSerial (SM_E156B)."
        $mappingOutput = @(& $adb -s $DeviceSerial reverse --list)
        foreach ($port in @(8000, 8081)) {
            $mappingPattern = "tcp:$port\s+tcp:$port(?:\s|$)"
            if (($mappingOutput -join "`n") -match $mappingPattern) {
                Write-Host "ADB reverse tcp:$port is already configured."
            } else {
                & $adb -s $DeviceSerial reverse "tcp:$port" "tcp:$port" | Out-Null
                if ($LASTEXITCODE -eq 0) {
                    Write-Host "ADB reverse tcp:$port restored."
                } else {
                    Write-Warning "Could not restore ADB reverse tcp:$port."
                }
            }
        }

        $packagePath = @(& $adb -s $DeviceSerial shell pm path "com.arthiq.app")
        if ($packagePath -match "package:") {
            $focused = @(& $adb -s $DeviceSerial shell dumpsys activity activities) |
                Select-String "mResumedActivity|topResumedActivity" | Select-Object -First 1
            if (-not $NoAndroidLaunch -and (-not $focused -or $focused.Line -notmatch "com\.arthiq\.app")) {
                & $adb -s $DeviceSerial shell monkey -p "com.arthiq.app" 1 | Out-Null
            }
            if ($NoAndroidLaunch -and (-not $focused -or $focused.Line -notmatch "com\.arthiq\.app")) {
                Write-Host "Android launch skipped by -NoAndroidLaunch."
            } else {
                Start-Sleep -Seconds 2
                $focused = @(& $adb -s $DeviceSerial shell dumpsys activity activities) |
                    Select-String "mResumedActivity|topResumedActivity" | Select-Object -First 1
            }
            if ($focused -and $focused.Line -match "com\.arthiq\.app") {
                Write-Host "ARTHIQ is open on the Android device."
            } elseif (-not $NoAndroidLaunch) {
                Write-Warning "ARTHIQ launch was requested, but the foreground activity could not be confirmed."
            }
        } else {
            Write-Warning "ARTHIQ package com.arthiq.app is not installed; no build or install was attempted."
        }
    }
}

$previewUrl = "http://localhost:8081/login"
if (Test-HttpEndpoint -Url $previewUrl) {
    Write-Host "Browser preview is ready: $previewUrl"
    Write-Host "Responsive preview target: 393 x 851 CSS px, DPR 2.75, touch emulation enabled."
    if (-not $NoBrowser) {
        Start-Process -FilePath $previewUrl | Out-Null
        Write-Host "Opened the ARTHIQ browser preview."
    } else {
        Write-Host "Browser opening was skipped by -NoBrowser."
    }
} else {
    Write-Warning "Browser preview is not responding at $previewUrl."
}

Write-Host "Stitch MCP is managed by the active editor session; this script does not restart or alter it."
