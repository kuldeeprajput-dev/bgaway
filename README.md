<h1 align="center">
  <img src="src-tauri/icons/128x128.png" width="82" height="82" alt=""><br>
  bgaway
</h1>

<p align="center">
  <strong>Offline Background Remover and Cutout Editor</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-2-168492?logo=tauri&amp;logoColor=white" alt="Tauri 2">
  <img src="https://img.shields.io/badge/Rust-1.99.1-A64725?logo=rust&amp;logoColor=white" alt="Rust 1.99.1">
  <img src="https://img.shields.io/badge/Dioxus-Rust_UI-253C6E" alt="Dioxus Rust UI">
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-087B95?logo=tailwindcss&amp;logoColor=white" alt="Tailwind CSS 4">
  <br>
  <img src="https://img.shields.io/badge/ONNX_Runtime-Local_Inference-685598" alt="ONNX Runtime for local inference">
  <img src="https://img.shields.io/badge/Next.js-16-323842?logo=nextdotjs&amp;logoColor=white" alt="Next.js 16 powers the website">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-A64725" alt="MIT license"></a>
</p>

## System Overview

bgaway is an offline desktop app for removing and replacing photo backgrounds on Windows, macOS, and Linux. It processes images on your computer, so your photos stay on your device. Work on a single photo or a whole folder, compare the original and cutout side by side, and touch up the edges before exporting at full resolution.

![Generated preview of the bgaway desktop editor showing a fox photo and its cutout side by side](.github/assets/hero.png)

## Download

[![Download bgaway for Windows x64, macOS on Apple Silicon, or Linux x86-64](.github/assets/download-platforms.png)][latest-release]

## Background removal models

### Fast · U²-Net-P

For quick previews and subjects with clean outlines.\
320 × 320 input · [Model details][u2net-project] · [Download `u2netp.onnx`][fast]

### Balanced · IS-Net General Use

For everyday product and object photos.\
1024 × 1024 input · [Model details][isnet-project] · [Download `isnet-general-use.onnx`][balanced]

### Best · BiRefNet Lite

For fine edges such as hair and fur.\
1024 × 1024 input · [Model details][birefnet-lite-model] · [Download `model.onnx`][best]

### Best+ · BiRefNet Full (FP16)

For detailed cutouts when you have more time to process the image.\
1024 × 1024 input · [Model details][birefnet-full-model] · [Download `model_fp16.onnx`][best-plus]

bgaway applies each model’s mask to the original image for full-resolution export.

You can also import a compatible ONNX model in **Settings → Custom models**.

## Editing and export

1. **Remove backgrounds.** Open a single photo or process a whole folder in one batch.
2. **Refine the cutout.** Clean up the edges, bring back details with **Restore**, or remove unwanted areas with **Erase**.
3. **Choose a background.** Keep it transparent or replace it with a solid color, gradient, or your own image.
4. **Export at full resolution.** Save individual PNG, JPEG, or WebP files, or bundle a batch into one ZIP.

## Build from source

1. Install Node.js 24, Rust 1.99.1, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.
2. Install the WebAssembly target with `rustup target add wasm32-unknown-unknown` and Trunk with `cargo install trunk --version 0.22.2 --locked`.
3. Save the four ONNX files from the [model list](#background-removal-models) in `models/` at the repository root.
4. Run `npm ci` from the repository root to install dependencies.

**Run the desktop app locally**

```sh
npm run tauri dev
```

**Build an installer**

```sh
npm run tauri build
```

On Windows, run [`build-windows.ps1`](build-windows.ps1) in PowerShell to download missing models, install dependencies, and build the installer. The website source lives in [`landing/`](landing/README.md).

---

## License

bgaway is available under the [MIT License](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for bundled components.

---

## Support & Feedback

If you find bgaway helpful, consider giving it a ⭐ star on [GitHub](https://github.com/kuldeeprajput-dev/bgaway).

[latest-release]: https://github.com/kuldeeprajput-dev/bgaway/releases/latest
[u2net-project]: https://github.com/xuebinqin/U-2-Net
[isnet-project]: https://github.com/xuebinqin/DIS
[birefnet-lite-model]: https://huggingface.co/ZhengPeng7/BiRefNet_lite
[birefnet-full-model]: https://huggingface.co/onnx-community/BiRefNet-ONNX
[fast]: https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx
[balanced]: https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx
[best]: https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model.onnx
[best-plus]: https://huggingface.co/onnx-community/BiRefNet-ONNX/resolve/main/onnx/model_fp16.onnx
