import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTelegramServerEvent,
  computeTotalTelegramUnread,
  filterTelegramDialogs,
  INITIAL_TELEGRAM_STATE,
  sortDialogsByActivity,
  type TelegramClientState,
} from './telegramChatState.ts';
import type { TelegramDialogSummary, TelegramMessageItem } from '../types/telegram.ts';

function makeDialog(overrides: Partial<TelegramDialogSummary> = {}): TelegramDialogSummary {
  return {
    id: overrides.id ?? '1001',
    title: overrides.title ?? 'Ірина Савченко',
    kind: overrides.kind ?? 'user',
    username: overrides.username ?? '@iryna_pinta',
    phone: overrides.phone ?? '+380971112233',
    unreadCount: overrides.unreadCount ?? 0,
    pinned: overrides.pinned ?? false,
    archived: overrides.archived ?? false,
    muted: overrides.muted ?? false,
    lastMessage: overrides.lastMessage ?? 'Привіт',
    lastMessageId: overrides.lastMessageId ?? 10,
    lastMessageDateIso: overrides.lastMessageDateIso ?? '2026-06-01T09:00:00.000Z',
    lastMessageOut: overrides.lastMessageOut ?? false,
    participantsCount: overrides.participantsCount ?? null,
    online: overrides.online ?? false,
    verified: overrides.verified ?? false,
    avatarColor: overrides.avatarColor ?? '#004B9B',
    hasPhoto: overrides.hasPhoto ?? false,
  };
}

function makeMsg(overrides: Partial<TelegramMessageItem> = {}): TelegramMessageItem {
  return {
    id: overrides.id ?? 11,
    dialogId: overrides.dialogId ?? '1001',
    text: overrides.text ?? 'Кеги вже на складі',
    dateIso: overrides.dateIso ?? '2026-06-01T10:00:00.000Z',
    out: overrides.out ?? false,
    senderId: overrides.senderId ?? '1001',
    senderName: overrides.senderName ?? 'Ірина Савченко',
    edited: overrides.edited ?? false,
    replyToMsgId: overrides.replyToMsgId ?? null,
    mediaKind: overrides.mediaKind ?? null,
    mediaFileName: overrides.mediaFileName ?? null,
    mediaMimeType: overrides.mediaMimeType ?? null,
    mediaSizeBytes: overrides.mediaSizeBytes ?? null,
    read: overrides.read ?? true,
  };
}

test('computeTotalTelegramUnread ignores muted and archived dialogs', () => {
  const dialogs = [
    makeDialog({ id: '1', unreadCount: 3 }),
    makeDialog({ id: '2', unreadCount: 10, muted: true }),
    makeDialog({ id: '3', unreadCount: 5, archived: true }),
    makeDialog({ id: '4', unreadCount: 2 }),
  ];
  assert.equal(computeTotalTelegramUnread(dialogs), 5);
});

test('sortDialogsByActivity keeps pinned dialogs first then sorts by latest message date', () => {
  const dialogs = [
    makeDialog({ id: '1', lastMessageDateIso: '2026-06-01T08:00:00.000Z' }),
    makeDialog({ id: '2', pinned: true, lastMessageDateIso: '2026-06-01T07:00:00.000Z' }),
    makeDialog({ id: '3', lastMessageDateIso: '2026-06-01T12:00:00.000Z' }),
  ];
  const sorted = sortDialogsByActivity(dialogs);
  assert.deepEqual(
    sorted.map((d) => d.id),
    ['2', '3', '1']
  );
});

