export function canShowInitialGuide(state: {
  currentTurn: boolean; stationary: boolean; inputAvailable: boolean;
  aimMode: boolean; normalShot: boolean; pendingShot: boolean;
}): boolean {
  return state.currentTurn && state.stationary && state.inputAvailable && state.aimMode && state.normalShot && !state.pendingShot;
}
