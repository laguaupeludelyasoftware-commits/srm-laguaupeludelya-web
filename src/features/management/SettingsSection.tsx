import type { ReactNode } from 'react';

export function SettingsSection({
  title,
  id,
  children,
}: {
  title: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section className="panel settings-section" id={id}>
      <h2>{title}</h2>
      <div className="settings-section-body">{children}</div>
    </section>
  );
}
