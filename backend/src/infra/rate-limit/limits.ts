export const LIMITS = {
  loginPerClient: { limit: 20, windowSeconds: 60 },
  loginFailuresPerClient: { limit: 5, windowSeconds: 15 * 60 },
  loginFailuresPerAccount: { limit: 50, windowSeconds: 15 * 60 },
  registerPerClient: { limit: 5, windowSeconds: 10 * 60 },
  ordersPerClient: { limit: 20, windowSeconds: 10 * 60 },
  promocodesPerClient: { limit: 20, windowSeconds: 60 },
  unsignedWebhooksPerClient: { limit: 30, windowSeconds: 60 },
} as const;
