import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, RefreshCw } from 'lucide-react';
import type { DocumentationStatus, GraphEdge, GraphNode, ObjectTypeDef } from '../types.ts';

interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const STATUS_DOT_COLOR: Record<DocumentationStatus, string> = {
  verified: '#22C55E',
  draft: '#94A3B8',
  needs_verification: '#F59E0B',
  planned: '#A995FF',
  deprecated: '#EF4444',
};

interface GraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  objectTypes: ObjectTypeDef[];
  focusId?: string;
  selectedId?: string | null;
  showLabels?: boolean;
  mode: 'mini' | 'global';
  lightMode: boolean;
  onSelectNode?: (node: GraphNode) => void;
  onFocusNode?: (node: GraphNode) => void;
  onOpenGlobalGraph?: () => void;
  layoutSeed?: number;
}

function runDeterministicLayout(
  inputNodes: GraphNode[],
  inputEdges: GraphEdge[],
  width: number,
  height: number,
  focusId: string | undefined,
  seed: number,
  mode: 'mini' | 'global'
): SimNode[] {
  const isGlobal = mode === 'global';
  const cx = width / 2;
  const cy = isGlobal ? height / 2 : height / 2 + 16;
  const radius = isGlobal
    ? Math.min(width, height) * 0.36
    : Math.min(width, height) * 0.32;

  const simNodes: SimNode[] = inputNodes.map((n, idx) => {
    const angle = (idx / Math.max(1, inputNodes.length)) * Math.PI * 2 + seed * 0.7;
    const isFocus = focusId && n.id === focusId;
    return {
      ...n,
      x: isFocus ? cx : cx + Math.cos(angle) * radius,
      y: isFocus ? cy : cy + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
    };
  });

  const byId = new Map(simNodes.map((n) => [n.id, n]));
  const iterations = isGlobal ? 180 : 100;
  const repulsion = isGlobal ? 26000 : 3800;
  const springLength = isGlobal ? 210 : 88;
  const padX = isGlobal ? 90 : 48;
  const padTop = isGlobal ? 54 : 52;
  const padBottom = isGlobal ? 46 : 26;

  for (let step = 0; step < iterations; step += 1) {
    // Repulsion
    for (let i = 0; i < simNodes.length; i += 1) {
      for (let j = i + 1; j < simNodes.length; j += 1) {
        const a = simNodes[i];
        const b = simNodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const distSq = Math.max(120, dx * dx + dy * dy);
        const dist = Math.sqrt(distSq);
        const force = repulsion / distSq;
        dx /= dist;
        dy /= dist;
        a.vx -= dx * force;
        a.vy -= dy * force;
        b.vx += dx * force;
        b.vy += dy * force;
      }
    }

    // Link springs
    for (const e of inputEdges) {
      const a = byId.get(e.source);
      const b = byId.get(e.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const force = (dist - springLength) * (isGlobal ? 0.025 : 0.04);
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    // Center gravity & damping
    for (const n of simNodes) {
      const pull = focusId && n.id === focusId ? 0.14 : isGlobal ? 0.01 : 0.022;
      n.vx = (n.vx + (cx - n.x) * pull) * 0.7;
      n.vy = (n.vy + (cy - n.y) * pull) * 0.7;
      n.x = Math.max(padX, Math.min(width - padX, n.x + n.vx));
      n.y = Math.max(padTop, Math.min(height - padBottom, n.y + n.vy));
    }
  }

  // Final light label-separation relaxation pass for global graph
  if (isGlobal) {
    for (let pass = 0; pass < 35; pass += 1) {
      for (let i = 0; i < simNodes.length; i += 1) {
        for (let j = i + 1; j < simNodes.length; j += 1) {
          const a = simNodes[i];
          const b = simNodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDx = 128;
          const minDy = 46;
          if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
            const pushX = ((dx >= 0 ? 1 : -1) * (minDx - Math.abs(dx))) * 0.12;
            const pushY = ((dy >= 0 ? 1 : -1) * (minDy - Math.abs(dy))) * 0.18;
            a.x = Math.max(padX, Math.min(width - padX, a.x - pushX));
            b.x = Math.max(padX, Math.min(width - padX, b.x + pushX));
            a.y = Math.max(padTop, Math.min(height - padBottom, a.y - pushY));
            b.y = Math.max(padTop, Math.min(height - padBottom, b.y + pushY));
          }
        }
      }
    }
  }

  return simNodes;
}

export const GraphCanvas: React.FC<GraphCanvasProps> = ({
  nodes,
  edges,
  objectTypes,
  focusId,
  selectedId,
  showLabels = true,
  mode,
  lightMode,
  onSelectNode,
  onFocusNode,
  onOpenGlobalGraph,
  layoutSeed = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({
    w: mode === 'mini' ? 280 : 900,
    h: mode === 'mini' ? 220 : 600,
  });
  const [seed, setSeed] = useState(layoutSeed);
  const [positions, setPositions] = useState<Map<string, { x: number; y: number }>>(new Map());
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'node'; id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
    | null
  >(null);

  useEffect(() => {
    setSeed(layoutSeed);
  }, [layoutSeed]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const typeColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const def of objectTypes) map.set(def.id, def.color);
    return map;
  }, [objectTypes]);

  useEffect(() => {
    const laid = runDeterministicLayout(nodes, edges, size.w, size.h, focusId, seed, mode);
    const next = new Map<string, { x: number; y: number }>();
    for (const n of laid) next.set(n.id, { x: n.x, y: n.y });
    setPositions(next);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [nodes, edges, size.w, size.h, focusId, seed, mode]);

  // Adjacency for hover highlight
  const neighborsMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const e of edges) {
      if (!map.has(e.source)) map.set(e.source, new Set());
      if (!map.has(e.target)) map.set(e.target, new Set());
      map.get(e.source)!.add(e.target);
      map.get(e.target)!.add(e.source);
    }
    return map;
  }, [edges]);

  const activeId = hoveredId ?? (mode === 'global' ? selectedId ?? null : null);
  const activeNeighbors = activeId ? neighborsMap.get(activeId) ?? new Set<string>() : null;

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (mode !== 'global') return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom((z) => Math.max(0.45, Math.min(2.6, z * factor)));
  };

  const handlePointerDownBg = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.kind === 'pan') {
      setPan({ x: d.origX + dx, y: d.origY + dy });
    } else if (d.kind === 'node') {
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      const nx = d.origX + dx / zoom;
      const ny = d.origY + dy / zoom;
      setPositions((prev) => {
        const copy = new Map(prev);
        copy.set(d.id, { x: nx, y: ny });
        return copy;
      });
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden rounded-xl border select-none ${
        mode === 'mini' ? 'h-[230px]' : 'h-full min-h-[460px]'
      } ${
        lightMode ? 'bg-[#F8F9FB] border-[#E2E4E9]' : 'bg-[#0E0F12] border-[#303238]'
      }`}
    >
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${size.w} ${size.h}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDownBg}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
      >
        <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
          {/* Edges */}
          {edges.map((e) => {
            const p1 = positions.get(e.source);
            const p2 = positions.get(e.target);
            if (!p1 || !p2) return null;
            const isHighlighted =
              activeId !== null && (e.source === activeId || e.target === activeId);
            const dimmed = activeId !== null && !isHighlighted;
            return (
              <line
                key={e.id}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={
                  isHighlighted
                    ? '#8B6BFF'
                    : lightMode
                    ? '#CBD1DC'
                    : '#363942'
                }
                strokeWidth={isHighlighted ? 2 : 1.1}
                strokeOpacity={dimmed ? 0.16 : isHighlighted ? 0.95 : 0.72}
              />
            );
          })}

          {/* Nodes */}
          {nodes.map((n) => {
            const pos = positions.get(n.id);
            if (!pos) return null;
            const color = typeColorMap.get(n.objectType) ?? '#8B6BFF';
            const isFocus = n.id === focusId;
            const isSelected = n.id === selectedId;
            const isHovered = n.id === hoveredId;
            const isNeighbor = activeNeighbors?.has(n.id) ?? false;
            const dimmed = activeId !== null && !isHovered && n.id !== activeId && !isNeighbor;
            const r =
              mode === 'mini'
                ? isFocus
                  ? 9
                  : 6.5
                : isFocus || isSelected
                ? 11
                : Math.min(10, 6 + n.degree * 0.65);

            return (
              <g
                key={n.id}
                transform={`translate(${pos.x} ${pos.y})`}
                opacity={dimmed ? 0.2 : 1}
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={() => setHoveredId(n.id)}
                onMouseLeave={() => setHoveredId((prev) => (prev === n.id ? null : prev))}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragRef.current = {
                    kind: 'node',
                    id: n.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pos.x,
                    origY: pos.y,
                    moved: false,
                  };
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode?.(n);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onFocusNode?.(n);
                }}
              >
                {(isFocus || isSelected || isHovered) && (
                  <circle r={r + 5} fill={color} fillOpacity={0.22} />
                )}
                <circle
                  r={r}
                  fill={color}
                  stroke={isSelected || isFocus ? '#FFFFFF' : lightMode ? '#FFFFFF' : '#111214'}
                  strokeWidth={isSelected || isFocus ? 2 : 1.4}
                />
                {/* Separate status indicator dot */}
                <circle
                  cx={r * 0.72}
                  cy={-r * 0.72}
                  r={mode === 'mini' ? 2.4 : 2.8}
                  fill={STATUS_DOT_COLOR[n.status]}
                  stroke={lightMode ? '#F8F9FB' : '#0E0F12'}
                  strokeWidth={1}
                />
                {showLabels && (
                  <text
                    y={r + (mode === 'mini' ? 11 : 14)}
                    textAnchor="middle"
                    fill={lightMode ? '#1F2430' : '#E5E7EB'}
                    stroke={lightMode ? '#F8F9FB' : '#0E0F12'}
                    strokeWidth={3.2}
                    strokeLinejoin="round"
                    style={{ paintOrder: 'stroke' }}
                    fontSize={mode === 'mini' ? 9 : isFocus || isSelected ? 11.5 : 10.5}
                    fontWeight={isFocus || isSelected || isHovered ? 600 : 400}
                    className="pointer-events-none"
                  >
                    {n.title.length > (mode === 'mini' ? 13 : 22)
                      ? `${n.title.slice(0, mode === 'mini' ? 12 : 21)}…`
                      : n.title}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Controls */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
        {mode === 'global' && (
          <>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.6, z * 1.18))}
              title="Наблизити (+)"
              className={`p-1.5 rounded-lg border cursor-pointer ${
                lightMode
                  ? 'bg-white/90 border-[#E2E4E9] text-[#262A34] hover:bg-[#F3F4F6]'
                  : 'bg-[#151619]/90 border-[#303238] text-[#D4D6DC] hover:bg-[#23252C]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, z / 1.18))}
              title="Віддалити (-)"
              className={`p-1.5 rounded-lg border cursor-pointer ${
                lightMode
                  ? 'bg-white/90 border-[#E2E4E9] text-[#262A34] hover:bg-[#F3F4F6]'
                  : 'bg-[#151619]/90 border-[#303238] text-[#D4D6DC] hover:bg-[#23252C]'
              }`}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              title="Скинути масштаб (0)"
              className={`px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                lightMode
                  ? 'bg-white/90 border-[#E2E4E9] text-[#262A34] hover:bg-[#F3F4F6]'
                  : 'bg-[#151619]/90 border-[#303238] text-[#D4D6DC] hover:bg-[#23252C]'
              }`}
            >
              1:1
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setSeed((s) => s + 1)}
          title="Перебудувати граф"
          className={`p-1.5 rounded-lg border cursor-pointer ${
            lightMode
              ? 'bg-white/90 border-[#E2E4E9] text-[#262A34] hover:bg-[#F3F4F6]'
              : 'bg-[#151619]/90 border-[#303238] text-[#D4D6DC] hover:bg-[#23252C]'
          }`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        {mode === 'mini' && onOpenGlobalGraph && (
          <button
            type="button"
            onClick={onOpenGlobalGraph}
            title="Відкрити повний граф"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
              lightMode
                ? 'bg-white/90 border-[#E2E4E9] text-[#6D4AFF] hover:bg-[#F5F3FF]'
                : 'bg-[#151619]/90 border-[#303238] text-[#A995FF] hover:bg-[#221D33]'
            }`}
          >
            <Maximize2 className="w-3 h-3" />
            <span>Граф</span>
          </button>
        )}
      </div>

      {nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-[#8E939E]">
          Немає вузлів за обраними фільтрами
        </div>
      )}
    </div>
  );
};
