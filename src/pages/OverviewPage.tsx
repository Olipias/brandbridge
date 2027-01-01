import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Clock,
  FileCheck2,
  FolderUp,
  Languages,
  Package,
  RefreshCw,
  ShieldAlert,
  Store,
} from 'lucide-react';
import {
  ComplianceStatusBadge,
  ListingStatusBadge,
  formatHkd,
  formatTimeShort,
} from '../components/ui/Badges';
import { STOREFRONT_THEMES, useWorkspace } from '../store/WorkspaceContext';
import type { WorkbenchPageId } from '../types/domain';
import { resolveAssetUrl } from '../utils/assetUrl';

interface OverviewPageProps {
  onNavigate: (page: WorkbenchPageId) => void;
  onOpenStorefront: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({ onNavigate, onOpenStorefront }) => {
  const { state, compliance, loadDemoData } = useWorkspace();

  const activeProductsCount = state.products.filter((p) => p.status === 'active').length;
  const adoptedTranslationsCount = state.translations.filter((t) => t.status === 'adopted').length;
  const totalTranslations = state.translations.length;

  const pipelineSteps: Array<{
    step: string;
    title: string;
    statusText: string;
    done: boolean;
    page: WorkbenchPageId;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      step: '01',
      title: '品牌资料与素材导入',
      statusText: `已载入 ${state.uploadedAssets.length} 份素材`,
      done: state.uploadedAssets.length > 0,
      page: 'brand',
      icon: FolderUp,
    },
    {
      step: '02',
      title: '商品资料与 1+7 营养录入',
      statusText: `${state.products.length} 款商品，${compliance.stats.openMissingFacts} 项营养缺失待补`,
      done: compliance.stats.openMissingFacts === 0,
      page: 'products',
      icon: Package,
    },
    {
      step: '03',
      title: '香港合规预审与人工确认',
      statusText: `${compliance.stats.openHighRisk} 项高风险待处理，${compliance.stats.confirmedCount} 项已确认`,
      done: compliance.stats.openHighRisk === 0 && compliance.stats.openMissingFacts === 0,
      page: 'compliance',
      icon: ShieldAlert,
    },
    {
      step: '04',
      title: '港式繁英文化转译',
      statusText: `已采纳 ${adoptedTranslationsCount} / ${totalTranslations} 条`,
      done: adoptedTranslationsCount === totalTranslations,
      page: 'translation',
      icon: Languages,
    },
    {
      step: '05',
      title: '店铺 JSON 配置与沙盒预览',
      statusText: `当前主题：${STOREFRONT_THEMES.find((t) => t.id === state.storefront.themeId)?.nameCn ?? state.storefront.themeId} · ${activeProductsCount} 款上架`,
      done: true,
      page: 'storefront',
      icon: Store,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Compact Workspace Context Strip */}
      <section className="flex flex-col justify-between gap-4 rounded-lg border border-[#E3E6E3] bg-white p-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3.5">
          <img
            src={resolveAssetUrl(state.brand.logoUrl, '/assets/mistleaf/logo.svg')}
            alt={state.brand.nameCn}
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-lg border border-[#E3E6E3] object-cover"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[#141916]">
                {state.brand.nameCn}
              </h2>
              <span className="text-sm text-[#535E58]" translate="no">
                {state.brand.nameEn}
              </span>
              <span className="rounded-md border border-[#C9DBD3] bg-[#F3F7F5] px-2 py-0.5 text-[11px] font-medium text-[#16382E]">
                {state.brand.originMarket} → {state.brand.targetMarket}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#535E58]">
              {state.brand.positioning} · 当前由本地确定性规则引擎实时驱动商品合规状态、文化转译与双语店铺 JSON。
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDemoData}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E3E6E3] bg-white px-3 py-2 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#535E58]" aria-hidden="true" />
            载入模拟品牌数据
          </button>
          <button
            type="button"
            onClick={() => onNavigate('compliance')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16382E] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
          >
            进入合规审查中心
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* KPI Summary Strip */}
      <section aria-label="核心工作区指标" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-[#E3E6E3] bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#535E58]">
            <span>已录入商品 / 在架数</span>
            <Package className="h-4 w-4 text-[#7C8781]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-semibold text-[#141916]">{state.products.length}</span>
            <span className="text-xs text-[#535E58]">款（{activeProductsCount} 款上架中）</span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#535E58]">
            合规通过 {compliance.stats.compliantProducts} 款 · 拦截 {compliance.stats.blockedProducts} 款
          </p>
        </div>

        <div className="rounded-lg border border-[#E3E6E3] bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#535E58]">
            <span>高风险合规待处理</span>
            <AlertTriangle className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-semibold text-[#991B1B]">
              {compliance.stats.openHighRisk}
            </span>
            <span className="text-xs text-[#535E58]">项红线冲突 / 致敏 / 禁词</span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#535E58]">
            另有 {compliance.stats.openMediumRisk} 项中风险复核 · {compliance.stats.confirmedCount} 项已确认
          </p>
        </div>

        <div className="rounded-lg border border-[#E3E6E3] bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#535E58]">
            <span>缺失营养数据（待补充）</span>
            <FileCheck2 className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-semibold text-[#1E40AF]">
              {compliance.stats.openMissingFacts}
            </span>
            <span className="text-xs text-[#535E58]">项 1+7 客观数据缺失</span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#535E58]">
            不可通过人工确认跳过，须补录真实检测值
          </p>
        </div>

        <div className="rounded-lg border border-[#E3E6E3] bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#535E58]">
            <span>文化转译采纳进度</span>
            <Languages className="h-4 w-4 text-[#16382E]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-semibold text-[#141916]">
              {adoptedTranslationsCount}/{totalTranslations}
            </span>
            <span className="text-xs text-[#535E58]">条繁英本地化已应用</span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#535E58]">
            AI 历史执行 {state.aiHistory.filter((h) => h.status === 'executed').length} 次（可撤销 {state.undoStack.length} 步）
          </p>
        </div>
      </section>

      {/* Pipeline Checklist */}
      <section className="rounded-lg border border-[#E3E6E3] bg-white">
        <div className="flex items-center justify-between border-b border-[#E3E6E3] px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-[#141916]">入港上线工作流</h3>
            <p className="text-xs text-[#535E58]">点击任一环节直接进入处理，状态随操作实时更新</p>
          </div>
          <button
            type="button"
            onClick={onOpenStorefront}
            className="text-xs font-medium text-[#16382E] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
          >
            预览当前双语店铺
          </button>
        </div>
        <ol className="grid grid-cols-1 divide-y divide-[#E3E6E3] md:grid-cols-5 md:divide-x md:divide-y-0">
          {pipelineSteps.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.step}>
                <button
                  type="button"
                  onClick={() => onNavigate(item.page)}
                  className="flex h-full w-full flex-col justify-between p-4 text-left transition-colors hover:bg-[#F7F9F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#16382E]"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-medium text-[#7C8781] tabular-nums">
                        {item.step}
                      </span>
                      {item.done ? (
                        <CheckCircle2 className="h-4 w-4 text-[#15803D]" aria-label="已完成" />
                      ) : (
                        <Icon className="h-4 w-4 text-[#535E58]" aria-hidden="true" />
                      )}
                    </div>
                    <div className="mt-2.5 text-[13px] font-semibold text-[#141916]">
                      {item.title}
                    </div>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#535E58]">{item.statusText}</p>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Two-column Operational Detail: Product Status Table + Recent Log & Quick AI */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="rounded-lg border border-[#E3E6E3] bg-white xl:col-span-2">
          <div className="flex items-center justify-between border-b border-[#E3E6E3] px-5 py-3.5">
            <h3 className="text-sm font-semibold text-[#141916]">商品合规与上架状态一览</h3>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-[#16382E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            >
              管理全部商品
            </button>
          </div>
          {/* Narrow-Screen Card List (< md) */}
          <ul className="divide-y divide-[#E3E6E3] md:hidden">
            {state.products.map((product) => {
              const status = compliance.productStatusMap[product.id] ?? 'compliant';
              const issueCount = (compliance.productIssuesMap[product.id] ?? []).filter(
                (i) => i.severity === 'missing_fact' || !i.manualConfirmation,
              ).length;
              const finalPrice =
                product.discountPercent > 0
                  ? Math.round(product.priceHkd * (1 - product.discountPercent / 100))
                  : product.priceHkd;
              return (
                <li key={product.id} className="p-4">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <img
                        src={resolveAssetUrl(product.image, '/assets/mistleaf/cold-brew-oolong.jpg')}
                        alt={product.name}
                        width={40}
                        height={40}
                        className="h-10 w-10 shrink-0 rounded-md border border-[#E3E6E3] object-cover"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#141916]">
                          {product.name}
                        </div>
                        <div className="truncate font-mono text-[10px] text-[#7C8781]" translate="no">
                          {product.sku} · {product.unitVolume}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-[#141916]">
                      {formatHkd(finalPrice)}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ComplianceStatusBadge status={status} />
                      <ListingStatusBadge status={product.status} />
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(issueCount > 0 ? 'compliance' : 'products')}
                      className="text-xs font-medium text-[#16382E] hover:underline"
                    >
                      {issueCount > 0 ? `去审查 (${issueCount})` : '编辑'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Desktop Table (>= md) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E3E6E3] bg-[#F7F8F7] text-[#535E58]">
                  <th className="whitespace-nowrap px-4 py-2.5 font-medium">商品</th>
                  <th className="whitespace-nowrap px-4 py-2.5 font-medium">售价</th>
                  <th className="whitespace-nowrap px-4 py-2.5 font-medium">上架状态</th>
                  <th className="whitespace-nowrap px-4 py-2.5 font-medium">实时合规状态</th>
                  <th className="whitespace-nowrap px-4 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E6E3]">
                {state.products.map((product) => {
                  const status = compliance.productStatusMap[product.id] ?? 'compliant';
                  const issueCount = (compliance.productIssuesMap[product.id] ?? []).filter(
                    (i) => i.severity === 'missing_fact' || !i.manualConfirmation,
                  ).length;
                  const finalPrice =
                    product.discountPercent > 0
                      ? Math.round(product.priceHkd * (1 - product.discountPercent / 100))
                      : product.priceHkd;

                  return (
                    <tr key={product.id} className="transition-colors hover:bg-[#FAFBF9]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={resolveAssetUrl(product.image, '/assets/mistleaf/cold-brew-oolong.jpg')}
                            alt={product.name}
                            width={36}
                            height={36}
                            className="h-9 w-9 shrink-0 rounded-md border border-[#E3E6E3] object-cover"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-medium text-[#141916]">
                              <span className="truncate">{product.name}</span>
                              {product.isFeaturedPinned ? (
                                <span className="rounded bg-[#E9F1ED] px-1.5 py-0.5 text-[10px] text-[#16382E]">
                                  置顶
                                </span>
                              ) : null}
                            </div>
                            <div className="truncate text-[11px] text-[#7C8781]" translate="no">
                              {product.sku} · {product.unitVolume}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-medium text-[#141916]">{formatHkd(finalPrice)}</div>
                        {product.discountPercent > 0 ? (
                          <div className="text-[11px] text-[#7C8781] line-through">
                            {formatHkd(product.priceHkd)}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <ListingStatusBadge status={product.status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <ComplianceStatusBadge status={status} />
                          {issueCount > 0 ? (
                            <span className="tabular-nums text-[11px] text-[#535E58]">
                              {issueCount} 项待办
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onNavigate(issueCount > 0 ? 'compliance' : 'products')}
                          className="text-xs font-medium text-[#16382E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                        >
                          {issueCount > 0 ? '去审查' : '编辑'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Rail: Quick AI Action + Activity Feed */}
        <div className="space-y-4">
          <section className="rounded-lg border border-[#E3E6E3] bg-white p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#141916]">快捷经营操作</h3>
              <Bot className="h-4 w-4 text-[#16382E]" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#535E58]">
              通过自然语言助手测试置顶打折、下架商品、暖奶油配色切换与双语 IG 文案生成（先确认后执行，支持随时撤销）。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="rounded-md bg-[#16382E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                打开 AI 经营助手
              </button>
              <button
                type="button"
                onClick={() => onNavigate('storefront')}
                className="rounded-md border border-[#E3E6E3] bg-white px-3 py-1.5 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                编辑店铺 JSON
              </button>
            </div>
          </section>

          <section className="rounded-lg border border-[#E3E6E3] bg-white">
            <div className="flex items-center justify-between border-b border-[#E3E6E3] px-4 py-3">
              <h3 className="text-sm font-semibold text-[#141916]">最近操作记录</h3>
              <Clock className="h-3.5 w-3.5 text-[#7C8781]" aria-hidden="true" />
            </div>
            <ul className="divide-y divide-[#E3E6E3]">
              {state.activityLog.slice(0, 6).map((item) => (
                <li key={item.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-[#141916]">{item.title}</span>
                    <span className="shrink-0 font-mono text-[11px] text-[#7C8781] tabular-nums">
                      {formatTimeShort(item.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#535E58]">{item.detail}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
