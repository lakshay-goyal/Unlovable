/** True when each type is assignable to the other. */
export type MutuallyAssignable<TLeft, TRight> = [TLeft] extends [TRight]
  ? [TRight] extends [TLeft]
    ? true
    : false
  : false;

/** The keys of the variant of a `type`-tagged union whose `type` is `TType`. */
export type VariantKeys<TUnion, TType> = keyof Extract<TUnion, { type: TType }>;

/**
 * True when a schema's inferred union and the hand-written TS union describe the same events:
 * the same `type` tags, the same keys per variant, and values assignable both ways.
 * A schema that drifts from its TS type makes this `false`, which fails `check-types`.
 */
export type SameStreamEventShape<
  TSchemaEvent extends { type: string },
  TEvent extends { type: string },
> =
  MutuallyAssignable<TSchemaEvent['type'], TEvent['type']> extends true
    ? MutuallyAssignable<TSchemaEvent, TEvent> extends true
      ? false extends {
          [TType in TEvent['type']]: MutuallyAssignable<
            VariantKeys<TSchemaEvent, TType>,
            VariantKeys<TEvent, TType>
          >;
        }[TEvent['type']]
        ? false
        : true
      : false
    : false;

/** Compiles only when `TCondition` is `true`. */
export type AssertTrue<TCondition extends true> = TCondition;
