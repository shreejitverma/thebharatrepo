/** The directory of a language's own Worker, beside the configurations in build/cloudflare, and the name of its binding in the site's Worker. */
export const languageAssets = (locale: string) => `languages/${locale}`;
export const languageBinding = (locale: string) => `LANGUAGE_${locale.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
