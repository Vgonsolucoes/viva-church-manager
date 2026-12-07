"use client";

import "@xyflow/react/dist/style.css";

import Image from "next/image";
import Link from "next/link";
import { useTheme } from "@/components/theme/ThemeProvider";
import { motion } from "framer-motion";
import {
  Background,
  Handle,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
  MarkerType,
  Position,
  useReactFlow,
} from "@xyflow/react";
import {
  CircleDashed,
  Eye,
  Maximize2,
  Minimize2,
  X,
  Filter,
  GitBranchPlus,
  History,
  MinusSquare,
  PlusSquare,
  Search,
  UserRoundSearch,
  Users,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";
import { groupDiscipleshipGraph } from "@/lib/discipleship-graph";

type MemberNode = {
  id: string;
  fullName: string;
  photoUrl?: string | null;
  email?: string | null;
  phone?: string | null;
  type: string;
  activeStatus?: string | null;
  activeStartedAt?: string | null;
  nextMeetingAt?: string | null;
  level: number;
  progress: number;
  directCount: number;
  indirectCount: number;
  growthScore: number;
};

type Relationship = {
  id: string;
  disciplerId: string;
  coDisciplerId?: string | null;
  discipleId: string;
  status: "ACTIVE" | "PAUSED" | "FINISHED" | "TRANSFERRED";
  level: number;
  progress: number;
  startedAt: string;
  nextMeetingAt?: string | null;
};

type Meeting = {
  id: string;
  discipleshipId: string;
  meetingAt: string;
  theme?: string | null;
  notes?: string | null;
  nextMeetingAt?: string | null;
  status: string;
  discipleId: string;
  disciplerId: string;
  discipleName: string;
  disciplerName: string;
};

type HistoryItem = {
  id: string;
  memberId: string;
  action: string;
  note?: string | null;
  createdAt: string;
  previousDisciplerName?: string | null;
  newDisciplerName?: string | null;
};

type PastoralNote = {
  id: string;
  memberId: string;
  title?: string | null;
  content?: string | null;
  createdAt: string;
};

type FlowNodeData = {
  member: MemberNode;
  partners: MemberNode[];
  isCollapsed: boolean;
  onToggleCollapse: (memberId: string) => void;
  isSelected: boolean;
  onShowDetails: (memberId: string) => void;
};

const levelTone = [
  "rgba(var(--brand-rgb),1)",
  "rgba(var(--brand-rgb),1)",
  "rgba(34,197,94,1)",
  "rgba(249,115,22,1)",
  "rgba(244,63,94,1)",
];

const statusLabel: Record<Relationship["status"], string> = {
  ACTIVE: "Ativo",
  PAUSED: "Pausado",
  FINISHED: "Concluído",
  TRANSFERRED: "Transferido",
};

function formatDate(value?: string | null, includeTime = false) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    ...(includeTime ? { timeStyle: "short" } : {}),
  }).format(new Date(value));
}

function getLevelColor(level: number) {
  return levelTone[(Math.max(level, 1) - 1) % levelTone.length] ?? levelTone[0];
}

function buildChildrenMap(relationships: Relationship[]) {
  const map = new Map<string, string[]>();
  for (const relationship of relationships) {
    map.set(relationship.disciplerId, [
      ...(map.get(relationship.disciplerId) ?? []),
      relationship.discipleId,
    ]);
    if (relationship.coDisciplerId) {
      map.set(relationship.coDisciplerId, [...(map.get(relationship.coDisciplerId) ?? []), relationship.discipleId]);
    }
  }
  for (const [key, values] of map) {
    map.set(key, Array.from(new Set(values)));
  }
  return map;
}

function collectSubtree(rootId: string, childrenMap: Map<string, string[]>) {
  const result = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length) {
    const current = stack.pop();
    if (!current) continue;
    for (const child of childrenMap.get(current) ?? []) {
      if (!result.has(child)) {
        result.add(child);
        stack.push(child);
      }
    }
  }
  return result;
}

function collectHiddenDescendants(
  collapsed: Set<string>,
  childrenMap: Map<string, string[]>,
) {
  const hidden = new Set<string>();
  const visit = (memberId: string) => {
    for (const child of childrenMap.get(memberId) ?? []) {
      if (!hidden.has(child)) {
        hidden.add(child);
        visit(child);
      }
    }
  };

  for (const memberId of collapsed) {
    visit(memberId);
  }

  return hidden;
}

