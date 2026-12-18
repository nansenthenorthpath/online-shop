export const JOBS = Symbol('JOBS');

export interface Jobs {
  expireOrders(): Promise<void>;
  reconcilePayments(): Promise<void>;
  drain(): Promise<void>;
  cleanup(): Promise<void>;
}
