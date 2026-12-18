// Items ticked in the 'DB에서 추가' picker before they go into an estimate (or a template) together. Pure functions only,
// with no imports, so the estimate page and the tests share them.

export type PickableMaterial = {
  _id?: string;
  category?: string;
  process?: string;
  name?: string;
  spec?: string;
  unit?: string;
  unitPrice?: number;
  commonOptions?: string[];
};

// commonOption: the saved 공통 항목 used as the 품명 ('' for the item itself). library: the DB it was picked from, which
// decides the line's 분류 as a single pick would.
export type DbPick<M extends PickableMaterial = PickableMaterial> = {
  key: string;
  material: M;
  library: 'estimate' | 'full';
  commonOption: string;
};

// The item's own key: its _id, or (imported items without one) 분류-공종-품명-규격.
export function materialPickKey(material: PickableMaterial): string {
  return material._id || `${material.category}-${material.process}-${material.name}-${material.spec}`;
}

// One pick per item and 공통 항목, whichever DB it was ticked in.
export function dbPickKey(material: PickableMaterial, commonOption = ''): string {
  return `${materialPickKey(material)}\u0000${commonOption}`;
}

export function makeDbPick<M extends PickableMaterial>(material: M, library: 'estimate' | 'full', commonOption = ''): DbPick<M> {
  return { key: dbPickKey(material, commonOption), material, library, commonOption };
}

// The 공종 the picker lists the item under.
export function pickProcessLabel(material: PickableMaterial): string {
  return material.process || material.category || '기타 공정';
}

export function toggleDbPick<M extends PickableMaterial>(picks: DbPick<M>[], pick: DbPick<M>): DbPick<M>[] {
  return picks.some((item) => item.key === pick.key) ? picks.filter((item) => item.key !== pick.key) : [...picks, pick];
}

// '이 목록 모두 선택': every candidate already picked takes them all out (others stay); otherwise the missing ones follow.
export function toggleDbPicks<M extends PickableMaterial>(picks: DbPick<M>[], candidates: DbPick<M>[]): DbPick<M>[] {
  const picked = new Set(picks.map((item) => item.key));
  if (candidates.every((item) => picked.has(item.key))) {
    const removing = new Set(candidates.map((item) => item.key));
    return picks.filter((item) => !removing.has(item.key));
  }
  const missing = candidates.filter((item, index) => !picked.has(item.key) && candidates.findIndex((other) => other.key === item.key) === index);
  return [...picks, ...missing];
}

export function dbPickSelectionState(picks: DbPick[], candidates: DbPick[]): 'all' | 'some' | 'none' {
  const picked = new Set(picks.map((item) => item.key));
  const count = candidates.filter((item) => picked.has(item.key)).length;
  return count === 0 ? 'none' : count === candidates.length ? 'all' : 'some';
}

// By 공종, each 공종 where its first pick was; picks keep their order inside it.
export function groupDbPicks<M extends PickableMaterial>(picks: DbPick<M>[]): { label: string; picks: DbPick<M>[] }[] {
  const groups = new Map<string, DbPick<M>[]>();
  picks.forEach((pick) => {
    const label = pickProcessLabel(pick.material);
    const list = groups.get(label);
    if (list) list.push(pick);
    else groups.set(label, [pick]);
  });
  return Array.from(groups.entries()).map(([label, groupPicks]) => ({ label, picks: groupPicks }));
}

export function orderedDbPicks<M extends PickableMaterial>(picks: DbPick<M>[]): DbPick<M>[] {
  return groupDbPicks(picks).flatMap((group) => group.picks);
}

// An item changed with 'DB 수정' after it was ticked goes in as it is now.
export function refreshDbPickMaterial<M extends PickableMaterial>(pick: DbPick<M>, materials: M[]): M {
  const id = pick.material._id;
  return (id && materials.find((item) => item._id === id)) || pick.material;
}

// Every pick as the DB has it now (its 단가 and 공종 after a 'DB 수정'), so the list shows what will go in.
export function refreshDbPicks<M extends PickableMaterial>(picks: DbPick<M>[], materials: M[]): DbPick<M>[] {
  return picks.map((pick) => {
    const material = refreshDbPickMaterial(pick, materials);
    return material === pick.material ? pick : { ...pick, material };
  });
}
