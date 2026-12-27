import type {
  ActivityResponse,
  AdminOverviewResponse,
  AnnouncementResponse,
  AnnouncementsResponse,
  AttendanceSummaryResponse,
  BasicResponse,
  CatalogResponse,
  ChangePasswordResponse,
  ClockResponse,
  DamageReport,
  DamageReportsResponse,
  DashboardResponse,
  Employee,
  EmployeeMutationResponse,
  EmployeesResponse,
  LeaveListResponse,
  LeaveStatus,
  LoginResponse,
  MeResponse,
  NotificationsResponse,
  OrderDetailResponse,
  OrderStatsResponse,
  OrdersResponse,
  PasswordResetItem,
  PasswordResetsResponse,
  Priority,
  ProductDetailResponse,
  ProductsResponse,
  ReleaseResponse,
  ResetCodeResponse,
  ResetPasswordResponse,
  Role,
  RoleCatalogResponse,
  StockRequest,
  StockRequestsResponse,
  TaskStatus,
  TasksResponse,
  TeamAttendanceResponse,
  TeamLeaveResponse,
  TodayAttendanceResponse,
  Product,
  LeaveType,
  Task,
  OrderDetail,
  OrderSource,
  PaymentMethod,
  PaymentStatus,
  OrderStatus,
  Announcement,
  NotificationItem,
  ActivityItem,
  PasswordResetItem as ResetItem
} from '../types';

const DEFAULT_API_BASE = 'https://echo-fashion.onrender.com';

/** Injected at build time by EAS / Expo (see eas.json). No secrets live in the app. */
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_BASE).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}

let authToken: string | null = null;
let unauthorizedHandler: ((error: ApiError) => void) | null = null;

export function setApiToken(token: string | null): void {
  authToken = token;
}

export function setUnauthorizedHandler(handler: ((error: ApiError) => void) | null): void {
  unauthorizedHandler = handler;
}

type QueryValue = string | number | boolean | undefined | null;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  timeoutMs?: number;
  skipAuth?: boolean;
}

function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return '';
  const parts: string[] = [];
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  });
  return parts.length ? `?${parts.join('&')}` : '';
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, timeoutMs = 25000, skipAuth = false } = options;
  const url = `${API_BASE_URL}${path}${buildQuery(query)}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!skipAuth && authToken) headers.Authorization = `Bearer ${authToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
  } catch {
    clearTimeout(timer);
    throw new ApiError(
      'Unable to reach the ÉCHO server. Check your internet connection and try again.',
      0,
      'NETWORK_ERROR'
    );
  }
  clearTimeout(timer);

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const data = (payload || {}) as { error?: string; code?: string; details?: unknown };
    const error = new ApiError(
      data.error || `Request failed (${response.status}). Please try again.`,
      response.status,
      data.code || 'REQUEST_FAILED',
      data.details
    );
    if (
      response.status === 401 &&
      !skipAuth &&
      !path.startsWith('/api/employee/auth/login') &&
      unauthorizedHandler
    ) {
      unauthorizedHandler(error);
    }
    throw error;
  }

  return payload as T;
}

/* ------------------------------ auth ------------------------------ */
export const authApi = {
  login(employeeId: string, password: string) {
    return request<LoginResponse>('/api/employee/auth/login', {
      method: 'POST',
      body: { employeeId, password },
      skipAuth: true
    });
  },
  me() {
    return request<MeResponse>('/api/employee/auth/me');
  },
  logout() {
    return request<BasicResponse>('/api/employee/auth/logout', { method: 'POST' });
  },
  forgotPassword(employeeId: string) {
    return request<BasicResponse>('/api/employee/auth/forgot-password', {
      method: 'POST',
      body: { employeeId },
      skipAuth: true
    });
  },
  resetPassword(employeeId: string, code: string, newPassword: string) {
    return request<BasicResponse>('/api/employee/auth/reset-password', {
      method: 'POST',
      body: { employeeId, code, newPassword },
      skipAuth: true
    });
  },
  changePassword(currentPassword: string, newPassword: string) {
    return request<ChangePasswordResponse>('/api/employee/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword }
    });
  }
};

/* ---------------------------- dashboard --------------------------- */
export const dashboardApi = {
  get() {
    return request<DashboardResponse>('/api/employee/dashboard');
  }
};

/* ---------------------------- attendance -------------------------- */
export const attendanceApi = {
  today() {
    return request<TodayAttendanceResponse>('/api/employee/attendance/today');
  },
  clockIn() {
    return request<ClockResponse>('/api/employee/attendance/clock-in', { method: 'POST' });
  },
  clockOut() {
    return request<ClockResponse>('/api/employee/attendance/clock-out', { method: 'POST' });
  },
  summary(month: string) {
    return request<AttendanceSummaryResponse>('/api/employee/attendance/summary', { query: { month } });
  },
  team(date?: string) {
    return request<TeamAttendanceResponse>('/api/employee/attendance/team', { query: { date } });
  },
  employeeRecords(employeeId: string, month: string) {
    return request<AttendanceSummaryResponse & { employee: Employee }>('/api/employee/attendance/records', {
      query: { employeeId, month }
    });
  }
};

