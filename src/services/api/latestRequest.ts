export function createLatestRequestGate() {
  let active: AbortController | null = null;
  return {
    begin() {
      active?.abort();
      active = new AbortController();
      return active;
    },
    cancel() {
      active?.abort();
      active = null;
    },
    isCurrent(request: AbortController) {
      return active === request && !request.signal.aborted;
    },
  };
}
