export type CustomerEntry = { key: string; domain: string; restaurant: string; orders: number; last: string | null }
export function orgKey(name: string | null | undefined): string
export function domainKey(value: string | null | undefined): string
export function looksLikeOrganization(account: { name?: string; domain?: string | null }): boolean
export function buildCustomerIndex(accounts: unknown[], locationNames: Record<string, string>): CustomerEntry[]
export function matchCustomer(prospect: { name?: string; website?: string | null }, index: CustomerEntry[]): CustomerEntry | null
