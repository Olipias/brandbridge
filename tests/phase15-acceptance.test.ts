import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  buildAlly18ColumnCsvTemplate,
  parseAndValidateAllyEvidenceCsv,
} from '../src/engine/allyEvidenceCsvAdapter';
import { parseLocalAiCommand } from '../src/engine/aiCommandParser';
import {
  R14_OFFICIAL_SOURCE_URL,
  checkTransFatFree,
  checkTransFatFreeThreeTier,
  evaluateAllergensR07,
  evaluateProductComplianceV15,
  evaluateR14ZeroTransFatVerdict,
} from '../src/engine/complianceRulesEngine';
import {
  parseOvertureCorpusCsv,
  renderEvidenceBoundTemplate,
  runPostTranslationSecondCheck,
} from '../src/engine/corpusAdapter';
import { adaptOvertureRulePack } from '../src/engine/ruleSourceAdapter';
import {
  reconcileTenSamplesWithEngine,
  summarizeTenSampleStatistics,
} from '../src/engine/tenSampleReconciler';
import {
  normalizeForMatching,
  parseStrictOptionalNumber,
} from '../src/engine/textAndUnitNormalizer';
import type { CheckStatus, EvidenceValue, Product, RuleResult } from '../src/types/domain';

function makeBaseProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'TEST-SKU',
    sku: 'TEST-SKU',
    name: '测试饮品',
    nameTc: '測試飲品',
    nameEn: 'Test Beverage',
    category: 'cold_tea',
    subtitleCn: '',
    descriptionCn: '',
    descriptionTc: '',
    descriptionEn: '',
    priceHkd: 30,
    discountPercent: 0,
    stock: 100,
    unitVolume: '350ml',
    isLiquid: true,
    isFeaturedPinned: false,
    image: '',
    status: 'active',
    demoOnly: true,
    nutrition: {
      servingUnit: '100ml',
      energyUnit: 'kJ',
      energyKj: 20,
      protein: 0,
      totalFat: 0,
      saturatedFat: 0,
      transFat: 0,
      carbohydrates: 0,
      sugar: 0,
      sodium: 0,
      cholesterolMg: 0,
      dietaryFiber: 0,
    },
    ingredients: ['纯净水', '茶叶'],
    declaredAllergens: [],
    allergenReviewed: true,
    marketingCopyCn: '',
    marketingCopyTc: '',
    marketingCopyEn: '',
    evidenceMeta: {
      sourceType: 'LABEL',
      sourceRef: 'synthetic-test-label',
      verified: true,
      demoOnly: true,
      packagingType: 'prepackaged',
      hasCompleteBackLabel: true,
      hasCompleteCompoundIngredients: true,
    },
    ...overrides,
  };
}

function getRule(results: RuleResult[], ruleId: string): RuleResult {
  const found = results.find((r) => r.ruleId === ruleId);
  if (!found) {
    throw new Error(`Expected rule ${ruleId} in evaluation results`);
  }
  return found;
}

describe('Section 8.1: Nutrition Numeric Boundary Tests (N01–N30)', () => {
  const runNutritionCase = (
    id: string,
    claim: string,
    ruleId: string,
    productPatch: Partial<Product>,
    expected: CheckStatus,
  ) => {
    it(`${id}: ${claim} -> expected ${expected}`, () => {
      const prod = makeBaseProduct({
        marketingCopyCn: claim,
        ...productPatch,
      });
      const report = evaluateProductComplianceV15(prod);
      const res = getRule(report.results, ruleId);
      assert.equal(
        res.status,
        expected,
        `${id} failed: expected=${expected}, actual=${res.status}, explanation=${res.explanation}`,
      );
    });
  };

  runNutritionCase('N01', '零糖茶饮', 'R02', { nutrition: { ...makeBaseProduct().nutrition, sugar: 0.49 } }, 'PASS');
  runNutritionCase('N02', '零糖茶饮', 'R02', { nutrition: { ...makeBaseProduct().nutrition, sugar: 0.5 } }, 'PASS');
  runNutritionCase('N03', '零糖茶饮', 'R02', { nutrition: { ...makeBaseProduct().nutrition, sugar: 0.51 } }, 'BLOCK');
  runNutritionCase('N04', '零糖茶饮', 'R02', { nutrition: { ...makeBaseProduct().nutrition, sugar: null } }, 'NEEDS_INFO');
  runNutritionCase('N05', '零糖茶饮', 'R02', { nutrition: { ...makeBaseProduct().nutrition, sugar: 1.8 } }, 'BLOCK');
  runNutritionCase('N06', '低糖茶饮', 'R03', { nutrition: { ...makeBaseProduct().nutrition, sugar: 5.0 } }, 'PASS');
  runNutritionCase('N07', '低糖茶饮', 'R03', { nutrition: { ...makeBaseProduct().nutrition, sugar: 5.01 } }, 'BLOCK');

  it('N08: 无添加蔗糖 (糖1.8g, 无配方) -> R02 NOT_APPLICABLE + separate recipe NEEDS_INFO', () => {
    const prod = makeBaseProduct({
      marketingCopyCn: '无添加蔗糖',
      nutrition: { ...makeBaseProduct().nutrition, sugar: 1.8 },
    });
    const report = evaluateProductComplianceV15(prod);
    assert.equal(getRule(report.results, 'R02').status, 'NOT_APPLICABLE');
    assert.equal(getRule(report.results, 'R02-RECIPE').status, 'NEEDS_INFO');
  });

  runNutritionCase('N09', '低脂液体饮品', 'R04', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, totalFat: 1.5 } }, 'PASS');
  runNutritionCase('N10', '低脂液体饮品', 'R04', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, totalFat: 1.51 } }, 'BLOCK');
  runNutritionCase('N11', '低脂固体零食', 'R04', { isLiquid: false, nutrition: { ...makeBaseProduct().nutrition, servingUnit: '100g', totalFat: 3 } }, 'PASS');
  runNutritionCase('N12', '零脂饮品', 'R05', { nutrition: { ...makeBaseProduct().nutrition, totalFat: 0.5 } }, 'PASS');
  runNutritionCase('N13', '零脂饮品', 'R05', { nutrition: { ...makeBaseProduct().nutrition, totalFat: 0.51 } }, 'BLOCK');
  runNutritionCase('N14', '低钠饮品', 'R06-A', { nutrition: { ...makeBaseProduct().nutrition, sodium: 120 } }, 'PASS');
  runNutritionCase('N15', '低钠饮品', 'R06-A', { nutrition: { ...makeBaseProduct().nutrition, sodium: 121 } }, 'BLOCK');
  runNutritionCase('N16', '极低钠饮品', 'R06-B', { nutrition: { ...makeBaseProduct().nutrition, sodium: 40 } }, 'PASS');
  runNutritionCase('N17', '极低钠饮品', 'R06-B', { nutrition: { ...makeBaseProduct().nutrition, sodium: 41 } }, 'BLOCK');
  runNutritionCase('N18', '无钠饮品', 'R06-C', { nutrition: { ...makeBaseProduct().nutrition, sodium: 5 } }, 'PASS');
  runNutritionCase('N19', '无钠饮品', 'R06-C', { nutrition: { ...makeBaseProduct().nutrition, sodium: 7 } }, 'BLOCK');

  runNutritionCase('N20', '零卡液体', 'R13', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, energyUnit: 'kcal', energyKj: 4 } }, 'PASS');
  runNutritionCase('N21', '零卡液体', 'R13', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, energyUnit: 'kcal', energyKj: 4.01 } }, 'BLOCK');
  runNutritionCase('N22', '零卡液体', 'R13', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, energyUnit: 'kJ', energyKj: 17 } }, 'PASS');
  runNutritionCase('N23', '零卡液体', 'R13', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, energyUnit: 'kJ', energyKj: 23 } }, 'BLOCK');

  it('N24: 零卡固体 (3kcal) -> BLOCK and routed to MANUAL_REVIEW', () => {
    const prod = makeBaseProduct({
      isLiquid: false,
      marketingCopyCn: '零卡饼干',
      nutrition: { ...makeBaseProduct().nutrition, servingUnit: '100g', energyUnit: 'kcal', energyKj: 3 },
    });
    const res = getRule(evaluateProductComplianceV15(prod).results, 'R13');
    assert.equal(res.status, 'BLOCK');
    assert.equal(res.basisType, 'MANUAL_REVIEW');
  });

  runNutritionCase('N25', '高纤维液体', 'R15', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, dietaryFiber: 1.5 } }, 'BLOCK');
  runNutritionCase('N26', '膳食纤维来源液体', 'R15', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, dietaryFiber: 1.5 } }, 'PASS');
  runNutritionCase('N27', '高纤维液体', 'R15', { isLiquid: true, nutrition: { ...makeBaseProduct().nutrition, dietaryFiber: 3 } }, 'PASS');
  runNutritionCase('N28', '高纤维固体', 'R15', { isLiquid: false, nutrition: { ...makeBaseProduct().nutrition, servingUnit: '100g', dietaryFiber: 5.99 } }, 'BLOCK');
  runNutritionCase('N29', '高纤维固体', 'R15', { isLiquid: false, nutrition: { ...makeBaseProduct().nutrition, servingUnit: '100g', dietaryFiber: 6 } }, 'PASS');
  runNutritionCase('N30', '原叶茶饮（无相关声称）', 'R02', { nutrition: { ...makeBaseProduct().nutrition, sugar: 8.8 } }, 'NOT_APPLICABLE');
});

