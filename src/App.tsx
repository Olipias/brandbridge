import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { WorkbenchLayout } from './components/layout/WorkbenchLayout';
import { OverviewPage } from './pages/OverviewPage';
import { WorkspaceProvider, useWorkspace } from './store/WorkspaceContext';
import type { WorkbenchPageId } from './types/domain';

const CustomerStorefront = lazy(() =>
  import('./components/storefront/CustomerStorefront').then((m) => ({
    default: m.CustomerStorefront,
  })),
);
const BrandUploadPage = lazy(() =>
  import('./pages/BrandUploadPage').then((m) => ({ default: m.BrandUploadPage })),
);
const ProductsPage = lazy(() =>
  import('./pages/ProductsPage').then((m) => ({ default: m.ProductsPage })),
);
const CompliancePage = lazy(() =>
  import('./pages/CompliancePage').then((m) => ({ default: m.CompliancePage })),
);
const TranslationPage = lazy(() =>
  import('./pages/TranslationPage').then((m) => ({ default: m.TranslationPage })),
);
const StorefrontStudioPage = lazy(() =>
  import('./pages/StorefrontStudioPage').then((m) => ({ default: m.StorefrontStudioPage })),
);
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage').then((m) => ({ default: m.AssistantPage })),
);
const PublishSharePage = lazy(() =>
  import('./pages/PublishSharePage').then((m) => ({ default: m.PublishSharePage })),
);

const VALID_PAGES = new Set<WorkbenchPageId>([
  'overview',
  'brand',
  'products',
  'compliance',
  'translation',
  'storefront',
  'assistant',
  'publish',
]);

function readRouteFromUrl(): { view: 'workbench' | 'store'; page: WorkbenchPageId } {
  if (typeof window === 'undefined') {
    return { view: 'workbench', page: 'overview' };
  }
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view') === 'store' ? 'store' : 'workbench';
  const rawPage = params.get('page') as WorkbenchPageId | null;
  const page = rawPage && VALID_PAGES.has(rawPage) ? rawPage : 'overview';
  return { view, page };
}

const PageLoadingFallback: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    className="rounded-lg border border-[#E3E6E3] bg-white px-5 py-10 text-center text-xs text-[#535E58]"
  >
    正在载入模块…
  </div>
);

const BrandBridgeAppShell: React.FC = () => {
  const { state, compliance } = useWorkspace();
  const [route, setRoute] = useState(readRouteFromUrl);

  useEffect(() => {
    const onPopState = () => setRoute(readRouteFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateWorkbench = useCallback((page: WorkbenchPageId) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      url.searchParams.set('page', page);
      window.history.pushState({}, '', url.toString());
    } catch {
      // Ignore history pushState restrictions on local file:// protocol
    }
    setRoute({ view: 'workbench', page });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const openStandaloneStore = useCallback(() => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('view', 'store');
      window.history.pushState({}, '', url.toString());
    } catch {
      // Ignore history pushState restrictions on local file:// protocol
    }
    setRoute((prev) => ({ ...prev, view: 'store' }));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  if (route.view === 'store') {
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <CustomerStorefront
          brand={state.brand}
          products={state.products}
          config={state.storefront}
          complianceStatusMap={compliance.productStatusMap}
          productIssuesMap={compliance.productIssuesMap}
          allergenInspectionMap={compliance.allergenInspectionMap}
          standaloneMode
          onBackToWorkbench={() => navigateWorkbench(route.page)}
        />
      </Suspense>
    );
  }

  return (
    <WorkbenchLayout
      activePage={route.page}
      onNavigate={navigateWorkbench}
      onOpenStorefront={openStandaloneStore}
    >
      <Suspense fallback={<PageLoadingFallback />}>
        {route.page === 'overview' ? (
          <OverviewPage onNavigate={navigateWorkbench} onOpenStorefront={openStandaloneStore} />
        ) : route.page === 'brand' ? (
          <BrandUploadPage onNavigate={navigateWorkbench} />
        ) : route.page === 'products' ? (
          <ProductsPage onNavigate={navigateWorkbench} />
        ) : route.page === 'compliance' ? (
          <CompliancePage onNavigate={navigateWorkbench} />
        ) : route.page === 'translation' ? (
          <TranslationPage onNavigate={navigateWorkbench} />
        ) : route.page === 'storefront' ? (
          <StorefrontStudioPage onOpenStorefront={openStandaloneStore} />
        ) : route.page === 'assistant' ? (
          <AssistantPage onNavigate={navigateWorkbench} />
        ) : (
          <PublishSharePage onNavigate={navigateWorkbench} onOpenStorefront={openStandaloneStore} />
        )}
      </Suspense>
    </WorkbenchLayout>
  );
};

export function App() {
  return (
    <WorkspaceProvider>
      <BrandBridgeAppShell />
    </WorkspaceProvider>
  );
}

export default App;
