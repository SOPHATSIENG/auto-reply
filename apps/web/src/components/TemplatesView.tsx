import { FormEvent, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DeliveryFees, Product, SynonymRule, TemplateKey } from '../types';
import {
  interpolateTemplate,
  matchMessageToProduct,
  useShopBot,
} from '../context/ShopBotContext';
import {
  ApiClientError,
  createSynonym,
  deleteSynonym,
  fetchWorkspace,
  saveTemplatesAndFees,
  type ReplyTemplates,
} from '../lib/api';

interface Feedback {
  tone: 'success' | 'error';
  message: string;
}

function describeLoadError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return 'Could not load templates and settings from the API.';
}

function describeSaveConfigurationError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === 'validation_error') {
      return 'Could not save templates and delivery rules. Keep Khmer and English text non-empty, use only {{product_name}}, {{stock_qty}}, {{price_usd}}, and {{delivery_note}} placeholders, and enter fees of 0 or greater with at most 2 decimal places. Nothing was saved.';
    }
    return error.message;
  }
  return 'Could not save templates and delivery rules.';
}

function describeAddSynonymError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === 'validation_error') {
      return 'Enter at least one phrase term (separate alternatives with "/" or ",") and a valid target SKU.';
    }
    if (error.code === 'product_not_found') {
      return `${error.message} Add the product in Catalog first or use an existing SKU.`;
    }
    return error.message;
  }
  return 'Could not add the synonym rule.';
}

function describeDeleteSynonymError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return 'Could not remove the synonym rule.';
}