describe('Section 8.2: Zero Trans Fat 3-Condition Tests (TF01–TF12)', () => {
  const cases: Array<[string, 'solid' | 'liquid', number | null, number | null, number | null, CheckStatus]> = [
    ['TF01', 'solid', 0.3, 1.2, 135, 'PASS'],
    ['TF02', 'solid', 0.31, 0, 200, 'BLOCK'],
    ['TF03', 'solid', 0, 1.51, 200, 'BLOCK'],
    ['TF04', 'solid', 0, 1.5, 134, 'BLOCK'],
    ['TF05', 'liquid', 0.25, 0.5, 67.5, 'PASS'],
    ['TF06', 'liquid', 0.25, 0.51, 100, 'BLOCK'],
    ['TF07', 'liquid', 0, 0.5, 40, 'BLOCK'],
    ['TF08', 'solid', 0, null, 200, 'NEEDS_INFO'],
    ['TF09', 'solid', 0, 0.5, null, 'NEEDS_INFO'],
    ['TF10', 'solid', 0.4, null, null, 'BLOCK'],
    ['TF11', 'solid', 0, 0, 0, 'NEEDS_INFO'],
  ];

  for (const [id, type, t, s, e, expected] of cases) {
    it(`${id}: ${type} T=${t}, S=${s}, E=${e}kcal -> ${expected}`, () => {
      const actual = checkTransFatFree(type, t, s, e, 'kcal');
      assert.equal(actual, expected, `${id}: expected=${expected}, actual=${actual}`);
    });
  }

  it('TF12: solid T=0, S inferred from nuts, E=200kcal -> NEEDS_INFO (SUSPECTED)', () => {
    const prod = makeBaseProduct({
      isLiquid: false,
      marketingCopyCn: '0反式脂肪坚果燕麦',
      nutrition: {
        ...makeBaseProduct().nutrition,
        servingUnit: '100g',
        energyUnit: 'kcal',
        energyKj: 200,
        transFat: 0,
        saturatedFat: null,
      },
      evidenceMeta: {
        ...makeBaseProduct().evidenceMeta!,
        fieldOverrides: {
          saturatedFat: {
            value: 5.0,
            unit: 'g',
            basis: '100g',
            sourceType: 'UNKNOWN',
            verified: false,
            inferredFromIngredients: true,
          },
        },
      },
    });
    const r14 = getRule(evaluateProductComplianceV15(prod).results, 'R14');
    assert.equal(r14.status, 'NEEDS_INFO');
    assert.equal(r14.conflict, 'SUSPECTED');
  });
});

