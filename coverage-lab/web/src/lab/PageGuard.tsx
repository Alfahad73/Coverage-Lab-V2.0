// Keeps an error in one page from emptying the whole app.
import { Component, type ReactNode } from "react";

export class PageGuard extends Component<{ message: string; retry: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="panel" role="alert" data-page-error>
        <p>{this.props.message}</p>
        <button className="primary" onClick={() => this.setState({ failed: false })}>
          {this.props.retry}
        </button>
      </div>
    );
  }
}
