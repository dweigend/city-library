export interface Position {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}
export type Boundary = "hard" | "wrap";
export interface Space {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
  readonly dimensions?: 2 | 3;
  readonly boundary?:
    | Boundary
    | { readonly x?: Boundary; readonly y?: Boundary; readonly z?: Boundary };
}
export interface NormalizedSpace extends Space {
  readonly dimensions: 2 | 3;
  readonly boundary: Readonly<{ x: Boundary; y: Boundary; z?: Boundary }>;
}
export interface GeneratorSpatialOperations {
  finite(value: unknown, name?: string): number;
  normalizeSpace(value: unknown): NormalizedSpace;
  position(value: Position, dimensions?: 2 | 3): Position;
  displacement(from: Position, to: Position, space?: NormalizedSpace): Position;
}
