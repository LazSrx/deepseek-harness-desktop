/**
 * Durable appearance settings shared by the Host schema and the browser
 * scope — the ONE home of the `ui-appearance` namespace vocabulary.
 *
 * The namespace branding is inlined here (a tiny brand function) rather than
 * imported from dsh-settings, so this shared module stays browser-safe: the
 * client bundle purity gate forbids cross-plugin value imports, and only the
 * wire/type layers and vendored libraries may inline.
 *
 * @module @deepseek-ai/dsh-client-ui-appearance/src/appearance-settings
 */

import z from '@deepseek-ai/schemastery'

/** Brand a raw string as a settings namespace (mirror of dsh-settings). */
const NAMESPACE_PATTERN = /^[a-z][a-z0-9-]*$/
const brandNamespace = (value: string): string => {
  if (!NAMESPACE_PATTERN.test(value)) {
    throw new TypeError(`settings namespace "${value}" must match ${String(NAMESPACE_PATTERN)}`)
  }
  return value
}

/** Settings namespace owned by the appearance surface. */
export const APPEARANCE_NAMESPACE = brandNamespace('ui-appearance')

/** Field carrying the app background (a CSS background value; '' = none). */
export const BACKGROUND_FIELD = 'background'

/** Durable appearance section shared by the Host schema and the browser scope. */
export interface AppearanceSettings {
  /** CSS background value for the app; empty clears to the theme default. */
  background: string
}

/** Durable appearance schema; also the wire envelope the browser scope validates against. */
export const AppearanceSettingsSchema: z<AppearanceSettings> = z.object({
  [BACKGROUND_FIELD]: z.string().default(''),
})
