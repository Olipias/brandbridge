import { parseLocalAiCommand } from '../engine/aiCommandParser';
import type { AiCommandPlan, BrandProfile, Product, StorefrontConfig } from '../types/domain';

export interface ServerAiEndpointSpec {
  endpoint: string;
  method: 'POST';
  phase2Only: boolean;
  keyStoragePolicy: string;
}

export const SERVER_AI_SPEC: ServerAiEndpointSpec = {
  endpoint: '/api/ai',
  method: 'POST',
  phase2Only: true,
  keyStoragePolicy: '仅存于 Cloudflare Pages / Workers 服务端环境变量，绝不写入前端代码或浏览器存储。',
};

export interface PlanAiCommandRequest {
  prompt: string;
  mode: 'local_mock' | 'cloud_reserved';
  brand: BrandProfile;
  products: Product[];
  storefront: StorefrontConfig;
}

export async function planAiOperation(req: PlanAiCommandRequest): Promise<AiCommandPlan> {
  if (req.mode === 'cloud_reserved') {
    // Phase 1 explicitly does not invoke paid cloud APIs.
    // Return a transparent diagnostic plan explaining the reserved Phase 2 server endpoint.
    return {
      id: `cloud-stub-${Date.now()}`,
      prompt: req.prompt,
      createdAt: new Date().toISOString(),
      mode: 'cloud_reserved',
      mutations: [],
      status: 'planned',
      warnings: [
        '当前为 Phase 1 原型阶段，云端真实 AI 接口（POST /api/ai）已预留但未接入付费模型密钥。请切换回「本地模拟解析模式」体验完整指令规划、确认执行与撤销闭环。',
      ],
    };
  }

  return parseLocalAiCommand(req.prompt, req.brand, req.products, req.storefront);
}
