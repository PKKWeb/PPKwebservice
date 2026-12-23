import type { ProductUnit } from './crm';

export type InventoryInput = {
  requestId: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  expected: number;
  actual: number;
  revision: number;
};

export type InventoryAct = Omit<InventoryInput, 'revision'> & {
  revision: number;
  delta: number;
  employeeId: string;
  postedAt: string;
};

export type OcrJob = {
  documentId: string;
  state: 'queued' | 'running' | 'done' | 'failed';
  attempts: number;
  updatedAt: string;
};
