import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  AuditCheckItem,
  AuditRequestPayload,
  DrawingExtractionResult,
  PartCategory,
} from './src/shared/auditTypes';
import {
  CORE_AUDIT_PLUGINS,
  DEFAULT_CORE_MODULE_CONFIGS,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_MATERIAL_RULES,
  evaluateAuditReport,
} from './src/shared/ruleEngine';
import {
  ADMIN_TOKEN_TTL_MS,
  clearLoginFailures,
  extractBearerToken,
  isAdminConfigured,
  isLoginLocked,
  issueAdminToken,
  recordLoginFailure,
  verifyAdminPassword,
  verifyAdminToken,
} from './src/server/adminAuth';
import { loadRules, RulesValidationError, saveRules } from './src/server/rulesStore';
import { APP_VERSION } from './src/version';
import { AuditApiError, extractDrawingWithGemini } from './src/server/geminiAudit';
import { analyzePdfVectorCenterlines } from './src/server/pdfVectorCenterline';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();

  app.use(express.json({ limit: '30mb' }));

  if (!isAdminConfigured()) {
    console.warn('[图审智检] 未配置 ADMIN_PASSWORD：管理后台（查看/修改审图规则）不可用。请在 .env 中设置后重启。');
  }

  // 管理员鉴权中间件：规则的查看与修改只对管理员开放
  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    if (!isAdminConfigured()) {
      res.status(503).json({ error: '服务端未配置 ADMIN_PASSWORD，管理后台不可用。' });
      return;
    }
    if (!verifyAdminToken(extractBearerToken(req.headers.authorization))) {
      res.status(401).json({ error: '需要管理员登录，或登录已过期。' });
      return;
    }
    next();
  };

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'mech-drawing-audit-engine',
      version: APP_VERSION,
      timestamp: new Date().toISOString(),
    });
  });

  // ---- 管理员登录 / 会话 / 规则读写（V2.0.0） ----
  app.post('/api/admin/login', (req, res) => {
    if (!isAdminConfigured()) {
      res.status(503).json({ error: '服务端未配置 ADMIN_PASSWORD，管理后台不可用。' });
      return;
    }
    const ipKey = req.ip || 'unknown';
    if (isLoginLocked(ipKey)) {
      res.status(429).json({ error: '登录失败次数过多，请 10 分钟后再试。' });
      return;
    }
    if (!verifyAdminPassword((req.body as { password?: unknown })?.password)) {
      recordLoginFailure(ipKey);
      res.status(401).json({ error: '管理员口令不正确。' });
      return;
    }
    clearLoginFailures(ipKey);
    const { token, expiresAt } = issueAdminToken();
    res.json({ token, expiresAt, ttlMs: ADMIN_TOKEN_TTL_MS });
  });

  app.get('/api/admin/session', requireAdmin, (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rules', requireAdmin, (_req, res) => {
    try {
      res.json(loadRules());
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '读取规则失败。' });
    }
  });

  app.put('/api/rules', requireAdmin, (req, res) => {
    try {
      const { materialRules, coreModuleConfigs, customRules } = (req.body || {}) as Record<string, unknown>;
      res.json(saveRules({ materialRules, coreModuleConfigs, customRules }));
    } catch (err: any) {
      if (err instanceof RulesValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      console.error('[PUT /api/rules] Error:', err);
      res.status(500).json({ error: err?.message || '保存规则失败。' });
    }
  });

  // Extensible Audit Rule Registry & Integration Schema endpoint (Requirement 6)
  app.get('/api/rules/schema', requireAdmin, (_req, res) => {
    res.json({
      apiVersion: '2.0',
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

      // V2.0.0：规则一律取服务端保存的版本，忽略请求里携带的规则，避免绕过管理员权限
      const { materialRules, customRules, coreModuleConfigs } = loadRules();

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
        preserveManualChecks,
      } = req.body as {
        fileName?: string;
        requestedCategory?: PartCategory;
        auditMode?: 'strict' | 'standard';
        extraction?: DrawingExtractionResult;
        preserveManualChecks?: AuditCheckItem[];
      };

      if (!extraction || !extraction.titleBlock) {
        res.status(400).json({ error: '缺少图面提取数据结构（extraction）。' });
        return;
      }

      const rules = loadRules();
      const report = evaluateAuditReport({
        fileName: fileName || 'drawing.pdf',
        requestedCategory: requestedCategory || 'auto',
        auditMode: auditMode === 'strict' ? 'strict' : 'standard',
        extraction,
        materialRules: rules.materialRules,
        customRules: rules.customRules,
        coreModuleConfigs: rules.coreModuleConfigs,
        preserveManualChecks: Array.isArray(preserveManualChecks) ? preserveManualChecks : undefined,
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
