import type {
  ComplianceRuleDefinition,
  DataSourceProvenance,
  NutritionFieldKey,
  RuleSourceId,
} from '../types/domain';

export interface OvertureRawRuleEngine {
  check_type: string;
  basis?: string;
  required_fields?: string[];
  claim_keywords?: string[];
  claim_keywords_high?: string[];
  claim_keywords_source?: string[];
  nutrient?: string;
  operator?: string;
  threshold_solid?: number;
  threshold_liquid?: number;
  threshold_low?: number;
  threshold_very_low?: number;
  threshold_free?: number;
  unit?: string;
  requires_extra_label?: string;
  allergen_groups?: Record<string, string[]>;
  sulphite_threshold_ppm?: number;
  banned_terms?: string[];
  severity?: string;
}

export interface OvertureRawRule {
  規則編號: string;
  規則名稱: string;
  適用商品: string;
  判斷條件: string;
  數值閾值及單位: string;
  風險等級: string;
  官方來源鏈接: string;
  原文依據: string;
  建議處理方式: string;
  例外情況: string;
  engine: OvertureRawRuleEngine;
}

export interface OvertureRawRuleFile {
  meta: {
    name: string;
    version: string;
    date: string;
    author: string;
    jurisdiction: string;
    scope: string;
    note: string;
  };
  rules: OvertureRawRule[];
}

export interface OvertureManifest {
  sourceRepo: string;
  branch: string;
  commitSha: string;
  commitDate: string;
  fetchedAt: string;
  upstreamVersion: string;
  verificationStatus: string;
  verificationNote: string;
}

export interface NormalizedRulePack {
  sourceId: RuleSourceId;
  provenance: DataSourceProvenance;
  rules: ComplianceRuleDefinition[];
  rawRuleCount: number;
}

const NUTRITION_LABEL_TO_KEY: Record<string, NutritionFieldKey> = {
  能量: 'energyKj',
  蛋白質: 'protein',
  總脂肪: 'totalFat',
  飽和脂肪: 'saturatedFat',
  反式脂肪: 'transFat',
  碳水化合物: 'carbohydrates',
  糖: 'sugar',
  鈉: 'sodium',
};

function extractUrls(rawLinks: string): string[] {
  const matches = rawLinks.match(/https?:\/\/[^\s；;，,）)]+/g);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Adapts Member A's verbatim Overture v1 JSON + Phase 1.5 reviewed revisions (R06 split, R07 3-stage rewrite,
 * R12 split, plus R13/R14/R15) while keeping raw provenance fully traceable.
 */
