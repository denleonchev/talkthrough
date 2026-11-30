import { useEffect, useRef } from 'react';
import { useChat } from './useChat';
import './ChatPanel.css';

const EXAMPLES = ['Add a contact named…', 'Change the last name to…', 'Stop'];

export function ChatPanel({ isCovered }: { isCovered: boolean }) {
  const messages = useChat();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  return (
    <section className="chat" aria-label="Conversation" inert={isCovered}>
      <div className="chat-messages" role="log" aria-label="Conversation" tabIndex={0} ref={listRef}>
        {messages.map((message, index) => (
          <p key={index} data-author={message.author}>
            {message.text}
          </p>
        ))}
      </div>
      {messages.length === 0 && (
        <div className="chat-examples">
          <h2>Try saying</h2>
          <ul>
            {EXAMPLES.map((example) => (
              <li key={example}>“{example}”</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
