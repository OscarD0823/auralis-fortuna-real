[CmdletBinding()]
param(
    [string]$DestinationPath = "",
    [switch]$CheckOnly,
    [switch]$SkipLaunch
)

$ErrorActionPreference = "Stop"
$Repository = "OscarD0823/auralis-fortuna-real"
$ExpectedRemote = "https://github.com/OscarD0823/auralis-fortuna-real.git"
$LatestManifestUrl = "https://github.com/OscarD0823/auralis-fortuna-real/releases/latest/download/latest-v2.json"
$ProgramFolderName = "1 Programa"
$InstallerFolderName = "2 Instaladores"
$LauncherFolderName = "3 Ejecutar"

function Write-Step {
    param([string]$Message)
    Write-Host "`n  $Message" -ForegroundColor Cyan
}

function Get-RemoteJson {
    param([Parameter(Mandatory = $true)][string]$Uri)
    $response = Invoke-WebRequest -UseBasicParsing -Uri $Uri -TimeoutSec 30
    $text = if ($response.Content -is [byte[]]) {
        [Text.Encoding]::UTF8.GetString($response.Content)
    } else {
        [string]$response.Content
    }
    return $text.TrimStart([char]0xFEFF) | ConvertFrom-Json
}

function Refresh-Path {
    $paths = @(
        "$env:LOCALAPPDATA\Microsoft\WinGet\Links",
        "$env:ProgramFiles\Git\cmd",
        "$env:LOCALAPPDATA\Programs\Git\cmd",
        "$env:ProgramFiles\nodejs",
        "$env:USERPROFILE\.cargo\bin"
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
    foreach ($path in $paths) {
        if (($env:Path -split ';') -notcontains $path) { $env:Path = "$path;$env:Path" }
    }
}

function Select-Destination {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = "Elige la carpeta donde se descargara Fortuna Real"
    $dialog.ShowNewFolderButton = $true
    if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return $null }
    return Join-Path $dialog.SelectedPath "Fortuna Real"
}

