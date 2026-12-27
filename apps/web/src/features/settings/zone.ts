/** "America/New_York" reads as "New York": people know their city, not the IANA name. */
export const cityLabel = (zone?: string | null) => zone?.split("/").pop()?.replace(/_/g, " ") ?? "";
