import { Banner } from "@astryxdesign/core/Banner";
import { Component, type ReactNode } from "react";

/** Keeps a failure in one part of a page from blanking the whole page. */
export class ErrorBoundary extends Component<{ message: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Banner status="warning" title={this.props.message} /> : this.props.children;
  }
}
