import { useCallback, useEffect, useRef, useState } from 'react';
import apiClient from '@/api/client';

type Message = { id: string; author: string; authorUid: string; text: string | null; createdAt: string };
type Page = { messages: Message[]; nextCursor: string | null };
type Session = { uid: string; canSend: boolean };
type Reply<T> = { data: T };

// Mount with a trip + account key. Never persist chat data across sessions.
export function useTripChat(tripId: string, operationId: () => string) {
  const [session, setSession] = useState<Session>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const pending = useRef<{ text: string; operationId: string } | null>(null);
  const generation = useRef(0);
  const url = '/connect/trips/' + encodeURIComponent(tripId) + '/messages';

  const fetchPage = useCallback(async (current: number, before?: string) => {
    try {
      if (!before) {
        const { data } = await apiClient.post<Reply<Session>>('/connect/session', { tripId });
        if (generation.current !== current) return;
        setSession({ uid: data.uid, canSend: data.canSend });
        if (!data.canSend) {
          pending.current = null;
          setDraft('');
        }
      }
      const { data } = await apiClient.get<Reply<Page>>(url + (before ? '?before=' + encodeURIComponent(before) : ''));
      if (generation.current !== current) return;
      const page = [...data.messages].reverse();
      setMessages(old => before ? [...page, ...old] : page);
      setCursor(data.nextCursor);
    } catch (loadError) {
      if (generation.current !== current) return;
      if ([401, 403, 404].includes((loadError as { statusCode?: number })?.statusCode ?? 0)) {
        pending.current = null;
        setDraft('');
      }
      setSession(undefined);
      setMessages([]);
      setCursor(null);
      setError('Chat unavailable. Check your connection and trip access, then refresh.');
    } finally {
      if (generation.current === current) setBusy(false);
    }
  }, [tripId, url]);

  const load = useCallback((before?: string) => {
    setBusy(true);
    setError('');
    return fetchPage(++generation.current, before);
  }, [fetchPage]);

  useEffect(() => {
    const requestGeneration = generation;
    void fetchPage(++requestGeneration.current);
    return () => { requestGeneration.current++; };
  }, [fetchPage]);

  const send = async () => {
    const text = draft.trim();
    if (!session?.canSend || busy || !text || text.length > 2000) return;
    const current = ++generation.current;
    setBusy(true);
    try {
      if (pending.current?.text !== text) pending.current = { text, operationId: operationId() };
      await apiClient.post(url, pending.current);
      if (generation.current !== current) return;
      pending.current = null;
      setDraft('');
      await load();
    } catch (error) {
      if (generation.current !== current) return;
      if ([401, 403, 404].includes((error as { statusCode?: number })?.statusCode ?? 0)) {
        setSession(undefined);
        setMessages([]);
        setCursor(null);
        setDraft('');
        pending.current = null;
        setBusy(false);
        setError('Chat unavailable. Refresh to check trip access.');
        return;
      }
      setError('Send unconfirmed. Retry unchanged to avoid duplicates.');
      setBusy(false);
    }
  };
  return { session, messages, cursor, draft, setDraft, error, busy, load, send };
}
