import { Outlet } from '@/types';

/**
 * Strips sensitive Mangwale credentials (apiKey, apiSecret, webhookSecret)
 * from Outlet objects before returning them to unauthenticated storefront clients.
 */
export function sanitizeOutletForPublic(outlet: Outlet): Outlet {
  if (!outlet.mangwaleConfig) return outlet;
  return {
    ...outlet,
    mangwaleConfig: {
      isEnabled: Boolean(outlet.mangwaleConfig.isEnabled),
      environment: outlet.mangwaleConfig.environment,
      lastTestedAt: outlet.mangwaleConfig.lastTestedAt,
      lastTestStatus: outlet.mangwaleConfig.lastTestStatus,
    } as Outlet['mangwaleConfig'],
  };
}
