import type { BrandProfile, Product, UploadedAsset } from '../types/domain';

export interface ParsedFileImportResult {
  asset: UploadedAsset;
  updatedBrand?: Partial<BrandProfile>;
  importedProducts?: Product[];
  logoDataUrl?: string;
  heroDataUrl?: string;
  notice: string;
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsText(file, 'utf-8');
  });
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}

function parseNullableNumber(raw: string | undefined): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'null') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseSimpleCsv(content: string): Product[] {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const results: Product[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const get = (keys: string[]) => {
      for (const k of keys) {
        const idx = headers.indexOf(k);
        if (idx >= 0 && cols[idx] !== undefined) return cols[idx];
      }
      return '';
    };

    const name = get(['name', '商品名称', '名称']);
    if (!name) continue;
    const price = Number(get(['price', 'pricehkd', '价格']) || 42);
    const stock = Number(get(['stock', '库存']) || 60);
    const id = `IMP-${Date.now().toString().slice(-4)}-${i}`;

    results.push({
      id,
      sku: get(['sku']) || `IMP-SKU-0${i}`,
      name,
      nameTc: get(['nametc', '繁中名称']) || name,
      nameEn: get(['nameen', '英文名称']) || name,
      category: 'cold_tea',
      subtitleCn: get(['subtitle', '副标题']) || '导入商品资料',
      descriptionCn: get(['description', '介绍']) || `${name}（通过本地 CSV 文件导入）`,
      descriptionTc: get(['descriptiontc']) || `${name}（本地匯入商品資料）`,
      descriptionEn: get(['descriptionen']) || `${name} (Imported from local CSV)`,
      priceHkd: Number.isFinite(price) && price > 0 ? price : 42,
      discountPercent: 0,
      stock: Number.isFinite(stock) && stock >= 0 ? stock : 60,
      unitVolume: get(['unit', '规格']) || '350ml',
      isLiquid: true,
      isFeaturedPinned: false,
      image: '/assets/mistleaf/cold-brew-oolong.jpg',
      status: 'draft',
      nutrition: {
        servingUnit: '100ml',
        energyKj: parseNullableNumber(get(['energy', 'energykj', '能量'])),
        protein: parseNullableNumber(get(['protein', '蛋白质'])),
        totalFat: parseNullableNumber(get(['fat', 'totalfat', '脂肪'])),
        saturatedFat: parseNullableNumber(get(['saturatedfat', '饱和脂肪'])),
        transFat: parseNullableNumber(get(['transfat', '反式脂肪'])),
        carbohydrates: parseNullableNumber(get(['carbs', 'carbohydrates', '碳水'])),
        sugar: parseNullableNumber(get(['sugar', '糖'])),
        sodium: parseNullableNumber(get(['sodium', '钠'])),
      },
      ingredients: (get(['ingredients', '配料']) || '纯净水、茶叶')
        .split(/[、;；]/)
        .map((s) => s.trim())
        .filter(Boolean),
      declaredAllergens: [],
      allergenReviewed: false,
      marketingCopyCn: get(['copy', 'marketingcopy', '营销文案']) || `${name}新品上架`,
      marketingCopyTc: get(['copytc']) || `${name}新品登場`,
      marketingCopyEn: get(['copyen']) || `${name} New Arrival`,
    });
  }

  return results;
}

export async function parseUploadedFile(
  file: File,
  intent: 'auto' | 'logo' | 'hero' = 'auto',
): Promise<ParsedFileImportResult> {
  const lowerName = file.name.toLowerCase();
  const baseAsset: UploadedAsset = {
    id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    kind: 'other',
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
    summary: `已载入本地文件（${Math.max(1, Math.round(file.size / 1024))} KB）`,
  };

  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|svg)$/i.test(lowerName)) {
    const dataUrl = await readAsDataUrl(file);
    const isLogo = intent === 'logo' || lowerName.includes('logo');
    const isHero = intent === 'hero' || lowerName.includes('hero') || lowerName.includes('banner');
    return {
      asset: {
        ...baseAsset,
        kind: isLogo ? 'logo' : 'product_image',
        previewUrl: dataUrl,
        summary: isLogo
          ? '品牌 Logo 图片（已更新至品牌资料与店铺导航）'
          : isHero
            ? '品牌主视觉大图（已同步至店铺 Hero）'
            : '本地视觉素材（已存入项目素材库）',
      },
      logoDataUrl: isLogo ? dataUrl : undefined,
      heroDataUrl: isHero ? dataUrl : undefined,
      notice: isLogo
        ? `已更新品牌 Logo：${file.name}`
        : isHero
          ? `已更新店铺主视觉大图：${file.name}`
          : `已添加视觉素材至本地素材库：${file.name}`,
    };
  }

  if (lowerName.endsWith('.json')) {
    const raw = await readAsText(file);
    const parsed = JSON.parse(raw) as unknown;

    if (Array.isArray(parsed)) {
      const validProducts = parsed.filter(
        (item): item is Product =>
          typeof item === 'object' && item !== null && 'name' in item && 'nutrition' in item,
      );
      return {
        asset: {
          ...baseAsset,
          kind: 'catalog_json',
          summary: `JSON 商品列表（解析到 ${validProducts.length} 款商品）`,
        },
        importedProducts: validProducts,
        notice:
          validProducts.length > 0
            ? `已从 ${file.name} 解析并导入 ${validProducts.length} 款商品，合规规则引擎已自动重新核验。`
            : `已读取 ${file.name}，未识别到标准商品数组字段，已保存至素材清单。`,
      };
    }

    if (typeof parsed === 'object' && parsed !== null) {
      const obj = parsed as Record<string, unknown>;
      const brandPatch: Partial<BrandProfile> = {};
      if (typeof obj.nameCn === 'string') brandPatch.nameCn = obj.nameCn;
      if (typeof obj.nameEn === 'string') brandPatch.nameEn = obj.nameEn;
      if (typeof obj.taglineCn === 'string') brandPatch.taglineCn = obj.taglineCn;
      if (typeof obj.storyCn === 'string') brandPatch.storyCn = obj.storyCn;
      const importedProducts = Array.isArray(obj.products)
        ? (obj.products as Product[])
        : undefined;

      return {
        asset: {
          ...baseAsset,
          kind: 'catalog_json',
          summary: '结构化品牌/商品 JSON 配置文件',
        },
        updatedBrand: Object.keys(brandPatch).length > 0 ? brandPatch : undefined,
        importedProducts,
        notice: `已解析 JSON 文件 ${file.name} 并同步至工作台状态。`,
      };
    }
  }

  if (lowerName.endsWith('.csv')) {
    const raw = await readAsText(file);
    const importedProducts = parseSimpleCsv(raw);
    return {
      asset: {
        ...baseAsset,
        kind: 'catalog_csv',
        summary: `CSV 商品表（解析到 ${importedProducts.length} 条商品记录）`,
      },
      importedProducts,
      notice:
        importedProducts.length > 0
          ? `已从 ${file.name} 导入 ${importedProducts.length} 款商品，缺失营养数据已自动标示待补充。`
          : `已读取 ${file.name}，请确认首行包含「商品名称/name」表头。`,
    };
  }

  const text = await readAsText(file);
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  return {
    asset: {
      ...baseAsset,
      kind: 'copy_doc',
      summary: `文案资料（共 ${text.length} 字符）`,
    },
    updatedBrand: firstLine ? { storyCn: text.slice(0, 320) } : undefined,
    notice: `已读取文案文档 ${file.name}（${text.length} 字）并更新品牌简介草稿。`,
  };
}
