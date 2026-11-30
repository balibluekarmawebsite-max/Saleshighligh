import { toBuffer, toDataURL, toString as toQrString } from "qrcode";

// Error-correction M tolerates a centre logo later (Phase 4) and stays scannable.
const BASE = { margin: 2, width: 512, errorCorrectionLevel: "M" as const };

/** PNG data URL — for inline <img> previews in server components. */
export function qrPngDataUrl(text: string): Promise<string> {
  return toDataURL(text, BASE);
}

/** PNG bytes — for the download route. */
export function qrPngBuffer(text: string): Promise<Buffer> {
  return toBuffer(text, BASE);
}

/** Scalable SVG markup — for the download route. */
export function qrSvg(text: string): Promise<string> {
  return toQrString(text, { ...BASE, type: "svg" });
}
