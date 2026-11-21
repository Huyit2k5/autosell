export class AppError extends Error {
  constructor(public status: number, message: string, public detail?: unknown) {
    super(message);
  }
}
