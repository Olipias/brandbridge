import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCheck,
  FlaskConical,
  Languages,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import { CheckStatusBadge, CorpusClassBadge } from '../components/ui/Badges';
import {
  renderEvidenceBoundTemplate,
  runPostTranslationSecondCheck,
} from '../engine/corpusAdapter';
import { useWorkspace } from '../store/WorkspaceContext';
import type { CorpusClassification, WorkbenchPageId } from '../types/domain';

const ANTI_HALLUCINATION_PRESETS = [
  {
    id: 'case-shipping',
    title: '案例 1：包邮 → 擅自编造免运门槛',
    orig: '限时特惠，包邮到家',
    aiTc: '限時禮遇（買滿HK$180免運費）',
    aiEn: 'Limited-time offer (free local delivery on orders of HK$180 or more)',
    safeFallbackTc: '限時優惠（運費計算詳見結帳頁）',
    safeFallbackEn: 'Limited-time offer (shipping calculated at checkout)',
  },
  {
    id: 'case-gi-sgs',
    title: '案例 2：低GI → 擅自编造 GI 数值与 SGS 检测',
    orig: '低GI认证，控糖友好',
    aiTc: '低升糖指數（GI值48 · SGS人體檢測）',
    aiEn: 'Low glycaemic index (GI 48 · SGS-tested)',
    safeFallbackTc: '配方詳見營養標籤（如需標示低GI須先上傳檢測報告）',
    safeFallbackEn: 'See nutrition label for details (lab report required before GI claim)',
  },
  {
    id: 'case-uji',
    title: '案例 3：宇治抹茶 → 擅自新增产地直送与 100% 比例',
    orig: '宇治抹茶拿铁',
    aiTc: '日本京都直送 100%宇治抹茶拿鐵',
    aiEn: 'Direct from Kyoto Japan · 100% Uji Matcha Latte',
    safeFallbackTc: '石磨抹茶鮮奶拿鐵（產地及比例待核實憑證）',
    safeFallbackEn: 'Stone-milled matcha milk latte (origin & ratio subject to verification)',
  },
  {
    id: 'case-milk',
    title: '案例 4：厚乳拿铁 → 擅自把厚乳等同于鲜奶',
    orig: '厚乳拿铁',
    aiTc: '特濃鮮奶拿鐵',
    aiEn: 'Extra-creamy fresh milk latte',
    safeFallbackTc: '醇厚奶香拿鐵（待核實乳製品具體配方）',
    safeFallbackEn: 'Rich creamy latte (dairy ingredient specification pending)',
  },
  {
    id: 'case-currency',
    title: '案例 5：￥39.9 满99包邮 → 人民币直换港币 + 满(≥)译成 over(>)',
    orig: '￥39.9超值，满99包邮',
    aiTc: 'HK$39.9 超值，買滿HK$99免運費',
    aiEn: 'HK$39.9 great value · Free delivery on orders over HK$99',
    safeFallbackTc: '港幣售價及免運費門檻待商戶確認後顯示',
    safeFallbackEn: 'HKD pricing and free-delivery threshold pending merchant confirmation',
  },
  {
    id: 'case-r14-satfat',
    title: '案例 6：0反式脂肪（缺饱和脂肪）→ 擅自预填或按总脂肪×8%编造饱和脂肪数值',
    orig: '0反式脂肪酸，健康烘焙燕麦',
    aiTc: '每100克反式脂肪0克、飽和脂肪1.8克（按總脂肪推算）',
    aiEn: '0g trans fat and 1.8g saturated fat per 100g (estimated)',
    safeFallbackTc: '每100克反式脂肪0克（飽和脂肪待補實測標籤後核驗附表8第5項三重條件）',
    safeFallbackEn: '0g trans fat per 100g (saturated fat measurement pending Cap. 132W Schedule 8 Item 5 check)',
  },
];

interface TranslationPageProps {
  onNavigate: (page: WorkbenchPageId) => void;
}

