import type { Express, Response } from 'express';
import type { DocumentVaultService } from '../../api/documentVault.ts';
import {
  AppSecurityError, requireAuthSession, validateStrictObject,
  type EmployeeAuthService, type AuthenticatedRequest,
} from '../../security/index.ts';
import { getErpPool } from '../erpDb.ts';
import { ensureDocumentVaultSchema } from '../documentVaultDb.ts';
import { countHistory, ensureInventory, parseCount, postCount } from './inventory.ts';
import { enqueue, ensureQueue, listJobs, parseBatch } from './queue.ts';
import { canScan, processNext } from './runner.ts';

async function queueDb() {
  const pool = await ensureDocumentVaultSchema();
  if (!pool) throw new AppSecurityError(503, 'QUEUE_UNAVAILABLE', 'Для черги OCR потрібна доступна PostgreSQL.');
  await ensureQueue(pool);
  return pool;
}

export function attachOperations(app: Express, auth: EmployeeAuthService, vault: DocumentVaultService) {
  type Employee = NonNullable<ReturnType<EmployeeAuthService['getEmployeeById']>>;
  const handle = (run: (req: AuthenticatedRequest, employee: Employee) => Promise<unknown>) =>
    async (req: AuthenticatedRequest, res: Response, next: (error: unknown) => void) => {
      try {
        res.set('Cache-Control', 'private, no-store');
        const session = req.authSession;
        const employee = session && auth.getEmployeeById(session.employeeId);
        if (!session || !employee || employee.classId !== session.classId) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Оновіть сесію співробітника.');
        }
        const data = await run(req, employee);
        res.json({ ok: true, data });
      } catch (err) {
        next(err instanceof AppSecurityError ? err :
          new AppSecurityError(503, 'OPERATION_UNAVAILABLE', 'Сервіс тимчасово недоступний. Повторіть спробу.'));
      }
    };

  const inventory = '/api/erp/inventory';
  const warehouseDb = async (employee: Employee) => {
    if (!auth.getClassDefinition(employee.classId).allowedScreens.includes('warehouse')) {
      throw new AppSecurityError(403, 'FORBIDDEN_MODULE', 'Доступ до складу заборонено.');
    }
    const pool = getErpPool();
    if (pool) await ensureInventory(pool);
    return pool;
  };
  app.get(inventory, requireAuthSession, handle(async (req, employee) => {
    const { productId } = validateStrictObject<{ productId?: string }>(req.query, {
      productId: { type: 'string', minLength: 1, maxLength: 120 },
    });
    const pool = await warehouseDb(employee);
    if (!pool) return { mode: 'demo', acts: [] };
    return { mode: 'postgres', acts: await countHistory(pool, productId) };
  }));
  app.post(inventory, requireAuthSession, handle(async (req, employee) => {
    const input = parseCount(req.body);
    const pool = await warehouseDb(employee);
    if (!pool) throw new AppSecurityError(503, 'DB_REQUIRED', 'Для проведення акта потрібна PostgreSQL.');
    return postCount(pool, employee.employeeId, input);
  }));

  const queue = '/api/vault/ocr-queue';
  app.post(queue, requireAuthSession, handle(async (req, employee) => {
    const ids = parseBatch(req.body);
    const pool = await queueDb();
    const docs = await vault.readQueueDocuments(ids);
    if (docs.length !== ids.length || !docs.every((doc) => canScan(employee, doc))) {
      throw new AppSecurityError(403, 'FORBIDDEN_BATCH', 'Перевірте доступ, формат, розмір та збереження сканів у БД.');
    }
    return { added: await enqueue(pool, employee.employeeId, ids) };
  }));
  app.get(queue, requireAuthSession, handle(async (_req, employee) => {
    const jobs = await listJobs(await queueDb(), employee.employeeId);
    const docs = await vault.readQueueDocuments(jobs.map((job) => job.documentId));
    const visible = docs.filter((doc) => canScan(employee, doc));
    const allowed = new Set(visible.map((doc) => doc.id));
    return {
      jobs: jobs.filter((job) => allowed.has(job.documentId)),
      completed: visible.filter((doc) => doc.ocrStatus === 'completed'),
    };
  }));
  // One bounded invocation per request works on serverless hosts without timers.
  app.post(queue + '/next', requireAuthSession, handle(async (req, employee) => {
    validateStrictObject(req.body, {});
    return { worked: await processNext(await queueDb(), auth, vault, employee.employeeId) };
  }));

  // Only server.ts starts this loop, sharing the running ERP employee directory.
  app.locals.processVaultJob = async () => processNext(await queueDb(), auth, vault);
}