try {
    if ($env:OS -ne "Windows_NT") { throw "Este iniciador esta preparado para Windows." }
    try { $Host.UI.RawUI.WindowTitle = "Fortuna Real - Descarga desde GitHub" } catch {}
    Refresh-Path

    if ($CheckOnly) {
        if ($Repository -ne "OscarD0823/auralis-fortuna-real" -or $ExpectedRemote -notmatch '^https://github\.com/OscarD0823/auralis-fortuna-real\.git$') {
            throw "La direccion fija del proyecto no es valida."
        }
        if (@($ProgramFolderName, $InstallerFolderName, $LauncherFolderName) -join "|" -ne "1 Programa|2 Instaladores|3 Ejecutar") {
            throw "La estructura numerada de carpetas no es valida."
        }
        Write-Host "Iniciador validado: $Repository"
        exit 0
    }

    Write-Host ""
    Write-Host "  ========================================" -ForegroundColor DarkYellow
    Write-Host "       INSTALAR FORTUNA REAL DESDE GITHUB" -ForegroundColor Yellow
    Write-Host "  ========================================" -ForegroundColor DarkYellow
    Write-Host "  Descarga publica: no solicita cuenta ni contrasena de GitHub." -ForegroundColor Gray

    if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) {
        if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
            throw "Faltan Git y winget. Actualiza 'Instalador de aplicaciones' desde Microsoft Store e intentalo nuevamente."
        }
        Write-Step "Instalando Git para preparar la copia del proyecto..."
        & winget.exe install --id Git.Git --exact --source winget --scope user --silent --accept-package-agreements --accept-source-agreements
        if ($LASTEXITCODE -ne 0) { throw "No fue posible instalar Git (codigo $LASTEXITCODE)." }
        Refresh-Path
    }

    & git.exe lfs version *> $null
    if ($LASTEXITCODE -ne 0) {
        throw "La instalación de Git no incluye Git LFS. Actualiza Git for Windows y vuelve a intentarlo."
    }
    & git.exe lfs install --skip-repo
    if ($LASTEXITCODE -ne 0) { throw "No se pudo preparar Git LFS para descargar la voz neuronal." }

    if (-not $DestinationPath) { $DestinationPath = Select-Destination }
    if (-not $DestinationPath) {
        Write-Host "`n  Operacion cancelada. No se descargo ningun archivo." -ForegroundColor Yellow
        exit 0
    }
    $DestinationPath = [IO.Path]::GetFullPath($DestinationPath)
    $destinationParent = Split-Path -Parent $DestinationPath
    New-Item -ItemType Directory -Force -Path $destinationParent | Out-Null
    $programPath = Join-Path $DestinationPath $ProgramFolderName
    $installerPath = Join-Path $DestinationPath $InstallerFolderName
    $launcherPath = Join-Path $DestinationPath $LauncherFolderName

    $gitDirectory = Join-Path $DestinationPath ".git"
    if (Test-Path -LiteralPath $gitDirectory) {
        $remote = (& git.exe -C $DestinationPath remote get-url origin).Trim()
        if ($LASTEXITCODE -ne 0 -or $remote.TrimEnd('/').ToLowerInvariant() -ne $ExpectedRemote.TrimEnd('/').ToLowerInvariant()) {
            throw "La carpeta contiene otro repositorio. Elige una ubicacion diferente."
        }
        if (& git.exe -C $DestinationPath status --porcelain) {
            throw "La copia existente tiene cambios sin guardar. Se conservaron intactos; elige otra carpeta."
        }
        Write-Step "Actualizando la copia existente desde la rama main..."
        & git.exe -C $DestinationPath pull --ff-only origin main
        if ($LASTEXITCODE -ne 0) { throw "No se pudo actualizar la copia existente." }
    }
    elseif (Test-Path -LiteralPath $DestinationPath) {
        if ((Get-ChildItem -LiteralPath $DestinationPath -Force | Select-Object -First 1)) {
            throw "La carpeta de destino no esta vacia. No se sobrescribio ningun archivo."
        }
        Write-Step "Descargando el proyecto publico desde GitHub..."
        & git.exe clone --branch main --single-branch --depth 1 -- $ExpectedRemote $DestinationPath
        if ($LASTEXITCODE -ne 0) { throw "No se pudo descargar Fortuna Real." }
    }
    else {
        Write-Step "Descargando el proyecto publico desde GitHub..."
        & git.exe clone --branch main --single-branch --depth 1 -- $ExpectedRemote $DestinationPath
        if ($LASTEXITCODE -ne 0) { throw "No se pudo descargar Fortuna Real." }
    }

    Write-Step "Descargando el modelo completo de voz neuronal..."
    & git.exe -C $DestinationPath lfs pull
    if ($LASTEXITCODE -ne 0) { throw "Git LFS no pudo descargar el modelo de voz." }
    $voiceModelPath = Join-Path $programPath "src-tauri\resources\tts\vits-piper-es_AR-daniela-high\es_AR-daniela-high.onnx"
    if (-not (Test-Path -LiteralPath $voiceModelPath) -or (Get-Item -LiteralPath $voiceModelPath).Length -lt 100MB) {
        throw "La descarga terminó sin el modelo completo de voz neuronal."
    }

    $sourceLauncher = Join-Path $programPath "iniciar-fortuna.ps1"
    if (-not (Test-Path -LiteralPath $sourceLauncher)) { throw "La descarga termino incompleta: falta el iniciador del proyecto." }

    New-Item -ItemType Directory -Force -Path $installerPath, $launcherPath | Out-Null
    Write-Step "Descargando el instalador normal de la ultima version..."
    $latest = Get-RemoteJson -Uri $LatestManifestUrl
    $installerUrl = [string]$latest.platforms."windows-x86_64".url
    if (-not $installerUrl) { throw "El manifiesto de Windows no contiene el instalador para x64." }
    $installerUri = [Uri]$installerUrl
    if ($installerUri.Scheme -ne "https" -or $installerUri.Host -notin @("github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com")) {
        throw "GitHub devolvio una direccion de instalador no permitida."
    }
    $installerName = [Uri]::UnescapeDataString((Split-Path -Leaf $installerUri.AbsolutePath))
    if ($installerName -notmatch '^Fortuna-Real-\d+\.\d+\.\d+-Instalador\.exe$') {
        throw "El nombre del instalador publicado no es valido."
    }
    $downloadedInstaller = Join-Path $installerPath $installerName
    $partialInstaller = "$downloadedInstaller.partial"
    if (-not (Test-Path -LiteralPath $downloadedInstaller) -or (Get-Item -LiteralPath $downloadedInstaller).Length -lt 1MB) {
        Invoke-WebRequest -UseBasicParsing -Uri $installerUri.AbsoluteUri -OutFile $partialInstaller -TimeoutSec 600
        if (-not (Test-Path -LiteralPath $partialInstaller) -or (Get-Item -LiteralPath $partialInstaller).Length -lt 1MB) {
            throw "La descarga del instalador quedo incompleta."
        }
        Move-Item -LiteralPath $partialInstaller -Destination $downloadedInstaller -Force
    }
    Get-ChildItem -LiteralPath $installerPath -File -Filter "Fortuna-Real-*-Instalador.exe" |
        Where-Object { $_.Name -ne $installerName } |
        Remove-Item -Force

    foreach ($requiredLauncher in @("Ejecutar Fortuna Real.cmd", "Instalar Fortuna Real.cmd")) {
        if (-not (Test-Path -LiteralPath (Join-Path $launcherPath $requiredLauncher))) {
            throw "La descarga termino incompleta: falta $requiredLauncher en 3 Ejecutar."
        }
    }

    Write-Step "Instalando los componentes de Windows que necesita el proyecto..."
    & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File $sourceLauncher -InstallOnly
    if ($LASTEXITCODE -ne 0) { throw "No se pudieron instalar todos los componentes de desarrollo." }

    Set-Location -LiteralPath $programPath
    Write-Step "Instalando exactamente las dependencias declaradas por el proyecto..."
    & npm.cmd ci --prefer-offline --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm no pudo instalar las dependencias del proyecto." }

    Write-Host "`n  Fortuna Real quedo preparado en:" -ForegroundColor Green
    Write-Host "  $DestinationPath" -ForegroundColor White
    Write-Host "  1 Programa / 2 Instaladores / 3 Ejecutar" -ForegroundColor Gray
    if (-not $SkipLaunch) {
        Write-Step "Abriendo Fortuna Real..."
        & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File $sourceLauncher
        if ($LASTEXITCODE -ne 0) { throw "El proyecto se instalo, pero no pudo abrirse." }
    }
}
catch {
    Write-Host "`n  No se pudo completar la instalacion:" -ForegroundColor Red
    Write-Host "  $($_.Exception.Message)" -ForegroundColor Red
    if ($_.InvocationInfo.ScriptLineNumber) {
        Write-Host "  Linea: $($_.InvocationInfo.ScriptLineNumber)" -ForegroundColor DarkGray
    }
    exit 1
}
