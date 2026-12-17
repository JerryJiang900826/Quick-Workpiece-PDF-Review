import React, { useState } from 'react';
import { Check, Copy, Download, MonitorDown, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'rail' | 'button';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'rail' }) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <>
      {variant === 'rail' ? (
        <button
          type="button"
          onClick={handleClick}
          title={isInstallable ? '一键安装为桌面独立窗口应用' : '查看桌面应用安装步骤'}
          className="flat-btn w-12 h-11 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          {isInstallable ? (
            <Download className="w-4 h-4 text-[#FF6900]" />
          ) : (
            <MonitorDown className="w-4 h-4 text-sky-400" />
          )}
          <span className="text-[10px] leading-none font-medium">桌面</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title={isInstallable ? '一键安装为桌面独立窗口应用' : '查看桌面应用安装步骤'}
          className={`flat-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium cursor-pointer whitespace-nowrap shrink-0 border ${
            isInstallable
              ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white border-[#2563EB]'
              : 'bg-white dark:bg-[#1B222D] hover:bg-[#F1F3F7] dark:hover:bg-[#232C3A] text-slate-700 dark:text-slate-200 border-[#E2E6EE] dark:border-[#263040]'
          }`}
        >
          {isInstallable ? (
            <Download className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <MonitorDown className="w-3.5 h-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
          )}
          <span>安装桌面版</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-md bg-white dark:bg-[#141921] border border-[#CBD2DF] dark:border-[#354257] p-5 text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E2E6EE] dark:border-[#263040]">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-md bg-[#EFF4FF] dark:bg-[#17253D] text-[#2563EB] dark:text-[#60A5FA] border border-[#BFDBFE] dark:border-[#2563EB]/40 flex items-center justify-center shrink-0">
                  <MonitorDown className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="typo-h3">安装为桌面独立应用</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    无浏览器地址栏 · 桌面快捷图标 · 本地直连
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="关闭"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-[#F1F3F7] dark:hover:bg-[#1B222D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 typo-caption leading-relaxed text-slate-700 dark:text-slate-300">
              {isInIframe && (
                <div className="rounded-md bg-[#EFF4FF] dark:bg-[#17253D] border border-[#BFDBFE] dark:border-[#2563EB]/40 p-3 space-y-2">
                  <p className="font-semibold text-[#1E40AF] dark:text-[#93C5FD]">
                    当前处于预览嵌套窗口中
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    请在 Edge / Chrome 新标签页打开本网址后，即可一键安装到桌面。
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-[#0D1117] border border-[#E2E6EE] dark:border-[#263040] text-slate-700 dark:text-slate-200 hover:bg-[#F1F3F7] dark:hover:bg-[#1B222D] font-medium cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>已复制当前网址</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>复制当前应用网址</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {isIOS ? (
                <div className="rounded-md bg-[#F7F8FA] dark:bg-[#0D1117] border border-[#E2E6EE] dark:border-[#263040] p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    iPhone / iPad（Safari）
                  </p>
                  <p>1. 点击底部工具栏的「分享」按钮。</p>
                  <p>2. 向下滑动并点击「添加到主屏幕」。</p>
                </div>
              ) : (
                <div className="rounded-md bg-[#F7F8FA] dark:bg-[#0D1117] border border-[#E2E6EE] dark:border-[#263040] p-3.5 space-y-2.5">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Microsoft Edge 浏览器
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                      点击地址栏右侧的「安装应用」图标，或点击右上角菜单「⋯」→ 应用 →「将此站点作为应用安装」。
                    </p>
                  </div>
                  <div className="border-t border-[#E2E6EE] dark:border-[#263040] pt-2.5">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Google Chrome 浏览器
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                      点击地址栏右侧的「安装」图标，或点击右上角菜单「⋮」→ 投放、保存和分享 →「安装页面作为应用」。
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium cursor-pointer"
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
