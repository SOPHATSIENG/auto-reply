import { FormEvent, useEffect, useRef, useState } from 'react';
import { Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { useShopBot } from '../context/ShopBotContext';
import {
  ApiClientError,
  adjustProductStock,
  bulkDeleteProducts,
  deleteProduct,
  fetchProducts,
  importProductsFromApi,
  importProductsFromCsv,
  upsertProduct,
  type ImportProductsResult,
} from '../lib/api';
import type { Product } from '../types';
import { ProductThumb } from './ProductThumb';

type StockFilter = 'all' | 'ready' | 'low' | 'oos';

interface Feedback {
  tone: 'success' | 'error';
  message: string;
}

function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    if (error.code === 'validation_error') {
      return `${fallback} Check the SKU, name, specs, price, and stock values.`;
    }
    return error.message;
  }
  return fallback;
}

function availableStockFromError(error: unknown): number | null {
  if (!(error instanceof ApiClientError) || error.code !== 'insufficient_stock') return null;
  const details = error.details;
  if (typeof details === 'object' && details !== null && 'available_stock' in details) {
    const available = details.available_stock;
    if (typeof available === 'number') return available;
  }
  return null;
}

const SKIP_REASON_LABELS: Record<string, string> = {
  missing_sku: 'missing SKU',
  missing_name: 'missing name',
  invalid_price: 'missing/invalid price',
  invalid_stock: 'missing/invalid stock',
  duplicate_sku: 'duplicate SKU',
  invalid_row: 'invalid row',
};

