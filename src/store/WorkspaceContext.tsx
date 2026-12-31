import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import storefrontThemesJson from '../data/storefrontThemes.json';
import {
  OVERTURE_CORPUS_ENTRIES,
  RULE_PACKS,
  TEN_SAMPLE_RECONCILIATION,
} from '../data/upstreamLoader';
import {
  evaluateCompliance,
  type ComplianceEvaluationSummary,
} from '../engine/complianceEngine';
import { runPostTranslationSecondCheck } from '../engine/corpusAdapter';
import type { ParsedFileImportResult } from '../engine/fileImportParser';
import type { NormalizedRulePack } from '../engine/ruleSourceAdapter';
import type { TenSampleReconciliationRow } from '../engine/tenSampleReconciler';
import {
  createInitialWorkspaceState,
  loadWorkspaceState,
  resetWorkspaceStorage,
  saveWorkspaceState,
} from '../services/storageService';
import type {
  ActivityLogItem,
  AiCommandPlan,
  BrandProfile,
  NutritionFacts,
  PostTranslationCheckResult,
  Product,
  ProjectSnapshot,
  RuleSourceId,
  StorefrontConfig,
  StorefrontThemeId,
  StorefrontThemePreset,
  TranslationEntry,
  UpstreamCorpusEntry,
  WorkbenchPageId,
  WorkspaceState,
} from '../types/domain';

export const STOREFRONT_THEMES = storefrontThemesJson as StorefrontThemePreset[];
export const COMPLIANCE_RULES = RULE_PACKS.overture_v15_reviewed.rules;

interface WorkspaceContextValue {
  state: WorkspaceState;
  activeRulePack: NormalizedRulePack;
  upstreamCorpus: UpstreamCorpusEntry[];
  tenSampleReconciliation: TenSampleReconciliationRow[];
  compliance: ComplianceEvaluationSummary;
  toast: string | null;
  dismissToast: () => void;
  showToast: (message: string) => void;
  setRuleSourceId: (sourceId: RuleSourceId) => void;
  evaluateTranslationEntry: (entry: TranslationEntry) => PostTranslationCheckResult;
  loadDemoData: () => void;
  resetAllDemoData: () => void;
  updateBrand: (patch: Partial<BrandProfile>) => void;
  applyFileImport: (result: ParsedFileImportResult) => void;
  updateProduct: (productId: string, patch: Partial<Product>) => void;
  updateProductNutrition: (
    productId: string,
    nutritionPatch: Partial<NutritionFacts>,
    sourceNote?: string,
  ) => void;
  addProduct: (product: Product) => void;
  confirmComplianceIssue: (
    issueId: string,
    reviewerNote: string,
    productPatch?: Partial<Product>,
  ) => boolean;
  revokeComplianceConfirmation: (issueId: string) => void;
  updateTranslationText: (entryId: string, localizedTc: string, localizedEn: string) => void;
  adoptTranslation: (entryId: string) => boolean;
  revertTranslation: (entryId: string) => void;
  resetTranslationToDefault: (entryId: string) => void;
  adoptAllPendingTranslations: () => void;
  updateStorefront: (next: StorefrontConfig) => void;
  patchStorefront: (patch: Partial<StorefrontConfig>) => void;
  applyThemePreset: (themeId: StorefrontThemeId) => void;
  setAiMode: (mode: 'local_mock' | 'cloud_reserved') => void;
  addAiPlan: (plan: AiCommandPlan) => void;
  executeAiPlan: (planId: string) => void;
  cancelAiPlan: (planId: string) => void;
  undoLastAiAction: () => void;
  redoLastAiAction: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function makeLog(module: WorkbenchPageId, title: string, detail: string): ActivityLogItem {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    module,
    title,
    detail,
  };
}

