import fs from 'fs';
import path from 'path';
import { CoreModuleConfig, CustomAuditRule, MaterialRule, RulesSnapshot } from '../shared/auditTypes';
import {
  DEFAULT_CORE_MODULE_CONFIGS,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_MATERIAL_RULES,
  mergeCoreModuleConfigs,
  normalizeMaterialRules,
} from '../shared/ruleEngine';

/**
 * 审图规则的服务端存储（V2.0.0）
 * 规则只保存在服务端 data/rules.json，只有管理员可读取与修改；
 * 审图与重算接口一律使用这里的规则，不再信任客户端传入的规则。
 */

/** 当前种子版本：2 = 在 1.x 数据上一次性补入 SPCC / A7075 / 镀锌板 */
export const RULES_SEED_VERSION = 2;
const MAX_ITEMS = 500;

export type { RulesSnapshot };

export interface RulesInput {
  materialRules?: unknown;
  coreModuleConfigs?: unknown;
  customRules?: unknown;
}

export class RulesValidationError extends Error {}

function dataDir(): string {
  return process.env.RULES_DATA_DIR
    ? path.resolve(process.env.RULES_DATA_DIR)
    : path.resolve(process.cwd(), 'data');
}

function rulesFile(): string {
  return path.join(dataDir(), 'rules.json');
}

function defaultSnapshot(): RulesSnapshot {
  return {
    materialRules: DEFAULT_MATERIAL_RULES,
    coreModuleConfigs: DEFAULT_CORE_MODULE_CONFIGS,
    customRules: DEFAULT_CUSTOM_RULES,
    seedVersion: RULES_SEED_VERSION,
    revision: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateMaterialRules(input: unknown): MaterialRule[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_ITEMS) {
    throw new RulesValidationError('材质规范必须是 1~500 条的数组。');
  }
  const ids = new Set<string>();
  for (const r of input) {
    if (!isObject(r) || typeof r.id !== 'string' || !r.id || typeof r.materialCode !== 'string' || !r.materialCode.trim()) {
      throw new RulesValidationError('材质规范缺少 id 或材质牌号。');
    }
    if (ids.has(r.id)) throw new RulesValidationError(`材质规范 id 重复：${r.id}`);
    ids.add(r.id);
  }
  return normalizeMaterialRules(input as MaterialRule[]);
}

function validateCustomRules(input: unknown): CustomAuditRule[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) {
    throw new RulesValidationError('扩展规则必须是数组且不超过 500 条。');
  }
  for (const r of input) {
    if (!isObject(r) || typeof r.id !== 'string' || typeof r.code !== 'string' || typeof r.name !== 'string') {
      throw new RulesValidationError('扩展规则缺少 id / code / name。');
    }
  }
  return input as CustomAuditRule[];
}

function validateCoreConfigs(input: unknown): CoreModuleConfig[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) {
    throw new RulesValidationError('核心模块配置必须是数组。');
  }
  for (const r of input) {
    if (!isObject(r) || typeof r.id !== 'string' || typeof r.ruleCode !== 'string') {
      throw new RulesValidationError('核心模块配置缺少 id / ruleCode。');
    }
  }
  return mergeCoreModuleConfigs(input as CoreModuleConfig[]);
}

let cache: RulesSnapshot | null = null;

function readFromDisk(): RulesSnapshot {
  const file = rulesFile();
  if (!fs.existsSync(file)) return defaultSnapshot();
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<RulesSnapshot>;
  const base = defaultSnapshot();

  let materials = Array.isArray(raw.materialRules) && raw.materialRules.length > 0
    ? normalizeMaterialRules(raw.materialRules)
    : base.materialRules;

  // 一次性升级：旧数据补入 V2 新增材质（之后管理员删除不会再被补回）
  if ((raw.seedVersion ?? 1) < RULES_SEED_VERSION) {
    const have = new Set(materials.map((m) => m.id));
    materials = [...materials, ...DEFAULT_MATERIAL_RULES.filter((m) => !have.has(m.id))];
  }

  return {
    materialRules: materials,
    coreModuleConfigs: mergeCoreModuleConfigs(
      Array.isArray(raw.coreModuleConfigs) ? raw.coreModuleConfigs : base.coreModuleConfigs,
    ),
    customRules: Array.isArray(raw.customRules) ? raw.customRules : base.customRules,
    seedVersion: RULES_SEED_VERSION,
    revision: typeof raw.revision === 'number' ? raw.revision : 0,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
  };
}

export function loadRules(): RulesSnapshot {
  if (cache) return cache;
  try {
    cache = readFromDisk();
  } catch (err) {
    // 规则文件损坏时不能静默回退到默认规则（会让审图结果悄悄变化），直接抛错由接口返回 500
    throw new Error(`规则文件读取失败（${rulesFile()}）：${(err as Error).message}`);
  }
  return cache;
}

export function saveRules(input: RulesInput): RulesSnapshot {
  const current = loadRules();
  const next: RulesSnapshot = {
    materialRules: input.materialRules !== undefined ? validateMaterialRules(input.materialRules) : current.materialRules,
    coreModuleConfigs:
      input.coreModuleConfigs !== undefined ? validateCoreConfigs(input.coreModuleConfigs) : current.coreModuleConfigs,
    customRules: input.customRules !== undefined ? validateCustomRules(input.customRules) : current.customRules,
    seedVersion: RULES_SEED_VERSION,
    revision: current.revision + 1,
    updatedAt: new Date().toISOString(),
  };

  fs.mkdirSync(dataDir(), { recursive: true });
  const file = rulesFile();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, file); // 原子替换，避免写到一半断电留下半个文件
  cache = next;
  return next;
}

/** 仅供测试：清空内存缓存 */
export function resetRulesCacheForTests(): void {
  cache = null;
}
