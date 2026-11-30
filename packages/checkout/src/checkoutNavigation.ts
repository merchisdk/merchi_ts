import type { MerchiCheckoutTab } from './types';

export function advanceCheckoutTab(
  tabs: MerchiCheckoutTab[],
  activeTabIndex: number,
) {
  const nextIndex = activeTabIndex + 1;
  const nextTab = tabs[nextIndex];
  if (!nextTab) return null;

  const nextTabs = [...tabs];
  nextTabs[nextIndex] = { ...nextTab, disabled: false };
  return { tabs: nextTabs, activeTabIndex: nextIndex };
}
