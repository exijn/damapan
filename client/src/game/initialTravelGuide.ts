export function canShowInitialGuide(state: {
  currentTurn: boolean; stationary: boolean; inputAvailable: boolean;
  aimMode: boolean; pendingShot: boolean;
}): boolean {
  // Masse used to be excluded here (no preview existed for it); now that
  // simulateAimPreview covers masse too (same strikeCueBall/stepPhysics,
  // just also handling the airborne hop), there is no normalShot-only gate.
  return state.currentTurn && state.stationary && state.inputAvailable && state.aimMode && !state.pendingShot;
}