test('filterTelegramDialogs filters by category, unread status, and search query', () => {
  const dialogs = [
    makeDialog({ id: '1', kind: 'user', title: 'Максим Бойко', unreadCount: 1 }),
    makeDialog({ id: '2', kind: 'group', title: 'Склад Одеса', unreadCount: 0 }),
    makeDialog({ id: '3', kind: 'channel', title: 'Новини Пивоварень', unreadCount: 4 }),
    makeDialog({ id: '4', kind: 'user', title: 'Архівний', archived: true, unreadCount: 2 }),
  ];

  assert.equal(filterTelegramDialogs(dialogs, 'all', '').length, 3);
  assert.deepEqual(
    filterTelegramDialogs(dialogs, 'group', '').map((d) => d.id),
    ['2']
  );
  assert.deepEqual(
    filterTelegramDialogs(dialogs, 'unread', '').map((d) => d.id),
    ['1', '3']
  );
  assert.deepEqual(
    filterTelegramDialogs(dialogs, 'all', 'склад').map((d) => d.id),
    ['2']
  );
});

test('applyTelegramServerEvent handles message creation idempotently, edits, deletes, read receipts, and logout', () => {
  const base: TelegramClientState = {
    ...INITIAL_TELEGRAM_STATE,
    status: {
      configured: true,
      status: 'authorized',
      canManageConnection: true,
      account: {
        id: '999',
        firstName: 'Даніїл',
        lastName: '',
        username: '@daniil',
        phone: '+380••••••88',
      },
    },
    dialogs: [makeDialog({ id: '1001', unreadCount: 0, lastMessageId: 10 })],
    messagesByDialog: { '1001': [makeMsg({ id: 10, text: 'Старе' })] },
  };

  const incoming = makeMsg({ id: 11, text: 'Нова поставка', out: false });
  const afterNew = applyTelegramServerEvent(
    base,
    { type: 'tg:message:created', dialogId: '1001', message: incoming },
    { activeDialogId: '1001', isChatsScreenOpen: false }
  );
  assert.equal(afterNew.messagesByDialog['1001'].length, 2);
  assert.equal(afterNew.dialogs[0].unreadCount, 1);
  assert.equal(afterNew.dialogs[0].lastMessage, 'Нова поставка');

  // Idempotent duplicate delivery
  const afterDup = applyTelegramServerEvent(
    afterNew,
    { type: 'tg:message:created', dialogId: '1001', message: incoming },
    { activeDialogId: '1001', isChatsScreenOpen: false }
  );
  assert.equal(afterDup.messagesByDialog['1001'].length, 2);
  assert.equal(afterDup.dialogs[0].unreadCount, 1);

  // Edit updates message & dialog preview
  const afterEdit = applyTelegramServerEvent(
    afterDup,
    {
      type: 'tg:message:updated',
      dialogId: '1001',
      message: { ...incoming, text: 'Нова поставка (оновлено)', edited: true },
    },
    { activeDialogId: '1001', isChatsScreenOpen: true }
  );
  assert.equal(afterEdit.dialogs[0].lastMessage, 'Нова поставка (оновлено)');
  assert.equal(afterEdit.messagesByDialog['1001'][1].edited, true);

  // Read receipt resets unreadCount
  const afterRead = applyTelegramServerEvent(
    afterEdit,
    { type: 'tg:dialog:read', dialogId: '1001' },
    { activeDialogId: '1001', isChatsScreenOpen: true }
  );
  assert.equal(afterRead.dialogs[0].unreadCount, 0);

  // Delete removes message and rolls dialog preview back to previous tail
  const afterDelete = applyTelegramServerEvent(
    afterRead,
    { type: 'tg:message:deleted', dialogId: '1001', messageIds: [11] },
    { activeDialogId: '1001', isChatsScreenOpen: true }
  );
  assert.equal(afterDelete.messagesByDialog['1001'].length, 1);
  assert.equal(afterDelete.dialogs[0].lastMessage, 'Старе');

  // Disconnect clears dialogs & cached messages
  const afterLogout = applyTelegramServerEvent(
    afterDelete,
    {
      type: 'tg:status',
      snapshot: {
        configured: true,
        status: 'disconnected',
        account: null,
        canManageConnection: false,
      },
    },
    { activeDialogId: '1001', isChatsScreenOpen: true }
  );
  assert.equal(afterLogout.dialogs.length, 0);
  assert.deepEqual(afterLogout.messagesByDialog, {});
});