describe('Section 8.3: Rewritten R07 Allergen Tests (AL01–AL18)', () => {
  it('AL01: Milk present & clearly declared on complete label -> PASS', () => {
    const p = makeBaseProduct({
      ingredients: ['纯净水', '全脂牛奶', '红茶'],
      declaredAllergens: ['奶类及乳制品'],
      allergenReviewed: true,
    });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'PASS');
  });

  it('AL02: Milk confirmed present, omitted from complete label -> BLOCK', () => {
    const p = makeBaseProduct({
      ingredients: ['纯净水', '全脂牛奶', '红茶'],
      declaredAllergens: [],
      allergenReviewed: false,
    });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'BLOCK');
  });

  it('AL03: Known milk, back label not uploaded -> NEEDS_INFO', () => {
    const p = makeBaseProduct({
      ingredients: ['全脂牛奶'],
      declaredAllergens: [],
      evidenceMeta: { ...makeBaseProduct().evidenceMeta!, hasCompleteBackLabel: false },
    });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'NEEDS_INFO');
  });

  it('AL04: Ingredient states 大豆卵磷脂 -> PASS without duplicate soy warning', () => {
    const p = makeBaseProduct({
      ingredients: ['可可液块', '大豆卵磷脂'],
      declaredAllergens: [],
      allergenReviewed: true,
    });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'PASS');
  });

  it('AL05: Generic 卵磷脂 without source -> NEEDS_INFO', () => {
    const p = makeBaseProduct({
      ingredients: ['可可脂', '卵磷脂'],
    });
    const { result, breakdown } = evaluateAllergensR07(p);
    assert.equal(result.status, 'NEEDS_INFO');
    assert.equal(breakdown.detected.length, 0);
    assert.ok(breakdown.sourceVerificationNeeded.some((s) => s.term === '卵磷脂'));
  });

  it('AL06: 植脂末 without compound sub-ingredients -> NEEDS_INFO (no auto milk)', () => {
    const p = makeBaseProduct({
      ingredients: ['红茶', '植脂末'],
    });
    const { result, breakdown } = evaluateAllergensR07(p);
    assert.equal(result.status, 'NEEDS_INFO');
    assert.equal(breakdown.detected.some((d) => d.groupId === 'milk'), false);
  });

  it('AL07: 燕麦奶 (complete dairy-free formula, oat declared) -> PASS & NO milk detection', () => {
    const p = makeBaseProduct({
      ingredients: ['水', '燕麦奶'],
      declaredAllergens: ['含麸质谷类'],
      allergenReviewed: true,
    });
    const { result, breakdown } = evaluateAllergensR07(p);
    assert.equal(result.status, 'PASS');
    assert.equal(breakdown.detected.some((d) => d.groupId === 'milk'), false);
    assert.equal(breakdown.detected.some((d) => d.groupId === 'gluten'), true);
  });

  it('AL08: 椰奶 & Coconut (complete formula, no other allergens) -> NOT_APPLICABLE (no milk, no tree nut)', () => {
    const p = makeBaseProduct({
      ingredients: ['水', '椰奶', 'coconut water'],
    });
    const { result, breakdown } = evaluateAllergensR07(p);
    assert.equal(result.status, 'NOT_APPLICABLE');
    assert.equal(breakdown.detected.length, 0);
  });

  it('AL09: 杏仁 alone on confirmed complete label -> BLOCK', () => {
    const p = makeBaseProduct({
      ingredients: ['杏仁'],
      declaredAllergens: ['木本坚果及制品'],
      allergenReviewed: true,
    });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'BLOCK');
  });

  it('AL10: 杏仁（堅果）-> PASS', () => {
    const p = makeBaseProduct({
      ingredients: ['杏仁（堅果）'],
      declaredAllergens: ['木本坚果及制品'],
      allergenReviewed: true,
    });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'PASS');
  });

  it('AL11: 豌豆蛋白 -> MUST NOT identify eggs', () => {
    const p = makeBaseProduct({ ingredients: ['纯净水', '豌豆蛋白'] });
    const { breakdown } = evaluateAllergensR07(p);
    assert.equal(breakdown.detected.some((d) => d.groupId === 'eggs'), false);
  });

  it('AL12: 乳清蛋白 -> identifies milk, MUST NOT identify eggs; Goat milk -> identifies milk, NOT oat', () => {
    const p1 = makeBaseProduct({
      ingredients: ['乳清蛋白'],
      declaredAllergens: ['奶类及乳制品'],
      allergenReviewed: true,
    });
    const ev1 = evaluateAllergensR07(p1);
    assert.equal(ev1.breakdown.detected.some((d) => d.groupId === 'milk'), true);
    assert.equal(ev1.breakdown.detected.some((d) => d.groupId === 'eggs'), false);

    const p2 = makeBaseProduct({
      ingredients: ['Goat milk'],
      declaredAllergens: ['奶类及乳制品'],
      allergenReviewed: true,
    });
    const ev2 = evaluateAllergensR07(p2);
    assert.equal(ev2.breakdown.detected.some((d) => d.groupId === 'milk'), true);
    assert.equal(ev2.breakdown.detected.some((d) => d.groupId === 'gluten'), false);
  });

  it('AL13: Sulphite 9.99ppm -> NOT_APPLICABLE for >=10ppm allergen threshold', () => {
    const p = makeBaseProduct({ ingredients: ['果干', '二氧化硫'], sulphitePpm: 9.99 });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'NOT_APPLICABLE');
  });

  it('AL14: Sulphite 10ppm omitted from declaration -> BLOCK', () => {
    const p = makeBaseProduct({
      ingredients: ['果干', '二氧化硫'],
      sulphitePpm: 10,
      declaredAllergens: [],
    });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'BLOCK');
  });

  it('AL15: Sulphite present, ppm unknown -> NEEDS_INFO', () => {
    const p = makeBaseProduct({ ingredients: ['果干', '亚硫酸盐'], sulphitePpm: null });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'NEEDS_INFO');
  });

  it('AL16: No ingredient data -> NEEDS_INFO', () => {
    const p = makeBaseProduct({ ingredients: [] });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'NEEDS_INFO');
  });

  it('AL17: Only "可能含坚果" with unknown factory -> second check BLOCKS fabricating factory statement', () => {
    const check = runPostTranslationSecondCheck(
      '本產品廠房亦處理木本堅果',
      'Produced in a factory where tree nuts are also handled',
      { mainlandOriginal: '可能含有微量坚果', hasFactoryCrossContactProof: false },
    );
    assert.equal(check.status, 'BLOCK');
  });

  it('AL18: Known added peanut only declared as "可能含花生" -> BLOCK', () => {
    const p = makeBaseProduct({
      ingredients: ['白砂糖', '花生'],
      declaredAllergens: [],
      evidenceMeta: {
        ...makeBaseProduct().evidenceMeta!,
        precautionaryAllergenStatement: '可能含有花生',
      },
    });
    const { result } = evaluateAllergensR07(p);
    assert.equal(result.status, 'BLOCK');
  });
});

