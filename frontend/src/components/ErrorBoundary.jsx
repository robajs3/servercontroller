import { Component } from 'react';

// Granica błędów renderowania: wyjątek w jednej stronie nie zostawia pustego ekranu, a nawigacja dalej działa.
// resetKey (np. ścieżka): jego zmiana czyści błąd, więc przejście na inną stronę znów ją renderuje.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error, info) { console.error('Błąd renderowania:', error, info?.componentStack); }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="card" role="alert">
        <h3>Coś poszło nie tak</h3>
        <p className="muted">Ta strona napotkała błąd i nie mogła się wyświetlić. Reszta panelu działa.</p>
        <p className="err">{this.state.error.message || String(this.state.error)}</p>
        <button type="button" onClick={() => this.setState({ error: null })}>Spróbuj ponownie</button>
      </section>
    );
  }
}
