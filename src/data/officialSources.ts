export interface OfficialSourceEntry {
  id:
    | 'S01'
    | 'S02'
    | 'S03'
    | 'S04'
    | 'S05'
    | 'S06'
    | 'S07'
    | 'S08'
    | 'S09'
    | 'S10'
    | 'S11'
    | 'S12'
    | 'S13';
  title: string;
  url: string;
  usage: string;
  reviewedDate: string;
}

export const OFFICIAL_SOURCES: Record<OfficialSourceEntry['id'], OfficialSourceEntry> = {
  S01: {
    id: 'S01',
    title: '香港法例第132W章《食物及藥物（成分組合及標籤）規例》',
    url: 'https://www.elegislation.gov.hk/hk/cap132W',
    usage: '预包装食品标签、1+7 营养资料、致敏物及营养声称附表',
    reviewedDate: '2026-12-24',
  },
  S02: {
    id: 'S02',
    title: '食物安全中心《營養標籤及營養聲稱技術指引》PDF',
    url: 'https://www.cfs.gov.hk/sc_chi/food_leg/files/nl_technical_guidance_c.pdf',
    usage: '1+7 要求、数值门槛（附件III）、声称条件及豁免细则',
    reviewedDate: '2026-12-24',
  },
  S03: {
    id: 'S03',
    title: '食物安全中心致敏物標籤指引',
    url: 'https://www.cfs.gov.hk/tc_chi/food_leg/food_leg_lgfa.html',
    usage: '8 类法定致敏物类别、10ppm 亚硫酸盐门槛及标示要求',
    reviewedDate: '2026-12-24',
  },
  S04: {
    id: 'S04',
    title: '食物安全中心食物標籤常見問題（FAQ）',
    url: 'https://www.cfs.gov.hk/tc_chi/faq/faq_03.html',
    usage: '椰子、大豆卵磷脂、乳糖、坚果名称（杏仁/榛子）、添加剂与双语处理',
    reviewedDate: '2026-12-24',
  },
  S05: {
    id: 'S05',
    title: '食物安全中心營養標籤常見問題',
    url: 'https://www.cfs.gov.hk/english/programme/programme_nifl/programme_nifl_faq.html',
    usage: '食用分量、冲调食品、浓缩液及适用状态基准',
    reviewedDate: '2026-12-24',
  },
  S06: {
    id: 'S06',
    title: '香港法例第362章《商品說明條例》',
    url: 'https://www.elegislation.gov.hk/hk/cap362',
    usage: '虚假商品说明、误导性遗漏及不良营商手法',
    reviewedDate: '2026-12-24',
  },
  S07: {
    id: 'S07',
    title: '香港海關商品說明及消費者保障',
    url: 'https://www.customs.gov.hk/tc/service-enforcement-information/consumer-protection/trade-desc/index.html',
    usage: '虚假商品说明与误导性遗漏执法参考',
    reviewedDate: '2026-12-24',
  },
  S08: {
    id: 'S08',
    title: '香港海關《執法指引》PDF',
    url: 'https://www.customs.gov.hk/hcms/filemanager/common/pdf/pdf_forms/Enforcement_Guidelines2_tc.pdf#page=35',
    usage: '购买邀请重要资料：总价、运费、商户与退换政策场景化核查',
    reviewedDate: '2026-12-24',
  },
  S09: {
    id: 'S09',
    title: '香港法例第486章《個人資料（私隱）條例》',
    url: 'https://www.elegislation.gov.hk/hk/cap486',
    usage: '保障资料原则及个人资料处理框架',
    reviewedDate: '2026-12-24',
  },
  S10: {
    id: 'S10',
    title: '個人資料私隱專員公署 PPS／PICS 指引',
    url: 'https://www.pcpd.org.hk/tc_chi/resources_centre/publications/guidance/files/GN_picspps_c.pdf',
    usage: '私隐政策声明（PPS）与收集个人资料声明（PICS）区分及要素',
    reviewedDate: '2026-12-24',
  },
  S11: {
    id: 'S11',
    title: '個人資料私隱專員公署直接促銷指引',
    url: 'https://www.pcpd.org.hk/chinese/publications/files/GN_DM_c.pdf',
    usage: '直接促销通知、有效同意（不得默认勾选）与退出机制',
    reviewedDate: '2026-12-24',
  },
  S12: {
    id: 'S12',
    title: '香港衞生署關於不良醫藥廣告的說明',
    url: 'https://www.dh.gov.hk/textonly/tc_chi/press/2012/120531.html',
    usage: '疾病预防、治疗及医疗保健功效宣称风险提示',
    reviewedDate: '2026-12-24',
  },
  S13: {
    id: 'S13',
    title: 'CFS: Food and Drugs (Composition and Labelling) Regulations (Cap. 132W, Schedule 8 Item 5)',
    url: 'https://www.cfs.gov.hk/english/food_leg/food_leg_cl.html',
    usage: '附表8第5项「不含反式脂肪」三重法定条件（反式≤0.3g、饱和+反式固≤1.5g/液≤0.75g、供能占比≤10%）',
    reviewedDate: '2026-12-31',
  },
};

export const PRECHECK_PRODUCT_TITLE_CN = '香港食品标签及营销声称预检';
export const PRECHECK_PRODUCT_TITLE_EN = 'Hong Kong Food Labelling & Marketing Claims Pre-check';

export const MANDATORY_PRECHECK_DISCLAIMER =
  '本工具根据公开法规及用户提供的商品资料进行初步筛查。检查结果受资料完整性、适用范围及法规更新影响，不能替代专业法律意见、实验室检测或监管机构认定。';
