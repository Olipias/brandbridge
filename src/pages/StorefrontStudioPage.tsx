import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  ExternalLink,
  Monitor,
  Palette,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import initialStorefrontJson from '../data/initialStorefront.json';
import { CustomerStorefront } from '../components/storefront/CustomerStorefront';
import { STOREFRONT_THEMES, useWorkspace } from '../store/WorkspaceContext';
import type { StorefrontConfig } from '../types/domain';

interface StorefrontStudioPageProps {
  onOpenStorefront: () => void;
}

export const StorefrontStudioPage: React.FC<StorefrontStudioPageProps> = ({
  onOpenStorefront,
}) => {
  const { state, compliance, updateStorefront, patchStorefront, applyThemePreset, showToast } =
    useWorkspace();

  const [editorTab, setEditorTab] = useState<'visual' | 'json'>('visual');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewLocale, setPreviewLocale] = useState<'tc' | 'en'>(state.storefront.defaultLocale);

  // Live synced JSON text editor
  const [jsonText, setJsonText] = useState(() => JSON.stringify(state.storefront, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    setJsonText(JSON.stringify(state.storefront, null, 2));
    setJsonError(null);
  }, [state.storefront]);

  const handleJsonChange = (raw: string) => {
    setJsonText(raw);
    try {
      const parsed = JSON.parse(raw) as StorefrontConfig;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !parsed.paletteOverride ||
        !parsed.hero ||
        !parsed.sections
      ) {
        setJsonError('JSON 缺少必需字段：paletteOverride、hero 或 sections');
        return;
      }
      setJsonError(null);
      updateStorefront(parsed);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'JSON 语法错误');
    }
  };

  const handleResetDefaultStorefront = () => {
    updateStorefront(JSON.parse(JSON.stringify(initialStorefrontJson)) as StorefrontConfig);
    showToast('已还原默认店铺 JSON 配置');
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Left Panel: Theme, Visual Settings & Live Structured JSON Editor */}
      <section className="flex flex-col rounded-lg border border-[#E3E6E3] bg-white xl:col-span-5">
        <div className="flex items-center justify-between border-b border-[#E3E6E3] px-4 py-3">
          <div className="inline-flex rounded-md border border-[#E3E6E3] bg-[#F7F8F7] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setEditorTab('visual')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                editorTab === 'visual'
                  ? 'bg-white text-[#16382E] shadow-2xs'
                  : 'text-[#535E58] hover:text-[#141916]'
              }`}
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              主题与可视化配置
            </button>
            <button
              type="button"
              onClick={() => setEditorTab('json')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                editorTab === 'json'
                  ? 'bg-white text-[#16382E] shadow-2xs'
                  : 'text-[#535E58] hover:text-[#141916]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              结构化 JSON 配置
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetDefaultStorefront}
            className="inline-flex items-center gap-1 text-xs text-[#535E58] hover:text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            还原默认
          </button>
        </div>

        {editorTab === 'visual' ? (
          <div className="space-y-5 overflow-y-auto p-4 text-xs">
            {/* 3 Preset Themes */}
            <div>
              <h3 className="font-semibold text-[#141916]">三套预设店铺主题</h3>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5">
                {STOREFRONT_THEMES.map((theme) => {
                  const selected = state.storefront.themeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => applyThemePreset(theme.id)}
                      className={`flex items-start justify-between gap-3 rounded-md border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                        selected
                          ? 'border-[#16382E] bg-[#F3F7F5]'
                          : 'border-[#E3E6E3] bg-white hover:bg-[#FAFBF9]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-semibold text-[#141916]">
                          <span>{theme.nameCn}</span>
                          <span className="font-normal text-[#7C8781]" translate="no">
                            {theme.nameEn}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#535E58]">
                          {theme.description}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                        <span
                          className="h-4 w-4 rounded-full border border-black/10"
                          style={{ backgroundColor: theme.palette.pageBg }}
                        />
                        <span
                          className="h-4 w-4 rounded-full border border-black/10"
                          style={{ backgroundColor: theme.palette.primary }}
                        />
                        <span
                          className="h-4 w-4 rounded-full border border-black/10"
                          style={{ backgroundColor: theme.palette.accent }}
                        />
                        {selected ? (
                          <Check className="ml-1 h-4 w-4 text-[#16382E]" aria-hidden="true" />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Color Palette Fine-tuning */}
            <div className="border-t border-[#E3E6E3] pt-4">
              <h3 className="font-semibold text-[#141916]">主色调与背景微调</h3>
              <div className="mt-2.5 grid grid-cols-3 gap-2.5">
                {(
                  [
                    ['pageBg', '页面底色'],
                    ['primary', '品牌主色'],
                    ['accent', '强调色'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex flex-col gap-1.5 rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-2.5"
                  >
                    <span className="text-[11px] text-[#535E58]">{label}</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={state.storefront.paletteOverride[key]}
                        onChange={(e) =>
                          patchStorefront({
                            paletteOverride: {
                              ...state.storefront.paletteOverride,
                              [key]: e.target.value,
                            },
                          })
                        }
                        className="h-6 w-7 cursor-pointer rounded border border-[#D4DAD6] bg-white p-0.5"
                      />
                      <span className="font-mono text-[11px] uppercase text-[#141916]">
                        {state.storefront.paletteOverride[key]}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Hero Copy */}
            <div className="space-y-3 border-t border-[#E3E6E3] pt-4">
              <h3 className="font-semibold text-[#141916]">首页主视觉文案（繁英实时联动）</h3>
              <div>
                <label htmlFor="hero-title-tc" className="block text-[11px] text-[#535E58]">
                  主视觉标题（繁体中文）
                </label>
                <input
                  id="hero-title-tc"
                  type="text"
                  value={state.storefront.hero.titleTc}
                  onChange={(e) =>
                    patchStorefront({
                      hero: { ...state.storefront.hero, titleTc: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                />
              </div>
              <div>
                <label htmlFor="hero-title-en" className="block text-[11px] text-[#535E58]">
                  主视觉标题（English）
                </label>
                <input
                  id="hero-title-en"
                  type="text"
                  value={state.storefront.hero.titleEn}
                  onChange={(e) =>
                    patchStorefront({
                      hero: { ...state.storefront.hero, titleEn: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                />
              </div>

              <div>
                <label htmlFor="featured-prod-select" className="block text-[11px] text-[#535E58]">
                  首屏主推置顶商品
                </label>
                <select
                  id="featured-prod-select"
                  value={state.storefront.featuredProductId}
                  onChange={(e) => patchStorefront({ featuredProductId: e.target.value })}
                  className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                >
                  {state.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}（{p.status === 'active' ? '上架中' : '已下架'}）
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Section Switches */}
            <div className="space-y-2 border-t border-[#E3E6E3] pt-4">
              <h3 className="font-semibold text-[#141916]">模块显示与合规门控</h3>
              {(
                [
                  ['showFeaturedSpotlight', '显示首屏置顶主推商品栏'],
                  ['showComplianceTrustBar', '显示香港营养与致敏信任条'],
                  ['showNutritionAndAllergenBadges', '在商品卡片展示糖分与致敏物标签'],
                  ['showPdpoFooter', '挂载香港 PDPO 私隐政策与退换条款页脚'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="flex cursor-pointer items-center justify-between py-1">
                  <span className="text-[#3F4943]">{label}</span>
                  <input
                    type="checkbox"
                    checked={state.storefront.sections[field]}
                    onChange={(e) =>
                      patchStorefront({
                        sections: {
                          ...state.storefront.sections,
                          [field]: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#16382E]"
                  />
                </label>
              ))}

              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2]/60 p-3">
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="font-medium text-[#991B1B]">
                    自动隐藏「高风险合规拦截」商品（默认开启）
                  </span>
                  <input
                    type="checkbox"
                    checked={state.storefront.hideComplianceBlockedProducts}
                    onChange={(e) =>
                      patchStorefront({
                        hideComplianceBlockedProducts: e.target.checked,
                        gateExplicitlyToggled: true,
                      })
                    }
                    className="h-4 w-4 shrink-0 accent-[#991B1B]"
                  />
                </label>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#7F1D1D]">
                  取消勾选仅用于商家后台沙盒检视；无论是否显示，高风险拦截商品均禁止加入购物袋及模拟结账，且独立顾客店铺始终强制拦截隐藏。
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-md border border-[#E3E6E3] bg-[#FAFBF9] px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#141916]">主视觉素材路径</div>
                  <div className="truncate font-mono text-[10px] text-[#535E58]" translate="no">
                    {state.storefront.hero.imageUrl || '/assets/mistleaf/hero-banner.jpg'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    patchStorefront({
                      hero: { ...state.storefront.hero, imageUrl: '/assets/mistleaf/hero-banner.jpg' },
                    });
                    showToast('已重置主视觉图片路径为默认本地素材');
                  }}
                  className="shrink-0 rounded border border-[#D4DAD6] bg-white px-2 py-1 text-[11px] font-medium text-[#16382E] hover:bg-[#F3F7F5]"
                >
                  恢复默认主图
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col p-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="text-[#535E58]">
                直接编辑下方 JSON，右侧顾客店铺实时生效
              </span>
              <button
                type="button"
                onClick={() => {
                  setJsonText(JSON.stringify(state.storefront, null, 2));
                  setJsonError(null);
                }}
                className="font-medium text-[#16382E] hover:underline"
              >
                格式化 JSON
              </button>
            </div>

            {jsonError ? (
              <div
                role="alert"
                className="mb-2.5 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>JSON 解析提示：{jsonError}</span>
              </div>
            ) : null}

            <label htmlFor="storefront-json-textarea" className="sr-only">
              店铺结构化 JSON 配置编辑器
            </label>
            <textarea
              id="storefront-json-textarea"
              spellCheck={false}
              value={jsonText}
              onChange={(e) => handleJsonChange(e.target.value)}
              rows={26}
              className="flex-1 resize-none rounded-md border border-[#D4DAD6] bg-[#FAFBF9] p-3 font-mono text-[11px] leading-relaxed text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            />
          </div>
        )}
      </section>

      {/* Right Panel: Interactive Live Storefront Preview */}
      <section className="flex flex-col overflow-hidden rounded-lg border border-[#E3E6E3] bg-white xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6E3] bg-[#FAFBF9] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-md border border-[#E3E6E3] bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewport('desktop')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  viewport === 'desktop'
                    ? 'bg-[#E9F1ED] text-[#16382E]'
                    : 'text-[#535E58] hover:text-[#141916]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                桌面预览
              </button>
              <button
                type="button"
                onClick={() => setViewport('mobile')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  viewport === 'mobile'
                    ? 'bg-[#E9F1ED] text-[#16382E]'
                    : 'text-[#535E58] hover:text-[#141916]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                手机预览 (390px)
              </button>
            </div>

            <div className="inline-flex rounded-md border border-[#E3E6E3] bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPreviewLocale('tc')}
                className={`rounded px-2 py-1 font-medium ${
                  previewLocale === 'tc' ? 'bg-[#16382E] text-white' : 'text-[#535E58]'
                }`}
              >
                繁體中文
              </button>
              <button
                type="button"
                onClick={() => setPreviewLocale('en')}
                className={`rounded px-2 py-1 font-medium ${
                  previewLocale === 'en' ? 'bg-[#16382E] text-white' : 'text-[#535E58]'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenStorefront}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#C9DBD3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#16382E] transition-colors hover:bg-[#F3F7F5]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            全屏体验顾客店铺
          </button>
        </div>

        <div className="flex flex-1 justify-center overflow-y-auto bg-[#ECEFED] p-3 sm:p-4">
          <div
            className={`max-h-[760px] w-full overflow-y-auto rounded-lg border border-[#D4DAD6] bg-white shadow-sm transition-[max-width,border-radius] duration-200 ${
              viewport === 'mobile' ? 'max-w-[390px] rounded-[28px] border-[6px] border-[#1E2421]' : ''
            }`}
          >
            <CustomerStorefront
              brand={state.brand}
              products={state.products}
              config={state.storefront}
              complianceStatusMap={compliance.productStatusMap}
              productIssuesMap={compliance.productIssuesMap}
              allergenInspectionMap={compliance.allergenInspectionMap}
              localeOverride={previewLocale}
              onLocaleChange={setPreviewLocale}
              compactMobilePreview={viewport === 'mobile'}
            />
          </div>
        </div>
      </section>
    </div>
  );
};
