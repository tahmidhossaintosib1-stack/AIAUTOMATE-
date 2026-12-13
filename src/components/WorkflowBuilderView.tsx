import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  addEdge,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import {
  AlertCircle,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  GitBranch,
  Globe2,
  LayoutGrid,
  Mail,
  MessageSquare,
  Play,
  Plus,
  Save,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Webhook,
  Workflow as WorkflowIcon,
  XCircle,
} from 'lucide-react';
import { NODE_CATALOG } from '../data/catalog.ts';
import { authFetch } from '../lib/firebase.ts';
import type {
  CanvasNodeData,
  NodeCategory,
  SerializedEdge,
  SerializedNode,
  StepLogItem,
  WorkflowRecord,
} from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface WorkflowBuilderViewProps {
  workflow: WorkflowRecord;
  workflows: WorkflowRecord[];
  onSelectWorkflow: (wf: WorkflowRecord) => void;
  onSaveWorkflow: (wf: WorkflowRecord) => Promise<void>;
  onRecordExecution: (params: {
    workflowId: string;
    workflowName: string;
    triggerType: string;
    status: 'success' | 'failed';
    durationMs: number;
    logs: StepLogItem[];
    errorMessage?: string;
  }) => Promise<void>;
}

const CATEGORIES: NodeCategory[] = [
  'Trigger',
  'AI',
  'Social Media',
  'Communication',
  'Action',
  'Data',
  'Logic',
  'Scheduling',
  'API',
];

function getNodeIcon(nodeType: string, category: NodeCategory) {
  if (nodeType.includes('schedule') || category === 'Scheduling') return CalendarClock;
  if (nodeType.includes('webhook')) return Webhook;
  if (nodeType.includes('email') || nodeType.includes('gmail')) return Mail;
  if (category === 'AI') return Bot;
  if (category === 'Social Media') return Share2;
  if (category === 'Communication') return MessageSquare;
  if (nodeType === 'if_else' || category === 'Logic') return GitBranch;
  if (category === 'API') return Globe2;
  return WorkflowIcon;
}

const ACCENT_RING: Record<string, string> = {
  Trigger: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
  AI: 'text-violet-400 bg-violet-500/15 border-violet-500/30',
  'Social Media': 'text-pink-400 bg-pink-500/15 border-pink-500/30',
  Communication: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
  Action: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
  Data: 'text-teal-400 bg-teal-500/15 border-teal-500/30',
  Logic: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
  Scheduling: 'text-blue-400 bg-blue-500/15 border-blue-500/30',
  API: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30',
};

