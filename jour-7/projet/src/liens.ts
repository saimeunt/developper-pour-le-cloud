/** Les règles du raccourcisseur, sans réseau ni base : faciles à tester. */
export interface Link {
  code: string;
  url: string;
}

export function createLink(code: string, url: string): Link {
  if (!/^[a-z0-9-]{3,20}$/.test(code)) throw new Error("Code invalide");
  if (!URL.canParse(url) || !/^https?:/.test(url)) throw new Error("Adresse invalide");
  return { code, url };
}
