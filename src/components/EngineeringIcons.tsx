import React from 'react';

interface IconProps {
  className?: string;
}

/*
 * Restrained Skeuomorphic Engineering Icon Set (JLC-inspired clarity × Apple/Xiaomi 3-tone harmony)
 * Unified Palette: Obsidian Slate #1E293B · Titanium Silver #E2E8F0/#94A3B8 · Vibrant Orange #2D5BFF · Crisp Slate-Blue #3B82F6
 */

/** 米家科技简洁风品牌图标 — 中文「审图」首字母 ST */
export const BrandLogoST: React.FC<IconProps> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 512 512" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="brandStBg" x1="12%" y1="4%" x2="88%" y2="96%">
        <stop offset="0%" stopColor="#FF8524" />
        <stop offset="52%" stopColor="#2D5BFF" />
        <stop offset="100%" stopColor="#E85300" />
      </linearGradient>
      <radialGradient id="brandStGlow" cx="26%" cy="16%" r="64%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.24" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect width="512" height="512" rx="116" fill="url(#brandStBg)" />
    <rect width="512" height="512" rx="116" fill="url(#brandStGlow)" />
    <g fill="none" stroke="#FFFFFF" strokeWidth="44" strokeLinecap="round" strokeLinejoin="round">
      <path d="M 218 174 H 158 A 41 41 0 0 0 158 256 H 180 A 41 41 0 0 1 180 338 H 116" />
      <path d="M 284 174 H 396" />
      <path d="M 340 174 V 338" />
    </g>
    <circle cx="396" cy="336" r="22" fill="#FFFFFF" fillOpacity="0.92" />
  </svg>
);

/** 工程蓝图审图（拟物图纸 + 放大镜） */
export const IconReviewBlueprint: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="2.5" y="3" width="14.5" height="18" rx="3" fill="#F1F5F9" stroke="#1E293B" strokeWidth="1.4" />
    <path d="M5.5 7.5H14M5.5 11H11M5.5 14.5H9.5" stroke="#475569" strokeWidth="1.5" strokeLinecap="round" />
    <rect x="5.5" y="16.8" width="4.2" height="1.8" rx="0.9" fill="#2D5BFF" />
    <circle cx="16.5" cy="15.5" r="4.5" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.5" />
    <circle cx="16.5" cy="15.5" r="2.2" fill="#2D5BFF" fillOpacity="0.22" />
    <path d="M19.8 18.8L22 21" stroke="#2D5BFF" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

/** 材质工艺矩阵（金属规格卡） */
export const IconMaterialPalette: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="2.5" y="4" width="19" height="16" rx="3" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.4" />
    <rect x="2.5" y="4" width="19" height="4.8" rx="2.5" fill="#334155" stroke="#1E293B" strokeWidth="1.4" />
    <rect x="5" y="11" width="4" height="2.6" rx="0.9" fill="#2D5BFF" />
    <rect x="10.5" y="11" width="8.5" height="2.6" rx="0.9" fill="#CBD5E1" />
    <rect x="5" y="15.2" width="4" height="2.6" rx="0.9" fill="#64748B" />
    <rect x="10.5" y="15.2" width="8.5" height="2.6" rx="0.9" fill="#E2E8F0" />
  </svg>
);

/** 审图规则与扩展接口（精密金属齿轮） */
export const IconRuleGears: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M10.2 2.8H11.8L12.4 5.1C13.1 5.3 13.7 5.6 14.3 6L16.4 4.8L17.6 6L16.4 8.1C16.8 8.7 17.1 9.3 17.3 10L19.6 10.6V12.2L17.3 12.8C17.1 13.5 16.8 14.1 16.4 14.7L17.6 16.8L16.4 18L14.3 16.8C13.7 17.2 13.1 17.5 12.4 17.7L11.8 20H10.2L9.6 17.7C8.9 17.5 8.3 17.2 7.7 16.8L5.6 18L4.4 16.8L5.6 14.7C5.2 14.1 4.9 13.5 4.7 12.8L2.4 12.2V10.6L4.7 10C4.9 9.3 5.2 8.7 5.6 8.1L4.4 6L5.6 4.8L7.7 6C8.3 5.6 8.9 5.3 9.6 5.1L10.2 2.8Z"
      fill="#E2E8F0"
      stroke="#1E293B"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    <circle cx="11" cy="11.4" r="3.1" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.35" />
    <circle cx="18.2" cy="18.2" r="3.4" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.3" />
    <path d="M16.9 18.2L17.8 19.1L19.7 17.2" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 9 图批量并发审核（3x3 钛银格 + 活力蓝闪电） */
