import type { OfficialSourceEntry } from '../data/officialSources';

export type WorkbenchPageId =
  | 'overview'
  | 'brand'
  | 'products'
  | 'compliance'
  | 'translation'
  | 'storefront'
  | 'assistant'
  | 'publish';

export type ProductCategory = 'cold_tea' | 'craft_latte' | 'fruit_tea' | 'coffee_beans';

export type ProductListingStatus = 'active' | 'off_shelf' | 'draft';

export type ComputedComplianceStatus =
  | 'compliant'
  | 'needs_review'
  | 'pending_supplement'
  | 'blocked';

/**
 * Phase 1.5 Canonical 4-State Check Result (Section 3.1 & 3.2)
 */
export type CheckStatus = 'PASS' | 'NEEDS_INFO' | 'BLOCK' | 'NOT_APPLICABLE';

/**
 * Three-tier verdict for statutory nutrition claims (especially R14 Schedule 8 Item 5):
 * - FAIL: Reliable evidence proves at least one condition is violated -> intercept publish.
 * - PENDING_EVIDENCE: No confirmed violation, but required data is null/missing or source is unreliable (e.g. estimated/third-party) -> hold & prompt for evidence.
 * - PASS: All required conditions are backed by reliable SKU evidence and meet statutory thresholds.
 */
export type ThreeTierVerdict = 'FAIL' | 'PENDING_EVIDENCE' | 'PASS';

export type ConflictStatus = 'CONFIRMED' | 'SUSPECTED' | 'NONE';

export type BasisType =
  | 'REGULATORY'
  | 'OFFICIAL_GUIDANCE'
  | 'PRODUCT_POLICY'
  | 'MANUAL_REVIEW';

export type EvidenceSourceType =
  | 'LABEL'
  | 'LAB_REPORT'
  | 'MANUAL_VERIFIED'
  | 'SUPPLIER'
  | 'MERCHANT'
  | 'THIRD_PARTY'
  | 'ESTIMATED'
  | 'DEMO'
  | 'UNKNOWN';

export interface EvidenceValue {
  value: number | null;
  unit: 'g' | 'mg' | 'kcal' | 'kJ' | 'ppm';
  basis: '100g' | '100ml' | 'serving';
  servingSize?: number;
  servingUnit?: 'g' | 'ml';
  sourceType: EvidenceSourceType;
  sourceRef?: string;
  verified: boolean;
  skuId?: string;
  evidenceDate?: string;
  /** Explicit data quality / anomaly guards (D08-D11, TF12, R14 anti-estimation) */
  inferredFromIngredients?: boolean;
  /** True when value was estimated via an unverified formula such as totalFat * 8% */
  estimatedByRatio?: boolean;
  estimationFormulaNote?: string;
  crossFlavorSubstitute?: boolean;
  hasConflictingRecords?: boolean;
}

export interface R14ConditionSummary {
  verdict: ThreeTierVerdict;
  releaseAction: 'INTERCEPT_PUBLISH' | 'HOLD_FOR_EVIDENCE' | 'ALLOW_CLAIM';
  prohibitedEstimationRejected: boolean;
  officialSourceUrl: string;
  condition1TransMax: {
    threshold: string;
    actualPer100: number | null;
    verdict: ThreeTierVerdict;
    reason: string;
  };
  condition2CombinedMax: {
    threshold: string;
    actualPer100: number | null;
    verdict: ThreeTierVerdict;
    reason: string;
  };
  condition3EnergyPctMax: {
    threshold: '≤ 10%';
    actualPct: number | null;
    verdict: ThreeTierVerdict;
    reason: string;
  };
}

export interface RuleResult {
  ruleId: string;
  ruleName?: string;
  status: CheckStatus;
  verdict?: ThreeTierVerdict;
  r14Breakdown?: R14ConditionSummary;
  conflict: ConflictStatus;
  basisType: BasisType;
  matchedText?: string;
  actualValue?: number;
  threshold?: string;
  evidenceRefs: string[];
  missingFields: string[];
  explanation: string;
  suggestion?: string;
  sourceIds: Array<OfficialSourceEntry['id']>;
  demoOnly: boolean;
}

