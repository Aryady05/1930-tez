import {
  SAMPLE_CHIPS,
  type CaseEnvelope,
  type DemoVariant,
  type HealthResponse,
  type UtteranceResponse,
} from "@1930-tez/shared";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  const data: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (typeof data === "object" && data !== null && "error" in data) {
      const error = data.error;
      if (typeof error === "object" && error !== null && "message" in error) message = String(error.message);
    }
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  health: () => request<HealthResponse>("/api/health"),
  currentCase: () => request<CaseEnvelope>("/api/case"),
  demo: (variant: DemoVariant = "primary") => request<CaseEnvelope>("/api/demo/load", { method: "POST", body: JSON.stringify({ variant }) }),
  reset: () => request<CaseEnvelope>("/api/demo/reset", { method: "POST", body: "{}" }),
  utterance: (text: string, sms_text: string) => request<UtteranceResponse>("/api/utterance", { method: "POST", body: JSON.stringify({ text, sms_text }) }),
  ack: (ack_number_14digit: string) => request<CaseEnvelope>("/api/ack", { method: "POST", body: JSON.stringify({ ack_number_14digit }) }),
  patchUtr: (id: string, utr_12digit: string) => request<CaseEnvelope>(`/api/transactions/${encodeURIComponent(id)}/utr`, { method: "PATCH", body: JSON.stringify({ utr_12digit }) }),
  undo: () => request<CaseEnvelope>("/api/undo", { method: "POST", body: "{}" }),
};

export { SAMPLE_CHIPS };
