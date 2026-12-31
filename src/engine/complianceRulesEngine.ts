import type {
  AllergenExcludedHit,
  AllergenHitDetail,
  AllergenInspectionBreakdown,
  AllergenSourceCheckItem,
  CheckStatus,
  EvidenceValue,
  NutritionFieldKey,
  Product,
  R14ConditionSummary,
  RuleResult,
  ThreeTierVerdict,
} from '../types/domain';
import {
  buildEvidenceValueFromNutrition,
  isGtDecimal,
  isGteDecimal,
  isLteDecimal,
  normalizeForMatching,
  resolveEvidenceForRule,
  toScaledInt,
} from './textAndUnitNormalizer';

export interface CheckoutPrivacyContext {
  collectsPersonalData: boolean;
  hasPpsLink: boolean;
  hasPicsNotice: boolean;
  directMarketingEnabled: boolean;
  directMarketingPreChecked: boolean;
}

export interface StorefrontDisclosureContext {
  hasPriceWithCurrency: boolean;
  hasShippingInfo: boolean;
  hasMerchantIdentity: boolean;
  hasReturnPolicy: boolean;
}

export interface ProductComplianceOptions {
  privacyContext?: CheckoutPrivacyContext;
  storefrontContext?: StorefrontDisclosureContext;
  /** Optional explicit text override (used during post-translation second-pass verification) */
  textOverride?: string;
}

export interface ProductComplianceV15Report {
  productId: string;
  results: RuleResult[];
  allergenBreakdown: AllergenInspectionBreakdown;
  demoOnly: boolean;
}

export const R14_OFFICIAL_SOURCE_URL = 'https://www.cfs.gov.hk/english/food_leg/food_leg_cl.html';

export interface R14EvaluationInput {
  form: 'solid' | 'liquid';
  /** Accepted so callers can pass totalFat (e.g. 22.5g or 44g) and verify it is NEVER multiplied by 8% to fabricate saturatedFat */
  totalFat?: EvidenceValue | number | null;
  transFat?: EvidenceValue | number | null;
  saturatedFat?: EvidenceValue | number | null;
  energy?: EvidenceValue | number | null;
  energyUnit?: 'kcal' | 'kJ';
  isConcentrateMissingRatio?: boolean;
}

export interface R14DetailedEvaluation extends R14ConditionSummary {
  mappedCheckStatus: CheckStatus;
  missingFields: string[];
  evidenceRefs: string[];
  explanation: string;
  suggestion?: string;
}

function wrapNumericOrEvidence(
  raw: EvidenceValue | number | null | undefined,
  form: 'solid' | 'liquid',
  defaultUnit: 'g' | 'kcal' | 'kJ',
): EvidenceValue | undefined {
  if (raw === undefined) return undefined;
  if (raw !== null && typeof raw === 'object' && 'sourceType' in raw) {
    return raw;
  }
  return {
    value: typeof raw === 'number' ? raw : null,
    unit: defaultUnit,
    basis: form === 'liquid' ? '100ml' : '100g',
    sourceType: 'LABEL',
    verified: true,
  };
}

/**
 * Strict Cap. 132W Schedule 8 Item 5 Three-Condition & Three-Tier Evaluator for Zero Trans Fat claims.
 * Official reference: https://www.cfs.gov.hk/english/food_leg/food_leg_cl.html
 *
 * Three statutory conditions (per 100g solid or per 100mL liquid):
 *  1. Trans fat <= 0.3 g
 *  2. Saturated fat + Trans fat <= 1.5 g (solid) or <= 0.75 g (liquid)
 *  3. (Saturated fat + Trans fat) energy contribution <= 10% of total energy (9 kcal/g or 37 kJ/g)
 *
 * Strict evidence rules:
 *  - NEVER estimates saturated fat from totalFat (e.g., totalFat * 8% is strictly prohibited).
 *  - Missing values remain null (never 0).
 *  - Estimated / inferred / unverified third-party values are rejected as unreliable and yield PENDING_EVIDENCE (unless another condition has independent reliable proof of FAIL).
 *  - FAIL: Reliable evidence proves >= 1 condition fails (even if other fields are null/missing).
 *  - PENDING_EVIDENCE: No confirmed failure, but >= 1 required input is null/missing or unreliable.
 *  - PASS: All 3 conditions have reliable SKU evidence and meet thresholds.
 */
export function evaluateR14ZeroTransFatVerdict(
  input: R14EvaluationInput,
): R14DetailedEvaluation {
  const isLiquid = input.form === 'liquid';
  const basisLabel = isLiquid ? '100mL' : '100g';
  const maxCombined = isLiquid ? 0.75 : 1.5;
  const fallbackEnergyUnit: 'kcal' | 'kJ' = input.energyUnit ?? 'kcal';

  const transEv = wrapNumericOrEvidence(input.transFat, input.form, 'g');
  const satEv = wrapNumericOrEvidence(input.saturatedFat, input.form, 'g');
  const energyEv = wrapNumericOrEvidence(input.energy, input.form, fallbackEnergyUnit);

  const prohibitedEstimationRejected = Boolean(
    satEv?.sourceType === 'ESTIMATED' ||
      satEv?.estimatedByRatio ||
      satEv?.inferredFromIngredients ||
      transEv?.sourceType === 'ESTIMATED' ||
      transEv?.estimatedByRatio ||
      transEv?.inferredFromIngredients ||
      energyEv?.sourceType === 'ESTIMATED' ||
      energyEv?.estimatedByRatio ||
      energyEv?.inferredFromIngredients,
  );

  const resTrans = resolveEvidenceForRule(transEv, isLiquid, 'g', {
    isConcentrateMissingRatio: input.isConcentrateMissingRatio,
  });
  const resSat = resolveEvidenceForRule(satEv, isLiquid, 'g', {
    isConcentrateMissingRatio: input.isConcentrateMissingRatio,
  });
  const resEnergy = resolveEvidenceForRule(energyEv, isLiquid, fallbackEnergyUnit, {
    preserveOriginalEnergyUnit: true,
    isConcentrateMissingRatio: input.isConcentrateMissingRatio,
  });

  const validTrans = resTrans.status === 'VALID' ? resTrans.valuePer100 : null;
  const validSat = resSat.status === 'VALID' ? resSat.valuePer100 : null;
  const validEnergy = resEnergy.status === 'VALID' ? resEnergy.valuePer100 : null;
  const resolvedEnergyUnit: 'kcal' | 'kJ' = resEnergy.unit === 'kcal' ? 'kcal' : 'kJ';
  const energyFactor = resolvedEnergyUnit === 'kcal' ? 9 : 37;

  // --- Condition 1: Trans fat <= 0.3 g per 100g / 100mL ---
  let c1Verdict: ThreeTierVerdict;
  let c1Reason: string;
  if (validTrans !== null) {
    if (isGtDecimal(validTrans, 0.3)) {
      c1Verdict = 'FAIL';
      c1Reason = `已核实反式脂肪 ${validTrans}g/${basisLabel} > 0.3g 法定上限`;
    } else {
      c1Verdict = 'PASS';
      c1Reason = `已核实反式脂肪 ${validTrans}g/${basisLabel} ≤ 0.3g`;
    }
  } else {
    c1Verdict = 'PENDING_EVIDENCE';
    c1Reason = resTrans.reason ?? '反式脂肪实测值缺失（null）';
  }

  // --- Condition 2: Saturated fat + Trans fat <= 1.5 g (solid) or <= 0.75 g (liquid) ---
  let c2Verdict: ThreeTierVerdict;
  let c2Actual: number | null = null;
  let c2Reason: string;
  if (validSat !== null && validTrans !== null) {
    const combinedScaled = toScaledInt(validSat) + toScaledInt(validTrans);
    c2Actual = Number((combinedScaled / 1_000_000).toFixed(6));
    if (combinedScaled > toScaledInt(maxCombined)) {
      c2Verdict = 'FAIL';
      c2Reason = `已核实饱和脂肪(${validSat}g)＋反式脂肪(${validTrans}g)＝${c2Actual}g/${basisLabel} > ${maxCombined}g 法定上限`;
    } else {
      c2Verdict = 'PASS';
      c2Reason = `已核实饱和＋反式合计 ${c2Actual}g/${basisLabel} ≤ ${maxCombined}g`;
    }
  } else if (validSat !== null && isGtDecimal(validSat, maxCombined)) {
    // Reliable single-field excess: even if transFat is null (>=0), S alone already exceeds maxCombined!
    c2Actual = validSat;
    c2Verdict = 'FAIL';
    c2Reason = `已核实饱和脂肪单项已达 ${validSat}g/${basisLabel} > ${maxCombined}g 合计上限（即使反式脂肪缺失亦已确认超限）`;
  } else if (validTrans !== null && isGtDecimal(validTrans, maxCombined)) {
    c2Actual = validTrans;
    c2Verdict = 'FAIL';
    c2Reason = `已核实反式脂肪单项已达 ${validTrans}g/${basisLabel} > ${maxCombined}g 合计上限`;
  } else {
    c2Verdict = 'PENDING_EVIDENCE';
    if (validSat === null && (satEv?.sourceType === 'ESTIMATED' || satEv?.estimatedByRatio || satEv?.inferredFromIngredients)) {
      c2Reason = '饱和脂肪无实标值（已拒绝按总脂肪×8%或配料比例推算定案），待补同 SKU 实物标签或检测报告';
    } else if (validSat === null) {
      c2Reason = `${resSat.reason ?? '饱和脂肪实标值缺失（null）'}；严禁由总脂肪按比例推算饱和脂肪`;
    } else {
      c2Reason = resTrans.reason ?? '反式脂肪实标值缺失（null），无法计算合计值';
    }
  }

  // --- Condition 3: (Saturated fat + Trans fat) energy share <= 10% ---
  let c3Verdict: ThreeTierVerdict;
  let c3Pct: number | null = null;
  let c3Reason: string;
  if (validEnergy !== null && validEnergy > 0) {
    if (validSat !== null && validTrans !== null) {
      const combinedScaled = toScaledInt(validSat) + toScaledInt(validTrans);
      c3Pct = Number((((combinedScaled / 1_000_000) * energyFactor * 100) / validEnergy).toFixed(2));
      if (combinedScaled * energyFactor * 10 <= toScaledInt(validEnergy)) {
        c3Verdict = 'PASS';
        c3Reason = `饱和＋反式合计供能占比约 ${c3Pct}% ≤ 10%（能量 ${validEnergy}${resolvedEnergyUnit}/${basisLabel}）`;
      } else {
        c3Verdict = 'FAIL';
        c3Reason = `饱和＋反式合计供能占比约 ${c3Pct}% > 10% 法定上限（能量 ${validEnergy}${resolvedEnergyUnit}/${basisLabel}）`;
      }
    } else if (validSat !== null && toScaledInt(validSat) * energyFactor * 10 > toScaledInt(validEnergy)) {
      c3Pct = Number(((validSat * energyFactor * 100) / validEnergy).toFixed(2));
      c3Verdict = 'FAIL';
      c3Reason = `仅已核实饱和脂肪单项供能占比已达 ${c3Pct}% > 10% 法定上限`;
    } else if (validTrans !== null && toScaledInt(validTrans) * energyFactor * 10 > toScaledInt(validEnergy)) {
      c3Pct = Number(((validTrans * energyFactor * 100) / validEnergy).toFixed(2));
      c3Verdict = 'FAIL';
      c3Reason = `仅已核实反式脂肪单项供能占比已达 ${c3Pct}% > 10% 法定上限`;
    } else {
      c3Verdict = 'PENDING_EVIDENCE';
      c3Reason = '缺少可靠的饱和脂肪或反式脂肪实测值，暂无法核算供能占比';
    }
  } else {
    c3Verdict = 'PENDING_EVIDENCE';
    c3Reason =
      validEnergy === 0
        ? '总能量为 0，禁止除零计算供能占比，需核实原始检测数据'
        : resEnergy.reason ?? '缺少可靠的总能量数据，无法核算供能占比';
  }

  const missingFields: string[] = [];
  if (validTrans === null) missingFields.push('transFat');
  if (validSat === null) missingFields.push('saturatedFat');
  if (validEnergy === null || validEnergy <= 0) missingFields.push('energyKj');

  const anyFail = c1Verdict === 'FAIL' || c2Verdict === 'FAIL' || c3Verdict === 'FAIL';
  const allPass = c1Verdict === 'PASS' && c2Verdict === 'PASS' && c3Verdict === 'PASS';

  const verdict: ThreeTierVerdict = anyFail ? 'FAIL' : allPass ? 'PASS' : 'PENDING_EVIDENCE';
  const releaseAction: R14ConditionSummary['releaseAction'] =
    verdict === 'FAIL'
      ? 'INTERCEPT_PUBLISH'
      : verdict === 'PASS'
        ? 'ALLOW_CLAIM'
        : 'HOLD_FOR_EVIDENCE';
  const mappedCheckStatus: CheckStatus =
    verdict === 'FAIL' ? 'BLOCK' : verdict === 'PASS' ? 'PASS' : 'NEEDS_INFO';

  const failReasons = [
    c1Verdict === 'FAIL' ? `① ${c1Reason}` : null,
    c2Verdict === 'FAIL' ? `② ${c2Reason}` : null,
    c3Verdict === 'FAIL' ? `③ ${c3Reason}` : null,
  ].filter((x): x is string => Boolean(x));

  const pendingReasons = [
    c1Verdict === 'PENDING_EVIDENCE' ? `① ${c1Reason}` : null,
    c2Verdict === 'PENDING_EVIDENCE' ? `② ${c2Reason}` : null,
    c3Verdict === 'PENDING_EVIDENCE' ? `③ ${c3Reason}` : null,
  ].filter((x): x is string => Boolean(x));

  const explanation =
    verdict === 'PASS'
      ? `三级判定 PASS（允许声称）：依据香港第132W章附表8第5项，反式脂肪 ${validTrans}g、饱和脂肪 ${validSat}g（合计 ${c2Actual}g ≤ ${maxCombined}g/${basisLabel}）、供能占比 ${c3Pct}%（≤10%）三项条件均有可靠证据且达标。`
      : verdict === 'FAIL'
        ? `三级判定 FAIL（拦截发布）：依据香港第132W章附表8第5项，已有可靠证据证明不满足「不含反式脂肪」法定条件——${failReasons.join('；')}。`
        : `三级判定 PENDING_EVIDENCE（暂缓发布并提示补证）：暂无已证实超限项，但缺少定案所需的可靠实测数据（${pendingReasons.join('；')}）。系统严格禁止以「总脂肪×8%」或配料油脂比例推算饱和脂肪定案。`;

  const suggestion =
    verdict === 'FAIL'
      ? '请移除「0反式脂肪 / 不含反式脂肪」声称，改为在营养资料表如实标示实测含量，并补齐脂肪声称连带胆固醇标示。'
      : verdict === 'PENDING_EVIDENCE'
        ? '请上传同 SKU 实物标签或实验室检测报告补齐饱和脂肪、反式脂肪与总能量实测值（禁止填入比例推算值）；补齐前暂缓使用「0反式脂肪」声称。'
        : undefined;

  return {
    verdict,
    releaseAction,
    prohibitedEstimationRejected,
    officialSourceUrl: R14_OFFICIAL_SOURCE_URL,
    condition1TransMax: {
      threshold: `≤ 0.3g / ${basisLabel}`,
      actualPer100: validTrans,
      verdict: c1Verdict,
      reason: c1Reason,
    },
    condition2CombinedMax: {
      threshold: `≤ ${maxCombined}g / ${basisLabel}`,
      actualPer100: c2Actual,
      verdict: c2Verdict,
      reason: c2Reason,
    },
    condition3EnergyPctMax: {
      threshold: '≤ 10%',
      actualPct: c3Pct,
      verdict: c3Verdict,
      reason: c3Reason,
    },
    mappedCheckStatus,
    missingFields,
    evidenceRefs: [resTrans.sourceRef, resSat.sourceRef, resEnergy.sourceRef].filter(
      (x): x is string => Boolean(x),
    ),
    explanation,
    suggestion,
  };
}

