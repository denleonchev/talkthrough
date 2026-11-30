import { ChatPanel } from './chat/ChatPanel';
import { SessionLogPanel } from './session-log/SessionLogPanel';
import { SessionScreen } from './session/SessionScreen';
import { VoicePanel } from './voice/VoicePanel';
import './app.css';

export function App() {
  return (
    <div className="page">
      <header>
        <h1>Talkthrough</h1>
        <p>Voice agent for EspoCRM · prototype</p>
      </header>
      <main>
        <SessionScreen />
        <aside>
          <VoicePanel />
          <ChatPanel />
          <SessionLogPanel />
        </aside>
      </main>
    </div>
  );
}
