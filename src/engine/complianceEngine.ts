import { OFFICIAL_SOURCES } from '../data/officialSources';
import type {
  AllergenInspectionBreakdown,
  ComplianceIssue,
  ComplianceRuleDefinition,
  ComputedComplianceStatus,
  ManualConfirmationRecord,
  NutritionFieldKey,
  Product,
  RuleResult,
  RuleSeverity,
  RuleSourceId,
} from '../types/domain';
import {
  evaluateAllergensR07,
  evaluateProductComplianceV15,
  type ProductComplianceV15Report,
} from './complianceRulesEngine';

export function inspectProductAllergens(product: Product): AllergenInspectionBreakdown {
  return evaluateAllergensR07(product).breakdown;
}

export const NUTRITION_FIELD_LABELS: Record<
  NutritionFieldKey,
  { cn: string; tc: string; en: string; unit: string; mainlandRequired: boolean }
> = {
  energyKj: { cn: '能量', tc: '能量', en: 'Energy', unit: 'kJ', mainlandRequired: true },
  protein: { cn: '蛋白质', tc: '蛋白質', en: 'Protein', unit: 'g', mainlandRequired: true },
  totalFat: { cn: '总脂肪', tc: '總脂肪', en: 'Total Fat', unit: 'g', mainlandRequired: true },
  saturatedFat: {
    cn: '饱和脂肪',
    tc: '飽和脂肪',
    en: 'Saturated Fat',
    unit: 'g',
    mainlandRequired: false,
  },
  transFat: {
    cn: '反式脂肪',
    tc: '反式脂肪',
    en: 'Trans Fat',
    unit: 'g',
    mainlandRequired: false,
  },
  carbohydrates: {
    cn: '碳水化合物',
    tc: '碳水化合物',
    en: 'Carbohydrates',
    unit: 'g',
    mainlandRequired: true,
  },
  sugar: { cn: '糖', tc: '糖', en: 'Sugars', unit: 'g', mainlandRequired: false },
  sodium: { cn: '钠', tc: '鈉', en: 'Sodium', unit: 'mg', mainlandRequired: true },
};

export const EXTRA_FIELD_LABELS: Record<string, string> = {
  cholesterolMg: '胆固醇 (mg)',
  dietaryFiber: '膳食纤维 (g)',
  backLabelPhoto: '完整包装背面标签资料',
  recipeProof: '配方及工艺证明',
  superlativeEvidenceNote: '第三方统计/排名/认证凭证',
  allergenReviewed: '致敏物人工复核签认',
};

export interface ComplianceEvaluationSummary {
  issues: ComplianceIssue[];
  productStatusMap: Record<string, ComputedComplianceStatus>;
  productIssuesMap: Record<string, ComplianceIssue[]>;
  allergenInspectionMap: Record<string, AllergenInspectionBreakdown>;
  productRuleReports: Record<string, ProductComplianceV15Report>;
  stats: {
    totalIssues: number;
    /** 4-state counts across all evaluated rules */
    passCount: number;
    needsInfoCount: number;
    blockCount: number;
    notApplicableCount: number;
    /** Legacy UI convenience counters preserved for Overview & Publish pages */
    openHighRisk: number;
    openMediumRisk: number;
    openMissingFacts: number;
    confirmedCount: number;
    compliantProducts: number;
    blockedProducts: number;
    pendingSupplementProducts: number;
  };
}

/**
 * Safe neutral marketing copy cleanup — NEVER invents unbacked claims such as
 * "人气热卖之选", "顾客至爱", "回头客不断", shipping thresholds, or certifications!
 */
