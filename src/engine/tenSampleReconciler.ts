import type {
  CheckStatus,
  ConflictStatus,
  EvidenceSourceType,
  Product,
  RuleResult,
  ThreeTierVerdict,
} from '../types/domain';
import { evaluateProductComplianceV15 } from './complianceRulesEngine';
import { parseCsvRows } from './corpusAdapter';

export interface TenSampleReconciliationRow {
  sampleId: string;
  productName: string;
  category: string;
  dataSource: string;
  primarySourceType: EvidenceSourceType;
  memberAVerificationStatus: string;
  memberAClaims: string;
  memberARiskLevel: string;
  memberARulesCited: string;
  /** Physical label evidence photo URL in /assets/overture-evidence/ when available (5 samples in v1.3.1) */
  evidencePhotoUrl?: string;
  evidencePhotoLabel?: string;
  /** Three-tier verdict for statutory nutrition claims on this sample (FAIL | PENDING_EVIDENCE | PASS | NOT_APPLICABLE) */
  nutritionClaimVerdict: ThreeTierVerdict | 'NOT_APPLICABLE';
  /** Overall sample three-tier status across all rules */
  sampleThreeTierVerdict: ThreeTierVerdict;
  /** True for Sample 01 whose Peach Oolong SKU offline availability is unverified */
  skuVerificationPending?: boolean;
  /** True for Samples 07 & 09 where upstream "totalFat * 8% confirmed violation" was overridden to PENDING_EVIDENCE */
  upstreamEstimationOverridden?: boolean;
  /** Real deterministic output from BrandBridge Engine (NEVER copied from A's report!) */
  engineOverallStatus: CheckStatus;
  engineConfirmedConflicts: RuleResult[];
  engineSuspectedOrNeedsInfo: RuleResult[];
  enginePassedRules: RuleResult[];
  reconciliationNote: string;
}

export interface TenSampleStatisticalSummary {
  totalSamples: number;
  physicalLabelPhotoCount: number;
  missing1Plus7Count: number;
  /** Samples making statutory nutrition content claims (8 samples: 01, 02, 03, 04, 06, 07, 08, 09) */
  nutritionClaimSampleCount: number;
  nutritionClaimConfirmedFailCount: number;
  nutritionClaimPendingEvidenceCount: number;
  nutritionClaimPassCount: number;
  noNutritionClaimControlCount: number;
  fatClaimCholesterolTriggerCount: number;
  statisticalBoundaryNote: string;
}

const NUTRITION_CLAIM_RULE_IDS = new Set([
  'R02',
  'R03',
  'R04',
  'R05',
  'R06-A',
  'R06-B',
  'R06-C',
  'R13',
  'R14',
  'R15',
]);

const SAMPLE_EVIDENCE_PHOTOS: Record<string, { url: string; label: string }> = {
  樣本02: {
    url: '/assets/overture-evidence/sample02_rangcha_jasmine_pear.jpg',
    label: '实物标签存证：让茶茉莉雪梨（已标7项，缺反式脂肪）',
  },
  樣本04: {
    url: '/assets/overture-evidence/sample04_haowangshui_barley.jpg',
    label: '实物标签存证：好望水薏米水（能量实标 0千焦）',
  },
  樣本05: {
    url: '/assets/overture-evidence/sample05_saturnbird_instant.jpg',
    label: '实物标签存证：三顿半快饮系列（每份2g，阴性对照）',
  },
  樣本07: {
    url: '/assets/overture-evidence/sample07_wangbaobao_granola.jpg',
    label: '标签存证：王饱饱坚果脆脆（脂肪22.5g、反式0g、未标饱和脂肪 null）',
  },
  樣本09: {
    url: '/assets/overture-evidence/sample09_daily_dark_choc.jpg',
    label: '实物标签存证：每日黑巧鲜萃（每2.5g脂肪1.1g、反式0g、未标饱和脂肪 null）',
  },
};

/**
 * Builds an honest structured Product object from each row of Member A's Overture v1.3.1 10-sample CSV:
 * - Preserves all valid v1.3.1 physical label updates (Samples 02, 04, 05, 07, 09).
 * - Strictly stores missing saturated fat on Samples 07 & 09 as `null` (NEVER 0, and NEVER `totalFat * 8%`!).
 * - Distinguishes LABEL, THIRD_PARTY, ESTIMATED, and MANUAL_VERIFIED sources with exact units.
 */