/* ------------------------------- leave ---------------------------- */
export const leaveApi = {
  mine() {
    return request<LeaveListResponse>('/api/employee/leave/mine');
  },
  apply(payload: { leaveType: LeaveType; startDate: string; endDate: string; reason: string }) {
    return request<{ success: true; request: import('../types').LeaveRequest }>('/api/employee/leave', {
      method: 'POST',
      body: payload
    });
  },
  cancel(id: string) {
    return request<{ success: true; request: import('../types').LeaveRequest }>(`/api/employee/leave/${id}/cancel`, {
      method: 'POST'
    });
  },
  team(status?: LeaveStatus | 'all') {
    return request<TeamLeaveResponse>('/api/employee/leave/team', {
      query: { status: status && status !== 'all' ? status : undefined }
    });
  },
  decide(id: string, decision: 'approved' | 'rejected', note?: string) {
    return request<{ success: true; request: import('../types').LeaveRequest }>(`/api/employee/leave/${id}/decision`, {
      method: 'POST',
      body: { decision, note: note || undefined }
    });
  }
};

/* ----------------------------- inventory -------------------------- */
export interface ProductPayload {
  name?: string;
  sku?: string;
  category?: string;
  description?: string;
  price?: number;
  imageUrl?: string | null;
  lowStockThreshold?: number;
  isActive?: boolean;
  variants?: { size: string; color: string; colorHex?: string | null; stock: number }[];
}

export const inventoryApi = {
  products(params: { search?: string; category?: string; status?: string; includeInactive?: boolean } = {}) {
    return request<ProductsResponse>('/api/employee/inventory/products', {
      query: {
        search: params.search,
        category: params.category && params.category !== 'all' ? params.category : undefined,
        status: params.status,
        includeInactive: params.includeInactive ? 'true' : undefined
      }
    });
  },
  product(id: string) {
    return request<ProductDetailResponse>(`/api/employee/inventory/products/${id}`);
  },
  createProduct(payload: ProductPayload) {
    return request<{ success: true; product: Product }>('/api/employee/inventory/products', {
      method: 'POST',
      body: payload
    });
  },
  updateProduct(id: string, payload: ProductPayload) {
    return request<{ success: true; product: Product; changed: boolean }>(`/api/employee/inventory/products/${id}`, {
      method: 'PATCH',
      body: payload
    });
  },
  addVariant(productId: string, payload: { size: string; color: string; colorHex?: string | null; stock: number }) {
    return request<{ success: true; product: Product }>(`/api/employee/inventory/products/${productId}/variants`, {
      method: 'POST',
      body: payload
    });
  },
  adjustVariant(variantId: string, stock: number, reason: string) {
    return request<{ success: true; product: Product }>(`/api/employee/inventory/variants/${variantId}`, {
      method: 'PATCH',
      body: { stock, reason }
    });
  },
  stockRequests(params: { scope?: 'all' | 'mine'; status?: string } = {}) {
    return request<StockRequestsResponse>('/api/employee/inventory/stock-requests', {
      query: { scope: params.scope, status: params.status }
    });
  },
  createStockRequest(payload: { variantId: string; requestedStock: number; reason: string }) {
    return request<{ success: true; request: StockRequest }>('/api/employee/inventory/stock-requests', {
      method: 'POST',
      body: payload
    });
  },
  decideStockRequest(id: string, decision: 'approved' | 'rejected', note?: string) {
    return request<{ success: true; request: StockRequest }>(`/api/employee/inventory/stock-requests/${id}/decision`, {
      method: 'POST',
      body: { decision, note: note || undefined }
    });
  },
  damageReports(params: { scope?: 'all' | 'mine'; status?: string } = {}) {
    return request<DamageReportsResponse>('/api/employee/inventory/damage-reports', {
      query: { scope: params.scope, status: params.status }
    });
  },
  createDamageReport(payload: { variantId: string; quantity: number; reason: string; notes?: string }) {
    return request<{ success: true; report: DamageReport }>('/api/employee/inventory/damage-reports', {
      method: 'POST',
      body: payload
    });
  },
  decideDamageReport(id: string, decision: 'approved' | 'rejected', note?: string) {
    return request<{ success: true; report: DamageReport }>(`/api/employee/inventory/damage-reports/${id}/decision`, {
      method: 'POST',
      body: { decision, note: note || undefined }
    });
  }
};

/* ------------------------------- orders --------------------------- */
export interface OrderItemInput {
  variantId?: string;
  name?: string;
  sku?: string;
  size?: string;
  color?: string;
  unitPrice?: number;
  quantity: number;
}

export interface OrderCreatePayload {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  shippingAddress?: string;
  city?: string;
  state?: string;
  pincode?: string;
  notes?: string;
  source?: OrderSource;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  items: OrderItemInput[];
}