export function TemplatesView() {
  const { refreshWorkspace } = useShopBot();
  const [currentTpl, setCurrentTpl] = useState<TemplateKey>('instock');
  const [draftTemplates, setDraftTemplates] = useState<ReplyTemplates | null>(null);
  const [draftFees, setDraftFees] = useState<DeliveryFees | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [synonyms, setSynonyms] = useState<SynonymRule[]>([]);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.85);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<Feedback | null>(null);

  const [showAddSyn, setShowAddSyn] = useState(false);
  const [newPhrase, setNewPhrase] = useState('');
  const [newSynSku, setNewSynSku] = useState('');
  const [isAddingSyn, setIsAddingSyn] = useState(false);
  const [synFormError, setSynFormError] = useState<string | null>(null);
  const [synFeedback, setSynFeedback] = useState<Feedback | null>(null);
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(new Set());
  const [testPhrase, setTestPhrase] = useState('មានម៉ៅឥតខ្សែអត់');

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    fetchWorkspace()
      .then((workspace) => {
        if (cancelled) return;
        setDraftTemplates(workspace.templates);
        setDraftFees(workspace.deliveryFees);
        setConfidenceThreshold(workspace.confidenceThreshold);
        setSynonyms(workspace.synonyms);
        setProducts(workspace.products);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(describeLoadError(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const isReady = draftTemplates !== null && draftFees !== null;
  const isInitialLoading = isLoading && !isReady;
  const isUnavailable = !isLoading && !isReady && Boolean(loadError);

  const mxProduct = products.find((p) => p.sku === 'MX-MASTER-3') ?? {
    name: 'Logitech MX Master 3',
    qty: 4,
    price: 99.0,
    deliveryNote: '',
  };

  const previewKh =
    draftTemplates && draftFees
      ? interpolateTemplate(
          draftTemplates[currentTpl].kh,
          {
            ...mxProduct,
            deliveryNote: `Same-day Phnom Penh ($${draftFees.phnomPenh.toFixed(2)})`,
          },
          draftFees.phnomPenh
        )
      : '';
  const previewEn =
    draftTemplates && draftFees
      ? interpolateTemplate(
          draftTemplates[currentTpl].en,
          {
            ...mxProduct,
            deliveryNote: `Same-day Phnom Penh ($${draftFees.phnomPenh.toFixed(2)})`,
          },
          draftFees.phnomPenh
        )
      : '';

  const testMatch = matchMessageToProduct(testPhrase, products, synonyms);
  // Known gap preserved: the prototype tester ignores stock and only checks the confidence gate.
  const isTestAutoReady =
    testMatch.product != null && testMatch.confidence >= confidenceThreshold;

  const updateDraftTemplate = (field: 'kh' | 'en', value: string) => {
    setDraftTemplates((prev) =>
      prev ? { ...prev, [currentTpl]: { ...prev[currentTpl], [field]: value } } : prev
    );
    setSaveFeedback(null);
  };

  const updateDraftFee = (field: keyof DeliveryFees, rawValue: string) => {
    const parsed = Number.parseFloat(rawValue);
    setDraftFees((prev) =>
      prev ? { ...prev, [field]: Math.max(0, Number.isFinite(parsed) ? parsed : 0) } : prev
    );
    setSaveFeedback(null);
  };

  const handleSaveTemplates = async () => {
    if (isSaving || !draftTemplates || !draftFees) return;
    setIsSaving(true);
    setSaveFeedback(null);

    try {
      // Templates and delivery fees are validated and written in one transaction so a bad fee can
      // never leave templates half-saved.
      const saved = await saveTemplatesAndFees(draftTemplates, draftFees);
      setDraftTemplates(saved.templates);
      setDraftFees(saved.deliveryFees);
      setConfidenceThreshold(saved.confidenceThreshold);
      setSaveFeedback({ tone: 'success', message: 'Templates & delivery rules saved.' });
      await refreshWorkspace();
    } catch (error) {
      setSaveFeedback({ tone: 'error', message: describeSaveConfigurationError(error) });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddSyn = async (e: FormEvent) => {
    e.preventDefault();
    if (isAddingSyn) return;
    const phrase = newPhrase.trim();
    const sku = newSynSku.trim().toUpperCase();
    if (!phrase || !sku) {
      setSynFormError('Enter a customer phrase and a target SKU.');
      return;
    }

    setIsAddingSyn(true);
    setSynFormError(null);
    setSynFeedback(null);
    try {
      const created = await createSynonym(phrase, sku);
      setSynonyms((prev) => [created, ...prev]);
      setNewPhrase('');
      setNewSynSku('');
      setShowAddSyn(false);
      setSynFeedback({ tone: 'success', message: `Added synonym rule for ${created.sku}.` });
      await refreshWorkspace();
    } catch (error) {
      setSynFormError(describeAddSynonymError(error));
    } finally {
      setIsAddingSyn(false);
    }
  };

  const handleDeleteSyn = async (id: string) => {
    if (deletingIds.has(id)) return;
    setDeletingIds((prev) => new Set(prev).add(id));
    setSynFeedback(null);
    try {
      await deleteSynonym(id);
      setSynonyms((prev) => prev.filter((syn) => syn.id !== id));
      setSynFeedback({ tone: 'success', message: 'Synonym rule removed.' });
      await refreshWorkspace();
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'synonym_not_found') {
        setSynonyms((prev) => prev.filter((syn) => syn.id !== id));
        setSynFeedback({
          tone: 'error',
          message: 'That synonym rule was already removed on the server.',
        });
        await refreshWorkspace();
      } else {
        setSynFeedback({ tone: 'error', message: describeDeleteSynonymError(error) });
      }
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const tplTabs: { key: TemplateKey; label: string }[] = [
    { key: 'instock', label: 'In-Stock' },
    { key: 'oos', label: 'Out of Stock' },
    { key: 'payment', label: 'ABA / KHQR' },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col">
          <h1 className="font-headline text-headline-md text-dark-on-surface">
            Khmer/English Reply Templates &amp; AI Synonyms
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Tune bilingual reply.write tone, delivery fee rules, and local nicknames so voice.decode
            + shop.match hit higher confidence.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSynFormError(null);
            setShowAddSyn((prev) => !prev);
          }}
          disabled={!isReady || isAddingSyn}
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" />
          <span>Add Synonym Rule</span>
        </button>
      </header>

      <main id="templates" className="p-gutter-xl flex flex-col gap-gutter-xl">
        {/* Summary Strip */}
        <section
          aria-label="AI templates summary"
          className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md"
        >
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Bilingual Templates
            </span>
            <span className="font-headline text-headline-md text-dark-on-surface tabular-nums">
              {isReady ? '3' : '—'}
            </span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Active Synonym Rules
            </span>
            <span className="font-headline text-headline-md text-dark-primary tabular-nums">
              {isReady ? synonyms.length : '—'}
            </span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Avg shop.match Score
            </span>
            <span className="font-headline text-headline-md text-success tabular-nums">0.91</span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Delivery Base Fee
            </span>
            <span className="font-headline text-headline-md text-dark-on-surface tabular-nums">
              {draftFees ? `$${draftFees.phnomPenh.toFixed(2)}` : '—'}
            </span>
          </div>
        </section>

        {isInitialLoading && (
          <section
            role="status"
            aria-busy="true"
            className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg font-body text-body-sm text-dark-on-surface-variant"
          >
            Loading reply templates, delivery rules, and synonyms from the API…
          </section>
        )}

        {isUnavailable && (
          <section
            role="alert"
            className="rounded-md border border-dark-error bg-dark-error-container p-gutter-lg flex flex-col items-start gap-gutter-sm"
          >
            <h2 className="font-headline text-title-md text-dark-on-error-container">
              Templates unavailable
            </h2>
            <p className="font-body text-body-sm text-dark-on-error-container">{loadError}</p>
            <button
              type="button"
              onClick={() => setReloadToken((n) => n + 1)}
              disabled={isLoading}
              className="px-gutter-md py-gutter-xs rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? 'Retrying…' : 'Retry'}
            </button>
          </section>
        )}

        {draftTemplates && draftFees && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
            {/* Left: Bilingual Reply Templates */}
            <section
              aria-label="Bilingual reply templates"
              className="xl:col-span-6 rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  reply.write Templates
                </h2>
                <div className="inline-flex items-center p-1 rounded bg-dark-surface-container-low border border-dark-outline-variant gap-gutter-xs">
                  {tplTabs.map((tab) => {
                    const active = currentTpl === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setCurrentTpl(tab.key)}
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
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label
                  htmlFor="tpl-khmer"
                  className="font-label text-label-sm text-dark-on-surface-variant"
                >
                  Khmer Template (khmer-text)
                </label>
                <textarea
                  id="tpl-khmer"
                  rows={2}
                  maxLength={2000}
                  disabled={isSaving}
                  value={draftTemplates[currentTpl].kh}
                  onChange={(e) => updateDraftTemplate('kh', e.target.value)}
                  className="khmer-text w-full px-gutter-md py-gutter-sm rounded bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label
                  htmlFor="tpl-english"
                  className="font-label text-label-sm text-dark-on-surface-variant"
                >
                  English Fallback Template
                </label>
                <textarea
                  id="tpl-english"
                  rows={2}
                  maxLength={2000}
                  disabled={isSaving}
                  value={draftTemplates[currentTpl].en}
                  onChange={(e) => updateDraftTemplate('en', e.target.value)}
                  className="w-full px-gutter-md py-gutter-sm rounded bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                />
              </div>

              {/* Live Rendered Preview */}
              <div className="rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-info">
                  Live Preview (MX-MASTER-3 · ${mxProduct.price.toFixed(2)})
                </span>
                <p className="khmer-text font-body text-body-md text-dark-on-surface">{previewKh}</p>
                <p className="font-body text-body-sm text-dark-on-surface-variant">{previewEn}</p>
              </div>

              {/* Delivery Fee Rules */}
              <div className="border-t border-dark-outline-variant pt-gutter-md flex flex-col gap-gutter-sm">
                <span className="font-label text-label-md text-dark-on-surface">
                  Delivery Fee Rules
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                  <div className="flex flex-col gap-gutter-xs">
                    <label
                      htmlFor="fee-pp"
                      className="font-label text-label-sm text-dark-on-surface-variant"
                    >
                      Phnom Penh ($)
                    </label>
                    <input
                      id="fee-pp"
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={isSaving}
                      value={draftFees.phnomPenh}
                      onChange={(e) => updateDraftFee('phnomPenh', e.target.value)}
                      className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label
                      htmlFor="fee-prov"
                      className="font-label text-label-sm text-dark-on-surface-variant"
                    >
                      Province ($)
                    </label>
                    <input
                      id="fee-prov"
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={isSaving}
                      value={draftFees.province}
                      onChange={(e) => updateDraftFee('province', e.target.value)}
                      className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label
                      htmlFor="fee-free"
                      className="font-label text-label-sm text-dark-on-surface-variant"
                    >
                      Free Over ($)
                    </label>
                    <input
                      id="fee-free"
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={isSaving}
                      value={draftFees.freeOver}
                      onChange={(e) => updateDraftFee('freeOver', e.target.value)}
                      className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                    />
                  </div>
                </div>
                {saveFeedback && (
                  <p
                    role={saveFeedback.tone === 'error' ? 'alert' : 'status'}
                    className={`rounded-sm border px-gutter-sm py-gutter-xs font-body text-body-sm ${
                      saveFeedback.tone === 'error'
                        ? 'border-dark-error bg-dark-error-container text-dark-on-error-container'
                        : 'border-success bg-success-container text-on-success-container'
                    }`}
                  >
                    {saveFeedback.message}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs">
                  <span className="font-body text-body-sm text-dark-on-surface-variant">
                    Templates and delivery fees save together in one transaction.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSaveTemplates()}
                    disabled={isSaving}
                    className="px-gutter-md py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isSaving ? 'Saving…' : 'Save Templates'}
                  </button>
                </div>
              </div>
            </section>

            {/* Right: AI Synonyms & Phrase Matcher */}
            <section
              aria-label="AI synonyms and phrase tester"
              className="xl:col-span-6 rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Local Nicknames &amp; AI Synonyms
                </h2>
                <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                  voice.decode -&gt; shop.match
                </span>
              </div>

              {showAddSyn && (
                <form
                  onSubmit={(e) => void handleAddSyn(e)}
                  className="rounded bg-dark-surface-container-low border border-dark-primary p-gutter-md flex flex-col gap-gutter-sm"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                    <input
                      type="text"
                      required
                      maxLength={500}
                      aria-label="Customer phrase (Khmer or English)"
                      disabled={isAddingSyn}
                      value={newPhrase}
                      onChange={(e) => setNewPhrase(e.target.value)}
                      placeholder="Customer phrase (Khmer/EN)"
                      className="khmer-text px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-body text-body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                    />
                    <input
                      type="text"
                      required
                      maxLength={64}
                      aria-label="Target SKU"
                      disabled={isAddingSyn}
                      value={newSynSku}
                      onChange={(e) => setNewSynSku(e.target.value)}
                      placeholder="Target SKU (e.g. MX-MASTER-3)"
                      className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                    />
                    <div className="flex gap-gutter-xs">
                      <button
                        type="submit"
                        disabled={isAddingSyn}
                        className="flex-1 px-gutter-sm py-gutter-xs rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isAddingSyn ? 'Saving…' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSynFormError(null);
                          setShowAddSyn(false);
                        }}
                        disabled={isAddingSyn}
                        className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-high text-dark-on-surface-variant font-label text-label-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                  {synFormError && (
                    <p
                      role="alert"
                      className="rounded-sm border border-dark-error bg-dark-error-container px-gutter-sm py-gutter-xs font-body text-body-sm text-dark-on-error-container"
                    >
                      {synFormError}
                    </p>
                  )}
                </form>
              )}

              {synFeedback && (
                <p
                  role={synFeedback.tone === 'error' ? 'alert' : 'status'}
                  className={`rounded-sm border px-gutter-sm py-gutter-xs font-body text-body-sm ${
                    synFeedback.tone === 'error'
                      ? 'border-dark-error bg-dark-error-container text-dark-on-error-container'
                      : 'border-success bg-success-container text-on-success-container'
                  }`}
                >
                  {synFeedback.message}
                </p>
              )}

              {/* Synonyms Table */}
              <div className="rounded bg-dark-surface-container-low border border-dark-outline-variant overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-dark-outline-variant">
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Customer Phrase
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Target SKU
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Boost
                      </th>
                      <th className="px-gutter-md py-gutter-sm w-10" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-outline-variant">
                    {synonyms.length === 0 && (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-dark-on-surface-variant"
                        >
                          No synonym rules yet. Add a Synonym Rule to map a local phrase to a
                          catalog SKU.
                        </td>
                      </tr>
                    )}
                    {synonyms.map((syn) => {
                      const isDeleting = deletingIds.has(syn.id);
                      return (
                        <tr key={syn.id}>
                          <td className="px-gutter-md py-gutter-sm khmer-text font-body text-body-md text-dark-on-surface">
                            {syn.label}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-info whitespace-nowrap">
                            {syn.sku}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-success tabular-nums whitespace-nowrap">
                            +{syn.boost.toFixed(2)}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right">
                            <button
                              type="button"
                              onClick={() => void handleDeleteSyn(syn.id)}
                              disabled={isDeleting}
                              aria-label={`Remove ${syn.label}`}
                              className="p-1 rounded text-dark-on-surface-variant hover:text-dark-error cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Live Phrase Matcher Tester */}
              <div className="rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                <label
                  htmlFor="test-phrase-input"
                  className="font-label text-label-md text-dark-on-surface"
                >
                  Test Voice / Chat Phrase
                </label>
                <input
                  id="test-phrase-input"
                  type="text"
                  value={testPhrase}
                  onChange={(e) => setTestPhrase(e.target.value)}
                  placeholder="Type Khmer or English phrase..."
                  className="khmer-text w-full px-gutter-md py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
                />
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-mono text-mono-sm text-info">
                    {testMatch.product
                      ? `Matched: ${testMatch.product.sku}`
                      : 'No exact synonym match'}
                  </span>
                  <span
                    className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                      isTestAutoReady
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {isTestAutoReady
                      ? `${testMatch.confidence.toFixed(2)} · Auto-Reply Ready`
                      : `${testMatch.confidence.toFixed(2)} -> ask.owner`}
                  </span>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
