import './app.css';
import { SessionScreen } from './session/SessionScreen';
import { SidePanel } from './side-panel/SidePanel';
import { VoicePanel } from './voice/VoicePanel';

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
          <SidePanel />
        </aside>
      </main>
    </div>
  );
}
