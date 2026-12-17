import { extractDrawingWithGemini } from '../geminiAudit';
import { EngineRuntimeConfig, IAuditProvider, ProviderExtractInput, ProviderExtractOutput } from './types';

export class GeminiApiAuditProvider implements IAuditProvider {
  readonly id = 'gemini-api' as const;
  readonly displayName = 'Gemini API 直连引擎';

  async extract(input: ProviderExtractInput, config: EngineRuntimeConfig): Promise<ProviderExtractOutput> {
    const startedAt = Date.now();
    const prevKey = process.env.GEMINI_API_KEY;
    if (config.geminiApi.apiKey) {
      process.env.GEMINI_API_KEY = config.geminiApi.apiKey;
    }

    input.onProgress?.('ai_extract', `正在调用 Gemini API（${config.geminiApi.model || '默认模型'}）解析工程图...`);

    try {
      const extraction = await extractDrawingWithGemini({
        fileName: input.fileName,
        pdfBase64: input.pdfBase64,
        renderedImageBase64: input.renderedImageBase64,
        partCategory: input.partCategory,
        auditMode: input.auditMode,
        enabledCustomRules: input.enabledCustomRules,
        coreModuleConfigs: input.coreModuleConfigs,
      });

      return {
        extraction,
        engineLabel: `gemini-api (${config.geminiApi.model || 'default'})`,
        durationMs: Date.now() - startedAt,
      };
    } finally {
      if (config.geminiApi.apiKey) {
        if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = prevKey;
      }
    }
  }
}
