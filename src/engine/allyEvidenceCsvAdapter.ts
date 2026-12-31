import type {
  CheckStatus,
  EvidenceSourceType,
  Product,
  ThreeTierVerdict,
} from '../types/domain';
import { evaluateProductComplianceV15 } from './complianceRulesEngine';
import { parseCsvRows } from './corpusAdapter';
import type { TenSampleReconciliationRow } from './tenSampleReconciler';
import { parseStrictOptionalNumber } from './textAndUnitNormalizer';

/**
 * Exact 18 columns recommended in Phase 1.5 Spec Section 12 for Member A's updated evidence sheet.
 */
export const ALLY_EVIDENCE_18_HEADERS = [
  '商品ID',
  '品牌名称',
  '商品名称',
  '具体口味',
  '包装规格',
  '销售地区',
  '原始资料链接',
  '标签截图编号',
  '采集日期',
  '营养数值',
  '计量基准',
  '数据来源类型',
  '核实状态',
  '关联规则',
  '已确认冲突',
  '疑似冲突',
  '尚缺证据',
  '备注',
] as const;

function escapeCsvCell(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

/**
 * Generates an Excel-safe (UTF-8 BOM) 18-column CSV template with 2 illustrative rows
 * so Member A can fill in verified evidence without Excel encoding corruption.
 */
export function buildAlly18ColumnCsvTemplate(): string {
  const exampleRows: string[][] = [
    [...ALLY_EVIDENCE_18_HEADERS],
    [
      '樣本01',
      '元氣森林',
      '燃茶桃香烏龍茶飲料',
      '桃香烏龍',
      '500mL（液體）',
      '中國內地',
      'https://product.foodtalks.cn/8309',
      'IMG-S01-BACK-01',
      '2026-12-28',
      'energy=23kJ;protein=0g;fat=0g;satFat=待核;transFat=待核;carbs=3.2g;sugar=0g;fibre=1.5g;sodium=17mg',
      '100ml',
      'LABEL',
      '已核实',
      'R01/R02/R05/R13/R15',
      'R13(23kJ>17kJ);R15(1.5g<3g)',
      '无',
      '饱和脂肪、反式脂肪、胆固醇',
      '宣称：0糖0卡0脂、富含膳食纤维；配料：水、赤藓糖醇、乌龙茶、浓缩桃汁、聚葡萄糖',
    ],
    [
      '樣本07',
      '王飽飽',
      '烘焙麥片',
      '堅果脆脆',
      '400g（固體）',
      '中國內地',
      'https://www.foodaily.com/product/2606',
      '样本07_王饱饱坚果脆脆_營養標籤.jpg',
      '2026-12-29',
      'energy=1911kJ;protein=9.5g;fat=22.5g;satFat=null;transFat=0g;carbs=50.2g;sugar=null;fibre=8.0g;sodium=173mg',
      '100g',
      'LABEL',
      '已核实（饱和脂肪缺失null）',
      'R01/R07/R14/R15',
      '无（R14饱和脂肪缺失不可按22.5g×8%推算定案）',
      'R14(PENDING_EVIDENCE:反式0g但缺饱和脂肪实标);R07(详情页未见致敏警示待核实物背面框)',
      '同SKU实物饱和脂肪与糖实测值、完整背面配料致敏框',
      '宣称：双重高纤维、0反式脂肪酸；配料：燕麦、炼乳、全脂乳粉、椰子油、酪蛋白酸钠、大麦、碧根果',
    ],
  ];

  const csvBody = exampleRows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  return `\uFEFF${csvBody}\r\n`;
}

function parseKeyValueNutrients(raw: string): {
  energyKj: number | null;
  energyUnit: 'kJ' | 'kcal';
  protein: number | null;
  totalFat: number | null;
  saturatedFat: number | null;
  transFat: number | null;
  carbohydrates: number | null;
  sugar: number | null;
  sodium: number | null;
  dietaryFiber: number | null;
  cholesterolMg: number | null;
} {
  const out = {
    energyKj: null as number | null,
    energyUnit: 'kJ' as 'kJ' | 'kcal',
    protein: null as number | null,
    totalFat: null as number | null,
    saturatedFat: null as number | null,
    transFat: null as number | null,
    carbohydrates: null as number | null,
    sugar: null as number | null,
    sodium: null as number | null,
    dietaryFiber: null as number | null,
    cholesterolMg: null as number | null,
  };

  // Supports structured "energy=23kJ;sugar=0g" OR Chinese summary "能量23千焦、糖0克"
  const kvPairs = raw.split(/[;；、,，]+/).map((s) => s.trim()).filter(Boolean);
  for (const seg of kvPairs) {
    const lower = seg.toLowerCase();
    const numMatch = seg.match(/(-?\d+(?:\.\d+)?)/);
    const isUnverifiedOrEstimated =
      seg.includes('待核') ||
      seg.includes('推测') ||
      seg.includes('推定') ||
      seg.includes('推算') ||
      seg.includes('换算定案') ||
      seg.includes('8%') ||
      lower.includes('null') ||
      lower.includes('est');
    const numVal = isUnverifiedOrEstimated || !numMatch ? null : parseStrictOptionalNumber(numMatch[1]);

    if (lower.startsWith('energy') || seg.includes('能量') || seg.includes('热量') || seg.includes('熱量')) {
      out.energyKj = numVal;
      if (lower.includes('kcal') || seg.includes('千卡')) out.energyUnit = 'kcal';
    } else if (lower.startsWith('protein') || seg.includes('蛋白')) {
      out.protein = numVal;
    } else if (lower.startsWith('satfat') || seg.includes('饱和') || seg.includes('飽和')) {
      out.saturatedFat = numVal;
    } else if (lower.startsWith('transfat') || seg.includes('反式')) {
      out.transFat = numVal;
    } else if (lower.startsWith('fat') || seg.includes('总脂肪') || seg.includes('脂肪')) {
      out.totalFat = numVal;
    } else if (lower.startsWith('carb') || seg.includes('碳水')) {
      out.carbohydrates = numVal;
    } else if (lower.startsWith('sugar') || seg.includes('糖')) {
      out.sugar = numVal;
    } else if (lower.startsWith('sodium') || seg.includes('钠') || seg.includes('鈉')) {
      out.sodium = numVal;
    } else if (lower.startsWith('fib') || seg.includes('纤维') || seg.includes('纖維')) {
      out.dietaryFiber = numVal;
    } else if (lower.startsWith('chol') || seg.includes('胆固醇') || seg.includes('膽固醇')) {
      out.cholesterolMg = numVal;
    }
  }

  return out;
}

function mapSourceType(rawSource: string, rawVerified: string): {
  sourceType: EvidenceSourceType;
  verified: boolean;
} {
  const upper = rawSource.trim().toUpperCase();
  if (
    upper === 'ESTIMATED' ||
    rawSource.includes('推算') ||
    rawSource.includes('估算') ||
    rawVerified.includes('推算')
  ) {
    return { sourceType: 'ESTIMATED', verified: false };
  }
  if (
    upper === 'MANUAL_VERIFIED' ||
    rawSource.includes('人工核实') ||
    rawSource.includes('人工核實')
  ) {
    return {
      sourceType: 'MANUAL_VERIFIED',
      verified: !rawVerified.includes('待核') && !rawVerified.includes('未核'),
    };
  }
  const isVerified =
    (rawVerified.includes('已核') || upper === 'LABEL' || upper === 'LAB_REPORT') &&
    !rawVerified.includes('待核') &&
    !rawVerified.includes('未核');

  if (upper === 'LAB_REPORT' || rawSource.includes('检测报告') || rawSource.includes('檢測報告')) {
    return { sourceType: 'LAB_REPORT', verified: isVerified };
  }
  if (upper === 'LABEL' || rawSource.includes('实物标签') || rawSource.includes('實物標籤')) {
    return { sourceType: 'LABEL', verified: isVerified };
  }
  if (upper === 'SUPPLIER' || rawSource.includes('供应商')) {
    return { sourceType: 'SUPPLIER', verified: isVerified };
  }
  if (upper === 'THIRD_PARTY' || rawSource.includes('第三方')) {
    return { sourceType: 'THIRD_PARTY', verified: false };
  }
  return { sourceType: isVerified ? 'MERCHANT' : 'UNKNOWN', verified: isVerified };
}

export interface ImportedEvidenceValidationResult {
  ok: boolean;
  formatDetected: 'ally_18_col' | 'legacy_15_col' | 'unknown';
  rowCount: number;
  warnings: string[];
  rows: TenSampleReconciliationRow[];
}

/**
 * Parses and validates an incoming 18-column (or legacy 15-column) evidence CSV from Member A
 * and runs the real Phase 1.5 deterministic engine on every row.
 */
export function parseAndValidateAllyEvidenceCsv(
  csvText: string,
  fallbackReconciler?: (csv: string) => TenSampleReconciliationRow[],
): ImportedEvidenceValidationResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      ok: false,
      formatDetected: 'unknown',
      rowCount: 0,
      warnings: ['CSV 文件为空或缺少数据行'],
      rows: [],
    };
  }

  const headers = rows[0].map((h) => h.trim());
  const is18Col = headers.includes('商品ID') && headers.includes('计量基准') && headers.includes('数据来源类型');
  const isLegacy15Col = headers.includes('樣本編號') && headers.includes('缺失的1+7項目');

  if (isLegacy15Col && !is18Col && fallbackReconciler) {
    const legacyRows = fallbackReconciler(csvText);
    return {
      ok: legacyRows.length > 0,
      formatDetected: 'legacy_15_col',
      rowCount: legacyRows.length,
      warnings: ['检测到旧版 15 栏压力测试格式，建议后续迁移至 18 栏标准商品证据表格式。'],
      rows: legacyRows,
    };
  }

  if (!is18Col) {
    return {
      ok: false,
      formatDetected: 'unknown',
      rowCount: 0,
      warnings: [
        `表头未匹配 18 栏标准证据表（需包含：商品ID、商品名称、营养数值、计量基准、数据来源类型、核实状态等）。当前首行：${headers.slice(0, 6).join(' / ')}`,
      ],
      rows: [],
    };
  }

  const idx = (name: string) => headers.indexOf(name);
  const warnings: string[] = [];
  const reconciled: TenSampleReconciliationRow[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const cols = rows[i];
    const get = (colName: string) => (idx(colName) >= 0 ? (cols[idx(colName)] ?? '').trim() : '');

    const sampleId = get('商品ID') || `ROW-${i}`;
    const brandName = get('品牌名称');
    const prodName = get('商品名称');
    const flavor = get('具体口味');
    const spec = get('包装规格');
    const sourceUrl = get('原始资料链接');
    const screenshotId = get('标签截图编号');
    const rawNutrients = get('营养数值');
    const basisRaw = get('计量基准').toLowerCase();
    const rawSourceType = get('数据来源类型');
    const rawVerified = get('核实状态');
    const relatedRules = get('关联规则');
    const confirmedCol = get('已确认冲突');
    const suspectedCol = get('疑似冲突');
    const missingEvidenceCol = get('尚缺证据');
    const notesCol = get('备注');

    if (!prodName) continue;

    if (!screenshotId || screenshotId.includes('待补')) {
      warnings.push(`${sampleId}（${prodName}）：尚未登记实物标签截图编号（${screenshotId || '空'}）`);
    }

    const isLiquid =
      basisRaw.includes('ml') ||
      basisRaw.includes('毫升') ||
      /ml|毫升|液|茶飲|饮料/i.test(spec);

    const servingMatch = basisRaw.match(/(\d+(?:\.\d+)?)\s*(g|ml|克|毫升)/i);
    const isPerServing =
      basisRaw.includes('份') ||
      basisRaw.includes('serving') ||
      Boolean(servingMatch && Number(servingMatch[1]) !== 100);

    const parsedNutr = parseKeyValueNutrients(rawNutrients);
    const { sourceType, verified } = mapSourceType(rawSourceType, rawVerified);

    // Extract claims & ingredients from notes if formatted as "宣称：...；配料：..."
    const claimMatch = notesCol.match(/宣[称稱][:：]([^；;]+)/);
    const ingMatch = notesCol.match(/配料[:：](.+)$/);
    const claimsText = claimMatch ? claimMatch[1].trim() : notesCol;
    const ingredients = ingMatch
      ? ingMatch[1]
          .split(/[、,，]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : ['纯净水'];

    const product: Product = {
      id: sampleId,
      sku: sampleId,
      name: `${brandName ? `${brandName} ` : ''}${prodName}${flavor ? `（${flavor}）` : ''}`,
      nameTc: prodName,
      nameEn: prodName,
      category: 'cold_tea',
      subtitleCn: spec,
      descriptionCn: '',
      descriptionTc: '',
      descriptionEn: '',
      priceHkd: 0,
      discountPercent: 0,
      stock: 0,
      unitVolume: spec || (isLiquid ? '100mL' : '100g'),
      isLiquid,
      isFeaturedPinned: false,
      image: '',
      status: 'draft',
      demoOnly: false,
      nutrition: {
        servingUnit: isLiquid ? '100ml' : '100g',
        servingBasisType: isPerServing ? 'per_serving' : 'per_100',
        servingSizeAmount: servingMatch ? Number(servingMatch[1]) : isPerServing ? null : 100,
        servingSizeUnit: isLiquid ? 'ml' : 'g',
        energyUnit: parsedNutr.energyUnit,
        energyKj: parsedNutr.energyKj,
        protein: parsedNutr.protein,
        totalFat: parsedNutr.totalFat,
        saturatedFat: parsedNutr.saturatedFat,
        transFat: parsedNutr.transFat,
        carbohydrates: parsedNutr.carbohydrates,
        sugar: parsedNutr.sugar,
        sodium: parsedNutr.sodium,
        dietaryFiber: parsedNutr.dietaryFiber,
        cholesterolMg: parsedNutr.cholesterolMg,
      },
      nutritionSourceNote: `${sourceUrl} (${screenshotId || '无截图编号'})`,
      ingredients,
      declaredAllergens: [],
      allergenReviewed: false,
      marketingCopyCn: claimsText,
      marketingCopyTc: claimsText,
      marketingCopyEn: '',
      evidenceMeta: {
        sourceType,
        sourceRef: sourceUrl || screenshotId,
        verified,
        demoOnly: false,
        packagingType: 'prepackaged',
        hasCompleteBackLabel: Boolean(
          screenshotId &&
            !screenshotId.includes('待补') &&
            !rawVerified.includes('缺失') &&
            !missingEvidenceCol.includes('背面'),
        ),
      },
    };

    const report = evaluateProductComplianceV15(product);
    const blocks = report.results.filter((r) => r.status === 'BLOCK');
    const needsInfo = report.results.filter((r) => r.status === 'NEEDS_INFO');
    const passed = report.results.filter((r) => r.status === 'PASS');

    let overall: CheckStatus = 'PASS';
    if (blocks.length > 0) overall = 'BLOCK';
    else if (needsInfo.length > 0) overall = 'NEEDS_INFO';

    const sampleThreeTierVerdict: ThreeTierVerdict =
      overall === 'BLOCK' ? 'FAIL' : overall === 'NEEDS_INFO' ? 'PENDING_EVIDENCE' : 'PASS';
    const claimRuleIds = new Set(['R02', 'R03', 'R04', 'R05', 'R06-A', 'R06-B', 'R06-C', 'R13', 'R14', 'R15']);
    const claimResults = report.results.filter(
      (r) => claimRuleIds.has(r.ruleId) && r.status !== 'NOT_APPLICABLE',
    );
    const nutritionClaimVerdict: ThreeTierVerdict | 'NOT_APPLICABLE' =
      claimResults.length === 0
        ? 'NOT_APPLICABLE'
        : claimResults.some((r) => r.status === 'BLOCK')
          ? 'FAIL'
          : claimResults.some((r) => r.status === 'NEEDS_INFO')
            ? 'PENDING_EVIDENCE'
            : 'PASS';

    reconciled.push({
      sampleId,
      productName: product.name,
      category: spec || (isLiquid ? '液体食品' : '固体食品'),
      dataSource: sourceUrl || rawSourceType,
      primarySourceType: sourceType,
      memberAVerificationStatus: `${rawVerified}（来源：${rawSourceType}${screenshotId ? ` · ${screenshotId}` : ''}）`,
      memberAClaims: claimsText,
      memberARiskLevel: confirmedCol && !confirmedCol.startsWith('无') ? `已确认:${confirmedCol}` : suspectedCol ? `待补证:${suspectedCol}` : '待核',
      memberARulesCited: relatedRules || '未填',
      nutritionClaimVerdict,
      sampleThreeTierVerdict,
      engineOverallStatus: overall,
      engineConfirmedConflicts: blocks,
      engineSuspectedOrNeedsInfo: needsInfo,
      enginePassedRules: passed,
      reconciliationNote: missingEvidenceCol
        ? `表内登记尚缺证据：${missingEvidenceCol}`
        : '已按 18 栏标准证据表解析并完成三级证据核验。',
    });
  }

  return {
    ok: reconciled.length > 0,
    formatDetected: 'ally_18_col',
    rowCount: reconciled.length,
    warnings,
    rows: reconciled,
  };
}
