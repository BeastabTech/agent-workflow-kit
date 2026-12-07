import axios, { type AxiosAdapter, type AxiosInstance, type AxiosRequestConfig } from 'axios';
import { clearTokens, getRefreshToken, getToken, setTokens } from './token';
import type { ApiResponse, AuthResponse, CreateUserRequest, Health, ListUsersParams, RegisterRequest, RevokedSessions, Session, SignInRequest, UpdateUserRequest, User, UsersPage } from './types/api';

/** What every failed call throws. `message` is safe to show to the user; `errors` lists field problems of a 400. */
export class ApiError extends Error {
  constructor(public readonly statusCode: number, message: string, public readonly errors: string[] = []) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The backend's 401 message for "your access token is too old": the cue to use the refresh token. */
const TOKEN_EXPIRED = 'TokenExpiredError';

interface ApiClientOptions {
  baseURL: string;
  /** Tests pass a fake network here. */
  adapter?: AxiosAdapter;
  onUnauthorized?: () => void;
}

/**
 * The only place that talks to the backend. One method per endpoint, typed from the backend's own
 * description. Pages call `apiClient.listUsers()` and get plain data or an ApiError; they never
 * see URLs, headers, tokens or the response wrapper.
 */
export class ApiClient {
  private readonly http: AxiosInstance;
  /** One refresh at a time: requests that expire together all wait for the same new token. */
  private refreshing: Promise<boolean> | null = null;
  /** Called when the session is really over. The auth provider sets it to "forget the user and go to the login page". */
  onUnauthorized?: () => void;

  constructor(options: ApiClientOptions) {
    this.onUnauthorized = options.onUnauthorized;
    // validateStatus: never throw on 4xx/5xx; send() below reads the answer and decides.
    this.http = axios.create({ baseURL: options.baseURL, adapter: options.adapter, validateStatus: () => true });
    this.http.interceptors.request.use((config) => {
      const token = getToken();
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });
  }

  // ---- auth
  login = (body: SignInRequest) => this.request<AuthResponse>({ method: 'post', url: '/auth/login', data: body });
  register = (body: RegisterRequest) => this.request<AuthResponse>({ method: 'post', url: '/auth/register', data: body });
  /** Ends this device's login only. */
  logout = () => this.request<null>({ method: 'post', url: '/auth/logout' });
  me = () => this.request<User>({ method: 'get', url: '/auth/me' });

  // ---- sessions: the devices this user is signed in on
  listSessions = () => this.request<Session[]>({ method: 'get', url: '/auth/sessions' });
  revokeSession = (id: string) => this.request<null>({ method: 'delete', url: `/auth/sessions/${id}` });
  /** Signs out every device except this one. */
  revokeOtherSessions = () => this.request<RevokedSessions>({ method: 'delete', url: '/auth/sessions' });

  // ---- users
  listUsers = (params: ListUsersParams = {}) => this.request<UsersPage>({ method: 'get', url: '/users', params });
  getUser = (id: string) => this.request<User>({ method: 'get', url: `/users/${id}` });
  /** idempotencyKey: one fresh uuid per "Add" action. A repeat with the same key (double click, retry) returns the first answer instead of creating again. */
  createUser = (body: CreateUserRequest, idempotencyKey?: string) =>
    this.request<User>({ method: 'post', url: '/users', data: body, headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined });
  updateUser = (id: string, body: UpdateUserRequest) => this.request<User>({ method: 'patch', url: `/users/${id}`, data: body });
  deleteUser = (id: string) => this.request<null>({ method: 'delete', url: `/users/${id}` });

  // ---- other
  health = () => this.request<Health>({ method: 'get', url: '/health' });

  private async request<T>(config: AxiosRequestConfig): Promise<T> {
    let { status, body } = await this.send<T>(config);

    // Access token too old: get a new pair once, then repeat the same request. The page never notices.
    if (status === 401 && body?.message === TOKEN_EXPIRED && (await this.refresh())) {
      ({ status, body } = await this.send<T>(config));
    }
    if (status === 401) {
      // Missing or invalid token, a refresh that was refused, or a login that was ended on the
      // server (signed out from another device, account switched off): the session is over.
      clearTokens();
      this.onUnauthorized?.();
    }
    if (!body || body.status !== 'success') {
      const errors = (body?.data as { errors?: string[] } | null | undefined)?.errors ?? [];
      throw new ApiError(status, body?.message ?? `Request failed (${status})`, errors);
    }
    return body.data as T;
  }

  private async send<T>(config: AxiosRequestConfig): Promise<{ status: number; body?: ApiResponse<T> }> {
    try {
      const res = await this.http.request<ApiResponse<T>>(config);
      return { status: res.status, body: res.data };
    } catch {
      throw new ApiError(0, 'Could not reach the server. Is the API running?');
    }
  }

  /** true when new tokens were stored. Several callers share one request to the backend. */
  private refresh(): Promise<boolean> {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return Promise.resolve(false);
    this.refreshing ??= this.send<AuthResponse>({ method: 'post', url: '/auth/refresh-token', data: { refreshToken } })
      .then(({ body }) => {
        if (body?.status !== 'success' || !body.data) return false;
        setTokens(body.data);
        return true;
      })
      .catch(() => false)
      .finally(() => (this.refreshing = null));
    return this.refreshing;
  }
}

export const apiClient = new ApiClient({ baseURL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/v1' });

/** Any thrown value to a sentence for the screen. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.errors.length ? `${error.message}: ${error.errors.join(', ')}` : error.message;
  return 'Something went wrong. Try again.';
}
