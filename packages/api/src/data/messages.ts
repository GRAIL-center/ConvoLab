import type { DocumentData, Firestore } from '@google-cloud/firestore';
import { getFirestoreClient, prisma } from '@workspace/database';
import type { Message } from '@workspace/database';
import { createMessageAndIncrementSession } from './atomic.js';

function toTime(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') return new Date(value).getTime();
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  return 0;
}

/**
 * Creates a new message linked to a conversation session in Firestore.
 */
export async function createMessage(
  sessionId: string,
  data: Omit<Message, 'id' | 'sessionId'> & { id?: string }
): Promise<string> {
  return createMessageAndIncrementSession(sessionId, data);
}

/**
 * Retrieves a message by its ID.
 */
export async function getMessage(id: string): Promise<Message | null> {
  return prisma.message.findUnique({ where: { id } as any });
}

/**
 * Retrieves all messages belonging to a given session.
 */
export async function getMessagesForSession(sessionId: string): Promise<Message[]> {
  const messages = await prisma.message.findMany({
    where: { sessionId },
  });

  return messages.sort((a, b) => toTime(a.timestamp) - toTime(b.timestamp));
}

/**
 * Updates a message by ID.
 */
export async function updateMessage(
  id: string,
  data: Partial<Message>
): Promise<Message> {
  return prisma.message.update({
    where: { id } as any,
    data,
  });
}

/**
 * Updates several messages in one Firestore write batch: all of the updates
 * land or none do (replay a moment, B30 #329). Each `data` replaces the named
 * top-level fields, as updateMessage does. At most 500 per call (Firestore's
 * batch limit); callers here update two.
 */
export async function updateMessagesInBatch(
  updates: { id: string; data: Partial<Message> }[],
  firestore: Firestore = getFirestoreClient()
): Promise<void> {
  if (updates.length === 0) return;
  if (updates.length > 500) throw new Error('updateMessagesInBatch: more than 500 updates');
  const batch = firestore.batch();
  for (const { id, data } of updates) {
    batch.update(firestore.collection('messages').doc(id), data as DocumentData);
  }
  await batch.commit();
}

/**
 * Deletes a message by ID.
 */
export async function deleteMessage(id: string): Promise<void> {
  await prisma.message.delete({ where: { id } as any });
}
