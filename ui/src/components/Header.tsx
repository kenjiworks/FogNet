import { ConnectButton } from '@rainbow-me/rainbowkit';
import '../styles/Header.css';

export function Header() {
  return (
    <header className="header">
      <div className="header-container">
        <div className="brand">
          <div className="brand-mark">FN</div>
          <div>
            <p className="brand-title">FogNet</p>
            <p className="brand-subtitle">Encrypted group chat powered by FHE</p>
          </div>
        </div>
        <div className="header-actions">
          <span className="network-pill">Sepolia</span>
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
