import { Component, type ReactNode } from "react";

/** Keeps the menu usable when one page fails: shows a message in the page's place instead of a blank screen. */
export default class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Page failed to show:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-3">
        <h1 className="text-base font-bold text-slate-900">This page could not be shown</h1>
        <p className="text-xs text-slate-500">Reload it once. If it happens again, tell the technical team which page it was.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-lg bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold"
        >
          Reload page
        </button>
      </div>
    );
  }
}
