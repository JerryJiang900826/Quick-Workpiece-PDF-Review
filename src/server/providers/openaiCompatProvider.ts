import {
  AuditApiError,
  buildAuditSystemInstruction,
  buildAuditUserPrompt,
  DRAWING_EXTRACTION_JSON_SCHEMA,
  normalizeExtraction,
} from '../extractionSchema';
import { EngineRuntimeConfig, IAuditProvider, ProviderExtractInput, ProviderExtractOutput } from './types';

/**
 * Extensible OpenAI-compatible Vision Provider.
 * Supports domestic / self-hosted VLMs (Qwen-VL, GLM-4V, vLLM, OneAPI, etc.).
 */
export class OpenAiCompatAuditProvider implements IAuditProvider {
  readonly id = 'openai-compat' as const;
  readonly displayName = 'OpenAI 兼容视觉 API';

  async extract(input: ProviderExtractInput, config: EngineRuntimeConfig): Promise<ProviderExtractOutput> {
    const startedAt = Date.now();
    const cfg = config.openaiCompat;
    const apiKey = cfg.apiKey || process.env.OPENAI_COMPAT_API_KEY || '';
    const baseUrl = (cfg.baseUrl || process.env.OPENAI_COMPAT_BASE_URL || '').replace(/\/+$/, '');
    const model = cfg.model || process.env.OPENAI_COMPAT_MODEL || '';

    if (!baseUrl || !model) {
      throw new AuditApiError(
        'OpenAI 兼容视觉引擎尚未配置 Base URL 或模型名，请在管理员设置中配置后再切换。',
        400,
      );
    }
    if (!input.renderedImageBase64) {
      throw new AuditApiError('OpenAI 兼容视觉引擎需要渲染后的图面 PNG（renderedImageBase64）。', 400);
    }

    input.onProgress?.('ai_extract', `正在调用兼容视觉接口（${model}）解析工程图...`);

    const mime = input.renderedImageMime || 'image/png';
    const userContent: any[] = [
      {
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${input.renderedImageBase64}`, detail: 'high' },
      },
      {
        type: 'text',
        text:
          buildAuditUserPrompt({
            fileName: input.fileName,
            partCategory: input.partCategory,
            auditMode: input.auditMode,
            enabledCustomRules: input.enabledCustomRules,
            coreModuleConfigs: input.coreModuleConfigs,
          }) +
          (input.vectorTextContext || '') +
          `\n\n请仅输出严格符合以下 JSON Schema 的纯 JSON（不要包含 Markdown 代码块）：\n${JSON.stringify(
            DRAWING_EXTRACTION_JSON_SCHEMA,
          )}`,
      },
    ];

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildAuditSystemInstruction() },
          { role: 'user', content: userContent },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new AuditApiError(`兼容视觉接口返回异常 (${response.status})：${errText.slice(0, 240)}`, response.status);
    }

    const data: any = await response.json();
    const rawContent = String(data?.choices?.[0]?.message?.content ?? '').trim();
    if (!rawContent) {
      throw new AuditApiError('兼容视觉接口未返回有效内容。', 502);
    }

    const cleaned = rawContent.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    const parsed = JSON.parse(cleaned);
    return {
      extraction: normalizeExtraction(parsed),
      engineLabel: `openai-compat (${model})`,
      durationMs: Date.now() - startedAt,
    };
  }
}
