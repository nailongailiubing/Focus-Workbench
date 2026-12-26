import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { FloatingClock } from './components/FloatingClock';
import './style.css';
import './redesign.css';
import './personal.css';
class Boundary extends React.Component<{ children: React.ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <div className="boot">
        <h1>界面遇到问题</h1>
        <p>已保存的数据仍在本机。请重新打开 Focus 工作台。</p>
        <button onClick={() => location.reload()}>重新加载界面</button>
      </div>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById('root')!).render(
  <Boundary>{location.hash === '#clock' ? <FloatingClock /> : <App />}</Boundary>,
);