function buildLayout(roots: string[], childrenMap: Map<string, string[]>) {
  const positions = new Map<string, { x: number; y: number }>();
  let cursorX = 0;
  const gapX = 280;
  const gapY = 130;

  const place = (memberId: string, depth: number): number => {
    const children = childrenMap.get(memberId) ?? [];
    if (!children.length) {
      const x = cursorX;
      positions.set(memberId, { x, y: depth * gapY });
      cursorX += gapX;
      return x;
    }

    const childPositions = children.map((childId) => place(childId, depth + 1));
    const x = (childPositions[0] + childPositions[childPositions.length - 1]) / 2;
    positions.set(memberId, { x, y: depth * gapY });
    return x;
  };

  for (const rootId of roots) {
    place(rootId, 0);
    cursorX += gapX * 0.45;
  }

  return positions;
}

function NetworkNode(props: NodeProps<Node<FlowNodeData>>) {
  const { member, partners, isCollapsed, onToggleCollapse, isSelected, onShowDetails } = props.data;
  const people = [member, ...partners];
  const fullLabel = people.map((person) => person.fullName).join(" e ");
  const label = partners.length
    ? people.map((person) => person.fullName.trim().split(/\s+/)[0]).join(" e ")
    : member.fullName;
  return (
    <div className={cn("flex w-[240px] items-center gap-2 rounded-2xl border bg-card p-3 text-card-foreground shadow-sm", isSelected ? "border-primary ring-2 ring-primary/20" : "border-border")}>
      <Handle type="target" position={Position.Top} />
      <div className="flex shrink-0 -space-x-3">
        {people.map((person) => person.photoUrl ? (
          <Image key={person.id} src={person.photoUrl} alt={person.fullName} unoptimized width={40} height={40}
            className="size-10 rounded-full border-2 border-card object-cover" />
        ) : (
          <div key={person.id} title={person.fullName} className="flex size-10 items-center justify-center rounded-full border-2 border-card bg-muted text-xs font-semibold">
            {person.fullName.split(" ").filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase()}
          </div>
        ))}
      </div>
      <div className="min-w-0 flex-1 break-words text-sm font-semibold" title={fullLabel}>{label}</div>
      <div className="flex shrink-0 flex-col gap-1">
        <button type="button" className="nodrag nopan rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Ver informações de ${member.fullName}`} onClick={event => { event.stopPropagation(); onShowDetails(member.id); }}><Eye className="size-4" /></button>
        {member.directCount > 0 ? <button type="button" className="nodrag nopan rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={isCollapsed ? "Expandir ramo" : "Recolher ramo"} aria-expanded={!isCollapsed} onClick={event => { event.stopPropagation(); onToggleCollapse(member.id); }}>{isCollapsed ? <PlusSquare className="size-4" /> : <MinusSquare className="size-4" />}</button> : null}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes: NodeTypes = {
  memberNode: NetworkNode,
};

function NetworkToolbar({ canCenter, onCenter }: { canCenter: boolean; onCenter: () => void }) {
  const flow = useReactFlow();

  return (
    <Panel position="top-right" className="flex items-center gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm">
      <Button type="button" size="icon" variant="secondary" aria-label="Aproximar rede" onClick={() => flow.zoomIn()}>
        <ZoomIn className="size-4" />
      </Button>
      <Button type="button" size="icon" variant="secondary" aria-label="Afastar rede" onClick={() => flow.zoomOut()}>
        <ZoomOut className="size-4" />
      </Button>
      <Button type="button" size="sm" variant="secondary" onClick={() => flow.fitView({ padding: 0.2 })}>
        Ajustar
      </Button>
      <Button type="button" size="sm" variant="secondary" disabled={!canCenter} onClick={onCenter}>
        Centralizar
      </Button>
    </Panel>
  );
}

function FocusHandler({ target }: { target: { ts: number; x: number; y: number } | null }) {
  const flow = useReactFlow();

  useEffect(() => {
    if (!target) return;
    flow.setCenter(target.x, target.y, { zoom: 1.1, duration: 450 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.ts]);

  return null;
}

function DiscipleshipNetworkCanvas(props: {
  members: MemberNode[];
  relationships: Relationship[];
  meetings: Meeting[];
  history: HistoryItem[];
  pastoralNotes: PastoralNote[];
  initialMemberId?: string | null;
  initialDisciplerFilter?: string | null;
}) {
  const { resolvedTheme } = useTheme();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", closeOnEscape); };
  }, [expanded]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | Relationship["status"]>("ACTIVE");
  const [disciplerFilter, setDisciplerFilter] = useState(props.initialDisciplerFilter ?? "ALL");
  const [levelFilter, setLevelFilter] = useState("ALL");
  const [showEnded, setShowEnded] = useState(false);
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set());
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(props.initialMemberId ?? null);
  const [focusTarget, setFocusTarget] = useState<{ ts: number; x: number; y: number } | null>(null);

  const membersMap = useMemo(
    () => new Map(props.members.map((member) => [member.id, member])),
    [props.members],
  );

  const activeRelationships = useMemo(
    () => props.relationships.filter((relationship) => relationship.status === "ACTIVE"),
    [props.relationships],
  );

  const latestRelationships = useMemo(() => {
    const statusFiltered = showEnded
      ? props.relationships
      : props.relationships.filter((relationship) => relationship.status === "ACTIVE");
    const filtered =
      statusFilter === "ALL"
        ? statusFiltered
        : statusFiltered.filter((relationship) => relationship.status === statusFilter);

    const latestByDisciple = new Map<string, Relationship>();
    const sorted = [...filtered].sort(
      (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
    );
    for (const relationship of sorted) {
      if (!latestByDisciple.has(relationship.discipleId)) {
        latestByDisciple.set(relationship.discipleId, relationship);
      }
    }
    return Array.from(latestByDisciple.values());
  }, [props.relationships, showEnded, statusFilter]);

  const filteredRelationships = useMemo(() => {
    let current = latestRelationships;

    if (disciplerFilter !== "ALL") {
      const subtree = collectSubtree(disciplerFilter, buildChildrenMap(current));
      current = current.filter(
        (relationship) =>
          (subtree.has(relationship.disciplerId) || !!relationship.coDisciplerId && subtree.has(relationship.coDisciplerId)) && subtree.has(relationship.discipleId),
      );
    }

    if (levelFilter !== "ALL") {
      const maxLevel = Number(levelFilter);
      current = current.filter((relationship) => relationship.level <= maxLevel);
    }

    const normalizedSearch = search.trim().toLowerCase();
    if (normalizedSearch) {
      const matchedMemberIds = props.members
        .filter((member) => member.fullName.toLowerCase().includes(normalizedSearch))
        .map((member) => member.id);
      const matchedSet = new Set(matchedMemberIds);
      current = current.filter(
        (relationship) =>
          matchedSet.has(relationship.discipleId) || matchedSet.has(relationship.disciplerId) || !!relationship.coDisciplerId && matchedSet.has(relationship.coDisciplerId),
      );
    }

    return current;
  }, [disciplerFilter, latestRelationships, levelFilter, props.members, search]);

  const groupedGraph = useMemo(
    () => groupDiscipleshipGraph(filteredRelationships, latestRelationships),
    [filteredRelationships, latestRelationships],
  );

  const visibleRelationships = useMemo(() => {
    const childrenMap = buildChildrenMap(groupedGraph.relationships);
    const hiddenDescendants = collectHiddenDescendants(collapsedNodes, childrenMap);
    return groupedGraph.relationships.filter(
      (relationship) =>
        !hiddenDescendants.has(relationship.discipleId) && !hiddenDescendants.has(relationship.disciplerId),
    );
  }, [collapsedNodes, groupedGraph]);

  const visibleMemberIds = useMemo(() => {
    const ids = new Set<string>();
    const hidden = collectHiddenDescendants(collapsedNodes, buildChildrenMap(groupedGraph.relationships));
    for (const relationship of groupedGraph.relationships) {
      if (!hidden.has(relationship.disciplerId)) ids.add(relationship.disciplerId);
      if (!hidden.has(relationship.discipleId)) ids.add(relationship.discipleId);
    }
    if (disciplerFilter !== "ALL") ids.add(groupedGraph.nodeFor(disciplerFilter));
    return ids;
  }, [collapsedNodes, disciplerFilter, groupedGraph]);

  const positioned = useMemo(() => {
    const childrenMap = buildChildrenMap(visibleRelationships);
    const roots = Array.from(visibleMemberIds).filter(
      (memberId) => !visibleRelationships.some((relationship) => relationship.discipleId === memberId),
    );
    const positions = buildLayout(roots, childrenMap);

    const nodes: Node<FlowNodeData>[] = [];
    for (const memberId of visibleMemberIds) {
      const member = membersMap.get(memberId);
      const position = positions.get(memberId) ?? { x: 0, y: 0 };
      if (!member) continue;

      nodes.push({
        id: memberId,
        type: "memberNode",
        position,
        sourcePosition: Position.Bottom,
        targetPosition: Position.Top,
        data: {
          member,
          partners: (groupedGraph.peopleByNode.get(memberId) ?? []).filter((id) => id !== memberId)
            .map((id) => membersMap.get(id)).filter((partner): partner is MemberNode => !!partner),
          isCollapsed: collapsedNodes.has(memberId),
          onToggleCollapse: (targetId) => {
            setCollapsedNodes((current) => {
              const next = new Set(current);
              if (next.has(targetId)) next.delete(targetId);
              else next.add(targetId);
              return next;
            });
          },
          isSelected: !!selectedMemberId && groupedGraph.nodeFor(selectedMemberId) === memberId,
          onShowDetails: setSelectedMemberId,
        },
      });
    }

    const edges: Edge[] = visibleRelationships.map((relationship) => {
      const isEnded =
        relationship.status === "FINISHED" || relationship.status === "TRANSFERRED";
      return {
        id: relationship.id,
        source: relationship.disciplerId,
        target: relationship.discipleId,
        type: "smoothstep",
        animated: relationship.status === "ACTIVE",
        markerEnd: { type: MarkerType.ArrowClosed, color: getLevelColor(relationship.level) },
        style: {
          stroke: getLevelColor(relationship.level),
          strokeOpacity: relationship.status === "ACTIVE" ? 0.9 : isEnded ? 0.4 : 0.45,
          strokeWidth: relationship.status === "ACTIVE" ? 2.4 : 1.4,
          ...(isEnded ? { strokeDasharray: "6 5" } : {}),
        },
      };
    });

    return { nodes, edges };
  }, [
    collapsedNodes,
    membersMap,
    selectedMemberId,
    visibleMemberIds,
    visibleRelationships,
    groupedGraph,
  ]);

  const selectedMember = selectedMemberId ? membersMap.get(selectedMemberId) ?? null : null;

  useEffect(() => {
    const term = search.trim().toLowerCase();
    if (term.length < 2) return;
    const matches = props.members.filter((member) =>
      member.fullName.toLowerCase().includes(term),
    );
    if (matches.length !== 1) return;
    const match = matches[0];
    setSelectedMemberId(match.id);
    const node = positioned.nodes.find((item) => item.id === groupedGraph.nodeFor(match.id));
    if (node) {
      setFocusTarget({ ts: Date.now(), x: node.position.x + 120, y: node.position.y + 35 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function centerOnSelected() {
    if (!selectedMemberId) return;
    const node = positioned.nodes.find((item) => item.id === groupedGraph.nodeFor(selectedMemberId));
    if (node) {
      setFocusTarget({ ts: Date.now(), x: node.position.x + 120, y: node.position.y + 35 });
    }
  }

  const selectedDirectDisciples = useMemo(
    () =>
      selectedMember
        ? activeRelationships
            .filter((relationship) => relationship.disciplerId === selectedMember.id || relationship.coDisciplerId === selectedMember.id)
            .map((relationship) => membersMap.get(relationship.discipleId))
            .filter((member): member is MemberNode => Boolean(member))
        : [],
    [activeRelationships, membersMap, selectedMember],
  );

  const selectedDiscipler = useMemo(() => {
    if (!selectedMember) return null;
    const parent = activeRelationships.find(
      (relationship) => relationship.discipleId === selectedMember.id,
    );
    return parent ? membersMap.get(parent.disciplerId) ?? null : null;
  }, [activeRelationships, membersMap, selectedMember]);

  const selectedMeetings = useMemo(
    () =>
      selectedMember
        ? props.meetings.filter((meeting) => meeting.discipleId === selectedMember.id).slice(0, 8)
        : [],
    [props.meetings, selectedMember],
  );

  const selectedHistory = useMemo(
    () =>
      selectedMember
        ? props.history.filter((entry) => entry.memberId === selectedMember.id).slice(0, 8)
        : [],
    [props.history, selectedMember],
  );

  const selectedNotes = useMemo(
    () =>
      selectedMember
        ? props.pastoralNotes.filter((note) => note.memberId === selectedMember.id).slice(0, 5)
        : [],
    [props.pastoralNotes, selectedMember],
  );

  const disciplerOptions = useMemo(
    () =>
      props.members
        .filter((member) => member.directCount > 0 || member.indirectCount > 0)
        .sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR")),
    [props.members],
  );

  return (
    <div className={cn("relative min-w-0", expanded && "fixed inset-0 z-[100] overflow-auto bg-background p-3 md:p-5")}>
      <Card className="min-w-0 p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-3"><div className="text-sm font-semibold">Rede de Discipulado</div><Button type="button" size="sm" variant="secondary" onClick={() => setExpanded(value => !value)}>{expanded ? <Minimize2 className="mr-2 size-4" /> : <Maximize2 className="mr-2 size-4" />}{expanded ? "Sair da tela ampla" : "Tela ampla"}</Button></div>
            <div className="mt-1 text-xs text-muted-foreground">
              Navegue pela linhagem espiritual com zoom, arraste, filtros e expansão de ramos.
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
            <Badge className="bg-muted/10">Arraste a rede</Badge>
            <Badge className="bg-muted/10">Expanda ou recolha ramos</Badge>
            <Badge className="bg-muted/10">Clique em um membro para ver detalhes</Badge>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar membro"
              className="pl-10"
            />
          </div>
          <select
            value={disciplerFilter}
            onChange={(event) => setDisciplerFilter(event.target.value)}
            className="h-11 rounded-2xl border border-border/80 bg-background px-3 text-sm"
          >
            <option value="ALL">Filtrar por discipulador</option>
            {disciplerOptions.map((member) => (
              <option key={member.id} value={member.id}>
                {member.fullName}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as "ALL" | Relationship["status"])
            }
            className="h-11 rounded-2xl border border-border/80 bg-background px-3 text-sm"
          >
            <option value="ACTIVE">Somente ativos</option>
            <option value="ALL">Todos os status</option>
            <option value="PAUSED">Pausados</option>
            <option value="FINISHED">Concluídos</option>
            <option value="TRANSFERRED">Transferidos</option>
          </select>
          <select
            value={levelFilter}
            onChange={(event) => setLevelFilter(event.target.value)}
            className="h-11 rounded-2xl border border-border/80 bg-background px-3 text-sm"
          >
            <option value="ALL">Visualização por nível</option>
            <option value="1">Até nível 1</option>
            <option value="2">Até nível 2</option>
            <option value="3">Até nível 3</option>
            <option value="4">Até nível 4</option>
            <option value="5">Até nível 5</option>
          </select>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={showEnded}
              onChange={(event) => setShowEnded(event.target.checked)}
              className="size-4 rounded border-border"
            />
            Mostrar vínculos encerrados
          </label>
        </div>

        <div className="mt-3 rounded-3xl border border-border/80 bg-background p-3">
          <div className={cn("min-h-[320px] overflow-hidden rounded-3xl border border-border/70 bg-card", expanded ? "h-[calc(100dvh-250px)]" : "h-[75dvh]")}>
            <ReactFlowProvider>
              <FocusHandler target={focusTarget} />
              <ReactFlow
                colorMode={resolvedTheme === "dark" ? "dark" : "light"}
                nodes={positioned.nodes}
                edges={positioned.edges}
                nodeTypes={nodeTypes}
                fitView
                fitViewOptions={{ padding: 0.2 }}
                minZoom={0.05}
                maxZoom={1.6}
                nodesDraggable
                panOnDrag
                onlyRenderVisibleElements
                onNodeClick={(_, node) => setSelectedMemberId(node.id)}
                defaultEdgeOptions={{ type: "smoothstep" }}
              >
                <NetworkToolbar canCenter={Boolean(selectedMemberId)} onCenter={centerOnSelected} />
                <Controls showInteractive={false} />
                <MiniMap
                  pannable
                  zoomable
                  nodeColor={(node) => {
                    const data = node.data as FlowNodeData | undefined;
                    return data ? getLevelColor(data.member.level) : "rgba(var(--brand-rgb),1)";
                  }}
                  style={{
                    backgroundColor: "var(--card, rgba(255,255,255,0.88))",
                    border: "1px solid var(--border, rgba(0,0,0,0.10))",
                  }}
                />
                <Background gap={18} size={1} color="var(--border, rgba(0,0,0,0.06))" />
              </ReactFlow>
            </ReactFlowProvider>
          </div>
        </div>
      </Card>

      <Card className={cn("absolute right-3 top-20 z-20 max-h-[calc(100%-6rem)] w-[min(380px,calc(100%-1.5rem))] overflow-y-auto p-5 shadow-xl", !selectedMember && "hidden")}>
        <div className="mb-3 flex items-center justify-between"><div className="text-sm font-semibold">Informações do discipulado</div><Button type="button" size="icon" variant="secondary" aria-label="Fechar informações" onClick={() => setSelectedMemberId(null)}><X className="size-4" /></Button></div>
        {selectedMember ? (
          <motion.div
            key={selectedMember.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="space-y-4"
          >
            <div className="flex items-start gap-3">
              {selectedMember.photoUrl ? (
                <Image
                  src={selectedMember.photoUrl}
                  alt={selectedMember.fullName}
                  width={56}
                  height={56}
                  className="size-14 rounded-2xl object-cover"
                />
              ) : (
                <div
                  className="flex size-14 items-center justify-center rounded-2xl text-base font-semibold"
                  style={{
                    backgroundColor: `${getLevelColor(selectedMember.level)}25`,
                    color: getLevelColor(selectedMember.level),
                  }}
                >
                  {selectedMember.fullName
                    .split(" ")
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join("")
                    .toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-base font-semibold">{selectedMember.fullName}</div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {selectedMember.type} • Nível {selectedMember.level}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge>{selectedMember.activeStatus ? statusLabel[selectedMember.activeStatus as Relationship["status"]] : "Sem vínculo ativo"}</Badge>
                  <Badge className="bg-muted/10">{selectedMember.directCount} discípulos diretos</Badge>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <DetailBox label="Início" value={formatDate(selectedMember.activeStartedAt)} />
              <DetailBox label="Próximo encontro" value={formatDate(selectedMember.nextMeetingAt)} />
              <DetailBox label="Diretos" value={String(selectedMember.directCount)} />
              <DetailBox label="Indiretos" value={String(selectedMember.indirectCount)} />
            </div>

            <div className="rounded-2xl border border-border/70 bg-muted/10 p-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Evolução</span>
                <span>{selectedMember.progress}%</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-muted/30">
                <div
                  className="h-2 rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(selectedMember.progress, 100))}%`,
                    background: `linear-gradient(90deg, ${getLevelColor(selectedMember.level)}, rgba(var(--brand-rgb),1))`,
                  }}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Linhagem
              </div>
              <div className="rounded-2xl border border-border/70 bg-muted/10 p-3 text-sm">
                <div className="text-muted-foreground">Discipulador atual</div>
                <div className="mt-1 font-semibold text-foreground">
                  {selectedDiscipler?.fullName ?? "Discipulador principal / raiz"}
                </div>
              </div>
              <div className="rounded-2xl border border-border/70 bg-muted/10 p-3">
                <div className="text-sm font-semibold">Discípulos diretos</div>
                <div className="mt-2 space-y-2">
                  {selectedDirectDisciples.length ? (
                    selectedDirectDisciples.map((member) => (
                      <div key={member.id} className="flex items-center justify-between text-sm">
                        <span className="truncate">{member.fullName}</span>
                        <Badge className="bg-muted/10">{member.directCount} abaixo</Badge>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm text-muted-foreground">Nenhum discípulo direto ativo.</div>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Histórico de encontros
              </div>
              <div className="space-y-2">
                {selectedMeetings.length ? (
                  selectedMeetings.map((meeting) => (
                    <div key={meeting.id} className="rounded-2xl border border-border/70 bg-muted/10 p-3">
                      <div className="text-sm font-semibold">{meeting.theme ?? "Encontro de discipulado"}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {formatDate(meeting.meetingAt, true)} • {meeting.status}
                      </div>
                      {meeting.notes ? (
                        <div className="mt-2 text-sm text-muted-foreground">{meeting.notes}</div>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <div className="rounded-2xl border border-border/70 bg-muted/10 p-3 text-sm text-muted-foreground">
                    Nenhum encontro registrado para este membro.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Observações pastorais
              </div>
              <div className="space-y-2">
                {selectedNotes.length ? (
                  selectedNotes.map((note) => (
                    <div key={note.id} className="rounded-2xl border border-border/70 bg-muted/10 p-3">
                      <div className="text-sm font-semibold">{note.title ?? "Observação pastoral"}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {formatDate(note.createdAt, true)}
                      </div>
                      <div className="mt-2 text-sm text-muted-foreground">{note.content}</div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-2xl border border-border/70 bg-muted/10 p-3 text-sm text-muted-foreground">
                    Nenhuma observação pastoral recente.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Histórico de alterações
              </div>
              <div className="space-y-2">
                {selectedHistory.length ? (
                  selectedHistory.map((item) => (
                    <div key={item.id} className="rounded-2xl border border-border/70 bg-muted/10 p-3">
                      <div className="text-sm font-semibold">{item.action}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {formatDate(item.createdAt, true)}
                      </div>
                      <div className="mt-2 text-sm text-muted-foreground">
                        {item.previousDisciplerName || item.newDisciplerName
                          ? `${item.previousDisciplerName ?? "—"} -> ${item.newDisciplerName ?? "—"}`
                          : item.note ?? "Sem observação"}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-2xl border border-border/70 bg-muted/10 p-3 text-sm text-muted-foreground">
                    Nenhum histórico registrado.
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <Link href={`/admin/discipleships?view=overview&discipler=${selectedMember.id}#discipleship-create-form`}>
                <Button className="w-full">
                  <GitBranchPlus className="mr-2 size-4" />
                  Adicionar discípulo
                </Button>
              </Link>
              {selectedMember.activeStatus ? (
                <Link href={`/admin/discipleships?view=overview&member=${selectedMember.id}#discipleship-transfer-form`}>
                  <Button className="w-full" variant="secondary">
                    <History className="mr-2 size-4" />
                    Transferir discípulo
                  </Button>
                </Link>
              ) : null}
              <Link href={`/admin/discipleships?view=meetings&member=${selectedMember.id}#discipleship-meetings`}>
                <Button className="w-full" variant="secondary">
                  <CircleDashed className="mr-2 size-4" />
                  Ver histórico
                </Button>
              </Link>
              <Link href="/admin/members">
                <Button className="w-full" variant="outline">
                  <UserRoundSearch className="mr-2 size-4" />
                  Abrir perfil
                </Button>
              </Link>
            </div>
          </motion.div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex size-12 items-center justify-center rounded-2xl bg-[rgba(var(--brand-rgb),0.12)] text-primary">
                <Users className="size-5" />
              </div>
              <div>
                <div className="text-sm font-semibold">Perfil do discipulado</div>
                <div className="text-xs text-muted-foreground">
                  Clique em um membro da rede para abrir o painel lateral.
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border/70 bg-muted/10 p-4 text-sm text-muted-foreground">
              Use os filtros no topo, arraste a rede e aproxime com zoom para acompanhar a multiplicação espiritual.
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Filter className="size-4" />
                Filtre por discipulador, status e nível.
              </div>
              <div className="flex items-center gap-2 text-muted-foreground">
                <Search className="size-4" />
                Busque rapidamente qualquer membro na rede.
              </div>
              <div className="flex items-center gap-2 text-muted-foreground">
                <GitBranchPlus className="size-4" />
                Adicione discípulos e acompanhe o crescimento por níveis.
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function DetailBox(props: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-muted/10 px-3 py-2">
      <div className="text-muted-foreground">{props.label}</div>
      <div className="mt-1 font-semibold text-foreground">{props.value}</div>
    </div>
  );
}

export function DiscipleshipNetworkClient(props: {
  members: MemberNode[];
  relationships: Relationship[];
  meetings: Meeting[];
  history: HistoryItem[];
  pastoralNotes: PastoralNote[];
  initialMemberId?: string | null;
  initialDisciplerFilter?: string | null;
}) {
  return <DiscipleshipNetworkCanvas {...props} />;
}
