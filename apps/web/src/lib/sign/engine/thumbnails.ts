import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// JPEG validation and caching helpers mirrored from SignuDoc.

export const THUMBNAIL_CONTENT_TYPE = "image/jpeg";
export const THUMBNAIL_MAX_BYTES = 256 * 1024;
export const THUMBNAIL_MAX_DIMENSION = 1200;
const THUMBNAIL_MIN_DIMENSION = 16;

/**
 * The name a browser quotes back to ask whether its copy of a thumbnail is
 * still good (an ETag).
 *
 * A document never changes once it is uploaded, and an envelope keeps the
 * first picture it is given (saveEnvelopeThumbnailForUser), so the name is
 * made from the envelope alone. That lets
 * "your copy is still good" be answered without reading the picture from
 * file storage, where every read counts against the store's allowance. The
 * version is here to be raised if thumbnails are ever drawn differently.
 */
export function buildThumbnailEtag(envelopeId: string): string {
  return `"thumbnail-v1-${envelopeId}"`;
}

/** Whether an If-None-Match header names this ETag. */
export function matchesEtag(
  ifNoneMatch: string | null | undefined,
  etag: string,
): boolean {
  if (!ifNoneMatch) {
    return false;
  }

  return ifNoneMatch.split(",").some((candidate) => {
    const name = candidate.trim();

    // A cache in between may have marked the name as weak. For "do I
    // already have this?" the two forms mean the same.
    return name === "*" || name.replace(/^W\//, "") === etag;
  });
}

export class ThumbnailValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ThumbnailValidationError";
  }
}

type JpegDimensions = {
  height: number;
  width: number;
};

function isStartOfFrameMarker(marker: number): boolean {
  // SOF0 to SOF15, leaving out the three in that range that are not frames:
  // the Huffman table (C4), the JPEG extension (C8) and arithmetic
  // conditioning (CC).
  return (
    marker >= 0xc0 &&
    marker <= 0xcf &&
    marker !== 0xc4 &&
    marker !== 0xc8 &&
    marker !== 0xcc
  );
}

/**
 * Reads the size of a JPEG from its frame header, or returns null when the
 * bytes are not a JPEG that says how large it is.
 */
export function readJpegDimensions(bytes: Uint8Array): JpegDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  let offset = 2;

  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      return null;
    }

    const marker = bytes[offset + 1];

    // Padding before a marker.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }

    // Markers that stand alone, with no length after them.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }

    // Image data or the end of the image before any frame header.
    if (marker === 0xda || marker === 0xd9) {
      return null;
    }

    const segmentLength = (bytes[offset + 2] << 8) | bytes[offset + 3];

    if (segmentLength < 2) {
      return null;
    }

    if (isStartOfFrameMarker(marker)) {
      if (segmentLength < 7 || offset + 8 >= bytes.length) {
        return null;
      }

      return {
        height: (bytes[offset + 5] << 8) | bytes[offset + 6],
        width: (bytes[offset + 7] << 8) | bytes[offset + 8],
      };
    }

    offset += 2 + segmentLength;
  }

  return null;
}

/** Throws unless the bytes are a JPEG small enough to keep as a thumbnail. */
export function assertThumbnailImage(bytes: Uint8Array): JpegDimensions {
  if (bytes.length === 0) {
    throw new ThumbnailValidationError("The thumbnail is empty.");
  }

  if (bytes.length > THUMBNAIL_MAX_BYTES) {
    throw new ThumbnailValidationError("The thumbnail is too large.");
  }

  const dimensions = readJpegDimensions(bytes);

  // The frame header alone says nothing about the rest. A whole JPEG ends
  // with its end-of-image marker, and one that was cut short does not.
  const isWhole =
    bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;

  if (!dimensions || !isWhole) {
    throw new ThumbnailValidationError("The thumbnail must be a JPEG image.");
  }

  if (
    dimensions.width < THUMBNAIL_MIN_DIMENSION ||
    dimensions.height < THUMBNAIL_MIN_DIMENSION ||
    dimensions.width > THUMBNAIL_MAX_DIMENSION ||
    dimensions.height > THUMBNAIL_MAX_DIMENSION
  ) {
    throw new ThumbnailValidationError("The thumbnail is not a usable size.");
  }

  return dimensions;
}
/** Render the first page using the same PDF.js and native canvas as K5 OCR. */
export async function renderPdfThumbnail(source: Uint8Array): Promise<Buffer> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = await import("@napi-rs/canvas");
  const require = createRequire(import.meta.url);
  const pdfjsRoot = dirname(require.resolve("pdfjs-dist/package.json"));
  // PDF.js 6 checks for a literal slash, then its Node factory reads the path with fs.
  const assetPath = (name: string) => join(pdfjsRoot, name) + "/";
  const task = pdfjs.getDocument({
    data: new Uint8Array(source),
    cMapUrl: assetPath("cmaps"),
    iccUrl: assetPath("iccs"),
    standardFontDataUrl: assetPath("standard_fonts"),
    wasmUrl: assetPath("wasm"),
    useWorkerFetch: false,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });

  try {
    const document = await task.promise;
    const page = await document.getPage(1);
    const size = page.getViewport({ scale: 1 });
    const scale = Math.min(480 / size.width, 960 / size.height);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(
      Math.max(THUMBNAIL_MIN_DIMENSION, Math.ceil(viewport.width)),
      Math.max(THUMBNAIL_MIN_DIMENSION, Math.ceil(viewport.height)),
    );
    // PDF.js's declarations describe a browser canvas. In Node the legacy build uses @napi-rs/canvas.
    const canvasContext = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    await page.render({ canvas: null, canvasContext, viewport, background: "#ffffff" }).promise;
    page.cleanup();
    for (const quality of [82, 65, 45, 25]) {
      const jpeg = canvas.toBuffer(THUMBNAIL_CONTENT_TYPE, quality);
      if (jpeg.length > THUMBNAIL_MAX_BYTES) continue;
      assertThumbnailImage(jpeg);
      return jpeg;
    }
    throw new ThumbnailValidationError("A miniatura excede o tamanho permitido.");
  } catch (error) {
    if (error instanceof pdfjs.InvalidPDFException || error instanceof pdfjs.PasswordException) {
      throw new ThumbnailValidationError("Não foi possível abrir o PDF para gerar a miniatura.");
    }
    throw error;
  } finally {
    await task.destroy();
  }
}

