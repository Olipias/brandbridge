import type { EvidenceSourceType, EvidenceValue, NutritionFacts } from '../types/domain';

export const EVIDENCE_SOURCE_LABELS: Record<EvidenceSourceType, string> = {
  LABEL: '实物标签值 (LABEL)',
  LAB_REPORT: '实验室检测报告 (LAB_REPORT)',
  MANUAL_VERIFIED: '人工核实值 (MANUAL_VERIFIED)',
  SUPPLIER: '供应商规格书 (SUPPLIER)',
  MERCHANT: '商户录入值 (MERCHANT)',
  THIRD_PARTY: '第三方数据 (THIRD_PARTY)',
  ESTIMATED: '推算值·禁止定案 (ESTIMATED)',
  DEMO: '模拟演示资料 (DEMO)',
  UNKNOWN: '未知来源 (UNKNOWN)',
};

const TC_TO_SC_CHAR_MAP: Record<string, string> = {
  無: '无',
  鹽: '盐',
  鈉: '钠',
  鈣: '钙',
  飽: '饱',
  纖: '纤',
  維: '维',
  膽: '胆',
  熱: '热',
  養: '养',
  減: '减',
  療: '疗',
  癒: '愈',
  藥: '药',
  銷: '销',
  絕: '绝',
  頂: '顶',
  級: '级',
  麥: '麦',
  麩: '麸',
  質: '质',
  穀: '谷',
  類: '类',
  麵: '面',
  蝦: '虾',
  龍: '龙',
  雞: '鸡',
  鴨: '鸭',
  鵪: '鹌',
  鶉: '鹑',
  黃: '黄',
  魚: '鱼',
  鯷: '鳀',
  漿: '浆',
  醬: '酱',
  煉: '炼',
  堅: '坚',
  開: '开',
  亞: '亚',
  濃: '浓',
  脫: '脱',
  輕: '轻',
  負: '负',
  擔: '担',
  飲: '饮',
  購: '购',
  運: '运',
  費: '费',
  郵: '邮',
  滿: '满',
  額: '额',
  證: '证',
  認: '认',
  檢: '检',
  測: '测',
  體: '体',
  雙: '双',
  專: '专',
  廠: '厂',
  標: '标',
  識: '识',
  僅: '仅',
  與: '与',
  為: '为',
  實: '实',
  時: '时',
  個: '个',
  萬: '万',
  億: '亿',
  這: '这',
  裏: '里',
  對: '对',
  於: '于',
  來: '来',
  從: '从',
  過: '过',
  還: '还',
  沒: '没',
  點: '点',
  關: '关',
  聯: '联',
  網: '网',
  電: '电',
  話: '话',
  係: '系',
  統: '统',
  據: '据',
  條: '条',
  規: '规',
  則: '则',
  項: '项',
  數: '数',
  計: '计',
  總: '总',
  純: '纯',
  製: '制',
  裝: '装',
  淨: '净',
  處: '处',
  產: '产',
  業: '业',
  風: '风',
  鮮: '鲜',
  葉: '叶',
  紅: '红',
  綠: '绿',
  烏: '乌',
  藍: '蓝',
  乾: '干',
  醃: '腌',
  現: '现',
  極: '极',
  勁: '劲',
  優: '优',
  禮: '礼',
  價: '价',
  錢: '钱',
  銀: '银',
  幣: '币',
  強: '强',
  調: '调',
  腸: '肠',
  歲: '岁',
  齡: '龄',
  兒: '儿',
  護: '护',
  腦: '脑',
  腎: '肾',
  氣: '气',
  壓: '压',
  隱: '隐',
  權: '权',
  責: '责',
  聲: '声',
  稱: '称',
  號: '号',
  碼: '码',
  掃: '扫',
  錄: '录',
  報: '报',
  錯: '错',
  誤: '误',
  導: '导',
  遺: '遗',
  補: '补',
  齊: '齐',
  備: '备',
  註: '注',
  釋: '释',
  轉: '转',
  譯: '译',
  語: '语',
  詞: '词',
  庫: '库',
  選: '选',
  擇: '择',
  確: '确',
  貨: '货',
  發: '发',
  換: '换',
  賠: '赔',
  衝: '冲',
  買: '买',
  賣: '卖',
  單: '单',
  訂: '订',
  戶: '户',
  務: '务',
  館: '馆',
  國: '国',
  東: '东',
  華: '华',
  灣: '湾',
  區: '区',
  內: '内',
  際: '际',
  準: '准',
  營: '营',
  複: '复',
  驗: '验',
  審: '审',
  攔: '拦',
  險: '险',
  範: '范',
  圍: '围',
  圖: '图',
  紙: '纸',
  說: '说',
  檔: '档',
  樣: '样',
  匯: '汇',
  結: '结',
  構: '构',
  設: '设',
  動: '动',
  態: '态',
  顯: '显',
  鍵: '键',
  盤: '盘',
  擊: '击',
  鎖: '锁',
  閉: '闭',
  刪: '删',
  簡: '简',
  頭: '头',
  劑: '剂',
  兩: '两',
};

