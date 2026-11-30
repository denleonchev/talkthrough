import { ChatPanel } from './chat/ChatPanel';
import { SessionLogPanel } from './session-log/SessionLogPanel';
import { SessionScreen } from './session/SessionScreen';
import { VoicePanel } from './voice/VoicePanel';
import './app.css';

export function App() {
  return (
    <main>
      <h1>Talkthrough</h1>
      <VoicePanel />
      <SessionScreen />
      <ChatPanel />
      <SessionLogPanel />
    </main>
  );
}
