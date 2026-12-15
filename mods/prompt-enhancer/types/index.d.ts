export type EnhancerStatus = 'idle' | 'working'

// How much of the dashboard shows: every row, a compact few, or only the Enhance band.
export type BandView = 'completo' | 'compacto' | 'oculto'

declare module 'claude-code' {
  interface PluginState {
    'prompt-enhancer': { status: EnhancerStatus; isEnabled: boolean; view: BandView }
  }
}
