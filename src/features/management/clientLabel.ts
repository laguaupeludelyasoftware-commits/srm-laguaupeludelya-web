export function clientLabel(name: string, alias?: string | null) {
  return alias && alias !== name ? `${alias} (${name})` : name;
}
