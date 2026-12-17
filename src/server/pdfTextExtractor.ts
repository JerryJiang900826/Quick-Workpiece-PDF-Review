export interface PdfVectorTextSummary {
  hasTextLayer: boolean;
  titleBlockTexts: string[];
  topLeftTexts: string[];
  bodyTexts: string[];
}

/**
 * Ultra-fast (~30ms) deterministic PDF vector text extractor using pdfjs-dist.
 * Splits extracted text items by normalized sheet coordinates so the AI engine
 * receives exact title-block, drawing-number, tolerance, and notes strings
 * without needing a second cropped image read.
 */
export async function extractPdfVectorText(pdfBytes: Uint8Array): Promise<PdfVectorTextSummary> {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfBytes),
      useSystemFonts: true,
      disableFontFace: true,
    });
    const doc = await loadingTask.promise;
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const w = viewport.width || 1;
    const h = viewport.height || 1;

    const textContent = await page.getTextContent();
    const titleBlockItems: Array<{ x: number; y: number; text: string }> = [];
    const topLeftItems: Array<{ x: number; y: number; text: string }> = [];
    const bodyItems: Array<{ x: number; y: number; text: string }> = [];

    for (const rawItem of textContent.items as any[]) {
      const str = typeof rawItem?.str === 'string' ? rawItem.str.trim() : '';
      if (!str) continue;
      const tx = rawItem.transform;
      if (!Array.isArray(tx) || tx.length < 6) continue;

      // PDF coordinates have origin at bottom-left; normalize to top-left 0..1000
      const xNorm = Math.round((tx[4] / w) * 1000);
      const yNorm = Math.round(((h - tx[5]) / h) * 1000);

      if (xNorm >= 450 && yNorm >= 600) {
        titleBlockItems.push({ x: xNorm, y: yNorm, text: str });
      } else if (xNorm <= 350 && yNorm <= 160) {
        topLeftItems.push({ x: xNorm, y: yNorm, text: str });
      } else {
        bodyItems.push({ x: xNorm, y: yNorm, text: str });
      }
    }

    await loadingTask.destroy();

    const sortByReadingOrder = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.abs(a.y - b.y) > 12 ? a.y - b.y : a.x - b.x;

    titleBlockItems.sort(sortByReadingOrder);
    topLeftItems.sort(sortByReadingOrder);
    bodyItems.sort(sortByReadingOrder);

    const total = titleBlockItems.length + topLeftItems.length + bodyItems.length;
    return {
      hasTextLayer: total > 0,
      titleBlockTexts: titleBlockItems.map((i) => i.text).slice(0, 120),
      topLeftTexts: topLeftItems.map((i) => i.text).slice(0, 30),
      bodyTexts: bodyItems.map((i) => i.text).slice(0, 220),
    };
  } catch {
    return {
      hasTextLayer: false,
      titleBlockTexts: [],
      topLeftTexts: [],
      bodyTexts: [],
    };
  }
}

export function formatPdfVectorTextForPrompt(summary: PdfVectorTextSummary): string {
  if (!summary.hasTextLayer) return '';
  const parts: string[] = [
    '\n\n【PDF 底层矢量文字预提取（100% 精准原文，优先直接采信用于标题栏、材质、表处、硬度、尺寸与技术要求）】',
  ];
  if (summary.titleBlockTexts.length > 0) {
    parts.push(`- 右下角标题栏区域文字：${summary.titleBlockTexts.join(' | ')}`);
  }
  if (summary.topLeftTexts.length > 0) {
    parts.push(`- 左上角图号区域文字：${summary.topLeftTexts.join(' | ')}`);
  }
  if (summary.bodyTexts.length > 0) {
    parts.push(`- 图面尺寸/公差/技术要求文字：${summary.bodyTexts.join(' | ')}`);
  }
  return parts.join('\n');
}
