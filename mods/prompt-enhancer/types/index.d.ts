export type EnhancerStatus = 'idle' | 'working'

declare module 'claude-code' {
  interface PluginState {
    'prompt-enhancer': { status: EnhancerStatus; isEnabled: boolean }
  }
}
