import type { EmployeeClassId, RetailOutlet } from '../src/types/crm.ts';

export interface Actor {
  employeeId: string;
  classId: EmployeeClassId;
  displayName: string;
  assignedOutlet?: RetailOutlet;
}

export const roles = {
  owner: 'Власник', warehouse_keeper: 'Комірник', cashier: 'Касир', accountant: 'Бухгалтер',
} satisfies Record<EmployeeClassId, string>;

export function isClassId(value: unknown): value is EmployeeClassId {
  return typeof value === 'string' && Object.hasOwn(roles, value);
}

export const outlets: readonly RetailOutlet[] = ['Точка «Центр»', 'Точка «Таїрова»', 'Точка «Привоз»'];

const grants = {
  'ai.status': ['owner', 'accountant', 'cashier', 'warehouse_keeper'],
  'assistant.chat': ['owner', 'accountant', 'cashier', 'warehouse_keeper'],
  'pos.sell': ['owner', 'cashier'],
  'stock.dispatch': ['owner', 'warehouse_keeper'],
  'finance.read': ['owner', 'accountant'],
  'roles.manage': ['owner'],
} satisfies Record<string, EmployeeClassId[]>;

export type Action = keyof typeof grants;

// Pass the outlet of the server-side resource, never a client-provided role.
export function can(actor: Actor, action: Action, outlet?: RetailOutlet): boolean {
  if (!Object.hasOwn(grants, action)) return false;
  const allowed: readonly EmployeeClassId[] = grants[action];
  if (!allowed.includes(actor.classId)) return false;
  if (action === 'pos.sell' || action === 'stock.dispatch') {
    if (!outlet || !outlets.includes(outlet)) return false;
    if (actor.classId === 'cashier') return actor.assignedOutlet === outlet;
  }
  return true;
}
