import React, { useState } from 'react';
import { Check, Copy, Download, MonitorDown, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  // Automatically suppress once launched as a standalone desktop/mobile app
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
      // Clipboard fallback not needed if blocked
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={isInstallable ? '一键安装为桌面独立窗口应用' : '查看桌面应用安装步骤'}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
          isInstallable
            ? 'bg-[#1A56DB] hover:bg-[#1649BE] text-white m3-elev-1'
            : 'bg-[#EEF1F8] dark:bg-[#1D212B] hover:bg-[#E2E8F5] dark:hover:bg-[#272D3B] text-slate-700 dark:text-slate-200 border border-[#DCE1EC] dark:border-[#2E3444]'
        }`}
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <MonitorDown className="w-3.5 h-3.5 shrink-0 text-[#1A56DB] dark:text-[#82B1FF]" />
        )}
        <span>安装桌面版</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1C2029] border border-[#DCE1EC] dark:border-[#2E3444] p-5 m3-elev-3 text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#E8F0FE] dark:bg-[#1E3A8A]/40 text-[#1A56DB] dark:text-[#82B1FF] flex items-center justify-center shrink-0">
                  <MonitorDown className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold">安装为桌面独立应用</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    无浏览器地址栏 · 桌面快捷图标 · 自动同步更新
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="关闭"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {isInIframe && (
                <div className="rounded-xl bg-[#EEF4FF] dark:bg-[#1E293B] border border-[#C7DAFF] dark:border-[#334155] p-3 space-y-2">
                  <p className="font-medium text-[#1A56DB] dark:text-[#82B1FF]">
                    当前处于预览嵌套窗口中
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    请先点击右上角「在新标签页打开」或在 Edge / Chrome 地址栏直接访问独立网址，即可一键安装到桌面。
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#111318] border border-[#DCE1EC] dark:border-[#2E3444] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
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
                <div className="rounded-xl bg-[#F4F6FB] dark:bg-[#151820] p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    iPhone / iPad（Safari）
                  </p>
                  <p>1. 点击底部工具栏的「分享」按钮。</p>
                  <p>2. 向下滑动并点击「添加到主屏幕」。</p>
                </div>
              ) : (
                <div className="rounded-xl bg-[#F4F6FB] dark:bg-[#151820] p-3.5 space-y-2">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Microsoft Edge 浏览器
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                      点击地址栏右侧的「安装应用」图标，或点击右上角菜单「⋯」→ 应用 →「将此站点作为应用安装」。
                    </p>
                  </div>
                  <div className="border-t border-[#DCE1EC] dark:border-[#2E3444] pt-2">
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
                className="px-4 py-1.5 rounded-xl bg-[#1A56DB] hover:bg-[#1649BE] text-white text-xs font-medium cursor-pointer"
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
