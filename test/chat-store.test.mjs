import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MESSAGES,
  MAX_SESSIONS,
  baseChatScope,
  chatGroups,
  chatSourceOf,
  clearAllChats,
  updateChatGroup,
  createSession,
  deleteSession,
  loadActiveMessages,
  loadSessions,
  migrateLegacyChatScope,
  renameSession,
  saveSessions,
  scopedChatId,
} from '../lib/chat-store.js';

/** lib/chat-store.js 多会话存储：迁移 / 上限 / 增删改（注入 store，无 window）。 */

/** 极简 localStorage 桩（Map 语义，与 node 测试中的注入约定一致）。 */
function fakeStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
}

const msg = (role, content) => ({ role, content });

test('会话历史按题分组，同题优先，旧消息可见，书签去重且拒绝第三方 URL', () => {
  const store = fakeStore();
  store.setItem('stmt-chat-v1-abc001_1', JSON.stringify([msg('user', '旧提问')]));
  const path = `/a/chat/s/${crypto.randomUUID()}`;
  updateChatGroup('abc001_2', { problem: { id: 'abc001_2', title: '风力', platform: 'atcoder' }, path }, store);
  updateChatGroup('abc001_2', { path, title: '推导' }, store);
  updateChatGroup('abc001_2', { path: 'https://example.com/other' }, store);
  const groups = chatGroups('abc001_1', store);
  assert.deepEqual(groups.map((item) => item.scope), ['abc001_1', 'abc001_2']);
  assert.equal(groups[1].title, '风力');
  assert.deepEqual(groups[1].items.map((item) => item.title), ['推导']);
  updateChatGroup('abc001_2', { path, remove: true }, store);
  assert.equal(chatGroups('abc001_1', store).length, 1);
  clearAllChats(store);
  assert.equal(store.length, 0);
});

test('loadSessions: 无数据返回 null', () => {
  const st = fakeStore();
  assert.equal(loadSessions('p1', st), null);
});

test('loadSessions: 旧版数组键迁移为 legacy 会话（旧键保留）', () => {
  const st = fakeStore();
  st.setItem('stmt-chat-v1-P1', JSON.stringify([msg('user', '你好'), msg('assistant', '解答')]));
  const state = loadSessions('P1', st);
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].id, 'legacy');
  assert.equal(state.sessions[0].title, '默认会话');
  assert.equal(state.sessions[0].messages.length, 2);
  assert.equal(state.activeId, 'legacy');
  // 旧键保留不删（供回滚）
  assert.ok(st.getItem('stmt-chat-v1-P1'));
  // 已写入新键，二次读取直接命中
  assert.equal(loadSessions('P1', st).sessions[0].id, 'legacy');
});

test('createSession/saveSessions: 建会话置 active，重载仍在', () => {
  const st = fakeStore();
  const s1 = createSession('p1', '第一个', st);
  const s2 = createSession('p1', '第二个', st);
  assert.equal(s2.activeId, s2.sessions[0].id);
  assert.equal(s2.sessions.length, 2);
  const reloaded = loadSessions('p1', st);
  assert.equal(reloaded.sessions.length, 2);
  assert.equal(reloaded.activeId, s2.activeId);
});

test('saveSessions: 消息上限 60（保留最新）', () => {
  const st = fakeStore();
  const msgs = Array.from({ length: 80 }, (_, i) => msg('user', `m${i}`));
  saveSessions('p1', { activeId: 'a', sessions: [{ id: 'a', title: 't', createdAt: 1, updatedAt: 1, messages: msgs }] }, st);
  const state = loadSessions('p1', st);
  assert.equal(state.sessions[0].messages.length, MAX_MESSAGES);
  assert.equal(state.sessions[0].messages[0].content, 'm20');
});

test('saveSessions: 会话上限 20（updatedAt 新者保留）', () => {
  const st = fakeStore();
  const sessions = Array.from({ length: 25 }, (_, i) => ({
    id: `s${i}`,
    title: `t${i}`,
    createdAt: i,
    updatedAt: i,
    messages: [],
  }));
  saveSessions('p1', { activeId: 's0', sessions }, st);
  const state = loadSessions('p1', st);
  assert.equal(state.sessions.length, MAX_SESSIONS);
  // 排序后旧的最先被挤掉（s24 最新在前，s5+ 被裁掉）
  assert.ok(!state.sessions.some((s) => s.id === 's0'));
  assert.ok(state.sessions.some((s) => s.id === 's24'));
});

test('renameSession: 改名并标记 renamed；空名不动', () => {
  const st = fakeStore();
  createSession('p1', '原', st);
  const state = loadSessions('p1', st);
  const id = state.activeId;
  const next = renameSession('p1', id, '新名字', st);
  assert.equal(next.sessions[0].title, '新名字');
  assert.equal(next.sessions[0].renamed, true);
  assert.equal(renameSession('p1', id, '   ', st).sessions[0].title, '新名字');
});

test('deleteSession: 删 active 回落第一个；删光 activeId=null', () => {
  const st = fakeStore();
  const a = createSession('p1', 'a', st);
  const b = createSession('p1', 'b', st);
  const next = deleteSession('p1', b.activeId, st);
  assert.equal(next.activeId, a.activeId);
  const last = deleteSession('p1', a.activeId, st);
  assert.equal(last.sessions.length, 0);
  assert.equal(last.activeId, null);
});

