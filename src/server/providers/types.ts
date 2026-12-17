import {
  AuditEngineType,
  AuditMode,
  CoreModuleConfig,
  CustomAuditRule,
  DrawingExtractionResult,
  PartCategory,
} from '../../shared/auditTypes';

export interface ProviderExtractInput {
  fileName: string;
  pdfBase64: string;
  renderedImageBase64?: string;
  renderedImageMime?: 'image/jpeg' | 'image/png';
  vectorTextContext?: string;
  partCategory: PartCategory;
  auditMode: AuditMode;
  enabledCustomRules: CustomAuditRule[];
  coreModuleConfigs?: CoreModuleConfig[];
  onProgress?: (stage: string, message: string) => void;
}

export interface ProviderExtractOutput {
  extraction: DrawingExtractionResult;
  engineLabel: string;
  durationMs: number;
}

export interface EngineRuntimeConfig {
  activeEngine: AuditEngineType;
  agyCli: {
    binaryPath: string;
    standardModel: string;
    strictModel: string;
    timeoutSec: number;
    maxConcurrency: number;
  };
  geminiApi: {
    apiKey?: string;
    model: string;
  };
  openaiCompat: {
    baseUrl: string;
    apiKey?: string;
    model: string;
  };
}

export interface IAuditProvider {
  readonly id: AuditEngineType;
  readonly displayName: string;
  extract(input: ProviderExtractInput, config: EngineRuntimeConfig): Promise<ProviderExtractOutput>;
}
