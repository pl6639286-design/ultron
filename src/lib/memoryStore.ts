import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  makeConversationTitle,
  normalizeMemoryKey,
  type ConversationSummary,
  type MemoryCategory,
  type MemoryRecord,
} from './memoryEngine';
import type { ChatMessage } from './nvidiaClient';

const LOCAL_CONV_KEY = 'ultron_conversations_v1';
const LOCAL_MSGS_PREFIX = 'ultron_conv_msgs_v1_';
const LOCAL_MEMORIES_KEY = 'ultron_memories_v1';

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

/* ---------- Local storage helpers (instant offline/guest persistence) ---------- */

export function loadLocalConversations(): ConversationSummary[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_CONV_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function saveLocalConversations(list: ConversationSummary[]) {
  try {
    window.localStorage.setItem(LOCAL_CONV_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // ignore quota errors
  }
}

export function loadLocalConversationMessages(convId: string): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(`${LOCAL_MSGS_PREFIX}${convId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-100) : [];
  } catch {
    return [];
  }
}

export function saveLocalConversationMessages(convId: string, messages: ChatMessage[]) {
  try {
    window.localStorage.setItem(`${LOCAL_MSGS_PREFIX}${convId}`, JSON.stringify(messages.slice(-100)));
  } catch {
    // ignore quota errors
  }
}

export function deleteLocalConversation(convId: string) {
  try {
    window.localStorage.removeItem(`${LOCAL_MSGS_PREFIX}${convId}`);
  } catch {
    // ignore
  }
}

export function loadLocalMemories(): MemoryRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_MEMORIES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
  } catch {
    return [];
  }
}

export function saveLocalMemories(list: MemoryRecord[]) {
  try {
    window.localStorage.setItem(LOCAL_MEMORIES_KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    // ignore quota errors
  }
}

/* ---------- Cloud Firestore operations (verified signed-in user) ---------- */

export async function listCloudConversations(uid: string): Promise<ConversationSummary[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: typeof data.title === 'string' ? data.title : 'Conversation',
        lastMessagePreview: typeof data.lastMessagePreview === 'string' ? data.lastMessagePreview : '',
        messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadCloudMessages(uid: string, convId: string): Promise<ChatMessage[]> {
  const cleanConvId = safeId(convId);
  const path = `users/${uid}/conversations/${cleanConvId}/messages`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        role: data.role === 'assistant' ? 'assistant' : 'user',
        content: typeof data.content === 'string' ? data.content : '',
        timestamp: typeof data.timestampLabel === 'string' ? data.timestampLabel : '',
        modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
        mode: data.mode === 'live' || data.mode === 'demo' ? data.mode : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const convWriteQueues = new Map<string, Promise<void>>();
const knownCloudConvs = new Set<string>();

export async function persistMessageTurnCloud(
  uid: string,
  convId: string,
  firstUserText: string,
  newMessage: ChatMessage,
  totalMessageCount: number
): Promise<void> {
  const cleanConvId = safeId(convId);
  const queueKey = `${uid}:${cleanConvId}`;
  const prevTask = convWriteQueues.get(queueKey) ?? Promise.resolve();

  const run = async () => {
    const convPath = `users/${uid}/conversations/${cleanConvId}`;
    const msgPath = `${convPath}/messages/${safeId(newMessage.id)}`;
    try {
      const convRef = doc(db, convPath);
      const msgRef = doc(db, msgPath);

      let exists = knownCloudConvs.has(queueKey);
      if (!exists) {
        const existingSnap = await getDoc(convRef);
        exists = existingSnap.exists();
        if (exists) knownCloudConvs.add(queueKey);
      }

      const batch = writeBatch(db);
      const preview = newMessage.content.replace(/\s+/g, ' ').trim().slice(0, 180);
      const safeCount = Math.max(0, Math.min(5000, Math.floor(totalMessageCount)));

      if (!exists) {
        batch.set(convRef, {
          ownerId: uid,
          title: makeConversationTitle(firstUserText),
          lastMessagePreview: preview,
          messageCount: safeCount,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(convRef, {
          lastMessagePreview: preview,
          messageCount: safeCount,
          updatedAt: serverTimestamp(),
        });
      }

      const msgPayload: Record<string, unknown> = {
        ownerId: uid,
        conversationId: cleanConvId,
        role: newMessage.role,
        content: newMessage.content.slice(0, 4000),
        timestampLabel: (newMessage.timestamp || 'IST').slice(0, 40),
        createdAt: serverTimestamp(),
      };
      if (newMessage.modelUsed) {
        msgPayload.modelUsed = newMessage.modelUsed.slice(0, 120);
      }
      if (newMessage.mode === 'live' || newMessage.mode === 'demo') {
        msgPayload.mode = newMessage.mode;
      }

      batch.set(msgRef, msgPayload);
      await batch.commit();
      knownCloudConvs.add(queueKey);
    } catch (error) {
      knownCloudConvs.delete(queueKey);
      handleFirestoreError(error, OperationType.WRITE, msgPath);
    }
  };

  const nextTask = prevTask.catch(() => undefined).then(run);
  convWriteQueues.set(queueKey, nextTask);
  try {
    await nextTask;
  } finally {
    if (convWriteQueues.get(queueKey) === nextTask) {
      convWriteQueues.delete(queueKey);
    }
  }
}

export async function deleteCloudConversation(uid: string, convId: string): Promise<void> {
  const cleanConvId = safeId(convId);
  const convPath = `users/${uid}/conversations/${cleanConvId}`;
  try {
    await deleteDoc(doc(db, convPath));
    knownCloudConvs.delete(`${uid}:${cleanConvId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, convPath);
  }
}

export async function listCloudMemories(uid: string): Promise<MemoryRecord[]> {
  const path = `users/${uid}/memories`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const validCategories: MemoryCategory[] = ['profile', 'preference', 'project', 'fact', 'instruction'];
      const cat = validCategories.includes(data.category) ? (data.category as MemoryCategory) : 'fact';
      return {
        id: d.id,
        category: cat,
        key: typeof data.key === 'string' ? data.key : d.id,
        content: typeof data.content === 'string' ? data.content : '',
        source: data.source === 'auto' ? 'auto' : 'manual',
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCloudMemory(uid: string, record: MemoryRecord): Promise<void> {
  const cleanId = safeId(record.id);
  const path = `users/${uid}/memories/${cleanId}`;
  try {
    const ref = doc(db, path);
    const existing = await getDoc(ref);
    const cleanKey = normalizeMemoryKey(record.key);
    const cleanContent = record.content.trim().slice(0, 400);
    if (!cleanContent) return;

    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        category: record.category,
        key: cleanKey,
        content: cleanContent,
        source: record.source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          category: record.category,
          key: cleanKey,
          content: cleanContent,
          source: record.source,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudMemory(uid: string, memoryId: string): Promise<void> {
  const path = `users/${uid}/memories/${safeId(memoryId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
