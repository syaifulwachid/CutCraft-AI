import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { RecorderHudWindow } from "./components/RecorderHudWindow";
import "./index.css";

const isRecorderHud =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("mode") === "recorder";

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, color: "#fca5a5", background: "#0b0d12", height: "100vh", fontFamily: "monospace" }}>
          <h2 style={{ color: "#f87171", marginBottom: 12 }}>CutCraft AI Runtime Error</h2>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>
            {this.state.error.stack || this.state.error.message}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>{isRecorderHud ? <RecorderHudWindow /> : <App />}</ErrorBoundary>
  </React.StrictMode>
);
