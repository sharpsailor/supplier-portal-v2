// thrown inside a route (or a transaction, which then rolls back); app.ts turns it into the response
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
