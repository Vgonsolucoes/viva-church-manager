type NetworkBond = {
  id: string;
  disciplerId: string;
  coDisciplerId?: string | null;
  discipleId: string;
};

// Only the visual graph is grouped. Individual records and their history stay intact.
export function groupDiscipleshipGraph<T extends NetworkBond>(
  relationships: T[],
  coupleRelationships: NetworkBond[] = relationships,
) {
  const parents = new Map<string, string>();
  const find = (id: string): string => {
    const parent = parents.get(id);
    if (!parent || parent === id) return id;
    const root = find(parent);
    parents.set(id, root);
    return root;
  };
  for (const row of coupleRelationships) {
    if (!row.coDisciplerId) continue;
    const primary = find(row.disciplerId);
    const partner = find(row.coDisciplerId);
    if (primary !== partner) parents.set(partner, primary);
    if (!parents.has(primary)) parents.set(primary, primary);
  }
  const memberToNode = new Map<string, string>();
  const peopleByNode = new Map<string, string[]>();
  for (const id of parents.keys()) {
    const owner = find(id);
    memberToNode.set(id, owner);
    const people = peopleByNode.get(owner) ?? [owner];
    if (!people.includes(id)) people.push(id);
    peopleByNode.set(owner, people);
  }
  const nodeFor = (id: string) => memberToNode.get(id) ?? id;
  const seen = new Set<string>();
  const grouped: T[] = [];
  for (const row of relationships) {
    const source = nodeFor(row.disciplerId);
    const target = nodeFor(row.discipleId);
    const key = JSON.stringify([source, target]);
    if (source === target || seen.has(key)) continue;
    seen.add(key);
    grouped.push({ ...row, disciplerId: source, coDisciplerId: null, discipleId: target });
  }
  return { relationships: grouped, peopleByNode, memberToNode, nodeFor };
}
