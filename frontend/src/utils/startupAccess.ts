// Navigation must not request customer data before the launch gate permits it.
let release: (() => void) | undefined
let ready: Promise<void>
export function resetStartupAccess() {
  ready = new Promise<void>((resolve) => { release = resolve })
}
resetStartupAccess()
export function waitForStartupAccess() { return ready }
export function releaseStartupAccess() { release?.(); release = undefined }
