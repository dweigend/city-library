/** Canonical Grid-owned state, with its actual owning Grid type. */
export type Field<F extends object, Owner extends object> = F & {
  readonly id: string;
  readonly grid: Owner;
  readonly x: number;
  readonly y: number;
  readonly z: number | undefined;
};

const reservedFieldKeys = new Set(["id", "grid", "x", "y", "z"]);

interface FieldCapabilities {
  issueId(): string;
  registerField(field: object): void;
  cloneState<S extends object>(state: S, reserved: ReadonlySet<string>, domain: string): S;
}

export function bindFields({ issueId, registerField, cloneState }: FieldCapabilities) {
  function cloneFieldState<F extends object>(initial: F): F {
    return cloneState(initial, reservedFieldKeys, "Field");
  }

  function createField<F extends object, Owner extends object>(
    initial: F,
    grid: Owner,
    position: { readonly x: number; readonly y: number; readonly z?: number },
  ): Field<F, Owner> {
    const field = cloneFieldState(initial) as Field<F, Owner>;
    Object.defineProperties(field, {
      id: { value: issueId(), enumerable: true },
      grid: { value: grid, enumerable: true },
      x: { value: position.x, enumerable: true },
      y: { value: position.y, enumerable: true },
      z: { value: position.z, enumerable: true },
    });
    registerField(field);
    return field;
  }

  return { cloneFieldState, createField };
}