export type RuleSourceId = 'overture_v15_reviewed' | 'phase1_demo';

export interface DataSourceProvenance {
  sourceId: string;
  sourceName: string;
  sourceRepo: string;
  commitSha?: string;
  remotePath?: string;
  upstreamVersion: string;
  reviewedSpecVersion?: string;
  fetchedAt?: string;
  verificationStatus: 'reviewed_precheck_pending_legal' | 'demo_unverified';
  verificationLabel: string;
  disclaimer: string;
}

export interface NutritionFacts {
  servingUnit: '100ml' | '100g';
  servingBasisType?: 'per_100' | 'per_serving';
  servingSizeAmount?: number | null;
  servingSizeUnit?: 'g' | 'ml';
  energyUnit?: 'kJ' | 'kcal';
  sodiumUnit?: 'mg' | 'g';
  energyKj: number | null;
  protein: number | null;
  totalFat: number | null;
  saturatedFat: number | null;
  transFat: number | null;
  carbohydrates: number | null;
  sugar: number | null;
  sodium: number | null;
  cholesterolMg?: number | null;
  dietaryFiber?: number | null;
  calciumMg?: number | null;
}

export type NutritionFieldKey =
  | 'energyKj'
  | 'protein'
  | 'totalFat'
  | 'saturatedFat'
  | 'transFat'
  | 'carbohydrates'
  | 'sugar'
  | 'sodium';

export interface ProductEvidenceMetadata {
  sourceType: EvidenceSourceType;
  sourceRef?: string;
  verified: boolean;
  demoOnly: boolean;
  packagingType?: 'prepackaged' | 'non_prepackaged';
  exemptionStatus?: 'none' | 'verified_exempt' | 'unverified_claim';
  hasCompleteBackLabel?: boolean;
  usesTotalCarbohydrate?: boolean;
  isConcentrate?: boolean;
  reconstitutionRatio?: string | null;
  hasCompleteCompoundIngredients?: boolean;
  /** Optional explicit cross-contamination statement on label */
  precautionaryAllergenStatement?: string;
  /** Whether known factory cross-contact evidence exists */
  hasFactoryCrossContactEvidence?: boolean;
  /** Whether recipe/process proof exists for "no added sugar/salt" claims */
  hasRecipeProof?: boolean;
  /** Whether origin proof exists for geographic/varietal claims (e.g., Uji/Kyoto) */
  hasOriginProof?: boolean;
  /** Whether third-party certification proof exists */
  hasCertificationProof?: boolean;
  /** Optional per-field evidence overrides for strict testing & provenance */
  fieldOverrides?: Partial<
    Record<
      | NutritionFieldKey
      | 'cholesterolMg'
      | 'dietaryFiber'
      | 'calciumMg'
      | 'sulphitePpm',
      EvidenceValue
    >
  >;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  nameTc: string;
  nameEn: string;
  category: ProductCategory;
  subtitleCn: string;
  descriptionCn: string;
  descriptionTc: string;
  descriptionEn: string;
  priceHkd: number;
  discountPercent: number;
  stock: number;
  unitVolume: string;
  isLiquid: boolean;
  isFeaturedPinned: boolean;
  image: string;
  status: ProductListingStatus;
  demoOnly?: boolean;
  nutrition: NutritionFacts;
  nutritionSourceNote?: string;
  ingredients: string[];
  declaredAllergens: string[];
  allergenReviewed: boolean;
  sulphitePpm?: number | null;
  superlativeEvidenceNote?: string;
  evidenceMeta?: ProductEvidenceMetadata;
  marketingCopyCn: string;
  marketingCopyTc: string;
  marketingCopyEn: string;
}

