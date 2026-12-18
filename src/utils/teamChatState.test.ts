import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTeamChatEvent,
  buildDirectChannelId,
  computeTotalTeamUnread,
  pruneExpiredTyping,
  type TeamChatClientState,
} from './teamChatState.ts';
import type { TeamChatChannel, TeamChatMessage } from '../types/teamChat.ts';

function makeMessage(overrides: Partial<TeamChatMessage> = {}): TeamChatMessage {
  return {
    id: overrides.id ?? 'msg-1',
    channelId: overrides.channelId ?? 'team-general',
    senderEmployeeId: overrides.senderEmployeeId ?? 'emp-2',
    senderName: overrides.senderName ?? 'Ірина Савченко',
    senderInitial: overrides.senderInitial ?? 'І',
    senderRole: overrides.senderRole ?? 'Керівник',
    text: overrides.text ?? 'Доброго ранку!',
    createdAtIso: overrides.createdAtIso ?? '2026-05-01T08:00:00.000Z',
    edited: overrides.edited ?? false,
    readBy: overrides.readBy ?? ['emp-2'],
    attachment: overrides.attachment,
  };
}

function makeChannel(overrides: Partial<TeamChatChannel> = {}): TeamChatChannel {
  return {
    id: overrides.id ?? 'team-general',
    kind: overrides.kind ?? 'group',
    title: overrides.title ?? 'Загальний чат',
    description: overrides.description ?? 'Новини колективу',
    avatarColor: overrides.avatarColor ?? '#004B9B',
    memberIds: overrides.memberIds ?? ['emp-1', 'emp-2', 'emp-4'],
    createdBy: overrides.createdBy ?? 'erp-system',
    createdAtIso: overrides.createdAtIso ?? '2026-05-01T07:00:00.000Z',
    unreadCount: overrides.unreadCount ?? 0,
    messages: overrides.messages ?? [],
  };
}

test('buildDirectChannelId produces canonical sorted DM id regardless of argument order', () => {
  assert.equal(buildDirectChannelId('emp-4', 'emp-1'), 'dm:emp-1:emp-4');
  assert.equal(buildDirectChannelId('emp-1', 'emp-4'), 'dm:emp-1:emp-4');
  assert.equal(buildDirectChannelId('emp-6', 'emp-2'), 'dm:emp-2:emp-6');
});

test('computeTotalTeamUnread sums positive unread counts across channels', () => {
  const channels = [
    makeChannel({ id: 'team-general', unreadCount: 2 }),
    makeChannel({ id: 'team-pos', unreadCount: 0 }),
    makeChannel({ id: 'dm:emp-1:emp-4', kind: 'direct', unreadCount: 3 }),
  ];
  assert.equal(computeTotalTeamUnread(channels), 5);
});

test('applyTeamChatEvent handles message:created idempotently and updates unread count correctly', () => {
  const initial: TeamChatClientState = {
    channels: [makeChannel({ id: 'team-general', unreadCount: 0 })],
    onlineEmployeeIds: ['emp-1'],
    typingIndicators: [
      {
        channelId: 'team-general',
        employeeId: 'emp-2',
        displayName: 'Ірина Савченко',
        expiresAt: Date.now() + 5000,
      },
    ],
  };

  const incoming = makeMessage({ id: 'msg-100', senderEmployeeId: 'emp-2', text: 'Кеги доставлено' });

  // Event received while user is on another screen -> unread increments and typing clears
  const afterFirst = applyTeamChatEvent(
    initial,
    { type: 'message:created', message: incoming },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: false }
  );
  assert.equal(afterFirst.channels[0].messages.length, 1);
  assert.equal(afterFirst.channels[0].unreadCount, 1);
  assert.equal(afterFirst.typingIndicators.length, 0);

  // Duplicate delivery (e.g. REST response + WS broadcast) must be strictly idempotent
  const afterDuplicate = applyTeamChatEvent(
    afterFirst,
    { type: 'message:created', message: incoming },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: false }
  );
  assert.equal(afterDuplicate.channels[0].messages.length, 1);
  assert.equal(afterDuplicate.channels[0].unreadCount, 1);

  // Incoming message while viewing that exact channel does NOT increment unread
  const secondMsg = makeMessage({ id: 'msg-101', senderEmployeeId: 'emp-2', text: 'Перевірено' });
  const whileViewing = applyTeamChatEvent(
    afterDuplicate,
    { type: 'message:created', message: secondMsg },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  assert.equal(whileViewing.channels[0].messages.length, 2);
  assert.equal(whileViewing.channels[0].unreadCount, 1);
});

