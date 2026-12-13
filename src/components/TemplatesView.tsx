import { useState } from 'react';
import { ArrowRight, CheckCircle2, Download, Eye, X } from 'lucide-react';
import { TEMPLATE_MARKETPLACE } from '../data/catalog.ts';
import type { TemplateItem, WorkflowRecord } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface TemplatesViewProps {
  onImportTemplate: (wf: WorkflowRecord) => Promise<void>;
}

const CATEGORIES: Array<'All' | TemplateItem['category']> = [
  'All',
  'Social Media Automation',
  'AI Automation',
  'Email Automation',
  'Business Automation',
  'Productivity',
  'Data Management',
  'Developer Tools',
];

export function TemplatesView({ onImportTemplate }: TemplatesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | TemplateItem['category']>('All');
  const [previewItem, setPreviewItem] = useState<TemplateItem | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);

  const visible =
    selectedCategory === 'All'
      ? TEMPLATE_MARKETPLACE
      : TEMPLATE_MARKETPLACE.filter((t) => t.category === selectedCategory);

  const handleImport = async (tpl: TemplateItem) => {
    setImportingId(tpl.id);
    soundEngine.click();
    try {
      await onImportTemplate({
        id: `wf_${Date.now().toString(36)}`,
        ownerId: '',
        name: tpl.name,
        description: tpl.description,
        status: 'draft',
        version: 1,
        nodes: tpl.nodes,
        edges: tpl.edges,
        variables: tpl.variables || {},
        runCount: 0,
        lastRunStatus: 'none',
      });
      soundEngine.success();
      setPreviewItem(null);
    } catch {
      soundEngine.error();
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-6">
      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-200/60 dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              soundEngine.click();
              setSelectedCategory(cat);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              selectedCategory === cat
                ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Template Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {visible.map((tpl) => (
          <div
            key={tpl.id}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-2.5">
              <div className="text-xs font-medium text-cyan-600 dark:text-cyan-400">
                {tpl.category} · <span className="tabular-nums">{tpl.nodes.length} steps</span>
              </div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {tpl.name}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {tpl.description}
              </p>
              <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">
                Requires: <span className="text-slate-700 dark:text-slate-300">{tpl.requiredIntegrations.join(' · ')}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.click();
                  setPreviewItem(tpl);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview
              </button>
              <button
                type="button"
                disabled={importingId === tpl.id}
                onClick={() => void handleImport(tpl)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {importingId === tpl.id ? 'Importing...' : 'Import'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Preview & Setup Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-xl w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-cyan-500">{previewItem.category}</div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  {previewItem.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {previewItem.description}
            </p>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Pipeline Nodes
              </div>
              <div className="space-y-2">
                {previewItem.nodes.map((node, i) => (
                  <div
                    key={node.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B2D] text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-cyan-500 font-semibold tabular-nums">{i + 1}.</span>
                      <span className="font-semibold text-slate-900 dark:text-white">{node.data.label}</span>
                      <span className="text-slate-500 dark:text-slate-400">· {node.data.category}</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Configuration Instructions
              </div>
              <ul className="space-y-1.5">
                {previewItem.setupInstructions.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-cyan-500 shrink-0 mt-0.5" />
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleImport(previewItem)}
                className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer"
              >
                Import into Builder
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
