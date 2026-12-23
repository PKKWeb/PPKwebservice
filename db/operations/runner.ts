import type pg from 'pg';
import type { DocumentVaultService } from '../../api/documentVault.ts';
import type { EmployeeAuthService } from '../../security/employeeAuth.ts';
import type { VaultDocumentRecord } from '../../src/types/crm.ts';
import {
  canAccessVaultDocument, OCR_MAX_INLINE_BYTES, OCR_MULTIMODAL_MIMES,
  type VaultAccessActor,
} from '../../src/utils/documentVaultLogic.ts';
import { claim, finishJob, releaseJob } from './queue.ts';

export function canScan(actor: VaultAccessActor, doc: VaultDocumentRecord) {
  return canAccessVaultDocument(actor, doc, 'read') && canAccessVaultDocument(actor, doc, 'ocr') &&
    OCR_MULTIMODAL_MIMES.has(doc.mimeType.split(';')[0].trim().toLowerCase()) &&
    doc.sizeBytes > 0 && doc.sizeBytes <= OCR_MAX_INLINE_BYTES;
}

export async function processNext(
  pool: pg.Pool, auth: EmployeeAuthService, vault: DocumentVaultService, onlyEmployee?: string
) {
  const lease = await claim(pool, onlyEmployee);
  if (!lease) return false;
  try {
    const profile = auth.getEmployeeById(lease.employeeId);
    const [doc] = await vault.readQueueDocuments([lease.id]);
    if (!profile || !doc || !canScan(profile, doc)) {
      await releaseJob(pool, lease, true);
      return true;
    }
    const actor = { employeeId: profile.employeeId, classId: profile.classId,
      assignedOutlet: profile.assignedOutlet, name: profile.fullName };
    if (doc.ocrStatus === 'completed') {
      await finishJob(pool, lease, actor);
      return true;
    }
    await vault.runOcrExtraction(doc.id, actor, undefined, {
      queued: {
        source: doc,
        save: async (text, extracted) => {
          const current = auth.getEmployeeById(lease.employeeId);
          if (!current || !canScan(current, doc)) {
            await releaseJob(pool, lease, true);
            return false;
          }
          return finishJob(pool, lease, actor, { text, extracted });
        },
      },
    });
  } catch {
    await releaseJob(pool, lease);
  }
  return true;
}
