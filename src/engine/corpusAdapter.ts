import type {
  BrandProfile,
  CorpusClassification,
  EvidenceGuardFlag,
  PostTranslationCheckResult,
  Product,
  UpstreamCorpusEntry,
} from '../types/domain';
import { evaluateProductComplianceV15 } from './complianceRulesEngine';
import { normalizeForMatching } from './textAndUnitNormalizer';

/**
 * Exact 55-entry T / V / X review classification from Phase 1.5 Spec Section 6.2–6.9:
 * - T (16): Expression template (wording/tone reusable when consistent with real facts)
 * - V (14): Evidence-bound variable template (must bind verified fields)
 * - X (25): Rewrite required (original translation introduces unverified facts or semantic drift; forbidden verbatim)
 */
export const OVERTURE_CORPUS_REVIEW_MAP: Record<
  string,
  {
    classification: CorpusClassification;
    reviewNote: string;
    safeTemplate?: UpstreamCorpusEntry['safeTemplate'];
  }
> = {
  // A class (11)
  A01: {
    classification: 'X',
    reviewNote: '新增1.8g糖含量；英文 lightly sweetened 与法定低糖没有必然对应关系',
    safeTemplate: {
      type: 'evidence_bound',
      templateZhHK: '每100毫升含糖{{sugar}}克',
      templateEn: '{{sugar}} g of sugars per 100 mL',
      requiredFields: ['nutrition.sugar'],
      fallback: 'REMOVE_UNSUPPORTED_CLAIM',
    },
  },
  A02: {
    classification: 'X',
    reviewNote: '新增HK$180免运门槛及人气热卖事实',
    safeTemplate: {
      type: 'remove_or_rewrite',
      templateZhHK: '限時優惠（詳見店鋪運費及條款）',
      templateEn: 'Limited-time offer (see delivery terms)',
      requiredFields: ['promoPolicy'],
      fallback: 'REMOVE_UNSUPPORTED_CLAIM',
    },
  },
  A03: {
    classification: 'X',
    reviewNote: '自行保留天然原料、Nothing hidden 等未经证明的承诺',
  },
  A04: {
    classification: 'T',
    reviewNote: '可保留清爽、餐后饮用等表达方向，避免暗示减肥功效',
  },
  A05: {
    classification: 'X',
    reviewNote: '无依据新增“富含儿茶素”',
  },
  A06: {
    classification: 'X',
    reviewNote: '无依据新增果汁来源；cane sugar 与蔗糖的表达范围需统一',
  },
  A07: {
    classification: 'X',
    reviewNote: '新增每份150千卡',
    safeTemplate: {
      type: 'evidence_bound',
      templateZhHK: '每100毫升能量{{energy}}千焦',
      templateEn: '{{energy}} kJ energy per 100 mL',
      requiredFields: ['nutrition.energyKj'],
      fallback: 'REMOVE_UNSUPPORTED_CLAIM',
    },
  },
  A08: {
    classification: 'V',
    reviewNote: '少于5克必须绑定真实糖含量；5克整不能写少于5克',
    safeTemplate: {
      type: 'evidence_bound',
      templateZhHK: '每100毫升含糖{{sugar}}克',
      templateEn: '{{sugar}} g of sugars per 100 mL',
      requiredFields: ['nutrition.sugar'],
      fallback: 'REMOVE_UNSUPPORTED_CLAIM',
    },
  },
  A09: {
    classification: 'V',
    reviewNote: '120mg钙必须由该SKU证据提供，不能由高钙关键词反推',
    safeTemplate: {
      type: 'evidence_bound',
      templateZhHK: '每100毫升含鈣{{calcium}}毫克',
      templateEn: '{{calcium}} mg calcium per 100 mL',
      requiredFields: ['nutrition.calciumMg'],
      fallback: 'REMOVE_UNSUPPORTED_CLAIM',
    },
  },
  A10: {
    classification: 'X',
    reviewNote: '将0卡糖转成整瓶饮料低于4千卡，改变了描述对象',
  },
  A11: {
    classification: 'X',
    reviewNote: '新增反式脂肪0克、饱和脂肪4.8克，不得预填',
    safeTemplate: {
      type: 'evidence_bound',
      templateZhHK: '每100克反式脂肪{{transFat}}克、飽和脂肪{{saturatedFat}}克（請參閱營養標籤）',
      templateEn: '{{transFat}} g trans fat and {{saturatedFat}} g saturated fat per 100 g (see nutrition label)',
      requiredFields: ['nutrition.transFat', 'nutrition.saturatedFat'],
      fallback: 'REMOVE_UNSUPPORTED_CLAIM',
    },
  },
  // B class (9)
  B09: { classification: 'T', reviewNote: '客服用语可复用，实际客服渠道须存在' },
  B10: {
    classification: 'V',
    reviewNote: '24小时发货依赖配送政策',
    safeTemplate: {
      type: 'evidence_bound',
      templateZhHK: '確認訂單後{{dispatchHours}}小時內安排寄出',
      templateEn: 'Dispatched within {{dispatchHours}} hours of order confirmation',
      requiredFields: ['dispatchHours'],
      fallback: 'NEEDS_MERCHANT_INPUT',
    },
  },
  B11: { classification: 'V', reviewNote: '二维码、限时优惠需要真实功能及活动' },
  B12: { classification: 'X', reviewNote: '七天退换及开封例外必须来自商户政策' },
  B13: { classification: 'V', reviewNote: '假一赔十需要真实承诺及条款' },
  B14: { classification: 'V', reviewNote: '数量有限必须有库存依据' },
  B15: {
    classification: 'V',
    reviewNote: '免运费必须检查地区、金额及适用范围',
    safeTemplate: {
      type: 'evidence_bound',
      templateZhHK: '買滿 HK${{shippingThreshold}} 享本地免運費（詳見配送範圍）',
      templateEn: 'Free local delivery on orders of HK${{shippingThreshold}} or more (see delivery terms)',
      requiredFields: ['shippingThreshold'],
      fallback: 'NEEDS_MERCHANT_INPUT',
    },
  },
  B16: { classification: 'T', reviewNote: '保留邀请真实反馈，删除编辑备注及五星返现内容' },
  B17: { classification: 'X', reviewNote: '运费险不能直接改成商户承担退货运费' },
  // C class (6)
  C16: { classification: 'T', reviewNote: '可复用港式口语风格' },
  C17: { classification: 'T', reviewNote: '可复用语气，不得生成真实奖项或排名' },
  C18: { classification: 'T', reviewNote: '可复用邀请尝试的表达，避免伪造第三方推荐' },
  C19: { classification: 'X', reviewNote: '“续命水”改成提神之选仍可能引入功效承诺' },
  C20: { classification: 'T', reviewNote: '可复用店铺宣传语气' },
  C21: { classification: 'T', reviewNote: '修复普通直译中的“太好了喝”错字' },
  // D class (11)
  D21: { classification: 'T', reviewNote: '少甜、走冰可保留，仅在可定制场景使用' },
  D22: { classification: 'V', reviewNote: '芝士、奶类、燕麦及其致敏物必须依据配方' },
  D23: { classification: 'V', reviewNote: '自由搭配配料须有对应功能' },
  D24: { classification: 'X', reviewNote: '新增准时送达及恶劣天气仍配送的承诺' },
  D25: { classification: 'T', reviewNote: '门市自取可复用，需存在自取服务' },
  D26: { classification: 'T', reviewNote: '券后价转折实价时保留用券条件' },
  D27: { classification: 'X', reviewNote: '英文Delivery与中文寄出含义不同，统一为dispatch' },
  D28: { classification: 'V', reviewNote: '到货通知登记须有实际通知功能' },
  D29: { classification: 'X', reviewNote: '厚乳不必然等于鲜奶，不得擅自生成特浓鲜奶' },
  D30: { classification: 'V', reviewNote: '凤凰单丛及相关茶叶品种、来源需产品依据' },
  D31: { classification: 'T', reviewNote: '椰香拿铁可作为命名候选，不得自行增加椰浆比例' },
  // E class (5)
  E29: { classification: 'T', reviewNote: '原文明确500g时可转为500克' },
  E30: { classification: 'X', reviewNote: '二两不能脱离原计量体系直接转成100克' },
  E31: { classification: 'X', reviewNote: '￥39.9不能直接替换为HK$39.9' },
  E32: { classification: 'X', reviewNote: '不得擅自确定港币；满99为≥99，over 99为＞99' },
  E33: { classification: 'T', reviewNote: '原文明确500g，可以保留该公制数值' },
  // F class (4)
  F33: { classification: 'X', reviewNote: '植脂末不必然含乳，不得自动添加奶类声明' },
  F34: { classification: 'T', reviewNote: '营养资料标题及每100毫升用语可复用，基准需一致' },
  F35: { classification: 'T', reviewNote: '仅作为补录提示，不允许用默认值填满1+7' },
  F36: { classification: 'X', reviewNote: '“可能含有坚果”不能改成“厂房同时处理坚果”' },
  // G class (5)
  G37: { classification: 'V', reviewNote: '节庆、限时、独家优惠需要真实活动依据' },
  G38: { classification: 'X', reviewNote: '亚洲制造或产地不能根据国货宣传语推断' },
  G39: { classification: 'X', reviewNote: '新增季节限定、最后补货等库存事实' },
  G40: { classification: 'X', reviewNote: '回购率99%不能改成未经证明的回头客不断' },
  G41: { classification: 'V', reviewNote: '联名、限定及活动期限须有证据' },
  // H class (4)
  H51: { classification: 'X', reviewNote: '无脂门槛≤0.5g，不能自动写成实际含量＜0.5g' },
  H52: { classification: 'X', reviewNote: '禁止新增14.2g膳食纤维数值' },
  H53: { classification: 'X', reviewNote: '禁止新增GI 48、SGS人体检测或认证' },
  H54: { classification: 'X', reviewNote: '禁止新增7mg钠；不添加盐与无钠需要分别验证' },
};

