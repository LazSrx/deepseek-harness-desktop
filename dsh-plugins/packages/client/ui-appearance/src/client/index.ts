/**
 * Appearance plugin, browser half: binds the `ui-appearance` settings scope
 * and applies the app background live by overriding the theme's base
 * background token (`--dsw-alias-bg-base`, which the app frame paints).
 * A background of `''` disposes the override, restoring the theme default.
 * The theme preference itself is owned by ui-theme (the Appearance row);
 * this surface only owns the background.
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
// Type-only: pulls the ui-theme client's Context merge (ctx.theme).
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import { BACKGROUND_FIELD, type AppearanceSettings } from '../appearance-settings.ts'

/** The base-background token the app frame paints. */
const BG_BASE_TOKEN = '--dsw-alias-bg-base'

/** Required services: the settings scope binder and the theme service. */
export const inject = ['settingsScope', 'theme']

/**
 * Client plugin body: bind the appearance scope and mirror it onto the theme
 * token layer. The scope transport and invalidation come from ui-settings via
 * `settingsScope`; the theme token layer comes from ui-theme via `ctx.theme`.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  const scope = ctx.settingsScope.bind<AppearanceSettings>({ namespace: 'ui-appearance' })
  let disposeOverride: (() => void) | undefined

  const sync = (): void => {
    const snapshot = scope.getSnapshot()
    const background = snapshot.status === 'ready' ? snapshot.value?.[BACKGROUND_FIELD] : undefined
    if (background === undefined || background === '') {
      disposeOverride?.()
      disposeOverride = undefined
      return
    }
    // Same value in both palettes: the background is scheme-invariant by
    // design (the token layer requires a { light, dark } pair).
    disposeOverride = ctx.theme.overrideTokens('ui-appearance', {
      [BG_BASE_TOKEN]: { light: background, dark: background },
    })
  }

  ctx.effect(() => scope.subscribe(sync), 'ui-appearance: scope subscription')
  ctx.effect(() => () => { disposeOverride?.() }, 'ui-appearance: teardown disposes override')
  sync()
}
