import fs from 'fs/promises';
import path from 'path';
import {
  AuditHistoryEntry,
  CoreModuleConfig,
  CustomAuditRule,
  EnginePublicConfig,
  ManualSignOff,
  MaterialRule,
  RulesSnapshotMeta,
} from '../shared/auditTypes';
import {
  DEFAULT_CORE_MODULE_CONFIGS,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_MATERIAL_RULES,
  mergeCoreModuleConfigs,
  normalizeMaterialRules,
} from '../shared/ruleEngine';
import { EngineRuntimeConfig } from './providers/types';

/**
 * 默认规则种子版本。种子版本升高时，loadRuleConfig 会一次性把新增的默认材质补进已有的 data/rules.json，
 * 之后不再重复补入，因此管理员删除这些材质不会被还原。
 *  v2 (V2.0.0): 新增 SPCC / A7075 / 镀锌板
 */
export const RULES_SEED_VERSION = 2;
const V2_SEED_MATERIAL_IDS = ['mat-spcc', 'mat-a7075', 'mat-galvanized'];

export interface PersistedRuleConfig {
  /** 种子版本（缺省视为 1，即 V2.0.0 之前创建的规则文件） */
  seedVersion?: number;
  version: number;
  updatedAt: string;
  updatedBy: string;
  materialRules: MaterialRule[];
  coreModuleConfigs: CoreModuleConfig[];
  customRules: CustomAuditRule[];
  engineConfig: EngineRuntimeConfig;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const RULES_FILE = path.join(DATA_DIR, 'rules.json');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');
const MAX_SNAPSHOTS = 20;
const MAX_HISTORY_ITEMS = 200;

export function getDefaultEngineConfig(): EngineRuntimeConfig {
  return {
    activeEngine: (process.env.AUDIT_ENGINE as EngineRuntimeConfig['activeEngine']) || 'agy-cli',
    agyCli: {
      binaryPath: process.env.AGY_BIN_PATH || 'agy',
      standardModel: process.env.AGY_STANDARD_MODEL || 'gemini-4-hydrogen-low',
      strictModel: process.env.AGY_STRICT_MODEL || 'gemini-4-hydrogen-medium',
      timeoutSec: Number(process.env.AGY_TIMEOUT_SEC) || 120,
      maxConcurrency: Number(process.env.AGY_MAX_CONCURRENCY) || 3,
    },
    geminiApi: {
      apiKey: undefined,
      model: process.env.GEMINI_AUDIT_MODEL || 'gemini-2.5-flash',
    },
    openaiCompat: {
      baseUrl: process.env.OPENAI_COMPAT_BASE_URL || '',
      apiKey: undefined,
      model: process.env.OPENAI_COMPAT_MODEL || '',
    },
  };
}

function createDefaultConfig(): PersistedRuleConfig {
  return {
    seedVersion: RULES_SEED_VERSION,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
    materialRules: normalizeMaterialRules(DEFAULT_MATERIAL_RULES),
    coreModuleConfigs: mergeCoreModuleConfigs(DEFAULT_CORE_MODULE_CONFIGS),
    customRules: [...DEFAULT_CUSTOM_RULES],
    engineConfig: getDefaultEngineConfig(),
  };
}

async function ensureDirs(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(SNAPSHOTS_DIR, { recursive: true });
}

export function toPublicEngineConfig(cfg: EngineRuntimeConfig): EnginePublicConfig {
  return {
    activeEngine: cfg.activeEngine,
    agyCli: { ...cfg.agyCli },
    geminiApi: {
      model: cfg.geminiApi.model,
      hasApiKey: Boolean(cfg.geminiApi.apiKey || process.env.GEMINI_API_KEY),
    },
    openaiCompat: {
      baseUrl: cfg.openaiCompat.baseUrl,
      model: cfg.openaiCompat.model,
      hasApiKey: Boolean(cfg.openaiCompat.apiKey || process.env.OPENAI_COMPAT_API_KEY),
    },
  };
}

export async function loadRuleConfig(): Promise<PersistedRuleConfig> {
  await ensureDirs();
  try {
    const raw = await fs.readFile(RULES_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedRuleConfig>;
    const defaults = createDefaultConfig();
    const parsedSeed = Number(parsed.seedVersion) || 1;
    let materialRules =
      Array.isArray(parsed.materialRules) && parsed.materialRules.length > 0
        ? normalizeMaterialRules(parsed.materialRules)
        : defaults.materialRules;
    let seedMigrated = false;
    if (parsedSeed < RULES_SEED_VERSION) {
      // 一次性补入 V2.0.0 新增材质（已存在同 id 或同牌号则跳过，不覆盖管理员已有设置）
      const existingIds = new Set(materialRules.map((m) => m.id));
      const existingCodes = new Set(materialRules.map((m) => m.materialCode.trim().toUpperCase()));
      const toAdd = normalizeMaterialRules(
        DEFAULT_MATERIAL_RULES.filter(
          (m) =>
            V2_SEED_MATERIAL_IDS.includes(m.id) &&
            !existingIds.has(m.id) &&
            !existingCodes.has(m.materialCode.trim().toUpperCase()),
        ),
      );
      materialRules = [...materialRules, ...toAdd];
      seedMigrated = true;
    }
    const loaded: PersistedRuleConfig = {
      seedVersion: Math.max(parsedSeed, RULES_SEED_VERSION),
      version: Number(parsed.version) || 1,
      updatedAt: parsed.updatedAt || defaults.updatedAt,
      updatedBy: parsed.updatedBy || 'system',
      materialRules,
      coreModuleConfigs: mergeCoreModuleConfigs(parsed.coreModuleConfigs),
      customRules: Array.isArray(parsed.customRules) ? parsed.customRules : defaults.customRules,
      engineConfig: {
        activeEngine: parsed.engineConfig?.activeEngine || defaults.engineConfig.activeEngine,
        agyCli: {
          ...defaults.engineConfig.agyCli,
          ...(parsed.engineConfig?.agyCli || {}),
        },
        geminiApi: {
          ...defaults.engineConfig.geminiApi,
          ...(parsed.engineConfig?.geminiApi || {}),
        },
        openaiCompat: {
          ...defaults.engineConfig.openaiCompat,
          ...(parsed.engineConfig?.openaiCompat || {}),
        },
      },
    };
    if (seedMigrated) {
      // 迁移前先留一份快照，便于管理员回滚
      await createSnapshot(
        { ...loaded, seedVersion: parsedSeed, materialRules: normalizeMaterialRules(parsed.materialRules || []) } as PersistedRuleConfig,
        'system',
        'V2.0.0 升级：补入 SPCC / A7075 / 镀锌板（迁移前备份）',
      ).catch(() => {});
      await fs.writeFile(RULES_FILE, JSON.stringify(loaded, null, 2), 'utf8');
    }
    return loaded;
  } catch {
    const initial = createDefaultConfig();
    await fs.writeFile(RULES_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
}

async function createSnapshot(prev: PersistedRuleConfig, updatedBy: string, reason: string): Promise<void> {
  await ensureDirs();
  const id = `snap-${Date.now()}`;
  const snapshotPayload = {
    meta: {
      id,
      createdAt: new Date().toISOString(),
      updatedBy,
      reason,
    } satisfies RulesSnapshotMeta,
    config: prev,
  };
  await fs.writeFile(path.join(SNAPSHOTS_DIR, `${id}.json`), JSON.stringify(snapshotPayload, null, 2), 'utf8');

  const files = (await fs.readdir(SNAPSHOTS_DIR))
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse();

  for (const stale of files.slice(MAX_SNAPSHOTS)) {
    await fs.unlink(path.join(SNAPSHOTS_DIR, stale)).catch(() => {});
  }
}

export async function saveRuleConfig(
  updater: (current: PersistedRuleConfig) => PersistedRuleConfig,
  updatedBy: string,
  reason: string,
): Promise<PersistedRuleConfig> {
  const current = await loadRuleConfig();
  await createSnapshot(current, updatedBy, reason);
  const next: PersistedRuleConfig = {
    ...updater(current),
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  await fs.writeFile(RULES_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export async function listRuleSnapshots(): Promise<RulesSnapshotMeta[]> {
  await ensureDirs();
  const files = (await fs.readdir(SNAPSHOTS_DIR))
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse();

  const metas: RulesSnapshotMeta[] = [];
  for (const file of files) {
    try {
      const raw = await fs.readFile(path.join(SNAPSHOTS_DIR, file), 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed?.meta) metas.push(parsed.meta);
    } catch {
      // Ignore malformed snapshots
    }
  }
  return metas;
}

export async function restoreRuleSnapshot(snapshotId: string, restoredBy: string): Promise<PersistedRuleConfig> {
  const safeId = snapshotId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = path.join(SNAPSHOTS_DIR, `${safeId}.json`);
  const raw = await fs.readFile(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed?.config) {
    throw new Error('快照文件结构无效');
  }
  const restored = parsed.config as PersistedRuleConfig;
  return saveRuleConfig(
    (curr) => ({
      ...curr,
      materialRules: normalizeMaterialRules(restored.materialRules),
      coreModuleConfigs: mergeCoreModuleConfigs(restored.coreModuleConfigs),
      customRules: Array.isArray(restored.customRules) ? restored.customRules : curr.customRules,
    }),
    restoredBy,
    `从快照 ${safeId} 回滚规则`,
  );
}

export async function loadAuditHistory(): Promise<AuditHistoryEntry[]> {
  await ensureDirs();
  try {
    const raw = await fs.readFile(HISTORY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function appendAuditHistory(entry: AuditHistoryEntry): Promise<void> {
  const list = await loadAuditHistory();
  const filtered = list.filter((item) => item.id !== entry.id);
  const next = [entry, ...filtered].slice(0, MAX_HISTORY_ITEMS);
  await fs.writeFile(HISTORY_FILE, JSON.stringify(next, null, 2), 'utf8');
}

export async function updateHistorySignOff(id: string, signOff: ManualSignOff): Promise<AuditHistoryEntry | null> {
  const list = await loadAuditHistory();
  let updated: AuditHistoryEntry | null = null;
  const next = list.map((item) => {
    if (item.id !== id) return item;
    updated = { ...item, manualSignOff: signOff };
    return updated;
  });
  if (updated) {
    await fs.writeFile(HISTORY_FILE, JSON.stringify(next, null, 2), 'utf8');
  }
  return updated;
}
