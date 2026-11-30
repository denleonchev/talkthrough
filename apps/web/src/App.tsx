import './app.css';
import { SessionScreen } from './session/SessionScreen';
import { SidePanel } from './side-panel/SidePanel';
import { VoicePanel } from './voice/VoicePanel';
import { VoiceProvider } from './voice/VoiceProvider';

export function App() {
  return (
    <div className="page">
      <header>
        <h1>Talkthrough</h1>
        <p>Voice agent for EspoCRM · prototype</p>
      </header>
      <VoiceProvider>
        <main>
          <SessionScreen />
          <aside>
            <VoicePanel />
            <SidePanel />
          </aside>
        </main>
      </VoiceProvider>
    </div>
  );
}
