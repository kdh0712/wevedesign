// The management page's tabs and who may open them. Shared with 빠른 찾기 (app/lib/quick-find.ts), which offers a function
// only when its tab opens for the account. Pure, so the tests load it directly.
import { LAB_TAB_PERMISSIONS } from './manager-lab.ts';
import { effectivePermissions, type ManagerIdentity, type ManagerPermission } from './manager-permissions.ts';

export const MANAGER_TAB_KEYS = [
  'dashboard',
  'consultations',
  'sites',
  'estimates',
  'sales',
  'acquisition',
  'inventory',
  'vendors',
  'portfolio',
  'integrations',
  'lab',
  'accounts',
  'trash',
] as const;
export type ManagerTabKey = (typeof MANAGER_TAB_KEYS)[number];

// A tab that is not itself an account permission opens with this permission (tabs are otherwise named after their permission).
// The merged 고객·현장 tab opens with either the customers or the sites permission; 실험실 with any menu permission.
const TAB_PERMISSION: Partial<Record<ManagerTabKey, readonly ManagerPermission[]>> = {
  sites: ['sites', 'customers'],
  acquisition: ['sites'],
  lab: LAB_TAB_PERMISSIONS,
};

// 휴지통 is not offered as an account permission and 계정 권한 is never granted to staff, so both stay admin only.
export function canOpenTab(user: ManagerIdentity | null | undefined, tab: ManagerTabKey): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const granted: string[] = effectivePermissions(user.role, user.permissions);
  return (TAB_PERMISSION[tab] ?? [tab]).some((permission) => granted.includes(permission));
}
