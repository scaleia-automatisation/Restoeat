# Installeur du Print Bridge Restoeat (Windows 10/11).
# Utilisation : clic droit > « Exécuter avec PowerShell », dans le dossier qui contient pont.mjs.
# Ce script ne demande aucun droit administrateur et n'enregistre aucun mot de passe.
$ErrorActionPreference = "Stop"

Write-Host "Installation du Print Bridge Restoeat" -ForegroundColor Cyan

# 1. Node.js 22 ou plus récent est nécessaire.
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host "Node.js n'est pas installé. Téléchargez la version LTS sur https://nodejs.org puis relancez ce script." -ForegroundColor Red
  exit 1
}
$version = [int]((& node -p "process.versions.node.split('.')[0]") | Out-String).Trim()
if ($version -lt 22) {
  Write-Host "Node.js $version est trop ancien : installez la version 22 ou plus récente." -ForegroundColor Red
  exit 1
}

# 2. Copie du programme.
$source = Join-Path $PSScriptRoot "pont.mjs"
if (-not (Test-Path $source)) { $source = Join-Path $PSScriptRoot "..\dist\pont.mjs" }
if (-not (Test-Path $source)) {
  Write-Host "pont.mjs introuvable à côté de ce script." -ForegroundColor Red
  exit 1
}
$dossier = Join-Path $env:LOCALAPPDATA "Restoeat\PrintBridge"
New-Item -ItemType Directory -Force -Path $dossier | Out-Null
Copy-Item $source (Join-Path $dossier "pont.mjs") -Force

# 3. Appairage avec le code affiché dans Restoeat > Imprimantes > Print Bridge.
$serveur = Read-Host "Adresse de Restoeat (Entrée pour https://app.restoeat.com)"
if ([string]::IsNullOrWhiteSpace($serveur)) { $serveur = "https://app.restoeat.com" }
$code = Read-Host "Code d'appairage (8 caractères)"
& node (Join-Path $dossier "pont.mjs") appairer $code --serveur $serveur
if ($LASTEXITCODE -ne 0) {
  Write-Host "Appairage refusé. Créez un nouveau code dans Restoeat et relancez le script." -ForegroundColor Red
  exit 1
}

# 4. Démarrage automatique à l'ouverture de session (fenêtre réduite).
$lanceur = Join-Path $dossier "demarrer.cmd"
Set-Content -Path $lanceur -Encoding ASCII -Value @"
@echo off
title Print Bridge Restoeat
cd /d "$dossier"
:boucle
node pont.mjs
timeout /t 10 /nobreak >nul
goto boucle
"@
$demarrage = [Environment]::GetFolderPath("Startup")
$raccourci = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $demarrage "Print Bridge Restoeat.lnk"))
$raccourci.TargetPath = $lanceur
$raccourci.WorkingDirectory = $dossier
$raccourci.WindowStyle = 7
$raccourci.Save()

Start-Process -FilePath $lanceur -WindowStyle Minimized
Write-Host "Print Bridge installé et démarré. Il se relancera à chaque ouverture de session." -ForegroundColor Green
Write-Host "Dans Restoeat, page Imprimantes, il doit apparaître « Connecté », puis faites « Imprimer un test »."