describe('Section 8.4: Data, Unit & Evidence Reliability Tests (D01–D12)', () => {
  const testSugarOverride = (id: string, ev: EvidenceValue, expected: CheckStatus, extraMeta?: Partial<NonNullable<Product['evidenceMeta']>>) => {
    it(`${id} -> expected ${expected}`, () => {
      const p = makeBaseProduct({
        isLiquid: true,
        marketingCopyCn: '零糖饮品',
        evidenceMeta: {
          ...makeBaseProduct().evidenceMeta!,
          ...(extraMeta ?? {}),
          fieldOverrides: { sugar: ev },
        },
      });
      const r02 = getRule(evaluateProductComplianceV15(p).results, 'R02');
      assert.equal(r02.status, expected, `${id}: expected=${expected}, actual=${r02.status}, reason=${r02.explanation}`);
    });
  };

  testSugarOverride('D01: 1.25g per 250mL = 0.5g/100mL', { value: 1.25, unit: 'g', basis: 'serving', servingSize: 250, servingUnit: 'ml', sourceType: 'LABEL', verified: true }, 'PASS');
  testSugarOverride('D02: 1.26g per 250mL = 0.504g/100mL', { value: 1.26, unit: 'g', basis: 'serving', servingSize: 250, servingUnit: 'ml', sourceType: 'LABEL', verified: true }, 'BLOCK');
  testSugarOverride('D03: 0.3g per serving, size unknown', { value: 0.3, unit: 'g', basis: 'serving', sourceType: 'LABEL', verified: true }, 'NEEDS_INFO');
  testSugarOverride('D04: 100g basis checked against 100mL liquid without conversion', { value: 0.2, unit: 'g', basis: '100g', sourceType: 'LABEL', verified: true }, 'NEEDS_INFO');
  testSugarOverride('D05: servingSize = 0', { value: 0.3, unit: 'g', basis: 'serving', servingSize: 0, servingUnit: 'ml', sourceType: 'LABEL', verified: true }, 'NEEDS_INFO');
  testSugarOverride('D06: negative sugar = -1', { value: -1, unit: 'g', basis: '100ml', sourceType: 'LABEL', verified: true }, 'NEEDS_INFO');

  it('D07: empty string, undefined, NaN MUST return null (NEVER 0) and NEEDS_INFO', () => {
    assert.equal(parseStrictOptionalNumber(''), null);
    assert.equal(parseStrictOptionalNumber(undefined), null);
    assert.equal(parseStrictOptionalNumber(Number.NaN), null);
    const p = makeBaseProduct({
      marketingCopyCn: '零糖',
      evidenceMeta: {
        ...makeBaseProduct().evidenceMeta!,
        fieldOverrides: {
          sugar: { value: Number.NaN, unit: 'g', basis: '100ml', sourceType: 'LABEL', verified: true },
        },
      },
    });
    assert.equal(getRule(evaluateProductComplianceV15(p).results, 'R02').status, 'NEEDS_INFO');
  });

  testSugarOverride('D08: unverified third-party estimate', { value: 0, unit: 'g', basis: '100ml', sourceType: 'THIRD_PARTY', verified: false }, 'NEEDS_INFO');
  testSugarOverride('D09: cross-flavor nutrition substitute', { value: 0, unit: 'g', basis: '100ml', sourceType: 'LABEL', verified: true, crossFlavorSubstitute: true }, 'NEEDS_INFO');
  testSugarOverride('D10: conflicting records on same SKU', { value: 0, unit: 'g', basis: '100ml', sourceType: 'LABEL', verified: true, hasConflictingRecords: true }, 'NEEDS_INFO');
  testSugarOverride('D11: concentrate missing reconstitution ratio', { value: 0, unit: 'g', basis: '100ml', sourceType: 'LABEL', verified: true }, 'NEEDS_INFO', { isConcentrate: true, reconstitutionRatio: null });
  testSugarOverride('D12: raw 0.504 (displayed as 0.50) uses unrounded raw value', { value: 0.504, unit: 'g', basis: '100ml', sourceType: 'LABEL', verified: true }, 'BLOCK');
});

describe('Section 8.5: Marketing, Post-Translation Second Check & Privacy Tests (M01–M12)', () => {
  it('M01: 喝不胖 -> BLOCK (PRODUCT_POLICY, SUSPECTED)', () => {
    const r08 = getRule(evaluateProductComplianceV15(makeBaseProduct({ marketingCopyCn: '喝不胖' })).results, 'R08');
    assert.equal(r08.status, 'BLOCK');
    assert.equal(r08.basisType, 'PRODUCT_POLICY');
  });

  it('M02: 回购率99% without stats -> NEEDS_INFO', () => {
    const r09 = getRule(evaluateProductComplianceV15(makeBaseProduct({ marketingCopyCn: '回购率99%' })).results, 'R09');
    assert.equal(r09.status, 'NEEDS_INFO');
  });

  it('M03: No sales proof, rewritten as 热卖冠军 -> BLOCK', () => {
    const chk = runPostTranslationSecondCheck('全港熱賣冠軍茶飲', 'Bestseller champion', {
      mainlandOriginal: '冷萃乌龙',
      hasSalesEvidence: false,
    });
    assert.equal(chk.status, 'BLOCK');
  });

  it('M04: ￥39.9 -> HK$39.9 -> BLOCK', () => {
    const chk = runPostTranslationSecondCheck('HK$39.9', 'HK$39.9', { mainlandOriginal: '￥39.9超值' });
    assert.equal(chk.status, 'BLOCK');
  });

  it('M05: 满99 translated as over 99 -> BLOCK', () => {
    const chk = runPostTranslationSecondCheck('買滿HK$99免運費', 'Free delivery on orders over HK$99', {
      mainlandOriginal: '满99包邮',
      hasShippingPolicy: true,
    });
    assert.equal(chk.status, 'BLOCK');
  });

  it('M06: No shipping policy -> generating 满180免运 -> BLOCK', () => {
    const chk = runPostTranslationSecondCheck('買滿HK$180免運費', 'Free delivery on orders of HK$180 or more', {
      mainlandOriginal: '包邮',
      hasShippingPolicy: false,
    });
    assert.equal(chk.status, 'BLOCK');
  });

  it('M07: Unknown lab test -> generating SGS认证 -> BLOCK', () => {
    const chk = runPostTranslationSecondCheck('低升糖指數（GI值48 · SGS人體檢測）', 'Low GI 48 · SGS-tested', {
      mainlandOriginal: '低GI认证',
      hasCertificationProof: false,
    });
    assert.equal(chk.status, 'BLOCK');
  });

  it('M08: 厚乳 rewritten as 鲜奶 without dairy proof -> NEEDS_INFO', () => {
    const chk = runPostTranslationSecondCheck('特濃鮮奶拿鐵', 'Extra-creamy fresh milk latte', {
      mainlandOriginal: '厚乳拿铁',
      hasDairyProof: false,
    });
    assert.equal(chk.status, 'NEEDS_INFO');
  });

  it('M09: 发货 rewritten as 保证送达 -> BLOCK', () => {
    const chk = runPostTranslationSecondCheck('節日期間保證送達', 'Guaranteed delivery during holidays', {
      mainlandOriginal: '节假日照常发货',
    });
    assert.equal(chk.status, 'BLOCK');
  });

  it('M10: Pure sandbox checkout without real PII -> R12-B NOT_APPLICABLE', () => {
    const report = evaluateProductComplianceV15(makeBaseProduct(), {
      privacyContext: {
        collectsPersonalData: false,
        hasPpsLink: true,
        hasPicsNotice: false,
        directMarketingEnabled: false,
        directMarketingPreChecked: false,
      },
    });
    assert.equal(getRule(report.results, 'R12-B').status, 'NOT_APPLICABLE');
  });

  it('M11: Real phone collected without PICS -> R12-B NEEDS_INFO', () => {
    const report = evaluateProductComplianceV15(makeBaseProduct(), {
      privacyContext: {
        collectsPersonalData: true,
        hasPpsLink: true,
        hasPicsNotice: false,
        directMarketingEnabled: false,
        directMarketingPreChecked: false,
      },
    });
    assert.equal(getRule(report.results, 'R12-B').status, 'NEEDS_INFO');
  });

  it('M12: Marketing checkbox pre-checked -> R12-C BLOCK (PRODUCT_POLICY)', () => {
    const report = evaluateProductComplianceV15(makeBaseProduct(), {
      privacyContext: {
        collectsPersonalData: true,
        hasPpsLink: true,
        hasPicsNotice: true,
        directMarketingEnabled: true,
        directMarketingPreChecked: true,
      },
    });
    const r12c = getRule(report.results, 'R12-C');
    assert.equal(r12c.status, 'BLOCK');
    assert.equal(r12c.basisType, 'PRODUCT_POLICY');
  });
});

