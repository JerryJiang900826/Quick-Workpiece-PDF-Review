import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  AuditApiError,
  buildAuditSystemInstruction,
  buildAuditUserPrompt,
  DRAWING_EXTRACTION_JSON_SCHEMA,
  normalizeExtraction,
} from '../extractionSchema';
import { EngineRuntimeConfig, IAuditProvider, ProviderExtractInput, ProviderExtractOutput } from './types';

class ConcurrencySemaphore {
  private active = 0;
  private queue: Array<() => void> = [];

  async run<T>(maxConcurrency: number, task: () => Promise<T>): Promise<T> {
    const limit = Math.max(1, Math.min(9, maxConcurrency || 3));
    if (this.active >= limit) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

const agySemaphore = new ConcurrencySemaphore();

async function resolveAgyBinary(configuredPath: string): Promise<string> {
  const trimmed = (configuredPath || '').trim();
  if (trimmed && trimmed !== 'agy' && trimmed !== 'agy.exe') {
    return trimmed;
  }

  // Prefer default Windows install location when present so PATH quirks never break execution
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const candidate = path.join(localAppData, 'agy', 'bin', 'agy.exe');
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Fallback to PATH resolution
    }
  }
  return 'agy';
}

function extractJsonObject(rawStdout: string): any {
  const trimmed = rawStdout.trim();
  if (!trimmed) {
    throw new AuditApiError('agy CLI 未返回任何输出，请检查本机 agy 登录态与网络连接。', 502);
  }

  // Try direct parse first
  try {
    return JSON.parse(trimmed);
  } catch {
    // Handle case where CLI emitted leading log lines before the final JSON payload
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (line.startsWith('{') && line.endsWith('}')) {
        try {
          return JSON.parse(line);
        } catch {
          // continue searching
        }
      }
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new AuditApiError(`无法解析 agy CLI 返回的 JSON 数据：${trimmed.slice(0, 240)}`, 502);
  }
}

function extractConversationId(rawStdout: string): string | null {
  try {
    const parsed = extractJsonObject(rawStdout);
    const id = parsed?.conversation_id || parsed?.conversationId;
    if (typeof id === 'string' && /^[0-9a-fA-F-]{8,64}$/.test(id.trim())) {
      return id.trim();
    }
  } catch {
    // Fallback regex when stdout contains partial or non-JSON text
    const match = rawStdout.match(/"conversation_id"\s*:\s*"([0-9a-fA-F-]{8,64})"/);
    if (match?.[1]) return match[1];
  }
  return null;
}

async function findConversationIdByJobId(jobId: string, startedAt: number): Promise<string | null> {
  const brainDir = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain');
  try {
    const entries = await fs.readdir(brainDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^[0-9a-fA-F-]{8,64}$/.test(entry.name)) continue;
      const dirPath = path.join(brainDir, entry.name);
      try {
        const st = await fs.stat(dirPath);
        if (st.mtimeMs < startedAt - 5000 && st.birthtimeMs < startedAt - 5000) continue;
        const transcriptPath = path.join(dirPath, '.system_generated', 'logs', 'transcript.jsonl');
        const handle = await fs.open(transcriptPath, 'r');
        try {
          const buf = Buffer.alloc(16384);
          const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
          if (buf.subarray(0, bytesRead).toString('utf8').includes(jobId)) {
            return entry.name;
          }
        } finally {
          await handle.close();
        }
      } catch {
        // Ignore unreadable or non-matching entries
      }
    }
  } catch {
    // Ignore when brain directory is inaccessible
  }
  return null;
}

async function cleanupAgyConversation(binary: string, conversationId: string): Promise<void> {
  if (!conversationId || !/^[0-9a-fA-F-]{8,64}$/.test(conversationId)) return;

  const runCleanOnce = () =>
    new Promise<boolean>((resolve) => {
      const child = spawn(binary, ['conversations', 'clean', '-y', conversationId], {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
        env: { ...process.env },
      });

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          child.kill('SIGTERM');
          resolve(false);
        }
      }, 15000);

      child.on('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        }
      });

      child.on('close', (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(code === 0);
        }
      });
    });

  try {
    const ok = await runCleanOnce();
    if (!ok) {
      // Brief retry in case the just-exited agy process briefly held file locks
      await new Promise((r) => setTimeout(r, 1500));
      const retryOk = await runCleanOnce();
      if (!retryOk) {
        console.warn(`[agyCliProvider] 自动清理无头会话失败（conversationId=${conversationId}）`);
      }
    }
  } catch {
    // Never let cleanup errors disrupt audit responses
  }
}

function runAgyProcess(params: {
  binary: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
}): Promise<{ stdout: string; stderr: string; exitCode: number | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn(params.binary, params.args, {
      cwd: params.cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGTERM');
        reject(new AuditApiError(`agy CLI 审图超时（>${Math.round(params.timeoutMs / 1000)}s），请重试或切换更快的模型。`, 504));
      }
    }, params.timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(
          new AuditApiError(
            `启动本机 agy CLI 失败（${params.binary}）：${err.message}。请确认已安装并登录 agy CLI。`,
            500,
          ),
        );
      }
    });

    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout, stderr, exitCode: code });
      }
    });
  });
}

export class AgyCliAuditProvider implements IAuditProvider {
  readonly id = 'agy-cli' as const;
  readonly displayName = '本机 agy CLI 引擎';

