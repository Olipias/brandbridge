import demoRulesJson from './complianceRules.json';
import overtureManifestJson from './upstream/overture/manifest.json';
import overtureRawRulesJson from './upstream/overture/hk_compliance_rules_v1.raw.json';
import overtureCorpusCsvRaw from './upstream/overture/hk_translation_corpus_v1.raw.csv?raw';
import overtureTenSamplesCsvRaw from './upstream/overture/ten_samples_stress_test_v1.raw.csv?raw';
import {
  adaptOvertureRulePack,
  adaptPhase1DemoRulePack,
  type NormalizedRulePack,
  type OvertureManifest,
  type OvertureRawRuleFile,
} from '../engine/ruleSourceAdapter';
import { parseOvertureCorpusCsv } from '../engine/corpusAdapter';
import {
  reconcileTenSamplesWithEngine,
  type TenSampleReconciliationRow,
} from '../engine/tenSampleReconciler';
import type { ComplianceRuleDefinition, RuleSourceId, UpstreamCorpusEntry } from '../types/domain';

const manifest = overtureManifestJson as OvertureManifest;
const rawRuleFile = overtureRawRulesJson as OvertureRawRuleFile;

export const OVERTURE_MANIFEST = manifest;

export const RULE_PACKS: Record<RuleSourceId, NormalizedRulePack> = {
  overture_v15_reviewed: adaptOvertureRulePack(rawRuleFile, manifest),
  phase1_demo: adaptPhase1DemoRulePack(demoRulesJson as ComplianceRuleDefinition[]),
};

export const OVERTURE_CORPUS_ENTRIES: UpstreamCorpusEntry[] = parseOvertureCorpusCsv(
  overtureCorpusCsvRaw,
  manifest.commitSha,
);

export const TEN_SAMPLE_RECONCILIATION: TenSampleReconciliationRow[] =
  reconcileTenSamplesWithEngine(overtureTenSamplesCsvRaw);