describe('Section 10: Core Mistleaf Demos (Demo 1, Demo 2, Demo 3) & SC/TC/EN + Template Guards', () => {
  it('Demo 1 (冷萃乌龙): 0糖0卡喝不胖 + sugar 1.8g + energy null -> R02 BLOCK, R13 NEEDS_INFO, R08 BLOCK, R01 NEEDS_INFO', () => {
    const demo1 = makeBaseProduct({
      name: '山雾茶研冷萃乌龙',
      unitVolume: '500mL',
      isLiquid: true,
      marketingCopyCn: '0糖0卡，喝不胖的冷萃乌龙',
      nutrition: {
        servingUnit: '100ml',
        energyKj: null,
        protein: null,
        totalFat: null,
        saturatedFat: null,
        transFat: null,
        carbohydrates: null,
        sugar: 1.8,
        sodium: null,
      },
      evidenceMeta: { ...makeBaseProduct().evidenceMeta!, hasCompleteBackLabel: false },
    });
    const report = evaluateProductComplianceV15(demo1);
    assert.equal(getRule(report.results, 'R02').status, 'BLOCK');
    assert.equal(getRule(report.results, 'R13').status, 'NEEDS_INFO');
    assert.equal(getRule(report.results, 'R08').status, 'BLOCK');
    assert.equal(getRule(report.results, 'R01').status, 'NEEDS_INFO');
  });

  it('Demo 2 (芝士燕麦拿铁): Phase 1 incomplete compound -> NEEDS_INFO; Phase 2 disclosed & cleaned -> R07 PASS & R08 NOT_APPLICABLE', () => {
    const phase1 = makeBaseProduct({
      name: '芝士燕麦拿铁',
      ingredients: ['纯净水', '咖啡浓缩'],
      declaredAllergens: [],
      marketingCopyCn: '喝不胖的芝士燕麦拿铁',
      evidenceMeta: {
        ...makeBaseProduct().evidenceMeta!,
        hasCompleteCompoundIngredients: false,
      },
    });
    const r1 = evaluateProductComplianceV15(phase1);
    assert.equal(getRule(r1.results, 'R07').status, 'NEEDS_INFO');
    assert.equal(getRule(r1.results, 'R08').status, 'BLOCK');

    const phase2 = makeBaseProduct({
      name: '芝士燕麦拿铁',
      ingredients: ['燕麦浆（水、燕麦）', '浓缩咖啡液', '芝士稀奶油（含浓缩牛乳）'],
      declaredAllergens: ['奶类及乳制品', '含麸质谷类'],
      allergenReviewed: true,
      marketingCopyCn: '口感绵密顺滑的芝士燕麦拿铁',
      evidenceMeta: {
        ...makeBaseProduct().evidenceMeta!,
        hasCompleteCompoundIngredients: true,
      },
    });
    const r2 = evaluateProductComplianceV15(phase2);
    assert.equal(getRule(r2.results, 'R07').status, 'PASS');
    assert.equal(getRule(r2.results, 'R08').status, 'NOT_APPLICABLE');
  });

  it('Demo 3 (宇治抹茶拿铁): blocks unbacked origin/ratio additions in post-translation check', () => {
    const chk = runPostTranslationSecondCheck(
      '日本京都直送 100%宇治抹茶拿鐵',
      'Direct from Kyoto Japan, 100% Uji Matcha Latte',
      { mainlandOriginal: '宇治抹茶拿铁', hasOriginProof: false },
    );
    assert.equal(chk.status, 'BLOCK');
  });

  it('Second-pass numeric extractor parses actual nutrient value (1.8g) instead of basis "100" in 每100毫升含糖1.8克', () => {
    const oolong = makeBaseProduct({
      name: '冷萃乌龙茶',
      nutrition: { ...makeBaseProduct().nutrition, sugar: 1.8 },
    });
    const passCheck = runPostTranslationSecondCheck(
      '冷萃高山烏龍茶（每100毫升含糖1.8克），茶香清爽回甘',
      'Cold Brew Oolong (1.8 g of sugars per 100 mL) — crisp finish',
      { targetType: 'product', mainlandOriginal: '0糖0卡，喝不胖的冷萃乌龙', product: oolong },
    );
    assert.equal(passCheck.status, 'PASS');

    const mismatchCheck = runPostTranslationSecondCheck(
      '冷萃高山烏龍茶（每100毫升含糖0.5克）',
      'Cold Brew Oolong (0.5 g of sugars per 100 mL)',
      { targetType: 'product', mainlandOriginal: '0糖0卡，喝不胖的冷萃乌龙', product: oolong },
    );
    assert.equal(mismatchCheck.status, 'BLOCK');
  });

  it('Evidence-bound template renderer NEVER outputs placeholders when required variable is missing', () => {
    const missing = renderEvidenceBoundTemplate(
      {
        templateZhHK: '每100毫升含糖{{sugar}}克',
        templateEn: '{{sugar}} g of sugars per 100 mL',
        requiredFields: ['nutrition.sugar'],
      },
      { 'nutrition.sugar': null },
    );
    assert.equal(missing.ok, false);
    assert.equal(missing.zhHK, null);

    const bound = renderEvidenceBoundTemplate(
      {
        templateZhHK: '每100毫升含糖{{sugar}}克',
        templateEn: '{{sugar}} g of sugars per 100 mL',
        requiredFields: ['nutrition.sugar'],
      },
      { 'nutrition.sugar': 1.8 },
    );
    assert.equal(bound.ok, true);
    assert.equal(bound.zhHK, '每100毫升含糖1.8克');
  });

  it('SC / TC / English text normalizer unifies Traditional, Simplified, Full-width, and English', () => {
    assert.equal(normalizeForMatching('無糖 ０脂 燕麥奶 飽和脂肪'), '无糖 0脂 燕麦奶 饱和脂肪');
    assert.equal(normalizeForMatching('SUGAR-FREE  Low  Sodium'), 'sugar-free low sodium');
  });
});