function captureSnapshot(state: WorkspaceState): ProjectSnapshot {
  return JSON.parse(
    JSON.stringify({
      brand: state.brand,
      products: state.products,
      storefront: state.storefront,
      translations: state.translations,
      manualConfirmations: state.manualConfirmations,
    }),
  ) as ProjectSnapshot;
}

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<WorkspaceState>(() => loadWorkspaceState());
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    saveWorkspaceState(state);
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  const activeSourceId: RuleSourceId = state.activeRuleSourceId ?? 'overture_v15_reviewed';
  const activeRulePack = RULE_PACKS[activeSourceId] ?? RULE_PACKS.overture_v15_reviewed;

  const compliance = useMemo(
    () =>
      evaluateCompliance(
        state.products,
        activeRulePack.rules,
        state.manualConfirmations,
        activeSourceId,
      ),
    [state.products, activeRulePack.rules, state.manualConfirmations, activeSourceId],
  );

  const setRuleSourceId = useCallback(
    (sourceId: RuleSourceId) => {
      const pack = RULE_PACKS[sourceId];
      if (!pack) return;
      setState((prev) => ({
        ...prev,
        activeRuleSourceId: sourceId,
        activityLog: [
          makeLog('compliance', `切换预检规则包：${pack.provenance.sourceName}`, pack.provenance.upstreamVersion),
          ...prev.activityLog,
        ].slice(0, 40),
        lastSavedAt: new Date().toISOString(),
      }));
      showToast(`已切换规则包为「${pack.provenance.sourceName}」`);
    },
    [showToast],
  );

  const evaluateTranslationEntry = useCallback(
    (entry: TranslationEntry): PostTranslationCheckResult => {
      const product =
        entry.targetType === 'product'
          ? state.products.find((p) => p.id === entry.targetId)
          : undefined;
      return runPostTranslationSecondCheck(entry.localizedTc, entry.localizedEn, {
        targetType: entry.targetType,
        mainlandOriginal: entry.mainlandOriginal,
        product,
        brand: state.brand,
        hasShippingPolicy:
          entry.targetType === 'brand' && state.brand.freeShippingThresholdHkd > 0,
      });
    },
    [state.products, state.brand],
  );

  const loadDemoData = useCallback(() => {
    const fresh = createInitialWorkspaceState();
    setState({
      ...fresh,
      activityLog: [
        makeLog(
          'brand',
          '已重新载入「山雾茶研」模拟资料（demoOnly）',
          '已载入品牌基础资料、6 款模拟商品及 Phase 1.5 复核预检规则。',
        ),
        ...fresh.activityLog,
      ],
    });
    showToast('已载入「山雾茶研」完整模拟品牌与 6 款商品数据');
  }, [showToast]);

  const resetAllDemoData = useCallback(() => {
    const fresh = resetWorkspaceStorage();
    setState({
      ...fresh,
      activityLog: [
        makeLog(
          'overview',
          '已一键恢复初始演示数据',
          '本地缓存已重置为默认模拟状态，所有预检风险点与转译条目已复位。',
        ),
      ],
    });
    showToast('已恢复初始演示数据');
  }, [showToast]);

  const updateBrand = useCallback((patch: Partial<BrandProfile>) => {
    setState((prev) => ({
      ...prev,
      brand: { ...prev.brand, ...patch },
      storefront:
        patch.heroImageUrl !== undefined
          ? {
              ...prev.storefront,
              hero: { ...prev.storefront.hero, imageUrl: patch.heroImageUrl },
            }
          : prev.storefront,
      lastSavedAt: new Date().toISOString(),
    }));
  }, []);

  const applyFileImport = useCallback(
    (result: ParsedFileImportResult) => {
      setState((prev) => {
        const nextBrand: BrandProfile = {
          ...prev.brand,
          ...(result.updatedBrand ?? {}),
          ...(result.logoDataUrl ? { logoUrl: result.logoDataUrl } : {}),
          ...(result.heroDataUrl ? { heroImageUrl: result.heroDataUrl } : {}),
        };

        const importedWithMeta = (result.importedProducts ?? []).map((p) => ({
          ...p,
          demoOnly: false,
          evidenceMeta: {
            sourceType: 'MERCHANT' as const,
            sourceRef: `本地文件导入：${result.asset.name}`,
            verified: true,
            demoOnly: false,
            packagingType: 'prepackaged' as const,
            hasCompleteBackLabel: false,
          },
        }));

        const nextProducts = importedWithMeta.length
          ? [
              ...prev.products,
              ...importedWithMeta.filter(
                (imp) => !prev.products.some((existing) => existing.id === imp.id),
              ),
            ]
          : prev.products;

        const nextStorefront: StorefrontConfig = result.heroDataUrl
          ? {
              ...prev.storefront,
              hero: { ...prev.storefront.hero, imageUrl: result.heroDataUrl },
            }
          : prev.storefront;

        return {
          ...prev,
          brand: nextBrand,
          products: nextProducts,
          storefront: nextStorefront,
          uploadedAssets: [result.asset, ...prev.uploadedAssets],
          activityLog: [
            makeLog('brand', `导入本地文件：${result.asset.name}`, result.notice),
            ...prev.activityLog,
          ].slice(0, 40),
          lastSavedAt: new Date().toISOString(),
        };
      });
      showToast(result.notice);
    },
    [showToast],
  );

  const updateProduct = useCallback((productId: string, patch: Partial<Product>) => {
    setState((prev) => {
      const target = prev.products.find((p) => p.id === productId);
      const nextProducts = prev.products.map((p) =>
        p.id === productId ? { ...p, ...patch } : p,
      );
      return {
        ...prev,
        products: nextProducts,
        activityLog: target
          ? [
              makeLog(
                'products',
                `更新商品资料：${target.name}`,
                '已保存商品信息并自动触发 Phase 1.5 预检引擎实时复算。',
              ),
              ...prev.activityLog,
            ].slice(0, 40)
          : prev.activityLog,
        lastSavedAt: new Date().toISOString(),
      };
    });
  }, []);

  const updateProductNutrition = useCallback(
    (productId: string, nutritionPatch: Partial<NutritionFacts>, sourceNote?: string) => {
      setState((prev) => {
        const target = prev.products.find((p) => p.id === productId);
        const nextProducts = prev.products.map((p) =>
          p.id === productId
            ? {
                ...p,
                nutrition: { ...p.nutrition, ...nutritionPatch },
                nutritionSourceNote: sourceNote || p.nutritionSourceNote,
              }
            : p,
        );
        return {
          ...prev,
          products: nextProducts,
          activityLog: target
            ? [
                makeLog(
                  'compliance',
                  `补充真实营养检测值：${target.name}`,
                  sourceNote
                    ? `已更新营养表数值（来源备注：${sourceNote}），预检引擎已重新计算。`
                    : '已更新商品营养表数值，预检引擎已重新计算。',
                ),
                ...prev.activityLog,
              ].slice(0, 40)
            : prev.activityLog,
          lastSavedAt: new Date().toISOString(),
        };
      });
      showToast('已保存补充的营养数值并完成实时预检复算');
    },
    [showToast],
  );

  const addProduct = useCallback(
    (product: Product) => {
      setState((prev) => ({
        ...prev,
        products: [
          {
            ...product,
            demoOnly: false,
            evidenceMeta: product.evidenceMeta ?? {
              sourceType: 'MERCHANT',
              verified: true,
              demoOnly: false,
              packagingType: 'prepackaged',
              hasCompleteBackLabel: false,
            },
          },
          ...prev.products,
        ],
        activityLog: [
          makeLog('products', `新增商品：${product.name}`, `SKU ${product.sku} 已加入商品目录并自动预检。`),
          ...prev.activityLog,
        ].slice(0, 40),
        lastSavedAt: new Date().toISOString(),
      }));
      showToast(`已新增商品「${product.name}」`);
    },
    [showToast],
  );

  const confirmComplianceIssue = useCallback(
    (issueId: string, reviewerNote: string, productPatch?: Partial<Product>): boolean => {
      const issue = compliance.issues.find((item) => item.issueId === issueId);
      if (!issue || !issue.canConfirmByHuman) {
        showToast('缺失商品营养事实不可通过点击确认消除，必须录入真实检测数据。');
        return false;
      }

      const now = new Date().toISOString();
      setState((prev) => {
        const existingProduct = prev.products.find((p) => p.id === issue.productId);
        const previousProductPatch: Partial<Product> | undefined =
          existingProduct && productPatch
            ? (Object.keys(productPatch) as Array<keyof Product>).reduce<Partial<Product>>(
                (acc, key) => {
                  (acc as Record<string, unknown>)[key] = existingProduct[key];
                  return acc;
                },
                {},
              )
            : undefined;

        const nextProducts = productPatch
          ? prev.products.map((p) => (p.id === issue.productId ? { ...p, ...productPatch } : p))
          : prev.products;

        return {
          ...prev,
          products: nextProducts,
          manualConfirmations: {
            ...prev.manualConfirmations,
            [issueId]: {
              issueId,
              confirmedAt: now,
              reviewerNote: reviewerNote.trim() || '商家已人工核对并确认修改意见',
              snapshot: {
                productId: issue.productId,
                productName: issue.productName,
                ruleId: issue.ruleId,
                ruleName: issue.ruleName,
                ruleCategory: issue.ruleCategory,
                verificationLabel: issue.verificationLabel,
                severity: issue.severity,
                status: issue.status,
                conflict: issue.conflict,
                basisType: issue.basisType,
                sourceIds: issue.sourceIds,
                demoOnly: issue.demoOnly,
                locationLabel: issue.locationLabel,
                originalData: issue.originalData,
                basis: issue.basis,
                suggestion: issue.suggestion,
              },
              previousProductPatch,
            },
          },
          activityLog: [
            makeLog(
              'compliance',
              `完成人工预检确认：${issue.productName}`,
              `规则 ${issue.ruleId} 已记录人工确认意见。`,
            ),
            ...prev.activityLog,
          ].slice(0, 40),
          lastSavedAt: now,
        };
      });
      showToast(`已记录「${issue.productName}」的人工复核确认`);
      return true;
    },
    [compliance.issues, showToast],
  );

  const revokeComplianceConfirmation = useCallback(
    (issueId: string) => {
      setState((prev) => {
        const existingRecord = prev.manualConfirmations[issueId];
        const nextConfirmations = { ...prev.manualConfirmations };
        delete nextConfirmations[issueId];

        const nextProducts =
          existingRecord?.snapshot && existingRecord.previousProductPatch
            ? prev.products.map((p) =>
                p.id === existingRecord.snapshot!.productId
                  ? { ...p, ...existingRecord.previousProductPatch }
                  : p,
              )
            : prev.products;

        return {
          ...prev,
          products: nextProducts,
          manualConfirmations: nextConfirmations,
          activityLog: [
            makeLog('compliance', '撤销人工预检确认', `已恢复条目 ${issueId} 为待复核状态。`),
            ...prev.activityLog,
          ].slice(0, 40),
          lastSavedAt: new Date().toISOString(),
        };
      });
      showToast('已撤销该条人工确认并恢复至待复核状态');
    },
    [showToast],
  );

  const updateTranslationText = useCallback(
    (entryId: string, localizedTc: string, localizedEn: string) => {
      setState((prev) => ({
        ...prev,
        translations: prev.translations.map((entry) =>
          entry.id === entryId
            ? {
                ...entry,
                localizedTc,
                localizedEn,
                status: entry.status === 'adopted' ? 'adopted' : 'edited',
              }
            : entry,
        ),
        lastSavedAt: new Date().toISOString(),
      }));
    },
    [],
  );

  const adoptTranslation = useCallback(
    (entryId: string): boolean => {
      const entry = state.translations.find((t) => t.id === entryId);
      if (!entry) return false;

      // Mandatory Phase 1.5 Second-Pass Fact & Compliance Check BEFORE adoption!
      const secondCheck = evaluateTranslationEntry(entry);
      if (secondCheck.status === 'BLOCK') {
        showToast(
          `二次复查拦截，无法采纳：${secondCheck.flags[0]?.reason ?? '检测到无依据事实或违规宣称'}`,
        );
        return false;
      }

      const now = new Date().toISOString();
      setState((prev) => {
        const targetEntry = prev.translations.find((t) => t.id === entryId);
        if (!targetEntry) return prev;

        let nextBrand = prev.brand;
        let nextStorefront = prev.storefront;
        let nextProducts = prev.products;

        if (targetEntry.targetType === 'brand') {
          nextBrand = {
            ...prev.brand,
            taglineTc: targetEntry.localizedTc,
            taglineEn: targetEntry.localizedEn,
          };
          nextStorefront = {
            ...prev.storefront,
            hero: {
              ...prev.storefront.hero,
              subtitleTc: targetEntry.localizedTc,
              subtitleEn: targetEntry.localizedEn,
            },
          };
        } else if (targetEntry.targetType === 'product') {
          nextProducts = prev.products.map((p) =>
            p.id === targetEntry.targetId
              ? {
                  ...p,
                  marketingCopyTc: targetEntry.localizedTc,
                  marketingCopyEn: targetEntry.localizedEn,
                }
              : p,
          );
        }

        return {
          ...prev,
          brand: nextBrand,
          storefront: nextStorefront,
          products: nextProducts,
          translations: prev.translations.map((t) =>
            t.id === entryId ? { ...t, status: 'adopted', adoptedAt: now } : t,
          ),
          activityLog: [
            makeLog(
              'translation',
              `采纳文化转译（二次复查通过）：${targetEntry.label}`,
              '繁英本地化文案已同步至前台双语店铺。',
            ),
            ...prev.activityLog,
          ].slice(0, 40),
          lastSavedAt: now,
        };
      });
      showToast('二次复查通过：已采纳本地化文案并同步至前台双语店铺');
      return true;
    },
    [state.translations, evaluateTranslationEntry, showToast],
  );

  const revertTranslation = useCallback(
    (entryId: string) => {
      const initialFresh = createInitialWorkspaceState();
      setState((prev) => {
        const entry = prev.translations.find((t) => t.id === entryId);
        if (!entry) return prev;

        let nextProducts = prev.products;
        let nextStorefront = prev.storefront;
        if (entry.targetType === 'product') {
          const origProduct = initialFresh.products.find((p) => p.id === entry.targetId);
          if (origProduct) {
            nextProducts = prev.products.map((p) =>
              p.id === entry.targetId
                ? {
                    ...p,
                    marketingCopyTc: origProduct.marketingCopyTc,
                    marketingCopyEn: origProduct.marketingCopyEn,
                  }
                : p,
            );
          }
        } else if (entry.targetType === 'brand') {
          nextStorefront = {
            ...prev.storefront,
            hero: {
              ...prev.storefront.hero,
              subtitleTc: initialFresh.storefront.hero.subtitleTc,
              subtitleEn: initialFresh.storefront.hero.subtitleEn,
            },
          };
        }

        return {
          ...prev,
          products: nextProducts,
          storefront: nextStorefront,
          translations: prev.translations.map((t) =>
            t.id === entryId ? { ...t, status: 'pending', adoptedAt: undefined } : t,
          ),
          activityLog: [
            makeLog('translation', `撤销采纳：${entry.label}`, '已恢复该条为待审阅状态。'),
            ...prev.activityLog,
          ].slice(0, 40),
          lastSavedAt: new Date().toISOString(),
        };
      });
      showToast('已撤销该条文化转译采纳状态');
    },
    [showToast],
  );

  const resetTranslationToDefault = useCallback(
    (entryId: string) => {
      setState((prev) => ({
        ...prev,
        translations: prev.translations.map((t) =>
          t.id === entryId
            ? {
                ...t,
                localizedTc: t.defaultLocalizedTc,
                localizedEn: t.defaultLocalizedEn,
              }
            : t,
        ),
        lastSavedAt: new Date().toISOString(),
      }));
      showToast('已恢复经复核的建议译文');
    },
    [showToast],
  );

  const adoptAllPendingTranslations = useCallback(() => {
    const now = new Date().toISOString();
    let adoptedCount = 0;
    let blockedCount = 0;

    const allowedIds = new Set<string>();
    for (const entry of state.translations) {
      const check = evaluateTranslationEntry(entry);
      if (check.status === 'BLOCK') {
        blockedCount += 1;
      } else {
        allowedIds.add(entry.id);
        adoptedCount += 1;
      }
    }

    setState((prev) => {
      let nextBrand = prev.brand;
      let nextStorefront = prev.storefront;
      const productMap = new Map(prev.products.map((p) => [p.id, { ...p }]));

      const nextTranslations = prev.translations.map((entry) => {
        if (!allowedIds.has(entry.id)) return entry;
        if (entry.targetType === 'brand') {
          nextBrand = {
            ...nextBrand,
            taglineTc: entry.localizedTc,
            taglineEn: entry.localizedEn,
          };
          nextStorefront = {
            ...nextStorefront,
            hero: {
              ...nextStorefront.hero,
              subtitleTc: entry.localizedTc,
              subtitleEn: entry.localizedEn,
            },
          };
        } else if (entry.targetType === 'product') {
          const prod = productMap.get(entry.targetId);
          if (prod) {
            prod.marketingCopyTc = entry.localizedTc;
            prod.marketingCopyEn = entry.localizedEn;
          }
        }
        return { ...entry, status: 'adopted' as const, adoptedAt: now };
      });

      return {
        ...prev,
        brand: nextBrand,
        storefront: nextStorefront,
        products: Array.from(productMap.values()),
        translations: nextTranslations,
        activityLog: [
          makeLog(
            'translation',
            `批量采纳通过二次复查的文案（${adoptedCount} 条）`,
            blockedCount > 0
              ? `另有 ${blockedCount} 条因含无证据事实被二次复查自动跳过。`
              : '全部条目均通过二次事实一致性复查并同步至前台店铺。',
          ),
          ...prev.activityLog,
        ].slice(0, 40),
        lastSavedAt: now,
      };
    });

    showToast(
      blockedCount > 0
        ? `已采纳 ${adoptedCount} 条通过二次复查的文案；${blockedCount} 条因含无证据事实已自动拦截跳过`
        : `已采纳全部 ${adoptedCount} 条繁英本地化文案并同步至前台店铺`,
    );
  }, [state.translations, evaluateTranslationEntry, showToast]);

  const updateStorefront = useCallback((next: StorefrontConfig) => {
    setState((prev) => ({
      ...prev,
      storefront: next,
      lastSavedAt: new Date().toISOString(),
    }));
  }, []);

  const patchStorefront = useCallback((patch: Partial<StorefrontConfig>) => {
    setState((prev) => ({
      ...prev,
      storefront: { ...prev.storefront, ...patch },
      lastSavedAt: new Date().toISOString(),
    }));
  }, []);

  const applyThemePreset = useCallback(
    (themeId: StorefrontThemeId) => {
      const preset = STOREFRONT_THEMES.find((t) => t.id === themeId);
      if (!preset) return;
      setState((prev) => ({
        ...prev,
        storefront: {
          ...prev.storefront,
          themeId,
          paletteOverride: { ...preset.palette },
        },
        activityLog: [
          makeLog('storefront', `切换店铺主题：${preset.nameCn}`, `已应用「${preset.nameCn}」配色与排版预设。`),
          ...prev.activityLog,
        ].slice(0, 40),
        lastSavedAt: new Date().toISOString(),
      }));
      showToast(`已切换店铺主题为「${preset.nameCn}」`);
    },
    [showToast],
  );

  const setAiMode = useCallback((mode: 'local_mock' | 'cloud_reserved') => {
    setState((prev) => ({
      ...prev,
      aiMode: mode,
      lastSavedAt: new Date().toISOString(),
    }));
  }, []);

  const addAiPlan = useCallback((plan: AiCommandPlan) => {
    setState((prev) => ({
      ...prev,
      aiHistory: [plan, ...prev.aiHistory],
      lastSavedAt: new Date().toISOString(),
    }));
  }, []);

  const executeAiPlan = useCallback(
    (planId: string) => {
      setState((prev) => {
        const plan = prev.aiHistory.find((p) => p.id === planId);
        if (!plan || plan.status !== 'planned') return prev;

        const snapshot = captureSnapshot(prev);
        let nextProducts = prev.products.map((p) => ({ ...p }));
        let nextStorefront: StorefrontConfig = JSON.parse(
          JSON.stringify(prev.storefront),
        ) as StorefrontConfig;

        for (const mut of plan.mutations) {
          if (mut.actionType === 'pin_product') {
            const productId = String(mut.payload.productId);
            nextProducts = nextProducts.map((p) => ({
              ...p,
              isFeaturedPinned: p.id === productId,
            }));
            nextStorefront.featuredProductId = productId;
          } else if (mut.actionType === 'discount_product') {
            const productId = String(mut.payload.productId);
            const discountPercent = Number(mut.payload.discountPercent ?? 0);
            nextProducts = nextProducts.map((p) =>
              p.id === productId ? { ...p, discountPercent } : p,
            );
          } else if (mut.actionType === 'set_product_status') {
            const productId = String(mut.payload.productId);
            const status = mut.payload.status as Product['status'];
            nextProducts = nextProducts.map((p) =>
              p.id === productId ? { ...p, status } : p,
            );
          } else if (mut.actionType === 'update_theme_palette') {
            const palette = mut.payload.palette as StorefrontConfig['paletteOverride'];
            const themeId = mut.payload.themeId as StorefrontThemeId | undefined;
            if (themeId) {
              nextStorefront.themeId = themeId;
            }
            if (palette) {
              nextStorefront.paletteOverride = {
                ...nextStorefront.paletteOverride,
                ...palette,
              };
            }
          }
        }

        const nextHistory = prev.aiHistory.map((item) =>
          item.id === planId ? { ...item, status: 'executed' as const } : item,
        );

        return {
          ...prev,
          products: nextProducts,
          storefront: nextStorefront,
          aiHistory: nextHistory,
          undoStack: [...prev.undoStack.slice(-14), snapshot],
          redoStack: [],
          activityLog: [
            makeLog(
              'assistant',
              '确认执行 AI 经营指令',
              `指令「${plan.prompt}」已完成 ${plan.mutations.length} 项变更并同步至店铺。`,
            ),
            ...prev.activityLog,
          ].slice(0, 40),
          lastSavedAt: new Date().toISOString(),
        };
      });
      showToast('已执行指令变更，前台店铺配置已实时更新（支持随时撤销）');
    },
    [showToast],
  );

  const cancelAiPlan = useCallback(
    (planId: string) => {
      setState((prev) => ({
        ...prev,
        aiHistory: prev.aiHistory.map((item) =>
          item.id === planId ? { ...item, status: 'cancelled' as const } : item,
        ),
        lastSavedAt: new Date().toISOString(),
      }));
      showToast('已取消该执行计划，未改动店铺数据');
    },
    [showToast],
  );

  const undoLastAiAction = useCallback(() => {
    setState((prev) => {
      if (prev.undoStack.length === 0) return prev;
      const previousSnapshot = prev.undoStack[prev.undoStack.length - 1];
      const currentSnapshot = captureSnapshot(prev);

      let markedUndone = false;
      const nextHistory = prev.aiHistory.map((item) => {
        if (!markedUndone && item.status === 'executed') {
          markedUndone = true;
          return { ...item, status: 'undone' as const };
        }
        return item;
      });

      return {
        ...prev,
        brand: previousSnapshot.brand,
        products: previousSnapshot.products,
        storefront: previousSnapshot.storefront,
        translations: previousSnapshot.translations,
        manualConfirmations: previousSnapshot.manualConfirmations,
        aiHistory: nextHistory,
        undoStack: prev.undoStack.slice(0, -1),
        redoStack: [...prev.redoStack.slice(-14), currentSnapshot],
        activityLog: [
          makeLog('assistant', '撤销上一步 AI 经营变更', '已回滚商品状态与店铺 JSON 配置。'),
          ...prev.activityLog,
        ].slice(0, 40),
        lastSavedAt: new Date().toISOString(),
      };
    });
    showToast('已撤销上一步变更');
  }, [showToast]);

  const redoLastAiAction = useCallback(() => {
    setState((prev) => {
      if (prev.redoStack.length === 0) return prev;
      const redoSnapshot = prev.redoStack[prev.redoStack.length - 1];
      const currentSnapshot = captureSnapshot(prev);

      let restored = false;
      const nextHistory = prev.aiHistory.map((item) => {
        if (!restored && item.status === 'undone') {
          restored = true;
          return { ...item, status: 'executed' as const };
        }
        return item;
      });

      return {
        ...prev,
        brand: redoSnapshot.brand,
        products: redoSnapshot.products,
        storefront: redoSnapshot.storefront,
        translations: redoSnapshot.translations,
        manualConfirmations: redoSnapshot.manualConfirmations,
        aiHistory: nextHistory,
        undoStack: [...prev.undoStack.slice(-14), currentSnapshot],
        redoStack: prev.redoStack.slice(0, -1),
        activityLog: [
          makeLog('assistant', '恢复已撤销的 AI 经营变更', '已重新应用商品状态与店铺 JSON 配置。'),
          ...prev.activityLog,
        ].slice(0, 40),
        lastSavedAt: new Date().toISOString(),
      };
    });
    showToast('已恢复上一步撤销的变更');
  }, [showToast]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      state,
      activeRulePack,
      upstreamCorpus: OVERTURE_CORPUS_ENTRIES,
      tenSampleReconciliation: TEN_SAMPLE_RECONCILIATION,
      compliance,
      toast,
      dismissToast,
      showToast,
      setRuleSourceId,
      evaluateTranslationEntry,
      loadDemoData,
      resetAllDemoData,
      updateBrand,
      applyFileImport,
      updateProduct,
      updateProductNutrition,
      addProduct,
      confirmComplianceIssue,
      revokeComplianceConfirmation,
      updateTranslationText,
      adoptTranslation,
      revertTranslation,
      resetTranslationToDefault,
      adoptAllPendingTranslations,
      updateStorefront,
      patchStorefront,
      applyThemePreset,
      setAiMode,
      addAiPlan,
      executeAiPlan,
      cancelAiPlan,
      undoLastAiAction,
      redoLastAiAction,
    }),
    [
      state,
      activeRulePack,
      compliance,
      toast,
      dismissToast,
      showToast,
      setRuleSourceId,
      evaluateTranslationEntry,
      loadDemoData,
      resetAllDemoData,
      updateBrand,
      applyFileImport,
      updateProduct,
      updateProductNutrition,
      addProduct,
      confirmComplianceIssue,
      revokeComplianceConfirmation,
      updateTranslationText,
      adoptTranslation,
      revertTranslation,
      resetTranslationToDefault,
      adoptAllPendingTranslations,
      updateStorefront,
      patchStorefront,
      applyThemePreset,
      setAiMode,
      addAiPlan,
      executeAiPlan,
      cancelAiPlan,
      undoLastAiAction,
      redoLastAiAction,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within WorkspaceProvider');
  }
  return ctx;
}