export const IconBatchNine: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="2.5" y="2.5" width="5" height="5" rx="1.5" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="9.5" y="2.5" width="5" height="5" rx="1.5" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="16.5" y="2.5" width="5" height="5" rx="1.5" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="2.5" y="9.5" width="5" height="5" rx="1.5" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="9.5" y="9.5" width="5" height="5" rx="1.5" fill="#CFDAFF" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="16.5" y="9.5" width="5" height="5" rx="1.5" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="2.5" y="16.5" width="5" height="5" rx="1.5" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="9.5" y="16.5" width="5" height="5" rx="1.5" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.25" />
    <path d="M18.8 14.4L15.8 19H18.4L17.4 22.5L21.4 17.4H18.7L18.8 14.4Z" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.15" strokeLinejoin="round" />
  </svg>
);

/** 单图 AI 审图（启动标） */
export const IconSingleAudit: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.35" />
    <circle cx="12" cy="12" r="6.2" fill="#FFFFFF" />
    <path d="M10.4 9L15.8 12L10.4 15V9Z" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.15" strokeLinejoin="round" />
  </svg>
);

/** 手动审核（写字板 + 蓝笔） */
export const IconManualClipboard: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="14" height="17.5" rx="2.8" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.4" />
    <rect x="7.5" y="2.2" width="7" height="3.2" rx="1.4" fill="#94A3B8" stroke="#1E293B" strokeWidth="1.3" />
    <path d="M7.2 10.2L8.6 11.6L11.2 9" stroke="#10B981" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M7.2 15.2H12.5" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M14.2 19.2L19.6 13.8L21.6 15.8L16.2 21.2L13.5 21.8L14.2 19.2Z" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.25" strokeLinejoin="round" />
  </svg>
);

/** 手动圈选标注（虚线框 + 蓝箭） */
export const IconBoxAnnotate: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="3" y="4" width="15" height="13" rx="2.5" fill="#E4EAFF" stroke="#2D5BFF" strokeWidth="1.6" strokeDasharray="3 2" />
    <circle cx="10.5" cy="10.5" r="2" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.3" />
    <path d="M10.5 7V14M7 10.5H14" stroke="#2D5BFF" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M15.8 15.8L21.2 18L18.4 19L17.4 21.8L15.8 15.8Z" fill="#1E293B" stroke="#FFFFFF" strokeWidth="1.1" strokeLinejoin="round" />
  </svg>
);

/** 九宫格多图看板切换（克制双色） */
export const IconGridNineView: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="3" y="3" width="5" height="5" rx="1.5" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="9.5" y="3" width="5" height="5" rx="1.5" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="16" y="3" width="5" height="5" rx="1.5" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="3" y="9.5" width="5" height="5" rx="1.5" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="9.5" y="9.5" width="5" height="5" rx="1.5" fill="#CBD5E1" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="16" y="9.5" width="5" height="5" rx="1.5" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="3" y="16" width="5" height="5" rx="1.5" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="9.5" y="16" width="5" height="5" rx="1.5" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.25" />
    <rect x="16" y="16" width="5" height="5" rx="1.5" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.25" />
  </svg>
);

/** 导入 PDF 图纸（白页红标 + 蓝上传箭） */
export const IconUploadPdf: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5 3.5H14.5L19 8V20.5H5V3.5Z" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M14.5 3.5V8H19" fill="#CBD5E1" stroke="#1E293B" strokeWidth="1.3" strokeLinejoin="round" />
    <rect x="3" y="11" width="11.5" height="6" rx="1.8" fill="#E53935" stroke="#1E293B" strokeWidth="1.2" />
    <text x="8.75" y="15.3" textAnchor="middle" fill="#FFFFFF" fontSize="4.6" fontWeight="700" fontFamily="monospace">
      PDF
    </text>
    <circle cx="17.5" cy="17.5" r="4" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.25" />
    <path d="M17.5 19.3V15.7M15.9 17.2L17.5 15.6L19.1 17.2" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 自动识别零件（精密校准环） */
export const IconPartAuto: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" stroke="#475569" strokeWidth="2.2" strokeDasharray="16 8" />
    <circle cx="12" cy="12" r="3.6" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.3" />
  </svg>
);

/** 车床件（银灰台阶回转轴 + 红中心线） */
export const IconPartLathe: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="2.5" y="8" width="5" height="8" rx="1.2" fill="#CBD5E1" stroke="#1E293B" strokeWidth="1.4" />
    <rect x="7.5" y="5" width="9" height="14" rx="1.5" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.4" />
    <rect x="16.5" y="8.5" width="5" height="7" rx="1.2" fill="#CBD5E1" stroke="#1E293B" strokeWidth="1.4" />
    <path d="M1.5 12H22.5" stroke="#2D5BFF" strokeWidth="1.35" strokeDasharray="2.5 1.8" />
  </svg>
);

