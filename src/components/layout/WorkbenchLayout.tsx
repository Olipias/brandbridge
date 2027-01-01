import React, { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  FolderUp,
  Languages,
  LayoutDashboard,
  Menu,
  Package,
  RotateCcw,
  Share2,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../store/WorkspaceContext';
import type { WorkbenchPageId } from '../../types/domain';
import { resolveAssetUrl } from '../../utils/assetUrl';

interface NavItem {
  id: WorkbenchPageId;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: '项目首页', shortDesc: '总览与上线进度', icon: LayoutDashboard },
  { id: 'brand', label: '品牌资料上传', shortDesc: '素材导入与品牌设定', icon: FolderUp },
  { id: 'products', label: '商品资料管理', shortDesc: 'SKU、营养表与配料', icon: Package },
  { id: 'compliance', label: '合规审查中心', shortDesc: '演示规则与人工复核', icon: ShieldAlert },
  { id: 'translation', label: '文化转译工作台', shortDesc: '三栏对照与采纳', icon: Languages },
  { id: 'storefront', label: '店铺编辑与预览', shortDesc: '主题 JSON 实时渲染', icon: Store },
  { id: 'assistant', label: 'AI 经营助手', shortDesc: '自然语言指令与撤销', icon: Bot },
  { id: 'publish', label: '店铺发布与分享', shortDesc: '沙盒预览与导出', icon: Share2 },
];

interface WorkbenchLayoutProps {
  activePage: WorkbenchPageId;
  onNavigate: (page: WorkbenchPageId) => void;
  onOpenStorefront: () => void;
  children: React.ReactNode;
}

export const WorkbenchLayout: React.FC<WorkbenchLayoutProps> = ({
  activePage,
  onNavigate,
  onOpenStorefront,
  children,
}) => {
  const { state, compliance, toast, dismissToast, resetAllDemoData } = useWorkspace();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const openComplianceCount =
    compliance.stats.openHighRisk +
    compliance.stats.openMediumRisk +
    compliance.stats.openMissingFacts;

  const pendingTranslationsCount = state.translations.filter(
    (t) => t.status !== 'adopted',
  ).length;

  const handleNavClick = (event: React.MouseEvent<HTMLAnchorElement>, page: WorkbenchPageId) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center justify-between border-b border-[#E3E6E3] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={resolveAssetUrl(state.brand.logoUrl, '/assets/mistleaf/logo.svg')}
            alt="BrandBridge 品牌标识"
            width={28}
            height={28}
            className="h-7 w-7 shrink-0 rounded-md border border-[#E3E6E3] object-cover"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-[#141916]" translate="no">
              BrandBridge
            </div>
            <div className="truncate text-[11px] text-[#535E58]">
              {state.brand.nameCn} · Phase 1
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="关闭侧边导航"
          className="rounded-md p-1.5 text-[#535E58] transition-colors hover:bg-[#F3F5F3] hover:text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3" aria-label="商家工作台主导航">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            const badgeCount =
              item.id === 'compliance'
                ? openComplianceCount
                : item.id === 'translation'
                  ? pendingTranslationsCount
                  : 0;

            return (
              <li key={item.id}>
                <a
                  href={`?page=${item.id}`}
                  onClick={(e) => handleNavClick(e, item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                    isActive
                      ? 'bg-[#E9F1ED] text-[#16382E]'
                      : 'text-[#3F4943] hover:bg-[#F3F5F3] hover:text-[#141916]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#16382E]' : 'text-[#6A756F] group-hover:text-[#141916]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeCount > 0 ? (
                    <span
                      className={`tabular-nums rounded-full px-1.5 py-0.5 text-[11px] font-medium ${
                        item.id === 'compliance'
                          ? 'bg-[#FEF2F2] text-[#991B1B]'
                          : 'bg-[#F3F5F3] text-[#535E58]'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  ) : null}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-[#E3E6E3] p-3">
        <div className="rounded-md border border-[#E3E6E3] bg-[#F7F8F7] p-2.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#141916]">
            <span>运行模式</span>
            <span className="rounded bg-[#E9F1ED] px-1.5 py-0.5 text-[11px] text-[#16382E]">
              本地模拟
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[#535E58]">
            零付费 API · 数据保存在本机浏览器 localStorage
          </p>
        </div>
      </div>
    </div>
  );

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];

  return (
    <div className="flex min-h-screen bg-[#F7F8F7] text-[#141916]">
      <a
        href="#workbench-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[#16382E] focus:px-3 focus:py-2 focus:text-sm focus:text-white"
      >
        跳至主内容区
      </a>

      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[#E3E6E3] lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="关闭导航遮罩"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/30"
          />
          <div className="relative z-50 h-full w-64 border-r border-[#E3E6E3] bg-white overscroll-contain">
            {renderSidebarContent()}
          </div>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#E3E6E3] bg-white/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开工作台导航菜单"
              className="rounded-md border border-[#E3E6E3] p-1.5 text-[#3F4943] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-[#141916] sm:text-[15px]">
                {activeNavMeta.label}
              </h1>
              <p className="hidden truncate text-xs text-[#535E58] sm:block">
                {state.brand.nameCn}（<span translate="no">{state.brand.nameEn}</span>）· {activeNavMeta.shortDesc}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E3E6E3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3] hover:text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">恢复初始数据</span>
            </button>
            <button
              type="button"
              onClick={onOpenStorefront}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#16382E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] focus-visible:ring-offset-1"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>打开顾客店铺</span>
            </button>
          </div>
        </header>

        <main id="workbench-main" className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>

      {/* Confirm Reset Dialog */}
      {confirmResetOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 overscroll-contain"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E3E6E3] bg-white p-5">
            <h2 id="reset-dialog-title" className="text-base font-semibold text-[#141916]">
              确认恢复初始演示数据？
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#535E58]">
              该操作将清空本机浏览器已保存的修改、合规确认记录、文化转译编辑与 AI 指令历史，并重置为「山雾茶研」初始 6 款演示商品状态。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="rounded-md border border-[#E3E6E3] bg-white px-3.5 py-2 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAllDemoData();
                  setConfirmResetOpen(false);
                }}
                className="rounded-md bg-[#16382E] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                确认恢复初始数据
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Accessible Live Toast */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-lg border border-[#16382E]/20 bg-[#141916] px-4 py-2.5 text-xs font-medium text-white shadow-sm"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#6EE7B7]" aria-hidden="true" />
          <span className="leading-snug">{toast}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="关闭通知"
            className="ml-1 rounded p-0.5 text-white/70 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
};
