// The text PDF.js reads from each page, for the sign engine suites. Upstream
// SignuDoc repeats this helper in pdf-finalize.test.ts and pdf-fonts.test.ts.
export async function extractPdfText(pdfBytes: Uint8Array, separator = ' '): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // PDF.js 6 closes a document through its loading task.
  const task = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    useSystemFonts: false,
    verbosity: 0,
  });
  const parts: string[] = [];

  try {
    const document = await task.promise;

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();

      parts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(separator));
    }
  } finally {
    await task.destroy();
  }

  return parts.join('\n');
}
