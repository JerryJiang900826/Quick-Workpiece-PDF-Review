import crypto from 'crypto';
import { AuditEngineType, DrawingExtractionResult } from '../../shared/auditTypes';
import { AuditApiError } from '../extractionSchema';
import { AgyCliAuditProvider } from './agyCliProvider';
import { GeminiApiAuditProvider } from './geminiApiProvider';
import { OpenAiCompatAuditProvider } from './openaiCompatProvider';
import { EngineRuntimeConfig, IAuditProvider, ProviderExtractInput, ProviderExtractOutput } from './types';

const providerRegistry = new Map<AuditEngineType, IAuditProvider>();

function registerProvider(provider: IAuditProvider) {
  providerRegistry.set(provider.id, provider);
}

registerProvider(new AgyCliAuditProvider());
registerProvider(new GeminiApiAuditProvider());
registerProvider(new OpenAiCompatAuditProvider());

export function getRegisteredProviders(): Array<{ id: AuditEngineType; displayName: string }> {
  return Array.from(providerRegistry.values()).map((p) => ({
    id: p.id,
    displayName: p.displayName,
  }));
}

interface CacheEntry {
  extraction: DrawingExtractionResult;
  engineLabel: string;
  cachedAt: number;
}

const extractionCache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 50;

function computeCacheKey(engine: AuditEngineType, input: ProviderExtractInput): string {
  const hash = crypto.createHash('sha256');
  hash.update(engine);
  hash.update('|');
  hash.update(input.auditMode);
  hash.update('|');
  hash.update(input.partCategory);
  hash.update('|');
  hash.update(input.pdfBase64);
  hash.update('|');
  hash.update(
    JSON.stringify(
      input.enabledCustomRules.map((r) => [r.id, r.promptInstruction, r.applicableCategories]),
    ),
  );
  hash.update('|');
  hash.update(
    JSON.stringify(
      (input.coreModuleConfigs ?? []).map((m) => [m.id, m.enabled, m.customGuidance]),
    ),
  );
  return hash.digest('hex');
}

export function clearExtractionCache(): void {
  extractionCache.clear();
}

export async function runDrawingExtraction(params: {
  input: ProviderExtractInput;
  config: EngineRuntimeConfig;
  engineOverride?: AuditEngineType;
  skipCache?: boolean;
}): Promise<ProviderExtractOutput & { cached: boolean }> {
  const engineId: AuditEngineType = params.engineOverride || params.config.activeEngine || 'agy-cli';
  const provider = providerRegistry.get(engineId);
  if (!provider) {
    throw new AuditApiError(`未注册的审图引擎类型：${engineId}`, 400);
  }

  const cacheKey = computeCacheKey(engineId, params.input);
  if (!params.skipCache) {
    const hit = extractionCache.get(cacheKey);
    if (hit) {
      params.input.onProgress?.('cache', '命中本地结果缓存，直接返回提取数据...');
      return {
        extraction: structuredClone(hit.extraction),
        engineLabel: hit.engineLabel,
        durationMs: 0,
        cached: true,
      };
    }
  }

  const output = await provider.extract(params.input, params.config);

  if (extractionCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = extractionCache.keys().next().value;
    if (oldestKey) extractionCache.delete(oldestKey);
  }
  extractionCache.set(cacheKey, {
    extraction: structuredClone(output.extraction),
    engineLabel: output.engineLabel,
    cachedAt: Date.now(),
  });

  return { ...output, cached: false };
}
