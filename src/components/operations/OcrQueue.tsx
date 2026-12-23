import React, { useEffect, useState } from 'react';
import type { VaultDocumentRecord } from '../../types/crm';
import type { OcrJob } from '../../types/operations';
import {
  canAccessVaultDocument, OCR_MAX_INLINE_BYTES, OCR_MULTIMODAL_MIMES,
  type VaultAccessActor,
} from '../../utils/documentVaultLogic';
import { useConfirm } from '../ConfirmDialog';
import { request, describeError } from './request';

const url = '/api/vault/ocr-queue';
const labels = { queued: 'У черзі', running: 'Обробка', done: 'Готово', failed: 'Помилка' };
const active = (job: OcrJob) => job.state === 'queued' || job.state === 'running';

export function OcrQueue({ docs, actor, onCompleted }: {
  docs: VaultDocumentRecord[];
  actor: VaultAccessActor;
  onCompleted: (docs: VaultDocumentRecord[]) => void;
}) {
  const confirm = useConfirm();
  const [jobs, setJobs] = useState<OcrJob[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [version, setVersion] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    async function refresh() {
      try {
        const result = await request<{ jobs: OcrJob[]; completed: VaultDocumentRecord[] }>(url);
        if (!current) return;
        setJobs(result.jobs);
        setReady(true);
        setError('');
        if (result.completed.length) onCompleted(result.completed);
        if (result.jobs.some(active)) {
          const { worked } = await request<{ worked: boolean }>(url + '/next', {});
          if (current) timer = window.setTimeout(refresh, worked ? 750 : 6000);
        }
      } catch (err) {
        if (current) {
          setError(describeError(err));
          setReady(false);
        }
      }
    }
    void refresh();
    return () => { current = false; window.clearTimeout(timer); };
  }, [version, onCompleted]);

  const candidates = docs.filter((d) => d.ocrStatus !== 'completed' &&
    d.sizeBytes > 0 && d.sizeBytes <= OCR_MAX_INLINE_BYTES &&
    OCR_MULTIMODAL_MIMES.has(d.mimeType.split(';')[0].trim().toLowerCase()) &&
    canAccessVaultDocument(actor, d, 'ocr') &&
    !jobs.some((job) => job.documentId === d.id && active(job))).slice(0, 20);

  async function add() {
    const ok = await confirm({
      title: 'Додати скани в чергу OCR?',
      message: 'Ці файли буде надіслано до Gemini для розпізнавання. Реквізити можна застосувати після перевірки.',
      details: candidates.map((doc) => doc.title),
      confirmLabel: 'Додати в чергу',
      tone: 'warning',
    });
    if (!ok) return;
    setSending(true);
    setMessage('');
    try {
      const result = await request<{ added: number }>(url, { ids: candidates.map((doc) => doc.id) });
      setMessage('Додано в чергу · ' + result.added);
      setVersion((v) => v + 1);
    } catch (err) { setError(describeError(err)); }
    finally { setSending(false); }
  }

  return <section className="mb-4 rounded-2xl bg-slate-500/5 p-4 text-[13px] text-[#12141A] dark:text-white">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div>
        <strong>Пакетне OCR · мої завдання</strong>
        <p className="mt-1 opacity-75">До 20 нерозпізнаних PDF, JPG, PNG або WEBP за фільтром, до 15 МБ кожен.</p>
      </div>
      <div className="flex gap-3 items-center">
        <button className="underline" disabled={sending} onClick={() => setVersion((v) => v + 1)}>Оновити</button>
        <button className="rounded-full px-4 py-2 bg-[#004B9B] text-white disabled:opacity-40"
          disabled={!ready || sending || !candidates.length} onClick={() => void add()}>
          У чергу ({candidates.length})
        </button>
      </div>
    </div>
    {error && <p role="alert" className="mt-2 text-red-600 dark:text-red-300">{error}</p>}
    {message && <p role="status" className="mt-2">{message}</p>}
    {jobs.some(active) && <p className="mt-2">Залиште архів відкритим, якщо серверний воркер вимкнений. Прогрес зберігається.</p>}
    {jobs.length > 0 && <details className="mt-2">
      <summary className="cursor-pointer">Останні завдання · активних {jobs.filter(active).length} · помилок {jobs.filter((j) => j.state === 'failed').length}</summary>
      <ul className="max-h-48 overflow-y-auto space-y-1 pt-2">{jobs.map((job) =>
        <li key={job.documentId}>{docs.find((d) => d.id === job.documentId)?.title ?? job.documentId}
          {' · '}{labels[job.state]} · спроб {job.attempts}/3</li>)}</ul>
    </details>}
  </section>;
}