const FULLWIDTH_OFFSET = 0xfee0;

export function normalizeForMatching(input: string): string {
  if (!input) return '';
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 0xff01 && code <= 0xff5e) {
      out += String.fromCharCode(code - FULLWIDTH_OFFSET);
      continue;
    }
    if (code === 0x3000) {
      out += ' ';
      continue;
    }
    const ch = input[i];
    out += TC_TO_SC_CHAR_MAP[ch] ?? ch;
  }
  return out
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCompact(input: string): string {
  return normalizeForMatching(input).replace(/[\s\-_·•]/g, '');
}

/**
 * High-precision decimal scaling to avoid IEEE-754 boundary errors (e.g., 0.3 + 1.2 vs 1.5, 0.25 + 0.50 vs 0.75).
 */
export const DECIMAL_SCALE = 1_000_000;

export function toScaledInt(value: number): number {
  return Math.round(value * DECIMAL_SCALE);
}

export function isLteDecimal(actual: number, threshold: number): boolean {
  return toScaledInt(actual) <= toScaledInt(threshold);
}

export function isGteDecimal(actual: number, threshold: number): boolean {
  return toScaledInt(actual) >= toScaledInt(threshold);
}

export function isGtDecimal(actual: number, threshold: number): boolean {
  return toScaledInt(actual) > toScaledInt(threshold);
}

export function isLtDecimal(actual: number, threshold: number): boolean {
  return toScaledInt(actual) < toScaledInt(threshold);
}

/**
 * Strictly parses an optional numeric value.
 * NEVER converts null, undefined, "", NaN, placeholders, or negative numbers into 0!
 */
export function parseStrictOptionalNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (
      !trimmed ||
      trimmed === '-' ||
      trimmed === '—' ||
      trimmed.toLowerCase() === 'null' ||
      trimmed.toLowerCase() === 'undefined' ||
      trimmed.toLowerCase() === 'nan' ||
      trimmed.toLowerCase() === 'n/a' ||
      trimmed.includes('待核') ||
      trimmed.includes('待补') ||
      trimmed.includes('待補') ||
      trimmed.includes('未标') ||
      trimmed.includes('未標') ||
      trimmed.includes('缺失') ||
      trimmed.includes('推算') ||
      trimmed.includes('推测') ||
      trimmed.includes('推定')
    ) {
      return null;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return num;
  }
  return null;
}

export interface ResolvedNumericEvidence {
  status: 'VALID' | 'MISSING' | 'UNRELIABLE' | 'ANOMALY';
  /** Raw unrounded value normalized to target unit & per-100g/mL basis */
  valuePer100: number | null;
  unit: 'g' | 'mg' | 'kcal' | 'kJ' | 'ppm';
  reason?: string;
  sourceRef?: string;
  demoOnly: boolean;
}