export interface UploadedAsset {
  id: string;
  name: string;
  kind: 'logo' | 'product_image' | 'catalog_json' | 'catalog_csv' | 'copy_doc' | 'other';
  sizeBytes: number;
  uploadedAt: string;
  previewUrl?: string;
  summary: string;
}

export interface BrandProfile {
  id: string;
  nameCn: string;
  nameTc: string;
  nameEn: string;
  positioning: string;
  taglineCn: string;
  taglineTc: string;
  taglineEn: string;
  storyCn: string;
  storyTc: string;
  storyEn: string;
  logoUrl: string;
  heroImageUrl: string;
  originMarket: string;
  targetMarket: string;
  brandPrimaryColor: string;
  brandSecondaryColor: string;
  contactEmail: string;
  instagramHandle: string;
  freeShippingThresholdHkd: number;
}

export type RuleSeverity = 'high' | 'medium' | 'missing_fact';

export type RuleCategory =
  | 'nutrition_claim'
  | 'nutrition_completeness'
  | 'allergen'
  | 'advertising_claim'
  | 'storefront_disclosure'
  | 'label_checklist'
  | 'privacy_disclosure';

export interface AllergenKeywordGroup {
  groupId: string;
  labelCn: string;
  labelTc: string;
  labelEn: string;
  keywords: string[];
}

export interface ComplianceRuleDefinition {
  id: string;
  name: string;
  category: RuleCategory;
  severity: RuleSeverity;
  verificationStatus: 'demo_unverified' | 'reviewed_precheck_pending_legal';
  verificationLabel: string;
  referenceNote: string;
  sourceIds?: Array<OfficialSourceEntry['id']>;
  officialLinks?: string[];
  originalLegalExcerpt?: string;
  exceptionNote?: string;
  description: string;
  allowManualConfirmDismissal: boolean;
  sourceProvenance?: {
    sourceId: string;
    upstreamRuleId: string;
    upstreamVersion: string;
  };
  thresholds?: {
    liquidMax?: number;
    solidMax?: number;
    liquidMin?: number;
    solidMin?: number;
    veryLowMax?: number;
    freeMax?: number;
    unit?: string;
  };
  requiresExtraLabel?: 'cholesterolMg';
  triggerKeywords?: string[];
  prohibitedTerms?: string[];
  requiredNutritionFields?: NutritionFieldKey[];
  allergenGroups?: AllergenKeywordGroup[];
}

export interface AllergenHitDetail {
  groupId: string;
  labelCn: string;
  labelTc: string;
  labelEn: string;
  matchedTerms: string[];
  sourceIngredient: string;
  selfDisclosedInIngredients?: boolean;
}

export interface AllergenSourceCheckItem {
  term: string;
  candidateGroupCn: string;
  ingredient: string;
  reason: string;
}

export interface AllergenExcludedHit {
  term: string;
  ingredient: string;
  avoidedGroupCn: string;
  reason: string;
}

export interface AllergenInspectionBreakdown {
  detected: AllergenHitDetail[];
  sourceVerificationNeeded: AllergenSourceCheckItem[];
  excludedFalsePositives: AllergenExcludedHit[];
  nutNamingIssues: string[];
  declaredNormalized: string[];
  undeclaredGroups: string[];
  disclosureStatus:
    | 'NOT_APPLICABLE'
    | 'PASS_DISCLOSED'
    | 'NEEDS_INFO_BACK_LABEL'
    | 'NEEDS_INFO_SOURCE'
    | 'NEEDS_INFO_REVIEW'
    | 'BLOCK_UNDECLARED'
    | 'BLOCK_NUT_NAMING'
    | 'BLOCK_PRECAUTIONARY_MISUSE';
}

