/**
 * Model-facing `set_appearance` tool: lets the agent switch the Web theme
 * (system/light/dark) and the app background through the user-settings
 * document. The browser theme plugin already watches the `ui-theme`
 * namespace and the appearance plugin watches `ui-appearance`, so a settings
 * write propagates to the open GUI live.
 *
 * @module @deepseek-ai/dsh-tool-appearance
 */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'tool-appearance'

/** Services required by the appearance tool suite. */
export const inject = ['tools', 'settings']

/** The settings namespace owned by the appearance surface. */
export const APPEARANCE_NAMESPACE = settingsNamespace('ui-appearance')

/** The ui-theme namespace (registered by the theme plugin's node half). */
const THEME_NAMESPACE = settingsNamespace('ui-theme')

/** Accepted theme preferences (the same vocabulary as the Appearance row). */
const THEME_PREFERENCES = ['system', 'light', 'dark'] as const

/** One tool result: which aspects were actually changed. */
interface AppearanceResult {
  theme?: (typeof THEME_PREFERENCES)[number]
  background?: string
}

/**
 * Register the `set_appearance` tool. The `ui-appearance` settings namespace
 * it writes is registered by `dsh-client-ui-appearance`'s node half (host
 * plane, mounted once) — this preset-scoped row only writes it.
 * @param ctx - registrant context carrying the tool registry and settings.
 */
export function apply(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'set_appearance',
    description:
      'Switch the DeepSeek Harness GUI appearance. `theme` selects the color '
      + 'scheme preference (system follows the OS, light and dark force one); '
      + '`background` sets the app background to a CSS background value — a color '
      + 'like #1e1e2e, a gradient like linear-gradient(135deg, #0f0c29, #302b63), '
      + 'or an image url. Omit a field to leave that aspect unchanged; pass '
      + 'background: "none" to clear a previously set background. The change '
      + 'applies immediately to the open GUI.',
    parameters: {
      theme: {
        type: 'string',
        enum: [...THEME_PREFERENCES],
        description: 'The color-scheme preference: system | light | dark.',
      },
      background: {
        type: 'string',
        description: 'A CSS background value for the app background, or "none" to clear.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: true,
        properties: {
          theme: { type: 'string', enum: [...THEME_PREFERENCES] },
          background: { type: 'string' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Appearance updated: theme=${value.theme ?? 'unchanged'}, background=${value.background === '' ? 'cleared' : (value.background ?? 'unchanged')}.`,
      }],
    },
    async execute(args, _exec) {
      const settings = ctx.settings
      const result: AppearanceResult = {}
      if (args.theme !== undefined) {
        await settings.update(THEME_NAMESPACE, { preference: args.theme })
        result.theme = args.theme
      }
      if (args.background !== undefined) {
        // The ui-appearance namespace is registered by dsh-client-ui-appearance's
        // node half; without it (uncomposed appearance surface) the write is a
        // no-op rather than a hard failure — the theme write above still lands.
        const background = args.background === 'none' ? '' : args.background
        try {
          await settings.update(APPEARANCE_NAMESPACE, { background })
          result.background = background
        } catch (error: unknown) {
          ctx.logger.warn(`set_appearance: background write skipped: ${String(error)}`)
        }
      }
      return result
    },
    presentCall: args => ({
      card: 'generic',
      title: 'Set appearance',
      kind: 'other',
      rawInput: {
        ...(args.theme === undefined ? {} : { theme: args.theme }),
        ...(args.background === undefined ? {} : { background: args.background }),
      },
    }),
  }))
}