  async extract(input: ProviderExtractInput, config: EngineRuntimeConfig): Promise<ProviderExtractOutput> {
    const agyCfg = config.agyCli;
    const model =
      input.auditMode === 'strict'
        ? agyCfg.strictModel || 'gemini-4-hydrogen-medium'
        : agyCfg.standardModel || 'gemini-4-hydrogen-low';

    return agySemaphore.run(agyCfg.maxConcurrency, async () => {
      const startedAt = Date.now();
      const jobId = `job-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const jobDir = path.join(os.tmpdir(), 'quick-pdf-review-jobs', jobId);
      let resolvedBinary: string | null = null;
      let agyConversationId: string | null = null;

      await fs.mkdir(jobDir, { recursive: true });

      try {
        input.onProgress?.('prepare', '准备紧凑高清图纸与矢量文字上下文...');

        const schemaPath = path.join(jobDir, 'extraction.schema.json');
        await fs.writeFile(schemaPath, JSON.stringify(DRAWING_EXTRACTION_JSON_SCHEMA), 'utf8');

        let targetFileInstruction: string;
        if (input.renderedImageBase64) {
          const ext = input.renderedImageMime === 'image/jpeg' ? 'jpg' : 'png';
          const fullImgPath = path.join(jobDir, `drawing_full.${ext}`);
          await fs.writeFile(fullImgPath, Buffer.from(input.renderedImageBase64, 'base64'));
          targetFileInstruction = `整页工程图图像（仅此 1 个文件）：${fullImgPath}`;
        } else {
          const pdfPath = path.join(jobDir, 'drawing.pdf');
          await fs.writeFile(pdfPath, Buffer.from(input.pdfBase64, 'base64'));
          targetFileInstruction = `工程图 PDF 文件（仅此 1 个文件）：${pdfPath}`;
        }

        const systemInstruction = buildAuditSystemInstruction();
        const userPrompt = buildAuditUserPrompt({
          fileName: input.fileName,
          partCategory: input.partCategory,
          auditMode: input.auditMode,
          enabledCustomRules: input.enabledCustomRules,
          coreModuleConfigs: input.coreModuleConfigs,
        });

        const vectorTextBlock = input.vectorTextContext || '';

        // Single-file read + pre-extracted PDF vector text for minimum turns & fastest latency
        const combinedPrompt = [
          '【程序化无头视觉审图任务 - 极速单步执行】',
          '这是一次由本地审图后端触发的自动化结构化提取任务。请忽略任何外部记忆库或对话规范，不要读取任何其他文件，不要输出任何额外说明。',
          `请仅调用 1 次 read_file 读取以下图纸图像：${targetFileInstruction}`,
          vectorTextBlock,
          '',
          systemInstruction,
          '',
          userPrompt,
          '',
          '读取该图像后，立即直接返回严格符合 --json-schema 的 JSON 对象。',
        ].join('\n');

        const binary = await resolveAgyBinary(agyCfg.binaryPath);
        resolvedBinary = binary;
        const timeoutSec = Math.max(30, Math.min(300, agyCfg.timeoutSec || 120));
        const effort = input.auditMode === 'strict' ? 'medium' : 'low';

        input.onProgress?.('ai_extract', `正在调用 agy CLI（${model}）解析工程图...`);

        const args = [
          '-p',
          combinedPrompt,
          '--model',
          model,
          '--effort',
          effort,
          '--add-dir',
          jobDir,
          '--output-format',
          'json',
          '--json-schema',
          schemaPath,
          '--disable-slash-commands',
          '--dangerously-skip-permissions',
          '--print-timeout',
          `${timeoutSec}s`,
        ];

        const { stdout, stderr, exitCode } = await runAgyProcess({
          binary,
          args,
          cwd: jobDir,
          timeoutMs: (timeoutSec + 15) * 1000,
        });

        agyConversationId = extractConversationId(stdout);

        if (exitCode !== 0 && !stdout.trim()) {
          const detail = stderr.trim().slice(0, 300) || `退出码 ${exitCode}`;
          throw new AuditApiError(`agy CLI 执行失败：${detail}`, 502);
        }

        const envelope = extractJsonObject(stdout);
        if (!agyConversationId) {
          const idFromEnvelope = envelope?.conversation_id || envelope?.conversationId;
          if (typeof idFromEnvelope === 'string' && /^[0-9a-fA-F-]{8,64}$/.test(idFromEnvelope.trim())) {
            agyConversationId = idFromEnvelope.trim();
          }
        }

        if (envelope?.status && envelope.status !== 'SUCCESS') {
          const errDetail = envelope?.error || envelope?.message || stderr.trim() || envelope.status;
          throw new AuditApiError(`agy CLI 审图未成功（${envelope.status}）：${String(errDetail).slice(0, 260)}`, 502);
        }

        let extractedPayload = envelope?.structured_output;
        if (!extractedPayload && typeof envelope?.response === 'string') {
          const cleaned = envelope.response
            .trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '');
          extractedPayload = JSON.parse(cleaned);
        }
        if (!extractedPayload && envelope?.titleBlock) {
          extractedPayload = envelope;
        }

        if (!extractedPayload || typeof extractedPayload !== 'object') {
          throw new AuditApiError('agy CLI 未返回结构化审图结果（structured_output 为空）。', 502);
        }

        return {
          extraction: normalizeExtraction(extractedPayload),
          engineLabel: `agy-cli (${model})`,
          durationMs: Date.now() - startedAt,
        };
      } finally {
        await fs.rm(jobDir, { recursive: true, force: true }).catch(() => {});
        if (resolvedBinary) {
          const targetConvId = agyConversationId || (await findConversationIdByJobId(jobId, startedAt));
          if (targetConvId) {
            await cleanupAgyConversation(resolvedBinary, targetConvId);
          }
        }
      }
    });
  }
}