function buildStructuredSampleProduct(sampleId: string, cols: string[]): Product {
  const [, name, category, dataSource, verificationNote, ingredientsRaw, , , , claimsRaw] = cols;
  const ingredients = ingredientsRaw
    .split(/[、,，;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const isLiquidByCat = /茶|飲料|饮料|咖啡液|水/.test(category) && !/固體飲料|固体饮料/.test(category);

  const base: Product = {
    id: sampleId,
    sku: sampleId,
    name,
    nameTc: name,
    nameEn: name,
    category: 'cold_tea',
    subtitleCn: category,
    descriptionCn: '',
    descriptionTc: '',
    descriptionEn: '',
    priceHkd: 0,
    discountPercent: 0,
    stock: 0,
    unitVolume: isLiquidByCat ? '500mL' : '100g',
    isLiquid: isLiquidByCat,
    isFeaturedPinned: false,
    image: SAMPLE_EVIDENCE_PHOTOS[sampleId]?.url ?? '',
    status: 'draft',
    demoOnly: false,
    nutrition: {
      servingUnit: isLiquidByCat ? '100ml' : '100g',
      energyKj: null,
      protein: null,
      totalFat: null,
      saturatedFat: null,
      transFat: null,
      carbohydrates: null,
      sugar: null,
      sodium: null,
    },
    nutritionSourceNote: `${dataSource}（${verificationNote}）`,
    ingredients,
    declaredAllergens: [],
    allergenReviewed: false,
    marketingCopyCn: claimsRaw === '無營養聲稱（快飲系列基礎款）' ? '' : claimsRaw,
    marketingCopyTc: claimsRaw === '無營養聲稱（快飲系列基礎款）' ? '' : claimsRaw,
    marketingCopyEn: '',
    evidenceMeta: {
      sourceType: 'LABEL',
      sourceRef: dataSource,
      verified: true,
      demoOnly: false,
      packagingType: 'prepackaged',
      hasCompleteBackLabel: false,
    },
  };

  if (sampleId === '樣本01') {
    // 燃茶桃香乌龙: JD listing data verified (23kJ > 17kJ -> R13 FAIL; 1.5g < 3g -> R15 FAIL), but offline SKU availability unverified!
    base.nutrition = {
      servingUnit: '100ml',
      energyUnit: 'kJ',
      energyKj: 23,
      protein: 0,
      totalFat: 0,
      saturatedFat: null,
      transFat: null,
      carbohydrates: 3.2,
      sugar: 0,
      sodium: 17,
      dietaryFiber: 1.5,
      cholesterolMg: null,
    };
    base.evidenceMeta!.sourceType = 'MERCHANT';
    base.evidenceMeta!.verified = true;
    base.evidenceMeta!.sourceRef = 'FoodTalks 8309 / 京东自营页面（桃香乌龙线下在售SKU仍需实物复核）';
  } else if (sampleId === '樣本02') {
    // v1.3.1 实物标签已核：让茶无糖花果茶茉莉雪梨味（已自愿标7项，能量/脂肪/饱和脂肪/糖均为0，仅缺反式脂肪 null）
    base.ingredients = [
      '水',
      '茉莉花茶(≥3g/L)',
      '梨提取液(水、梨)',
      '梨浓缩液',
      '茉莉花提取液',
      '甜叶菊粉',
      '维生素C',
      '碳酸氢钠',
    ];
    base.nutrition = {
      servingUnit: '100ml',
      energyUnit: 'kJ',
      energyKj: 0,
      protein: 0,
      totalFat: 0,
      saturatedFat: 0,
      transFat: null,
      carbohydrates: 0,
      sugar: 0,
      sodium: 10,
      cholesterolMg: null,
    };
    base.evidenceMeta!.sourceType = 'LABEL';
    base.evidenceMeta!.verified = true;
    base.evidenceMeta!.sourceRef = 'research/outputs/evidence/样本02_让茶茉莉雪梨_營養標籤.jpg';
  } else if (sampleId === '樣本03') {
    // MECO蜜谷果汁茶: 0g fat (R05 PASS), 8.8g sugar with NO sugar claim
    base.nutrition = {
      servingUnit: '100ml',
      energyUnit: 'kJ',
      energyKj: 170,
      protein: 0,
      totalFat: 0,
      saturatedFat: null,
      transFat: null,
      carbohydrates: 10,
      sugar: 8.8,
      sodium: 35,
      cholesterolMg: null,
    };
    base.evidenceMeta!.sourceType = 'MERCHANT';
    base.evidenceMeta!.verified = true;
  } else if (sampleId === '樣本04') {
    // v1.3.1 实物标签已核：好望水薏米水（能量实标 0千焦，0糖0脂0能量均 PASS；中式养生走 R08 人工复核）
    base.ingredients = ['水', '薏米', '五指毛桃', '维生素E'];
    base.nutrition = {
      servingUnit: '100ml',
      energyUnit: 'kJ',
      energyKj: 0,
      protein: 0,
      totalFat: 0,
      saturatedFat: null,
      transFat: null,
      carbohydrates: 0,
      sugar: 0,
      sodium: 0,
      cholesterolMg: null,
    };
    base.evidenceMeta!.sourceType = 'LABEL';
    base.evidenceMeta!.verified = true;
    base.evidenceMeta!.sourceRef = 'research/outputs/evidence/样本04_好望水薏米水_營養標籤.jpg';
  } else if (sampleId === '樣本05') {
    // v1.3.1 实物标签已核：三顿半快饮系列日常装（固体饮料，每份2g，弃用旧第三方卡路里库，无任何营养声称阴性对照）
    base.isLiquid = false;
    base.ingredients = ['咖啡粉'];
    base.marketingCopyCn = '';
    base.marketingCopyTc = '';
    base.nutrition = {
      servingUnit: '100g',
      servingBasisType: 'per_serving',
      servingSizeAmount: 2,
      servingSizeUnit: 'g',
      energyUnit: 'kJ',
      energyKj: 26,
      protein: 0.4,
      totalFat: 0,
      saturatedFat: null,
      transFat: null,
      carbohydrates: 1.1,
      sugar: null,
      sodium: 0,
    };
    base.evidenceMeta!.sourceType = 'LABEL';
    base.evidenceMeta!.verified = true;
    base.evidenceMeta!.sourceRef = 'research/outputs/evidence/样本05_三顿半快饮_營養標籤.jpg';
  } else if (sampleId === '樣本06') {
    // 永璞闪萃咖啡液: concentrate per 18g, official suggestion 160-215mL water/milk (variable dilution & g->mL basis pending)
    base.isLiquid = true;
    base.nutrition = {
      servingUnit: '100ml',
      servingBasisType: 'per_serving',
      servingSizeAmount: 18,
      servingSizeUnit: 'g',
      energyUnit: 'kJ',
      energyKj: 32,
      protein: 0.4,
      totalFat: 0,
      saturatedFat: null,
      transFat: null,
      carbohydrates: 3.2,
      sugar: 0,
      sodium: 48,
      cholesterolMg: null,
    };
    base.evidenceMeta!.sourceType = 'MERCHANT';
    base.evidenceMeta!.isConcentrate = true;
    base.evidenceMeta!.reconstitutionRatio = null;
  } else if (sampleId === '樣本07') {
    // v1.3.1 实物营养表截图（王饱饱坚果脆脆）：总脂肪 22.5g/100g、反式脂肪 0g/100g、膳食纤维 8.0g/100g、饱和脂肪未标示（null）！
    // 严格修正：禁止以 22.5g × 8% = 1.8g 推算饱和脂肪定案！R14 必须判为 PENDING_EVIDENCE（NEEDS_INFO），不计入已确认冲突！
    base.isLiquid = false;
    base.nutrition = {
      servingUnit: '100g',
      energyUnit: 'kJ',
      energyKj: 1911,
      protein: 9.5,
      totalFat: 22.5,
      saturatedFat: null,
      transFat: 0,
      carbohydrates: 50.2,
      sugar: null,
      sodium: 173,
      dietaryFiber: 8.0,
      cholesterolMg: null,
    };
    base.evidenceMeta!.sourceType = 'LABEL';
    base.evidenceMeta!.verified = true;
    base.evidenceMeta!.hasCompleteBackLabel = false;
    base.evidenceMeta!.sourceRef = 'research/outputs/evidence/样本07_王饱饱坚果脆脆_營養標籤.jpg';
    base.evidenceMeta!.fieldOverrides = {
      saturatedFat: {
        value: null,
        unit: 'g',
        basis: '100g',
        sourceType: 'ESTIMATED',
        verified: false,
        estimatedByRatio: true,
        estimationFormulaNote:
          '实物营养表未标示饱和脂肪（保存为 null）；已拦截上游按「总脂肪22.5g×8%≥1.8g」推算定案的做法，须补同 SKU 饱和脂肪实测证据',
        sourceRef: 'research/outputs/evidence/样本07_王饱饱坚果脆脆_營養標籤.jpg',
      },
    };
  } else if (sampleId === '樣本08') {
    // 鲨鱼菲特即食鸡胸肉: solid, 0g fat (R05 PASS), 减脂加餐 triggers R08 marketing policy BLOCK
    base.isLiquid = false;
    base.nutrition = {
      servingUnit: '100g',
      energyUnit: 'kJ',
      energyKj: 505,
      protein: 19.8,
      totalFat: 0,
      saturatedFat: null,
      transFat: null,
      carbohydrates: 9.9,
      sugar: null,
      sodium: 782,
      cholesterolMg: null,
    };
    base.evidenceMeta!.sourceType = 'MERCHANT';
  } else if (sampleId === '樣本09') {
    // v1.3.1 实物标签已核（每日黑巧鲜萃黑巧香醇榛子味）：每份 2.5g（能量 57kJ、脂肪 1.1g=44g/100g、反式 0g、纤维 0.4g=16g/100g、钠 1mg）、饱和脂肪未标示（null）！
    // 严格修正：禁止以 44g × 8% = 3.52g 或可可脂比例推算饱和脂肪定案！R14 必须判为 PENDING_EVIDENCE（NEEDS_INFO），不计入已确认冲突！
    base.isLiquid = false;
    base.declaredAllergens = ['木本坚果及制品', '奶类及乳制品', '花生、大豆及制品'];
    base.allergenReviewed = true;
    base.evidenceMeta!.sourceType = 'LABEL';
    base.evidenceMeta!.verified = true;
    base.evidenceMeta!.hasCompleteBackLabel = false;
    base.evidenceMeta!.sourceRef = 'research/outputs/evidence/样本09_每日黑巧鮮萃_營養標籤.jpg';
    base.nutrition = {
      servingUnit: '100g',
      servingBasisType: 'per_serving',
      servingSizeAmount: 2.5,
      servingSizeUnit: 'g',
      energyUnit: 'kJ',
      energyKj: 57,
      protein: 0.2,
      totalFat: 1.1,
      saturatedFat: null,
      transFat: 0,
      carbohydrates: 0.7,
      sugar: null,
      sodium: 1,
      dietaryFiber: 0.4,
      cholesterolMg: null,
    };
    base.evidenceMeta!.fieldOverrides = {
      saturatedFat: {
        value: null,
        unit: 'g',
        basis: '100g',
        sourceType: 'ESTIMATED',
        verified: false,
        estimatedByRatio: true,
        estimationFormulaNote:
          '实物标签未标示饱和脂肪（保存为 null）；已拦截上游按「换算总脂肪44g×8%≥3.5g」或可可脂比例推算定案的做法，须补同 SKU 饱和脂肪实测值',
        sourceRef: 'research/outputs/evidence/样本09_每日黑巧鮮萃_營養標籤.jpg',
      },
    };
  } else if (sampleId === '樣本10') {
    // 沃隆每日坚果（经典款）: 保留原始宣称词「無鹽焗」（按 CFS 指引第33段归入 R06 钠声称核查）；因尚未录入实物标签照片且每份25g钠0mg不足以单独证明无盐工艺及每100g≤5mg实测值，标为未核实待补证（PENDING_EVIDENCE）
    base.isLiquid = false;
    base.declaredAllergens = ['木本坚果及制品'];
    base.allergenReviewed = true;
    base.evidenceMeta!.sourceType = 'THIRD_PARTY';
    base.evidenceMeta!.verified = false;
    base.evidenceMeta!.hasCompleteBackLabel = false;
    base.nutrition = {
      servingUnit: '100g',
      servingBasisType: 'per_serving',
      servingSizeAmount: 25,
      servingSizeUnit: 'g',
      energyUnit: 'kJ',
      energyKj: 622,
      protein: 4,
      totalFat: 11.2,
      saturatedFat: null,
      transFat: null,
      carbohydrates: 8.2,
      sugar: null,
      sodium: 0,
    };
  }

  return base;
}

function computeNutritionClaimVerdict(
  sampleId: string,
  results: RuleResult[],
): ThreeTierVerdict | 'NOT_APPLICABLE' {
  if (sampleId === '樣本05' || sampleId === '樣本10') {
    // Sample 05 has zero nutrition claims; Sample 10 is process/nut-naming without standard 8-sample content claim conflict
    const applicable = results.filter(
      (r) => NUTRITION_CLAIM_RULE_IDS.has(r.ruleId) && r.status !== 'NOT_APPLICABLE',
    );
    if (applicable.length === 0) return 'NOT_APPLICABLE';
  }
  const claimResults = results.filter(
    (r) => NUTRITION_CLAIM_RULE_IDS.has(r.ruleId) && r.status !== 'NOT_APPLICABLE',
  );
  if (claimResults.length === 0) return 'NOT_APPLICABLE';
  if (claimResults.some((r) => r.status === 'BLOCK')) return 'FAIL';
  if (claimResults.some((r) => r.status === 'NEEDS_INFO')) return 'PENDING_EVIDENCE';
  return 'PASS';
}

/**
 * Runs the REAL BrandBridge deterministic engine against Overture v1.3.1 10 samples
 * and produces a transparent reconciliation comparing Member A's v1.3.1 report vs strict evidence rules.
 */
export function reconcileTenSamplesWithEngine(csvText: string): TenSampleReconciliationRow[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  const output: TenSampleReconciliationRow[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const cols = rows[i];
    if (cols.length < 13) continue;
    const sampleId = cols[0];
    const productName = cols[1];
    const category = cols[2];
    const dataSource = cols[3];
    const memberAVerificationStatus = cols[4];
    const memberAClaims = cols[9];
    const memberARulesCited = cols[11];
    const memberARiskLevel = cols[12];

    const product = buildStructuredSampleProduct(sampleId, cols);
    const report = evaluateProductComplianceV15(product);

    const confirmedBlocks = report.results.filter(
      (r) => r.status === 'BLOCK' && r.conflict === 'CONFIRMED',
    );
    const policyBlocks = report.results.filter(
      (r) => r.status === 'BLOCK' && r.conflict !== 'CONFIRMED',
    );
    const needsInfo = report.results.filter((r) => r.status === 'NEEDS_INFO');
    const passed = report.results.filter((r) => r.status === 'PASS');

    let overall: CheckStatus = 'PASS';
    if (confirmedBlocks.length > 0 || policyBlocks.length > 0) overall = 'BLOCK';
    else if (needsInfo.length > 0) overall = 'NEEDS_INFO';

    const sampleThreeTierVerdict: ThreeTierVerdict =
      overall === 'BLOCK' ? 'FAIL' : overall === 'NEEDS_INFO' ? 'PENDING_EVIDENCE' : 'PASS';
    const nutritionClaimVerdict = computeNutritionClaimVerdict(sampleId, report.results);
    const photoMeta = SAMPLE_EVIDENCE_PHOTOS[sampleId];

    let reconciliationNote =
      '与 Overture v1.3.1 方向一致（仅针对当前已录入证据进行初步筛查，非官方最终定论）。';
    if (sampleId === '樣本01') {
      reconciliationNote =
        '按已核对电商官方页数据命中 2 项已确认数值冲突（R13 零卡 23kJ>17kJ；R15 富含膳食纤维 1.5g<3g）。注意：桃香乌龙线下在售状态存疑，仍需核对同一在售 SKU 实物标签截图。';
    } else if (sampleId === '樣本02') {
      reconciliationNote =
        '已接入 v1.3.1 茉莉雪梨味实物标签照片：0糖/0脂/0能量三项声称实标全 0（判定 PASS）；标签已自愿标 7 项，仅缺反式脂肪（null）及脂肪声称连带胆固醇（PENDING_EVIDENCE）。';
    } else if (sampleId === '樣本04') {
      reconciliationNote =
        '已接入 v1.3.1 实物标签照片：能量实标 0千焦，0糖/0脂/0能量数值全部 PASS；缺饱和/反式/胆固醇及「中式养生」文案待复核（PENDING_EVIDENCE）。';
    } else if (sampleId === '樣本05') {
      reconciliationNote =
        '已接入 v1.3.1 快饮系列实物标签照片（弃用旧第三方数据）：无任何营养声称（阴性对照），仅结构性缺 1+7 饱和脂肪、反式脂肪与糖（PENDING_EVIDENCE）。';
    } else if (sampleId === '樣本06') {
      reconciliationNote =
        '浓缩咖啡液按每份 18g 标示，官方冲调建议 160–215mL 区间浮动，缺少固定即饮每 100mL 换算依据，判定 PENDING_EVIDENCE。';
    } else if (sampleId === '樣本07') {
      reconciliationNote =
        '【证据状态修正】实物营养表已核实总脂肪 22.5g、反式脂肪 0g、膳食纤维 8.0g（R15 高纤 PASS），但未标示饱和脂肪（保存为 null）。严格驳回上游「按总脂肪×8%≥1.8g 换算定案」结论，R14 改判 PENDING_EVIDENCE（不计入已确认冲突）。';
    } else if (sampleId === '樣本09') {
      reconciliationNote =
        '【证据状态修正】实物标签已核实每 2.5g 脂肪 1.1g（44g/100g）、反式 0g、纤维 0.4g（16g/100g，R15 高纤 PASS），但未标示饱和脂肪（保存为 null）。严格驳回上游「按44g×8%≥3.5g 换算定案」结论，R14 改判 PENDING_EVIDENCE（不计入已确认冲突）。';
    } else if (sampleId === '樣本10') {
      reconciliationNote =
        '「无盐焗」按食安中心指引第 33 段触发 R06-C 无盐/无钠核查；因缺少实物包装标签截图与无盐配方证明（仅电商转载每25g钠0mg），判定 PENDING_EVIDENCE，另提示「扁桃仁 → 杏仁（木本堅果）」。';
    }

    output.push({
      sampleId,
      productName,
      category,
      dataSource,
      primarySourceType: product.evidenceMeta?.sourceType ?? 'MERCHANT',
      memberAVerificationStatus,
      memberAClaims,
      memberARiskLevel,
      memberARulesCited,
      evidencePhotoUrl: photoMeta?.url,
      evidencePhotoLabel: photoMeta?.label,
      nutritionClaimVerdict,
      sampleThreeTierVerdict,
      skuVerificationPending: sampleId === '樣本01',
      upstreamEstimationOverridden: sampleId === '樣本07' || sampleId === '樣本09',
      engineOverallStatus: overall,
      engineConfirmedConflicts: [...confirmedBlocks, ...policyBlocks],
      engineSuspectedOrNeedsInfo: needsInfo,
      enginePassedRules: passed,
      reconciliationNote,
    });
  }

  return output;
}

/**
 * Computes corrected, audit-safe statistics across the 10-sample set (replacing "3/8 全部确认冲突").
 */
export function summarizeTenSampleStatistics(
  rows: TenSampleReconciliationRow[],
): TenSampleStatisticalSummary {
  const claimRows = rows.filter((r) => r.nutritionClaimVerdict !== 'NOT_APPLICABLE');
  return {
    totalSamples: rows.length,
    physicalLabelPhotoCount: rows.filter((r) => Boolean(r.evidencePhotoUrl)).length,
    missing1Plus7Count: rows.filter((r) =>
      r.engineSuspectedOrNeedsInfo.some((res) => res.ruleId === 'R01'),
    ).length,
    nutritionClaimSampleCount: claimRows.length,
    nutritionClaimConfirmedFailCount: claimRows.filter((r) => r.nutritionClaimVerdict === 'FAIL')
      .length,
    nutritionClaimPendingEvidenceCount: claimRows.filter(
      (r) => r.nutritionClaimVerdict === 'PENDING_EVIDENCE',
    ).length,
    nutritionClaimPassCount: claimRows.filter((r) => r.nutritionClaimVerdict === 'PASS').length,
    noNutritionClaimControlCount: rows.filter((r) => r.nutritionClaimVerdict === 'NOT_APPLICABLE')
      .length,
    fatClaimCholesterolTriggerCount: rows.filter((r) =>
      r.engineSuspectedOrNeedsInfo.some(
        (res) => res.ruleId === 'R01' && res.missingFields.includes('cholesterolMg'),
      ),
    ).length,
    statisticalBoundaryNote:
      '本测试集（10款：9款涉营养/盐分声称 + 1款无声称阴性对照）为定向代表性抽样而非市场随机普查：声称已确认冲突（FAIL）1款（样本01，仍需核对同一在售SKU）、待补证（PENDING_EVIDENCE）4款（含样本07、09零反式缺饱和脂肪实标 null，禁止总脂肪×8%推算定案；样本06浓缩液换算待核；样本10无盐焗缺实物标签与配方证明）、声称数值通过（PASS）4款（样本02、03、04、08）。严禁使用「3/8 全部确认冲突」表述，亦不将样本命中比例或语料覆盖率等同于系统准确率。',
  };
}

export function summarizeConflict(results: RuleResult[]): ConflictStatus {
  if (results.some((r) => r.conflict === 'CONFIRMED')) return 'CONFIRMED';
  if (results.some((r) => r.conflict === 'SUSPECTED')) return 'SUSPECTED';
  return 'NONE';
}
