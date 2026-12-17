import { useId, useState, type InputHTMLAttributes } from 'react';
import { weightProps, type PetOptions } from './petOptions';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'defaultValue'> & {
  options: PetOptions;
  defaultValue?: number | null;
};

/** Genera sugerencias en décimas enteras sin redondear el valor introducido. */
export function WeightInput({ options, defaultValue, ...props }: Props) {
  const list = useId();
  const [prefix, setPrefix] = useState('');
  const values: number[] = [];
  const step = Math.round(options.step * 10);
  const max = Math.round(options.maxWeight * 10);
  if (step > 0)
    for (let n = Math.round(options.minWeight * 10); n <= max && values.length < 30; n += step) {
      if (String(n / 10).startsWith(prefix)) values.push(n / 10);
    }
  return (
    <>
      <input
        {...props}
        type="number"
        defaultValue={defaultValue ?? ''}
        list={list}
        {...weightProps(options, defaultValue)}
        onInput={(event) => {
          const field = event.currentTarget;
          setPrefix(field.value);
          const weight = field.valueAsNumber;
          const outside =
            weight < options.minWeight ||
            weight > options.maxWeight ||
            Math.abs(
              (weight - options.minWeight) / options.step -
                Math.round((weight - options.minWeight) / options.step),
            ) > 1e-8;
          field.setCustomValidity(
            field.value && outside && weight !== defaultValue
              ? 'Elige un peso admitido para la especie.'
              : '',
          );
        }}
      />
      <datalist id={list}>
        {values.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
    </>
  );
}