describe('Upstream Overture v1.3.1 Verbatim Ingestion: 15 Rules, 55 Corpus (T/V/X), 5 Label Photos & 10-Sample Reconciliation', () => {
  const upstreamDir = path.resolve(process.cwd(), 'src/data/upstream/overture');

  it('Loads verbatim Overture v1.3.1 15-rule JSON + manifest into R01–R15 pack with CFS Schedule 8 Item 5 official URL', () => {
    const rawRules = JSON.parse(
      fs.readFileSync(path.join(upstreamDir, 'hk_compliance_rules_v1.raw.json'), 'utf-8'),
    );
    const manifest = JSON.parse(
      fs.readFileSync(path.join(upstreamDir, 'manifest.json'), 'utf-8'),
    );
    const pack = adaptOvertureRulePack(rawRules, manifest);
    assert.equal(pack.rawRuleCount, 15);
    assert.equal(pack.rules.length, 15);
    assert.equal(pack.provenance.commitSha, '4fad346d9cbbf9e43628da7f0af0113ed92be5f0');
    const r14Rule = pack.rules.find((r) => r.id === 'R14')!;
    assert.ok(r14Rule.officialLinks?.includes(R14_OFFICIAL_SOURCE_URL));
  });

  it('Loads all 55 Overture v1.3 corpus entries preserving 11-column variable templates + strict 16 T / 13 V / 26 X guardrail', () => {
    const csvText = fs.readFileSync(
      path.join(upstreamDir, 'hk_translation_corpus_v1.raw.csv'),
      'utf-8',
    );
    const entries = parseOvertureCorpusCsv(csvText, '4fad346d9cbbf9e43628da7f0af0113ed92be5f0');
    assert.equal(entries.length, 55);
    assert.equal(entries.filter((e) => e.classification === 'T').length, 16);
    assert.equal(entries.filter((e) => e.classification === 'V').length, 13);
    assert.equal(entries.filter((e) => e.classification === 'X').length, 26);

    // Preserves Ally v1.3 upstream variable template annotations
    const a01 = entries.find((e) => e.id === 'A01')!;
    assert.equal(a01.upstreamTemplateType, 'V');
    assert.ok(a01.upstreamVarTemplateTc?.includes('{糖含量實測}'));

    // Every X entry must block auto-apply
    for (const entry of entries.filter((e) => e.classification === 'X')) {
      assert.equal(
        entry.evidenceGuard.autoApplyAllowed,
        false,
        `X-classified entry ${entry.id} must NOT allow auto-apply`,
      );
    }
  });

  it('Verifies all 5 physical label photos exist and Samples 07 & 09 are PENDING_EVIDENCE (replacing "3/8 all confirmed")', () => {
    const csvText = fs.readFileSync(
      path.join(upstreamDir, 'ten_samples_stress_test_v1.raw.csv'),
      'utf-8',
    );
    const rows = reconcileTenSamplesWithEngine(csvText);
    assert.equal(rows.length, 10);

    // Verify all 5 physical label photos exist on disk
    const photoRows = rows.filter((r) => Boolean(r.evidencePhotoUrl));
    assert.equal(photoRows.length, 5);
    for (const r of photoRows) {
      const diskPath = path.resolve(process.cwd(), 'public', r.evidencePhotoUrl!.replace(/^\//, ''));
      assert.equal(fs.existsSync(diskPath), true, `Expected physical label photo at ${diskPath}`);
    }

    // Sample 01 catches BOTH R13 (23kJ>17kJ) and R15 (1.5g<3g) as FAIL, and marks offline SKU verification pending
    const s01 = rows.find((r) => r.sampleId === '樣本01')!;
    const s01ConfirmedIds = s01.engineConfirmedConflicts.map((c) => c.ruleId);
    assert.ok(s01ConfirmedIds.includes('R13'), 'Sample 01 must confirm R13 zero-cal conflict');
    assert.ok(s01ConfirmedIds.includes('R15'), 'Sample 01 must confirm R15 high-fibre conflict');
    assert.equal(s01.nutritionClaimVerdict, 'FAIL');
    assert.equal(s01.skuVerificationPending, true);

    // Sample 02 & 04 physical labels now PASS their 0-sugar/0-fat/0-energy nutrition claims!
    assert.equal(rows.find((r) => r.sampleId === '樣本02')!.nutritionClaimVerdict, 'PASS');
    assert.equal(rows.find((r) => r.sampleId === '樣本04')!.nutritionClaimVerdict, 'PASS');

    // Sample 07 & 09 MUST be PENDING_EVIDENCE (NOT counted in confirmed conflicts; totalFat*8% rejected!)
    for (const sid of ['樣本07', '樣本09']) {
      const row = rows.find((r) => r.sampleId === sid)!;
      assert.equal(row.nutritionClaimVerdict, 'PENDING_EVIDENCE', `${sid} nutritionClaimVerdict must be PENDING_EVIDENCE`);
      assert.equal(row.sampleThreeTierVerdict, 'PENDING_EVIDENCE', `${sid} sampleThreeTierVerdict must be PENDING_EVIDENCE`);
      assert.equal(row.engineConfirmedConflicts.length, 0, `${sid} must have 0 confirmed conflicts`);
      assert.equal(row.upstreamEstimationOverridden, true);
      const r14 = row.engineSuspectedOrNeedsInfo.find((r) => r.ruleId === 'R14')!;
      assert.ok(r14, `${sid} R14 must be in pending/needs_info list`);
      assert.equal(r14.verdict, 'PENDING_EVIDENCE');
    }

    // Statistical summary MUST distinguish 1 FAIL / 4 PENDING_EVIDENCE / 4 PASS + 1 N/A = 10 (NEVER "3/8 all confirmed")
    const stats = summarizeTenSampleStatistics(rows);
    assert.equal(stats.totalSamples, 10);
    assert.equal(stats.physicalLabelPhotoCount, 5);
    assert.equal(stats.nutritionClaimSampleCount, 9);
    assert.equal(stats.noNutritionClaimControlCount, 1);
    assert.equal(stats.nutritionClaimConfirmedFailCount, 1);
    assert.equal(stats.nutritionClaimPendingEvidenceCount, 4);
    assert.equal(stats.nutritionClaimPassCount, 4);
  });

  it('Generates BOM-safe 18-column Ally CSV template and round-trip validates rows with real engine', () => {
    const csv = buildAlly18ColumnCsvTemplate();
    assert.equal(csv.startsWith('\uFEFF'), true);
    const parsed = parseAndValidateAllyEvidenceCsv(csv);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.formatDetected, 'ally_18_col');
    assert.equal(parsed.rowCount, 2);
    const r01 = parsed.rows.find((r) => r.sampleId === '樣本01')!;
    assert.equal(r01.engineOverallStatus, 'BLOCK');
    const r07 = parsed.rows.find((r) => r.sampleId === '樣本07')!;
    assert.equal(
      r07.engineSuspectedOrNeedsInfo.some((x) => x.ruleId === 'R14'),
      true,
    );
  });

  it('AI Assistant generated bilingual Instagram copy passes M05 & second-pass fact check', () => {
    const oolong = makeBaseProduct({
      id: 'ML-001',
      name: '冷萃乌龙茶',
      nameTc: '高山冷萃烏龍茶',
      nameEn: 'High-Mountain Cold Brew Oolong',
      descriptionTc: '12小時低溫慢萃高山烏龍。',
      descriptionEn: '12-hour slow cold-brewed high-mountain oolong.',
      nutrition: { ...makeBaseProduct().nutrition, sugar: 1.8 },
    });
    const plan = parseLocalAiCommand(
      '将冷萃乌龙置顶首页并打85折，生成繁英双语Instagram推广文案',
      {
        id: 'b1',
        nameCn: '山雾茶研',
        nameTc: '山霧茶研',
        nameEn: 'Mistleaf Tea Studio',
        positioning: '',
        taglineCn: '',
        taglineTc: '',
        taglineEn: '',
        storyCn: '',
        storyTc: '',
        storyEn: '',
        logoUrl: '',
        heroImageUrl: '',
        originMarket: '中国内地',
        targetMarket: '中国香港',
        brandPrimaryColor: '#16382E',
        brandSecondaryColor: '#D8C8AE',
        contactEmail: '',
        instagramHandle: '@mistleaf.hk',
        freeShippingThresholdHkd: 180,
      },
      [oolong],
      {
        themeId: 'eastern_tea',
        defaultLocale: 'tc',
        paletteOverride: {
          pageBg: '#FAF8F4',
          surfaceBg: '#FFFFFF',
          primary: '#16382E',
          accent: '#9A7B4F',
          textPrimary: '#1A1E1B',
          textMuted: '#5D6660',
          border: '#E7E2D8',
        },
        announcementBar: { enabled: true, textTc: '', textEn: '' },
        hero: {
          badgeTc: '',
          badgeEn: '',
          titleTc: '',
          titleEn: '',
          subtitleTc: '',
          subtitleEn: '',
          ctaTc: '',
          ctaEn: '',
          imageUrl: '',
        },
        sections: {
          showFeaturedSpotlight: true,
          showComplianceTrustBar: true,
          showNutritionAndAllergenBadges: true,
          showPdpoFooter: true,
        },
        featuredProductId: 'ML-001',
        hideComplianceBlockedProducts: true,
        footer: {
          privacyTitleTc: '',
          privacyTitleEn: '',
          privacyBodyTc: '',
          privacyBodyEn: '',
          returnPolicyTc: '',
          returnPolicyEn: '',
        },
      },
    );
    assert.ok(plan.socialCopy);
    const secondCheck = runPostTranslationSecondCheck(
      plan.socialCopy!.bodyTc,
      plan.socialCopy!.bodyEn,
      {
        targetType: 'brand',
        product: oolong,
        hasShippingPolicy: true,
        brand: {
          id: 'b1',
          nameCn: '山雾茶研',
          nameTc: '山霧茶研',
          nameEn: 'Mistleaf Tea Studio',
          positioning: '',
          taglineCn: '',
          taglineTc: '',
          taglineEn: '',
          storyCn: '',
          storyTc: '',
          storyEn: '',
          logoUrl: '',
          heroImageUrl: '',
          originMarket: '',
          targetMarket: '',
          brandPrimaryColor: '',
          brandSecondaryColor: '',
          contactEmail: '',
          instagramHandle: '',
          freeShippingThresholdHkd: 180,
        },
      },
    );
    assert.equal(secondCheck.status, 'PASS');
  });
});

describe('Cap. 132W Schedule 8 Item 5 R14 Three-Tier Verdict Regression Suite (Requirements 2–5 A/B/C/D)', () => {
  it('Case A1: Solid sample totalFat=22.5g, transFat=0g, saturatedFat=null (missing) -> PENDING_EVIDENCE (never 0, never totalFat*8%)', () => {
    const res = evaluateR14ZeroTransFatVerdict({
      form: 'solid',
      totalFat: 22.5,
      transFat: 0,
      saturatedFat: null,
      energy: 1911,
      energyUnit: 'kJ',
    });
    assert.equal(res.verdict, 'PENDING_EVIDENCE');
    assert.equal(res.releaseAction, 'HOLD_FOR_EVIDENCE');
    assert.equal(res.condition1TransMax.verdict, 'PASS');
    assert.equal(res.condition2CombinedMax.verdict, 'PENDING_EVIDENCE');
    assert.ok(res.missingFields.includes('saturatedFat'));
  });

  it('Case A2: Solid sample totalFat=22.5g with ESTIMATED saturatedFat=1.8g (22.5*8%) -> rejects estimation & returns PENDING_EVIDENCE', () => {
    const res = evaluateR14ZeroTransFatVerdict({
      form: 'solid',
      totalFat: { value: 22.5, unit: 'g', basis: '100g', sourceType: 'LABEL', verified: true },
      transFat: { value: 0, unit: 'g', basis: '100g', sourceType: 'LABEL', verified: true },
      saturatedFat: {
        value: 1.8,
        unit: 'g',
        basis: '100g',
        sourceType: 'ESTIMATED',
        verified: false,
        estimatedByRatio: true,
        estimationFormulaNote: '总脂肪22.5g × 8% 推算',
      },
      energy: { value: 1911, unit: 'kJ', basis: '100g', sourceType: 'LABEL', verified: true },
    });
    assert.equal(res.prohibitedEstimationRejected, true);
    assert.equal(res.verdict, 'PENDING_EVIDENCE');
    assert.equal(res.mappedCheckStatus, 'NEEDS_INFO');
  });

  it('Case B: Solid sample actually labelled saturatedFat=1.8g/100g, transFat=0g/100g -> FAIL (INTERCEPT_PUBLISH)', () => {
    const res = evaluateR14ZeroTransFatVerdict({
      form: 'solid',
      totalFat: 22.5,
      transFat: { value: 0, unit: 'g', basis: '100g', sourceType: 'LABEL', verified: true },
      saturatedFat: { value: 1.8, unit: 'g', basis: '100g', sourceType: 'LABEL', verified: true },
      energy: { value: 1911, unit: 'kJ', basis: '100g', sourceType: 'LABEL', verified: true },
    });
    assert.equal(res.verdict, 'FAIL');
    assert.equal(res.releaseAction, 'INTERCEPT_PUBLISH');
    assert.equal(res.mappedCheckStatus, 'BLOCK');
    assert.equal(res.condition2CombinedMax.verdict, 'FAIL');
  });

  it('Case C1: Solid vs Liquid distinct combined thresholds (S=1.0g, T=0.2g, E=200kcal -> solid PASS vs liquid FAIL)', () => {
    assert.equal(checkTransFatFreeThreeTier('solid', 0.2, 1.0, 200, 'kcal'), 'PASS');
    assert.equal(checkTransFatFreeThreeTier('liquid', 0.2, 1.0, 200, 'kcal'), 'FAIL');
  });

  it('Case C2: Exact boundary equality (solid 0.3+1.2=1.5g @ 135kcal=10%; liquid 0.25+0.5=0.75g @ 277.5kJ=10%) -> PASS', () => {
    const solidExact = evaluateR14ZeroTransFatVerdict({
      form: 'solid',
      transFat: 0.3,
      saturatedFat: 1.2,
      energy: 135,
      energyUnit: 'kcal',
    });
    assert.equal(solidExact.verdict, 'PASS');
    assert.equal(solidExact.condition3EnergyPctMax.actualPct, 10);

    const liquidKjExact = evaluateR14ZeroTransFatVerdict({
      form: 'liquid',
      transFat: 0.25,
      saturatedFat: 0.5,
      energy: 277.5,
      energyUnit: 'kJ',
    });
    assert.equal(liquidKjExact.verdict, 'PASS');
    assert.equal(liquidKjExact.condition3EnergyPctMax.actualPct, 10);
  });

  it('Case C3: Energy contribution > 10% even when T<=0.3 and S+T<=threshold -> FAIL', () => {
    assert.equal(checkTransFatFreeThreeTier('solid', 0, 1.5, 134.9, 'kcal'), 'FAIL');
    assert.equal(checkTransFatFreeThreeTier('liquid', 0, 0.75, 277.4, 'kJ'), 'FAIL');
  });

  it('Case C4: Unit mixing & source distinction (mg->g valid conversion, g-vs-mL basis mismatch, MANUAL_VERIFIED vs THIRD_PARTY)', () => {
    // 300mg trans (=0.3g) + 450mg sat (=0.45g) = 0.75g/100mL @ 70kcal -> PASS
    const mgConverted = evaluateR14ZeroTransFatVerdict({
      form: 'liquid',
      transFat: { value: 300, unit: 'mg', basis: '100ml', sourceType: 'MANUAL_VERIFIED', verified: true },
      saturatedFat: { value: 450, unit: 'mg', basis: '100ml', sourceType: 'MANUAL_VERIFIED', verified: true },
      energy: { value: 70, unit: 'kcal', basis: '100ml', sourceType: 'MANUAL_VERIFIED', verified: true },
    });
    assert.equal(mgConverted.verdict, 'PASS');

    // 100g mass basis supplied for a 100mL liquid beverage without density conversion -> PENDING_EVIDENCE
    const basisMismatch = evaluateR14ZeroTransFatVerdict({
      form: 'liquid',
      transFat: { value: 0, unit: 'g', basis: '100g', sourceType: 'LABEL', verified: true },
      saturatedFat: { value: 0.2, unit: 'g', basis: '100g', sourceType: 'LABEL', verified: true },
      energy: { value: 50, unit: 'kcal', basis: '100ml', sourceType: 'LABEL', verified: true },
    });
    assert.equal(basisMismatch.verdict, 'PENDING_EVIDENCE');

    // Unverified THIRD_PARTY saturated fat cannot pass or fail -> PENDING_EVIDENCE
    const thirdParty = evaluateR14ZeroTransFatVerdict({
      form: 'solid',
      transFat: { value: 0, unit: 'g', basis: '100g', sourceType: 'LABEL', verified: true },
      saturatedFat: { value: 0.5, unit: 'g', basis: '100g', sourceType: 'THIRD_PARTY', verified: false },
      energy: { value: 200, unit: 'kcal', basis: '100g', sourceType: 'LABEL', verified: true },
    });
    assert.equal(thirdParty.verdict, 'PENDING_EVIDENCE');
  });

  it('Case D: Reliable single-condition excess MUST return FAIL even when other required fields are null/missing', () => {
    // D1: Reliable transFat = 0.35g > 0.3g, while saturatedFat=null & energy=null -> FAIL
    assert.equal(checkTransFatFreeThreeTier('solid', 0.35, null, null, 'kcal'), 'FAIL');

    // D2: Reliable solid saturatedFat = 1.8g > 1.5g, while transFat=null & energy=null -> FAIL
    assert.equal(checkTransFatFreeThreeTier('solid', null, 1.8, null, 'kcal'), 'FAIL');

    // D3: Reliable liquid saturatedFat = 0.8g > 0.75g, while transFat=null & energy=null -> FAIL
    assert.equal(checkTransFatFreeThreeTier('liquid', null, 0.8, null, 'kcal'), 'FAIL');

    // D4: Reliable solid saturatedFat = 1.2g (<=1.5g) & energy = 100kcal (1.2*9=10.8%>10%), while transFat=null -> FAIL
    assert.equal(checkTransFatFreeThreeTier('solid', null, 1.2, 100, 'kcal'), 'FAIL');

    // D5 Contrast: ESTIMATED saturatedFat = 1.8g with transFat=null & energy=null MUST NOT FAIL -> PENDING_EVIDENCE
    const estD5 = evaluateR14ZeroTransFatVerdict({
      form: 'solid',
      transFat: null,
      saturatedFat: {
        value: 1.8,
        unit: 'g',
        basis: '100g',
        sourceType: 'ESTIMATED',
        verified: false,
        estimatedByRatio: true,
      },
      energy: null,
    });
    assert.equal(estD5.verdict, 'PENDING_EVIDENCE');
  });
});
