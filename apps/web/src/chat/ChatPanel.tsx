import { MESSAGE_MAX_LENGTH } from '@talkthrough/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useChat } from './useChat';
import './ChatPanel.css';

export function ChatPanel() {
  const { messages, canSend, sendMessage } = useChat();
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const text = draft.trim();

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSend || !text) return;
    sendMessage(text);
    setDraft('');
  };

  return (
    <section className="chat" aria-label="Chat">
      <div className="chat-messages" role="log" ref={listRef}>
        {messages.map((message, index) => (
          <p key={index} data-author={message.author}>
            {message.text}
          </p>
        ))}
      </div>
      <form onSubmit={handleSubmit}>
        <input
          aria-label="Message"
          autoComplete="off"
          maxLength={MESSAGE_MAX_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button disabled={!canSend || !text}>Send</button>
      </form>
    </section>
  );
}
