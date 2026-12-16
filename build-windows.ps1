# Run this from inside the bgaway project folder in PowerShell.
# It downloads the four ONNX models (if missing) and builds the Windows installer.

$ErrorActionPreference = "Stop"

rustup target add wasm32-unknown-unknown
if ($LASTEXITCODE -ne 0) { throw "Could not install the Rust WebAssembly target." }
if (-not (Get-Command trunk -ErrorAction SilentlyContinue)) {
    cargo install trunk --version 0.22.2 --locked
    if ($LASTEXITCODE -ne 0) { throw "Could not install Trunk." }
}

$modelDir = "models"
New-Item -ItemType Directory -Force -Path $modelDir | Out-Null

$models = @(
    @{ File = "u2netp.onnx"; Url = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx" },
    @{ File = "isnet-general-use.onnx"; Url = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx" },
    @{ File = "model.onnx"; Url = "https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model.onnx" },
    @{ File = "model_fp16.onnx"; Url = "https://huggingface.co/onnx-community/BiRefNet-ONNX/resolve/main/onnx/model_fp16.onnx" }
)

foreach ($m in $models) {
    $target = Join-Path $modelDir $m.File
    if (-not (Test-Path $target)) {
        Write-Host "Downloading $($m.File)..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $m.Url -OutFile $target
        Write-Host "Saved $($m.File)." -ForegroundColor Green
    } else {
        Write-Host "$($m.File) already present, skipping." -ForegroundColor Green
    }
}

Write-Host "Installing frontend dependencies..." -ForegroundColor Cyan
npm install

Write-Host "Building bgaway installer..." -ForegroundColor Cyan
npm run tauri build

Write-Host ""
Write-Host "Done. Installers are located under:" -ForegroundColor Green
Write-Host "  src-tauri\target\release\bundle\msi\"
Write-Host "  src-tauri\target\release\bundle\nsis\"
