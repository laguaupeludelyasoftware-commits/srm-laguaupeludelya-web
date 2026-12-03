import type { ReactNode } from 'react';

export function SettingsSection({
  title,
  id,
  icon,
  children,
}: {
  title: string;
  id?: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel settings-section" id={id}>
      <h2>
        {icon && <span className="settings-section-icon">{icon}</span>}
        {title}
      </h2>
      <div className="settings-section-body">{children}</div>
    </section>
  );
}