export function adaptOvertureRulePack(
  rawFile: OvertureRawRuleFile,
  manifest: OvertureManifest,
): NormalizedRulePack {
  const verificationLabel = 'Overture v1.3.1 + 附表8证据复核预检规则（非最终法律结论）';

  const adaptedRules: ComplianceRuleDefinition[] = rawFile.rules.map((raw) => {
    const id = raw.規則編號;
    const engine = raw.engine;
    const extractedUrls = extractUrls(raw.官方來源鏈接);
    const officialLinks =
      id === 'R14'
        ? Array.from(
            new Set([
              ...extractedUrls,
              'https://www.cfs.gov.hk/english/food_leg/food_leg_cl.html',
            ]),
          )
        : extractedUrls;

    const sourceIds: ComplianceRuleDefinition['sourceIds'] =
      id === 'R07'
        ? ['S01', 'S03', 'S04']
        : id === 'R08'
          ? ['S06', 'S07', 'S12']
          : id === 'R09'
            ? ['S06', 'S07']
            : id === 'R10'
              ? ['S06', 'S08']
              : id === 'R11'
                ? ['S01', 'S04']
                : id === 'R12'
                  ? ['S09', 'S10', 'S11']
                  : id === 'R14'
                    ? ['S01', 'S02', 'S13']
                    : ['S01', 'S02'];

    const base = {
      id,
      name:
        id === 'R07'
          ? '8类法定致敏物识别与标示核对（三段式：分离识别/来源/披露）'
          : id === 'R14'
            ? '「0反式脂肪」三重复合条件与三级判定核查（附表8第5项）'
            : raw.規則名稱,
      verificationStatus: 'reviewed_precheck_pending_legal' as const,
      verificationLabel,
      referenceNote: raw.原文依據,
      sourceIds,
      officialLinks,
      originalLegalExcerpt: raw.原文依據,
      exceptionNote: raw.例外情況,
      description:
        id === 'R07'
          ? '分三层核查：配料资料充分性 → 致敏物识别（排除燕麦奶/椰奶/coconut/豌豆蛋白/goat milk 等误判）与来源核实 → 现有标签披露检查。正常含奶或燕麦且已如实披露时返回 PASS。'
          : id === 'R14'
            ? '严格依据第132W章附表8第5项执行三重校验：①反式脂肪≤0.3g/100g(mL)；②饱和+反式≤1.5g/100g(固)或≤0.75g/100mL(液)；③合计供能占比≤10%。执行 FAIL / PENDING_EVIDENCE / PASS 三级判定，严禁以总脂肪×8%等未经该 SKU 实测支持的比例推算饱和脂肪定案。'
            : raw.判斷條件,
      sourceProvenance: {
        sourceId: 'overture_v15_reviewed',
        upstreamRuleId: id,
        upstreamVersion: `${rawFile.meta.version} (${manifest.commitSha.slice(0, 7)}) + 附表8证据复核修正`,
      },
    };

    if (engine.check_type === 'required_fields') {
      return {
        ...base,
        category: 'nutrition_completeness',
        severity: 'missing_fact',
        allowManualConfirmDismissal: false,
        requiredNutritionFields: (engine.required_fields ?? [])
          .map((l) => NUTRITION_LABEL_TO_KEY[l])
          .filter((k): k is NutritionFieldKey => Boolean(k)),
      };
    }
    if (engine.check_type === 'claim_threshold') {
      const mergedKeywords = [
        ...(engine.claim_keywords ?? []),
        ...(engine.claim_keywords_high ?? []),
        ...(engine.claim_keywords_source ?? []),
      ];
      return {
        ...base,
        category: 'nutrition_claim',
        severity: 'high',
        allowManualConfirmDismissal: true,
        triggerKeywords: mergedKeywords,
        requiresExtraLabel: engine.requires_extra_label === '膽固醇' ? 'cholesterolMg' : undefined,
        thresholds: {
          solidMax: engine.threshold_solid ?? engine.threshold_low,
          liquidMax: engine.threshold_liquid ?? engine.threshold_low,
          veryLowMax: engine.threshold_very_low,
          freeMax: engine.threshold_free,
          unit: engine.unit,
        },
      };
    }
    if (engine.check_type === 'allergen_scan') {
      return {
        ...base,
        category: 'allergen',
        severity: 'high',
        allowManualConfirmDismissal: true,
      };
    }
    if (engine.check_type === 'banned_terms') {
      return {
        ...base,
        category: 'advertising_claim',
        severity: id === 'R08' ? 'high' : 'medium',
        allowManualConfirmDismissal: true,
        prohibitedTerms: engine.banned_terms ?? [],
      };
    }
    if (engine.check_type === 'required_documents') {
      return {
        ...base,
        category: 'privacy_disclosure',
        severity: 'medium',
        allowManualConfirmDismissal: true,
      };
    }
    if (engine.check_type === 'required_page_elements') {
      return {
        ...base,
        category: 'storefront_disclosure',
        severity: 'medium',
        allowManualConfirmDismissal: true,
      };
    }
    return {
      ...base,
      category: 'label_checklist',
      severity: 'medium',
      allowManualConfirmDismissal: true,
    };
  });

  // Add Phase 1.5 P0 new rules R13, R14, R15 (retaining R01-R12 numbering without breaking mapping)
  const newPhase15Rules: ComplianceRuleDefinition[] = [
    {
      id: 'R13',
      name: '「零卡 / 低能量」能量声称核验（Phase 1.5 新增）',
      category: 'nutrition_claim',
      severity: 'high',
      verificationStatus: 'reviewed_precheck_pending_legal',
      verificationLabel,
      sourceIds: ['S01', 'S02'],
      referenceNote:
        '依据食安中心《营养标签及营养声称技术指引》附件III：液体不含能量 ≤4kcal 或 ≤17kJ/100mL；液体低能量 ≤20kcal/80kJ；固体低能量 ≤40kcal/170kJ。固体不得直接套用液体零卡门槛。',
      description: '保留原始计量单位校验；区分 0卡糖 原料与整瓶饮品；固体出现零卡声称暂停自动放行并转人工复核。',
      allowManualConfirmDismissal: true,
      sourceProvenance: {
        sourceId: 'overture_v15_reviewed',
        upstreamRuleId: 'Phase1.5-R13',
        upstreamVersion: 'Phase 1.5 Spec (2026-12-24)',
      },
    },
    {
      id: 'R14',
      name: '「0反式脂肪」三重复合条件与三级判定核查（附表8第5项）',
      category: 'nutrition_claim',
      severity: 'high',
      verificationStatus: 'reviewed_precheck_pending_legal',
      verificationLabel,
      sourceIds: ['S01', 'S02', 'S13'],
      officialLinks: ['https://www.cfs.gov.hk/english/food_leg/food_leg_cl.html'],
      referenceNote:
        '依据第132W章附表8第5项及食安中心技术指引附件III：须同时满足 ① 反式脂肪 T ≤ 0.3g；② S+T ≤ 1.5g/100g（固体）或 ≤ 0.75g/100mL（液体）；③ (S+T)供能占比 ≤ 10%（9kcal/g 或 37kJ/g）。',
      description: '执行 FAIL / PENDING_EVIDENCE / PASS 三级判定，严禁以总脂肪×8%或配料比例推算饱和脂肪定案。',
      allowManualConfirmDismissal: true,
      sourceProvenance: {
        sourceId: 'overture_v15_reviewed',
        upstreamRuleId: 'Phase1.5-R14',
        upstreamVersion: 'Phase 1.5 + v1.3.1 Review (2026-12-31)',
      },
    },
    {
      id: 'R15',
      name: '「高膳食纤维 / 膳食纤维来源」分级核验（Phase 1.5 新增）',
      category: 'nutrition_claim',
      severity: 'high',
      verificationStatus: 'reviewed_precheck_pending_legal',
      verificationLabel,
      sourceIds: ['S01', 'S02'],
      referenceNote:
        '依据食安中心技术指引附件III：膳食纤维来源（固体 ≥3g/100g、液体 ≥1.5g/100mL）与高膳食纤维/富含膳食纤维（固体 ≥6g/100g、液体 ≥3g/100mL）为两个不同等级，不可混用。',
      description: '严格区分「来源」与「高/富含」门槛，禁止自动衍生饱腹或控重功效文案。',
      allowManualConfirmDismissal: true,
      sourceProvenance: {
        sourceId: 'overture_v15_reviewed',
        upstreamRuleId: 'Phase1.5-R15',
        upstreamVersion: 'Phase 1.5 Spec (2026-12-24)',
      },
    },
  ];

  const existingRuleIds = new Set(adaptedRules.map((r) => r.id));
  const fallbackRulesToAppend = newPhase15Rules.filter((r) => !existingRuleIds.has(r.id));

  return {
    sourceId: 'overture_v15_reviewed',
    provenance: {
      sourceId: 'overture_v15_reviewed',
      sourceName: `${rawFile.meta.name}（Overture ${rawFile.meta.version} + 附表8证据复核版 · R01–R15）`,
      sourceRepo: manifest.sourceRepo,
      commitSha: manifest.commitSha,
      remotePath: 'code/rule_engine_data/香港食飲合規規則表_v1.json',
      upstreamVersion: manifest.upstreamVersion,
      reviewedSpecVersion: 'Overture v1.3.1 + 附表8第5项证据复核修正 (2026-12-31)',
      fetchedAt: manifest.fetchedAt,
      verificationStatus: 'reviewed_precheck_pending_legal',
      verificationLabel,
      disclaimer:
        '本规则包基于成员A仓库 Overture v1.3.1 原始快照（15条规则，只读未执行上游脚本），严格按第132W章附表8第5项执行 R14 三重校验与 FAIL / PENDING_EVIDENCE / PASS 三级判定，禁止总脂肪×8%比例推算定案，仅供初步筛查，不能替代专业法律意见。',
    },
    rules: [...adaptedRules, ...fallbackRulesToAppend],
    rawRuleCount: rawFile.rules.length,
  };
}

export function adaptPhase1DemoRulePack(
  demoRules: ComplianceRuleDefinition[],
): NormalizedRulePack {
  return {
    sourceId: 'phase1_demo',
    provenance: {
      sourceId: 'phase1_demo',
      sourceName: 'BrandBridge Phase 1 内置演示规则包',
      sourceRepo: 'local:src/data/complianceRules.json',
      upstreamVersion: 'phase1-demo-v1',
      verificationStatus: 'demo_unverified',
      verificationLabel: '待核实演示规则',
      disclaimer: 'Phase 1 初始 5 条演示规则快照，保留作架构可替换对比。',
    },
    rules: demoRules,
    rawRuleCount: demoRules.length,
  };
}