function FlowXNodeComponent({ data, selected }: NodeProps<Node<CanvasNodeData>>) {
  const Icon = getNodeIcon(data.nodeType, data.category);
  const badgeStyle = ACCENT_RING[data.category] || ACCENT_RING['Action'];
  const isCondition = data.nodeType === 'if_else';

  return (
    <div
      className={`min-w-[232px] max-w-[260px] rounded-2xl border px-3.5 py-3 transition-all bg-white dark:bg-[#141B2D] ${
        selected
          ? 'border-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.22)]'
          : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-400 dark:hover:border-slate-500'
      } ${data.enabled === false ? 'opacity-50' : ''}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-2.5 !h-2.5 !bg-cyan-400 !border-2 !border-[#0D111D]"
      />

      <div className="flex items-start gap-3">
        <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${badgeStyle}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            {data.category}
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            {data.label}
          </div>
          {data.subtitle && (
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {data.subtitle}
            </div>
          )}
        </div>
      </div>

      {data.lastStatus && data.lastStatus !== 'idle' && (
        <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px]">
          <span
            className={`inline-flex items-center gap-1 font-medium ${
              data.lastStatus === 'success'
                ? 'text-emerald-500'
                : data.lastStatus === 'failed'
                ? 'text-rose-500'
                : data.lastStatus === 'running'
                ? 'text-cyan-400'
                : 'text-slate-400'
            }`}
          >
            {data.lastStatus === 'success' && <CheckCircle2 className="w-3 h-3" />}
            {data.lastStatus === 'failed' && <XCircle className="w-3 h-3" />}
            {data.lastStatus === 'running' && <Sparkles className="w-3 h-3" />}
            {data.lastStatus === 'success'
              ? 'Success'
              : data.lastStatus === 'failed'
              ? 'Failed'
              : data.lastStatus === 'running'
              ? 'Running'
              : 'Skipped'}
          </span>
          {typeof data.lastDurationMs === 'number' && (
            <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {data.lastDurationMs}ms
            </span>
          )}
        </div>
      )}

      {isCondition ? (
        <>
          <Handle
            type="source"
            id="true"
            position={Position.Bottom}
            style={{ left: '30%' }}
            className="!w-2.5 !h-2.5 !bg-emerald-400 !border-2 !border-[#0D111D]"
          />
          <Handle
            type="source"
            id="false"
            position={Position.Bottom}
            style={{ left: '70%' }}
            className="!w-2.5 !h-2.5 !bg-rose-400 !border-2 !border-[#0D111D]"
          />
        </>
      ) : (
        <Handle
          type="source"
          position={Position.Bottom}
          className="!w-2.5 !h-2.5 !bg-violet-400 !border-2 !border-[#0D111D]"
        />
      )}
    </div>
  );
}

const nodeTypes = { flowxNode: FlowXNodeComponent };

export function WorkflowBuilderView({
  workflow,
  workflows,
  onSelectWorkflow,
  onSaveWorkflow,
  onRecordExecution,
}: WorkflowBuilderViewProps) {
  const [name, setName] = useState(workflow.name);
  const [status, setStatus] = useState<WorkflowRecord['status']>(workflow.status);
  const [version, setVersion] = useState(workflow.version);
  const [variablesText, setVariablesText] = useState(JSON.stringify(workflow.variables || {}, null, 2));
  const [nodes, setNodes] = useState<Node<CanvasNodeData>[]>(workflow.nodes as Node<CanvasNodeData>[]);
  const [edges, setEdges] = useState<Edge[]>(workflow.edges as Edge[]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(workflow.nodes[0]?.id ?? null);
  const [searchTerm, setSearchTerm] = useState('');
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({
    Trigger: true,
    AI: true,
    'Social Media': true,
    Communication: true,
    Logic: true,
    API: true,
  });

  const [configJsonText, setConfigJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [testingNode, setTestingNode] = useState(false);
  const [showVarsModal, setShowVarsModal] = useState(false);
  const [runLogs, setRunLogs] = useState<StepLogItem[]>([]);
  const [runSummary, setRunSummary] = useState<{ status: 'success' | 'failed'; message: string; durationMs: number } | null>(null);
  const [nodeTestOutput, setNodeTestOutput] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setName(workflow.name);
    setStatus(workflow.status);
    setVersion(workflow.version);
    setVariablesText(JSON.stringify(workflow.variables || {}, null, 2));
    setNodes(workflow.nodes as Node<CanvasNodeData>[]);
    setEdges(workflow.edges as Edge[]);
    setSelectedNodeId(workflow.nodes[0]?.id ?? null);
    setRunLogs([]);
    setRunSummary(null);
    setNodeTestOutput(null);
  }, [workflow.id]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  useEffect(() => {
    if (selectedNode) {
      setConfigJsonText(JSON.stringify(selectedNode.data.config || {}, null, 2));
      setJsonError(null);
      setNodeTestOutput(null);
    }
  }, [selectedNode?.id]);

  const onNodesChange: OnNodesChange<Node<CanvasNodeData>> = useCallback(
    (changes) => setNodes((nds) => changes.applyTo(nds)),
    []
  );

  const onEdgesChange: OnEdgesChange<Edge> = useCallback(
    (changes) => setEdges((eds) => changes.applyTo(eds)),
    []
  );

  const onConnect = useCallback((connection: Connection) => {
    soundEngine.click();
    setEdges((eds) =>
      addEdge(
        {
          ...connection,
          animated: true,
          ...(connection.sourceHandle === 'true'
            ? { label: 'True' }
            : connection.sourceHandle === 'false'
              ? { label: 'False' }
              : {}),
        },
        eds
      )
    );
  }, []);

  const addNodeToCanvas = (catalogNode: (typeof NODE_CATALOG)[number], pos?: { x: number; y: number }) => {
    soundEngine.click();
    const id = `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const yOffset = nodes.length * 140 + 60;
    const newNode: Node<CanvasNodeData> = {
      id,
      type: 'flowxNode',
      position: pos || { x: 280 + ((nodes.length % 2) * 40), y: yOffset },
      data: {
        nodeType: catalogNode.nodeType,
        label: catalogNode.label,
        category: catalogNode.category,
        subtitle: catalogNode.description.slice(0, 42),
        enabled: true,
        config: { ...catalogNode.defaultConfig },
        lastStatus: 'idle',
      },
    };
    setNodes((prev) => [...prev, newNode]);
    setSelectedNodeId(id);
  };

  const updateSelectedNodeData = (patch: Partial<CanvasNodeData>) => {
    if (!selectedNode) return;
    setNodes((prev) =>
      prev.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, ...patch } } : n))
    );
  };

  const updateSelectedConfigField = (key: string, value: unknown) => {
    if (!selectedNode) return;
    const nextConfig = { ...selectedNode.data.config, [key]: value };
    updateSelectedNodeData({ config: nextConfig });
    setConfigJsonText(JSON.stringify(nextConfig, null, 2));
    setJsonError(null);
  };

  const applyRawConfigJson = () => {
    if (!selectedNode) return;
    try {
      const parsed = JSON.parse(configJsonText) as Record<string, unknown>;
      updateSelectedNodeData({ config: parsed });
      setJsonError(null);
      soundEngine.click();
    } catch {
      setJsonError('Invalid JSON format in payload editor.');
      soundEngine.error();
    }
  };

  const duplicateSelectedNode = () => {
    if (!selectedNode) return;
    soundEngine.click();
    const id = `node_${Date.now().toString(36)}`;
    const clone: Node<CanvasNodeData> = {
      ...selectedNode,
      id,
      position: { x: selectedNode.position.x + 48, y: selectedNode.position.y + 48 },
      data: { ...selectedNode.data, label: `${selectedNode.data.label} (Copy)`, config: { ...selectedNode.data.config } },
      selected: false,
    };
    setNodes((prev) => [...prev, clone]);
    setSelectedNodeId(id);
  };

  const deleteSelectedNode = () => {
    if (!selectedNode) return;
    soundEngine.click();
    const targetId = selectedNode.id;
    setNodes((prev) => prev.filter((n) => n.id !== targetId));
    setEdges((prev) => prev.filter((e) => e.source !== targetId && e.target !== targetId));
    setSelectedNodeId(null);
  };

  const autoLayoutNodes = () => {
    soundEngine.click();
    const inDeg = new Map<string, number>();
    nodes.forEach((n) => inDeg.set(n.id, 0));
    edges.forEach((e) => inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1));

    const ordered: string[] = [];
    const queue = nodes.filter((n) => (inDeg.get(n.id) ?? 0) === 0).map((n) => n.id);
    const seen = new Set<string>();
    while (queue.length) {
      const curr = queue.shift()!;
      if (seen.has(curr)) continue;
      seen.add(curr);
      ordered.push(curr);
      edges.filter((e) => e.source === curr).forEach((e) => queue.push(e.target));
    }
    nodes.forEach((n) => {
      if (!seen.has(n.id)) ordered.push(n.id);
    });

    setNodes((prev) =>
      prev.map((n) => {
        const idx = ordered.indexOf(n.id);
        return {
          ...n,
          position: { x: 280, y: 48 + idx * 155 },
        };
      })
    );
  };

  const handleSave = async (bumpVersion = false) => {
    setSaving(true);
    soundEngine.click();
    try {
      let parsedVars: Record<string, string> = {};
      try {
        parsedVars = JSON.parse(variablesText) as Record<string, string>;
      } catch {
        parsedVars = {};
      }
      const nextVer = bumpVersion ? version + 1 : version;
      if (bumpVersion) setVersion(nextVer);
      await onSaveWorkflow({
        ...workflow,
        name: name.trim() || 'Untitled Workflow',
        status,
        version: nextVer,
        nodes: nodes as unknown as SerializedNode[],
        edges: edges as unknown as SerializedEdge[],
        variables: parsedVars,
      });
      soundEngine.success();
    } catch {
      soundEngine.error();
    } finally {
      setSaving(false);
    }
  };

  const handleRunWorkflow = async () => {
    setRunning(true);
    setRunSummary(null);
    setRunLogs([]);
    soundEngine.click();

    // Mark nodes running
    setNodes((prev) =>
      prev.map((n) => {
        const { lastDurationMs: _d, lastError: _e, ...restData } = n.data;
        return { ...n, data: { ...restData, lastStatus: 'running' } };
      })
    );

    try {
      let parsedVars: Record<string, unknown> = {};
      try {
        parsedVars = JSON.parse(variablesText) as Record<string, unknown>;
      } catch {
        parsedVars = {};
      }

      const payloadNodes = nodes.map((n) => ({
        id: n.id,
        nodeType: n.data.nodeType,
        label: n.data.label,
        enabled: n.data.enabled,
        config: n.data.config,
      }));
      const payloadEdges = edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle,
      }));

      const resp = await authFetch('/api/workflows/execute', {
        method: 'POST',
        body: JSON.stringify({
          nodes: payloadNodes,
          edges: payloadEdges,
          variables: parsedVars,
          maxRetries: 1,
        }),
      });
      const data = (await resp.json()) as {
        status: 'success' | 'failed';
        durationMs: number;
        logs: StepLogItem[];
        errorMessage?: string;
      };

      const logMap = new Map(data.logs.map((l) => [l.nodeId, l]));
      setNodes((prev) =>
        prev.map((n) => {
          const hit = logMap.get(n.id);
          if (!hit) return { ...n, data: { ...n.data, lastStatus: 'idle' } };
          const { lastError: _prevErr, ...restData } = n.data;
          return {
            ...n,
            data: {
              ...restData,
              lastStatus: hit.status,
              lastDurationMs: hit.durationMs,
              ...(hit.error !== undefined ? { lastError: hit.error } : {}),
            },
          };
        })
      );

      setRunLogs(data.logs || []);
      setRunSummary({
        status: data.status,
        durationMs: data.durationMs || 0,
        message:
          data.status === 'success'
            ? `Completed ${data.logs.length} steps in ${data.durationMs}ms.`
            : data.errorMessage || 'Workflow execution failed.',
      });

      if (data.status === 'success') soundEngine.success();
      else soundEngine.error();

      await onRecordExecution({
        workflowId: workflow.id,
        workflowName: name,
        triggerType: payloadNodes[0]?.nodeType || 'manual',
        status: data.status,
        durationMs: data.durationMs || 0,
        logs: data.logs || [],
        errorMessage: data.errorMessage,
      });
    } catch (err) {
      soundEngine.error();
      const msg = err instanceof Error ? err.message : 'Execution request failed';
      setRunSummary({ status: 'failed', durationMs: 0, message: msg });
    } finally {
      setRunning(false);
    }
  };

  const handleTestSingleNode = async () => {
    if (!selectedNode) return;
    setTestingNode(true);
    setNodeTestOutput(null);
    soundEngine.click();
    try {
      const resp = await authFetch('/api/workflows/test-node', {
        method: 'POST',
        body: JSON.stringify({
          node: {
            id: selectedNode.id,
            nodeType: selectedNode.data.nodeType,
            label: selectedNode.data.label,
            enabled: selectedNode.data.enabled,
            config: selectedNode.data.config,
          },
          inputContext: { sample: 'FLOWX test input' },
        }),
      });
      const data = (await resp.json()) as { status: string; output?: unknown; error?: string; durationMs?: number };
      if (!resp.ok || data.status === 'failed') {
        soundEngine.error();
        setNodeTestOutput(`Error: ${data.error || 'Test failed'}`);
      } else {
        soundEngine.success();
        setNodeTestOutput(
          `Success (${data.durationMs ?? 0}ms):\n${
            typeof data.output === 'string' ? data.output : JSON.stringify(data.output, null, 2)
          }`
        );
      }
    } catch (err) {
      soundEngine.error();
      setNodeTestOutput(`Error: ${err instanceof Error ? err.message : 'Failed to test node'}`);
    } finally {
      setTestingNode(false);
    }
  };

  const handleExportJson = () => {
    soundEngine.click();
    const payload = JSON.stringify({ name, status, version, nodes, edges }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'workflow'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as {
          name?: string;
          nodes?: Node<CanvasNodeData>[];
          edges?: Edge[];
        };
        if (Array.isArray(parsed.nodes)) setNodes(parsed.nodes);
        if (Array.isArray(parsed.edges)) setEdges(parsed.edges);
        if (parsed.name) setName(parsed.name);
        soundEngine.success();
      } catch {
        soundEngine.error();
      }
    };
    reader.readAsText(file);
  };

  const filteredCatalog = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return NODE_CATALOG;
    return NODE_CATALOG.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [searchTerm]);

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-slate-50 dark:bg-[#090C15]">
      {/* Builder Toolbar */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D111D] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {workflows.length > 0 && (
            <select
              aria-label="Switch active workflow"
              value={workflow.id}
              onChange={(e) => {
                const target = workflows.find((w) => w.id === e.target.value);
                if (target) onSelectWorkflow(target);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs font-medium text-slate-800 dark:text-slate-100 max-w-[180px]"
            >
              {!workflows.some((w) => w.id === workflow.id) && (
                <option value={workflow.id}>{name}</option>
              )}
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Workflow name"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B2D] text-sm font-semibold text-slate-900 dark:text-white w-48 sm:w-60"
          />
          <select
            aria-label="Workflow status"
            value={status}
            onChange={(e) => setStatus(e.target.value as WorkflowRecord['status'])}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
          </select>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            v{version}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowVarsModal((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            Variables
          </button>
          <button
            type="button"
            onClick={autoLayoutNodes}
            title="Auto-layout canvas nodes"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Auto-Layout
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => handleImportJson(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void handleRunWorkflow()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-semibold hover:brightness-110 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running...' : 'Run Workflow'}
          </button>
        </div>
      </div>

      {/* Variables Drawer */}
      {showVarsModal && (
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
            Workflow Variables (JSON — reference via {'{{vars.key}}'}):
          </div>
          <input
            type="text"
            value={variablesText}
            onChange={(e) => setVariablesText(e.target.value)}
            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#090C15] font-mono text-xs text-slate-900 dark:text-slate-100"
          />
        </div>
      )}

      {/* 3-Pane IDE Canvas */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Palette */}
        <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D111D] flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search nodes..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {CATEGORIES.map((category) => {
              const items = filteredCatalog.filter((c) => c.category === category);
              if (!items.length) return null;
              const expanded = searchTerm.trim().length > 0 || openCategories[category] !== false;

              return (
                <div key={category} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenCategories((prev) => ({ ...prev, [category]: !expanded }))
                    }
                    className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 py-1 cursor-pointer"
                  >
                    <span>{category}</span>
                    {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  {expanded && (
                    <div className="grid grid-cols-1 gap-1.5">
                      {items.map((item) => {
                        const Icon = getNodeIcon(item.nodeType, item.category);
                        return (
                          <button
                            key={item.nodeType}
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('application/flowx-node', item.nodeType);
                            }}
                            onClick={() => addNodeToCanvas(item)}
                            className="w-full flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#141B2D]/70 hover:border-cyan-500/50 text-left transition-colors cursor-pointer group"
                          >
                            <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${ACCENT_RING[item.category]}`}>
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                                {item.label}
                              </div>
                            </div>
                            <Plus className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center React Flow Canvas + Execution Log Drawer */}
        <div className="flex-1 flex flex-col min-w-0 relative">
          <div
            className="flex-1 min-h-0"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const nodeType = e.dataTransfer.getData('application/flowx-node');
              const catalogItem = NODE_CATALOG.find((c) => c.nodeType === nodeType);
              if (catalogItem) {
                const rect = e.currentTarget.getBoundingClientRect();
                addNodeToCanvas(catalogItem, {
                  x: e.clientX - rect.left - 110,
                  y: e.clientY - rect.top - 30,
                });
              }
            }}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_e, node) => {
                soundEngine.click();
                setSelectedNodeId(node.id);
              }}
              fitView
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#334155" />
              <Controls />
              <MiniMap pannable zoomable />
            </ReactFlow>
          </div>

          {runSummary && (
            <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D111D] p-3 max-h-48 overflow-y-auto space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {runSummary.status === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-500" />
                  )}
                  <span className={runSummary.status === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                    {runSummary.message}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRunSummary(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              {runLogs.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {runLogs.map((log) => (
                    <div
                      key={log.nodeId}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B2D] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-white">{log.label}</span>
                        <span
                          className={`font-mono tabular-nums ${
                            log.status === 'success' ? 'text-emerald-500' : log.status === 'failed' ? 'text-rose-500' : 'text-slate-400'
                          }`}
                        >
                          {log.status} · {log.durationMs}ms
                        </span>
                      </div>
                      {log.error && <p className="text-rose-500 break-words">{log.error}</p>}
                      {log.output !== undefined && !log.error && (
                        <pre className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          {typeof log.output === 'string' ? log.output : JSON.stringify(log.output)}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Inspector Panel */}
        <aside className="w-80 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D111D] flex flex-col overflow-hidden">
          {selectedNode ? (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Selected Block · {selectedNode.data.nodeType}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {selectedNode.data.label}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={duplicateSelectedNode}
                    title="Duplicate node"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelectedNode}
                    title="Delete node"
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Enable Block</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={selectedNode.data.enabled}
                    onClick={() => updateSelectedNodeData({ enabled: !selectedNode.data.enabled })}
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                      selectedNode.data.enabled ? 'bg-cyan-500' : 'bg-slate-600'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                        selectedNode.data.enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Block Title</label>
                  <input
                    type="text"
                    value={selectedNode.data.label}
                    onChange={(e) => updateSelectedNodeData({ label: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Subtitle</label>
                  <input
                    type="text"
                    value={selectedNode.data.subtitle || ''}
                    onChange={(e) => updateSelectedNodeData({ subtitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                  />
                </div>

                {/* Dynamic Config Fields */}
                {Object.entries(selectedNode.data.config || {}).map(([fieldKey, fieldVal]) => {
                  const isLong =
                    fieldKey.toLowerCase().includes('prompt') ||
                    fieldKey.toLowerCase().includes('message') ||
                    fieldKey.toLowerCase().includes('caption') ||
                    fieldKey.toLowerCase().includes('body') ||
                    fieldKey.toLowerCase().includes('template');

                  return (
                    <div key={fieldKey} className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-400 capitalize">
                        {fieldKey.replace(/([A-Z])/g, ' $1')}
                      </label>
                      {fieldKey === 'provider' ? (
                        <select
                          value={String(fieldVal ?? 'gemini')}
                          onChange={(e) => updateSelectedConfigField(fieldKey, e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                        >
                          <option value="gemini">Google Gemini</option>
                          <option value="openai">OpenAI</option>
                          <option value="anthropic">Anthropic Claude</option>
                          <option value="groq">Groq</option>
                          <option value="openrouter">OpenRouter</option>
                        </select>
                      ) : fieldKey === 'method' ? (
                        <select
                          value={String(fieldVal ?? 'GET')}
                          onChange={(e) => updateSelectedConfigField(fieldKey, e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                        >
                          <option value="GET">GET</option>
                          <option value="POST">POST</option>
                          <option value="PUT">PUT</option>
                          <option value="PATCH">PATCH</option>
                          <option value="DELETE">DELETE</option>
                        </select>
                      ) : fieldKey === 'operator' ? (
                        <select
                          value={String(fieldVal ?? 'not_empty')}
                          onChange={(e) => updateSelectedConfigField(fieldKey, e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                        >
                          <option value="not_empty">Is Not Empty</option>
                          <option value="contains">Contains</option>
                          <option value="equals">Equals</option>
                          <option value="not_equals">Not Equals</option>
                          <option value="gt">Greater Than</option>
                          <option value="lt">Less Than</option>
                        </select>
                      ) : isLong ? (
                        <textarea
                          rows={3}
                          value={typeof fieldVal === 'string' ? fieldVal : JSON.stringify(fieldVal)}
                          onChange={(e) => updateSelectedConfigField(fieldKey, e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white font-mono"
                        />
                      ) : (
                        <input
                          type={typeof fieldVal === 'number' ? 'number' : 'text'}
                          value={typeof fieldVal === 'object' ? JSON.stringify(fieldVal) : String(fieldVal ?? '')}
                          onChange={(e) =>
                            updateSelectedConfigField(
                              fieldKey,
                              typeof fieldVal === 'number' ? Number(e.target.value) : e.target.value
                            )
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                        />
                      )}
                    </div>
                  );
                })}

                {/* JSON Payload Editor */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      JSON Payload Editor
                    </label>
                    <button
                      type="button"
                      onClick={applyRawConfigJson}
                      className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                    >
                      Apply JSON
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={configJsonText}
                    onChange={(e) => setConfigJsonText(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-100 font-mono text-[11px]"
                  />
                  {jsonError && <p className="text-[11px] text-rose-500">{jsonError}</p>}
                </div>

                {nodeTestOutput && (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B2D] space-y-1">
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Node Test Result
                    </div>
                    <pre className="text-[11px] font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                      {nodeTestOutput}
                    </pre>
                  </div>
                )}
              </div>

              <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <button
                  type="button"
                  disabled={testingNode}
                  onClick={() => void handleTestSingleNode()}
                  className="flex-1 py-2 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                >
                  {testingNode ? 'Testing...' : 'Test Node'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave(false)}
                  className="flex-1 py-2 px-3 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
              <WorkflowIcon className="w-6 h-6 text-slate-400" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No Node Selected</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select any node on the canvas to configure its parameters, test it individually, or edit its JSON payload.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
