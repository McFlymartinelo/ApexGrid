import type { CarSpec } from "./specs";

/**
 * Teams shown with an external model on the constructor sheet, with the page to
 * credit. The files stay out of git and of the Docker image: they are installed
 * on the server (see README) and served to signed-in players only.
 */
export const EXTERNAL_MODELS: Partial<Record<CarSpec["key"], string>> = {
  MER: "https://sketchfab.com/3d-models/2026-mercedes-w17-b806f1e70aa343219e7158169549b97b",
  FER: "https://sketchfab.com/3d-models/2026-ferrari-sf-26-e5ca6cecdc42449283f4bed27360f2a7",
  RBR: "https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383",
  MCL: "https://sketchfab.com/3d-models/2026-mclaren-mcl40-96214ad5624f42a0861f77008f8d29e7",
  HAA: "https://sketchfab.com/3d-models/2026-haas-vf-26-1f41e03886724bc6acd16c92402989bc",
  AUD: "https://sketchfab.com/3d-models/2026-audi-r26-32bf228264b047669b100b0f1b8769ac",
  WIL: "https://sketchfab.com/3d-models/2026-williams-fw48-4efa51e6d64a4192a83418f1b715c671",
  AST: "https://sketchfab.com/3d-models/2026-aston-martin-amr26-a50d1c7bc086455c9412470d93fc3fc7",
  CAD: "https://sketchfab.com/3d-models/2026-cadillac-mac-26-95bcd37aa7c649779efc33b90b6c023e",
};

export const MODEL_AUTHOR = {
  name: "Dave Love (Tyler_Dave)",
  url: "https://sketchfab.com/Tyler_Dave",
};

export const MODEL_LICENSE = {
  name: "CC BY 4.0",
  url: "https://creativecommons.org/licenses/by/4.0/",
};

export const carModelUrl = (key: string) =>
  `/api/car-models/${key.toLowerCase()}`;
