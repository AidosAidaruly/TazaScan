const boundary = String.raw`(?=$|[^\p{L}\p{M}\p{N}])`;
const leading = (pattern: string) => new RegExp(`^(?:${pattern})${boundary}`, 'u');
const warning = leading('may contain(?: traces of)?|might contain|может содержать(?: следы)?|могут содержаться|құрамында болуы мүмкін');
const negation = leading('does not contain|contains no|no added|no|free from|without|не содержит|без');
const direct = /^(?:ingredients|contains|состав|содержит|құрамы|құрамында бар):/u;
const warningHeading = /^(?:warning|allergy advice|предупреждение|ескерту):\s*/u;
const warningSuffix = /(?:^|\s)((?:іздері )?болуы мүмкін|may be present)$/u;
const negativeSuffix = /(?:^|\s)(жоқ|қосылмаған)$/u;
const ambiguous = /(?:^|[^\p{L}\p{M}\p{N}])(?:or|или|либо|немесе)(?=$|[^\p{L}\p{M}\p{N}])/u;
const unspecified = /(?:белгісіз|не\s+указан(?:о)?|unspecified)(?=$|[^\p{L}\p{M}\p{N}])/u;
const negativeTerm = /(?:^|\s)[\p{L}\p{M}]+-free(?=$|[^\p{L}\p{M}\p{N}])/u;
const contrast = /(?:^|[^\p{L}\p{M}\p{N}])(?:but|но|бірақ)(?=$|[^\p{L}\p{M}\p{N}])/u;

export type Range = { readonly start: number; readonly end: number };
export type ScopeRange =
  | { readonly kind: 'direct' | 'negated' | 'ambiguous' | 'unclear' }
  | { readonly kind: 'precautionary'; readonly qualifier: Range };

/** These cues classify local text spans. They never propose an allergen category. */
export function inspectClause(text: string, clause: Range, uncertainContinuation: boolean) {
  const value = text.slice(clause.start, clause.end);
  const heading = warningHeading.exec(value)?.[0] ?? '';
  const body = value.slice(heading.length);
  const offset = clause.start + heading.length;
  const prefix = warning.exec(body)?.[0];
  if (contrast.test(body) && (prefix || warningSuffix.test(body) || negation.test(body))) {
    return { range: clause, scope: { kind: 'unclear' } as const, continues: true, explicit: true };
  }
  if (prefix) {
    return {
      range: { start: offset + prefix.length, end: clause.end },
      scope: { kind: 'precautionary', qualifier: { start: offset, end: offset + prefix.length } } as const,
      continues: true,
      explicit: true,
    };
  }
  const suffix = warningSuffix.exec(body);
  if (suffix?.[1]) {
    const start = clause.end - suffix[1].length;
    return {
      range: { start: offset, end: start },
      scope: { kind: 'precautionary', qualifier: { start, end: clause.end } } as const,
      continues: false,
      explicit: true,
    };
  }
  const negative = negation.exec(body)?.[0];
  const negativeEnd = negativeSuffix.exec(body)?.[1];
  if (negative || negativeEnd) {
    return {
      range: { start: offset + (negative?.length ?? 0), end: clause.end - (negativeEnd?.length ?? 0) },
      scope: { kind: 'negated' } as const,
      continues: true,
      explicit: true,
    };
  }
  const introduction = direct.exec(body)?.[0];
  return {
    range: { start: offset + (introduction?.length ?? 0), end: clause.end },
    scope: { kind: heading || (!introduction && uncertainContinuation) ? 'unclear' : 'direct' } as ScopeRange,
    continues: !!heading || (!introduction && uncertainContinuation),
    explicit: !!heading || !!introduction,
  };
}

export function inspectPhrase(value: string, scope: ScopeRange): ScopeRange {
  if (scope.kind === 'unclear' || scope.kind === 'negated') return scope;
  if (negativeTerm.test(value) || negation.test(value)) return { kind: 'negated' };
  if (ambiguous.test(value)) return { kind: 'ambiguous' };
  if (unspecified.test(value)) return { kind: 'unclear' };
  return scope;
}
