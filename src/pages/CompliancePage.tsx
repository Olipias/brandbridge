import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Info,
  Lock,
  RotateCcw,
  ShieldCheck,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  BasisTypeBadge,
  CheckStatusBadge,
  ConflictStatusBadge,
  EvidenceSourceBadge,
  ThreeTierVerdictBadge,
  formatTimeShort,
} from '../components/ui/Badges';
import {
  MANDATORY_PRECHECK_DISCLAIMER,
  OFFICIAL_SOURCES,
  PRECHECK_PRODUCT_TITLE_CN,
  PRECHECK_PRODUCT_TITLE_EN,
} from '../data/officialSources';
import {
  buildAlly18ColumnCsvTemplate,
  parseAndValidateAllyEvidenceCsv,
  type ImportedEvidenceValidationResult,
} from '../engine/allyEvidenceCsvAdapter';
import { NUTRITION_FIELD_LABELS } from '../engine/complianceEngine';
import {
  reconcileTenSamplesWithEngine,
  summarizeTenSampleStatistics,
} from '../engine/tenSampleReconciler';
import { useWorkspace } from '../store/WorkspaceContext';
import type {
  ComplianceIssue,
  NutritionFacts,
  NutritionFieldKey,
  RuleSourceId,
  WorkbenchPageId,
} from '../types/domain';
import { resolveAssetUrl } from '../utils/assetUrl';

interface CompliancePageProps {
  onNavigate: (page: WorkbenchPageId) => void;
}

type IssueFilter = 'all' | 'block' | 'needs_info' | 'confirmed';