export function buildNeutralCompliantCopyCn(original: string, product: Product): string {
  let revised = original;
  const removals: Array<[string, string]> = [
    ['0糖0卡，', ''],
    ['0糖0卡', ''],
    ['0糖', ''],
    ['零糖', ''],
    ['无糖', ''],
    ['0卡', ''],
    ['零卡', ''],
    ['低脂轻盈无负担，', ''],
    ['低脂', ''],
    ['喝不胖的绝绝子', ''],
    ['喝不胖', ''],
    ['全网销量第一，', ''],
    ['全网销量第一', ''],
    ['全网第一', ''],
    ['限时秒杀包邮', ''],
    ['包邮到家', ''],
    ['包邮', ''],
    ['拍下即发，', ''],
    ['刮油燃脂不长肉，', ''],
    ['刮油燃脂', ''],
    ['不长肉', ''],
    ['100%纯天然无添加，', ''],
    ['100%纯天然', ''],
    ['每天一杯养生抗老', ''],
    ['养生抗老', ''],
    ['抗老', ''],
    ['防癌', ''],
  ];

  for (const [from, to] of removals) {
    if (revised.includes(from)) {
      revised = revised.split(from).join(to);
    }
  }

  revised = revised
    .replace(/^[，,、。\s]+|[，,、。\s]+$/g, '')
    .replace(/[，,]{2,}/g, '，')
    .trim();

  if (!revised || revised.length < 4) {
    return product.nutrition.sugar !== null
      ? `${product.name}（每${product.nutrition.servingUnit}含糖${product.nutrition.sugar}g）`
      : `${product.name}，${product.subtitleCn || '现代东方茶饮'}`;
  }

  return revised;
}

function mapRuleCategory(ruleId: string): ComplianceIssue['ruleCategory'] {
  if (ruleId === 'R01') return 'nutrition_completeness';
  if (ruleId === 'R07') return 'allergen';
  if (ruleId === 'R08' || ruleId === 'R09') return 'advertising_claim';
  if (ruleId === 'R10') return 'storefront_disclosure';
  if (ruleId === 'R11') return 'label_checklist';
  if (ruleId.startsWith('R12')) return 'privacy_disclosure';
  return 'nutrition_claim';
}

function mapRuleSeverity(result: RuleResult): RuleSeverity {
  if (
    result.ruleId === 'R01' ||
    (result.status === 'NEEDS_INFO' &&
      result.missingFields.some((f) => f in NUTRITION_FIELD_LABELS || f === 'cholesterolMg'))
  ) {
    return 'missing_fact';
  }
  if (result.status === 'BLOCK') return 'high';
  return 'medium';
}

function isStrictMissingNutritionFact(result: RuleResult): boolean {
  if (result.status !== 'NEEDS_INFO') return false;
  return result.missingFields.some(
    (f) => f in NUTRITION_FIELD_LABELS || f === 'cholesterolMg' || f === 'dietaryFiber',
  );
}

/**
 * Evaluates all products using the Phase 1.5 deterministic R01–R15 engine,
 * preserving full 4-state results (PASS / NEEDS_INFO / BLOCK / NOT_APPLICABLE),
 * independent ConflictStatus, BasisType, official source links, and manual confirmation audit trail.
 */