test('applyTeamChatEvent handles message:updated, message:deleted, channel:read, and channel:created', () => {
  const msg1 = makeMessage({ id: 'm-1', senderEmployeeId: 'emp-1', text: 'Чернетка', readBy: ['emp-1'] });
  const msg2 = makeMessage({ id: 'm-2', senderEmployeeId: 'emp-2', text: 'Ок', readBy: ['emp-2'] });
  const state: TeamChatClientState = {
    channels: [makeChannel({ id: 'team-general', unreadCount: 1, messages: [msg1, msg2] })],
    onlineEmployeeIds: [],
    typingIndicators: [],
  };

  // Edit message
  const edited = applyTeamChatEvent(
    state,
    {
      type: 'message:updated',
      channelId: 'team-general',
      message: { ...msg1, text: 'Виправлено', edited: true },
    },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  assert.equal(edited.channels[0].messages[0].text, 'Виправлено');
  assert.equal(edited.channels[0].messages[0].edited, true);

  // Read receipt from colleague emp-2 adds emp-2 to readBy of msg1
  const afterPeerRead = applyTeamChatEvent(
    edited,
    {
      type: 'channel:read',
      channelId: 'team-general',
      employeeId: 'emp-2',
      readAtIso: '2026-05-01T09:00:00.000Z',
    },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  assert.ok(afterPeerRead.channels[0].messages[0].readBy.includes('emp-2'));
  assert.equal(afterPeerRead.channels[0].unreadCount, 1);

  // Read receipt from current user emp-1 clears unreadCount
  const afterSelfRead = applyTeamChatEvent(
    afterPeerRead,
    {
      type: 'channel:read',
      channelId: 'team-general',
      employeeId: 'emp-1',
      readAtIso: '2026-05-01T09:01:00.000Z',
    },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  assert.equal(afterSelfRead.channels[0].unreadCount, 0);
  assert.ok(afterSelfRead.channels[0].messages[1].readBy.includes('emp-1'));

  // Delete message
  const afterDelete = applyTeamChatEvent(
    afterSelfRead,
    { type: 'message:deleted', channelId: 'team-general', messageId: 'm-1' },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  assert.equal(afterDelete.channels[0].messages.length, 1);
  assert.equal(afterDelete.channels[0].messages[0].id, 'm-2');

  // Create channel (idempotent)
  const newChan = makeChannel({ id: 'ch-shift', title: 'Перезмінка' });
  const afterCreate = applyTeamChatEvent(
    afterDelete,
    { type: 'channel:created', channel: newChan },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  const afterCreateDup = applyTeamChatEvent(
    afterCreate,
    { type: 'channel:created', channel: newChan },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  assert.equal(afterCreateDup.channels.length, 2);
});

test('typing:update and pruneExpiredTyping track active colleague typing and expire stale entries', () => {
  const base: TeamChatClientState = {
    channels: [makeChannel({ id: 'team-general' })],
    onlineEmployeeIds: [],
    typingIndicators: [],
  };

  const withTyping = applyTeamChatEvent(
    base,
    {
      type: 'typing:update',
      channelId: 'team-general',
      employeeId: 'emp-4',
      displayName: 'Олександр Мороз',
      isTyping: true,
    },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  assert.equal(withTyping.typingIndicators.length, 1);
  assert.equal(withTyping.typingIndicators[0].employeeId, 'emp-4');

  // Self typing events are ignored
  const ignoringSelf = applyTeamChatEvent(
    withTyping,
    {
      type: 'typing:update',
      channelId: 'team-general',
      employeeId: 'emp-1',
      displayName: 'Даніїл',
      isTyping: true,
    },
    { currentEmployeeId: 'emp-1', activeChannelId: 'team-general', isChatsScreenOpen: true }
  );
  assert.equal(ignoringSelf.typingIndicators.length, 1);

  // Prune expired
  const expired = pruneExpiredTyping(ignoringSelf.typingIndicators, Date.now() + 10_000);
  assert.equal(expired.length, 0);
});