export const CompliancePage: React.FC<CompliancePageProps> = ({ onNavigate }) => {
  const {
    state,
    activeRulePack,
    tenSampleReconciliation,
    compliance,
    setRuleSourceId,
    confirmComplianceIssue,
    revokeComplianceConfirmation,
    updateProductNutrition,
    showToast,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<'workspace' | 'ten_samples'>('workspace');
  const [filter, setFilter] = useState<IssueFilter>('all');
  const [selectedProductId, setSelectedProductId] = useState<string>('all');
  const [showRulesInspector, setShowRulesInspector] = useState(false);
  const [customAllyImport, setCustomAllyImport] =
    useState<ImportedEvidenceValidationResult | null>(null);
  const [customImportFilename, setCustomImportFilename] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{
    sampleId: string;
    productName: string;
    url: string;
    label: string;
  } | null>(null);
  const allyCsvInputRef = useRef<HTMLInputElement>(null);

  const activeTenSampleRows = customAllyImport?.ok
    ? customAllyImport.rows
    : tenSampleReconciliation;
  const tenSampleStats = useMemo(
    () => summarizeTenSampleStatistics(activeTenSampleRows),
    [activeTenSampleRows],
  );

  const handleDownloadAlly18Template = () => {
    const csvContent = buildAlly18ColumnCsvTemplate();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'BrandBridge_成员A_18栏商品证据表模板_防乱码BOM.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下载 18 栏标准商品证据表 CSV 模板（含 UTF-8 BOM，可直接用 Excel 打开填写）');
  };

  const handleAllyCsvUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseAndValidateAllyEvidenceCsv(text, reconcileTenSamplesWithEngine);
      setCustomAllyImport(parsed);
      setCustomImportFilename(file.name);
      if (parsed.ok) {
        showToast(`已载入并实时核验「${file.name}」共 ${parsed.rowCount} 条样本证据`);
      } else {
        showToast(`文件「${file.name}」表头校验未通过，请查看页面提示`);
      }
    } catch {
      showToast('读取 CSV 文件失败，请确认为 UTF-8 编码的 CSV 文件');
    }
  };

  const [reviewerNotes, setReviewerNotes] = useState<Record<string, string>>({});
  const [editedCopies, setEditedCopies] = useState<Record<string, string>>({});
  const [nutritionInputs, setNutritionInputs] = useState<
    Record<string, Record<string, string>>
  >({});
  const [sourceNotes, setSourceNotes] = useState<Record<string, string>>({});

  const filteredIssues = useMemo(() => {
    return compliance.issues.filter((issue) => {
      if (selectedProductId !== 'all' && issue.productId !== selectedProductId) return false;
      if (filter === 'block') {
        return issue.status === 'BLOCK' && !issue.manualConfirmation;
      }
      if (filter === 'needs_info') {
        return issue.status === 'NEEDS_INFO' && !issue.manualConfirmation;
      }
      if (filter === 'confirmed') {
        return Boolean(issue.manualConfirmation);
      }
      return true;
    });
  }, [compliance.issues, filter, selectedProductId]);

  const handleSaveMissingNutrition = (issue: ComplianceIssue) => {
    const fieldValues = nutritionInputs[issue.issueId] ?? {};
    const patch: Partial<NutritionFacts> = {};
    let providedCount = 0;

    for (const field of issue.missingFields ?? []) {
      const raw = (fieldValues[field] ?? '').trim();
      if (raw !== '') {
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed < 0) {
          showToast(`「${NUTRITION_FIELD_LABELS[field].cn}」须为大于等于 0 的有效数字`);
          return;
        }
        patch[field] = parsed;
        providedCount += 1;
      }
    }

    // Also handle cholesterolMg if listed in missingExtraLabels
    const cholRaw = (fieldValues.cholesterolMg ?? '').trim();
    if (cholRaw !== '') {
      const parsed = Number(cholRaw);
      if (!Number.isFinite(parsed) || parsed < 0) {
        showToast('「胆固醇」须为大于等于 0 的有效数字');
        return;
      }
      patch.cholesterolMg = parsed;
      providedCount += 1;
    }

    if (providedCount === 0) {
      showToast('请至少输入一项真实检测或包装数值，系统不会凭空补全数据');
      return;
    }

    updateProductNutrition(issue.productId, patch, sourceNotes[issue.issueId]?.trim());
  };

  const handleApplyAndConfirm = (issue: ComplianceIssue) => {
    const product = state.products.find((p) => p.id === issue.productId);
    if (!product) return;

    const note = reviewerNotes[issue.issueId] ?? '';

    if (issue.ruleCategory === 'allergen') {
      const mergedAllergens = Array.from(
        new Set([...product.declaredAllergens, ...(issue.detectedAllergens ?? [])]),
      );
      confirmComplianceIssue(
        issue.issueId,
        note || `已核对实物配料并补充/确认致敏物披露：${mergedAllergens.join('、')}`,
        {
          declaredAllergens: mergedAllergens,
          allergenReviewed: true,
        },
      );
      return;
    }

    if (issue.ruleCategory === 'nutrition_claim' || issue.ruleCategory === 'advertising_claim') {
      const revisedCopy = (
        editedCopies[issue.issueId] ??
        issue.suggestedMarketingCopyCn ??
        product.marketingCopyCn
      ).trim();

      confirmComplianceIssue(
        issue.issueId,
        note || '已修订营销文案并经人工核对确认',
        { marketingCopyCn: revisedCopy },
      );
      return;
    }

    confirmComplianceIssue(issue.issueId, note);
  };

  return (
    <div className="space-y-5">
      {/* Unified Pre-check Product Header & Rule Provenance Bar */}
      <section className="rounded-lg border border-[#E3E6E3] bg-white p-4">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[#141916]">
                {PRECHECK_PRODUCT_TITLE_CN}
              </h2>
              <span className="text-xs text-[#535E58]" translate="no">
                {PRECHECK_PRODUCT_TITLE_EN}
              </span>
              <span className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-medium text-[#92400E]">
                {activeRulePack.provenance.verificationLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#535E58]">
              来源追溯：
              <span className="font-mono text-[11px]">
                {activeRulePack.provenance.sourceRepo}
                {activeRulePack.provenance.commitSha
                  ? ` @ ${activeRulePack.provenance.commitSha.slice(0, 7)}`
                  : ''}
              </span>
              {' · '}
              {activeRulePack.provenance.reviewedSpecVersion ?? activeRulePack.provenance.upstreamVersion}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="rule-pack-select" className="text-xs text-[#535E58]">
              规则包：
            </label>
            <select
              id="rule-pack-select"
              value={activeRulePack.sourceId}
              onChange={(e) => setRuleSourceId(e.target.value as RuleSourceId)}
              className="rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            >
              <option value="overture_v15_reviewed">
                Overture v1.3.1 + 附表8证据复核版（R01–R15）
              </option>
              <option value="phase1_demo">Phase 1 初始演示规则（保留对照）</option>
            </select>

            <div className="inline-flex rounded-md border border-[#E3E6E3] bg-[#F7F8F7] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('workspace')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  activeTab === 'workspace'
                    ? 'bg-white text-[#16382E] shadow-2xs'
                    : 'text-[#535E58] hover:text-[#141916]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                商品预检（{state.products.length}）
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ten_samples')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  activeTab === 'ten_samples'
                    ? 'bg-white text-[#16382E] shadow-2xs'
                    : 'text-[#535E58] hover:text-[#141916]'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                10 样本真实引擎对照
              </button>
            </div>
          </div>
        </div>
      </section>

      {activeTab === 'ten_samples' ? (
        <section className="space-y-4">
          {/* Ally Handoff Readiness Toolbar: 18-Col Template Download + Hot CSV Validator */}
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-[#C9DBD3] bg-[#F3F7F5] p-4 sm:flex-row sm:items-center">
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-[#16382E]">
                成员 A（Ally）补交资料对接工具（零代码热加载核验）
              </div>
              <p className="text-[#3F534A]">
                可一键下载带防乱码 BOM 的 18 栏标准商品证据表发给 Ally 填写；收到补交 CSV 后直接点击右侧「载入核验补交 CSV」即可在本页运行真实 Phase 1.5 引擎比对。
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadAlly18Template}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C9DBD3] bg-white px-3 py-1.5 text-xs font-medium text-[#16382E] transition-colors hover:bg-[#E9F1ED]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                下载 18 栏证据表模板 (.csv)
              </button>
              <button
                type="button"
                onClick={() => allyCsvInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#16382E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F]"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                载入核验补交 CSV
              </button>
              {customAllyImport ? (
                <button
                  type="button"
                  onClick={() => {
                    setCustomAllyImport(null);
                    setCustomImportFilename(null);
                    showToast('已切回内置 Overture v1 10 样本快照');
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs text-[#3F4943] hover:bg-[#F3F5F3]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  还原内置 10 样本
                </button>
              ) : null}
              <input
                ref={allyCsvInputRef}
                type="file"
                accept=".csv,text/csv"
                aria-label="上传成员A补交的商品证据表CSV"
                className="sr-only"
                onChange={(e) => {
                  void handleAllyCsvUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {customAllyImport ? (
            <div
              className={`rounded-lg border px-4 py-3 text-xs ${
                customAllyImport.ok
                  ? 'border-[#BBF7D0] bg-[#ECFDF3] text-[#14532D]'
                  : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
              }`}
            >
              <div className="font-semibold">
                当前显示本地导入文件：{customImportFilename}（识别格式：
                {customAllyImport.formatDetected === 'ally_18_col'
                  ? '18 栏标准商品证据表'
                  : customAllyImport.formatDetected === 'legacy_15_col'
                    ? '旧版 15 栏压力测试表'
                    : '未识别格式'}
                ，共 {customAllyImport.rowCount} 条）
              </div>
              {customAllyImport.warnings.length > 0 ? (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px]">
                  {customAllyImport.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {/* Corrected v1.3.1 Three-Tier Statistical Summary Cards (Replaces "3/8 all confirmed") */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#E3E6E3] bg-white p-3.5 text-xs">
              <div className="text-[#535E58]">香港 1+7 营养标签结构性缺项</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[#141916]">
                {tenSampleStats.missing1Plus7Count} / {tenSampleStats.totalSamples} 款
              </div>
              <p className="mt-1 text-[11px] text-[#535E58]">
                最齐全样本02已自愿标7项，仍缺反式脂肪（保存为 null）
              </p>
            </div>

            <div className="rounded-lg border border-[#C9DBD3] bg-[#FAFBF9] p-3.5 text-xs">
              <div className="font-medium text-[#16382E]">
                营养声称三级核验（{tenSampleStats.nutritionClaimSampleCount} 款声称样本）
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-2 tabular-nums">
                <span className="text-base font-semibold text-[#991B1B]">
                  FAIL {tenSampleStats.nutritionClaimConfirmedFailCount}
                </span>
                <span className="text-xs text-[#7C8781]">·</span>
                <span className="text-base font-semibold text-[#92400E]">
                  待补证 {tenSampleStats.nutritionClaimPendingEvidenceCount}
                </span>
                <span className="text-xs text-[#7C8781]">·</span>
                <span className="text-base font-semibold text-[#14532D]">
                  PASS {tenSampleStats.nutritionClaimPassCount}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#3F4943]">
                已废止「3/8 全部确认冲突」：样本07、09改为 PENDING_EVIDENCE
              </p>
            </div>

            <div className="rounded-lg border border-[#E3E6E3] bg-white p-3.5 text-xs">
              <div className="text-[#535E58]">v1.3.1 实物标签存证照片</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[#16382E]">
                {tenSampleStats.physicalLabelPhotoCount} 张已入库
              </div>
              <p className="mt-1 text-[11px] text-[#535E58]">
                覆盖样本 02/04/05/07/09；样本 01 仍需核对同一在售 SKU
              </p>
            </div>

            <div className="rounded-lg border border-[#E3E6E3] bg-white p-3.5 text-xs">
              <div className="text-[#535E58]">统计口径与准确率表述边界</div>
              <div className="mt-1 text-sm font-semibold text-[#141916]">
                定向测试集 ≠ 系统准确率
              </div>
              <p className="mt-1 text-[11px] text-[#535E58]">
                禁止以总脂肪×8%推算定案，亦不将样本命中率等同于准确率
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1E40AF]">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="leading-relaxed">
              <strong>Overture v1.3.1 接入与附表 8 第 5 项证据修正说明：</strong>
              已完整保留新版 15 条规则、55 组语料及 5 张实物标签照片（样本 02/04/05/07/09）。针对 R14 零反式脂肪（
              <a
                href="https://www.cfs.gov.hk/english/food_leg/food_leg_cl.html"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium underline"
              >
                第132W章附表8第5项官方条文
              </a>
              ），因样本 07（总脂肪 22.5g）与样本 09（换算总脂肪 44g）实物标签均<strong>未标示饱和脂肪（保存为 null）</strong>，引擎严格禁止按「总脂肪×8%」比例推算饱和脂肪定案，统一判为 <code className="font-mono">PENDING_EVIDENCE</code>（暂缓发布并提示补证），不计入已确认冲突。样本 01 仍需线下核对同一在售 SKU。
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-[#E3E6E3] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E6E3] bg-[#F7F8F7] text-[#535E58]">
                    <th className="px-4 py-3 font-medium">样本与证据来源</th>
                    <th className="px-4 py-3 font-medium">A 的 v1.3.1 记录（原始留档）</th>
                    <th className="px-4 py-3 font-medium">三级声称判定 / 整品状态</th>
                    <th className="px-4 py-3 font-medium">引擎检出明细（区分 FAIL / PENDING_EVIDENCE / PASS）</th>
                    <th className="px-4 py-3 font-medium">证据核对与修正说明</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E6E3]">
                  {activeTenSampleRows.map((row) => (
                    <tr key={row.sampleId} className="align-top hover:bg-[#FAFBF9]">
                      <td className="space-y-1.5 px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[#141916]">{row.sampleId}</span>
                          <EvidenceSourceBadge sourceType={row.primarySourceType} />
                        </div>
                        <div className="text-[11px] text-[#3F4943]">{row.productName}</div>
                        <div className="text-[10px] text-[#7C8781]">{row.category}</div>
                        {row.evidencePhotoUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                sampleId: row.sampleId,
                                productName: row.productName,
                                url: row.evidencePhotoUrl!,
                                label: row.evidencePhotoLabel ?? row.productName,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-[#C9DBD3] bg-[#F3F7F5] px-2 py-0.5 text-[10px] font-medium text-[#16382E] transition-colors hover:bg-[#E9F1ED]"
                          >
                            <ImageIcon className="h-3 w-3" aria-hidden="true" />
                            查看实物标签存证
                          </button>
                        ) : null}
                        {row.skuVerificationPending ? (
                          <div className="inline-block rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-medium text-[#92400E]">
                            待核对同一在售 SKU
                          </div>
                        ) : null}
                        {row.upstreamEstimationOverridden ? (
                          <div className="inline-block rounded border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-medium text-[#1E40AF]">
                            已驳回总脂肪×8%推算 → 待补证
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-[11px] font-medium text-[#141916]">
                          A 标级：{row.memberARiskLevel} · {row.memberARulesCited}
                        </div>
                        <div className="mt-1 text-[11px] text-[#535E58]">
                          核实状态：{row.memberAVerificationStatus}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#7C8781]">
                          宣称：{row.memberAClaims}
                        </div>
                      </td>
                      <td className="space-y-1.5 px-4 py-3">
                        <div>
                          <div className="mb-0.5 text-[10px] text-[#535E58]">营养声称三级判定：</div>
                          <ThreeTierVerdictBadge verdict={row.nutritionClaimVerdict} />
                        </div>
                        <div>
                          <div className="mb-0.5 text-[10px] text-[#535E58]">整品预检状态：</div>
                          <CheckStatusBadge status={row.engineOverallStatus} />
                        </div>
                      </td>
                      <td className="space-y-1.5 px-4 py-3">
                        {row.engineConfirmedConflicts.map((r) => (
                          <div
                            key={`${row.sampleId}-${r.ruleId}`}
                            className="rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] text-[#991B1B]"
                          >
                            <span className="font-mono font-semibold">{r.ruleId}</span> [
                            {r.verdict ?? 'FAIL'}/{r.conflict}]：{r.explanation}
                          </div>
                        ))}
                        {row.engineSuspectedOrNeedsInfo.map((r) => (
                          <div
                            key={`${row.sampleId}-${r.ruleId}`}
                            className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-1 text-[11px] text-[#92400E]"
                          >
                            <span className="font-mono font-semibold">{r.ruleId}</span> [
                            {r.verdict ?? 'PENDING_EVIDENCE'}/{r.conflict}]：{r.explanation}
                            {r.r14Breakdown ? (
                              <div className="mt-1 rounded border border-[#FDE68A] bg-white/80 px-2 py-1 text-[10px] text-[#78350F]">
                                附表8第5项三重校验：①反式 [{r.r14Breakdown.condition1TransMax.verdict}] · ②饱和+反式 [{r.r14Breakdown.condition2CombinedMax.verdict}] · ③供能≤10% [{r.r14Breakdown.condition3EnergyPctMax.verdict}]
                              </div>
                            ) : null}
                          </div>
                        ))}
                        {row.enginePassedRules.length > 0 ? (
                          <div className="text-[10px] text-[#14532D]">
                            可靠证据达标（PASS）：{row.enginePassedRules.map((r) => r.ruleId).join('、')}
                          </div>
                        ) : null}
                      </td>
                      <td className="max-w-xs px-4 py-3 text-[11px] leading-relaxed text-[#3F4943]">
                        {row.reconciliationNote}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Four-State KPI Strip */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                filter === 'all'
                  ? 'border-[#16382E] bg-[#F3F7F5]'
                  : 'border-[#E3E6E3] bg-white hover:bg-[#FAFBF9]'
              }`}
            >
              <div className="text-xs text-[#535E58]">全部待关注项（BLOCK + NEEDS_INFO）</div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-semibold text-[#141916]">
                  {compliance.stats.totalIssues}
                </span>
                <span className="text-[11px] text-[#14532D]">
                  另 PASS {compliance.stats.passCount} · N/A {compliance.stats.notApplicableCount}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilter('block')}
              className={`rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                filter === 'block'
                  ? 'border-[#991B1B] bg-[#FEF2F2]'
                  : 'border-[#E3E6E3] bg-white hover:bg-[#FAFBF9]'
              }`}
            >
              <div className="text-xs text-[#535E58]">拦截 BLOCK（已确认冲突 / 策略拦截）</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-[#991B1B]">
                {compliance.stats.openHighRisk}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilter('needs_info')}
              className={`rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                filter === 'needs_info'
                  ? 'border-[#D97706] bg-[#FFFBEB]'
                  : 'border-[#E3E6E3] bg-white hover:bg-[#FAFBF9]'
              }`}
            >
              <div className="text-xs text-[#535E58]">待补充 NEEDS_INFO（含缺失事实与待核）</div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-semibold text-[#92400E]">
                  {compliance.stats.openMissingFacts + compliance.stats.openMediumRisk}
                </span>
                <span className="text-[11px] text-[#1E40AF]">
                  其中 {compliance.stats.openMissingFacts} 项不可跳过
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilter('confirmed')}
              className={`rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                filter === 'confirmed'
                  ? 'border-[#15803D] bg-[#ECFDF3]'
                  : 'border-[#E3E6E3] bg-white hover:bg-[#FAFBF9]'
              }`}
            >
              <div className="text-xs text-[#535E58]">已完成人工确认留痕</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-[#14532D]">
                {compliance.stats.confirmedCount}
              </div>
            </button>
          </section>

          {/* Secondary Toolbar */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E3E6E3] bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="compliance-prod-filter" className="text-xs font-medium text-[#535E58]">
                按商品筛选：
              </label>
              <select
                id="compliance-prod-filter"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                <option value="all">全部商品（{state.products.length}）</option>
                {state.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}（{p.sku}）
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowRulesInspector((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E3E6E3] bg-[#FAFBF9] px-3 py-1.5 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F0F2F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#16382E]" aria-hidden="true" />
              查看规则库与官方证据索引 S01–S13（{activeRulePack.rules.length} 条）
              {showRulesInspector ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </section>

          {/* Rules & S01-S12 Official Evidence Inspector */}
          {showRulesInspector ? (
            <section className="space-y-4 rounded-lg border border-[#E3E6E3] bg-white p-4">
              <div>
                <h3 className="text-xs font-semibold text-[#141916]">
                  当前启用规则清单（{activeRulePack.provenance.sourceName}）
                </h3>
                <div className="mt-2.5 divide-y divide-[#E3E6E3] rounded-md border border-[#E3E6E3]">
                  {activeRulePack.rules.map((rule) => (
                    <div key={rule.id} className="p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#16382E]">
                          {rule.id}
                        </span>
                        <span className="font-semibold text-[#141916]">{rule.name}</span>
                        {rule.sourceIds?.map((sid) => (
                          <span
                            key={sid}
                            className="rounded border border-[#E3E6E3] bg-[#F7F8F7] px-1.5 py-0.5 font-mono text-[10px] text-[#3F4943]"
                          >
                            {sid}
                          </span>
                        ))}
                        {!rule.allowManualConfirmDismissal ? (
                          <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] text-[#1E40AF]">
                            缺失数据不可跳过
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 leading-relaxed text-[#535E58]">{rule.description}</p>
                      <p className="mt-1 text-[11px] text-[#7C8781]">{rule.referenceNote}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#141916]">
                  香港官方依据与证据索引（S01–S13 · 含附表8第5项 R14 英文法规页）
                </h4>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.values(OFFICIAL_SOURCES).map((src) => (
                    <a
                      key={src.id}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col justify-between rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-2.5 text-xs transition-colors hover:border-[#16382E]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#16382E]">
                            {src.id}
                          </span>
                          <ExternalLink className="h-3 w-3 text-[#7C8781]" aria-hidden="true" />
                        </div>
                        <div className="mt-1 font-medium text-[#141916]">{src.title}</div>
                      </div>
                      <p className="mt-1 text-[11px] text-[#535E58]">{src.usage}</p>
                    </a>
                  ))}
                </div>
              </div>
            </section>
          ) : null}

          {/* Issue Cards List */}
          <section className="space-y-4">
            {filteredIssues.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-[#E3E6E3] bg-white px-6 py-12 text-center">
                <CheckCircle2 className="h-7 w-7 text-[#15803D]" aria-hidden="true" />
                <h3 className="mt-2.5 text-sm font-semibold text-[#141916]">当前筛选下暂无待处理项</h3>
                <p className="mt-1 text-xs text-[#535E58]">
                  你可以切换上方筛选器查看全部项目，或前往「文化转译工作台」继续完善双语文案。
                </p>
              </div>
            ) : null}

            {filteredIssues.map((issue) => {
              const product = state.products.find((p) => p.id === issue.productId);
              const isLockedMissingFact = !issue.canConfirmByHuman;
              const isConfirmed = Boolean(issue.manualConfirmation);
              const draftCopy =
                editedCopies[issue.issueId] ??
                issue.suggestedMarketingCopyCn ??
                product?.marketingCopyCn ??
                '';

              return (
                <article
                  key={issue.issueId}
                  className={`rounded-lg border bg-white ${
                    isLockedMissingFact
                      ? 'border-[#BFDBFE]'
                      : isConfirmed
                        ? 'border-[#BBF7D0]'
                        : issue.status === 'BLOCK'
                          ? 'border-[#FECACA]'
                          : 'border-[#E3E6E3]'
                  }`}
                >
                  {/* Header with 4-state + Conflict + Basis + Demo tag */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6E3] px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <CheckStatusBadge status={isConfirmed ? 'PASS' : issue.status} />
                      {issue.verdict ? (
                        <ThreeTierVerdictBadge
                          verdict={isConfirmed ? 'PASS' : issue.verdict}
                        />
                      ) : null}
                      <ConflictStatusBadge conflict={isConfirmed ? 'NONE' : issue.conflict} />
                      <BasisTypeBadge basisType={issue.basisType} />
                      <h3 className="text-sm font-semibold text-[#141916]">{issue.locationLabel}</h3>
                      {issue.demoOnly ? (
                        <span className="rounded border border-[#E3E6E3] bg-[#F7F8F7] px-1.5 py-0.5 text-[10px] text-[#535E58]">
                          模拟商品资料 (demoOnly)
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {issue.sourceIds.map((sid) => (
                        <a
                          key={sid}
                          href={OFFICIAL_SOURCES[sid]?.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={OFFICIAL_SOURCES[sid]?.title}
                          className="rounded border border-[#E3E6E3] bg-[#FAFBF9] px-1.5 py-0.5 font-mono text-[10px] text-[#16382E] hover:underline"
                        >
                          {sid}
                        </a>
                      ))}
                      <span className="font-mono text-[11px] font-medium text-[#7C8781]" translate="no">
                        {issue.ruleId}
                      </span>
                    </div>
                  </div>

                  {/* Evidence + Action Panel */}
                  <div className="grid grid-cols-1 gap-4 px-5 py-4 lg:grid-cols-12">
                    <div className="space-y-3 lg:col-span-7">
                      <div>
                        <div className="text-[11px] font-medium text-[#535E58]">原始数据与命中证据</div>
                        <div className="mt-1 rounded-md border border-[#E3E6E3] bg-[#FAFBF9] px-3 py-2 text-xs leading-relaxed text-[#141916]">
                          {issue.originalData}
                        </div>
                      </div>

                      {/* R14 Cap. 132W Schedule 8 Item 5 Three-Condition Breakdown */}
                      {issue.r14Breakdown ? (
                        <div className="space-y-2 rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#141916]">
                              R14 第132W章附表8第5项「不含反式脂肪」三重校验明细
                            </span>
                            <a
                              href={issue.r14Breakdown.officialSourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#16382E] hover:underline"
                            >
                              CFS 官方条文 <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div className="rounded border border-[#E3E6E3] bg-white p-2">
                              <div className="text-[10px] text-[#535E58]">
                                ① 反式脂肪 ({issue.r14Breakdown.condition1TransMax.threshold})
                              </div>
                              <div className="mt-1">
                                <ThreeTierVerdictBadge
                                  verdict={issue.r14Breakdown.condition1TransMax.verdict}
                                />
                              </div>
                              <p className="mt-1 text-[10px] text-[#3F4943]">
                                {issue.r14Breakdown.condition1TransMax.reason}
                              </p>
                            </div>
                            <div className="rounded border border-[#E3E6E3] bg-white p-2">
                              <div className="text-[10px] text-[#535E58]">
                                ② 饱和+反式 ({issue.r14Breakdown.condition2CombinedMax.threshold})
                              </div>
                              <div className="mt-1">
                                <ThreeTierVerdictBadge
                                  verdict={issue.r14Breakdown.condition2CombinedMax.verdict}
                                />
                              </div>
                              <p className="mt-1 text-[10px] text-[#3F4943]">
                                {issue.r14Breakdown.condition2CombinedMax.reason}
                              </p>
                            </div>
                            <div className="rounded border border-[#E3E6E3] bg-white p-2">
                              <div className="text-[10px] text-[#535E58]">
                                ③ 合计供能占比 ({issue.r14Breakdown.condition3EnergyPctMax.threshold})
                              </div>
                              <div className="mt-1">
                                <ThreeTierVerdictBadge
                                  verdict={issue.r14Breakdown.condition3EnergyPctMax.verdict}
                                />
                              </div>
                              <p className="mt-1 text-[10px] text-[#3F4943]">
                                {issue.r14Breakdown.condition3EnergyPctMax.reason}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* R07 3-layer Allergen Breakdown */}
                      {issue.allergenBreakdown ? (
                        <div className="space-y-2 rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3 text-xs">
                          <div className="font-semibold text-[#141916]">
                            R07 致敏物三层核查明细（识别 / 来源核实 / 披露检查）
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div>
                              <div className="text-[10px] text-[#535E58]">1. 识别到致敏物</div>
                              <div className="mt-0.5 font-medium text-[#141916]">
                                {issue.allergenBreakdown.detected.length > 0
                                  ? issue.allergenBreakdown.detected.map((d) => d.labelCn).join('、')
                                  : '无'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[#535E58]">2. 来源待核实</div>
                              <div className="mt-0.5 font-medium text-[#92400E]">
                                {issue.allergenBreakdown.sourceVerificationNeeded.length > 0
                                  ? issue.allergenBreakdown.sourceVerificationNeeded
                                      .map((s) => s.term)
                                      .join('、')
                                  : '无'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[#535E58]">3. 披露栏漏标</div>
                              <div className="mt-0.5 font-medium text-[#991B1B]">
                                {issue.allergenBreakdown.undeclaredGroups.length > 0
                                  ? issue.allergenBreakdown.undeclaredGroups.join('、')
                                  : '已披露（待复核）'}
                              </div>
                            </div>
                          </div>
                          {issue.allergenBreakdown.excludedFalsePositives.length > 0 ? (
                            <div className="border-t border-[#E3E6E3] pt-2 text-[11px] text-[#14532D]">
                              已防误命中排除：
                              {issue.allergenBreakdown.excludedFalsePositives
                                .map((e) => `${e.term}（不误判${e.avoidedGroupCn}）`)
                                .join('；')}
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      <div>
                        <div className="text-[11px] font-medium text-[#535E58]">预检依据说明</div>
                        <p className="mt-1 text-xs leading-relaxed text-[#3F4943]">{issue.basis}</p>
                      </div>

                      <div>
                        <div className="text-[11px] font-medium text-[#535E58]">修订与补充建议</div>
                        <p className="mt-1 text-xs leading-relaxed text-[#16382E]">{issue.suggestion}</p>
                      </div>
                    </div>

                    {/* Right Action Column */}
                    <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-4 lg:col-span-5">
                      {isLockedMissingFact ? (
                        <div className="space-y-3">
                          <div className="flex items-start gap-2 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] p-2.5 text-xs text-[#1E40AF]">
                            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <div>
                              <div className="font-semibold">不可通过确认消除缺失事实</div>
                              <p className="mt-0.5 text-[11px] leading-relaxed">
                                缺失营养数据不等于 0，须由用户录入真实检测报告或完整包装原表数值。
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            {(issue.missingFields ?? []).map((field: NutritionFieldKey) => {
                              const meta = NUTRITION_FIELD_LABELS[field];
                              const currentVal = nutritionInputs[issue.issueId]?.[field] ?? '';
                              return (
                                <div key={field}>
                                  <label
                                    htmlFor={`missing-${issue.issueId}-${field}`}
                                    className="block text-[11px] font-medium text-[#141916]"
                                  >
                                    {meta.cn}（{meta.unit}）
                                  </label>
                                  <input
                                    id={`missing-${issue.issueId}-${field}`}
                                    type="number"
                                    step="0.1"
                                    min={0}
                                    placeholder="真实数值…"
                                    value={currentVal}
                                    onChange={(e) =>
                                      setNutritionInputs((prev) => ({
                                        ...prev,
                                        [issue.issueId]: {
                                          ...(prev[issue.issueId] ?? {}),
                                          [field]: e.target.value,
                                        },
                                      }))
                                    }
                                    className="mt-1 w-full rounded-md border border-[#93C5FD] bg-white px-2.5 py-1.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                                  />
                                </div>
                              );
                            })}
                            {issue.missingExtraLabels?.some((l) => l.includes('胆固醇')) ? (
                              <div>
                                <label
                                  htmlFor={`missing-${issue.issueId}-chol`}
                                  className="block text-[11px] font-medium text-[#141916]"
                                >
                                  胆固醇（mg）
                                </label>
                                <input
                                  id={`missing-${issue.issueId}-chol`}
                                  type="number"
                                  step="0.1"
                                  min={0}
                                  placeholder="真实数值…"
                                  value={nutritionInputs[issue.issueId]?.cholesterolMg ?? ''}
                                  onChange={(e) =>
                                    setNutritionInputs((prev) => ({
                                      ...prev,
                                      [issue.issueId]: {
                                        ...(prev[issue.issueId] ?? {}),
                                        cholesterolMg: e.target.value,
                                      },
                                    }))
                                  }
                                  className="mt-1 w-full rounded-md border border-[#93C5FD] bg-white px-2.5 py-1.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                                />
                              </div>
                            ) : null}
                          </div>

                          <div>
                            <label
                              htmlFor={`source-${issue.issueId}`}
                              className="block text-[11px] font-medium text-[#535E58]"
                            >
                              数据来源备注（检测报告 / 包装截图编号）
                            </label>
                            <input
                              id={`source-${issue.issueId}`}
                              type="text"
                              placeholder="例如：实测包装标签核对 / 报告编号…"
                              value={sourceNotes[issue.issueId] ?? ''}
                              onChange={(e) =>
                                setSourceNotes((prev) => ({
                                  ...prev,
                                  [issue.issueId]: e.target.value,
                                }))
                              }
                              className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleSaveMissingNutrition(issue)}
                              className="rounded-md bg-[#16382E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                            >
                              保存真实营养数值
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate('products')}
                              className="rounded-md border border-[#D4DAD6] bg-white px-3 py-1.5 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3]"
                            >
                              前往商品资料页
                            </button>
                          </div>
                        </div>
                      ) : isConfirmed && issue.manualConfirmation ? (
                        <div className="space-y-3">
                          <div className="flex items-start gap-2 rounded-md border border-[#BBF7D0] bg-[#ECFDF3] p-3 text-xs text-[#14532D]">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <div>
                              <div className="font-semibold">已完成人工复核确认</div>
                              <p className="mt-1 text-[11px]">{issue.manualConfirmation.reviewerNote}</p>
                              <p className="mt-1 font-mono text-[10px] text-[#15803D]">
                                确认时间：{formatTimeShort(issue.manualConfirmation.confirmedAt)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => revokeComplianceConfirmation(issue.issueId)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4DAD6] bg-white px-3 py-1.5 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3]"
                          >
                            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                            撤销此条人工确认
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141916]">
                            <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" aria-hidden="true" />
                            人工核对与修订入口
                          </div>

                          {issue.ruleCategory === 'nutrition_claim' ||
                          issue.ruleCategory === 'advertising_claim' ? (
                            <div>
                              <label
                                htmlFor={`copy-fix-${issue.issueId}`}
                                className="block text-[11px] font-medium text-[#535E58]"
                              >
                                修订后的中性营销文案（不含无依据排名/功效，保存后重新预检）
                              </label>
                              <textarea
                                id={`copy-fix-${issue.issueId}`}
                                rows={2}
                                value={draftCopy}
                                onChange={(e) =>
                                  setEditedCopies((prev) => ({
                                    ...prev,
                                    [issue.issueId]: e.target.value,
                                  }))
                                }
                                className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                              />
                            </div>
                          ) : null}

                          {issue.ruleCategory === 'allergen' && issue.detectedAllergens ? (
                            <div className="rounded-md border border-[#E3E6E3] bg-white p-2.5 text-xs">
                              <div className="text-[11px] text-[#535E58]">
                                待披露并签认的法定致敏物（确认后正常含奶/燕麦商品将返回 PASS）：
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {issue.detectedAllergens.map((alg) => (
                                  <span
                                    key={alg}
                                    className="rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-medium text-[#991B1B]"
                                  >
                                    {alg}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : null}

                          <div>
                            <label
                              htmlFor={`note-${issue.issueId}`}
                              className="block text-[11px] font-medium text-[#535E58]"
                            >
                              人工复核备注
                            </label>
                            <input
                              id={`note-${issue.issueId}`}
                              type="text"
                              placeholder="记录核对依据或修改说明…"
                              value={reviewerNotes[issue.issueId] ?? ''}
                              onChange={(e) =>
                                setReviewerNotes((prev) => ({
                                  ...prev,
                                  [issue.issueId]: e.target.value,
                                }))
                              }
                              className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => handleApplyAndConfirm(issue)}
                            className="w-full rounded-md bg-[#16382E] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                          >
                            {issue.ruleCategory === 'allergen'
                              ? '补充致敏物声明并人工确认'
                              : '应用修订文案并人工确认'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}

      {/* Physical Label Evidence Photo Modal */}
      {previewPhoto ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="evidence-photo-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-hidden rounded-lg border border-[#E3E6E3] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E3E6E3] px-4 py-3">
              <div>
                <h3 id="evidence-photo-title" className="text-xs font-semibold text-[#141916]">
                  {previewPhoto.sampleId} · {previewPhoto.productName}
                </h3>
                <p className="mt-0.5 text-[11px] text-[#535E58]">{previewPhoto.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="关闭实物标签预览"
                className="rounded-md p-1 text-[#535E58] hover:bg-[#F3F5F3] hover:text-[#141916]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-y-auto bg-[#FAFBF9] p-4">
              <img
                src={resolveAssetUrl(previewPhoto.url)}
                alt={previewPhoto.label}
                className="mx-auto max-h-[68vh] w-auto rounded border border-[#E3E6E3] object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Mandatory Bottom Legal Boundary Disclaimer (Phase 1.5 Section 13) */}
      <footer className="rounded-lg border border-[#E3E6E3] bg-[#FAFBF9] px-4 py-3 text-[11px] leading-relaxed text-[#535E58]">
        {MANDATORY_PRECHECK_DISCLAIMER}
      </footer>
    </div>
  );
};