/**
 * Convenience three-tier wrapper returning FAIL | PENDING_EVIDENCE | PASS directly.
 */
export function checkTransFatFreeThreeTier(
  type: 'solid' | 'liquid',
  trans: EvidenceValue | number | null,
  saturated: EvidenceValue | number | null,
  energy: EvidenceValue | number | null,
  energyUnit: 'kcal' | 'kJ' = 'kcal',
  totalFat?: EvidenceValue | number | null,
): ThreeTierVerdict {
  return evaluateR14ZeroTransFatVerdict({
    form: type,
    totalFat,
    transFat: trans,
    saturatedFat: saturated,
    energy,
    energyUnit,
  }).verdict;
}

/**
 * Pure standalone R14 Zero Trans Fat checker returning canonical CheckStatus (BLOCK | NEEDS_INFO | PASS).
 * Uses exact scaled integer precision so IEEE-754 float errors never corrupt boundary values.
 */
export function checkTransFatFree(
  type: 'solid' | 'liquid',
  trans: number | null,
  saturated: number | null,
  energy: number | null,
  energyUnit: 'kcal' | 'kJ',
): CheckStatus {
  if (trans !== null && (!Number.isFinite(trans) || trans < 0)) return 'NEEDS_INFO';
  if (saturated !== null && (!Number.isFinite(saturated) || saturated < 0)) return 'NEEDS_INFO';
  return evaluateR14ZeroTransFatVerdict({
    form: type,
    transFat: trans,
    saturatedFat: saturated,
    energy,
    energyUnit,
  }).mappedCheckStatus;
}

function getFieldEvidence(
  product: Product,
  field:
    | NutritionFieldKey
    | 'cholesterolMg'
    | 'dietaryFiber'
    | 'calciumMg'
    | 'sulphitePpm',
): EvidenceValue | undefined {
  const override = product.evidenceMeta?.fieldOverrides?.[field];
  if (override) return override;

  if (field === 'sulphitePpm') {
    if (product.sulphitePpm === undefined) return undefined;
    return {
      value: product.sulphitePpm,
      unit: 'ppm',
      basis: product.isLiquid ? '100ml' : '100g',
      sourceType: product.evidenceMeta?.sourceType ?? (product.demoOnly ? 'DEMO' : 'MERCHANT'),
      sourceRef: product.evidenceMeta?.sourceRef ?? product.nutritionSourceNote,
      verified: product.evidenceMeta?.verified ?? true,
      skuId: product.sku,
    };
  }

  const sourceType =
    product.evidenceMeta?.sourceType ?? (product.demoOnly !== false ? 'DEMO' : 'MERCHANT');
  const verified = product.evidenceMeta?.verified ?? true;
  return buildEvidenceValueFromNutrition(product.nutrition, field, {
    sourceType,
    verified,
    sourceRef: product.evidenceMeta?.sourceRef ?? product.nutritionSourceNote,
    skuId: product.sku,
  });
}

