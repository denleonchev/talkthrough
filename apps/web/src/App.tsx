import { ChatPanel } from './chat/ChatPanel';
import { SessionScreen } from './session/SessionScreen';
import './app.css';

export function App() {
  return (
    <main>
      <h1>Talkthrough</h1>
      <SessionScreen />
      <ChatPanel />
    </main>
  );
}
