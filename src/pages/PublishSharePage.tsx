import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Info,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { buildDeterministicQrMatrix } from '../engine/qrMatrix';
import { summarizeTenSampleStatistics } from '../engine/tenSampleReconciler';
import { useWorkspace } from '../store/WorkspaceContext';
import type { WorkbenchPageId } from '../types/domain';

interface PublishSharePageProps {
  onNavigate: (page: WorkbenchPageId) => void;
  onOpenStorefront: () => void;
}

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const PublishSharePage: React.FC<PublishSharePageProps> = ({
  onNavigate,
  onOpenStorefront,
}) => {
  const { state, activeRulePack, tenSampleReconciliation, compliance, showToast } = useWorkspace();

  const localStoreUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?view=store`
      : 'http://127.0.0.1:5173/?view=store';

  const qrMatrix = useMemo(() => buildDeterministicQrMatrix(localStoreUrl, 25), [localStoreUrl]);

  const activeCount = state.products.filter((p) => p.status === 'active').length;
  const adoptedTrans = state.translations.filter((t) => t.status === 'adopted').length;
  const blockedProducts = state.products.filter(
    (p) => p.status === 'active' && compliance.productStatusMap[p.id] === 'blocked',
  );
  const releaseGateBlocked =
    compliance.stats.openHighRisk > 0 || compliance.stats.openMissingFacts > 0;

  const readinessChecks = [
    {
      label: '在架商品准备度',
      detail: `当前有 ${activeCount} 款上架商品（共 ${state.products.length} 款）`,
      ok: activeCount > 0,
      page: 'products' as WorkbenchPageId,
    },
    {
      label: '高风险合规项审查',
      detail:
        compliance.stats.openHighRisk === 0
          ? '所有高风险项均已修订或人工确认'
          : `仍有 ${compliance.stats.openHighRisk} 项高风险待确认`,
      ok: compliance.stats.openHighRisk === 0,
      page: 'compliance' as WorkbenchPageId,
    },
    {
      label: '香港 1+7 营养事实完整性',
      detail:
        compliance.stats.openMissingFacts === 0
          ? '全部商品 1+7 营养数值已补齐'
          : `仍有 ${compliance.stats.openMissingFacts} 项客观营养数据缺失（待补充）`,
      ok: compliance.stats.openMissingFacts === 0,
      page: 'compliance' as WorkbenchPageId,
    },
    {
      label: '繁英文化转译采纳',
      detail: `已采纳 ${adoptedTrans} / ${state.translations.length} 条本地化文案`,
      ok: adoptedTrans === state.translations.length,
      page: 'translation' as WorkbenchPageId,
    },
  ];

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(localStoreUrl);
      showToast('已复制本地顾客店铺预览链接');
    } catch {
      showToast('请手动复制输入框内的本地预览链接');
    }
  };

  return (
    <div className="space-y-6">
      {/* Phase 1 Boundary Banner */}
      <section className="flex items-start gap-3 rounded-lg border border-[#C9DBD3] bg-[#F3F7F5] px-4 py-3.5 text-xs text-[#16382E]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="leading-relaxed">
          <span className="font-semibold">Phase 1 本地沙盒发布模式：</span>
          本阶段严格不向公网自动发布站点，所有预览链接与 JSON 快照均在本机运行与导出，已按 Cloudflare Pages 规范预留后续部署配置（`wrangler.toml`、`public/_redirects` 与 `functions/api/ai.ts`）。
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Readiness Gate & Exports */}
        <div className="space-y-5 lg:col-span-7">
          <section className="rounded-lg border border-[#E3E6E3] bg-white">
            <div className="flex items-center justify-between border-b border-[#E3E6E3] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#16382E]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#141916]">正式发布前门禁与审计状态</h2>
              </div>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                  releaseGateBlocked
                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                    : 'border-[#BBF7D0] bg-[#ECFDF3] text-[#14532D]'
                }`}
              >
                {releaseGateBlocked ? '正式发布门禁已拦截' : '已满足本地门禁条件'}
              </span>
            </div>

            {releaseGateBlocked ? (
              <div className="border-b border-[#FECACA] bg-[#FEF2F2]/75 px-5 py-3.5 text-xs text-[#991B1B]">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="space-y-1">
                    <div className="font-semibold">
                      门禁拦截：当前存在 {blockedProducts.length} 款高风险商品及 {compliance.stats.openMissingFacts} 项缺失营养事实
                    </div>
                    {blockedProducts.length > 0 ? (
                      <p className="leading-relaxed">
                        已自动于独立顾客店铺隐藏并禁购：{blockedProducts.map((p) => `「${p.name}」`).join('、')}。正式公网发布前须于合规审查中心完成修订、补充实测数值并留存人工确认审计记录。
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            <ul className="divide-y divide-[#E3E6E3]">
              {readinessChecks.map((chk) => (
                <li key={chk.label} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="flex items-start gap-2.5">
                    {chk.ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                    )}
                    <div>
                      <div className="text-xs font-semibold text-[#141916]">{chk.label}</div>
                      <div className="mt-0.5 text-xs text-[#535E58]">{chk.detail}</div>
                    </div>
                  </div>
                  {!chk.ok ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(chk.page)}
                      className="shrink-0 text-xs font-medium text-[#16382E] hover:underline"
                    >
                      前往处理
                    </button>
                  ) : (
                    <span className="shrink-0 text-[11px] font-medium text-[#14532D]">已就绪</span>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {/* Structured JSON Exports */}
          <section className="rounded-lg border border-[#E3E6E3] bg-white p-5">
            <h3 className="text-sm font-semibold text-[#141916]">结构化配置与报告导出</h3>
            <p className="mt-1 text-xs text-[#535E58]">
              支持一键导出店铺渲染 JSON、合规审查报告及完整项目备份，便于后续接入真实语料与 Cloudflare 部署。
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  downloadJsonFile('mistleaf-storefront-config.json', state.storefront);
                  showToast('已导出店铺结构化 JSON 配置');
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D4DAD6] bg-white px-3 py-2.5 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3]"
              >
                <Download className="h-3.5 w-3.5 text-[#16382E]" aria-hidden="true" />
                导出店铺 JSON
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadJsonFile('mistleaf-compliance-report.json', {
                    generatedAt: new Date().toISOString(),
                    rulePackProvenance: activeRulePack.provenance,
                    r14Schedule8Item5OfficialSource:
                      'https://www.cfs.gov.hk/english/food_leg/food_leg_cl.html',
                    ruleVerificationDisclaimer:
                      '初步预检结果，受资料完整性影响，不替代专业法律意见或监管认定；样本命中比例不等同于系统准确率。',
                    tenSampleBenchmarkSummary: summarizeTenSampleStatistics(tenSampleReconciliation),
                    stats: compliance.stats,
                    issues: compliance.issues,
                  });
                  showToast('已导出合规审查报告 JSON（含 Overture v1.3.1 对账统计）');
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D4DAD6] bg-white px-3 py-2.5 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3]"
              >
                <Download className="h-3.5 w-3.5 text-[#16382E]" aria-hidden="true" />
                导出合规报告
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadJsonFile('brandbridge-workspace-backup.json', state);
                  showToast('已导出完整项目状态备份');
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D4DAD6] bg-white px-3 py-2.5 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3]"
              >
                <Download className="h-3.5 w-3.5 text-[#16382E]" aria-hidden="true" />
                导出完整快照
              </button>
            </div>
          </section>

          {/* Cloudflare Pages Readiness */}
          <section className="rounded-lg border border-[#E3E6E3] bg-white p-5">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#16382E]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[#141916]">Cloudflare Pages 后续部署预留</h3>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-[#3F4943] sm:grid-cols-2">
              <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3">
                <div className="font-mono text-[11px] font-medium text-[#16382E]">
                  wrangler.toml &amp; public/_redirects
                </div>
                <p className="mt-1 text-[11px] text-[#535E58]">
                  已配置静态产物输出目录 `dist` 与 SPA 路由回退规则。
                </p>
              </div>
              <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3">
                <div className="font-mono text-[11px] font-medium text-[#16382E]">
                  functions/api/ai.ts
                </div>
                <p className="mt-1 text-[11px] text-[#535E58]">
                  已预留服务端 Functions 接口占位，Phase 2 通过 Secrets 注入密钥，前端零暴露。
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Local Shareable Sandbox Link & Offline QR Matrix */}
        <section className="flex flex-col justify-between rounded-lg border border-[#E3E6E3] bg-white p-5 lg:col-span-5">
          <div>
            <h3 className="text-sm font-semibold text-[#141916]">本地沙盒店铺访问入口</h3>
            <p className="mt-1 text-xs text-[#535E58]">
              点击下方按钮或复制链接，以独立顾客视角体验繁英双语店铺、营养标签、购物车与模拟结账流程。
            </p>

            {/* Offline Deterministic SVG QR Visual */}
            <div className="mt-5 flex flex-col items-center rounded-lg border border-[#E3E6E3] bg-[#FAFBF9] p-5">
              <svg
                viewBox={`0 0 ${qrMatrix.length + 4} ${qrMatrix.length + 4}`}
                width={172}
                height={172}
                role="img"
                aria-label="本地沙盒店铺演示二维码图示"
                className="rounded-md border border-[#E3E6E3] bg-white p-2"
              >
                {qrMatrix.map((row, rIdx) =>
                  row.map((filled, cIdx) =>
                    filled ? (
                      <rect
                        key={`${rIdx}-${cIdx}`}
                        x={cIdx + 2}
                        y={rIdx + 2}
                        width={1}
                        height={1}
                        fill="#16382E"
                      />
                    ) : null,
                  ),
                )}
              </svg>
              <span className="mt-2.5 text-xs font-medium text-[#141916]">
                {state.brand.nameTc} · 本地沙盒预览码
              </span>
              <span className="mt-0.5 text-[11px] text-[#535E58]">
                纯本地 SVG 矩阵生成，不依赖外部二维码接口
              </span>
            </div>

            <div className="mt-4">
              <label htmlFor="local-store-url" className="block text-[11px] font-medium text-[#535E58]">
                独立顾客店铺预览地址（本机）
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="local-store-url"
                  type="text"
                  readOnly
                  value={localStoreUrl}
                  className="min-w-0 flex-1 rounded-md border border-[#D4DAD6] bg-[#FAFBF9] px-3 py-2 font-mono text-[11px] text-[#141916]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-xs font-medium text-[#141916] hover:bg-[#F3F5F3]"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  复制
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              disabled
              className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-md border border-[#E3E6E3] bg-[#F7F8F7] px-4 py-2 text-xs font-medium text-[#7C8781]"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {releaseGateBlocked
                ? '正式公网发布（门禁拦截中 · 须先清空高风险与缺项）'
                : '正式公网发布（Phase 1 不执行公网部署）'}
            </button>

            <button
              type="button"
              onClick={onOpenStorefront}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#16382E] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              以顾客视角打开沙盒店铺（高风险已自动拦截）
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
