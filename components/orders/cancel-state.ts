export type CancelUiState = {
  confirming: boolean;
  busy: boolean;
  error: string;
};

export type CancelAction =
  | { type: "REQUEST_CONFIRM" }
  | { type: "ABORT" }
  | { type: "SUBMIT" }
  | { type: "SUCCESS" }
  | { type: "FAIL"; message: string };

export const INITIAL_CANCEL_STATE: CancelUiState = {
  confirming: false,
  busy: false,
  error: ""
};

export function reduceCancelState(state: CancelUiState, action: CancelAction, canCancel: boolean): CancelUiState {
  switch (action.type) {
    case "REQUEST_CONFIRM":
      if (state.busy || !canCancel) return state;
      return { confirming: true, busy: false, error: "" };
    case "ABORT":
      if (state.busy) return state;
      return { confirming: false, busy: false, error: "" };
    case "SUBMIT":
      if (state.busy || !state.confirming || !canCancel) return state;
      return { confirming: true, busy: true, error: "" };
    case "SUCCESS":
      return { confirming: false, busy: false, error: "" };
    case "FAIL":
      return { confirming: true, busy: false, error: action.message };
  }
}
