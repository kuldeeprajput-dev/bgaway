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
  <img src="https://img.shields.io/badge/React-19-187D9A?logo=react&amp;logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript 5">
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-087B95?logo=tailwindcss&amp;logoColor=white" alt="Tailwind CSS 4">
  <br>
  <img src="https://img.shields.io/badge/ONNX_Runtime-Local_Inference-685598" alt="ONNX Runtime for local inference">
  <img src="https://img.shields.io/badge/Next.js-16-323842?logo=nextdotjs&amp;logoColor=white" alt="Next.js 16 powers the website">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2F7950" alt="MIT license"></a>
</p>

## System Overview

bgaway runs on Windows, macOS, and Linux. The editor shows the original and cutout side by side while you work, and you can export at full resolution.

![The bgaway editor showing the original photo on the left and the transparent cutout on the right](.github/assets/hero.png)

## Download

| Windows | macOS | Linux |
| :---: | :---: | :---: |
| x64 · 732 MB | Apple Silicon · 752 MB | x86-64 · .deb 757 MB · AppImage 830 MB |
| [![Find the Windows .exe on the latest release](https://img.shields.io/badge/Latest-.exe-275374?style=for-the-badge)][latest-release] | [![Find the macOS .dmg on the latest release](https://img.shields.io/badge/Latest-.dmg-374153?style=for-the-badge)][latest-release] | [![Find the Linux .deb on the latest release](https://img.shields.io/badge/Linux-.deb-3B556B?style=for-the-badge)][latest-release] [![Find the Linux AppImage on the latest release](https://img.shields.io/badge/Linux-AppImage-4D5C6D?style=for-the-badge)][latest-release] |

Choose your installer under **Assets** on the [latest GitHub release][latest-release]. Sizes shown are for v1.0.0. [Current installer sizes](https://bgaway.vercel.app/download)

The installers include all four models. Windows and Linux need a CPU with AVX2. Mark the AppImage as executable before opening it.

## Background removal models

The input size is what the model processes. bgaway applies the mask to the original image for full-resolution export.

| Profile | Model | Input | When to use it | ONNX file |
| --- | --- | --- | --- | --- |
| **Fast** | [U²-Net-P][u2net-project] | 320 × 320 | Quick previews and clean subject outlines | [`u2netp.onnx`][fast] |
| **Balanced** | [IS-Net General Use][isnet-project] | 1024 × 1024 | Everyday product and object photos | [`isnet-general-use.onnx`][balanced] |
| **Best** | [BiRefNet Lite][birefnet-lite-model] | 1024 × 1024 | Fine edges such as hair and fur | [`model.onnx`][best] |
| **Best+** | [BiRefNet Full (FP16)][birefnet-full-model] | 1024 × 1024 | Detailed cutouts when you can trade processing time for quality | [`model_fp16.onnx`][best-plus] |

You can also import a compatible ONNX model in **Settings → Custom models**.

## Editing and export

- Process one photo or a whole folder. Export PNG, JPEG, or WebP files individually or bundle them into a ZIP.
- Refine edges and use Restore and Erase brushes to adjust the cutout.
- Keep transparency or add a solid color, gradient, or custom image.

## Build from source

You need Node.js 24, Rust 1.99.1, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

Save the four ONNX files from the [model table](#background-removal-models) in `models/` at the repository root.

```sh
npm ci
npm run tauri dev     # run
npm run tauri build   # package an installer
```

On Windows, `build-windows.ps1` downloads missing models and builds for you. The website lives in [`landing/`](landing/README.md).

## License

[MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)

[latest-release]: https://github.com/kuldeeprajput-dev/bgaway/releases/latest
[u2net-project]: https://github.com/xuebinqin/U-2-Net
[isnet-project]: https://github.com/xuebinqin/DIS
[birefnet-lite-model]: https://huggingface.co/ZhengPeng7/BiRefNet_lite
[birefnet-full-model]: https://huggingface.co/onnx-community/BiRefNet-ONNX
[fast]: https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx
[balanced]: https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx
[best]: https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model.onnx
[best-plus]: https://huggingface.co/onnx-community/BiRefNet-ONNX/resolve/main/onnx/model_fp16.onnx
