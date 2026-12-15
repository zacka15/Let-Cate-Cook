export const specialties: Array<{ key: string; label: string; query: string; pattern: RegExp; base: string; segment: string; booker: string; occasion: string }>
export function specialtyFor(account: { name?: string; segment?: string }): string | undefined
