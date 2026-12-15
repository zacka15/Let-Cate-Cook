export type CustomerEntry = { key: string; domain: string } & (
  | { blocked: true }
  | { blocked?: false; restaurant: string; locationId: string | null; orders: number; last: string | null }
)
export function orgKey(name: string | null | undefined): string
export function domainKey(value: string | null | undefined): string
export function looksLikeOrganization(account: { name?: string; domain?: string | null }): boolean
export function buildCustomerIndex(accounts: unknown[], locationNames: Record<string, string>): CustomerEntry[]
export function matchCustomer(prospect: { name?: string; website?: string | null }, index: CustomerEntry[]): CustomerEntry | null
export function routeBuyers(input: {
  restaurantId: string
  locationMap: Record<string, string>
  accounts: unknown[]
  prospects: { id: string; google_place_id: string; name: string }[]
  claims: { restaurant_id: string; google_place_id: string; status: string }[]
}): ({ id: string } & Omit<import('../src/places').BuyerDecision, 'rank'>)[]