export interface ComplianceIssue {
  issueId: string;
  productId: string;
  productName: string;
  ruleId: string;
  ruleName: string;
  ruleCategory: RuleCategory;
  verificationLabel: string;
  severity: RuleSeverity;
  /** Canonical Phase 1.5 4-state + Three-tier claim verdict + conflict + basis */
  status: CheckStatus;
  verdict?: ThreeTierVerdict;
  r14Breakdown?: R14ConditionSummary;
  conflict: ConflictStatus;
  basisType: BasisType;
  sourceIds: Array<OfficialSourceEntry['id']>;
  demoOnly: boolean;
  locationLabel: string;
  originalData: string;
  basis: string;
  officialLinks?: string[];
  suggestion: string;
  /** Strictly false for missing nutrition facts (cannot be confirmed away) */
  canConfirmByHuman: boolean;
  missingFields?: NutritionFieldKey[];
  missingExtraLabels?: string[];
  detectedAllergens?: string[];
  allergenBreakdown?: AllergenInspectionBreakdown;
  matchedTerms?: string[];
  suggestedMarketingCopyCn?: string;
  isResolvedByData: boolean;
  manualConfirmation?: ManualConfirmationRecord;
}

export interface ManualConfirmationRecord {
  issueId: string;
  confirmedAt: string;
  reviewerNote: string;
  snapshot?: {
    productId: string;
    productName: string;
    ruleId: string;
    ruleName: string;
    ruleCategory: RuleCategory;
    verificationLabel: string;
    severity: RuleSeverity;
    status?: CheckStatus;
    conflict?: ConflictStatus;
    basisType?: BasisType;
    sourceIds?: Array<OfficialSourceEntry['id']>;
    demoOnly?: boolean;
    locationLabel: string;
    originalData: string;
    basis: string;
    suggestion: string;
  };
  previousProductPatch?: Partial<Product>;
}

export type TranslationItemStatus = 'pending' | 'adopted' | 'edited';

export type CorpusClassification = 'T' | 'V' | 'X';

export type EvidenceRiskKind =
  | 'unverified_numeric_claim'
  | 'unverified_certification'
  | 'unverified_shipping_or_price'
  | 'unverified_ingredient_claim'
  | 'currency_or_unit_drift'
  | 'boundary_operator_drift'
  | 'unverified_origin_or_sales'
  | 'claim_upgrade_or_policy_violation'
  | 'delivery_promise_drift'
  | 'cross_contamination_fabrication';

export interface EvidenceGuardFlag {
  kind: EvidenceRiskKind;
  severity: 'BLOCK' | 'NEEDS_INFO';
  matchedText: string;
  reason: string;
}

export interface PostTranslationCheckResult {
  status: CheckStatus;
  conflict: ConflictStatus;
  autoApplyAllowed: boolean;
  flags: EvidenceGuardFlag[];
  recheckRuleResults: RuleResult[];
}

export interface UpstreamCorpusEntry {
  id: string;
  category: string;
  classification: CorpusClassification;
  reviewNote: string;
  mainlandOriginal: string;
  literalTranslation: string;
  localizedTc: string;
  localizedEn: string;
  rationaleNote: string;
  relatedRules: string;
  verificationStatus: 'reviewed_classified_pending_final';
  sourceProvenance: {
    sourceId: string;
    commitSha: string;
    remotePath: string;
  };
  /** Upstream Overture v1.3 template annotations preserved for traceability */
  upstreamTemplateType?: CorpusClassification;
  upstreamVarTemplateTc?: string;
  upstreamVarTemplateEn?: string;
  /** Optional evidence-bound safe template when variables are separated from facts */
  safeTemplate?: {
    type: 'expression_template' | 'evidence_bound' | 'remove_or_rewrite';
    templateZhHK: string;
    templateEn: string;
    requiredFields: string[];
    fallback: 'REMOVE_UNSUPPORTED_CLAIM' | 'NEEDS_MERCHANT_INPUT';
  };
  evidenceGuard: PostTranslationCheckResult;
}

