import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  AuditRequestPayload,
  CoreModuleConfig,
  CustomAuditRule,
  DrawingExtractionResult,
  MaterialRule,
  PartCategory,
} from './src/shared/auditTypes';
import {
  CORE_AUDIT_PLUGINS,
  DEFAULT_CORE_MODULE_CONFIGS,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_MATERIAL_RULES,
  evaluateAuditReport,
} from './src/shared/ruleEngine';
import { AuditApiError, extractDrawingWithGemini } from './src/server/geminiAudit';
import { analyzePdfVectorCenterlines } from './src/server/pdfVectorCenterline';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();

  app.use(express.json({ limit: '30mb' }));

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'mech-drawing-audit-engine',
      timestamp: new Date().toISOString(),
    });
  });

  // Extensible Audit Rule Registry & Integration Schema endpoint (Requirement 6)
  app.get('/api/rules/schema', (_req, res) => {
    res.json({
      apiVersion: '1.0',
      endpoints: {
        audit: {
          method: 'POST',
          path: '/api/audit',
          description: '上传机械零件 PDF 图纸（Base64）及可选自定义材质/扩展规则，执行自动化多模态审图并返回结构化审核报告。',
        },
        reEvaluate: {
          method: 'POST',
          path: '/api/rules/re-evaluate',
          description: '在修改材质规范或开关扩展规则后，基于已有图面提取数据立即重新执行本地规则引擎判定，无需重复解析 PDF。',
        },
        schema: {
          method: 'GET',
          path: '/api/rules/schema',
          description: '获取内置核心插件列表、默认材质表处规范矩阵及自定义扩展规则 JSON 契约。',
        },
      },
      corePlugins: CORE_AUDIT_PLUGINS.map((p) => ({
        id: p.id,
        ruleCode: p.ruleCode,
        name: p.name,
        category: p.category,
      })),
      defaultCoreModuleConfigs: DEFAULT_CORE_MODULE_CONFIGS,
      defaultMaterialRules: DEFAULT_MATERIAL_RULES,
      defaultExtensionRules: DEFAULT_CUSTOM_RULES,
    });
  });

  // Primary Automated CAD PDF Audit API
  app.post('/api/audit', async (req, res) => {
    try {
      const body = req.body as Partial<AuditRequestPayload>;
      const fileName = typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim().slice(0, 180)
        : 'drawing.pdf';

      if (!body.pdfBase64 || typeof body.pdfBase64 !== 'string') {
        res.status(400).json({ error: '缺少有效的 PDF 文件数据（pdfBase64）。' });
        return;
      }

      // Strip data URL prefix if present
      const cleanPdfBase64 = body.pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
      const cleanImgBase64 =
        typeof body.renderedImageBase64 === 'string'
          ? body.renderedImageBase64.replace(/^data:image\/[a-z]+;base64,/i, '').trim()
          : undefined;

      // Basic PDF header check (%PDF-)
      const headerBytes = Buffer.from(cleanPdfBase64.slice(0, 16), 'base64').toString('utf8');
      if (!headerBytes.startsWith('%PDF')) {
        res.status(400).json({ error: '上传的文件不是有效的 PDF 工程图纸，请检查文件格式。' });
        return;
      }

      const partCategory: PartCategory =
        body.partCategory && ['auto', 'lathe', 'cnc', 'sheet_metal'].includes(body.partCategory)
          ? body.partCategory
          : 'auto';

      const auditMode = body.auditMode === 'strict' ? 'strict' : 'standard';

      const materialRules: MaterialRule[] =
        Array.isArray(body.materialRules) && body.materialRules.length > 0
          ? body.materialRules
          : DEFAULT_MATERIAL_RULES;

      const customRules: CustomAuditRule[] = Array.isArray(body.customRules)
        ? body.customRules
        : [];

      const coreModuleConfigs: CoreModuleConfig[] | undefined = Array.isArray(body.coreModuleConfigs)
        ? body.coreModuleConfigs
        : undefined;

      const enabledCustomRules = customRules.filter((r) => r.enabled);
      const pdfBytes = new Uint8Array(Buffer.from(cleanPdfBase64, 'base64'));

      const [extraction, vectorHoleCheck] = await Promise.all([
        extractDrawingWithGemini({
          fileName,
          pdfBase64: cleanPdfBase64,
          renderedImageBase64: cleanImgBase64,
          partCategory,
          auditMode,
          enabledCustomRules,
          coreModuleConfigs,
        }),
        analyzePdfVectorCenterlines(pdfBytes),
      ]);

      extraction.centerlineAnalysis = {
        ...extraction.centerlineAnalysis,
        vectorHoleCheck,
      };

      const report = evaluateAuditReport({
        fileName,
        requestedCategory: partCategory,
        auditMode,
        extraction,
        materialRules,
        customRules,
        coreModuleConfigs,
      });

      res.json(report);
    } catch (err: any) {
      const statusCode = err instanceof AuditApiError ? err.statusCode : 500;
      if (statusCode === 429 || statusCode === 503) {
        console.warn(`[POST /api/audit] Upstream transient (${statusCode}):`, err?.message);
      } else {
        console.error('[POST /api/audit] Error:', err);
      }
      res.status(statusCode).json({
        error: err?.message || '自动审图服务处理异常，请稍后重试。',
      });
    }
  });

  // Fast deterministic rule re-evaluation without re-running PDF extraction
  app.post('/api/rules/re-evaluate', (req, res) => {
    try {
      const {
        fileName,
        requestedCategory,
        auditMode,
        extraction,
        materialRules,
        customRules,
        coreModuleConfigs,
      } = req.body as {
        fileName?: string;
        requestedCategory?: PartCategory;
        auditMode?: 'strict' | 'standard';
        extraction?: DrawingExtractionResult;
        materialRules?: MaterialRule[];
        customRules?: CustomAuditRule[];
        coreModuleConfigs?: CoreModuleConfig[];
      };

      if (!extraction || !extraction.titleBlock) {
        res.status(400).json({ error: '缺少图面提取数据结构（extraction）。' });
        return;
      }

      const report = evaluateAuditReport({
        fileName: fileName || 'drawing.pdf',
        requestedCategory: requestedCategory || 'auto',
        auditMode: auditMode === 'strict' ? 'strict' : 'standard',
        extraction,
        materialRules:
          Array.isArray(materialRules) && materialRules.length > 0
            ? materialRules
            : DEFAULT_MATERIAL_RULES,
        customRules: Array.isArray(customRules) ? customRules : [],
        coreModuleConfigs: Array.isArray(coreModuleConfigs) ? coreModuleConfigs : undefined,
      });

      res.json(report);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '规则重算失败。' });
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[图审智检] 服务已启动: http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
