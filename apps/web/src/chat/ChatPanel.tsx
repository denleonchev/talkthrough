import { useEffect, useRef } from 'react';
import { useChat } from './useChat';
import './ChatPanel.css';

export function ChatPanel() {
  const messages = useChat();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  return (
    <section className="chat" aria-labelledby="chat-title">
      <h2 id="chat-title">Conversation</h2>
      <div className="chat-messages" role="log" aria-labelledby="chat-title" tabIndex={0} ref={listRef}>
        {messages.map((message, index) => (
          <p key={index} data-author={message.author}>
            {message.text}
          </p>
        ))}
      </div>
    </section>
  );
}
