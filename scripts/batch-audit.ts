import fs from 'fs/promises';
import path from 'path';
import { loadRuleConfig } from '../src/server/configStore';
import { analyzePdfVectorCenterlines } from '../src/server/pdfVectorCenterline';
import { runDrawingExtraction } from '../src/server/providers';
import { PART_CATEGORY_LABELS, PartCategory, STATUS_LABELS } from '../src/shared/auditTypes';
import { evaluateAuditReport } from '../src/shared/ruleEngine';

function escapeCsv(v: string): string {
  const s = v.replace(/\r?\n/g, ' ');
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const targetDir = process.argv[2];
  const categoryArg = (process.argv[3] as PartCategory) || 'auto';
  const modeArg = process.argv[4] === 'strict' ? 'strict' : 'standard';

  if (!targetDir) {
    console.log('用法: npm run audit:batch -- "<PDF图纸文件夹路径>" [auto|lathe|cnc|sheet_metal] [standard|strict]');
    process.exit(1);
  }

  const absDir = path.resolve(targetDir);
  const entries = await fs.readdir(absDir);
  const pdfFiles = entries.filter((f) => f.toLowerCase().endsWith('.pdf')).sort();

  if (pdfFiles.length === 0) {
    console.log(`目录中未找到 PDF 文件：${absDir}`);
    process.exit(0);
  }

  const config = await loadRuleConfig();
  console.log(
    `[批量审图] 共发现 ${pdfFiles.length} 张图纸 | 引擎: ${config.engineConfig.activeEngine} | 模式: ${modeArg}`,
  );

  const summaryRows: string[][] = [
    ['文件名', '图号', '零件类型', '材质', '表处', '总体结论', '红区数', '复核数', '耗时(s)', '问题摘要'],
  ];

  for (let i = 0; i < pdfFiles.length; i++) {
    const fileName = pdfFiles[i];
    const fullPath = path.join(absDir, fileName);
    console.log(`\n[${i + 1}/${pdfFiles.length}] 正在审核: ${fileName}`);

    try {
      const buf = await fs.readFile(fullPath);
      const pdfBase64 = buf.toString('base64');
      const pdfBytes = new Uint8Array(buf);
      const t0 = Date.now();

      const [extractRes, vectorHoleCheck] = await Promise.all([
        runDrawingExtraction({
          input: {
            fileName,
            pdfBase64,
            partCategory: categoryArg,
            auditMode: modeArg,
            enabledCustomRules: config.customRules.filter((r) => r.enabled),
            coreModuleConfigs: config.coreModuleConfigs,
          },
          config: config.engineConfig,
        }),
        analyzePdfVectorCenterlines(pdfBytes),
      ]);

      extractRes.extraction.centerlineAnalysis = {
        ...extractRes.extraction.centerlineAnalysis,
        vectorHoleCheck,
      };

      const report = evaluateAuditReport({
        fileName,
        requestedCategory: categoryArg,
        auditMode: modeArg,
        extraction: extractRes.extraction,
        materialRules: config.materialRules,
        customRules: config.customRules,
        coreModuleConfigs: config.coreModuleConfigs,
      });

      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      const tb = report.extraction.titleBlock;
      const issueText = report.checks
        .filter((c) => c.status === 'fail' || c.status === 'warning')
        .map((c) => `${c.ruleCode}:${c.summary}`)
        .join(' ; ');

      console.log(
        `  => ${STATUS_LABELS[report.overallStatus]} | 红区 ${report.failCount} | 复核 ${report.warningCount} | ${sec}s`,
      );

      summaryRows.push([
        fileName,
        tb.drawingNumber || '漏填',
        PART_CATEGORY_LABELS[report.resolvedCategory],
        tb.material || '漏填',
        tb.surfaceTreatment || '未填',
        STATUS_LABELS[report.overallStatus],
        String(report.failCount),
        String(report.warningCount),
        sec,
        issueText || '无异常',
      ]);
    } catch (err: any) {
      console.error(`  => 审图失败: ${err?.message || err}`);
      summaryRows.push([fileName, '-', '-', '-', '-', '审核异常', '-', '-', '-', String(err?.message || err)]);
    }
  }

  const outPath = path.join(absDir, `批量审图汇总_${Date.now()}.csv`);
  const csv = '\uFEFF' + summaryRows.map((r) => r.map(escapeCsv).join(',')).join('\n');
  await fs.writeFile(outPath, csv, 'utf8');
  console.log(`\n[完成] 汇总报告已保存: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