function hasLatinWord(normalized: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[^a-z])${escaped}(?:$|[^a-z])`, 'i');
  return re.test(normalized);
}

function findMatchingKeyword(normalizedText: string, keywords: string[]): string | undefined {
  for (const kw of keywords) {
    const normKw = normalizeForMatching(kw);
    if (!normKw) continue;
    if (/^[a-z0-9%\s-]+$/i.test(normKw)) {
      if (hasLatinWord(normalizedText, normKw)) return kw;
    } else if (normalizedText.includes(normKw)) {
      return kw;
    }
  }
  return undefined;
}

const ALLERGEN_LABEL_ALIASES: Record<string, string[]> = {
  gluten: ['含麸质谷类', '含麩質穀類', '麸质', '麩質', '燕麦', '燕麥', '小麦', '小麥', '大麦', '大麥', 'gluten', 'oat', 'wheat'],
  crustacea: ['甲壳类', '甲殼類', '虾', '蝦', '蟹', 'crustacea'],
  eggs: ['蛋类', '蛋類', '鸡蛋', '雞蛋', 'egg'],
  fish: ['鱼类', '魚類', 'fish'],
  peanuts_soy: ['花生', '大豆', '黄豆', '黃豆', 'peanut', 'soy', 'soya'],
  milk: ['奶类', '奶類', '牛奶', '牛乳', '乳制品', '乳製品', '乳糖', 'milk', 'dairy', 'lactose'],
  tree_nuts: ['木本坚果', '木本堅果', '坚果', '堅果', 'tree nut', 'hazelnut'],
  sulphites: ['亚硫酸盐', '亞硫酸鹽', '二氧化硫', 'sulphite', 'sulfite'],
};

function isGroupDeclared(groupId: string, declaredList: string[]): boolean {
  const aliases = ALLERGEN_LABEL_ALIASES[groupId] ?? [];
  const normDeclared = declaredList.map((d) => normalizeForMatching(d));
  return normDeclared.some((d) => aliases.some((alias) => d.includes(normalizeForMatching(alias))));
}

/**
 * Rewritten 3-Stage R07 Allergen Evaluation (Phase 1.5 Section 4.7 + AL01-AL18).
 * Strictly separates:
 *   1. Ingredient & compound evidence sufficiency
 *   2. False-positive-safe allergen identification + source verification
 *   3. Label disclosure, tree-nut naming (S04 Q21), and precautionary misuse (AL17-AL18)
 * NEVER blocks a product merely because it contains milk/oats/soy when properly disclosed!
 */
export function evaluateAllergensR07(product: Product): {
  result: RuleResult;
  breakdown: AllergenInspectionBreakdown;
} {
  const demoOnly = product.demoOnly ?? product.evidenceMeta?.demoOnly ?? true;
  const detected: AllergenHitDetail[] = [];
  const sourceVerificationNeeded: AllergenSourceCheckItem[] = [];
  const excludedFalsePositives: AllergenExcludedHit[] = [];
  const nutNamingIssues: string[] = [];

  const addDetected = (hit: AllergenHitDetail) => {
    const existing = detected.find((d) => d.groupId === hit.groupId);
    if (existing) {
      existing.matchedTerms = Array.from(new Set([...existing.matchedTerms, ...hit.matchedTerms]));
      if (hit.selfDisclosedInIngredients) existing.selfDisclosedInIngredients = true;
    } else {
      detected.push(hit);
    }
  };

  // AL16: No ingredient data at all -> NEEDS_INFO (never assume allergen-free!)
  if (!product.ingredients || product.ingredients.length === 0) {
    const breakdown: AllergenInspectionBreakdown = {
      detected: [],
      sourceVerificationNeeded: [],
      excludedFalsePositives: [],
      nutNamingIssues: [],
      declaredNormalized: product.declaredAllergens,
      undeclaredGroups: [],
      disclosureStatus: 'NEEDS_INFO_SOURCE',
    };
    return {
      result: {
        ruleId: 'R07',
        ruleName: '8类法定致敏物识别与标示核对',
        status: 'NEEDS_INFO',
        conflict: 'NONE',
        basisType: 'REGULATORY',
        evidenceRefs: [],
        missingFields: ['ingredients'],
        explanation: '缺少商品配料表数据。未提供配料资料不得推断为不含致敏物，请补充完整配料表后再核验。',
        suggestion: '上传完整配料表及复合配料构成后重新运行致敏物预检。',
        sourceIds: ['S01', 'S03', 'S04'],
        demoOnly,
      },
      breakdown,
    };
  }

  // Demo 2 Phase 1 check: product name mentions milk/cheese/oats/nuts while compound ingredients are marked incomplete
  const normName = normalizeForMatching(`${product.name} ${product.nameTc} ${product.nameEn}`);
  const hasCompleteCompound = product.evidenceMeta?.hasCompleteCompoundIngredients !== false;

  for (const rawIng of product.ingredients) {
    const norm = normalizeForMatching(rawIng);
    if (!norm) continue;

    // Mask non-dairy plant-milk & false-positive compound phrases BEFORE testing dairy / nut / egg
    let maskedForDairy = norm;
    const plantMilkTerms: Array<[RegExp, string, string]> = [
      [/燕麦奶|\boat\s*milk\b/gi, '燕麦奶', '属植物燕麦饮品，不得因含“奶”字直接判定含乳'],
      [/椰奶|椰浆|\bcoconut\s*(?:milk|cream)\b/gi, '椰奶/椰浆', '属椰子制品，不得自动判定含乳或木本坚果'],
      [/杏仁奶|\balmond\s*milk\b/gi, '杏仁奶', '属坚果植物饮，不得因“奶”字直接判定含乳'],
      [/豆奶|\bsoy\s*milk\b|\bsoymilk\b/gi, '豆奶', '属大豆植物饮，不得直接判定含乳'],
      [/米奶|\brice\s*milk\b/gi, '米奶', '属谷物植物饮，不得直接判定含乳'],
    ];

    for (const [re, label, reason] of plantMilkTerms) {
      if (re.test(maskedForDairy)) {
        excludedFalsePositives.push({
          term: label,
          ingredient: rawIng,
          avoidedGroupCn: '奶类及乳制品',
          reason,
        });
        maskedForDairy = maskedForDairy.replace(re, ' ');
      }
    }

    // Coconut is NOT a tree nut under HK CFS FAQ #26 (S04)
    if (norm.includes('椰子') || norm.includes('椰肉') || norm.includes('椰奶') || hasLatinWord(norm, 'coconut')) {
      excludedFalsePositives.push({
        term: hasLatinWord(norm, 'coconut') ? 'coconut' : '椰子/椰奶',
        ingredient: rawIng,
        avoidedGroupCn: '木本坚果及制品',
        reason: '依据食安中心 FAQ，椰子不属于第132W章木本坚果强制标示类别（不可匹配 coconut 中的 nut）',
      });
    }

    // Compound ingredient without sub-ingredients: 植脂末 (AL06)
    if ((norm.includes('植脂末') || norm.includes('non-dairy creamer')) && !/[（(].+[）)]/.test(rawIng)) {
      sourceVerificationNeeded.push({
        term: '植脂末',
        candidateGroupCn: '复合配料（需核实是否含乳源成分）',
        ingredient: rawIng,
        reason: '植脂末属复合配料，不必然含乳，须补充复合配料明细后再判断，禁止自动添加含乳声明',
      });
    }

    // 鱼香 seasoning (neither blindly fish nor silently ignored without checking real ingredients)
    if (norm.includes('鱼香')) {
      sourceVerificationNeeded.push({
        term: '鱼香',
        candidateGroupCn: '调味名称（需按真实配料核实是否含鱼类）',
        ingredient: rawIng,
        reason: '「鱼香」常为调味风味名称，需依据真实调味料配方核实是否含鱼类成分',
      });
    }

    // 01: Cereals containing gluten (use word boundaries for English so "goat milk" NEVER matches "oat"!)
    const glutenKeywordsCn = ['小麦', '黑麦', '大麦', '燕麦', '裂谷小麦', '麸质', '面粉', '麦芽'];
    const glutenKeywordsEn = ['wheat', 'rye', 'barley', 'oat', 'oats', 'gluten', 'spelt'];
    const hitGluten = [
      ...glutenKeywordsCn.filter((k) => norm.includes(k)),
      ...glutenKeywordsEn.filter((k) => hasLatinWord(norm, k)),
    ];
    if (hitGluten.length > 0) {
      addDetected({
        groupId: 'gluten',
        labelCn: '含麸质谷类',
        labelTc: '含麩質穀類',
        labelEn: 'Cereals Containing Gluten',
        matchedTerms: hitGluten,
        sourceIngredient: rawIng,
        selfDisclosedInIngredients: true,
      });
    }

    // 02: Crustacea
    const crustCn = ['虾', '蟹', '龙虾', '小龙虾'];
    const crustEn = ['shrimp', 'prawn', 'crab', 'lobster', 'crustacea'];
    const hitCrust = [
      ...crustCn.filter((k) => norm.includes(k)),
      ...crustEn.filter((k) => hasLatinWord(norm, k)),
    ];
    if (hitCrust.length > 0) {
      addDetected({
        groupId: 'crustacea',
        labelCn: '甲壳类动物及制品',
        labelTc: '甲殼類動物及製品',
        labelEn: 'Crustacea & Crustacean Products',
        matchedTerms: hitCrust,
        sourceIngredient: rawIng,
        selfDisclosedInIngredients: true,
      });
    }

    // 03: Eggs (protect 豌豆蛋白, 大豆蛋白, 乳清蛋白 from false egg hits! AL11, AL12)
    const plantOrMilkProteins = ['豌豆蛋白', '大豆蛋白', '乳清蛋白', '植物蛋白', 'pea protein', 'soy protein', 'whey protein'];
    let maskedForEgg = norm;
    for (const pProt of plantOrMilkProteins) {
      if (maskedForEgg.includes(pProt)) {
        excludedFalsePositives.push({
          term: pProt,
          ingredient: rawIng,
          avoidedGroupCn: '蛋类及蛋制品',
          reason: `「${pProt}」非蛋类来源，不得因含“蛋”字误判为鸡蛋致敏物`,
        });
        maskedForEgg = maskedForEgg.split(pProt).join(' ');
      }
    }
    const eggCn = ['鸡蛋', '鸭蛋', '鹌鹑蛋', '蛋黄', '蛋清', '卵蛋白', '蛋白霜', '蛋黄酱', '全蛋'];
    const eggEn = ['egg', 'eggs', 'egg white', 'egg yolk', 'albumen', 'ovalbumin', 'mayonnaise'];
    const hitEgg = [
      ...eggCn.filter((k) => maskedForEgg.includes(k)),
      ...eggEn.filter((k) => hasLatinWord(maskedForEgg, k)),
    ];
    if (hitEgg.length > 0) {
      addDetected({
        groupId: 'eggs',
        labelCn: '蛋类及蛋制品',
        labelTc: '蛋類及蛋製品',
        labelEn: 'Eggs & Egg Products',
        matchedTerms: hitEgg,
        sourceIngredient: rawIng,
        selfDisclosedInIngredients: true,
      });
    }

    // 04: Fish (exclude 鱼香 already routed to source verification)
    const maskedForFish = norm.replace(/鱼香/g, ' ');
    const fishCn = ['鱼油', '吞拿鱼', '鳀鱼', '三文鱼', '鳕鱼', '鱼肉', '鱼露'];
    const fishEn = ['fish', 'tuna', 'anchovy', 'salmon', 'cod'];
    const hitFish = [
      ...fishCn.filter((k) => maskedForFish.includes(k)),
      ...fishEn.filter((k) => hasLatinWord(maskedForFish, k)),
    ];
    if (hitFish.length > 0) {
      addDetected({
        groupId: 'fish',
        labelCn: '鱼类及鱼类制品',
        labelTc: '魚類及魚類製品',
        labelEn: 'Fish & Fish Products',
        matchedTerms: hitFish,
        sourceIngredient: rawIng,
        selfDisclosedInIngredients: true,
      });
    }

    // 05: Peanuts, Soybeans & Lecithin source nuance (AL04, AL05)
    if (norm.includes('葵花籽卵磷脂') || norm.includes('向日葵卵磷脂') || norm.includes('sunflower lecithin')) {
      excludedFalsePositives.push({
        term: '葵花籽卵磷脂',
        ingredient: rawIng,
        avoidedGroupCn: '花生、大豆及制品',
        reason: '明确为葵花籽来源卵磷脂，非大豆致敏物',
      });
    } else if (norm.includes('大豆卵磷脂') || norm.includes('大豆磷脂') || norm.includes('soy lecithin') || norm.includes('soya lecithin')) {
      // AL04: Soy lecithin already explicitly states soy source in ingredient list -> self-disclosed!
      addDetected({
        groupId: 'peanuts_soy',
        labelCn: '花生、大豆及制品',
        labelTc: '花生、大豆及製品',
        labelEn: 'Peanuts, Soybeans & Products',
        matchedTerms: ['大豆卵磷脂'],
        sourceIngredient: rawIng,
        selfDisclosedInIngredients: true,
      });
    } else if (norm.includes('卵磷脂') || norm.includes('磷脂') || hasLatinWord(norm, 'lecithin')) {
      // AL05: Unspecified lecithin -> source verification needed, DO NOT assume soy or egg!
      sourceVerificationNeeded.push({
        term: norm.includes('卵磷脂') ? '卵磷脂' : norm.includes('磷脂') ? '磷脂' : 'lecithin',
        candidateGroupCn: '大豆或蛋类（来源未知）',
        ingredient: rawIng,
        reason: '配料仅写「卵磷脂/磷脂」，来源可能为大豆、葵花籽或蛋黄，须核实供应商来源，禁止自动认定为大豆或鸡蛋',
      });
    }

    const peanutSoyCn = ['花生', '大豆', '黄豆', '豆浆', '豆乳', '酱油', '大豆蛋白'];
    const peanutSoyEn = ['peanut', 'peanuts', 'soy', 'soya', 'soybean', 'soybeans', 'tofu'];
    const hitPeanutSoy = [
      ...peanutSoyCn.filter((k) => norm.includes(k)),
      ...peanutSoyEn.filter((k) => hasLatinWord(norm, k)),
    ];
    if (hitPeanutSoy.length > 0) {
      if (norm.includes('花生') || hasLatinWord(norm, 'peanut')) {
        excludedFalsePositives.push({
          term: '花生 / peanut',
          ingredient: rawIng,
          avoidedGroupCn: '木本坚果及制品',
          reason: '花生归属法定第(5)类花生/大豆，不得误归为木本坚果',
        });
      }
      addDetected({
        groupId: 'peanuts_soy',
        labelCn: '花生、大豆及制品',
        labelTc: '花生、大豆及製品',
        labelEn: 'Peanuts, Soybeans & Products',
        matchedTerms: hitPeanutSoy,
        sourceIngredient: rawIng,
        selfDisclosedInIngredients: true,
      });
    }

    // 06: Milk & Dairy (using maskedForDairy so 燕麦奶/椰奶/杏仁奶/豆奶 NEVER trigger milk!)
    const milkCn = [
      '牛奶',
      '牛乳',
      '鲜奶',
      '羊奶',
      '奶粉',
      '全脂乳粉',
      '脱脂乳粉',
      '乳糖',
      '芝士',
      '奶酪',
      '奶油',
      '稀奶油',
      '淡奶油',
      '乳清',
      '乳清蛋白',
      '酪蛋白',
      '炼乳',
      '炼奶',
      '忌廉',
      '黄油',
      '牛油',
    ];
    const milkEn = ['milk', 'whey', 'lactose', 'cream', 'butter', 'cheese', 'casein', 'caseinate'];
    const hitMilk = [
      ...milkCn.filter((k) => maskedForDairy.includes(k)),
      ...milkEn.filter((k) => hasLatinWord(maskedForDairy, k)),
    ];
    if (hitMilk.length > 0) {
      addDetected({
        groupId: 'milk',
        labelCn: '奶类及乳制品',
        labelTc: '奶類及乳製品',
        labelEn: 'Milk & Dairy Products',
        matchedTerms: hitMilk,
        sourceIngredient: rawIng,
        selfDisclosedInIngredients: true,
      });
    }

    // 07: Tree nuts (NEVER bare "nut" — prevents coconut/peanut/nutmeg false positives!) + S04 Q21 naming rules
    const treeNutCn = ['杏仁', '扁桃仁', '腰果', '核桃', '榛子', '开心果', '夏威夷果', '碧根果', '山核桃', '巴西坚果', '木本坚果'];
    const treeNutEn = ['almond', 'almonds', 'cashew', 'walnut', 'hazelnut', 'pistachio', 'pecan', 'macadamia', 'tree nut'];
    const hitTreeNut = [
      ...treeNutCn.filter((k) => norm.includes(k)),
      ...treeNutEn.filter((k) => hasLatinWord(norm, k)),
    ];
    if (hitTreeNut.length > 0) {
      addDetected({
        groupId: 'tree_nuts',
        labelCn: '木本坚果及制品',
        labelTc: '木本堅果及製品',
        labelEn: 'Tree Nuts & Nut Products',
        matchedTerms: hitTreeNut,
        sourceIngredient: rawIng,
        selfDisclosedInIngredients: true,
      });

      // S04 Q21 Special Tree-Nut Naming Checks (AL09, AL10)
      const mentionsAlmond = norm.includes('杏仁') || norm.includes('扁桃仁') || hasLatinWord(norm, 'almond');
      const hasNutQualifier =
        norm.includes('坚果') || norm.includes('木本坚果') || hasLatinWord(norm, 'tree nut') || hasLatinWord(norm, 'nut');
      if (mentionsAlmond && !hasNutQualifier) {
        nutNamingIssues.push(
          `配料「${rawIng}」仅单独标示杏仁/扁桃仁/Almond，依据食安中心 FAQ 第21问须补充「（堅果）」或「(tree nut)」`,
        );
      }
      // Standalone Chinese "榛子" without qualifier -> manual review (avoid blindly applying English Hazelnut rule)
      if (norm.includes('榛子') && !hasNutQualifier && !hasLatinWord(norm, 'hazelnut')) {
        sourceVerificationNeeded.push({
          term: '榛子',
          candidateGroupCn: '木本坚果中文命名核对',
          ingredient: rawIng,
          reason: '英文 Hazelnut 获官方 FAQ 接受，但单独中文「榛子」建议人工复核是否需附注「（木本堅果）」',
        });
      }
    }

    // 08: Sulphites (>= 10 ppm special allergen threshold: AL13, AL14, AL15)
    const sulphiteHit =
      norm.includes('亚硫酸盐') ||
      norm.includes('二氧化硫') ||
      norm.includes('e220') ||
      hasLatinWord(norm, 'sulphite') ||
      hasLatinWord(norm, 'sulfite') ||
      norm.includes('sulphur dioxide');

    if (sulphiteHit) {
      const ppmEv = getFieldEvidence(product, 'sulphitePpm');
      if (!ppmEv || ppmEv.value === null || !Number.isFinite(ppmEv.value) || ppmEv.value < 0) {
        // AL15: Sulphite present, concentration unknown -> NEEDS_INFO
        sourceVerificationNeeded.push({
          term: '亚硫酸盐',
          candidateGroupCn: '亚硫酸盐（≥10ppm 浓度待核实）',
          ingredient: rawIng,
          reason: '配料含亚硫酸盐但浓度未知，须核实是否达到 10ppm 致敏物特别标示门槛',
        });
      } else if (isGteDecimal(ppmEv.value, 10)) {
        // AL14: >= 10ppm -> statutory allergen group 08
        addDetected({
          groupId: 'sulphites',
          labelCn: '亚硫酸盐（≥10ppm）',
          labelTc: '亞硫酸鹽（≥10ppm）',
          labelEn: 'Sulphites (≥10ppm)',
          matchedTerms: [`亚硫酸盐 (${ppmEv.value}ppm)`],
          sourceIngredient: rawIng,
          selfDisclosedInIngredients: false,
        });
      } else {
        // AL13: < 10ppm (e.g. 9.99ppm) -> NOT_APPLICABLE for >= 10ppm allergen branch
        excludedFalsePositives.push({
          term: `亚硫酸盐 (${ppmEv.value}ppm)`,
          ingredient: rawIng,
          avoidedGroupCn: '亚硫酸盐致敏物门槛（≥10ppm）',
          reason: `实测亚硫酸盐浓度 ${ppmEv.value}ppm < 10ppm，不触发致敏物特别浓度分支（仍须按一般添加剂规则核查）`,
        });
      }
    }
  }

  // Demo 2 Phase 1: product name hints cheese/milk/oat while compound ingredients incomplete
  if (!hasCompleteCompound) {
    if ((normName.includes('芝士') || normName.includes('奶')) && !detected.some((d) => d.groupId === 'milk')) {
      sourceVerificationNeeded.push({
        term: '品名含芝士/奶',
        candidateGroupCn: '奶类及乳制品（缺复合配料明细）',
        ingredient: product.name,
        reason: '商品名含芝士/奶但尚未提供完整复合配料，待核实后再确认披露，禁止自动生成过敏原警告',
      });
    }
    if (normName.includes('燕麦') && !detected.some((d) => d.groupId === 'gluten')) {
      sourceVerificationNeeded.push({
        term: '品名含燕麦',
        candidateGroupCn: '含麸质谷类（缺复合配料明细）',
        ingredient: product.name,
        reason: '商品名含燕麦但尚未提供完整复合配料，待补充配方后再核验',
      });
    }
  }

  // AL18: Known added allergen cannot be replaced by precautionary "可能含有 / may contain"
  const precautionaryText = normalizeForMatching(product.evidenceMeta?.precautionaryAllergenStatement ?? '');
  const hasPrecautionaryOnly =
    precautionaryText.includes('可能含') || precautionaryText.includes('may contain');

  const undeclaredGroups = detected
    .filter((hit) => {
      // AL04: Self-disclosed explicit ingredient like 大豆卵磷脂 counts as disclosed when declared OR explicit in verified complete label
      if (isGroupDeclared(hit.groupId, product.declaredAllergens)) return false;
      if (
        hit.groupId === 'peanuts_soy' &&
        hit.matchedTerms.includes('大豆卵磷脂') &&
        product.evidenceMeta?.hasCompleteBackLabel !== false &&
        product.allergenReviewed
      ) {
        return false;
      }
      return true;
    })
    .map((hit) => hit.labelCn);

  const hasCompleteBackLabel = product.evidenceMeta?.hasCompleteBackLabel;

  // Determine canonical 4-state R07 outcome
  // Priority 1: AL18 Precautionary misuse for known added ingredient -> BLOCK
  if (detected.length > 0 && undeclaredGroups.length > 0 && hasPrecautionaryOnly) {
    const breakdown: AllergenInspectionBreakdown = {
      detected,
      sourceVerificationNeeded,
      excludedFalsePositives,
      nutNamingIssues,
      declaredNormalized: product.declaredAllergens,
      undeclaredGroups,
      disclosureStatus: 'BLOCK_PRECAUTIONARY_MISUSE',
    };
    return {
      result: {
        ruleId: 'R07',
        ruleName: '8类法定致敏物识别与标示核对',
        status: 'BLOCK',
        conflict: 'CONFIRMED',
        basisType: 'REGULATORY',
        matchedText: undeclaredGroups.join('、'),
        evidenceRefs: product.ingredients,
        missingFields: [],
        explanation: `已知实际添加的致敏物（${undeclaredGroups.join('、')}）不可仅用「可能含有」字句代替配料表及致敏物正式披露。`,
        suggestion: '请在配料表及致敏物栏位明确标示实际添加的致敏物名称，切勿以交叉污染提示替代实际配料披露。',
        sourceIds: ['S01', 'S03', 'S04'],
        demoOnly,
      },
      breakdown,
    };
  }

  // Priority 2: S04 Q21 Almond / tree-nut naming violation on confirmed complete label (AL09) -> BLOCK
  if (nutNamingIssues.length > 0 && hasCompleteBackLabel !== false) {
    const breakdown: AllergenInspectionBreakdown = {
      detected,
      sourceVerificationNeeded,
      excludedFalsePositives,
      nutNamingIssues,
      declaredNormalized: product.declaredAllergens,
      undeclaredGroups,
      disclosureStatus: 'BLOCK_NUT_NAMING',
    };
    return {
      result: {
        ruleId: 'R07',
        ruleName: '8类法定致敏物识别与标示核对',
        status: 'BLOCK',
        conflict: 'CONFIRMED',
        basisType: 'OFFICIAL_GUIDANCE',
        matchedText: nutNamingIssues[0],
        evidenceRefs: product.ingredients,
        missingFields: [],
        explanation: nutNamingIssues.join('；'),
        suggestion: '请将「杏仁 / 扁桃仁 / Almond」修订为「杏仁（堅果）」或「Almond (tree nut)」。',
        sourceIds: ['S01', 'S03', 'S04'],
        demoOnly,
      },
      breakdown,
    };
  }

  // Priority 3: AL03 Back label not uploaded yet -> NEEDS_INFO (cannot confirm omission without back label!)
  if (detected.length > 0 && hasCompleteBackLabel === false) {
    const breakdown: AllergenInspectionBreakdown = {
      detected,
      sourceVerificationNeeded,
      excludedFalsePositives,
      nutNamingIssues,
      declaredNormalized: product.declaredAllergens,
      undeclaredGroups,
      disclosureStatus: 'NEEDS_INFO_BACK_LABEL',
    };
    return {
      result: {
        ruleId: 'R07',
        ruleName: '8类法定致敏物识别与标示核对',
        status: 'NEEDS_INFO',
        conflict: 'SUSPECTED',
        basisType: 'REGULATORY',
        matchedText: detected.map((d) => d.labelCn).join('、'),
        evidenceRefs: product.ingredients,
        missingFields: ['backLabelPhoto'],
        explanation: `已识别配料涉致敏物（${detected.map((d) => d.labelCn).join('、')}），但尚未取得完整包装背面标签资料，无法确认实物是否漏标。`,
        suggestion: '请上传包装背面完整配料标签以核实披露情况（系统不凭猜测自动生成交叉污染声明）。',
        sourceIds: ['S01', 'S03', 'S04'],
        demoOnly,
      },
      breakdown,
    };
  }

  // Priority 4: Confirmed undeclared allergens on complete label (AL02, AL14) -> BLOCK
  if (undeclaredGroups.length > 0) {
    const breakdown: AllergenInspectionBreakdown = {
      detected,
      sourceVerificationNeeded,
      excludedFalsePositives,
      nutNamingIssues,
      declaredNormalized: product.declaredAllergens,
      undeclaredGroups,
      disclosureStatus: 'BLOCK_UNDECLARED',
    };
    return {
      result: {
        ruleId: 'R07',
        ruleName: '8类法定致敏物识别与标示核对',
        status: 'BLOCK',
        conflict: 'CONFIRMED',
        basisType: 'REGULATORY',
        matchedText: undeclaredGroups.join('、'),
        evidenceRefs: product.ingredients,
        missingFields: [],
        explanation: `配料识别到法定致敏物（${undeclaredGroups.join('、')}），但致敏物披露栏位尚未列出。注：商品含致敏物本身不违规，关键在于如实标示。`,
        suggestion: `核对实物配料表后，补充披露「${undeclaredGroups.join('、')}」并完成人工复核确认（严禁在无厂房依据时自动添加交叉污染句式）。`,
        sourceIds: ['S01', 'S03', 'S04'],
        demoOnly,
      },
      breakdown,
    };
  }

  // Priority 5: Source verification needed (AL05 lecithin, AL06 non-dairy creamer, AL15 sulphite ppm unknown, Demo 2 Phase 1) -> NEEDS_INFO
  if (sourceVerificationNeeded.length > 0) {
    const breakdown: AllergenInspectionBreakdown = {
      detected,
      sourceVerificationNeeded,
      excludedFalsePositives,
      nutNamingIssues,
      declaredNormalized: product.declaredAllergens,
      undeclaredGroups: [],
      disclosureStatus: 'NEEDS_INFO_SOURCE',
    };
    return {
      result: {
        ruleId: 'R07',
        ruleName: '8类法定致敏物识别与标示核对',
        status: 'NEEDS_INFO',
        conflict: 'NONE',
        basisType: 'MANUAL_REVIEW',
        matchedText: sourceVerificationNeeded.map((s) => s.term).join('、'),
        evidenceRefs: product.ingredients,
        missingFields: sourceVerificationNeeded.map((s) => s.term),
        explanation: sourceVerificationNeeded.map((s) => `${s.term}：${s.reason}`).join('；'),
        suggestion: '请向供应商或原料规格书核实具体来源与复合配料明细后再决定是否标示，不自动臆测致敏物。',
        sourceIds: ['S01', 'S03', 'S04'],
        demoOnly,
      },
      breakdown,
    };
  }

  // Priority 6: Allergens detected AND all declared
  if (detected.length > 0) {
    if (!product.allergenReviewed) {
      const breakdown: AllergenInspectionBreakdown = {
        detected,
        sourceVerificationNeeded: [],
        excludedFalsePositives,
        nutNamingIssues: [],
        declaredNormalized: product.declaredAllergens,
        undeclaredGroups: [],
        disclosureStatus: 'NEEDS_INFO_REVIEW',
      };
      return {
        result: {
          ruleId: 'R07',
          ruleName: '8类法定致敏物识别与标示核对',
          status: 'NEEDS_INFO',
          conflict: 'NONE',
          basisType: 'MANUAL_REVIEW',
          matchedText: detected.map((d) => d.labelCn).join('、'),
          evidenceRefs: product.ingredients,
          missingFields: ['allergenReviewed'],
          explanation: `已识别并标示致敏物（${detected.map((d) => d.labelCn).join('、')}），尚待人工核对与实物包装一致。`,
          suggestion: '核对实物配料表及致敏物标示一致后点击确认复核，确认后即转为通过（不因含奶或燕麦而拦截）。',
          sourceIds: ['S01', 'S03', 'S04'],
          demoOnly,
        },
        breakdown,
      };
    }

    // AL01, AL04, AL07, AL10 -> PASS!! Normal milk/oat/soy products properly disclosed PASS cleanly!
    const breakdown: AllergenInspectionBreakdown = {
      detected,
      sourceVerificationNeeded: [],
      excludedFalsePositives,
      nutNamingIssues: [],
      declaredNormalized: product.declaredAllergens,
      undeclaredGroups: [],
      disclosureStatus: 'PASS_DISCLOSED',
    };
    return {
      result: {
        ruleId: 'R07',
        ruleName: '8类法定致敏物识别与标示核对',
        status: 'PASS',
        conflict: 'NONE',
        basisType: 'REGULATORY',
        matchedText: detected.map((d) => d.labelCn).join('、'),
        evidenceRefs: product.ingredients,
        missingFields: [],
        explanation: `已识别致敏物（${detected.map((d) => d.labelCn).join('、')}）且已完成标示与核对，符合披露要求（不因正常含致敏物而拦截）。`,
        sourceIds: ['S01', 'S03', 'S04'],
        demoOnly,
      },
      breakdown,
    };
  }

  // Priority 7: AL08, AL13 -> No applicable allergens detected -> NOT_APPLICABLE
  const breakdown: AllergenInspectionBreakdown = {
    detected: [],
    sourceVerificationNeeded: [],
    excludedFalsePositives,
    nutNamingIssues: [],
    declaredNormalized: product.declaredAllergens,
    undeclaredGroups: [],
    disclosureStatus: 'NOT_APPLICABLE',
  };
  return {
    result: {
      ruleId: 'R07',
      ruleName: '8类法定致敏物识别与标示核对',
      status: 'NOT_APPLICABLE',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: product.ingredients,
      missingFields: [],
      explanation:
        excludedFalsePositives.length > 0
          ? `未识别出需强制标示的 8 类致敏物（已排除非目标误命中：${excludedFalsePositives.map((e) => e.term).join('、')}）。`
          : '配料中未识别出 8 类法定致敏物。',
      sourceIds: ['S01', 'S03', 'S04'],
      demoOnly,
    },
    breakdown,
  };
}

/**
 * Full Phase 1.5 Deterministic Pre-check Engine covering R01–R15 (plus R06-A/B/C and R12-A/B/C).
 */
export function evaluateProductComplianceV15(
  product: Product,
  options: ProductComplianceOptions = {},
): ProductComplianceV15Report {
  const demoOnly = product.demoOnly ?? product.evidenceMeta?.demoOnly ?? true;
  const results: RuleResult[] = [];
  const rawCorpus =
    options.textOverride ??
    `${product.name} ${product.nameTc} ${product.nameEn} ${product.marketingCopyCn} ${product.descriptionCn}`;
  const normText = normalizeForMatching(rawCorpus);
  const isConcentrateMissingRatio =
    Boolean(product.evidenceMeta?.isConcentrate) && !product.evidenceMeta?.reconstitutionRatio;
  const basisUnitLabel = product.isLiquid ? '100mL' : '100g';

  // Helper for numeric threshold rules (R02, R03, R04, R05, R06-A/B/C, R15)
  const evaluateNumericClaim = (params: {
    ruleId: string;
    ruleName: string;
    matchedText: string | undefined;
    field: NutritionFieldKey | 'dietaryFiber';
    targetUnit: 'g' | 'mg';
    operator: '<=' | '>=';
    threshold: number;
    thresholdLabel: string;
    sourceIds: RuleResult['sourceIds'];
    passExplanation: (val: number) => string;
    failExplanation: (val: number) => string;
    failSuggestion: (val: number) => string;
    missingSuggestion: string;
  }): RuleResult => {
    if (!params.matchedText) {
      return {
        ruleId: params.ruleId,
        ruleName: params.ruleName,
        status: 'NOT_APPLICABLE',
        conflict: 'NONE',
        basisType: 'REGULATORY',
        evidenceRefs: [],
        missingFields: [],
        explanation: `未检测到触发「${params.ruleName}」的相关声称。`,
        sourceIds: params.sourceIds,
        demoOnly,
      };
    }

    const ev = getFieldEvidence(product, params.field);
    const resolved = resolveEvidenceForRule(ev, product.isLiquid, params.targetUnit, {
      isConcentrateMissingRatio,
    });

    if (resolved.status !== 'VALID' || resolved.valuePer100 === null) {
      return {
        ruleId: params.ruleId,
        ruleName: params.ruleName,
        status: 'NEEDS_INFO',
        verdict: 'PENDING_EVIDENCE',
        conflict: 'SUSPECTED',
        basisType: 'REGULATORY',
        matchedText: params.matchedText,
        threshold: params.thresholdLabel,
        evidenceRefs: resolved.sourceRef ? [resolved.sourceRef] : [],
        missingFields: [params.field],
        explanation: `文案出现「${params.matchedText}」，但无法核实对应数值：${resolved.reason ?? '数值缺失'}。`,
        suggestion: params.missingSuggestion,
        sourceIds: params.sourceIds,
        demoOnly,
      };
    }

    const passes =
      params.operator === '<='
        ? isLteDecimal(resolved.valuePer100, params.threshold)
        : isGteDecimal(resolved.valuePer100, params.threshold);

    return {
      ruleId: params.ruleId,
      ruleName: params.ruleName,
      status: passes ? 'PASS' : 'BLOCK',
      verdict: passes ? 'PASS' : 'FAIL',
      conflict: passes ? 'NONE' : 'CONFIRMED',
      basisType: 'REGULATORY',
      matchedText: params.matchedText,
      actualValue: resolved.valuePer100,
      threshold: params.thresholdLabel,
      evidenceRefs: resolved.sourceRef ? [resolved.sourceRef] : [],
      missingFields: [],
      explanation: passes
        ? params.passExplanation(resolved.valuePer100)
        : params.failExplanation(resolved.valuePer100),
      suggestion: passes ? undefined : params.failSuggestion(resolved.valuePer100),
      sourceIds: params.sourceIds,
      demoOnly,
    };
  };

  // --- R02: Sugar-Free / Zero Sugar (exclude "无添加蔗糖 / no added sugar / unsweetened") ---
  const noAddedSugarHit = findMatchingKeyword(normText, [
    '无添加蔗糖',
    '不额外添加糖',
    '无添加糖',
    '不添加糖',
    'no added sugar',
    'no added cane sugar',
    'unsweetened',
  ]);
  const maskedForR02 = normText
    .replace(/无添加蔗糖|不额外添加糖|无添加糖|不添加糖|no added cane sugar|no added sugar|unsweetened/gi, ' ');
  const r02Hit = findMatchingKeyword(maskedForR02, [
    '无糖',
    '零糖',
    '0糖',
    '不含糖',
    '没有糖',
    'sugar free',
    'sugar-free',
    'zero sugar',
    'no sugar',
  ]);
  const r02Result = evaluateNumericClaim({
    ruleId: 'R02',
    ruleName: '「无糖 / 零糖」数值核验',
    matchedText: r02Hit,
    field: 'sugar',
    targetUnit: 'g',
    operator: '<=',
    threshold: 0.5,
    thresholdLabel: `≤ 0.5g / ${basisUnitLabel}`,
    sourceIds: ['S01', 'S02'],
    passExplanation: (v) => `宣称「${r02Hit}」，已核实每 ${basisUnitLabel} 含糖 ${v}g（≤ 0.5g），满足数值条件。`,
    failExplanation: (v) => `宣称「${r02Hit}」，但每 ${basisUnitLabel} 含糖 ${v}g，超出 0.5g 门槛。`,
    failSuggestion: (v) =>
      isLteDecimal(v, 5)
        ? `实测含糖 ${v}g/${basisUnitLabel} 满足低糖（≤5g）数值条件，可作为候选修订为客观标示「每${basisUnitLabel}含糖${v}g」或低糖表述。`
        : `请移除「${r02Hit}」宣称，改用客观含糖量表述「每${basisUnitLabel}含糖${v}g」。`,
    missingSuggestion: '请补充经核实的每 100g/100mL 糖含量数据，或移除零糖/无糖宣称。',
  });
  results.push(r02Result);

  // Separate recipe check for "无添加蔗糖" (N08: R02 is NOT_APPLICABLE, separately verify recipe!)
  if (noAddedSugarHit && !product.evidenceMeta?.hasRecipeProof) {
    results.push({
      ruleId: 'R02-RECIPE',
      ruleName: '「无添加糖/蔗糖」配方依据核实',
      status: 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'OFFICIAL_GUIDANCE',
      matchedText: noAddedSugarHit,
      evidenceRefs: [],
      missingFields: ['recipeProof'],
      explanation: `「${noAddedSugarHit}」不属法定零糖门槛（R02 不适用），但属于配方及生产工艺描述，须另行核实配方与生产资料（不得仅靠糖含量数值推导）。`,
      suggestion: '请上传配方表与生产工艺确认未额外添加糖分/蔗糖。',
      sourceIds: ['S02'],
      demoOnly,
    });
  }

  // --- R03: Low Sugar (split comparative "less sugar / 减糖" and contextual "少甜 / 微糖") ---
  const r03Hit = findMatchingKeyword(normText, ['低糖', 'low sugar', 'low in sugar']);
  const r03Result = evaluateNumericClaim({
    ruleId: 'R03',
    ruleName: '「低糖」数值核验',
    matchedText: r03Hit,
    field: 'sugar',
    targetUnit: 'g',
    operator: '<=',
    threshold: 5,
    thresholdLabel: `≤ 5g / ${basisUnitLabel}`,
    sourceIds: ['S01', 'S02'],
    passExplanation: (v) => `宣称「${r03Hit}」，每 ${basisUnitLabel} 含糖 ${v}g（≤ 5g），满足低糖数值条件。`,
    failExplanation: (v) => `宣称「${r03Hit}」，但每 ${basisUnitLabel} 含糖 ${v}g，超出 5g 低糖门槛。`,
    failSuggestion: (v) => `请删除「${r03Hit}」宣称，改为客观标示「每${basisUnitLabel}含糖${v}g」。`,
    missingSuggestion: '请补充每 100g/100mL 真实糖含量后再判断低糖声称。',
  });
  results.push(r03Result);

  const comparativeSugarHit = findMatchingKeyword(normText, ['less sugar', '减糖', '少糖']);
  const contextualSweetHit = findMatchingKeyword(normText, ['少甜', '走甜', '微糖']);
  if (comparativeSugarHit) {
    results.push({
      ruleId: 'R03-COMP',
      ruleName: '比较性减糖声称核实',
      status: 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'OFFICIAL_GUIDANCE',
      matchedText: comparativeSugarHit,
      evidenceRefs: [],
      missingFields: ['referenceProductComparison'],
      explanation: `「${comparativeSugarHit}」属于比较性声称，不能直接套用低糖（≤5g）门槛，须提供参照商品及比较数据。`,
      suggestion: '补充参照商品配方对比依据，或改为客观糖含量标示。',
      sourceIds: ['S02'],
      demoOnly,
    });
  } else if (contextualSweetHit && !r03Hit) {
    results.push({
      ruleId: 'R03-CTX',
      ruleName: '「少甜 / 微糖」语境人工复核',
      status: 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'MANUAL_REVIEW',
      matchedText: contextualSweetHit,
      evidenceRefs: [],
      missingFields: [],
      explanation: `「${contextualSweetHit}」需结合现制点单或预包装语境人工判断，避免被误解为法定低糖声称。`,
      suggestion: '如为预包装饮品，建议直接标示实际糖含量数值并人工复核。',
      sourceIds: ['S02'],
      demoOnly,
    });
  }

  // --- R05: Fat-Free / Zero Fat (check 100% fat free before R04 % fat free!) ---
  const r05Hit = findMatchingKeyword(normText, [
    '100%不含脂肪',
    '100% fat free',
    '0%脂肪',
    '0% fat',
    '无脂',
    '零脂',
    '0脂',
    '0脂肪',
    '不含脂肪',
    'fat free',
    'fat-free',
    'zero fat',
    'no fat',
  ]);
  const r05Result = evaluateNumericClaim({
    ruleId: 'R05',
    ruleName: '「无脂 / 零脂」数值核验',
    matchedText: r05Hit,
    field: 'totalFat',
    targetUnit: 'g',
    operator: '<=',
    threshold: 0.5,
    thresholdLabel: `≤ 0.5g / ${basisUnitLabel}`,
    sourceIds: ['S01', 'S02'],
    passExplanation: (v) => `宣称「${r05Hit}」，每 ${basisUnitLabel} 含总脂肪 ${v}g（≤ 0.5g），满足无脂数值条件（另须核查胆固醇标示）。`,
    failExplanation: (v) => `宣称「${r05Hit}」，但每 ${basisUnitLabel} 含总脂肪 ${v}g，超出 0.5g 门槛。`,
    failSuggestion: (v) => `请删除「${r05Hit}」宣称，改为客观总脂肪标示（每${basisUnitLabel}含脂肪${v}g）。`,
    missingSuggestion: '请补充经核实的总脂肪数值后再评估无脂声称。',
  });
  results.push(r05Result);

  // --- R04: Low Fat (solid <= 3g, liquid <= 1.5g; exclude "100% fat free" and "less fat") ---
  const maskedForR04 = normText.replace(/100%\s*(?:不含脂肪|fat\s*free)|0%\s*(?:脂肪|fat)|less\s+fat/gi, ' ');
  const pctFatFreeMatch = maskedForR04.match(/\b\d{1,2}(?:\.\d+)?%\s*(?:不含脂肪|fat\s*free)\b/i);
  const r04Hit =
    findMatchingKeyword(maskedForR04, ['低脂', 'low fat', 'low in fat']) ??
    pctFatFreeMatch?.[0];
  const r04Threshold = product.isLiquid ? 1.5 : 3;
  const r04Result = evaluateNumericClaim({
    ruleId: 'R04',
    ruleName: '「低脂」数值核验（固液分列）',
    matchedText: r04Hit,
    field: 'totalFat',
    targetUnit: 'g',
    operator: '<=',
    threshold: r04Threshold,
    thresholdLabel: `≤ ${r04Threshold}g / ${basisUnitLabel}`,
    sourceIds: ['S01', 'S02'],
    passExplanation: (v) =>
      `宣称「${r04Hit}」，每 ${basisUnitLabel} 含总脂肪 ${v}g（≤ ${r04Threshold}g），满足低脂数值条件（另须核查胆固醇标示）。`,
    failExplanation: (v) =>
      `宣称「${r04Hit}」，但每 ${basisUnitLabel} 实测总脂肪 ${v}g，超出${product.isLiquid ? '液体 ≤1.5g/100mL' : '固体 ≤3g/100g'}门槛。`,
    failSuggestion: () => `请删除「${r04Hit}」声称，回归客观风味描述。`,
    missingSuggestion: '请补充总脂肪检测数据后再判断低脂声称。',
  });
  results.push(r04Result);

  // --- R06 Split: R06-A (Low Sodium <=120mg), R06-B (Very Low <=40mg), R06-C (Free/No Salt <=5mg) ---
  const noAddedSaltHit = findMatchingKeyword(normText, ['不添加盐', '无添加盐', 'no added salt']);
  const maskedForR06 = normText.replace(/不添加盐|无添加盐|no added salt/gi, ' ');

  const r06BHit = findMatchingKeyword(maskedForR06, [
    '极低钠',
    '很低钠',
    '超低钠',
    '特低钠',
    '劲低钠',
    'very low sodium',
  ]);
  const r06CHit = findMatchingKeyword(maskedForR06, [
    '无钠',
    '不含钠',
    '零钠',
    '0钠',
    '无盐',
    'no sodium',
    'sodium free',
    'sodium-free',
    'salt free',
    'salt-free',
    'no salt',
    'unsalted',
  ]);
  const maskedForR06A = maskedForR06.replace(/极低钠|很低钠|超低钠|特低钠|劲低钠|very low sodium/gi, ' ');
  const r06AHit = findMatchingKeyword(maskedForR06A, ['低钠', '低盐', 'low sodium', 'low salt']);

  results.push(
    evaluateNumericClaim({
      ruleId: 'R06-A',
      ruleName: '「低钠 / 低盐」数值核验',
      matchedText: r06AHit,
      field: 'sodium',
      targetUnit: 'mg',
      operator: '<=',
      threshold: 120,
      thresholdLabel: `≤ 120mg / ${basisUnitLabel}`,
      sourceIds: ['S01', 'S02'],
      passExplanation: (v) => `宣称「${r06AHit}」，每 ${basisUnitLabel} 含钠 ${v}mg（≤ 120mg），满足低钠数值条件。`,
      failExplanation: (v) => `宣称「${r06AHit}」，但每 ${basisUnitLabel} 含钠 ${v}mg，超出 120mg 门槛。`,
      failSuggestion: (v) => `请删除「${r06AHit}」声称，改为客观标示「每${basisUnitLabel}含钠${v}mg」。`,
      missingSuggestion: '请补充钠含量实测数值后再判断低钠声称。',
    }),
  );

  results.push(
    evaluateNumericClaim({
      ruleId: 'R06-B',
      ruleName: '「极低钠」数值核验',
      matchedText: r06BHit,
      field: 'sodium',
      targetUnit: 'mg',
      operator: '<=',
      threshold: 40,
      thresholdLabel: `≤ 40mg / ${basisUnitLabel}`,
      sourceIds: ['S01', 'S02'],
      passExplanation: (v) => `宣称「${r06BHit}」，每 ${basisUnitLabel} 含钠 ${v}mg（≤ 40mg），满足极低钠数值条件。`,
      failExplanation: (v) => `宣称「${r06BHit}」，但每 ${basisUnitLabel} 含钠 ${v}mg，超出 40mg 门槛。`,
      failSuggestion: (v) => `请删除「${r06BHit}」声称，改用客观钠含量表述（每${basisUnitLabel}含钠${v}mg）。`,
      missingSuggestion: '请补充钠含量实测数值后再判断极低钠声称。',
    }),
  );

  results.push(
    evaluateNumericClaim({
      ruleId: 'R06-C',
      ruleName: '「无钠 / 无盐」数值核验',
      matchedText: r06CHit,
      field: 'sodium',
      targetUnit: 'mg',
      operator: '<=',
      threshold: 5,
      thresholdLabel: `≤ 5mg / ${basisUnitLabel}`,
      sourceIds: ['S01', 'S02'],
      passExplanation: (v) => `宣称「${r06CHit}」，每 ${basisUnitLabel} 含钠 ${v}mg（≤ 5mg），满足不含钠数值条件。`,
      failExplanation: (v) => `宣称「${r06CHit}」，但每 ${basisUnitLabel} 含钠 ${v}mg，超出 5mg（无钠/无盐）门槛。`,
      failSuggestion: (v) =>
        isLteDecimal(v, 120)
          ? `实测含钠 ${v}mg/${basisUnitLabel} 超出无钠（≤5mg）门槛，但满足低钠（≤120mg）数值条件；如确未加盐，须凭配方证明改用工艺描述并标示实际钠含量。`
          : `请删除「${r06CHit}」声称，如实标示每 ${basisUnitLabel} 含钠 ${v}mg。`,
      missingSuggestion: '请补充钠含量实测数值后再评估无钠/无盐声称。',
    }),
  );

  if (noAddedSaltHit && !product.evidenceMeta?.hasRecipeProof) {
    results.push({
      ruleId: 'R06-RECIPE',
      ruleName: '「不添加盐」工艺与配方核实',
      status: 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'OFFICIAL_GUIDANCE',
      matchedText: noAddedSaltHit,
      evidenceRefs: [],
      missingFields: ['recipeProof'],
      explanation: `「${noAddedSaltHit}」属于生产工艺描述，不能仅凭钠含量判定，须核实完整配方确认生产过程未添加食盐。`,
      suggestion: '请提供配方证明确认未添加盐分，并同步标示每 100g/100mL 实测钠含量。',
      sourceIds: ['S02'],
      demoOnly,
    });
  }

  // --- R13: Zero Calorie & Low Energy (NEW P0!) ---
  const zeroCalSweetenerHit = findMatchingKeyword(normText, ['0卡糖', '零卡糖']);
  const maskedForR13 = normText.replace(/0卡糖|零卡糖/gi, ' ');
  const zeroCalHit = findMatchingKeyword(maskedForR13, [
    '0卡',
    '零卡',
    '0能量',
    '零能量',
    '不含能量',
    '无能量',
    'calorie free',
    'calorie-free',
    'zero calorie',
    'energy free',
    '0 kcal',
  ]);
  const lowEnergyHit = findMatchingKeyword(maskedForR13, [
    '低能量',
    '低卡',
    '低热量',
    'low energy',
    'low calorie',
  ]);

  if (zeroCalHit) {
    if (!product.isLiquid) {
      // N24: Solid zero-cal claim MUST NOT apply liquid 4kcal rule -> BLOCK & route to manual review!
      results.push({
        ruleId: 'R13',
        ruleName: '「零卡 / 低能量」能量声称核验',
        status: 'BLOCK',
        verdict: 'FAIL',
        conflict: 'SUSPECTED',
        basisType: 'MANUAL_REVIEW',
        matchedText: zeroCalHit,
        threshold: '不含能量门槛仅适用于液体（≤4kcal 或 ≤17kJ / 100mL）',
        evidenceRefs: [],
        missingFields: [],
        explanation: `固体食品出现「${zeroCalHit}」声称。香港食安中心附件III「不含能量」门槛仅针对液体，固体食品不得直接套用每100克4千卡条件，已暂停自动放行并转人工复核。`,
        suggestion: '请删除固体「零卡」声称，改为客观标示实际能量数值，或交专业合规人员复核。',
        sourceIds: ['S01', 'S02'],
        demoOnly,
      });
    } else {
      const energyEv = getFieldEvidence(product, 'energyKj');
      const resolved = resolveEvidenceForRule(energyEv, true, 'kJ', {
        preserveOriginalEnergyUnit: true,
        isConcentrateMissingRatio,
      });
      if (resolved.status !== 'VALID' || resolved.valuePer100 === null) {
        results.push({
          ruleId: 'R13',
          ruleName: '「零卡 / 低能量」能量声称核验',
          status: 'NEEDS_INFO',
          verdict: 'PENDING_EVIDENCE',
          conflict: 'SUSPECTED',
          basisType: 'REGULATORY',
          matchedText: zeroCalHit,
          threshold: '≤ 4 kcal 或 ≤ 17 kJ / 100mL',
          evidenceRefs: resolved.sourceRef ? [resolved.sourceRef] : [],
          missingFields: ['energyKj'],
          explanation: `宣称「${zeroCalHit}」，但缺少已核实的能量数值：${resolved.reason ?? '能量缺失'}。`,
          suggestion: '请补充原始包装或检测报告中的每 100mL 能量值（保留原单位 kJ 或 kcal）。',
          sourceIds: ['S01', 'S02'],
          demoOnly,
        });
      } else {
        const isKcal = resolved.unit === 'kcal';
        const limit = isKcal ? 4 : 17;
        const unitStr = isKcal ? 'kcal' : 'kJ';
        const passes = isLteDecimal(resolved.valuePer100, limit);
        results.push({
          ruleId: 'R13',
          ruleName: '「零卡 / 低能量」能量声称核验',
          status: passes ? 'PASS' : 'BLOCK',
          verdict: passes ? 'PASS' : 'FAIL',
          conflict: passes ? 'NONE' : 'CONFIRMED',
          basisType: 'REGULATORY',
          matchedText: zeroCalHit,
          actualValue: resolved.valuePer100,
          threshold: `≤ ${limit} ${unitStr} / 100mL`,
          evidenceRefs: resolved.sourceRef ? [resolved.sourceRef] : [],
          missingFields: [],
          explanation: passes
            ? `液体宣称「${zeroCalHit}」，原单位实测能量 ${resolved.valuePer100} ${unitStr}/100mL（≤ ${limit} ${unitStr}），满足不含能量条件。`
            : `液体宣称「${zeroCalHit}」，但实测能量 ${resolved.valuePer100} ${unitStr}/100mL，超出 ${limit} ${unitStr}/100mL 门槛。`,
          suggestion: passes
            ? undefined
            : `请删除「${zeroCalHit}」宣称，改为客观标示「每100毫升能量${resolved.valuePer100}${isKcal ? '千卡' : '千焦'}」。`,
          sourceIds: ['S01', 'S02'],
          demoOnly,
        });
      }
    }
  } else if (lowEnergyHit) {
    const energyEv = getFieldEvidence(product, 'energyKj');
    const resolved = resolveEvidenceForRule(energyEv, product.isLiquid, 'kJ', {
      preserveOriginalEnergyUnit: true,
      isConcentrateMissingRatio,
    });
    if (resolved.status !== 'VALID' || resolved.valuePer100 === null) {
      results.push({
        ruleId: 'R13',
        ruleName: '「零卡 / 低能量」能量声称核验',
        status: 'NEEDS_INFO',
        verdict: 'PENDING_EVIDENCE',
        conflict: 'SUSPECTED',
        basisType: 'REGULATORY',
        matchedText: lowEnergyHit,
        threshold: product.isLiquid ? '≤ 20 kcal 或 ≤ 80 kJ / 100mL' : '≤ 40 kcal 或 ≤ 170 kJ / 100g',
        evidenceRefs: [],
        missingFields: ['energyKj'],
        explanation: `宣称「${lowEnergyHit}」，但缺少已核实能量数值：${resolved.reason ?? '能量缺失'}。`,
        suggestion: '请补充原始单位能量数据后再核验低能量声称。',
        sourceIds: ['S01', 'S02'],
        demoOnly,
      });
    } else {
      const isKcal = resolved.unit === 'kcal';
      const limit = product.isLiquid ? (isKcal ? 20 : 80) : isKcal ? 40 : 170;
      const unitStr = isKcal ? 'kcal' : 'kJ';
      const passes = isLteDecimal(resolved.valuePer100, limit);
      results.push({
        ruleId: 'R13',
        ruleName: '「零卡 / 低能量」能量声称核验',
        status: passes ? 'PASS' : 'BLOCK',
        verdict: passes ? 'PASS' : 'FAIL',
        conflict: passes ? 'NONE' : 'CONFIRMED',
        basisType: 'REGULATORY',
        matchedText: lowEnergyHit,
        actualValue: resolved.valuePer100,
        threshold: `≤ ${limit} ${unitStr} / ${basisUnitLabel}`,
        evidenceRefs: resolved.sourceRef ? [resolved.sourceRef] : [],
        missingFields: [],
        explanation: passes
          ? `宣称「${lowEnergyHit}」，实测能量 ${resolved.valuePer100} ${unitStr}/${basisUnitLabel}（≤ ${limit} ${unitStr}），满足低能量条件。`
          : `宣称「${lowEnergyHit}」，实测能量 ${resolved.valuePer100} ${unitStr}/${basisUnitLabel}，超出 ${limit} ${unitStr} 门槛。`,
        suggestion: passes ? undefined : `请移除「${lowEnergyHit}」宣称，改为客观能量标示。`,
        sourceIds: ['S01', 'S02'],
        demoOnly,
      });
    }
  } else if (zeroCalSweetenerHit) {
    results.push({
      ruleId: 'R13',
      ruleName: '「零卡 / 低能量」能量声称核验',
      status: 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'MANUAL_REVIEW',
      matchedText: zeroCalSweetenerHit,
      evidenceRefs: [],
      missingFields: [],
      explanation: `检测到「${zeroCalSweetenerHit}」，其描述对象为甜味剂原料而非必然代表整瓶饮品零卡，需人工核实表述对象避免误导。`,
      suggestion: '明确区分代糖原料与成品能量，按成品实际能量如实标示。',
      sourceIds: ['S02'],
      demoOnly,
    });
  } else {
    results.push({
      ruleId: 'R13',
      ruleName: '「零卡 / 低能量」能量声称核验',
      status: 'NOT_APPLICABLE',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: [],
      explanation: '未检测到零卡或低能量宣称。',
      sourceIds: ['S01', 'S02'],
      demoOnly,
    });
  }

  // --- R14: Zero Trans Fat (Cap. 132W Schedule 8 Item 5 — 3-Condition & 3-Tier Verdict!) ---
  const r14Hit = findMatchingKeyword(normText, [
    '0反式脂肪',
    '零反式脂肪',
    '0反式脂肪酸',
    '零反式脂肪酸',
    '不含反式脂肪',
    '无反式脂肪',
    '0反式',
    '零反式',
    '无反式',
    '不含反式',
    'trans fat free',
    'trans-fat free',
    'zero trans fat',
    'zero trans',
    'no trans fat',
    '0g trans fat',
  ]);
  if (!r14Hit) {
    results.push({
      ruleId: 'R14',
      ruleName: '「零反式脂肪」三条件复合核验',
      status: 'NOT_APPLICABLE',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: [],
      explanation: '未检测到零反式脂肪相关声称。',
      sourceIds: ['S01', 'S02', 'S13'],
      demoOnly,
    });
  } else {
    const totalFatEv = getFieldEvidence(product, 'totalFat');
    const transEv = getFieldEvidence(product, 'transFat');
    const satEv = getFieldEvidence(product, 'saturatedFat');
    const energyEv = getFieldEvidence(product, 'energyKj');

    const r14Eval = evaluateR14ZeroTransFatVerdict({
      form: product.isLiquid ? 'liquid' : 'solid',
      totalFat: totalFatEv,
      transFat: transEv,
      saturatedFat: satEv,
      energy: energyEv,
      energyUnit: product.nutrition.energyUnit ?? 'kJ',
      isConcentrateMissingRatio,
    });

    const maxComb = product.isLiquid ? 0.75 : 1.5;

    results.push({
      ruleId: 'R14',
      ruleName: '「零反式脂肪」三条件复合核验（附表8第5项）',
      status: r14Eval.mappedCheckStatus,
      verdict: r14Eval.verdict,
      r14Breakdown: {
        verdict: r14Eval.verdict,
        releaseAction: r14Eval.releaseAction,
        prohibitedEstimationRejected: r14Eval.prohibitedEstimationRejected,
        officialSourceUrl: r14Eval.officialSourceUrl,
        condition1TransMax: r14Eval.condition1TransMax,
        condition2CombinedMax: r14Eval.condition2CombinedMax,
        condition3EnergyPctMax: r14Eval.condition3EnergyPctMax,
      },
      conflict:
        r14Eval.verdict === 'FAIL'
          ? 'CONFIRMED'
          : r14Eval.verdict === 'PENDING_EVIDENCE'
            ? 'SUSPECTED'
            : 'NONE',
      basisType: 'REGULATORY',
      matchedText: r14Hit,
      actualValue: r14Eval.condition1TransMax.actualPer100 ?? undefined,
      threshold: `T≤0.3g 且 S+T≤${maxComb}g/${basisUnitLabel} 且 (S+T)供能≤10%`,
      evidenceRefs: r14Eval.evidenceRefs,
      missingFields: r14Eval.verdict === 'PENDING_EVIDENCE' ? r14Eval.missingFields : [],
      explanation: `宣称「${r14Hit}」：${r14Eval.explanation}`,
      suggestion: r14Eval.suggestion,
      sourceIds: ['S01', 'S02', 'S13'],
      demoOnly,
    });
  }

  // --- R15: High Fibre & Source of Fibre (Two Strict Tiers — NEW P0!) ---
  const highFibreHit = findMatchingKeyword(normText, [
    '高纤维',
    '高膳食纤维',
    '富含膳食纤维',
    '双重高纤维',
    '高纤',
    'high fibre',
    'high fiber',
    'rich in fibre',
    'rich in fiber',
  ]);
  const maskedForSourceFibre = normText.replace(
    /高纤维|高膳食纤维|富含膳食纤维|双重高纤维|高纤|high fibre|high fiber|rich in fibre|rich in fiber/gi,
    ' ',
  );
  const sourceFibreHit = findMatchingKeyword(maskedForSourceFibre, [
    '膳食纤维来源',
    '纤维来源',
    '含膳食纤维',
    'source of fibre',
    'source of fiber',
    'contains fibre',
    'contains fiber',
  ]);

  if (highFibreHit) {
    const highThreshold = product.isLiquid ? 3 : 6;
    const sourceThreshold = product.isLiquid ? 1.5 : 3;
    results.push(
      evaluateNumericClaim({
        ruleId: 'R15',
        ruleName: '「高膳食纤维 / 纤维来源」分级核验',
        matchedText: highFibreHit,
        field: 'dietaryFiber',
        targetUnit: 'g',
        operator: '>=',
        threshold: highThreshold,
        thresholdLabel: `高纤维 ≥ ${highThreshold}g / ${basisUnitLabel}`,
        sourceIds: ['S01', 'S02'],
        passExplanation: (v) =>
          `宣称「${highFibreHit}」，每 ${basisUnitLabel} 含膳食纤维 ${v}g（≥ ${highThreshold}g），满足高膳食纤维数值条件。`,
        failExplanation: (v) =>
          `宣称「${highFibreHit}」，但每 ${basisUnitLabel} 实测膳食纤维 ${v}g，未达到高纤维门槛（≥ ${highThreshold}g/${basisUnitLabel}）。`,
        failSuggestion: (v) =>
          isGteDecimal(v, sourceThreshold)
            ? `实测 ${v}g/${basisUnitLabel} 满足「膳食纤维来源」（≥${sourceThreshold}g）等级但未达「高纤维」等级，建议降级为「含膳食纤维 / 膳食纤维来源」。`
            : `请删除「${highFibreHit}」宣称，按实际膳食纤维含量客观标示（不得附加饱腹或控重功效）。`,
        missingSuggestion: '请补充实测膳食纤维含量后再判断高纤维声称。',
      }),
    );
  } else if (sourceFibreHit) {
    const sourceThreshold = product.isLiquid ? 1.5 : 3;
    results.push(
      evaluateNumericClaim({
        ruleId: 'R15',
        ruleName: '「高膳食纤维 / 纤维来源」分级核验',
        matchedText: sourceFibreHit,
        field: 'dietaryFiber',
        targetUnit: 'g',
        operator: '>=',
        threshold: sourceThreshold,
        thresholdLabel: `纤维来源 ≥ ${sourceThreshold}g / ${basisUnitLabel}`,
        sourceIds: ['S01', 'S02'],
        passExplanation: (v) =>
          `宣称「${sourceFibreHit}」，每 ${basisUnitLabel} 含膳食纤维 ${v}g（≥ ${sourceThreshold}g），满足膳食纤维来源数值条件。`,
        failExplanation: (v) =>
          `宣称「${sourceFibreHit}」，但每 ${basisUnitLabel} 含膳食纤维 ${v}g，低于 ${sourceThreshold}g 门槛。`,
        failSuggestion: () => `请移除「${sourceFibreHit}」声称，改为客观数值标示。`,
        missingSuggestion: '请补充实测膳食纤维数值后再判断纤维来源声称。',
      }),
    );
  } else {
    results.push({
      ruleId: 'R15',
      ruleName: '「高膳食纤维 / 纤维来源」分级核验',
      status: 'NOT_APPLICABLE',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: [],
      explanation: '未检测到膳食纤维相关声称。',
      sourceIds: ['S01', 'S02'],
      demoOnly,
    });
  }

  // --- R01: 1+7 Nutrition Labelling Completeness (Prepackaged -> Exemption -> Fields -> Extra linked fields) ---
  const anyNutritionClaimMade = [r02Result, r03Result, r04Result, r05Result].some(
    (r) => r.status !== 'NOT_APPLICABLE',
  ) || Boolean(r06AHit || r06BHit || r06CHit || zeroCalHit || lowEnergyHit || r14Hit || highFibreHit || sourceFibreHit);
  const anyFatClaimMade = Boolean(r04Hit || r05Hit || r14Hit);

  if (product.evidenceMeta?.packagingType === 'non_prepackaged') {
    results.unshift({
      ruleId: 'R01',
      ruleName: '「1+7」营养标签完整性核查',
      status: 'NOT_APPLICABLE',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: [],
      explanation: '该商品为非预包装食品，不适用第132W章预包装食品 1+7 营养标签强制核查。',
      sourceIds: ['S01', 'S02'],
      demoOnly,
    });
  } else if (product.evidenceMeta?.exemptionStatus === 'verified_exempt' && !anyNutritionClaimMade) {
    results.unshift({
      ruleId: 'R01',
      ruleName: '「1+7」营养标签完整性核查',
      status: 'NOT_APPLICABLE',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: [],
      explanation: '已核实该商品具备有效法定豁免资格且未作任何营养声称，不适用 1+7 强制标签检查。',
      sourceIds: ['S01', 'S02'],
      demoOnly,
    });
  } else if (product.evidenceMeta?.exemptionStatus === 'unverified_claim') {
    results.unshift({
      ruleId: 'R01',
      ruleName: '「1+7」营养标签完整性核查',
      status: 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: ['exemptionApproval'],
      explanation: '商品拟申请豁免（如小销量豁免），但豁免资格与批文尚未核实，不可自动豁免。',
      suggestion: '请上传食安中心有效豁免证明，或补齐完整 1+7 营养资料。',
      sourceIds: ['S01', 'S02'],
      demoOnly,
    });
  } else {
    const required8: NutritionFieldKey[] = [
      'energyKj',
      'protein',
      'totalFat',
      'saturatedFat',
      'transFat',
      'carbohydrates',
      'sugar',
      'sodium',
    ];
    const missingFields: string[] = [];

    for (const f of required8) {
      const ev = getFieldEvidence(product, f);
      if (!ev || ev.value === null || !Number.isFinite(ev.value) || ev.value < 0) {
        missingFields.push(f);
      }
    }
    if (product.evidenceMeta?.usesTotalCarbohydrate) {
      const fiberEv = getFieldEvidence(product, 'dietaryFiber');
      if (!fiberEv || fiberEv.value === null) missingFields.push('dietaryFiber');
    }
    if (anyFatClaimMade) {
      const cholEv = getFieldEvidence(product, 'cholesterolMg');
      if (!cholEv || cholEv.value === null) missingFields.push('cholesterolMg');
    }

    if (missingFields.length === 0) {
      results.unshift({
        ruleId: 'R01',
        ruleName: '「1+7」营养标签完整性核查',
        status: 'PASS',
        conflict: 'NONE',
        basisType: 'REGULATORY',
        evidenceRefs: product.nutritionSourceNote ? [product.nutritionSourceNote] : [],
        missingFields: [],
        explanation: '1+7 基础营养资料及关联强制字段齐全（本结果受资料真实性约束）。',
        sourceIds: ['S01', 'S02'],
        demoOnly,
      });
    } else {
      const confirmedCompletePackageMissing = product.evidenceMeta?.hasCompleteBackLabel === true;
      results.unshift({
        ruleId: 'R01',
        ruleName: '「1+7」营养标签完整性核查',
        status: confirmedCompletePackageMissing ? 'BLOCK' : 'NEEDS_INFO',
        conflict: confirmedCompletePackageMissing ? 'CONFIRMED' : 'NONE',
        basisType: 'REGULATORY',
        evidenceRefs: [],
        missingFields,
        explanation: confirmedCompletePackageMissing
          ? `已确认完整包装缺少强制营养字段（${missingFields.join('、')}）且无适用豁免。`
          : `当前已提供资料缺少 ${missingFields.length} 项香港 1+7 或关联字段（${missingFields.join('、')}）。缺失数据不可视为 0，也不可通过确认消除。`,
        suggestion: '请依据真实实验室检测报告或完整实物标签录入缺失数值（禁止凭空补全）。',
        sourceIds: ['S01', 'S02'],
        demoOnly,
      });
    }
  }

  // --- R07: Rewritten 3-stage Allergens ---
  const r07Eval = evaluateAllergensR07(product);
  results.push(r07Eval.result);

  // --- R08: Medical / Slimming / Health Efficacy Claims (Policy Block vs Manual Review) ---
  const r08PolicyTerms = [
    '防癌',
    '抗癌',
    '治疗',
    '治愈',
    '降血糖',
    '降血压',
    '降三高',
    '降胆固醇',
    '药效',
    '疗效',
    '喝不胖',
    '饮不胖',
    '越喝越瘦',
    '越饮越瘦',
    '刮油燃脂',
    '刮油',
    '燃脂',
    '减肥',
    '减脂',
    '瘦身',
    '不长肉',
    '排毒',
    '不怕胖',
    '饱腹不挨饿',
  ];
  const r08ReviewTerms = ['中式养生', '养生抗老', '养生', '抗老', '提神', '有益肠道健康', '控糖人士放心', '控糖友好'];

  const hitR08Policy = r08PolicyTerms.filter((t) => normText.includes(t));
  const dedupPolicy = hitR08Policy.filter(
    (t) => !hitR08Policy.some((other) => other !== t && other.includes(t)),
  );
  const hitR08Review = r08ReviewTerms.filter((t) => normText.includes(t));

  if (dedupPolicy.length > 0) {
    results.push({
      ruleId: 'R08',
      ruleName: '医疗、保健及瘦身功效宣称预检',
      status: 'BLOCK',
      conflict: 'SUSPECTED',
      basisType: 'PRODUCT_POLICY',
      matchedText: dedupPolicy.join('、'),
      evidenceRefs: [],
      missingFields: [],
      explanation: `文案出现未经核实的功效或瘦身承诺（「${dedupPolicy.join('、')}」），已按项目安全策略暂停使用（属疑似高风险，尚非法律违法认定）。`,
      suggestion: '请删除功效/瘦身暗示，改用有商品资料支持的风味、口感与工艺描述（如「茶香清爽、口感回甘」）。',
      sourceIds: ['S06', 'S07', 'S12'],
      demoOnly,
    });
  } else if (hitR08Review.length > 0) {
    results.push({
      ruleId: 'R08',
      ruleName: '医疗、保健及瘦身功效宣称预检',
      status: 'NEEDS_INFO',
      conflict: 'SUSPECTED',
      basisType: 'MANUAL_REVIEW',
      matchedText: hitR08Review.join('、'),
      evidenceRefs: [],
      missingFields: [],
      explanation: `文案出现偏保健/场景功效表述（「${hitR08Review.join('、')}」），需结合语境与客观证据人工复核。`,
      suggestion: '建议改为可验证的客观配料或口感描述，避免暗示医疗或健康功效。',
      sourceIds: ['S06', 'S07', 'S12'],
      demoOnly,
    });
  } else {
    results.push({
      ruleId: 'R08',
      ruleName: '医疗、保健及瘦身功效宣称预检',
      status: 'NOT_APPLICABLE',
      conflict: 'NONE',
      basisType: 'PRODUCT_POLICY',
      evidenceRefs: [],
      missingFields: [],
      explanation: '未检测到医疗或未经证实的功效宣称词。',
      sourceIds: ['S06', 'S07', 'S12'],
      demoOnly,
    });
  }

  // --- R09: Superlative, Statistical & Absolute Claims (Evidence-Driven; NEVER suggest unbacked "人气热卖之选"!) ---
  const r09Terms = [
    '全网销量第一',
    '全港销量第一',
    '全网第一',
    '销量第一',
    '销量冠军',
    '热卖冠军',
    '最顶级',
    '全港最',
    '第一品牌',
    '100%纯天然无添加',
    '100%纯天然',
    '100%天然',
    '绝无添加',
    '0人工添加剂',
    '回购率',
    'sgs认证',
    '顾客至爱',
    '人气热卖之选',
    '回头客不断',
  ];
  const hitR09 = r09Terms.filter((t) => normText.includes(t));
  const dedupR09 = hitR09.filter((t) => !hitR09.some((o) => o !== t && o.includes(t)));

  if (dedupR09.length > 0) {
    if (product.superlativeEvidenceNote && product.superlativeEvidenceNote.trim().length > 0) {
      results.push({
        ruleId: 'R09',
        ruleName: '最高级、统计性及绝对化宣称证据核查',
        status: 'PASS',
        conflict: 'NONE',
        basisType: 'REGULATORY',
        matchedText: dedupR09.join('、'),
        evidenceRefs: [product.superlativeEvidenceNote],
        missingFields: [],
        explanation: `文案含统计或绝对化宣称（「${dedupR09.join('、')}」），已登记对应统计来源/凭证说明（${product.superlativeEvidenceNote}）。`,
        sourceIds: ['S06', 'S07'],
        demoOnly,
      });
    } else {
      // M02: No evidence -> NEEDS_INFO (forbidden to use directly; NEVER auto-replace with unbacked "人气热卖之选"!)
      results.push({
        ruleId: 'R09',
        ruleName: '最高级、统计性及绝对化宣称证据核查',
        status: 'NEEDS_INFO',
        conflict: 'SUSPECTED',
        basisType: 'PRODUCT_POLICY',
        matchedText: dedupR09.join('、'),
        evidenceRefs: [],
        missingFields: ['superlativeEvidenceNote'],
        explanation: `文案含统计、排名、认证或绝对化表述（「${dedupR09.join('、')}」），但缺少市场范围、统计期间、数据来源或认证报告编号，禁止直接使用。`,
        suggestion: '无第三方证据时请直接删除排名/统计/绝对化承诺，仅保留商品名称、风味与可验证的配料信息（切勿替换为未经证明的「人气热卖之选」或「顾客至爱」）。',
        sourceIds: ['S06', 'S07'],
        demoOnly,
      });
    }
  } else {
    results.push({
      ruleId: 'R09',
      ruleName: '最高级、统计性及绝对化宣称证据核查',
      status: 'NOT_APPLICABLE',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: [],
      explanation: '未检测到最高级、统计性或绝对化宣称。',
      sourceIds: ['S06', 'S07'],
      demoOnly,
    });
  }

  // --- R10: Scenario-Based Price, Shipping & Transaction Info (when storefrontContext supplied) ---
  if (options.storefrontContext) {
    const sf = options.storefrontContext;
    const missingSf: string[] = [];
    if (!sf.hasPriceWithCurrency) missingSf.push('商品价格及币种');
    if (!sf.hasShippingInfo) missingSf.push('运费或计算方式');
    if (!sf.hasMerchantIdentity) missingSf.push('商户名称及地址');
    if (!sf.hasReturnPolicy) missingSf.push('实际适用的退换政策');
    results.push({
      ruleId: 'R10',
      ruleName: '购买邀请价格、运费与交易信息核查',
      status: missingSf.length === 0 ? 'PASS' : 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'OFFICIAL_GUIDANCE',
      evidenceRefs: [],
      missingFields: missingSf,
      explanation:
        missingSf.length === 0
          ? '购买邀请页已清晰列明价格币种、运费规则、商户信息及实际退换政策。'
          : `交易页尚缺以下重要商业信息（${missingSf.join('、')}），须由商户按真实政策补充，禁止自动生成满额免运或七天退换承诺。`,
      sourceIds: ['S06', 'S08'],
      demoOnly,
    });
  }

  // --- R11: General Prepackaged Food Label Checklist ---
  if (product.evidenceMeta?.hasCompleteBackLabel === false) {
    results.push({
      ruleId: 'R11',
      ruleName: '预包装食品一般标签要素核查',
      status: 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: ['backLabelPhoto'],
      explanation: '尚未上传包装背面照片，无法完整核验最佳食用日期、贮存指示、制造商地址及双语一致性（资料不完整不得直接推断违规）。',
      suggestion: '请补充实物包装背面完整清晰图片以核对附表3八项一般标签要素。',
      sourceIds: ['S01', 'S04'],
      demoOnly,
    });
  }

  // --- R12 Split: R12-A (PPS), R12-B (PICS), R12-C (Direct Marketing) (M10, M11, M12) ---
  if (options.privacyContext) {
    const pc = options.privacyContext;
    // R12-A PPS
    results.push({
      ruleId: 'R12-A',
      ruleName: '私隐政策声明（PPS）核查',
      status: !pc.collectsPersonalData ? 'NOT_APPLICABLE' : pc.hasPpsLink ? 'PASS' : 'NEEDS_INFO',
      conflict: 'NONE',
      basisType: 'OFFICIAL_GUIDANCE',
      evidenceRefs: [],
      missingFields: pc.collectsPersonalData && !pc.hasPpsLink ? ['PPS'] : [],
      explanation: !pc.collectsPersonalData
        ? '当前为纯模拟演示流程，未实际收集个人资料，PPS 核查不适用。'
        : pc.hasPpsLink
          ? '已提供私隐政策声明（草稿）访问入口。'
          : '涉及个人资料处理但缺少私隐政策声明（PPS）入口，请补充草稿并由专人复核。',
      sourceIds: ['S09', 'S10'],
      demoOnly,
    });

    // R12-B PICS (M10 pure sandbox -> NOT_APPLICABLE; M11 real phone without PICS -> NEEDS_INFO / pause)
    results.push({
      ruleId: 'R12-B',
      ruleName: '收集个人资料声明（PICS）核查',
      status: !pc.collectsPersonalData ? 'NOT_APPLICABLE' : pc.hasPicsNotice ? 'PASS' : 'NEEDS_INFO',
      conflict: pc.collectsPersonalData && !pc.hasPicsNotice ? 'SUSPECTED' : 'NONE',
      basisType: 'REGULATORY',
      evidenceRefs: [],
      missingFields: pc.collectsPersonalData && !pc.hasPicsNotice ? ['PICS'] : [],
      explanation: !pc.collectsPersonalData
        ? '纯模拟结账未实际收集个人资料，PICS 收集声明核查标记不适用。'
        : pc.hasPicsNotice
          ? '已在收集个人资料处提供收集个人资料声明（PICS）草稿。'
          : '已检测到实际收集姓名、手机号或地址等个人资料，但缺少收集个人资料声明（PICS），请暂停启用并补充。',
      suggestion:
        pc.collectsPersonalData && !pc.hasPicsNotice
          ? '补充列明收集目的、转交类别、自愿/必须提供及查阅改正渠道的 PICS 声明后再启用。'
          : undefined,
      sourceIds: ['S09', 'S10'],
      demoOnly,
    });

    // R12-C Direct Marketing (M12 pre-checked checkbox -> BLOCK PRODUCT_POLICY!)
    results.push({
      ruleId: 'R12-C',
      ruleName: '直接促销同意机制核查',
      status: !pc.directMarketingEnabled
        ? 'NOT_APPLICABLE'
        : pc.directMarketingPreChecked
          ? 'BLOCK'
          : 'PASS',
      conflict: pc.directMarketingEnabled && pc.directMarketingPreChecked ? 'CONFIRMED' : 'NONE',
      basisType: 'PRODUCT_POLICY',
      evidenceRefs: [],
      missingFields: [],
      explanation: !pc.directMarketingEnabled
        ? '当前未启用直接促销个人资料收集。'
        : pc.directMarketingPreChecked
          ? '营销/直接促销复选框默认勾选，违反不得以沉默推定同意及项目隐私策略，已拦截。'
          : '直接促销选项默认不勾选，符合有效同意及退出机制要求。',
      suggestion:
        pc.directMarketingEnabled && pc.directMarketingPreChecked
          ? '请将直接促销同意复选框设为默认不勾选，并补充清晰的退出机制。'
          : undefined,
      sourceIds: ['S09', 'S11'],
      demoOnly,
    });
  }

  return {
    productId: product.id,
    results,
    allergenBreakdown: r07Eval.breakdown,
    demoOnly,
  };
}