export interface TranslationEntry {
  id: string;
  targetType: 'brand' | 'product' | 'storefront_microcopy';
  targetId: string;
  targetField: string;
  label: string;
  mainlandOriginal: string;
  literalTranslation: string;
  localizedTc: string;
  localizedEn: string;
  defaultLocalizedTc: string;
  defaultLocalizedEn: string;
  rationaleTags: string[];
  rationaleNote: string;
  status: TranslationItemStatus;
  adoptedAt?: string;
}

export type StorefrontThemeId = 'eastern_tea' | 'modern_minimal' | 'botanical_fresh';

export interface StorefrontThemePreset {
  id: StorefrontThemeId;
  nameCn: string;
  nameEn: string;
  description: string;
  palette: {
    pageBg: string;
    surfaceBg: string;
    primary: string;
    accent: string;
    textPrimary: string;
    textMuted: string;
    border: string;
  };
  typography: 'serif_editorial' | 'sans_architectural' | 'organic_soft';
  cardRadius: 'sharp' | 'subtle' | 'soft';
}

export interface StorefrontConfig {
  themeId: StorefrontThemeId;
  defaultLocale: 'tc' | 'en';
  paletteOverride: {
    pageBg: string;
    surfaceBg: string;
    primary: string;
    accent: string;
    textPrimary: string;
    textMuted: string;
    border: string;
  };
  announcementBar: {
    enabled: boolean;
    textTc: string;
    textEn: string;
  };
  hero: {
    badgeTc: string;
    badgeEn: string;
    titleTc: string;
    titleEn: string;
    subtitleTc: string;
    subtitleEn: string;
    ctaTc: string;
    ctaEn: string;
    imageUrl: string;
  };
  sections: {
    showFeaturedSpotlight: boolean;
    showComplianceTrustBar: boolean;
    showNutritionAndAllergenBadges: boolean;
    showPdpoFooter: boolean;
  };
  featuredProductId: string;
  hideComplianceBlockedProducts: boolean;
  gateExplicitlyToggled?: boolean;
  footer: {
    privacyTitleTc: string;
    privacyTitleEn: string;
    privacyBodyTc: string;
    privacyBodyEn: string;
    returnPolicyTc: string;
    returnPolicyEn: string;
  };
}

export interface PlannedMutation {
  id: string;
  actionType:
    | 'pin_product'
    | 'discount_product'
    | 'set_product_status'
    | 'update_theme_palette'
    | 'generate_social_copy';
  summary: string;
  targetLabel: string;
  beforeValue: string;
  afterValue: string;
  payload: Record<string, unknown>;
}

export interface GeneratedSocialCopy {
  platform: 'Instagram';
  headlineTc: string;
  bodyTc: string;
  hashtagsTc: string[];
  headlineEn: string;
  bodyEn: string;
  hashtagsEn: string[];
}

export interface AiCommandPlan {
  id: string;
  prompt: string;
  createdAt: string;
  mode: 'local_mock' | 'cloud_reserved';
  mutations: PlannedMutation[];
  socialCopy?: GeneratedSocialCopy;
  status: 'planned' | 'executed' | 'cancelled' | 'undone';
  warnings?: string[];
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  module: WorkbenchPageId;
  title: string;
  detail: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface ProjectSnapshot {
  brand: BrandProfile;
  products: Product[];
  storefront: StorefrontConfig;
  translations: TranslationEntry[];
  manualConfirmations: Record<string, ManualConfirmationRecord>;
}

export interface WorkspaceState {
  schemaVersion: number;
  demoLoaded: boolean;
  activeRuleSourceId?: RuleSourceId;
  brand: BrandProfile;
  products: Product[];
  uploadedAssets: UploadedAsset[];
  manualConfirmations: Record<string, ManualConfirmationRecord>;
  translations: TranslationEntry[];
  storefront: StorefrontConfig;
  aiMode: 'local_mock' | 'cloud_reserved';
  aiHistory: AiCommandPlan[];
  undoStack: ProjectSnapshot[];
  redoStack: ProjectSnapshot[];
  activityLog: ActivityLogItem[];
  lastSavedAt: string;
}
