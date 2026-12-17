import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  AuditEngineType,
  AuditRequestPayload,
  CoreModuleConfig,
  CustomAuditRule,
  DrawingExtractionResult,
  ManualSignOff,
  MaterialRule,
  PartCategory,
} from './src/shared/auditTypes';
import {
  CORE_AUDIT_PLUGINS,
  DEFAULT_CORE_MODULE_CONFIGS,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_MATERIAL_RULES,
  evaluateAuditReport,
  mergeCoreModuleConfigs,
  normalizeMaterialRules,
} from './src/shared/ruleEngine';
import {
  changeAdminPassword,
  extractBearerToken,
  getAdminAuthStatus,
  loginAdmin,
  logoutAdmin,
  requireAdminForMutation,
  setRuleProtectionPolicy,
  setupAdminPassword,
} from './src/server/adminAuth';
import {
  appendAuditHistory,
  listRuleSnapshots,
  loadAuditHistory,
  loadRuleConfig,
  restoreRuleSnapshot,
  saveRuleConfig,
  toPublicEngineConfig,
  updateHistorySignOff,
} from './src/server/configStore';
import { AuditApiError } from './src/server/extractionSchema';
import { extractPdfVectorText, formatPdfVectorTextForPrompt } from './src/server/pdfTextExtractor';
import { analyzePdfVectorCenterlines } from './src/server/pdfVectorCenterline';
import {
  clearExtractionCache,
  getRegisteredProviders,
  runDrawingExtraction,
} from './src/server/providers';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const IS_PROD = process.env.NODE_ENV === 'production';

