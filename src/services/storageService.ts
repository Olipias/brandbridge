import initialBrandData from '../data/brand.json';
import initialProductsData from '../data/products.json';
import initialStorefrontData from '../data/initialStorefront.json';
import initialTranslationsData from '../data/translations.json';
import type {
  BrandProfile,
  Product,
  StorefrontConfig,
  TranslationEntry,
  UploadedAsset,
  WorkspaceState,
} from '../types/domain';

export const STORAGE_KEY = 'brandbridge_workspace_phase1_v1';
export const BACKUP_KEY_V1 = 'brandbridge_workspace_backup_v1';
export const SCHEMA_VERSION = 2;

const DEFAULT_DEMO_ASSETS: UploadedAsset[] = [
  {
    id: 'demo-asset-logo',
    name: 'mistleaf-logo.svg',
    kind: 'logo',
    sizeBytes: 1240,
    uploadedAt: '2026-12-24T09:00:00.000Z',
    previewUrl: '/assets/mistleaf/logo.svg',
    summary: '品牌矢量 Logo（山雾茶研 / Mistleaf Tea Studio）',
  },
  {
    id: 'demo-asset-hero',
    name: 'hero-banner.jpg',
    kind: 'product_image',
    sizeBytes: 539895,
    uploadedAt: '2026-12-24T09:05:00.000Z',
    previewUrl: '/assets/mistleaf/hero-banner.jpg',
    summary: '品牌主视觉横幅图（东方冷萃茶席）',
  },
  {
    id: 'demo-asset-catalog',
    name: 'mistleaf-6-skus-mainland.json',
    kind: 'catalog_json',
    sizeBytes: 8420,
    uploadedAt: '2026-12-24T09:10:00.000Z',
    summary: '内地 6 款模拟商品基础资料、配料表与 1+4 营养成分演示包（demoOnly）',
  },
];

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function enrichDemoProducts(products: Product[]): Product[] {
  return products.map((p) => ({
    ...p,
    demoOnly: p.demoOnly ?? true,
    evidenceMeta: p.evidenceMeta ?? {
      sourceType: 'DEMO',
      sourceRef: 'Phase 1 山雾茶研模拟商品资料（demoOnly）',
      verified: true,
      demoOnly: true,
      packagingType: 'prepackaged',
      hasCompleteBackLabel: false,
      hasCompleteCompoundIngredients: true,
    },
  }));
}

export function createInitialWorkspaceState(): WorkspaceState {
  const now = new Date().toISOString();
  const initialProducts = enrichDemoProducts(deepClone(initialProductsData as Product[]));
  return {
    schemaVersion: SCHEMA_VERSION,
    demoLoaded: true,
    activeRuleSourceId: 'overture_v15_reviewed',
    brand: deepClone(initialBrandData as BrandProfile),
    products: initialProducts,
    uploadedAssets: deepClone(DEFAULT_DEMO_ASSETS),
    manualConfirmations: {},
    translations: deepClone(initialTranslationsData as TranslationEntry[]),
    storefront: deepClone(initialStorefrontData as StorefrontConfig),
    aiMode: 'local_mock',
    aiHistory: [],
    undoStack: [],
    redoStack: [],
    activityLog: [
      {
        id: 'log-init-1',
        timestamp: now,
        module: 'overview',
        title: '已载入「山雾茶研」模拟演示工作区（Phase 1.5 预检引擎）',
        detail:
          '包含 6 款模拟商品（demoOnly）、R01–R15 复核预检规则（含三层 R07）与 55 组分类语料库。',
      },
    ],
    lastSavedAt: now,
  };
}

/**
 * Loads persisted workspace state with safe v1 -> v2 migration:
 * BEFORE upgrading schemaVersion 1 -> 2, writes a verbatim backup under BACKUP_KEY_V1
 * and preserves all existing user products, edits, translations, and storefront JSON.
 */
export function loadWorkspaceState(): WorkspaceState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialWorkspaceState();
    }
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (!parsed.brand || !Array.isArray(parsed.products) || !parsed.storefront) {
      return createInitialWorkspaceState();
    }

    // Preserve pre-upgrade v1 backup without destroying any user edits
    if (parsed.schemaVersion === 1) {
      try {
        if (!window.localStorage.getItem(BACKUP_KEY_V1)) {
          window.localStorage.setItem(BACKUP_KEY_V1, raw);
        }
      } catch {
        // Ignore backup storage quota issues
      }
      const migrated: WorkspaceState = {
        ...createInitialWorkspaceState(),
        ...parsed,
        schemaVersion: SCHEMA_VERSION,
        activeRuleSourceId: parsed.activeRuleSourceId ?? 'overture_v15_reviewed',
        products: enrichDemoProducts(parsed.products),
        activityLog: [
          {
            id: `log-migrate-${Date.now()}`,
            timestamp: new Date().toISOString(),
            module: 'overview' as const,
            title: '已安全迁移本地工作区数据（v1 → v2）',
            detail: '升级前已自动备份原始 v1 数据至本地缓存，原有商品与编辑内容完整保留。',
          },
          ...(parsed.activityLog ?? []),
        ].slice(0, 40),
      };
      saveWorkspaceState(migrated);
      return migrated;
    }

    if (parsed.schemaVersion === SCHEMA_VERSION) {
      return {
        ...createInitialWorkspaceState(),
        ...parsed,
        activeRuleSourceId: parsed.activeRuleSourceId ?? 'overture_v15_reviewed',
        products: enrichDemoProducts(parsed.products),
      };
    }

    return createInitialWorkspaceState();
  } catch {
    return createInitialWorkspaceState();
  }
}

export function saveWorkspaceState(state: WorkspaceState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    try {
      const compact: WorkspaceState = {
        ...state,
        undoStack: state.undoStack.slice(-5),
        redoStack: state.redoStack.slice(-5),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage write failure in private browsing
    }
  }
}

export function resetWorkspaceStorage(): WorkspaceState {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
  const fresh = createInitialWorkspaceState();
  saveWorkspaceState(fresh);
  return fresh;
}
