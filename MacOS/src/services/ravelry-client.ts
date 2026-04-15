import axios, { type AxiosInstance, AxiosError } from "axios";
import { RAVELRY_API_BASE } from "../constants.js";

export function createRavelryClient(accessKey: string, personalKey: string): AxiosInstance {
  return axios.create({
    baseURL: RAVELRY_API_BASE,
    auth: { username: accessKey, password: personalKey },
    headers: { "Content-Type": "application/json" },
    timeout: 15000,
  });
}

export function formatApiError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response) {
      const s = error.response.status;
      if (s === 401) return "Authentication failed — check your RAVELRY_ACCESS_KEY and RAVELRY_PERSONAL_KEY.";
      if (s === 403) return "Access forbidden — you may not have permission to view this resource.";
      if (s === 404) return "Resource not found — check the username, ID, or permalink.";
      if (s === 429) return "Rate limit exceeded — please wait before retrying.";
      return `Ravelry API error ${s}: ${error.response.statusText}`;
    }
    if (error.request) return "No response from Ravelry API — check your network connection.";
    return `Request error: ${error.message}`;
  }
  return `Unexpected error: ${String(error)}`;
}
