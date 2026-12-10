declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. Read it via userIdOf(req), never directly. */
      auth?: { userId: string; email: string };
    }
  }
}
export {};
