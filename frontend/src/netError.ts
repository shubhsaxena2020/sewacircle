// Red-team B6 / B8: plain messages instead of a raw "Failed to fetch" or a silent no-op.

/** fetch() rejects with a TypeError ("Failed to fetch") when the server cannot be reached; an HTTP error arrives as an ApiError. */
export const isNetworkError = (e: unknown): boolean => e instanceof TypeError

/** The line a page shows for a failed call: a friendly sentence when the server is unreachable, else the API's own message. */
export const errorText = (e: unknown, unreachable: string): string =>
  isNetworkError(e) ? unreachable : e instanceof Error ? e.message : String(e)

/** Friendly "server not reachable" line in the language the visitor picked (stored by the language switch). */
export const unreachableText = (): string => {
  let lang = 'en'
  try { lang = localStorage.getItem('sewa-lang') ?? 'en' } catch { /* no storage */ }
  return lang === 'hi' ? 'बैकएंड से संपर्क नहीं हो पाया। जाँचें कि वह चल रहा है, फिर दोबारा कोशिश करें।' : 'Cannot reach the SevaSetu backend. Check that it is running, then try again.'
}

/** The youth form's age bounds (the same as the input's min/max). */
export const AGE_MIN = 14
export const AGE_MAX = 35
export const ageOk = (age: number): boolean => Number.isInteger(age) && age >= AGE_MIN && age <= AGE_MAX