/** CNC 机加工件（带沉孔与腔体的钛银铝块） */
export const IconPartCnc: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="15" rx="2.8" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.4" />
    <rect x="7" y="8" width="10" height="8" rx="1.8" fill="#94A3B8" stroke="#1E293B" strokeWidth="1.3" />
    <circle cx="5.5" cy="7" r="1.2" fill="#2D5BFF" />
    <circle cx="18.5" cy="7" r="1.2" fill="#2D5BFF" />
    <circle cx="5.5" cy="17" r="1.2" fill="#2D5BFF" />
    <circle cx="18.5" cy="17" r="1.2" fill="#2D5BFF" />
  </svg>
);

/** 钣金件（L 型折弯板件） */
export const IconPartSheet: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5 4H10.5V14.5H20V19.5H5V4Z"
      fill="#FED7AA"
      stroke="#1E293B"
      strokeWidth="1.45"
      strokeLinejoin="round"
    />
    <path d="M5 14.5H10.5" stroke="#2D5BFF" strokeWidth="1.5" strokeDasharray="2 1.5" />
    <circle cx="7.8" cy="8.2" r="1.3" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.15" />
    <circle cx="15.5" cy="17" r="1.3" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.15" />
  </svg>
);

/** AI 审图引擎芯片 */
export const IconAiChip: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M9 2.5V5M15 2.5V5M9 19V21.5M15 19V21.5M2.5 9H5M2.5 15H5M19 9H21.5M19 15H21.5" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
    <rect x="5.2" y="5.2" width="13.6" height="13.6" rx="3.2" fill="#1E293B" stroke="#CBD5E1" strokeWidth="1.35" />
    <rect x="8.2" y="8.2" width="7.6" height="7.6" rx="1.8" fill="#2D5BFF" />
    <circle cx="12" cy="12" r="1.6" fill="#FFFFFF" />
  </svg>
);

/** 管理员权限盾牌/锁 */
export const IconAdminShield: React.FC<IconProps & { unlocked?: boolean }> = ({
  className = 'w-5 h-5',
  unlocked = false,
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.8L19.5 5.6V11.8C19.5 16.4 16.3 19.9 12 21.4C7.7 19.9 4.5 16.4 4.5 11.8V5.6L12 2.8Z"
      fill={unlocked ? '#10B981' : '#E2E8F0'}
      stroke="#1E293B"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    {unlocked ? (
      <path d="M8.8 12.2L11 14.4L15.4 9.8" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    ) : (
      <>
        <rect x="9" y="11" width="6" height="4.8" rx="1.4" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.15" />
        <path d="M10.2 11V9.5C10.2 8.5 11 7.8 12 7.8C13 7.8 13.8 8.5 13.8 9.5V11" stroke="#1E293B" strokeWidth="1.4" strokeLinecap="round" />
      </>
    )}
  </svg>
);

/** 人工签核印章 */
export const IconSignOffStamp: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M10 4.5C10 3.4 10.9 2.5 12 2.5C13.1 2.5 14 3.4 14 4.5C14 5.9 13 7.2 13 9.5H11C11 7.2 10 5.9 10 4.5Z" fill="#CBD5E1" stroke="#1E293B" strokeWidth="1.35" />
    <rect x="5" y="11" width="14" height="5" rx="2" fill="#E2E8F0" stroke="#1E293B" strokeWidth="1.35" />
    <rect x="4" y="17.5" width="16" height="3" rx="1.2" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.3" />
  </svg>
);

/** 导出 CSV 表格图标 */
export const IconCsvSheet: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="3.5" y="3" width="17" height="18" rx="3" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.4" />
    <rect x="3.5" y="3" width="17" height="5" rx="2.5" fill="#10B981" stroke="#1E293B" strokeWidth="1.4" />
    <path d="M9.5 8V21M14.5 8V21M3.5 12.5H20.5M3.5 16.8H20.5" stroke="#94A3B8" strokeWidth="1.15" />
  </svg>
);

/** 导出 JSON 数据图标 */
export const IconJsonFile: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="3.5" y="3" width="17" height="18" rx="3" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.4" />
    <rect x="3.5" y="3" width="17" height="5" rx="2.5" fill="#2D5BFF" stroke="#1E293B" strokeWidth="1.4" />
    <text x="12" y="16.2" textAnchor="middle" fill="#334155" fontSize="8" fontWeight="700" fontFamily="monospace">
      {'{}'}
    </text>
  </svg>
);
