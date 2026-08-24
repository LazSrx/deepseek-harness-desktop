/**
 * Appearance plugin, node half. Registers the `ui-appearance` settings
 * namespace (the app-background preference) on the Host settings provider so
 * the `set_appearance` tool can write it and the browser scope can bind it.
 * The browser half ships via exports["./client"], discovered through the
 * package.json dsh.client declaration.
 *
 * @module @deepseek-ai/dsh-client-ui-appearance
 */

import type { Context } from '@deepseek-ai/cordis'
// Type-only: pulls the settings service Context merge (ctx.settings).
import type {} from '@deepseek-ai/dsh-settings'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'
import { APPEARANCE_NAMESPACE, AppearanceSettingsSchema } from './appearance-settings.ts'

export {
  APPEARANCE_NAMESPACE, BACKGROUND_FIELD, AppearanceSettingsSchema,
} from './appearance-settings.ts'
export type { AppearanceSettings } from './appearance-settings.ts'

/** Services required for the settings registration. */
export const inject = ['settings']

/**
 * Register the appearance settings namespace.
 * @param ctx - host context carrying the settings provider.
 */
export function apply(ctx: Context): void {
  ctx.settings.register(settingsNamespace(String(APPEARANCE_NAMESPACE)), AppearanceSettingsSchema)
}