async function executeAuditPipeline(
  body: Partial<AuditRequestPayload>,
  onProgress?: (stage: string, message: string) => void,
) {
  const startedAt = Date.now();
  const fileName =
    typeof body.fileName === 'string' && body.fileName.trim()
      ? body.fileName.trim().slice(0, 180)
      : 'drawing.pdf';

  if (!body.pdfBase64 || typeof body.pdfBase64 !== 'string') {
    throw new AuditApiError('缺少有效的 PDF 文件数据（pdfBase64）。', 400);
  }

  const cleanPdfBase64 = body.pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
  const cleanImgBase64 =
    typeof body.renderedImageBase64 === 'string'
      ? body.renderedImageBase64.replace(/^data:image\/[a-z]+;base64,/i, '').trim()
      : undefined;
  const renderedImageMime: 'image/jpeg' | 'image/png' =
    body.renderedImageMime === 'image/jpeg' ? 'image/jpeg' : 'image/png';

  const headerBytes = Buffer.from(cleanPdfBase64.slice(0, 16), 'base64').toString('utf8');
  if (!headerBytes.startsWith('%PDF')) {
    throw new AuditApiError('上传的文件不是有效的 PDF 工程图纸，请检查文件格式。', 400);
  }

  const persisted = await loadRuleConfig();

  const partCategory: PartCategory =
    body.partCategory && ['auto', 'lathe', 'cnc', 'sheet_metal'].includes(body.partCategory)
      ? body.partCategory
      : 'auto';

  const auditMode = body.auditMode === 'strict' ? 'strict' : 'standard';

  const materialRules: MaterialRule[] =
    Array.isArray(body.materialRules) && body.materialRules.length > 0
      ? body.materialRules
      : persisted.materialRules;

  const customRules: CustomAuditRule[] = Array.isArray(body.customRules)
    ? body.customRules
    : persisted.customRules;

  const coreModuleConfigs: CoreModuleConfig[] = Array.isArray(body.coreModuleConfigs)
    ? body.coreModuleConfigs
    : persisted.coreModuleConfigs;

  const enabledCustomRules = customRules.filter((r) => r.enabled);
  const pdfBytes = new Uint8Array(Buffer.from(cleanPdfBase64, 'base64'));

  onProgress?.('vector', '正在毫秒级解析 PDF 矢量文字与孔中心线...');

  const [vectorTextSummary, vectorHoleCheck] = await Promise.all([
    extractPdfVectorText(pdfBytes),
    analyzePdfVectorCenterlines(pdfBytes),
  ]);
  const vectorTextContext = formatPdfVectorTextForPrompt(vectorTextSummary);

  const extractResult = await runDrawingExtraction({
    input: {
      fileName,
      pdfBase64: cleanPdfBase64,
      renderedImageBase64: cleanImgBase64,
      renderedImageMime,
      vectorTextContext,
      partCategory,
      auditMode,
      enabledCustomRules,
      coreModuleConfigs,
      onProgress,
    },
    config: persisted.engineConfig,
    engineOverride: body.engineOverride,
    skipCache: Boolean(body.skipCache),
  });

  onProgress?.('rules', '正在执行 R1-R7 确定性工艺规则判定...');

  const extraction = extractResult.extraction;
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

  const totalDurationMs = Date.now() - startedAt;
  const enrichedReport = {
    ...report,
    engineUsed: extractResult.engineLabel,
    durationMs: totalDurationMs,
    cached: extractResult.cached,
    manualSignOff: {
      decision: 'pending' as const,
      reviewer: '',
      note: '',
      signedAt: null,
    },
  };

  await appendAuditHistory({
    id: enrichedReport.id,
    fileName: enrichedReport.fileName,
    drawingNumber: enrichedReport.extraction.titleBlock.drawingNumber,
    resolvedCategory: enrichedReport.resolvedCategory,
    overallStatus: enrichedReport.overallStatus,
    failCount: enrichedReport.failCount,
    warningCount: enrichedReport.warningCount,
    passCount: enrichedReport.passCount,
    engineUsed: enrichedReport.engineUsed,
    durationMs: totalDurationMs,
    auditedAt: enrichedReport.auditedAt,
    manualSignOff: enrichedReport.manualSignOff,
  }).catch(() => {});

  return enrichedReport;
}

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '45mb' }));

  // Ensure initial persisted rule file exists at startup
  await loadRuleConfig();

  // --- Health & System Metadata ---
  app.get('/api/health', async (_req, res) => {
    const cfg = await loadRuleConfig();
    res.json({
      ok: true,
      service: 'quick-workpiece-pdf-review',
      version: '2.0.1',
      host: HOST,
      activeEngine: cfg.engineConfig.activeEngine,
      providers: getRegisteredProviders(),
      timestamp: new Date().toISOString(),
    });
  });

  // --- Extensible Rule & API Integration Schema ---
  app.get('/api/rules/schema', async (_req, res) => {
    const cfg = await loadRuleConfig();
    res.json({
      apiVersion: '1.1',
      activeEngine: cfg.engineConfig.activeEngine,
      providers: getRegisteredProviders(),
      endpoints: {
        audit: {
          method: 'POST',
          path: '/api/audit',
          description: '上传 PDF 图纸（Base64）执行自动审图并返回结构化报告（支持 agy-cli / gemini-api / openai-compat）。',
        },
        auditStream: {
          method: 'POST',
          path: '/api/audit/stream',
          description: '流式进度版审图接口（NDJSON），实时推送矢量解析、AI 提取、规则判定进度。',
        },
        reEvaluate: {
          method: 'POST',
          path: '/api/rules/re-evaluate',
          description: '基于已有图面提取数据毫秒级重新执行本地规则判定。',
        },
        configRules: {
          method: 'GET / PUT',
          path: '/api/config/rules',
          description: '读写服务端持久化材质矩阵、核心模块与扩展规则（写入需管理员鉴权）。',
        },
        engineConfig: {
          method: 'PUT',
          path: '/api/system/engine',
          description: '切换 AI 审图引擎与模型参数（需管理员鉴权）。',
        },
        history: {
          method: 'GET / PATCH',
          path: '/api/history',
          description: '查询审图归档记录与更新人工复核签核结论。',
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

  // --- Admin Auth Endpoints ---
  app.get('/api/admin/status', async (req, res) => {
    const token = extractBearerToken(req);
    const status = await getAdminAuthStatus(token);
    res.json(status);
  });

  app.post('/api/admin/setup', async (req, res) => {
    try {
      const { username, password } = req.body as { username?: string; password?: string };
      const result = await setupAdminPassword(username || 'admin', password || '');
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || '初始化管理员口令失败' });
    }
  });

  app.post('/api/admin/login', async (req, res) => {
    try {
      const { password } = req.body as { password?: string };
      const result = await loginAdmin(password || '');
      res.json(result);
    } catch (err: any) {
      res.status(401).json({ error: err?.message || '管理员登录失败' });
    }
  });

  app.post('/api/admin/logout', (req, res) => {
    logoutAdmin(extractBearerToken(req));
    res.json({ ok: true });
  });

  app.post('/api/admin/change-password', async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body as {
        currentPassword?: string;
        newPassword?: string;
      };
      await changeAdminPassword(extractBearerToken(req), currentPassword || '', newPassword || '');
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || '修改管理员口令失败' });
    }
  });

  app.put('/api/admin/policy', async (req, res) => {
    try {
      const { requireAdminForRules } = req.body as { requireAdminForRules?: boolean };
      const status = await setRuleProtectionPolicy(
        extractBearerToken(req),
        Boolean(requireAdminForRules),
      );
      res.json(status);
    } catch (err: any) {
      res.status(401).json({ error: err?.message || '更新保护策略失败' });
    }
  });

  // --- Persisted Server Rules & Engine Config ---
  app.get('/api/config/rules', async (_req, res) => {
    const cfg = await loadRuleConfig();
    res.json({
      version: cfg.version,
      updatedAt: cfg.updatedAt,
      updatedBy: cfg.updatedBy,
      materialRules: cfg.materialRules,
      coreModuleConfigs: cfg.coreModuleConfigs,
      customRules: cfg.customRules,
      engineConfig: toPublicEngineConfig(cfg.engineConfig),
      providers: getRegisteredProviders(),
    });
  });

  app.put('/api/config/materials', requireAdminForMutation, async (req, res) => {
    try {
      const { materialRules, reason } = req.body as {
        materialRules?: MaterialRule[];
        reason?: string;
      };
      if (!Array.isArray(materialRules) || materialRules.length === 0) {
        res.status(400).json({ error: '材质工艺规范不能为空。' });
        return;
      }
      const adminUser = (req as any).adminUser || 'admin';
      const saved = await saveRuleConfig(
        (curr) => ({ ...curr, materialRules: normalizeMaterialRules(materialRules) }),
        adminUser,
        reason || '更新材质工艺规范矩阵',
      );
      res.json({ version: saved.version, updatedAt: saved.updatedAt, materialRules: saved.materialRules });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '保存材质规范失败' });
    }
  });

  app.put('/api/config/core-modules', requireAdminForMutation, async (req, res) => {
    try {
      const { coreModuleConfigs, reason } = req.body as {
        coreModuleConfigs?: CoreModuleConfig[];
        reason?: string;
      };
      if (!Array.isArray(coreModuleConfigs)) {
        res.status(400).json({ error: '核心审图模块配置格式无效。' });
        return;
      }
      const adminUser = (req as any).adminUser || 'admin';
      const saved = await saveRuleConfig(
        (curr) => ({ ...curr, coreModuleConfigs: mergeCoreModuleConfigs(coreModuleConfigs) }),
        adminUser,
        reason || '更新核心审图模块配置',
      );
      clearExtractionCache();
      res.json({
        version: saved.version,
        updatedAt: saved.updatedAt,
        coreModuleConfigs: saved.coreModuleConfigs,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '保存核心审图模块失败' });
    }
  });

  app.put('/api/config/custom-rules', requireAdminForMutation, async (req, res) => {
    try {
      const { customRules, reason } = req.body as {
        customRules?: CustomAuditRule[];
        reason?: string;
      };
      if (!Array.isArray(customRules)) {
        res.status(400).json({ error: '自定义扩展规则格式无效。' });
        return;
      }
      const adminUser = (req as any).adminUser || 'admin';
      const saved = await saveRuleConfig(
        (curr) => ({ ...curr, customRules }),
        adminUser,
        reason || '更新自定义扩展审图规则',
      );
      clearExtractionCache();
      res.json({ version: saved.version, updatedAt: saved.updatedAt, customRules: saved.customRules });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '保存扩展审图规则失败' });
    }
  });

  app.put('/api/system/engine', requireAdminForMutation, async (req, res) => {
    try {
      const body = req.body as {
        activeEngine?: AuditEngineType;
        agyCli?: {
          binaryPath?: string;
          standardModel?: string;
          strictModel?: string;
          timeoutSec?: number;
          maxConcurrency?: number;
        };
        geminiApi?: { model?: string; apiKey?: string };
        openaiCompat?: { baseUrl?: string; model?: string; apiKey?: string };
      };
      const adminUser = (req as any).adminUser || 'admin';
      const saved = await saveRuleConfig(
        (curr) => ({
          ...curr,
          engineConfig: {
            activeEngine:
              body.activeEngine && ['agy-cli', 'gemini-api', 'openai-compat'].includes(body.activeEngine)
                ? body.activeEngine
                : curr.engineConfig.activeEngine,
            agyCli: {
              ...curr.engineConfig.agyCli,
              ...(body.agyCli || {}),
            },
            geminiApi: {
              model: body.geminiApi?.model ?? curr.engineConfig.geminiApi.model,
              apiKey:
                typeof body.geminiApi?.apiKey === 'string' && body.geminiApi.apiKey.trim()
                  ? body.geminiApi.apiKey.trim()
                  : curr.engineConfig.geminiApi.apiKey,
            },
            openaiCompat: {
              baseUrl: body.openaiCompat?.baseUrl ?? curr.engineConfig.openaiCompat.baseUrl,
              model: body.openaiCompat?.model ?? curr.engineConfig.openaiCompat.model,
              apiKey:
                typeof body.openaiCompat?.apiKey === 'string' && body.openaiCompat.apiKey.trim()
                  ? body.openaiCompat.apiKey.trim()
                  : curr.engineConfig.openaiCompat.apiKey,
            },
          },
        }),
        adminUser,
        '更新 AI 审图引擎配置',
      );
      clearExtractionCache();
      res.json({
        version: saved.version,
        updatedAt: saved.updatedAt,
        engineConfig: toPublicEngineConfig(saved.engineConfig),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '保存引擎配置失败' });
    }
  });

  app.get('/api/config/snapshots', async (_req, res) => {
    const snapshots = await listRuleSnapshots();
    res.json({ snapshots });
  });

  app.post('/api/config/snapshots/:id/restore', requireAdminForMutation, async (req, res) => {
    try {
      const adminUser = (req as any).adminUser || 'admin';
      const restored = await restoreRuleSnapshot(req.params.id, adminUser);
      clearExtractionCache();
      res.json({
        version: restored.version,
        updatedAt: restored.updatedAt,
        materialRules: restored.materialRules,
        coreModuleConfigs: restored.coreModuleConfigs,
        customRules: restored.customRules,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || '回滚规则快照失败' });
    }
  });

  // --- Audit History & Manual Sign-Off ---
  app.get('/api/history', async (_req, res) => {
    const history = await loadAuditHistory();
    res.json({ history });
  });

  app.patch('/api/history/:id/signoff', async (req, res) => {
    try {
      const signOff = req.body as ManualSignOff;
      if (!signOff || !['pending', 'approved', 'rejected', 'rework'].includes(signOff.decision)) {
        res.status(400).json({ error: '无效的人工签核结论。' });
        return;
      }
      const updated = await updateHistorySignOff(req.params.id, {
        decision: signOff.decision,
        reviewer: String(signOff.reviewer || '').trim(),
        note: String(signOff.note || '').trim(),
        signedAt: signOff.decision === 'pending' ? null : signOff.signedAt || new Date().toISOString(),
      });
      res.json({ ok: true, entry: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '保存人工签核失败' });
    }
  });

  // --- Primary Automated CAD PDF Audit API ---
  app.post('/api/audit', async (req, res) => {
    try {
      const report = await executeAuditPipeline(req.body as Partial<AuditRequestPayload>);
      res.json(report);
    } catch (err: any) {
      const statusCode = err instanceof AuditApiError ? err.statusCode : 500;
      console.error(`[POST /api/audit] (${statusCode}):`, err?.message || err);
      res.status(statusCode).json({
        error: err?.message || '自动审图服务处理异常，请稍后重试。',
      });
    }
  });

  // --- Streaming Progress Audit API (NDJSON) ---
  app.post('/api/audit/stream', async (req, res) => {
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify(payload)}\n`);
      }
    };

    try {
      const report = await executeAuditPipeline(
        req.body as Partial<AuditRequestPayload>,
        (stage, message) => writeEvent({ type: 'progress', stage, message }),
      );
      writeEvent({ type: 'result', report });
    } catch (err: any) {
      const statusCode = err instanceof AuditApiError ? err.statusCode : 500;
      console.error(`[POST /api/audit/stream] (${statusCode}):`, err?.message || err);
      writeEvent({
        type: 'error',
        statusCode,
        error: err?.message || '自动审图服务处理异常，请稍后重试。',
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  // --- Deterministic Local Rule Re-Evaluation ---
  app.post('/api/rules/re-evaluate', async (req, res) => {
    try {
      const persisted = await loadRuleConfig();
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
            : persisted.materialRules,
        customRules: Array.isArray(customRules) ? customRules : persisted.customRules,
        coreModuleConfigs: Array.isArray(coreModuleConfigs)
          ? coreModuleConfigs
          : persisted.coreModuleConfigs,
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

    // Auto-kill any stale Vite dev-mode Service Worker cached by browser before switching to production
    app.get('/dev-sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(
        `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => clients.forEach((c) => c.navigate(c.url)))
  );
});`,
      );
    });

    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-store');
          }
        },
      }),
    );

    // Only fallback non-asset navigation paths to index.html; missing JS/CSS/font files must 404
    app.get('*', (req, res) => {
      if (/\.[a-zA-Z0-9]{1,8}$/.test(req.path)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(
      `[机械设计PDF快捷审图] 服务已启动: http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'development'})`,
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
