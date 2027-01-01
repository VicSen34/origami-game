import { es, type Dictionary } from './es';

/** Every dotted path to a string leaf of the dictionary: 'app.title', 'inicio.figuras', … */
type Leaves<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type MessageKey = Leaves<Dictionary>;

const NUMBER = new Intl.NumberFormat('es-ES');

export type MessageParams = Record<string, string | number>;

/** Look up a message by key and fill its `{name}` placeholders. Numbers are formatted for es-ES. */
export function t(key: MessageKey, params?: MessageParams): string {
  let node: unknown = es;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)[part];
  if (typeof node !== 'string') throw new Error(`Missing message: ${key}`);
  if (!params) return node;
  return node.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    if (value === undefined) return match;
    return typeof value === 'number' ? NUMBER.format(value) : value;
  });
}
