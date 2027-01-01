import { parseAst } from 'rolldown/parseAst';

/**
 * Finds user-visible text written directly in source instead of going
 * through `t()` and `src/i18n/es.ts` (architecture §8).
 *
 * A plain "no string literal with letters" rule would also reject class
 * names, event names and dictionary keys, so the check looks only where text
 * reaches the player:
 *
 *   - JSX text:                     <p>Hola</p>
 *   - visible JSX attributes:       title, alt, placeholder, label, aria-label, …
 *   - strings rendered as children: {listo ? 'Hecho' : t('x')}
 *   - DOM text assignments:         el.textContent = 'Hola', document.title = …
 *   - browser dialogs:              alert('Hola'), confirm(…), prompt(…)
 *
 * Text counts only if it contains a letter. A line can opt out with an
 * `i18n-ignore` comment on it or on the line above.
 */

export interface StringViolation {
  file: string;
  line: number;
  text: string;
  rule: string;
}

type Node = { type: string; start: number; end: number; [key: string]: unknown };

const VISIBLE_ATTRIBUTES = new Set([
  'title',
  'alt',
  'placeholder',
  'label',
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
]);

const TEXT_PROPERTIES = new Set(['textContent', 'innerText', 'innerHTML', 'outerHTML', 'title', 'placeholder', 'ariaLabel', 'alt']);

const DIALOGS = new Set(['alert', 'confirm', 'prompt']);

const LETTER = /\p{L}/u;

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';
}

function children(node: Node): Node[] {
  const out: Node[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent') continue;
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) out.push(item);
    } else if (isNode(value)) {
      out.push(value);
    }
  }
  return out;
}

/**
 * String pieces an expression would show if rendered: literals and template
 * text, looking through ?:, ||, ??, &&, + and template literals, but not into
 * calls (so `t('inicio.figuras')` is fine) or anything else.
 */
function shownStrings(expr: Node): Node[] {
  switch (expr.type) {
    case 'Literal':
      return typeof expr.value === 'string' ? [expr] : [];
    case 'TemplateLiteral':
      return [
        ...(expr.quasis as Node[]),
        ...(expr.expressions as Node[]).flatMap(shownStrings),
      ];
    case 'ConditionalExpression':
      return [...shownStrings(expr.consequent as Node), ...shownStrings(expr.alternate as Node)];
    case 'LogicalExpression':
      return [...shownStrings(expr.left as Node), ...shownStrings(expr.right as Node)];
    case 'BinaryExpression':
      return expr.operator === '+' ? [...shownStrings(expr.left as Node), ...shownStrings(expr.right as Node)] : [];
    case 'ParenthesizedExpression':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
      return shownStrings(expr.expression as Node);
    case 'ArrayExpression':
      return (expr.elements as (Node | null)[]).filter(isNode).flatMap(shownStrings);
    default:
      return [];
  }
}

function textOf(node: Node): string {
  if (node.type === 'TemplateElement') return (node.value as { cooked: string | null; raw: string }).raw;
  if (node.type === 'JSXText') return node.value as string;
  return String(node.value);
}

function attributeName(attr: Node): string | null {
  const name = attr.name as Node;
  if (name.type === 'JSXIdentifier') return name.name as string;
  if (name.type === 'JSXNamespacedName') return `${(name.namespace as Node).name}:${(name.name as Node).name}`;
  return null;
}

function propertyName(member: Node): string | null {
  if (member.type !== 'MemberExpression' || member.computed) return null;
  const property = member.property as Node;
  return property.type === 'Identifier' ? (property.name as string) : null;
}

function calleeName(call: Node): string | null {
  const callee = call.callee as Node;
  if (callee.type === 'Identifier') return callee.name as string;
  // window.alert(…)
  return propertyName(callee);
}

export function findHardcodedStrings(source: string, file: string): StringViolation[] {
  const lang = file.endsWith('.tsx') ? 'tsx' : file.endsWith('.jsx') ? 'jsx' : file.endsWith('.js') ? 'js' : 'ts';
  const program = parseAst(source, { lang }, file) as unknown as Node;

  const lineStarts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (offset: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const lines = source.split('\n');
  const ignored = (line: number) => /i18n-ignore/.test(lines[line - 1] ?? '') || /i18n-ignore/.test(lines[line - 2] ?? '');

  const violations: StringViolation[] = [];
  const report = (node: Node, rule: string) => {
    const text = textOf(node);
    if (!LETTER.test(text)) return;
    // JSX text starts where the previous tag ends; point at the first letter instead.
    const offset = node.start + Math.max(0, source.slice(node.start, node.end).search(/\S/));
    const line = lineOf(offset);
    if (ignored(line)) return;
    violations.push({ file, line, text: text.trim(), rule });
  };

  const visit = (node: Node): void => {
    switch (node.type) {
      case 'JSXText':
        report(node, 'JSX text');
        break;
      case 'JSXAttribute': {
        const name = attributeName(node);
        const value = node.value as Node | null;
        if (name && value && VISIBLE_ATTRIBUTES.has(name)) {
          const strings = value.type === 'JSXExpressionContainer' ? shownStrings(value.expression as Node) : shownStrings(value);
          for (const s of strings) report(s, `"${name}" attribute`);
        }
        break;
      }
      case 'JSXElement':
      case 'JSXFragment':
        for (const child of node.children as Node[]) {
          if (child.type === 'JSXExpressionContainer') {
            for (const s of shownStrings(child.expression as Node)) report(s, 'rendered string');
          }
        }
        break;
      case 'AssignmentExpression': {
        const prop = propertyName(node.left as Node);
        if (prop && TEXT_PROPERTIES.has(prop)) {
          for (const s of shownStrings(node.right as Node)) report(s, `assignment to .${prop}`);
        }
        break;
      }
      case 'CallExpression': {
        const name = calleeName(node);
        if (name && DIALOGS.has(name)) {
          for (const arg of node.arguments as Node[]) for (const s of shownStrings(arg)) report(s, `${name}()`);
        }
        break;
      }
    }
    for (const child of children(node)) visit(child);
  };
  visit(program);
  return violations;
}
