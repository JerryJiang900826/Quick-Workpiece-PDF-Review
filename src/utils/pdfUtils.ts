import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AuditReport,
  ManualSignOffDecision,
  PART_CATEGORY_LABELS,
  STATUS_LABELS,
} from '../shared/auditTypes';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

export interface RenderedPdfPage {
  imageDataUrl: string;
  imageBase64: string;
  aiImageBase64: string;
  aiImageMime: 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  pageCount: number;
  pageNumber: number;
}

export const SIGN_OFF_LABELS: Record<ManualSignOffDecision, string> = {
  pending: '待人工签核',
  approved: '人工复核·通过',
  rejected: '人工复核·驳回',
  rework: '人工复核·退回修改',
};

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function renderPdfToPng(
  pdfBytes: Uint8Array,
  pageNumber = 1,
  targetLongSide = 2100,
): Promise<RenderedPdfPage> {
  const copy = new Uint8Array(pdfBytes.length);
  copy.set(pdfBytes);

  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;
  const safePage = Math.max(1, Math.min(pageNumber, pageCount));
  const page = await pdfDoc.getPage(safePage);

  const baseViewport = page.getViewport({ scale: 1 });
  const longSide = Math.max(baseViewport.width, baseViewport.height);
  const scale = Math.min(3.5, Math.max(1.6, targetLongSide / longSide));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法初始化浏览器 Canvas 渲染环境');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    canvas,
    viewport,
  }).promise;

  const imageDataUrl = canvas.toDataURL('image/png');
  const imageBase64 = imageDataUrl.replace(/^data:image\/png;base64,/, '');

  // Generate compact high-clarity JPEG (max 1600px long side, ~150-250KB vs 2-3MB PNG) for fast AI vision upload
  const aiMaxSide = 1600;
  const aiScale = Math.min(1, aiMaxSide / Math.max(canvas.width, canvas.height));
  const aiCanvas = document.createElement('canvas');
  aiCanvas.width = Math.round(canvas.width * aiScale);
  aiCanvas.height = Math.round(canvas.height * aiScale);
  const aiCtx = aiCanvas.getContext('2d');
  let aiImageBase64 = imageBase64;
  let aiImageMime: 'image/jpeg' | 'image/png' = 'image/png';
  if (aiCtx) {
    aiCtx.fillStyle = '#ffffff';
    aiCtx.fillRect(0, 0, aiCanvas.width, aiCanvas.height);
    aiCtx.drawImage(canvas, 0, 0, aiCanvas.width, aiCanvas.height);
    aiImageBase64 = aiCanvas.toDataURL('image/jpeg', 0.86).replace(/^data:image\/jpeg;base64,/, '');
    aiImageMime = 'image/jpeg';
  }

  await loadingTask.destroy();

  return {
    imageDataUrl,
    imageBase64,
    aiImageBase64,
    aiImageMime,
    width: canvas.width,
    height: canvas.height,
    pageCount,
    pageNumber: safePage,
  };
}

/** 队列缩略图：低分辨率 JPEG，仅用于队列卡片预览（V2.0.0） */
export async function renderPdfThumbnail(pdfBytes: Uint8Array, targetLongSide = 320): Promise<string> {
  const copy = new Uint8Array(pdfBytes.length);
  copy.set(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  try {
    const pdfDoc = await loadingTask.promise;
    const page = await pdfDoc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = targetLongSide / Math.max(base.width, base.height);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化 Canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, canvas, viewport }).promise;
    return canvas.toDataURL('image/jpeg', 0.7);
  } finally {
    await loadingTask.destroy();
  }
}

export function downloadAuditReportJson(report: AuditReport): void {
  const blob = new Blob([JSON.stringify(report, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const base = report.fileName.replace(/\.pdf$/i, '');
  a.href = url;
  a.download = `${base}_审图报告.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string): string {
  const str = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadAuditReportCsv(report: AuditReport): void {
  const tb = report.extraction.titleBlock;
  const env = report.extraction.envelopeDimensions;
  const signOff = report.manualSignOff;

  const rows: string[][] = [
    ['图纸文件名', report.fileName],
    ['图号', tb.drawingNumber || '漏填'],
    ['零件类型', PART_CATEGORY_LABELS[report.resolvedCategory]],
    ['材质', tb.material || '漏填'],
    ['表处', tb.surfaceTreatment || '未填'],
    ['标题栏硬度', tb.hardnessInTitleBlock || '无'],
    ['比例', tb.scale || '漏填'],
    ['版本', tb.revision || '漏填'],
    ['绘图员', tb.drawnBy || '漏填'],
    [
      '最大包络尺寸',
      env.outerDiameter
        ? `${env.outerDiameter} × ${env.length || '?'}`
        : `${env.length || '?'} × ${env.width || '?'} × ${env.height || '?'}`,
    ],
    ['自动审图结论', STATUS_LABELS[report.overallStatus]],
    ['审图引擎', report.engineUsed || '手动审核'],
    ['人工签核结论', signOff ? SIGN_OFF_LABELS[signOff.decision] : '待人工签核'],
    ['复核人', signOff?.reviewer || '未填写'],
    ['复核备注', signOff?.note || ''],
    ['审核时间', new Date(report.auditedAt).toLocaleString('zh-CN')],
    [],
    ['规则编号', '审核项目', '结论', '人工复核状态', '错误分类', '来源', '简明结论', '建议'],
    ...report.checks.map((c) => [
      c.ruleCode,
      c.title,
      STATUS_LABELS[c.status],
      c.reviewDisposition === 'verified'
        ? '已核实'
        : c.reviewDisposition === 'false_positive'
          ? '已忽略(误报)'
          : '待复核',
      c.defectCategory || '',
      c.isManual ? '人工圈选' : c.isManuallyEdited ? '人工修订' : '自动审核',
      c.summary,
      c.suggestion || '',
    ]),
  ];

  const csvContent = '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const base = report.fileName.replace(/\.pdf$/i, '');
  a.href = url;
  a.download = `${base}_审图报告.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
