import { Search } from 'lucide-react';
import type { Ref } from 'react';

type Props = {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
};

/** Presenta un buscador de listado con el estilo del panel de gestión. */
export function ManagementSearchField({ label, placeholder, value, onChange, inputRef }: Props) {
  return (
    <div className="search-field">
      <Search size={18} aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
