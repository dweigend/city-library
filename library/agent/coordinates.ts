export interface Position {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}
export interface Vector {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
}
export interface Orientation {
  readonly heading: number;
  readonly pitch?: number;
  readonly roll?: number;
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
