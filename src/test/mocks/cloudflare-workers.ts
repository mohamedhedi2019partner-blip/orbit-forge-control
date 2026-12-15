export interface DurableObjectStorageTransaction {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
}

export interface DurableObjectState {
  storage: {
    transaction<T>(
      callback: (transaction: DurableObjectStorageTransaction) => Promise<T>,
    ): Promise<T>;
  };
}

export class DurableObject {
  ctx: DurableObjectState;
  env: Record<string, unknown>;

  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
    this.ctx = ctx;
    this.env = env;
  }
}
