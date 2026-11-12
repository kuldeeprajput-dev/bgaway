export const repository = "https://github.com/kuldeeprajput-dev/bgaway";
export const licenseUrl = `${repository}/blob/HEAD/LICENSE`;

export const models = [
  { name: "Fast", engine: "u2netp.onnx", input: "320 × 320", use: "Quick drafts & previews" },
  { name: "Balanced", engine: "isnet-general-use.onnx", input: "1024 × 1024", use: "Everyday product & object shots" },
  { name: "Best", engine: "model.onnx (BiRefNet Lite)", input: "1024 × 1024", use: "Fine edges, fur, and hair" },
  { name: "Best+", engine: "model_fp16.onnx (BiRefNet FP16)", input: "1024 × 1024", use: "Higher-detail studio cutouts" },
] as const;
