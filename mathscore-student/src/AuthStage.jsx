import FrostedBackground from './FrostedBackground';
import './authStage.css';

// Kirish va parolni tiklash sahifalari: admin panelga kirish sahifasi bilan bir xil ko'rinish.
// Admin tanlagan mavzu va kunduzgi/tungi rejimdan qat'i nazar doim tungi qorli o'rmon.
export default function AuthStage({ apiBase, testId, cardTestId, title, subtitle, children }) {
  return (
    <div data-testid={testId} className="auth-stage">
      <FrostedBackground apiBase={apiBase} dark />
      <div data-testid={cardTestId} className="auth-card">
        <div className="auth-head">
          <img src="/logo-03.svg" alt="Practise" />
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AuthField({ id, label, icon, action, trailing, ...input }) {
  return (
    <div>
      <div className="auth-label">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <div className="auth-field">
        <span className="material-symbols-outlined auth-icon" aria-hidden="true">{icon}</span>
        <input id={id} {...input} />
        {trailing}
      </div>
    </div>
  );
}

export function PasswordToggle({ shown, onToggle }) {
  return (
    <button type="button" className="auth-eye" onClick={onToggle} aria-label={shown ? 'Parolni yashirish' : "Parolni ko'rsatish"}>
      <span className="material-symbols-outlined" aria-hidden="true">{shown ? 'visibility_off' : 'visibility'}</span>
    </button>
  );
}

export function AuthSubmit({ loading, loadingText, children, ...button }) {
  return (
    <button type="submit" disabled={loading} aria-busy={loading} className="auth-submit design-keep-bg" {...button}>
      {loading
        ? <><span className="auth-spinner" aria-hidden="true" />{loadingText}</>
        : <>{children}<span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></>}
    </button>
  );
}

export function AuthStatus({ status, testId }) {
  if (!status) return null;
  return <div role="status" data-testid={testId} className={`auth-status ${status.type === 'success' ? 'is-success' : 'is-error'}`}>{status.text}</div>;
}