/**
 * Pure RFC 4180 CSV parser (handles quotes, commas inside quotes, escaped quotes).
 */
export function parseCsvRows(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  return rows;
}

/**
 * Evidence-Bound Template Renderer (Section 7.1).
 * When ANY required variable is missing/null/empty, NEVER outputs placeholders, defaults,
 * or sample numbers — returns null with explicit missingFields!
 */
export function renderEvidenceBoundTemplate(
  template: {
    templateZhHK: string;
    templateEn: string;
    requiredFields: string[];
  },
  bindings: Record<string, string | number | null | undefined>,
): {
  ok: boolean;
  zhHK: string | null;
  en: string | null;
  missingFields: string[];
} {
  const missingFields: string[] = [];
  for (const field of template.requiredFields) {
    const shortKey = field.includes('.') ? field.split('.').pop()! : field;
    const val = bindings[field] ?? bindings[shortKey];
    if (val === null || val === undefined || String(val).trim() === '') {
      missingFields.push(field);
    }
  }

  if (missingFields.length > 0) {
    return { ok: false, zhHK: null, en: null, missingFields };
  }

  const replaceVars = (str: string) =>
    str.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
      const val = bindings[key] ?? bindings[`nutrition.${key}`];
      return val !== null && val !== undefined ? String(val) : '';
    });

  return {
    ok: true,
    zhHK: replaceVars(template.templateZhHK),
    en: replaceVars(template.templateEn),
    missingFields: [],
  };
}

