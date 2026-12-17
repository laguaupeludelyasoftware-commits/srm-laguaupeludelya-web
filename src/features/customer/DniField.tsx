import { Field } from '../../components/ui';

const dniPattern = '(?:[0-9]{8}|[XYZxyz][0-9]{7})[A-Za-z]';
const controlLetters = 'TRWAGMYFPDXBNJZSQVHLCKE';

export function DniField({ id, defaultValue }: { id: string; defaultValue?: string }) {
  return (
    <Field
      label="DNI o NIE"
      htmlFor={id}
      hint="Para futuras facturas. Escríbelo sin espacios ni guiones."
    >
      <input
        id={id}
        name="dni"
        pattern={dniPattern}
        maxLength={20}
        defaultValue={defaultValue}
        autoCapitalize="characters"
        spellCheck={false}
        onChange={({ currentTarget: input }) => {
          input.value = input.value.replace(/\s/g, '').toUpperCase();
          input.setCustomValidity('');
          if (input.validity.valueMissing || input.validity.patternMismatch) return;
          const dni = input.value.toUpperCase();
          const prefix = 'XYZ'.indexOf(dni[0]);
          const number = prefix === -1 ? dni.slice(0, 8) : `${prefix}${dni.slice(1, 8)}`;
          if (dni[8] !== controlLetters[Number(number) % 23]) {
            input.setCustomValidity('La letra de control del DNI o NIE no es correcta.');
          }
        }}
        required
      />
    </Field>
  );
}
