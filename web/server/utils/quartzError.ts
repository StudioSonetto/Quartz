export type QuartzErrorCode =
  | "no-deck"
  | "deck-limit"
  | "module-locked"
  | "last-slide"
  | "storage-full";

export const quartzError = (
  statusCode: number,
  code: QuartzErrorCode,
  statusMessage?: string,
) => createError({ statusCode, statusMessage, data: { code } });

export const errorCode = (error: unknown): QuartzErrorCode | undefined =>
  isError<{ code?: QuartzErrorCode }>(error) ? error.data?.code : undefined;
