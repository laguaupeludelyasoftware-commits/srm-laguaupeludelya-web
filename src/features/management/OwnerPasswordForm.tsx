import { SettingsSection } from './SettingsSection';
import { ArrowLeft, ArrowRight, Check, LockKeyhole } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { ownerToken } from './OwnerAccess';

const steps = [
  { name: 'currentPassword', shortLabel: 'Actual', label: 'Contraseña actual' },
  { name: 'newPassword', shortLabel: 'Nueva', label: 'Nueva contraseña' },
  { name: 'confirmation', shortLabel: 'Confirmación', label: 'Repite la nueva contraseña' },
] as const;

const lastStep = steps.length - 1;

export function OwnerPasswordForm() {
  const [step, setStep] = useState(0);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const activeStep = steps[step];
  const inputId = `owner-password-${activeStep.name}`;

  function reset() {
    setCurrentPassword('');
    setNewPassword('');
    setStep(0);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const value = String(new FormData(event.currentTarget).get(activeStep.name) ?? '');
    setSaved(false);
    setError('');
    if (step === 0) {
      setCurrentPassword(value);
      setStep(1);
      return;
    }
    if (step === 1) {
      if (new TextEncoder().encode(value).length > 72) {
        setError('La contraseña nueva es demasiado larga. Prueba con una más corta.');
        return;
      }
      setNewPassword(value);
      setStep(lastStep);
      return;
    }

    const confirmation = value;
    if (newPassword !== confirmation) {
      setError('Las contraseñas nuevas no coinciden.');
      return;
    }

    setPending(true);
    try {
      const response = await fetch('/api/management/password', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${ownerToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword, confirmation }),
      });
      if (response.status === 204) {
        reset();
        setSaved(true);
        return;
      }
      switch (response.status) {
        case 400:
          setError('Revisa la contraseña nueva y su confirmación.');
          break;
        case 422:
          reset();
          setError('La contraseña actual no es correcta.');
          break;
        case 401:
        case 403:
          setError('Vuelve a iniciar sesión para cambiar la contraseña.');
          break;
        case 409:
          reset();
          setError(
            'La contraseña ha cambiado. Comprueba la contraseña actual y vuelve a intentarlo.',
          );
          break;
        default:
          setError('No se pudo cambiar la contraseña. Vuelve a intentarlo.');
      }
    } catch {
      setError('No se pudo cambiar la contraseña. Vuelve a intentarlo.');
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsSection title="Acceso al panel" icon={<LockKeyhole size={20} aria-hidden="true" />}>
      <form className="password-form" onSubmit={save}>
        <ol className="password-steps" aria-label="Pasos para cambiar la contraseña">
          {steps.map(({ name, shortLabel }, index) => (
            <li
              key={name}
              aria-current={index === step ? 'step' : undefined}
              data-complete={index < step ? '' : undefined}
            >
              <span className="password-step-number" aria-hidden="true">
                {index < step ? <Check size={15} /> : index + 1}
              </span>
              {shortLabel}
            </li>
          ))}
        </ol>
        <fieldset className="password-fields" disabled={pending} aria-label="Cambiar contraseña">
          <Field
            label={activeStep.label}
            htmlFor={inputId}
            hint={step === 1 ? 'Usa al menos 12 caracteres.' : undefined}
          >
            <input
              key={activeStep.name}
              id={inputId}
              name={activeStep.name}
              type="password"
              autoComplete={step === 0 ? 'current-password' : 'new-password'}
              defaultValue={step === 0 ? currentPassword : step === 1 ? newPassword : ''}
              autoFocus={step > 0 || Boolean(currentPassword || error)}
              minLength={step === 0 ? undefined : 12}
              required
            />
          </Field>
        </fieldset>
        {error && <Notice error>{error}</Notice>}
        {saved && <Notice>Contraseña actualizada.</Notice>}
        <div className="password-actions">
          {step > 0 && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setError('');
                setStep(step - 1);
              }}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Atrás
            </Button>
          )}
          <Button type="submit" disabled={pending}>
            {step === lastStep ? (pending ? 'Guardando…' : 'Cambiar contraseña') : 'Continuar'}
            {step < lastStep && <ArrowRight size={16} aria-hidden="true" />}
          </Button>
        </div>
      </form>
    </SettingsSection>
  );
}