test('loadActiveMessages: 返回 active 会话消息，无数据为空数组', () => {
  const st = fakeStore();
  assert.deepEqual(loadActiveMessages('none', st), []);
  createSession('p1', 't', st);
  assert.deepEqual(loadActiveMessages('p1', st), []);
});

test('clearAllChats: 双前缀全清并计数', () => {
  const st = fakeStore();
  st.setItem('stmt-chat-v1-a', '[]');
  st.setItem('stmt-chat-sessions-v1-b', '{}');
  st.setItem('stmt-other', 'keep');
  const n = clearAllChats(st);
  assert.equal(n, 2);
  assert.equal(st.getItem('stmt-other'), 'keep');
  assert.equal(st.getItem('stmt-chat-v1-a'), null);
});

test('来源作用域：解析、生成与非法后缀回落', () => {
  assert.equal(baseChatScope('abc001_1::inline'), 'abc001_1');
  assert.equal(baseChatScope('abc001_1'), 'abc001_1');
  assert.equal(chatSourceOf('abc001_1::inline'), 'inline');
  assert.equal(chatSourceOf('abc001_1::deepseek'), 'deepseek');
  assert.equal(chatSourceOf('abc001_1::other'), null);
  assert.equal(chatSourceOf('abc001_1'), null);
  assert.equal(scopedChatId('abc001_1', 'inline'), 'abc001_1::inline');
  assert.equal(scopedChatId('abc001_1::inline', 'deepseek'), 'abc001_1::deepseek');
  assert.equal(scopedChatId('global', 'other'), 'global');
});

test('旧版按题会话迁移到指定来源作用域，不覆盖已有目标', () => {
  const st = fakeStore();
  st.setItem('stmt-chat-sessions-v1-abc001_1', JSON.stringify({ activeId: 'a', sessions: [{ id: 'a', messages: [msg('user', '旧回答')] }] }));
  assert.equal(migrateLegacyChatScope('abc001_1', 'deepseek', st), true);
  assert.equal(st.getItem('stmt-chat-sessions-v1-abc001_1'), null);
  assert.equal(loadSessions('abc001_1::deepseek', st).sessions[0].messages[0].content, '旧回答');
  // 目标已有时不覆盖
  st.setItem('stmt-chat-sessions-v1-abc001_1', JSON.stringify({ activeId: 'b', sessions: [{ id: 'b', messages: [msg('user', '新回答')] }] }));
  assert.equal(migrateLegacyChatScope('abc001_1', 'deepseek', st), false);
  assert.equal(loadSessions('abc001_1::deepseek', st).sessions[0].messages[0].content, '旧回答');
  assert.equal(migrateLegacyChatScope('abc001_1', 'inline', st), true);
  assert.equal(loadSessions('abc001_1::inline', st).sessions[0].messages[0].content, '新回答');
});

test('旧版单会话迁移到来源作用域后保留旧键', () => {
  const st = fakeStore();
  st.setItem('stmt-chat-v1-abc001_1', JSON.stringify([msg('user', '旧单会话')]));
  assert.equal(migrateLegacyChatScope('abc001_1', 'inline', st), true);
  assert.equal(st.getItem('stmt-chat-v1-abc001_1'), null);
  assert.equal(st.getItem('stmt-chat-v1-abc001_1::inline'), JSON.stringify([msg('user', '旧单会话')]));
  assert.equal(loadSessions('abc001_1::inline', st).sessions[0].messages[0].content, '旧单会话');
});

test('对话来源隔离：DeepSeek 与站内 AI 会话、分组标题和书签互不混排', () => {
  const st = fakeStore();
  createSession('abc001_1::deepseek', 'D 会话', st);
  createSession('abc001_1::inline', 'I 会话', st);
  const path = `/a/chat/s/${crypto.randomUUID()}`;
  updateChatGroup('abc001_1::deepseek', { problem: { id: 'abc001_1', platform: 'atcoder', title: 'A+B' }, path }, st);
  const deepseekGroups = chatGroups('abc001_1::deepseek', st);
  const inlineGroups = chatGroups('abc001_1::inline', st);
  assert.deepEqual(deepseekGroups.map((g) => g.scope), ['abc001_1::deepseek']);
  assert.deepEqual(inlineGroups.map((g) => g.scope), ['abc001_1::inline']);
  assert.equal(deepseekGroups[0].title, 'A+B');
  assert.ok(deepseekGroups[0].items.some((item) => item.path === path));
  assert.equal(inlineGroups[0].title, 'A+B');
  assert.ok(!inlineGroups[0].items.some((item) => item.path === path));
  assert.equal(inlineGroups[0].items.some((item) => item.title === 'I 会话'), true);
  assert.equal(deepseekGroups[0].items.some((item) => item.title === 'D 会话'), true);
  // 分组元数据按基础题号共享存储键
  assert.ok(st.getItem('stmt-chat-group-v1-abc001_1'));
});

test('旧版未分来源的对话在 DeepSeek 历史可见，在站内 AI 历史不可见', () => {
  const st = fakeStore();
  st.setItem('stmt-chat-v1-abc001_1', JSON.stringify([msg('user', '旧版对话')]));
  const deepseek = chatGroups('abc001_1::deepseek', st);
  assert.deepEqual(deepseek.map((g) => g.scope), ['abc001_1::deepseek']);
  assert.equal(deepseek[0].items[0].messages[0].content, '旧版对话');
  assert.equal(chatGroups('abc001_1::inline', st).length, 0);
});