function formatImportDiagnostics(result: ImportProductsResult): string | null {
  const parts: string[] = [];
  if (result.skip_reasons) {
    const reasons = Object.entries(result.skip_reasons)
      .filter(([, count]) => count > 0)
      .map(([key, count]) => `${SKIP_REASON_LABELS[key] ?? key}: ${count}`);
    if (reasons.length > 0) parts.push(`Reasons: ${reasons.join(', ')}.`);
  }
  if (result.detected_headers && result.detected_headers.length > 0) {
    parts.push(`Detected columns: ${result.detected_headers.join(', ')}.`);
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

export function CatalogView() {
  const { state, refreshWorkspace } = useShopBot();
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pendingSkus, setPendingSkus] = useState<ReadonlySet<string>>(new Set());
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importMode, setImportMode] = useState<'api' | 'csv'>('api');
  const [importUrl, setImportUrl] = useState('');
  const [importAuthHeader, setImportAuthHeader] = useState('');
  const [importAuthToken, setImportAuthToken] = useState('');
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [importPreview, setImportPreview] = useState<ImportProductsResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newSpecs, setNewSpecs] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newQty, setNewQty] = useState('');
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [selectedSkus, setSelectedSkus] = useState<ReadonlySet<string>>(new Set());
  const [confirmDeleteSku, setConfirmDeleteSku] = useState<string | null>(null);
  const [isConfirmingBulkDelete, setIsConfirmingBulkDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    fetchProducts()
      .then((items) => {
        if (!cancelled) setProducts(items);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(describeError(error, 'Could not load the catalog from the API.'));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const totalCount = products.length;
  const readyCount = products.filter((p) => p.qty > 2).length;
  const lowCount = products.filter((p) => p.qty >= 1 && p.qty <= 2).length;
  const oosCount = products.filter((p) => p.qty === 0).length;
  const showCounts = products.length > 0 || (!isLoading && !loadError);

  const filtered = products.filter((p) => {
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      p.sku.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.specs.toLowerCase().includes(q);
    const matchFilter =
      stockFilter === 'all' ||
      (stockFilter === 'ready' && p.qty > 2) ||
      (stockFilter === 'low' && p.qty >= 1 && p.qty <= 2) ||
      (stockFilter === 'oos' && p.qty === 0);
    return matchSearch && matchFilter;
  });

  const isInitialLoading = isLoading && products.length === 0;
  const isCatalogUnavailable = !isLoading && Boolean(loadError) && products.length === 0;
  const isEmptyCatalog = !isLoading && !loadError && products.length === 0;
  const hasNoFilterMatches = !isLoading && products.length > 0 && filtered.length === 0;
  const visibleSkus = filtered.map((p) => p.sku);
  const selectedVisibleCount = visibleSkus.filter((sku) => selectedSkus.has(sku)).length;
  const isAllVisibleSelected = visibleSkus.length > 0 && selectedVisibleCount === visibleSkus.length;
  const isSomeVisibleSelected = selectedVisibleCount > 0 && !isAllVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = isSomeVisibleSelected;
    }
  }, [isSomeVisibleSelected]);

  const toggleSelectSku = (sku: string) => {
    setSelectedSkus((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
    setIsConfirmingBulkDelete(false);
  };

  const toggleSelectAllVisible = () => {
    setSelectedSkus((prev) => {
      const next = new Set(prev);
      if (isAllVisibleSelected) {
        for (const sku of visibleSkus) next.delete(sku);
      } else {
        for (const sku of visibleSkus) next.add(sku);
      }
      return next;
    });
    setIsConfirmingBulkDelete(false);
  };

  const clearSelection = () => {
    setSelectedSkus(new Set());
    setIsConfirmingBulkDelete(false);
  };

  const startEditProduct = (product: Product) => {
    setShowImport(false);
    setAddError(null);
    setEditingSku(product.sku);
    setNewSku(product.sku);
    setNewName(product.name);
    setNewSpecs(product.specs);
    setNewPrice(String(product.price));
    setNewQty(String(product.qty));
    setShowAdd(true);
  };

  const resetProductForm = () => {
    setEditingSku(null);
    setNewSku('');
    setNewName('');
    setNewSpecs('');
    setNewPrice('');
    setNewQty('');
    setAddError(null);
    setShowAdd(false);
  };

  const handleDeleteSingle = async (sku: string) => {
    if (isDeleting) return;
    setIsDeleting(true);
    setFeedback(null);
    try {
      await deleteProduct(sku);
      setProducts((prev) => prev.filter((p) => p.sku !== sku));
      setSelectedSkus((prev) => {
        const next = new Set(prev);
        next.delete(sku);
        return next;
      });
      setConfirmDeleteSku(null);
      setFeedback({ tone: 'success', message: `Deleted ${sku} from the catalog.` });
      await refreshWorkspace();
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: describeError(error, `Could not delete ${sku}.`),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleBulkDelete = async () => {
    if (isDeleting || selectedSkus.size === 0) return;
    const skus = [...selectedSkus];
    setIsDeleting(true);
    setFeedback(null);
    try {
      const result = await bulkDeleteProducts(skus);
      const deletedSet = new Set(result.deleted_skus);
      setProducts((prev) => prev.filter((p) => !deletedSet.has(p.sku)));
      setSelectedSkus((prev) => {
        const next = new Set(prev);
        for (const sku of result.deleted_skus) next.delete(sku);
        return next;
      });
      setIsConfirmingBulkDelete(false);
      const blockedNote =
        result.blocked_skus.length > 0
          ? ` ${result.blocked_skus.length} SKU(s) kept because orders or approvals reference them.`
          : '';
      setFeedback({
        tone: result.deleted_skus.length > 0 ? 'success' : 'error',
        message: `Deleted ${result.deleted_skus.length} product(s).${blockedNote}`,
      });
      await refreshWorkspace();
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: describeError(error, 'Could not delete the selected products.'),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleAddForm = () => {
    if (!showAdd) {
      setAddError(null);
      setShowImport(false);
    }
    setShowAdd((prev) => !prev);
  };

  const toggleImportForm = () => {
    if (!showImport) {
      setImportError(null);
      setShowAdd(false);
    }
    setShowImport((prev) => !prev);
  };

  const handleCsvFileChange = async (file: File | undefined) => {
    setImportPreview(null);
    setImportError(null);
    if (!file) {
      setCsvText('');
      setCsvFileName('');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setImportError('CSV file must be 2 MB or smaller.');
      return;
    }
    const text = await file.text();
    setCsvText(text);
    setCsvFileName(file.name);
  };

  const runImport = async (preview: boolean) => {
    setIsImporting(true);
    setImportError(null);
    setFeedback(null);
    try {
      let result: ImportProductsResult;
      if (importMode === 'csv') {
        if (!csvText.trim()) {
          setImportError('Select a CSV file first.');
          setIsImporting(false);
          return;
        }
        result = await importProductsFromCsv({ csv_text: csvText, preview });
      } else {
        const cleanUrl = importUrl.trim();
        if (!cleanUrl) {
          setImportError('Enter a valid http:// or https:// API URL.');
          setIsImporting(false);
          return;
        }
        result = await importProductsFromApi({
          url: cleanUrl,
          preview,
          ...(importAuthHeader.trim() && importAuthToken.trim()
            ? {
                auth_header_name: importAuthHeader.trim(),
                auth_token: importAuthToken.trim(),
              }
            : {}),
        });
      }
      if (preview) {
        setImportPreview(result);
      } else {
        setImportPreview(null);
        setShowImport(false);
        setImportAuthToken('');
        setCsvText('');
        setCsvFileName('');
        setReloadToken((n) => n + 1);
        await refreshWorkspace();
        const diagnostics = formatImportDiagnostics(result);
        const importedCount = result.created_count + result.updated_count;
        const isNothingImported = importedCount === 0 && result.skipped_count > 0;
        setFeedback({
          tone: isNothingImported ? 'error' : 'success',
          message: `Imported stock from ${importMode === 'csv' ? 'CSV' : 'API'}: ${result.created_count} added, ${result.updated_count} updated${result.skipped_count > 0 ? `, ${result.skipped_count} skipped` : ''}.${isNothingImported && diagnostics ? ` ${diagnostics}` : ''}`,
        });
      }
    } catch (error) {
      setImportError(
        describeError(
          error,
          importMode === 'csv'
            ? 'Could not import products from the CSV file.'
            : 'Could not import products from the external API.'
        )
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleAdjustStock = async (sku: string, delta: number) => {
    if (pendingSkus.has(sku)) return;
    setPendingSkus((prev) => new Set(prev).add(sku));
    setFeedback(null);
    try {
      const updated = await adjustProductStock(sku, delta);
      setProducts((prev) => prev.map((p) => (p.sku === updated.sku ? updated : p)));
      setFeedback({ tone: 'success', message: `Updated ${updated.sku} stock to ${updated.qty}.` });
      await refreshWorkspace();
    } catch (error) {
      const available = availableStockFromError(error);
      if (available !== null) {
        setProducts((prev) => prev.map((p) => (p.sku === sku ? { ...p, qty: available } : p)));
      }
      setFeedback({
        tone: 'error',
        message: describeError(error, `Could not update stock for ${sku}.`),
      });
      await refreshWorkspace();
    } finally {
      setPendingSkus((prev) => {
        const next = new Set(prev);
        next.delete(sku);
        return next;
      });
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (isSavingProduct) return;

    const sku = newSku.trim().toUpperCase();
    const name = newName.trim();
    if (!sku || !name) return;

    const price = newPrice.trim() === '' ? 0 : Number.parseFloat(newPrice);
    const qty = newQty.trim() === '' ? 0 : Number.parseInt(newQty, 10);
    if (!Number.isFinite(price) || price < 0) {
      setAddError('Price must be 0 or greater.');
      return;
    }
    if (!Number.isInteger(qty) || qty < 0) {
      setAddError('Stock quantity must be a whole number of 0 or more.');
      return;
    }

    const existing = products.find((p) => p.sku === sku);
    setIsSavingProduct(true);
    setAddError(null);
    setFeedback(null);
    try {
      const result = await upsertProduct({
        sku,
        name,
        specs: newSpecs.trim() || 'Standard spec',
        price_usd: price,
        stock_qty: qty,
        delivery_note: `Same-day Phnom Penh ($${state.deliveryFees.phnomPenh.toFixed(2)})`,
        // The form has no image field, so keep an existing product's image on upsert.
        image_url: existing?.image ?? null,
      });
      setProducts((prev) => {
        const exists = prev.some((p) => p.sku === result.product.sku);
        return exists
          ? prev.map((p) => (p.sku === result.product.sku ? result.product : p))
          : [result.product, ...prev];
      });
      setFeedback({
        tone: 'success',
        message: result.created
          ? `Added ${result.product.sku} to the catalog.`
          : `Updated ${result.product.sku} in the catalog.`,
      });
      setNewSku('');
      setNewName('');
      setNewSpecs('');
      setNewPrice('');
      setNewQty('');
      setEditingSku(null);
      setShowAdd(false);
      await refreshWorkspace();
    } catch (error) {
      setAddError(describeError(error, 'Could not save the product.'));
    } finally {
      setIsSavingProduct(false);
    }
  };

  const filterTabs: { value: StockFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'ready', label: 'In Stock' },
    { value: 'low', label: 'Low' },
    { value: 'oos', label: 'Out of Stock' },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0 xl:h-full xl:min-h-0 xl:overflow-hidden">
      {/* Top Header */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col">
          <h1 className="font-headline text-headline-md text-dark-on-surface">
            Catalog &amp; Stock (PostgreSQL)
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Source of truth for shop.match queries, USD prices, delivery notes, and photo embeddings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={toggleImportForm}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface font-label text-label-lg hover:border-dark-primary transition-colors duration-150 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Import API / CSV</span>
          </button>
          <button
            type="button"
            onClick={toggleAddForm}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity duration-150 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product SKU</span>
          </button>
        </div>
      </header>

      <main id="catalog" className="flex-1 flex flex-col gap-gutter-md p-gutter-xl xl:min-h-0 xl:overflow-hidden">
        {/* Summary Strip */}
        <section aria-label="Inventory summary" className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">Total SKUs</span>
            <span className="font-headline text-headline-md text-dark-on-surface tabular-nums">
              {showCounts ? totalCount : '—'}
            </span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Auto-Reply Ready (&gt;2)
            </span>
            <span className="font-headline text-headline-md text-success tabular-nums">
              {showCounts ? readyCount : '—'}
            </span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Low Stock (1–2)
            </span>
            <span className="font-headline text-headline-md text-warning tabular-nums">
              {showCounts ? lowCount : '—'}
            </span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Out of Stock (ask.owner)
            </span>
            <span className="font-headline text-headline-md text-dark-error tabular-nums">
              {showCounts ? oosCount : '—'}
            </span>
          </div>
        </section>

        {/* API Error Banner */}
        {loadError && (
          <div
            role="alert"
            className="rounded border border-dark-error bg-dark-error-container px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm"
          >
            <span className="font-body text-body-sm text-dark-on-error-container">{loadError}</span>
            <button
              type="button"
              onClick={() => setReloadToken((n) => n + 1)}
              disabled={isLoading}
              className="px-gutter-md py-gutter-xs rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        )}

        {/* Action Feedback */}
        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`rounded border px-gutter-md py-gutter-sm font-body text-body-sm ${
              feedback.tone === 'error'
                ? 'border-dark-error bg-dark-error-container text-dark-on-error-container'
                : 'border-success bg-success-container text-on-success-container'
            }`}
          >
            {feedback.message}
          </div>
        )}

        {/* Import Products & Stock from External API */}
        {showImport && (
          <section
            aria-label="Import products from API"
            className="rounded-md bg-dark-surface-container border border-dark-primary p-gutter-lg flex flex-col gap-gutter-md"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Import Stock (API / CSV)
                </h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  Upserts products and stock by SKU from an external JSON API or a local CSV file.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="font-label text-label-sm text-dark-on-surface-variant hover:text-dark-on-surface cursor-pointer"
              >
                Close
              </button>
            </div>

            <div role="tablist" aria-label="Import source" className="flex gap-gutter-sm">
              <button
                type="button"
                role="tab"
                aria-selected={importMode === 'api'}
                onClick={() => {
                  setImportMode('api');
                  setImportPreview(null);
                  setImportError(null);
                }}
                className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm border cursor-pointer ${
                  importMode === 'api'
                    ? 'bg-dark-primary-container text-dark-on-primary-container border-dark-primary'
                    : 'bg-dark-surface-container-low text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary'
                }`}
              >
                From API URL
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={importMode === 'csv'}
                onClick={() => {
                  setImportMode('csv');
                  setImportPreview(null);
                  setImportError(null);
                }}
                className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm border cursor-pointer ${
                  importMode === 'csv'
                    ? 'bg-dark-primary-container text-dark-on-primary-container border-dark-primary'
                    : 'bg-dark-surface-container-low text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary'
                }`}
              >
                Upload CSV File
              </button>
            </div>

            {importMode === 'api' ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                <div className="md:col-span-3 flex flex-col gap-1">
                  <label
                    htmlFor="import-api-url"
                    className="font-label text-label-sm text-dark-on-surface-variant"
                  >
                    API Endpoint URL (JSON)
                  </label>
                  <input
                    id="import-api-url"
                    type="url"
                    value={importUrl}
                    onChange={(e) => {
                      setImportUrl(e.target.value);
                      setImportPreview(null);
                    }}
                    placeholder="https://supplier.example.com/api/products"
                    className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="import-auth-header"
                    className="font-label text-label-sm text-dark-on-surface-variant"
                  >
                    Auth Header Name (optional)
                  </label>
                  <input
                    id="import-auth-header"
                    type="text"
                    value={importAuthHeader}
                    onChange={(e) => setImportAuthHeader(e.target.value)}
                    placeholder="Authorization or X-API-Key"
                    className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
                  />
                </div>

                <div className="md:col-span-2 flex flex-col gap-1">
                  <label
                    htmlFor="import-auth-token"
                    className="font-label text-label-sm text-dark-on-surface-variant"
                  >
                    Auth Header Value (optional, never saved)
                  </label>
                  <input
                    id="import-auth-token"
                    type="password"
                    value={importAuthToken}
                    onChange={(e) => setImportAuthToken(e.target.value)}
                    placeholder="Bearer ... or API key"
                    className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="import-csv-file"
                  className="font-label text-label-sm text-dark-on-surface-variant"
                >
                  Select CSV File (.csv, max 2 MB)
                </label>
                <input
                  id="import-csv-file"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleCsvFileChange(e.target.files?.[0])}
                  className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-body text-body-sm file:mr-3 file:px-3 file:py-1 file:rounded-sm file:border-0 file:bg-dark-primary-container file:text-dark-on-primary-container file:font-label file:text-label-sm file:cursor-pointer"
                />
                <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                  Columns: sku, name, specs, price_usd, stock_qty, delivery_note, image_url
                  {csvFileName ? ` · Loaded: ${csvFileName}` : ''}
                </p>
              </div>
            )}

            {importError && (
              <p
                role="alert"
                className="rounded-sm border border-dark-error bg-dark-error-container px-gutter-sm py-gutter-xs font-body text-body-sm text-dark-on-error-container"
              >
                {importError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => void runImport(true)}
                className="px-gutter-md py-gutter-xs rounded border border-dark-outline-variant bg-dark-surface-container-high text-dark-on-surface font-label text-label-lg hover:border-dark-primary cursor-pointer disabled:opacity-50"
              >
                {isImporting ? 'Fetching…' : 'Preview Items'}
              </button>
              <button
                type="button"
                disabled={isImporting || (importPreview !== null && importPreview.items.length === 0)}
                onClick={() => void runImport(false)}
                className="px-gutter-md py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {isImporting ? 'Syncing…' : 'Import & Sync Stock'}
              </button>
            </div>

            {importPreview && (
              <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-dark-outline-variant">
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  Ready to import <strong className="text-dark-on-surface">{importPreview.items.length}</strong> product(s)
                  {importPreview.skipped_count > 0 ? ` (${importPreview.skipped_count} invalid skipped)` : ''}.
                </p>
                {importPreview.skipped_count > 0 && formatImportDiagnostics(importPreview) && (
                  <p className="font-body text-body-sm text-warning">
                    {formatImportDiagnostics(importPreview)}
                  </p>
                )}
                {importPreview.items.length > 0 && (
                  <div className="overflow-x-auto max-h-56 overflow-y-auto rounded-sm border border-dark-outline-variant">
                    <table className="w-full text-left font-body text-body-sm">
                      <thead className="bg-dark-surface-container-low text-dark-on-surface-variant">
                        <tr>
                          <th className="px-3 py-1.5 font-label text-label-sm">SKU</th>
                          <th className="px-3 py-1.5 font-label text-label-sm">Name</th>
                          <th className="px-3 py-1.5 font-label text-label-sm">Price</th>
                          <th className="px-3 py-1.5 font-label text-label-sm">Stock</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.items.slice(0, 50).map((item) => (
                          <tr key={item.sku} className="border-t border-dark-outline-variant">
                            <td className="px-3 py-1.5 font-mono text-mono-sm text-dark-primary">
                              {item.sku}
                            </td>
                            <td className="px-3 py-1.5 text-dark-on-surface">{item.name}</td>
                            <td className="px-3 py-1.5 font-mono text-mono-sm tabular-nums">
                              ${item.price_usd.toFixed(2)}
                            </td>
                            <td className="px-3 py-1.5 font-mono text-mono-sm tabular-nums">
                              {item.stock_qty}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Inline Add Product SKU Form */}
        {showAdd && (
          <form
            onSubmit={handleAdd}
            aria-label="Add product SKU"
            className="rounded-md bg-dark-surface-container border border-dark-primary p-gutter-lg flex flex-col gap-gutter-md"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-md text-dark-on-surface">
                {editingSku ? `Edit Product ${editingSku}` : 'Add New Product SKU'}
              </h2>
              <button
                type="button"
                onClick={resetProductForm}
                disabled={isSavingProduct}
                className="font-label text-label-sm text-dark-on-surface-variant hover:text-dark-on-surface disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Cancel
              </button>
            </div>
            {addError && (
              <p
                role="alert"
                className="rounded-sm border border-dark-error bg-dark-error-container px-gutter-sm py-gutter-xs font-body text-body-sm text-dark-on-error-container"
              >
                {addError}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-gutter-sm">
              <input
                type="text"
                required
                pattern="[A-Za-z0-9][A-Za-z0-9._\-]*"
                maxLength={64}
                title="Use letters, numbers, dots, underscores, or hyphens; start with a letter or number."
                aria-label="SKU"
                disabled={isSavingProduct || editingSku !== null}
                value={newSku}
                onChange={(e) => setNewSku(e.target.value)}
                placeholder="SKU (e.g. KEY-K2-PRO)"
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              />
              <input
                type="text"
                required
                maxLength={200}
                aria-label="Product name"
                disabled={isSavingProduct}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Product Name"
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-body text-body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              />
              <input
                type="text"
                maxLength={500}
                aria-label="Specs"
                disabled={isSavingProduct}
                value={newSpecs}
                onChange={(e) => setNewSpecs(e.target.value)}
                placeholder="Specs"
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-body text-body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              />
              <input
                type="number"
                min="0"
                max="99999999.99"
                step="0.01"
                aria-label="Price in USD"
                disabled={isSavingProduct}
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="Price USD"
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              />
              <input
                type="number"
                min="0"
                step="1"
                aria-label="Stock quantity"
                disabled={isSavingProduct}
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                placeholder="Stock Qty"
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isSavingProduct}
                className="px-gutter-md py-gutter-xs rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSavingProduct ? 'Saving…' : 'Save SKU'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Filter Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search SKU or product name"
              placeholder="Search SKU, name, or specs..."
              className="w-full sm:w-72 px-gutter-md py-gutter-xs rounded bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface placeholder:text-dark-on-surface-variant font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
            />
            <div className="inline-flex items-center p-1 rounded bg-dark-surface-container border border-dark-outline-variant gap-gutter-xs">
              {filterTabs.map((tab) => {
                const active = stockFilter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setStockFilter(tab.value)}
                    className={`px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-dark-primary-container text-dark-on-primary-container'
                        : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            {selectedSkus.size > 0 && (
              <div className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-dark-surface-container-high border border-dark-primary">
                <span className="font-mono text-label-sm text-dark-on-surface tabular-nums">
                  {selectedSkus.size} selected
                </span>
                {isConfirmingBulkDelete ? (
                  <>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void handleBulkDelete()}
                      className="px-2 py-0.5 rounded-sm bg-dark-error text-dark-on-error font-label text-label-sm cursor-pointer disabled:opacity-50"
                    >
                      {isDeleting ? 'Deleting…' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setIsConfirmingBulkDelete(false)}
                      className="px-2 py-0.5 rounded-sm border border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setIsConfirmingBulkDelete(true)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-dark-error-container text-dark-on-error-container font-label text-label-sm hover:opacity-90 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Selected</span>
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={clearSelection}
                      className="px-2 py-0.5 rounded-sm text-dark-on-surface-variant hover:text-dark-on-surface font-label text-label-sm cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
            Showing {filtered.length} of {totalCount} · products
          </span>
        </div>

        {/* Products Table (scrolls independently on desktop) */}
        <div
          className="flex-1 min-h-0 max-h-[65vh] xl:max-h-none rounded-md bg-dark-surface-container border border-dark-outline-variant overflow-auto"
          aria-busy={isLoading}
        >
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-dark-surface-container-low">
              <tr className="border-b border-dark-outline-variant">
                <th className="w-10 px-gutter-md py-gutter-sm">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={isAllVisibleSelected}
                    disabled={visibleSkus.length === 0}
                    onChange={toggleSelectAllVisible}
                    aria-label={isAllVisibleSelected ? 'Deselect all visible products' : 'Select all visible products'}
                    className="w-4 h-4 accent-dark-primary cursor-pointer disabled:opacity-40"
                  />
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                  SKU
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                  Product &amp; Specs
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                  Price (USD)
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                  Stock Qty
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                  Bot Routing (check.sure)
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                  Delivery Note
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dark-outline-variant">
              {isInitialLoading && (
                <tr>
                  <td
                    colSpan={8}
                    role="status"
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-dark-on-surface-variant"
                  >
                    Loading catalog from the API…
                  </td>
                </tr>
              )}
              {isCatalogUnavailable && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-dark-on-surface-variant"
                  >
                    Catalog unavailable. Use Retry to load products from the API.
                  </td>
                </tr>
              )}
              {isEmptyCatalog && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-dark-on-surface-variant"
                  >
                    No products in the catalog yet. Add a Product SKU to get started.
                  </td>
                </tr>
              )}
              {hasNoFilterMatches && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-dark-on-surface-variant"
                  >
                    No SKUs match the current search or stock filter.
                  </td>
                </tr>
              )}
              {!isInitialLoading &&
                !isCatalogUnavailable &&
                filtered.map((product) => {
                  const isPending = pendingSkus.has(product.sku);
                  const isSelected = selectedSkus.has(product.sku);
                  const isConfirmingDelete = confirmDeleteSku === product.sku;
                  const qtyTone =
                    product.qty === 0
                      ? 'text-dark-error'
                      : product.qty <= 2
                        ? 'text-warning'
                        : 'text-success';
                  const badgeClass =
                    product.qty === 0
                      ? 'bg-dark-error-container text-dark-on-error-container'
                      : product.qty <= 2
                        ? 'bg-warning-container text-on-warning-container'
                        : 'bg-success-container text-on-success-container';
                  const badgeLabel =
                    product.qty === 0
                      ? '0 Stock -> ask.owner'
                      : product.qty <= 2
                        ? 'Low Stock · Alert'
                        : 'Auto-Reply Ready';

                  return (
                    <tr
                      key={product.sku}
                      className={isSelected ? 'bg-dark-surface-container-high/50' : undefined}
                    >
                      <td className="px-gutter-md py-gutter-sm">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectSku(product.sku)}
                          aria-label={`Select ${product.name}`}
                          className="w-4 h-4 accent-dark-primary cursor-pointer"
                        />
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-info whitespace-nowrap">
                        {product.sku}
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <div className="flex items-center gap-gutter-sm">
                          <ProductThumb
                            src={product.image}
                            alt={product.name}
                            className="w-10 h-8"
                          />
                          <div className="flex flex-col">
                            <span className="font-label text-label-md text-dark-on-surface whitespace-nowrap">
                              {product.name}
                            </span>
                            <span className="font-body text-body-sm text-dark-on-surface-variant whitespace-nowrap">
                              {product.specs}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-dark-on-surface tabular-nums whitespace-nowrap">
                        ${product.price.toFixed(2)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                        <div className="inline-flex items-center gap-gutter-xs">
                          <button
                            type="button"
                            onClick={() => void handleAdjustStock(product.sku, -1)}
                            disabled={isPending || product.qty <= 0}
                            aria-label={`Decrease ${product.name} stock`}
                            className="w-6 h-6 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            -
                          </button>
                          <span
                            className={`w-8 text-center font-mono text-mono-sm tabular-nums ${qtyTone}`}
                          >
                            {product.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleAdjustStock(product.sku, 1)}
                            disabled={isPending}
                            aria-label={`Increase ${product.name} stock`}
                            className="w-6 h-6 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                        <span
                          className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${badgeClass}`}
                        >
                          {badgeLabel}
                        </span>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-dark-on-surface-variant whitespace-nowrap">
                        {product.deliveryNote}
                      </td>
                      <td className="px-gutter-md py-gutter-sm whitespace-nowrap text-right">
                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteSingle(product.sku)}
                              className="px-2 py-0.5 rounded-sm bg-dark-error text-dark-on-error font-label text-label-sm cursor-pointer disabled:opacity-50"
                            >
                              {isDeleting ? '…' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteSku(null)}
                              className="px-2 py-0.5 rounded-sm border border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm cursor-pointer disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditProduct(product)}
                              aria-label={`Edit ${product.name}`}
                              title={`Edit ${product.name}`}
                              className="p-1.5 rounded-sm text-dark-on-surface-variant hover:text-dark-primary hover:bg-dark-surface-container-high cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSku(product.sku)}
                              aria-label={`Delete ${product.name}`}
                              title={`Delete ${product.name}`}
                              className="p-1.5 rounded-sm text-dark-on-surface-variant hover:text-dark-error hover:bg-dark-surface-container-high cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
