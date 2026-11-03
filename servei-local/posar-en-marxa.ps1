# Instal·la (o actualitza) el servei local de GPU per a Clio en aquest PC.
#
#   powershell -ExecutionPolicy Bypass -File servei-local\posar-en-marxa.ps1 [-Arrel A:\ClioServeiIA]
#
# - Crea l'entorn de Python a <Arrel>\venv (PyTorch CUDA 12.6 + WhisperX).
# - Copia el codi a <Arrel>\app (el servei no depèn del repositori ni d'OneDrive).
# - Crea <Arrel>\servei.env amb una clau aleatòria si no n'hi ha.
# - Registra la tasca programada "Clio Servei IA" (arrenca en iniciar la sessió i es reinicia si cau).
# Torna'l a executar després de canviar el codi: només copia i reinicia.

param([string]$Arrel = "A:\ClioServeiIA")

$ErrorActionPreference = "Stop"
$codi = $PSScriptRoot
$venv = Join-Path $Arrel "venv"
$py = Join-Path $venv "Scripts\python.exe"
$app = Join-Path $Arrel "app"
$envFile = Join-Path $Arrel "servei.env"
New-Item -ItemType Directory -Force $Arrel, $app, (Join-Path $Arrel "dades") | Out-Null
$env:PIP_CACHE_DIR = Join-Path $Arrel "pip-cache"

if (-not (Test-Path $py)) {
    Write-Host "Creant l'entorn de Python a $venv"
    py -3.12 -m venv $venv
    & $py -m pip install --upgrade pip
}
& $py -c "import torch, sys; sys.exit(0 if torch.cuda.is_available() else 1)" 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Instal·lant PyTorch amb CUDA"
    & $py -m pip install torch==2.8.0 torchaudio==2.8.0 torchvision==0.23.0 --index-url https://download.pytorch.org/whl/cu126
}
& $py -m pip install -r (Join-Path $codi "requirements.txt")

Copy-Item (Join-Path $codi "server.py"), (Join-Path $codi "transcriu.py") $app -Force

if (-not (Test-Path $envFile)) {
    $bytes = New-Object byte[] 48
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $clau = [Convert]::ToBase64String($bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
    (Get-Content (Join-Path $codi "servei.env.example") -Encoding UTF8) `
        -replace "^SERVEI_API_KEY=.*", "SERVEI_API_KEY=$clau" `
        -replace "^SERVEI_DATA_DIR=.*", "SERVEI_DATA_DIR=$(Join-Path $Arrel 'dades')" `
        -replace "^HF_HOME=.*", "HF_HOME=$(Join-Path $Arrel 'models\hf')" `
        -replace "^TORCH_HOME=.*", "TORCH_HOME=$(Join-Path $Arrel 'models\torch')" |
        Set-Content $envFile -Encoding UTF8
    Write-Host "Creat $envFile amb una clau nova (SERVEI_API_KEY)."
}

$nom = "Clio Servei IA"
$accio = New-ScheduledTaskAction -Execute (Join-Path $venv "Scripts\pythonw.exe") -Argument "`"$(Join-Path $app 'server.py')`"" -WorkingDirectory $app
$disparador = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$opcions = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Stop-ScheduledTask -TaskName $nom -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $nom -Action $accio -Trigger $disparador -Settings $opcions -Force | Out-Null
Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object { $_.CommandLine -like "*$app*server.py*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-ScheduledTask -TaskName $nom
Write-Host "Servei en marxa (tasca programada '$nom'). Registre: $(Join-Path $Arrel 'dades\servei.log')"