export function resolveEvidenceForRule(
  evidence: EvidenceValue | undefined,
  expectedLiquid: boolean,
  targetUnit: 'g' | 'mg' | 'kcal' | 'kJ' | 'ppm',
  options: { preserveOriginalEnergyUnit?: boolean; isConcentrateMissingRatio?: boolean } = {},
): ResolvedNumericEvidence {
  const demoOnly = evidence?.sourceType === 'DEMO';

  if (!evidence) {
    return {
      status: 'MISSING',
      valuePer100: null,
      unit: targetUnit,
      reason: '未提供对应营养数值资料（缺失数值不得视为 0）',
      demoOnly: false,
    };
  }

  // D11: Concentrate missing required reconstitution ratio
  if (options.isConcentrateMissingRatio) {
    return {
      status: 'UNRELIABLE',
      valuePer100: null,
      unit: evidence.unit,
      reason: '浓缩产品缺少规定冲调比例及适用状态说明，无法直接按即饮每100mL核验',
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  // D10: Conflicting records for same SKU
  if (evidence.hasConflictingRecords) {
    return {
      status: 'UNRELIABLE',
      valuePer100: null,
      unit: evidence.unit,
      reason: '同一 SKU 存在两份相互矛盾的营养资料记录，需先核清证据冲突',
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  // D09: Cross-flavor substitute
  if (evidence.crossFlavorSubstitute) {
    return {
      status: 'UNRELIABLE',
      valuePer100: null,
      unit: evidence.unit,
      reason: '当前数值引自同系列其他口味资料，不能替代本 SKU 实测数值',
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  // TF12 & R14 Anti-Estimation Rule: Estimated by ratio (e.g. totalFat * 8%) or inferred from ingredients
  if (
    evidence.sourceType === 'ESTIMATED' ||
    evidence.estimatedByRatio ||
    evidence.inferredFromIngredients
  ) {
    return {
      status: 'UNRELIABLE',
      valuePer100: null,
      unit: evidence.unit,
      reason:
        evidence.estimationFormulaNote ??
        '该数值为未经本 SKU 实测证据支持的推算值（如总脂肪×8%或配料油脂比例推算），禁止当作实测事实定案，须补充实物标签或检测报告',
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  // D08: Unverified third-party or unknown source
  if (
    !evidence.verified ||
    evidence.sourceType === 'THIRD_PARTY' ||
    evidence.sourceType === 'UNKNOWN'
  ) {
    return {
      status: 'UNRELIABLE',
      valuePer100: null,
      unit: evidence.unit,
      reason:
        evidence.sourceType === 'THIRD_PARTY'
          ? '数据来源为第三方数据库，未经本 SKU 实物标签或实验室报告核实，暂作待补证处理'
          : '数据来源未明或尚未核实（待补充原始标签或检测报告）',
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  // D06 / D07: Missing, NaN, or negative anomaly
  if (evidence.value === null || evidence.value === undefined || !Number.isFinite(evidence.value)) {
    return {
      status: 'MISSING',
      valuePer100: null,
      unit: targetUnit,
      reason: '数值缺失或非有效数字（不得当作 0）',
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }
  if (evidence.value < 0) {
    return {
      status: 'ANOMALY',
      valuePer100: null,
      unit: targetUnit,
      reason: `检测到异常负值（${evidence.value}），请核查原始标签录入`,
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  // D04: Basis mismatch (cannot equate 100g with 100ml without density/conversion data)
  const expectedBasis = expectedLiquid ? '100ml' : '100g';
  const expectedServingUnit = expectedLiquid ? 'ml' : 'g';

  let per100Value: number;
  if (evidence.basis === 'serving') {
    // D03 / D05: Missing or <= 0 serving size
    if (
      evidence.servingSize === undefined ||
      evidence.servingSize === null ||
      !Number.isFinite(evidence.servingSize) ||
      evidence.servingSize <= 0
    ) {
      return {
        status: 'ANOMALY',
        valuePer100: null,
        unit: evidence.unit,
        reason: '按每份标示但缺少有效的每份分量（或每份大小为 0），无法换算至每 100g/100mL',
        sourceRef: evidence.sourceRef,
        demoOnly,
      };
    }
    if (evidence.servingUnit && evidence.servingUnit !== expectedServingUnit) {
      return {
        status: 'UNRELIABLE',
        valuePer100: null,
        unit: evidence.unit,
        reason: `每份单位（${evidence.servingUnit}）与商品形态基准（${expectedBasis}）不一致且缺少密度换算依据`,
        sourceRef: evidence.sourceRef,
        demoOnly,
      };
    }
    // Exact unrounded scaling (D01, D02, D12)
    per100Value = (evidence.value * 100) / evidence.servingSize;
  } else {
    if (evidence.basis !== expectedBasis) {
      return {
        status: 'UNRELIABLE',
        valuePer100: null,
        unit: evidence.unit,
        reason: `营养表基准为每 ${evidence.basis}，但需按每 ${expectedBasis} 核验且缺少换算依据（不得直接将克等同于毫升）`,
        sourceRef: evidence.sourceRef,
        demoOnly,
      };
    }
    per100Value = evidence.value;
  }

  // Unit conversion (strictly preserving energy units when preserveOriginalEnergyUnit is set per R13!)
  if (options.preserveOriginalEnergyUnit && (evidence.unit === 'kcal' || evidence.unit === 'kJ')) {
    return {
      status: 'VALID',
      valuePer100: per100Value,
      unit: evidence.unit,
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  if (evidence.unit === targetUnit) {
    return {
      status: 'VALID',
      valuePer100: per100Value,
      unit: targetUnit,
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  if (evidence.unit === 'g' && targetUnit === 'mg') {
    return {
      status: 'VALID',
      valuePer100: per100Value * 1000,
      unit: 'mg',
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  if (evidence.unit === 'mg' && targetUnit === 'g') {
    return {
      status: 'VALID',
      valuePer100: per100Value / 1000,
      unit: 'g',
      sourceRef: evidence.sourceRef,
      demoOnly,
    };
  }

  return {
    status: 'ANOMALY',
    valuePer100: null,
    unit: targetUnit,
    reason: `单位不兼容：提供 ${evidence.unit}，规则要求 ${targetUnit}`,
    sourceRef: evidence.sourceRef,
    demoOnly,
  };
}

/**
 * Helper to derive EvidenceValue from Phase 1 NutritionFacts + Product metadata
 * without breaking existing stored products.
 */
export function buildEvidenceValueFromNutrition(
  nutrition: NutritionFacts,
  field:
    | 'energyKj'
    | 'protein'
    | 'totalFat'
    | 'saturatedFat'
    | 'transFat'
    | 'carbohydrates'
    | 'sugar'
    | 'sodium'
    | 'cholesterolMg'
    | 'dietaryFiber'
    | 'calciumMg',
  meta: {
    sourceType: EvidenceValue['sourceType'];
    verified: boolean;
    sourceRef?: string;
    skuId?: string;
  },
): EvidenceValue {
  const rawValue = parseStrictOptionalNumber(nutrition[field]);
  const basis: EvidenceValue['basis'] =
    nutrition.servingBasisType === 'per_serving'
      ? 'serving'
      : nutrition.servingUnit === '100ml'
        ? '100ml'
        : '100g';

  let unit: EvidenceValue['unit'] = 'g';
  if (field === 'energyKj') unit = nutrition.energyUnit ?? 'kJ';
  else if (field === 'sodium') unit = nutrition.sodiumUnit ?? 'mg';
  else if (field === 'cholesterolMg' || field === 'calciumMg') unit = 'mg';

  return {
    value: rawValue,
    unit,
    basis,
    servingSize: nutrition.servingSizeAmount ?? undefined,
    servingUnit:
      nutrition.servingSizeUnit ?? (nutrition.servingUnit === '100ml' ? 'ml' : 'g'),
    sourceType: meta.sourceType,
    sourceRef: meta.sourceRef,
    verified: meta.verified,
    skuId: meta.skuId,
  };
}