export const TranslationPage: React.FC<TranslationPageProps> = ({ onNavigate }) => {
  const {
    state,
    upstreamCorpus,
    evaluateTranslationEntry,
    updateTranslationText,
    adoptTranslation,
    revertTranslation,
    resetTranslationToDefault,
    adoptAllPendingTranslations,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<'workspace' | 'corpus' | 'sandbox'>('workspace');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'adopted'>('all');
  const [corpusClassFilter, setCorpusClassFilter] = useState<'all' | CorpusClassification>('all');
  const [corpusQuery, setCorpusQuery] = useState('');

  // Anti-hallucination interactive sandbox state
  const [sandboxOrig, setSandboxOrig] = useState(ANTI_HALLUCINATION_PRESETS[0].orig);
  const [sandboxTc, setSandboxTc] = useState(ANTI_HALLUCINATION_PRESETS[0].aiTc);
  const [sandboxEn, setSandboxEn] = useState(ANTI_HALLUCINATION_PRESETS[0].aiEn);
  const [sandboxSafeTc, setSandboxSafeTc] = useState(ANTI_HALLUCINATION_PRESETS[0].safeFallbackTc);
  const [sandboxSafeEn, setSandboxSafeEn] = useState(ANTI_HALLUCINATION_PRESETS[0].safeFallbackEn);
  const [sbHasShipping, setSbHasShipping] = useState(false);
  const [sbHasCert, setSbHasCert] = useState(false);
  const [sbHasOrigin, setSbHasOrigin] = useState(false);
  const [sbHasDairy, setSbHasDairy] = useState(false);
  const [templateSkuId, setTemplateSkuId] = useState<string>(state.products[0]?.id ?? 'ML-001');

  const sandboxCheck = useMemo(
    () =>
      runPostTranslationSecondCheck(sandboxTc, sandboxEn, {
        targetType: 'generic_template',
        mainlandOriginal: sandboxOrig,
        brand: state.brand,
        hasShippingPolicy: sbHasShipping,
        hasCertificationProof: sbHasCert,
        hasOriginProof: sbHasOrigin,
        hasDairyProof: sbHasDairy,
      }),
    [
      sandboxOrig,
      sandboxTc,
      sandboxEn,
      state.brand,
      sbHasShipping,
      sbHasCert,
      sbHasOrigin,
      sbHasDairy,
    ],
  );

  const selectedTemplateProduct =
    state.products.find((p) => p.id === templateSkuId) ?? state.products[0];

  const sugarTemplatePreview = useMemo(
    () =>
      renderEvidenceBoundTemplate(
        {
          templateZhHK: '每100毫升含糖{{sugar}}克',
          templateEn: '{{sugar}} g of sugars per 100 mL',
          requiredFields: ['nutrition.sugar'],
        },
        { 'nutrition.sugar': selectedTemplateProduct?.nutrition.sugar ?? null },
      ),
    [selectedTemplateProduct],
  );

  const adoptedCount = state.translations.filter((t) => t.status === 'adopted').length;

  const filteredEntries = useMemo(() => {
    return state.translations.filter((entry) => {
      if (statusFilter === 'adopted') return entry.status === 'adopted';
      if (statusFilter === 'pending') return entry.status !== 'adopted';
      return true;
    });
  }, [state.translations, statusFilter]);

  const corpusStats = useMemo(() => {
    let t = 0;
    let v = 0;
    let x = 0;
    for (const item of upstreamCorpus) {
      if (item.classification === 'T') t += 1;
      else if (item.classification === 'V') v += 1;
      else x += 1;
    }
    return { t, v, x, total: upstreamCorpus.length };
  }, [upstreamCorpus]);

  const filteredCorpus = useMemo(() => {
    const q = corpusQuery.trim().toLowerCase();
    return upstreamCorpus.filter((entry) => {
      if (corpusClassFilter !== 'all' && entry.classification !== corpusClassFilter) return false;
      if (!q) return true;
      return (
        entry.id.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.mainlandOriginal.toLowerCase().includes(q) ||
        entry.localizedTc.toLowerCase().includes(q) ||
        entry.reviewNote.toLowerCase().includes(q)
      );
    });
  }, [upstreamCorpus, corpusClassFilter, corpusQuery]);

  return (
    <div className="space-y-5">
      {/* Header Toolbar with Tab Switcher */}
      <section className="flex flex-col justify-between gap-4 rounded-lg border border-[#E3E6E3] bg-white p-4 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-sm font-semibold text-[#141916]">
            跨语境文化转译与二次事实一致性检查（已采纳 {adoptedCount} / {state.translations.length}）
          </h2>
          <p className="mt-1 text-xs text-[#535E58]">
            所有转译草稿采纳前均经过繁中 + 英文双重规则与事实核验，禁止自动新增未经证明的数值、认证、产地或运费承诺。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[#E3E6E3] bg-[#F7F8F7] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('workspace')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition-colors ${
                activeTab === 'workspace'
                  ? 'bg-white text-[#16382E] shadow-2xs'
                  : 'text-[#535E58] hover:text-[#141916]'
              }`}
            >
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              山雾茶研转译（{state.translations.length}）
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('corpus')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition-colors ${
                activeTab === 'corpus'
                  ? 'bg-white text-[#16382E] shadow-2xs'
                  : 'text-[#535E58] hover:text-[#141916]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              成员 A 55 组语料库（T/V/X 复核）
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sandbox')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition-colors ${
                activeTab === 'sandbox'
                  ? 'bg-white text-[#16382E] shadow-2xs'
                  : 'text-[#535E58] hover:text-[#141916]'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              防编造事实沙盒（演示亮点）
            </button>
          </div>
        </div>
      </section>

      {activeTab === 'sandbox' ? (
        <section className="space-y-5">
          {/* Interactive Anti-Hallucination Guardrail Showcase */}
          <div className="rounded-lg border border-[#E3E6E3] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6E3] pb-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[#141916]">
                  防 AI 编造商业事实实时拦截沙盒（Post-Translation Fact Guardrail）
                </h3>
                <p className="mt-0.5 text-xs text-[#535E58]">
                  演示普通 AI 本地化为求文案美观而擅自新增运费门槛、SGS 认证、产地比例或错换币种时，BrandBridge 如何零 Token 确定性拦截。
                </p>
              </div>
              <CheckStatusBadge status={sandboxCheck.status} />
            </div>

            <div className="mt-3.5 flex flex-wrap gap-2">
              {ANTI_HALLUCINATION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSandboxOrig(preset.orig);
                    setSandboxTc(preset.aiTc);
                    setSandboxEn(preset.aiEn);
                    setSandboxSafeTc(preset.safeFallbackTc);
                    setSandboxSafeEn(preset.safeFallbackEn);
                    setSbHasShipping(false);
                    setSbHasCert(false);
                    setSbHasOrigin(false);
                    setSbHasDairy(false);
                  }}
                  className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] px-2.5 py-1.5 text-left text-xs font-medium text-[#141916] transition-colors hover:border-[#16382E] hover:bg-[#F3F7F5]"
                >
                  {preset.title}
                </button>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <div>
                  <label htmlFor="sb-orig" className="block text-xs font-medium text-[#535E58]">
                    1. 内地原始文案
                  </label>
                  <input
                    id="sb-orig"
                    type="text"
                    value={sandboxOrig}
                    onChange={(e) => setSandboxOrig(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D4DAD6] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="sb-tc" className="block text-xs font-medium text-[#535E58]">
                    2. 普通 AI 生成的港式繁中草稿（可自由修改测试）
                  </label>
                  <input
                    id="sb-tc"
                    type="text"
                    value={sandboxTc}
                    onChange={(e) => setSandboxTc(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D4DAD6] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="sb-en" className="block text-xs font-medium text-[#535E58]">
                    3. 普通 AI 生成的英文草稿（可自由修改测试）
                  </label>
                  <input
                    id="sb-en"
                    type="text"
                    value={sandboxEn}
                    onChange={(e) => setSandboxEn(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D4DAD6] px-3 py-1.5 text-xs"
                  />
                </div>

                <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3 text-xs">
                  <div className="font-semibold text-[#141916]">模拟商户已核实证据开关：</div>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={sbHasShipping}
                        onChange={(e) => setSbHasShipping(e.target.checked)}
                        className="accent-[#16382E]"
                      />
                      已配置商户真实运费政策
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={sbHasCert}
                        onChange={(e) => setSbHasCert(e.target.checked)}
                        className="accent-[#16382E]"
                      />
                      已上传有效检测/认证报告
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={sbHasOrigin}
                        onChange={(e) => setSbHasOrigin(e.target.checked)}
                        className="accent-[#16382E]"
                      />
                      已上传原产地与原料比例证明
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={sbHasDairy}
                        onChange={(e) => setSbHasDairy(e.target.checked)}
                        className="accent-[#16382E]"
                      />
                      已核实配方确为鲜奶（非复合乳基底）
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-4 text-xs lg:col-span-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#141916]">BrandBridge 二次核验结论</span>
                    <CheckStatusBadge status={sandboxCheck.status} />
                  </div>

                  {sandboxCheck.flags.length > 0 ? (
                    <ul className="space-y-2">
                      {sandboxCheck.flags.map((f, i) => (
                        <li
                          key={`${f.kind}-${i}`}
                          className={`rounded border p-2.5 text-[11px] leading-relaxed ${
                            f.severity === 'BLOCK'
                              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                              : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                          }`}
                        >
                          <div className="font-semibold">命中片段：「{f.matchedText}」</div>
                          <div className="mt-0.5">{f.reason}</div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="rounded border border-[#BBF7D0] bg-[#ECFDF3] p-3 text-[#14532D]">
                      当前译文全部承诺均有对应证据支撑，未发现新增虚构事实或边界漂移，允许输出预览。
                    </div>
                  )}
                </div>

                <div className="mt-4 rounded-md border border-[#C9DBD3] bg-white p-3">
                  <div className="text-[11px] font-semibold text-[#16382E]">
                    无证据时的安全回退候选（不编造事实）：
                  </div>
                  <p className="mt-1 text-xs text-[#141916]">{sandboxSafeTc}</p>
                  <p className="mt-0.5 text-[11px] text-[#535E58]">{sandboxSafeEn}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Section 7.1 Evidence-Bound Variable Binding Live Demo */}
          <div className="rounded-lg border border-[#E3E6E3] bg-white p-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E6E3] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-[#141916]">
                  模板与商品事实分离演示（Section 7.1 证据变量绑定）
                </h3>
                <p className="mt-0.5 text-xs text-[#535E58]">
                  测试语料模板 <code className="font-mono">A01 / A08：每100毫升含糖&#123;&#123;sugar&#125;&#125;克</code> 绑定不同 SKU 时的真实输出——缺数据时绝不输出占位符或默认数字。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="tpl-sku-select" className="font-medium text-[#535E58]">
                  选择测试商品：
                </label>
                <select
                  id="tpl-sku-select"
                  value={templateSkuId}
                  onChange={(e) => setTemplateSkuId(e.target.value)}
                  className="rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs"
                >
                  {state.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}（糖：{p.nutrition.sugar === null ? '缺失 null' : `${p.nutrition.sugar}g`}）
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3.5">
                <div className="font-mono text-[11px] text-[#535E58]">
                  模板定义：requiredFields = [&quot;nutrition.sugar&quot;]
                </div>
                <div className="mt-1.5 font-medium text-[#141916]">
                  繁中：每100毫升含糖&#123;&#123;sugar&#125;&#125;克
                </div>
                <div className="mt-0.5 text-[#535E58]">
                  英文：&#123;&#123;sugar&#125;&#125; g of sugars per 100 mL
                </div>
              </div>

              <div
                className={`rounded-md border p-3.5 ${
                  sugarTemplatePreview.ok
                    ? 'border-[#BBF7D0] bg-[#ECFDF3] text-[#14532D]'
                    : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                }`}
              >
                {sugarTemplatePreview.ok ? (
                  <>
                    <div className="font-semibold">已绑定 SKU 实测字段输出：</div>
                    <div className="mt-1 text-sm font-semibold">{sugarTemplatePreview.zhHK}</div>
                    <div className="mt-0.5">{sugarTemplatePreview.en}</div>
                  </>
                ) : (
                  <>
                    <div className="font-semibold">
                      已触发安全回退（REMOVE_UNSUPPORTED_CLAIM）：
                    </div>
                    <p className="mt-1 leading-relaxed">
                      当前商品「{selectedTemplateProduct?.name}」缺失字段{' '}
                      <code className="font-mono">{sugarTemplatePreview.missingFields.join(', ')}</code>
                      ，系统禁止输出 <code className="font-mono">&#123;&#123;sugar&#125;&#125;</code> 占位符或示例值 1.8g，要求先补录真实检测值。
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : activeTab === 'corpus' ? (
        <section className="space-y-4">
          {/* Corpus T/V/X Summary & Provenance */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setCorpusClassFilter('all')}
              className={`rounded-lg border p-3 text-left text-xs ${
                corpusClassFilter === 'all'
                  ? 'border-[#16382E] bg-[#F3F7F5]'
                  : 'border-[#E3E6E3] bg-white'
              }`}
            >
              <div className="text-[#535E58]">Overture 原始语料总计</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[#141916]">
                {corpusStats.total} 组
              </div>
            </button>
            <button
              type="button"
              onClick={() => setCorpusClassFilter('T')}
              className={`rounded-lg border p-3 text-left text-xs ${
                corpusClassFilter === 'T'
                  ? 'border-[#15803D] bg-[#ECFDF3]'
                  : 'border-[#E3E6E3] bg-white'
              }`}
            >
              <div className="text-[#535E58]">T · 表达模板（可复用语气）</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[#14532D]">
                {corpusStats.t} 条
              </div>
            </button>
            <button
              type="button"
              onClick={() => setCorpusClassFilter('V')}
              className={`rounded-lg border p-3 text-left text-xs ${
                corpusClassFilter === 'V'
                  ? 'border-[#D97706] bg-[#FFFBEB]'
                  : 'border-[#E3E6E3] bg-white'
              }`}
            >
              <div className="text-[#535E58]">V · 证据变量（须绑定字段）</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[#92400E]">
                {corpusStats.v} 条
              </div>
            </button>
            <button
              type="button"
              onClick={() => setCorpusClassFilter('X')}
              className={`rounded-lg border p-3 text-left text-xs ${
                corpusClassFilter === 'X'
                  ? 'border-[#991B1B] bg-[#FEF2F2]'
                  : 'border-[#E3E6E3] bg-white'
              }`}
            >
              <div className="text-[#535E58]">X · 须重写（禁止原样套用）</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[#991B1B]">
                {corpusStats.x} 条
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E3E6E3] bg-white px-4 py-3">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7C8781]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={corpusQuery}
                onChange={(e) => setCorpusQuery(e.target.value)}
                placeholder="按编号（A01/H53）、类别、原文或复核意见检索…"
                aria-label="检索 55 组转译语料"
                className="w-full rounded-md border border-[#D4DAD6] bg-white py-1.5 pl-8 pr-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>
            <span className="font-mono text-[11px] text-[#535E58]">
              来源：Ally-liu/Overture v1.3.1 @ {upstreamCorpus[0]?.sourceProvenance.commitSha.slice(0, 7) ?? '4fad346'} · 保留 v1.3 变量模板，按独立复核防幻觉拦截
            </span>
          </div>

          <div className="overflow-hidden rounded-lg border border-[#E3E6E3] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E6E3] bg-[#F7F8F7] text-[#535E58]">
                    <th className="px-4 py-3 font-medium">编号 / 分类</th>
                    <th className="px-4 py-3 font-medium">内地原文 / 普通直译</th>
                    <th className="px-4 py-3 font-medium">A 原版港式繁中 &amp; 英文（留档）</th>
                    <th className="px-4 py-3 font-medium">Phase 1.5 复核意见与防幻觉拦截</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E6E3]">
                  {filteredCorpus.map((item) => (
                    <tr key={item.id} className="align-top hover:bg-[#FAFBF9]">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#141916]">{item.id}</div>
                        <div className="mt-1">
                          <CorpusClassBadge classification={item.classification} />
                        </div>
                        <div className="mt-1 text-[10px] text-[#7C8781]">{item.category}</div>
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <div className="font-medium text-[#141916]">{item.mainlandOriginal}</div>
                        <div className="mt-1 text-[11px] text-[#7C8781]">
                          直译：{item.literalTranslation}
                        </div>
                      </td>
                      <td className="max-w-sm px-4 py-3">
                        <div className="text-[#141916]">{item.localizedTc}</div>
                        <div className="mt-1 text-[11px] text-[#535E58]">{item.localizedEn}</div>
                        {item.upstreamVarTemplateTc && item.upstreamVarTemplateTc !== '＝港版' ? (
                          <div className="mt-1.5 rounded border border-[#E3E6E3] bg-[#FAFBF9] px-2 py-1 text-[10px] text-[#3F4943]">
                            Overture v1.3 变量槽位（A标注 {item.upstreamTemplateType}）：{item.upstreamVarTemplateTc}
                          </div>
                        ) : null}
                        {item.safeTemplate ? (
                          <div className="mt-1.5 rounded border border-[#C9DBD3] bg-[#F3F7F5] px-2 py-1 text-[10px] text-[#16382E]">
                            引擎强约束变量模板：{item.safeTemplate.templateZhHK}（必填：{item.safeTemplate.requiredFields.join(', ')}）
                          </div>
                        ) : null}
                      </td>
                      <td className="max-w-sm space-y-1.5 px-4 py-3">
                        <div className="text-[11px] font-medium text-[#141916]">
                          {item.reviewNote}
                        </div>
                        {!item.evidenceGuard.autoApplyAllowed ? (
                          <div className="flex items-start gap-1.5 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[10px] text-[#991B1B]">
                            <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>
                              禁止原样自动写入商品文案：{item.evidenceGuard.flags[0]?.reason}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-[10px] text-[#14532D]">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            语气表达可参考（仍须符合商品实况）
                          </div>
                        )}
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
          {/* Workspace Sub-toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-md border border-[#E3E6E3] bg-white p-0.5 text-xs">
              {(
                [
                  ['all', '全部'],
                  ['pending', '待审阅'],
                  ['adopted', '已采纳'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`rounded px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                    statusFilter === val
                      ? 'bg-[#E9F1ED] text-[#16382E]'
                      : 'text-[#535E58] hover:text-[#141916]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={adoptAllPendingTranslations}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#16382E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                批量采纳（跳过复查拦截项）
              </button>

              <button
                type="button"
                onClick={() => onNavigate('storefront')}
                className="rounded-md border border-[#E3E6E3] bg-white px-3 py-1.5 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3]"
              >
                预览店铺效果
              </button>
            </div>
          </div>

          {/* Column Headers (Desktop) */}
          <div className="hidden grid-cols-12 gap-4 px-2 text-xs font-semibold text-[#535E58] lg:grid">
            <div className="col-span-3">内地原始文案</div>
            <div className="col-span-3">普通直译（生硬简繁对照）</div>
            <div className="col-span-6">BrandBridge 本地化文案（繁中及英文 · 实时二次事实复查）</div>
          </div>

          {/* Comparison Cards */}
          <div className="space-y-4">
            {filteredEntries.map((entry) => {
              const isAdopted = entry.status === 'adopted';
              const secondCheck = evaluateTranslationEntry(entry);
              const isBlockedBySecondCheck = secondCheck.status === 'BLOCK';

              return (
                <article
                  key={entry.id}
                  className={`rounded-lg border bg-white ${
                    isBlockedBySecondCheck
                      ? 'border-[#FECACA]'
                      : isAdopted
                        ? 'border-[#BBF7D0]'
                        : 'border-[#E3E6E3]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6E3] px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#141916]">{entry.label}</span>
                      {entry.rationaleTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-[#E3E6E3] bg-[#F7F8F7] px-2 py-0.5 text-[11px] text-[#3F4943]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <CheckStatusBadge status={secondCheck.status} />
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          isAdopted
                            ? 'border-[#BBF7D0] bg-[#ECFDF3] text-[#14532D]'
                            : 'border-[#E3E6E3] bg-[#F7F8F7] text-[#535E58]'
                        }`}
                      >
                        {isAdopted ? '已采纳并同步店铺' : '待审阅'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 divide-y divide-[#E3E6E3] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                    {/* Col 1: Mainland Original */}
                    <div className="p-4 lg:col-span-3">
                      <div className="mb-1.5 text-[11px] font-medium text-[#535E58] lg:hidden">
                        内地原始文案
                      </div>
                      <p className="text-xs leading-relaxed text-[#141916]">{entry.mainlandOriginal}</p>
                    </div>

                    {/* Col 2: Literal Machine Translation */}
                    <div className="bg-[#FAFBF9] p-4 lg:col-span-3">
                      <div className="mb-1.5 text-[11px] font-medium text-[#535E58] lg:hidden">
                        普通直译
                      </div>
                      <p className="text-xs leading-relaxed text-[#535E58]">
                        {entry.literalTranslation}
                      </p>
                      <p className="mt-2.5 text-[11px] leading-relaxed text-[#92400E]">
                        直接繁简转换保留了内地电商黑话或未经证实的宣称，缺乏香港市场合规与信任表达。
                      </p>
                    </div>

                    {/* Col 3: Editable TC + EN + Live Second-Pass Fact Check */}
                    <div className="space-y-3 p-4 lg:col-span-6">
                      <div>
                        <label
                          htmlFor={`tr-tc-${entry.id}`}
                          className="block text-[11px] font-medium text-[#16382E]"
                        >
                          港式繁体中文（Traditional Chinese · HK）
                        </label>
                        <textarea
                          id={`tr-tc-${entry.id}`}
                          rows={2}
                          value={entry.localizedTc}
                          onChange={(e) =>
                            updateTranslationText(entry.id, e.target.value, entry.localizedEn)
                          }
                          className="mt-1 w-full rounded-md border border-[#C9DBD3] bg-white px-2.5 py-1.5 text-xs leading-relaxed text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`tr-en-${entry.id}`}
                          className="block text-[11px] font-medium text-[#16382E]"
                        >
                          地道英文文案（English）
                        </label>
                        <textarea
                          id={`tr-en-${entry.id}`}
                          rows={2}
                          value={entry.localizedEn}
                          onChange={(e) =>
                            updateTranslationText(entry.id, entry.localizedTc, e.target.value)
                          }
                          className="mt-1 w-full rounded-md border border-[#C9DBD3] bg-white px-2.5 py-1.5 text-xs leading-relaxed text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                        />
                      </div>

                      {/* Live Second-Pass Check Findings */}
                      {secondCheck.flags.length > 0 ? (
                        <div
                          className={`space-y-1 rounded-md border p-2.5 text-[11px] ${
                            isBlockedBySecondCheck
                              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                              : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            转译后二次事实一致性复查提醒：
                          </div>
                          <ul className="list-disc space-y-0.5 pl-4">
                            {secondCheck.flags.map((flag, idx) => (
                              <li key={`${flag.kind}-${idx}`}>{flag.reason}</li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[11px] text-[#14532D]">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          二次复查通过：未检出无依据数值、认证、运费或违规宣称升级
                        </div>
                      )}

                      <p className="text-[11px] leading-relaxed text-[#535E58]">
                        转译说明：{entry.rationaleNote}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => adoptTranslation(entry.id)}
                          disabled={isBlockedBySecondCheck}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#16382E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {isBlockedBySecondCheck
                            ? '二次复查拦截（须修订）'
                            : isAdopted
                              ? '更新已采纳文案'
                              : '采纳至店铺'}
                        </button>

                        {isAdopted ? (
                          <button
                            type="button"
                            onClick={() => revertTranslation(entry.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3]"
                          >
                            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                            撤销采纳
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => resetTranslationToDefault(entry.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E3E6E3] bg-white px-2.5 py-1.5 text-xs text-[#535E58] transition-colors hover:bg-[#F3F5F3] hover:text-[#141916]"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          恢复建议译文
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