export const ordersApi = {
  list(params: { group?: string; status?: string; search?: string; page?: number; limit?: number } = {}) {
    return request<OrdersResponse>('/api/employee/orders', {
      query: {
        group: params.group && params.group !== 'all' ? params.group : undefined,
        status: params.status,
        search: params.search,
        page: params.page,
        limit: params.limit
      }
    });
  },
  stats() {
    return request<OrderStatsResponse>('/api/employee/orders/stats');
  },
  catalog() {
    return request<CatalogResponse>('/api/employee/orders/catalog');
  },
  detail(id: string) {
    return request<OrderDetailResponse>(`/api/employee/orders/${id}`);
  },
  create(payload: OrderCreatePayload) {
    return request<OrderDetailResponse>('/api/employee/orders', { method: 'POST', body: payload });
  },
  updateStatus(id: string, status: OrderStatus, note?: string) {
    return request<OrderDetailResponse>(`/api/employee/orders/${id}/status`, {
      method: 'POST',
      body: { status, note: note || undefined }
    });
  }
};

/* -------------------------------- tasks --------------------------- */
export const tasksApi = {
  list(params: { scope?: 'mine' | 'all'; status?: string; priority?: string } = {}) {
    return request<TasksResponse>('/api/employee/tasks', {
      query: { scope: params.scope, status: params.status, priority: params.priority }
    });
  },
  detail(id: string) {
    return request<{ success: true; task: Task }>(`/api/employee/tasks/${id}`);
  },
  create(payload: { title: string; description?: string; priority: Priority; dueDate?: string; assignedTo: string }) {
    return request<{ success: true; task: Task }>('/api/employee/tasks', { method: 'POST', body: payload });
  },
  setStatus(id: string, status: TaskStatus) {
    return request<{ success: true; task: Task; changed?: boolean }>(`/api/employee/tasks/${id}/status`, {
      method: 'PATCH',
      body: { status }
    });
  }
};

/* ---------------------- notifications & content ------------------- */
export const notificationsApi = {
  list(params: { unread?: boolean; limit?: number } = {}) {
    return request<NotificationsResponse>('/api/employee/notifications', {
      query: { unread: params.unread ? 'true' : undefined, limit: params.limit }
    });
  },
  markRead(id: string) {
    return request<{ success: true; unreadCount: number }>(`/api/employee/notifications/${id}/read`, { method: 'POST' });
  },
  markAllRead() {
    return request<{ success: true; updated: number; unreadCount: number }>('/api/employee/notifications/read-all', {
      method: 'POST'
    });
  }
};

export const announcementsApi = {
  list() {
    return request<AnnouncementsResponse>('/api/employee/announcements');
  },
  create(payload: { title: string; body: string; priority: 'normal' | 'important' | 'urgent'; expiresAt?: string }) {
    return request<AnnouncementResponse>('/api/employee/announcements', { method: 'POST', body: payload });
  },
  archive(id: string) {
    return request<BasicResponse>(`/api/employee/announcements/${id}`, { method: 'DELETE' });
  }
};

export const appApi = {
  release() {
    return request<ReleaseResponse>('/api/employee/app/release');
  }
};

/* -------------------------------- admin --------------------------- */
export interface EmployeeCreatePayload {
  employeeId: string;
  name: string;
  role: Role;
  email?: string;
  phone?: string;
  password?: string;
}

export interface EmployeeUpdatePayload {
  name?: string;
  email?: string | null;
  phone?: string | null;
  role?: Role;
  isActive?: boolean;
}

export const adminApi = {
  roleCatalog() {
    return request<RoleCatalogResponse>('/api/employee/meta/roles');
  },
  overview() {
    return request<AdminOverviewResponse>('/api/employee/admin/overview');
  },
  activity(params: { employeeId?: string; limit?: number } = {}) {
    return request<ActivityResponse>('/api/employee/admin/activity', {
      query: { employeeId: params.employeeId, limit: params.limit }
    });
  },
  employees(params: { search?: string; role?: string; status?: string } = {}) {
    return request<EmployeesResponse>('/api/employee/admin/employees', {
      query: { search: params.search, role: params.role, status: params.status && params.status !== 'all' ? params.status : undefined }
    });
  },
  createEmployee(payload: EmployeeCreatePayload) {
    return request<EmployeeMutationResponse>('/api/employee/admin/employees', { method: 'POST', body: payload });
  },
  updateEmployee(id: string, payload: EmployeeUpdatePayload) {
    return request<EmployeeMutationResponse>(`/api/employee/admin/employees/${id}`, { method: 'PATCH', body: payload });
  },
  resetEmployeePassword(id: string) {
    return request<ResetPasswordResponse>(`/api/employee/admin/employees/${id}/reset-password`, { method: 'POST' });
  },
  passwordResets(status: 'open' | 'history' | 'all' = 'open') {
    return request<PasswordResetsResponse>('/api/employee/admin/password-resets', { query: { status } });
  },
  issueResetCode(id: string) {
    return request<ResetCodeResponse>(`/api/employee/admin/password-resets/${id}/code`, { method: 'POST' });
  }
};

export type {
  Announcement,
  ActivityItem,
  NotificationItem,
  PasswordResetItem,
  ResetItem,
  OrderDetail,
  StockRequest,
  Task
};
