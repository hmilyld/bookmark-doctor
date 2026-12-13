import { useCallback, useMemo, useState } from 'react';

/**
 * 勾选状态。文件夹级勾选由调用方把子树的 id 传进 apply，
 * 这里只维护集合本身和「当前可见范围内选了多少」。
 */
export function useSelection(visibleIds: string[]) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const apply = useCallback((ids: string[], checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const clear = useCallback(() => setSelected(new Set()), []);

  const onScreen = useMemo(() => {
    let count = 0;
    for (const id of visibleIds) if (selected.has(id)) count += 1;
    return count;
  }, [visibleIds, selected]);

  return {
    selected,
    toggle,
    apply,
    clear,
    allSelected: visibleIds.length > 0 && onScreen === visibleIds.length,
    someSelected: onScreen > 0 && onScreen !== visibleIds.length,
  };
}