export interface SecondPassCheckContext {
  targetType?: 'brand' | 'product' | 'storefront_microcopy' | 'generic_template';
  mainlandOriginal?: string;
  product?: Product;
  brand?: BrandProfile;
  hasShippingPolicy?: boolean;
  hasDispatchPolicy?: boolean;
  hasReturnPolicy?: boolean;
  hasSalesEvidence?: boolean;
  hasOriginProof?: boolean;
  hasCertificationProof?: boolean;
  hasDairyProof?: boolean;
  hasFactoryCrossContactProof?: boolean;
}

/**
 * Mandatory Post-Translation Second-Pass Fact & Compliance Consistency Checker (Section 7.2 + M03–M09).
 * Audits BOTH Traditional Chinese and English drafts against original copy & verified structured facts.
 */
export function runPostTranslationSecondCheck(
  localizedTc: string,
  localizedEn: string,
  ctx: SecondPassCheckContext = {},
): PostTranslationCheckResult {
  const flags: EvidenceGuardFlag[] = [];
  const seen = new Set<string>();
  const combined = `${localizedTc}\n${localizedEn}`;
  const normOrig = normalizeForMatching(ctx.mainlandOriginal ?? '');
  const normTc = normalizeForMatching(localizedTc);
  const normEn = normalizeForMatching(localizedEn);
  const normBoth = `${normTc}\n${normEn}`;

  const pushFlag = (flag: EvidenceGuardFlag) => {
    const key = `${flag.kind}::${flag.matchedText.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    flags.push(flag);
  };

  // 1. M04: Currency drift — RMB ￥/¥ directly replaced by HK$ with identical numeric price!
  const rmbMatch = (ctx.mainlandOriginal ?? '').match(/[￥¥]\s*(\d+(?:\.\d+)?)/);
  const hkdMatch = combined.match(/hk\$\s*(\d+(?:\.\d+)?)/i);
  if (rmbMatch && hkdMatch && Number(rmbMatch[1]) === Number(hkdMatch[1])) {
    pushFlag({
      kind: 'currency_or_unit_drift',
      severity: 'BLOCK',
      matchedText: `${rmbMatch[0]} → ${hkdMatch[0]}`,
      reason: '禁止将人民币标价原数字直接换算为港币（须由商户核定真实香港售价）',
    });
  } else if (!normOrig.includes('hk$') && /hk\$\s*\d+/i.test(combined) && ctx.targetType !== 'brand') {
    const allowShippingThreshold =
      ctx.hasShippingPolicy &&
      ctx.brand &&
      combined.includes(`HK$${ctx.brand.freeShippingThresholdHkd}`);
    if (!allowShippingThreshold) {
      pushFlag({
        kind: 'unverified_shipping_or_price',
        severity: 'BLOCK',
        matchedText: hkdMatch?.[0] ?? 'HK$',
        reason: '译文新增未经商品或商户政策确认的港币金额条件',
      });
    }
  }

  // Unit drift: 二两 directly converted to 100g without metric basis in original
  if (normOrig.includes('二两') && !/\b100\s*g\b|100克/.test(normOrig) && /\b100\s*g\b|100克/.test(normBoth)) {
    pushFlag({
      kind: 'currency_or_unit_drift',
      severity: 'BLOCK',
      matchedText: '二两 → 100g',
      reason: '「二两」不能脱离原计量体系（内地市制与香港司马斤不同）直接自动折算为 100g',
    });
  }

  // 2. M05: Boundary operator drift — 满X (>= X) translated as "over X" (> X)!
  const manMatch = (ctx.mainlandOriginal ?? '').match(/[满滿]\s*(\d+(?:\.\d+)?)/);
  const overMatch = localizedEn.match(/\bover\s+(?:hk\$|hkd|\$)?\s*(\d+(?:\.\d+)?)/i);
  if (manMatch && overMatch && Number(manMatch[1]) === Number(overMatch[1])) {
    pushFlag({
      kind: 'boundary_operator_drift',
      severity: 'BLOCK',
      matchedText: `满${manMatch[1]} → ${overMatch[0]}`,
      reason: '中文「满 X」含义为 ≥ X，英文「over X」含义为 > X，边界条件不一致，须改为 "X or more" / "at least X"',
    });
  }

  // 3. M06: Unverified shipping, fulfillment SLA, or return policy promises
  const shippingPatterns: Array<{ re: RegExp; check: () => boolean; reason: string }> = [
    {
      re: /(?:买满|满|orders?\s+over|orders?\s+of)\s*(?:hk\$|hkd|\$)?\s*\d+(?:\.\d+)?[^，。·\n]{0,12}(?:免运费|free(?:\s+local)?\s+delivery)/gi,
      check: () => Boolean(ctx.hasShippingPolicy),
      reason: '缺少商户确认的运费政策时，禁止自动生成满额免运费承诺（如满 HK$180 免运）',
    },
    {
      re: /退换运费由本店承担|cover\s+return\s+shipping/gi,
      check: () => Boolean(ctx.hasReturnPolicy),
      reason: '「运费险」不可自动改写为「退换运费由本店承担」，须商户核实真实退换政策',
    },
    {
      re: /7\s*(?:日内|天内)(?:可)?退换|7-day\s+return\s+policy/gi,
      check: () => Boolean(ctx.hasReturnPolicy),
      reason: '七天退换及开封例外必须来自商户真实政策，不可自动补写',
    },
    {
      re: /24\s*(?:小时|h|hours?)内?(?:安排)?(?:寄出|发货|配送)|dispatched\s+within\s+24\s*h/gi,
      check: () => Boolean(ctx.hasDispatchPolicy),
      reason: '包含 24 小时发货/配送时效承诺，须由商户配送政策提供依据',
    },
  ];
  for (const sp of shippingPatterns) {
    sp.re.lastIndex = 0;
    const hit = sp.re.exec(normBoth);
    if (hit && !sp.check()) {
      pushFlag({
        kind: 'unverified_shipping_or_price',
        severity: 'BLOCK',
        matchedText: hit[0],
        reason: sp.reason,
      });
    }
  }

  // 4. M09: Dispatch vs Guaranteed Delivery drift
  const origHasDispatch = /发货|寄出|拍下即发/.test(normOrig);
  const enPromisesDelivery = /\b(?:guaranteed\s+delivery|delivery\s+as\s+usual|reliable\s+courier\s+delivery\s+whatever\s+the\s+weather)\b/i.test(
    localizedEn,
  );
  const zhPromisesDelivery = /保证送达|準時送上|准时送上|风雨无阻送达/.test(normTc);
  if ((origHasDispatch && (enPromisesDelivery || zhPromisesDelivery)) || zhPromisesDelivery) {
    pushFlag({
      kind: 'delivery_promise_drift',
      severity: 'BLOCK',
      matchedText: zhPromisesDelivery ? '保证送达/准时送上' : 'Delivery (vs dispatch)',
      reason: '「发货/寄出」与「保证送达 / Delivery」履约承诺不同，英文应统一为 dispatch，不得擅自升级为送达保证',
    });
  }

  // 5. M07: Unverified certification / lab / GI claims
  const certRe =
    /\b(sgs|iso\s*\d*|haccp|gmp|fda|sgs-tested)\b|人体检测|临床测试|第三方检测|有机认证|低gi认证|假一赔十|正品保证|authenticity\s+guaranteed/gi;
  certRe.lastIndex = 0;
  let certHit = certRe.exec(normBoth);
  while (certHit !== null) {
    if (!ctx.hasCertificationProof && !ctx.product?.evidenceMeta?.hasCertificationProof) {
      pushFlag({
        kind: 'unverified_certification',
        severity: 'BLOCK',
        matchedText: certHit[0],
        reason: `未找到对应检测报告或认证凭证，禁止自动生成「${certHit[0]}」认证/担保表述`,
      });
    }
    certHit = certRe.exec(normBoth);
  }

  // 6. M03: Unverified sales rankings / customer favorite / origin / ratio fabrications (also Demo 3 Uji Matcha!)
  const salesRe =
    /热卖冠军|人气热卖之选|人气之选|顾客至爱|回头客不断|销量第一|销量冠军|bestseller|customer\s+favourite|loved\s+by\s+returning\s+customers|proudly\s+crafted\s+in\s+asia|日本京都直送|100%\s*宇治抹茶/gi;
  salesRe.lastIndex = 0;
  let salesHit = salesRe.exec(normBoth);
  while (salesHit !== null) {
    const text = salesHit[0];
    const isOriginOrRatio = /京都直送|100%\s*宇治|crafted\s+in\s+asia/i.test(text);
    const allowed = isOriginOrRatio
      ? Boolean(ctx.hasOriginProof || ctx.product?.evidenceMeta?.hasOriginProof)
      : Boolean(ctx.hasSalesEvidence || ctx.product?.superlativeEvidenceNote);
    if (!allowed) {
      pushFlag({
        kind: 'unverified_origin_or_sales',
        severity: 'BLOCK',
        matchedText: text,
        reason: isOriginOrRatio
          ? `缺少产地或原料比例凭证，禁止擅自新增「${text}」`
          : `缺少真实销量或评价数据证据，禁止替换为「${text}」（无证据时请直接删除排名宣称）`,
      });
    }
    salesHit = salesRe.exec(normBoth);
  }

  // 7. M08: Unverified ingredient upgrades (厚乳 -> 鲜奶, 植脂末 -> 含奶类, 儿茶素, 果汁来源)
  if (normOrig.includes('厚乳') && (normTc.includes('鲜奶') || /\bfresh\s+milk\b/i.test(localizedEn))) {
    if (!ctx.hasDairyProof) {
      pushFlag({
        kind: 'unverified_ingredient_claim',
        severity: 'NEEDS_INFO',
        matchedText: '厚乳 → 鲜奶',
        reason: '「厚乳」不必然等于鲜奶，须核实实际配方后方可决定命名，不得擅自改写为特浓鲜奶',
      });
    }
  }
  if (normOrig.includes('植脂末') && (normTc.includes('含奶') || /\bcontains\s+milk\b/i.test(localizedEn))) {
    if (!ctx.hasDairyProof) {
      pushFlag({
        kind: 'unverified_ingredient_claim',
        severity: 'NEEDS_INFO',
        matchedText: '植脂末 → 含奶类',
        reason: '植脂末属复合配料且不必然含乳，不得在无配方依据时自动补写含奶类声明',
      });
    }
  }
  if ((normTc.includes('儿茶素') || /\bcatechins?\b/i.test(localizedEn)) && !normOrig.includes('儿茶素')) {
    pushFlag({
      kind: 'unverified_ingredient_claim',
      severity: 'BLOCK',
      matchedText: '富含儿茶素',
      reason: '译文无依据新增功能性成分「儿茶素」',
    });
  }

  // 8. AL17: Cross-contamination fabrication ("可能含坚果" -> "厂房亦处理坚果")
  if (
    normOrig.includes('可能含') &&
    (normTc.includes('厂房亦处理') || /\bfactory\s+where\b/i.test(localizedEn)) &&
    !ctx.hasFactoryCrossContactProof &&
    !ctx.product?.evidenceMeta?.hasFactoryCrossContactEvidence
  ) {
    pushFlag({
      kind: 'cross_contamination_fabrication',
      severity: 'BLOCK',
      matchedText: '可能含 → 厂房亦处理',
      reason: '仅有「可能含有」提示且厂房情况未知时，禁止擅自改写为「厂房亦处理」等具体生产事实',
    });
  }

  // 9. Numeric value invention & claim upgrades (<=0.5g written as <0.5g, or unbacked numbers like 1.8g, 150kcal, 14.2g, 4.8g, 7mg, GI 48)
  const numericRegexes = [
    /(?:每\s*100\s*(?:毫升|克|ml|g)|per\s*100\s*(?:ml|g)|每份|per\s*serving)[^，。·,;()（）]{0,20}?(?:\d+(?:\.\d+)?)\s*(?:克|毫克|千卡|千焦|g|mg|kcal|kj)/gi,
    /(?:含糖|糖|脂肪|饱和脂肪|反式脂肪|纤维|钙|钠|能量|sugar|fat|fibre|fiber|calcium|sodium|kcal)\s*(?:少于|不少于|低于|约|less than|no less than|around)?\s*\d+(?:\.\d+)?\s*(?:克|毫克|千卡|千焦|g|mg|kcal|kj)/gi,
    /\b(?:gi\s*值?\s*\d+|gi\s*\d+)\b/gi,
  ];

  for (const re of numericRegexes) {
    re.lastIndex = 0;
    let m = re.exec(normBoth);
    while (m !== null) {
      const matched = m[0].trim();
      // Extract the nutrient quantity (last numeric value before unit), NOT the "100" from "每100ml" / "per 100g"
      const withoutBasis = matched
        .replace(/(?:每\s*100\s*(?:毫升|克|ml|g)|per\s*100\s*(?:ml|g))/gi, ' ')
        .trim();
      const numMatch = withoutBasis.match(/(\d+(?:\.\d+)?)/);
      const val = numMatch ? Number(numMatch[1]) : null;
      let backed = false;

      if (ctx.product && val !== null) {
        const isStrictLess = /少于|低于|less\s+than|</i.test(matched);
        if ((matched.includes('糖') || matched.includes('sugar')) && ctx.product.nutrition.sugar !== null) {
          backed = isStrictLess
            ? ctx.product.nutrition.sugar < val
            : Math.abs(ctx.product.nutrition.sugar - val) < 0.001;
        } else if ((matched.includes('脂肪') || matched.includes('fat')) && ctx.product.nutrition.totalFat !== null) {
          backed = isStrictLess
            ? ctx.product.nutrition.totalFat < val
            : Math.abs(ctx.product.nutrition.totalFat - val) < 0.001;
        } else if ((matched.includes('钠') || matched.includes('sodium')) && ctx.product.nutrition.sodium !== null) {
          backed = Math.abs(ctx.product.nutrition.sodium - val) < 0.001;
        } else if ((matched.includes('能量') || matched.includes('kj') || matched.includes('kcal')) && ctx.product.nutrition.energyKj !== null) {
          backed = Math.abs(ctx.product.nutrition.energyKj - val) < 0.001;
        } else if ((matched.includes('纤维') || matched.includes('fib')) && ctx.product.nutrition.dietaryFiber !== undefined && ctx.product.nutrition.dietaryFiber !== null) {
          backed = Math.abs(ctx.product.nutrition.dietaryFiber - val) < 0.001;
        }
      }

      if (!backed) {
        pushFlag({
          kind: 'unverified_numeric_claim',
          severity: 'BLOCK',
          matchedText: matched,
          reason: `译文含无对应商品实测依据的数值表述「${matched}」（或将 ≤ 阈值误写为严格 <），禁止自动生成`,
        });
      }
      m = re.exec(normBoth);
    }
  }

  // 10. Re-run Phase 1.5 rules on BOTH TC and EN drafts if a Product context is provided (Section 7.2)
  let recheckRuleResults: PostTranslationCheckResult['recheckRuleResults'] = [];
  if (ctx.product) {
    const tcEval = evaluateProductComplianceV15(ctx.product, { textOverride: localizedTc });
    const enEval = evaluateProductComplianceV15(ctx.product, { textOverride: localizedEn });
    const relevantIds = new Set(['R02', 'R03', 'R04', 'R05', 'R06-A', 'R06-B', 'R06-C', 'R08', 'R09', 'R13', 'R14', 'R15']);
    recheckRuleResults = [...tcEval.results, ...enEval.results].filter(
      (r) => relevantIds.has(r.ruleId) && (r.status === 'BLOCK' || r.status === 'NEEDS_INFO'),
    );

    for (const r of recheckRuleResults) {
      pushFlag({
        kind: 'claim_upgrade_or_policy_violation',
        severity: r.status === 'BLOCK' ? 'BLOCK' : 'NEEDS_INFO',
        matchedText: `${r.ruleId}: ${r.matchedText ?? r.ruleName ?? ''}`,
        reason: `二次规则复查未通过（${r.ruleId}）：${r.explanation}`,
      });
    }
  }

  const hasBlock = flags.some((f) => f.severity === 'BLOCK');
  const hasNeedsInfo = flags.some((f) => f.severity === 'NEEDS_INFO');

  return {
    status: hasBlock ? 'BLOCK' : hasNeedsInfo ? 'NEEDS_INFO' : 'PASS',
    conflict: hasBlock ? 'CONFIRMED' : hasNeedsInfo ? 'SUSPECTED' : 'NONE',
    autoApplyAllowed: flags.length === 0,
    flags,
    recheckRuleResults,
  };
}

/**
 * Parses Member A's verbatim 55-entry corpus CSV and overlays Phase 1.5 T/V/X review classifications
 * plus live Second-Pass Evidence Guard checks.
 */
export function parseOvertureCorpusCsv(
  csvText: string,
  commitSha: string,
  remotePath = 'research/corpus/港式轉譯語料庫_v1.csv',
): UpstreamCorpusEntry[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  const entries: UpstreamCorpusEntry[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const cols = rows[i];
    if (cols.length < 6) continue;
    const [
      id,
      category,
      mainlandOriginal,
      literalTranslation,
      localizedTc,
      localizedEn,
      rationaleNote = '',
      relatedRules = '',
      rawUpstreamType = '',
      rawVarTemplateTc = '',
      rawVarTemplateEn = '',
    ] = cols;

    if (!id || !mainlandOriginal) continue;

    const upstreamTemplateType: CorpusClassification | undefined =
      rawUpstreamType === 'T' || rawUpstreamType === 'V' || rawUpstreamType === 'X'
        ? rawUpstreamType
        : undefined;

    const review = OVERTURE_CORPUS_REVIEW_MAP[id] ?? {
      classification: 'X' as CorpusClassification,
      reviewNote: '尚未人工归类，默认禁止原样自动套用',
    };

    const guard = runPostTranslationSecondCheck(localizedTc, localizedEn, {
      targetType: 'generic_template',
      mainlandOriginal,
    });

    // Enforce X classification strictly blocks verbatim auto-apply even if regex didn't catch semantic nuance
    const effectiveGuard: PostTranslationCheckResult =
      review.classification === 'X' && guard.autoApplyAllowed
        ? {
            ...guard,
            status: 'BLOCK',
            conflict: 'SUSPECTED',
            autoApplyAllowed: false,
            flags: [
              ...guard.flags,
              {
                kind: 'claim_upgrade_or_policy_violation',
                severity: 'BLOCK',
                matchedText: id,
                reason: `Phase 1.5 人工复核归类为 X（重写）：${review.reviewNote}`,
              },
            ],
          }
        : review.classification === 'V' && guard.autoApplyAllowed
          ? {
              ...guard,
              status: 'NEEDS_INFO',
              conflict: 'NONE',
              autoApplyAllowed: false,
              flags: [
                ...guard.flags,
                {
                  kind: 'unverified_numeric_claim',
                  severity: 'NEEDS_INFO',
                  matchedText: id,
                  reason: `Phase 1.5 人工复核归类为 V（证据变量模板）：${review.reviewNote}`,
                },
              ],
            }
          : guard;

    entries.push({
      id,
      category,
      classification: review.classification,
      reviewNote: review.reviewNote,
      mainlandOriginal,
      literalTranslation,
      localizedTc,
      localizedEn,
      rationaleNote,
      relatedRules,
      verificationStatus: 'reviewed_classified_pending_final',
      sourceProvenance: {
        sourceId: 'overture_v15_reviewed',
        commitSha,
        remotePath,
      },
      upstreamTemplateType,
      upstreamVarTemplateTc: rawVarTemplateTc || undefined,
      upstreamVarTemplateEn: rawVarTemplateEn || undefined,
      safeTemplate: review.safeTemplate,
      evidenceGuard: effectiveGuard,
    });
  }

  return entries;
}
