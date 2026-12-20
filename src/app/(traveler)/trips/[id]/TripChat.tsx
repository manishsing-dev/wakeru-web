'use client';

import { useTripChat } from './useTripChat';

export function TripChat({ tripId }: { tripId: string }) {
  const chat = useTripChat(tripId, () => crypto.randomUUID());
  return (
    <section className="mx-auto max-w-2xl space-y-4 rounded-2xl border p-5" aria-label="Trip chat">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Trip chat</h2>
        <button type="button" disabled={chat.busy} onClick={() => void chat.load()}>{chat.busy ? 'Updating…' : 'Refresh'}</button>
      </div>
      {chat.error && <p role="alert">{chat.error}</p>}
      {chat.cursor && <button type="button" disabled={chat.busy} onClick={() => void chat.load(chat.cursor!)}>Earlier messages</button>}
      {chat.session && !chat.messages.length && !chat.busy && <p>No messages yet.</p>}
      <ol className="space-y-3" aria-live="polite">
        {chat.messages.map(message => (
          <li key={message.id} className="rounded-xl bg-current/5 p-3 [overflow-wrap:anywhere]">
            <strong>{message.authorUid === chat.session?.uid ? 'You' : message.author}</strong>
            <time className="ml-2 text-xs opacity-75" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString()}</time>
            <p className="whitespace-pre-wrap">{message.text ?? 'Message removed'}</p>
          </li>
        ))}
      </ol>
      {chat.session?.canSend ? (
        <form className="flex items-end gap-3" onSubmit={event => { event.preventDefault(); void chat.send(); }}>
          <textarea className="min-w-0 flex-1 rounded-xl border bg-transparent p-3" maxLength={2000} disabled={chat.busy}
            aria-label="Message trip members" placeholder="Message trip members" value={chat.draft} onChange={e => chat.setDraft(e.target.value)} />
          <button className="rounded-xl border px-4 py-3 font-semibold disabled:opacity-50" type="submit" disabled={chat.busy || !chat.draft.trim()}>Send</button>
        </form>
      ) : chat.session && <p>Read-only access</p>}
    </section>
  );
}
