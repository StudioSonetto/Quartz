export interface TypographyMarks {
  colour: string;
  font: string;
  size: number;
  weight: number;
  style: (typeof TEXT_STYLES)[number][];
  letterSpacing: number;
  textTransform: (typeof TEXT_TRANSFORMS)[number];
  opacity: number;
}

export interface Run {
  text: string;
  marks?: Partial<TypographyMarks>;
}

// Every run mark must be a real typography field.
MARK_KEYS satisfies readonly (keyof TypographyMarks)[];