export function evaluateCompliance(
  products: Product[],
  _rules: ComplianceRuleDefinition[],
  manualConfirmations: Record<string, ManualConfirmationRecord>,
  ruleSourceId: RuleSourceId = 'overture_v15_reviewed',
): ComplianceEvaluationSummary {
  const issues: ComplianceIssue[] = [];
  const productIssuesMap: Record<string, ComplianceIssue[]> = {};
  const productStatusMap: Record<string, ComputedComplianceStatus> = {};
  const allergenInspectionMap: Record<string, AllergenInspectionBreakdown> = {};
  const productRuleReports: Record<string, ProductComplianceV15Report> = {};

  let passCount = 0;
  let needsInfoCount = 0;
  let blockCount = 0;
  let notApplicableCount = 0;

  const verificationLabel =
    ruleSourceId === 'phase1_demo'
      ? '待核实演示规则（Phase 1）'
      : 'Phase 1.5 复核预检规则（非最终法律结论）';

  for (const product of products) {
    const report = evaluateProductComplianceV15(product);
    productRuleReports[product.id] = report;
    allergenInspectionMap[product.id] = report.allergenBreakdown;

    const prodIssues: ComplianceIssue[] = [];

    for (const ruleRes of report.results) {
      if (ruleRes.status === 'PASS') passCount += 1;
      else if (ruleRes.status === 'NEEDS_INFO') needsInfoCount += 1;
      else if (ruleRes.status === 'BLOCK') blockCount += 1;
      else notApplicableCount += 1;

      if (ruleRes.status === 'PASS' || ruleRes.status === 'NOT_APPLICABLE') {
        continue;
      }

      // When using Phase 1 demo mode, filter out newly split optional watch checks if desired; keep core R01-R15 visible in v1.5
      const issueId = `${product.id}::${ruleRes.ruleId}`;
      const missingFactLocked = isStrictMissingNutritionFact(ruleRes);
      const nutritionMissingKeys = ruleRes.missingFields.filter(
        (f): f is NutritionFieldKey => f in NUTRITION_FIELD_LABELS,
      );
      const extraMissingLabels = ruleRes.missingFields
        .filter((f) => !(f in NUTRITION_FIELD_LABELS))
        .map((f) => EXTRA_FIELD_LABELS[f] ?? f);

      const officialLinks = ruleRes.sourceIds
        .map((sid) => OFFICIAL_SOURCES[sid]?.url)
        .filter((u): u is string => Boolean(u));

      const category = mapRuleCategory(ruleRes.ruleId);
      const severity = mapRuleSeverity(ruleRes);

      const issue: ComplianceIssue = {
        issueId,
        productId: product.id,
        productName: product.name,
        ruleId: ruleRes.ruleId,
        ruleName: ruleRes.ruleName ?? ruleRes.ruleId,
        ruleCategory: category,
        verificationLabel,
        severity,
        status: ruleRes.status,
        verdict: ruleRes.verdict,
        r14Breakdown: ruleRes.r14Breakdown,
        conflict: ruleRes.conflict,
        basisType: ruleRes.basisType,
        sourceIds: ruleRes.sourceIds,
        demoOnly: ruleRes.demoOnly,
        locationLabel: `${product.name} · ${ruleRes.ruleName ?? ruleRes.ruleId}`,
        originalData: ruleRes.matchedText
          ? `命中内容：「${ruleRes.matchedText}」${
              ruleRes.actualValue !== undefined
                ? `｜实测：${ruleRes.actualValue}${ruleRes.threshold ? `（门槛 ${ruleRes.threshold}）` : ''}`
                : ''
            }`
          : ruleRes.missingFields.length > 0
            ? `缺失字段：${[
                ...nutritionMissingKeys.map((k) => NUTRITION_FIELD_LABELS[k].cn),
                ...extraMissingLabels,
              ].join('、')}`
            : ruleRes.explanation,
        basis: `${ruleRes.ruleId} [${ruleRes.basisType}]（依据：${ruleRes.sourceIds.join(' / ')}）：${ruleRes.explanation}`,
        officialLinks,
        suggestion:
          ruleRes.suggestion ??
          '请核实商品原始标签或检测报告后再更新对应文案与营养资料。',
        canConfirmByHuman: !missingFactLocked,
        missingFields: nutritionMissingKeys.length > 0 ? nutritionMissingKeys : undefined,
        missingExtraLabels: extraMissingLabels.length > 0 ? extraMissingLabels : undefined,
        detectedAllergens:
          ruleRes.ruleId === 'R07'
            ? report.allergenBreakdown.detected.map((d) => d.labelCn)
            : undefined,
        allergenBreakdown: ruleRes.ruleId === 'R07' ? report.allergenBreakdown : undefined,
        matchedTerms: ruleRes.matchedText ? [ruleRes.matchedText] : undefined,
        suggestedMarketingCopyCn:
          category === 'nutrition_claim' || category === 'advertising_claim'
            ? buildNeutralCompliantCopyCn(product.marketingCopyCn, product)
            : undefined,
        isResolvedByData: false,
        manualConfirmation: missingFactLocked ? undefined : manualConfirmations[issueId],
      };

      prodIssues.push(issue);
    }

    productIssuesMap[product.id] = prodIssues;
    issues.push(...prodIssues);

    // Derive product-level summary status (missing_fact NEVER overridden!)
    const hasMissingFact = prodIssues.some((i) => !i.canConfirmByHuman);
    const hasOpenBlock = prodIssues.some(
      (i) => i.status === 'BLOCK' && !i.manualConfirmation,
    );
    const hasOpenNeedsInfo = prodIssues.some(
      (i) => i.status === 'NEEDS_INFO' && i.canConfirmByHuman && !i.manualConfirmation,
    );

    if (hasOpenBlock) {
      productStatusMap[product.id] = 'blocked';
    } else if (hasMissingFact) {
      productStatusMap[product.id] = 'pending_supplement';
    } else if (hasOpenNeedsInfo) {
      productStatusMap[product.id] = 'needs_review';
    } else {
      productStatusMap[product.id] = 'compliant';
    }
  }

  // Append confirmed audit records whose underlying issue was fixed upon human revision/sign-off
  const activeIssueIds = new Set(issues.map((i) => i.issueId));
  const productIdSet = new Set(products.map((p) => p.id));
  for (const record of Object.values(manualConfirmations)) {
    if (
      !activeIssueIds.has(record.issueId) &&
      record.snapshot &&
      record.snapshot.severity !== 'missing_fact' &&
      productIdSet.has(record.snapshot.productId)
    ) {
      const resolvedItem: ComplianceIssue = {
        issueId: record.issueId,
        productId: record.snapshot.productId,
        productName: record.snapshot.productName,
        ruleId: record.snapshot.ruleId,
        ruleName: record.snapshot.ruleName,
        ruleCategory: record.snapshot.ruleCategory,
        verificationLabel: record.snapshot.verificationLabel,
        severity: record.snapshot.severity,
        status: 'PASS',
        conflict: 'NONE',
        basisType: record.snapshot.basisType ?? 'MANUAL_REVIEW',
        sourceIds: record.snapshot.sourceIds ?? ['S01'],
        demoOnly: record.snapshot.demoOnly ?? true,
        locationLabel: record.snapshot.locationLabel,
        originalData: record.snapshot.originalData,
        basis: record.snapshot.basis,
        suggestion: record.snapshot.suggestion,
        canConfirmByHuman: true,
        isResolvedByData: true,
        manualConfirmation: record,
      };
      issues.push(resolvedItem);
      productIssuesMap[resolvedItem.productId] = [
        ...(productIssuesMap[resolvedItem.productId] ?? []),
        resolvedItem,
      ];
    }
  }

  let openHighRisk = 0;
  let openMediumRisk = 0;
  let openMissingFacts = 0;
  let confirmedCount = 0;

  for (const issue of issues) {
    if (!issue.canConfirmByHuman) {
      openMissingFacts += 1;
    } else if (issue.manualConfirmation) {
      confirmedCount += 1;
    } else if (issue.status === 'BLOCK') {
      openHighRisk += 1;
    } else {
      openMediumRisk += 1;
    }
  }

  let compliantProducts = 0;
  let blockedProducts = 0;
  let pendingSupplementProducts = 0;
  for (const status of Object.values(productStatusMap)) {
    if (status === 'compliant') compliantProducts += 1;
    else if (status === 'blocked') blockedProducts += 1;
    else if (status === 'pending_supplement') pendingSupplementProducts += 1;
  }

  return {
    issues,
    productStatusMap,
    productIssuesMap,
    allergenInspectionMap,
    productRuleReports,
    stats: {
      totalIssues: issues.length,
      passCount,
      needsInfoCount,
      blockCount,
      notApplicableCount,
      openHighRisk,
      openMediumRisk,
      openMissingFacts,
      confirmedCount,
      compliantProducts,
      blockedProducts,
      pendingSupplementProducts,
    },
  };
}
