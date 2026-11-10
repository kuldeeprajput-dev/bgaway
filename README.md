# bgaway

Local, offline desktop studio for AI-powered background removal. Runs completely on your machine with no accounts, no cloud uploads, and full original-resolution exports.

## Features

- **Single & Batch Processing**: Drag and drop images, pick multiple files, or scan entire folders recursively (`PNG`, `JPG`, `WebP`, `BMP`, `TIFF`, `GIF`).
- **Four Built-in AI Model Profiles** + **Custom ONNX Support**:
  - **Fast (`u2netp.onnx`)**: 320x320 U2-Net profile for quick previews.
  - **Balanced (`isnet-general-use.onnx`)**: 1024x1024 IS-Net profile for everyday photos.
  - **Best (`model.onnx`)**: 1024x1024 BiRefNet Lite profile for fine details like hair.
  - **Best+ (`model_fp16.onnx`)**: 1024x1024 BiRefNet FP16 profile for maximum quality.
  - **Custom Models**: Import any compatible `.onnx` segmentation model in **Settings > Custom models**.
- **GPU Acceleration**: Supports DirectML (Windows), CoreML (macOS), and experimental WebGPU (Linux) with automatic CPU fallback.
- **Compositing & Refinements**:
  - Transparent, solid color (color wheel + eyedropper), two-color gradient, custom image, or blurred original photo backgrounds.
  - Edge softness, shrink/grow edge position, color defringe, drop shadow, sticker outline, brightness/contrast/saturation, flip/rotate, size presets, subject positioning, and auto-crop.
  - Interactive touch-up brush (restore/erase with undo/redo), before/after compare slider, synchronized zoom & pan, and clipboard copy/paste.
- **Custom Themes**: Built-in themes plus a theme editor with `.cmtheme` import/export.

## Connecting the AI Models

Model binaries (`.onnx`) are excluded from source control because of their file size. Place the four ONNX files in a `models/` folder at the project root:

| Profile | Local Filename | Source URL |
| --- | --- | --- |
| Fast | `models/u2netp.onnx` | `https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx` |
| Balanced | `models/isnet-general-use.onnx` | `https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx` |
| Best | `models/model.onnx` | `https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model.onnx` |
| Best+ | `models/model_fp16.onnx` | `https://huggingface.co/onnx-community/BiRefNet-ONNX/resolve/main/onnx/model_fp16.onnx` |

### Quick Download (Linux / macOS)

```bash
mkdir -p models
curl -L -o models/u2netp.onnx "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx"
curl -L -o models/isnet-general-use.onnx "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx"
curl -L -o models/model.onnx "https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model.onnx"
curl -L -o models/model_fp16.onnx "https://huggingface.co/onnx-community/BiRefNet-ONNX/resolve/main/onnx/model_fp16.onnx"
```

You can also add any custom `.onnx` model directly inside the app via **Settings > Custom models** without rebuilding.

## Development & Build

Prerequisites: Node.js (LTS), Rust toolchain, and platform Tauri prerequisites (WebView2 + C++ Build Tools on Windows; `libwebkit2gtk` dev packages on Linux).

```bash
npm install
npm run tauri dev
```

To build a production bundle (requires the `.onnx` files in `models/`):

```bash
npm run tauri build
```

## Optional Remote Releases & Updates

To connect **Settings > Updates** or on-demand model downloads to your own GitHub repository:
1. Set `UPDATE_REPO` in `src-tauri/src/lib.rs` to `Some("your-username/your-repo")`.
2. Set `RELEASE_DOWNLOAD_BASE` in `src-tauri/src/model_store.rs` to `Some("https://github.com/your-username/your-repo/releases/download")`.

## Diagnostics

bgaway writes startup and memory/performance logs to `%TEMP%/clearmatte-perf.log` (Windows) or `/tmp/clearmatte-perf.log` (Linux/macOS).

## License

MIT — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
