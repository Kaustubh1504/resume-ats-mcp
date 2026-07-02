import { getDocumentProxy, extractImages } from "unpdf";
import type { ParsedResume, ParsedPage, TextItem } from "./types.js";

/**
 * Parse a resume PDF into the text + positional data the checks need.
 * Uses pdf.js (via unpdf) directly so we can see item coordinates — required
 * for column, header/footer, and font checks that plain text extraction hides.
 */
export async function parseResume(pdfBytes: Uint8Array): Promise<ParsedResume> {
  const pdf = await getDocumentProxy(pdfBytes);

  const pages: ParsedPage[] = [];
  const fonts = new Set<string>();
  const textParts: string[] = [];

  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    const items: TextItem[] = [];
    for (const raw of content.items as any[]) {
      if (typeof raw.str !== "string") continue;
      // transform = [a, b, c, d, e, f]; e,f are x,y in PDF space (origin bottom-left).
      const [, , , , x, y] = raw.transform as number[];
      const fontName = raw.fontName ?? "unknown";
      fonts.add(fontName);
      items.push({
        str: raw.str,
        x,
        y,
        width: raw.width ?? 0,
        height: raw.height ?? 0,
        fontName,
      });
      if (raw.str) textParts.push(raw.str);
      if (raw.hasEOL) textParts.push("\n");
    }

    pages.push({ width: viewport.width, height: viewport.height, items });
  }

  const text = textParts.join("").replace(/[ \t]+\n/g, "\n").trim();

  let imageCount = 0;
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const imgs = await extractImages(pdf, n);
      imageCount += imgs.length;
    }
  } catch {
    // extractImages can throw on unusual XObjects; treat as no detectable images.
  }

  return {
    text,
    pages,
    fonts: [...fonts],
    imageCount,
    hasTextLayer: text.length > 0,
  };
}

/** Decode a base64 (optionally data-URL prefixed) string into raw PDF bytes. */
export function decodeBase64Pdf(input: string): Uint8Array {
  const b64 = input.replace(/^data:application\/pdf;base64,/, "").trim();
  return Uint8Array.from(Buffer.from(b64, "base64"));
}
