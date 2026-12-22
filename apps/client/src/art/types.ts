export interface PixelSpriteDef {
  readonly width: 16;
  readonly height: 16;
  /** Single-character palette map. '.' or ' ' is always transparent. */
  readonly palette: Record<string, string>;
  /** Exactly 16 strings of length 16. */
  readonly rows: readonly string[];
}
