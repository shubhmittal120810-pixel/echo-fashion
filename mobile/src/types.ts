export type Role =
  | 'board_director'
  | 'owner'
  | 'ceo'
  | 'coo'
  | 'cfo'
  | 'cto'
  | 'cco'
  | 'cmo'
  | 'chro'
  | 'cpo'
  | 'cso'
  | 'clo'
  | 'cdo'
  | 'evp'
  | 'manager'
  | 'hod_creative_design'
  | 'art_director'
  | 'creative_director'
  | 'hod_production'
  | 'hod_technology'
  | 'hod_marketing'
  | 'hod_finance'
  | 'hod_hr'
  | 'hod_sales_retail'
  | 'hod_supply_chain'
  | 'hod_legal'
  | 'hod_research_product'
  | 'operations_manager'
  | 'production_manager'
  | 'quality_manager'
  | 'marketing_manager'
  | 'brand_manager'
  | 'finance_manager'
  | 'hr_manager'
  | 'recruitment_manager'
  | 'store_manager'
  | 'sales_manager'
  | 'ecommerce_manager'
  | 'crm_manager'
  | 'logistics_manager'
  | 'warehouse_manager'
  | 'inventory_manager'
  | 'contract_manager'
  | 'rd_manager'
  | 'team_lead'
  | 'sustainability_lead'
  | 'fashion_designer'
  | 'financial_analyst'
  | 'supply_chain_analyst'
  | 'data_scientist'
  | 'textile_designer'
  | 'pattern_maker'
  | 'sample_tailor'
  | 'fashion_merchandiser'
  | 'fashion_buyer'
  | 'stylist'
  | 'quality_control'
  | 'sourcing_executive'
  | 'software_developer'
  | 'data_analyst'
  | 'it_support'
  | 'technology_sales'
  | 'digital_marketing'
  | 'content_creator'
  | 'graphic_designer'
  | 'photographer'
  | 'pr_executive'
  | 'makeup_artist'
  | 'accountant'
  | 'hr_executive'
  | 'talent_specialist'
  | 'sales'
  | 'retail_associate'
  | 'customer_support'
  | 'visual_merchandiser'
  | 'logistics_coordinator'
  | 'inventory'
  | 'legal_counsel'
  | 'compliance_officer'
  | 'product_developer'
  | 'admin_executive'
  | 'junior_professional'
  | 'junior_designer'
  | 'junior_analyst'
  | 'intern'
  | 'support_staff';

export type RoleGroupKey =
  | 'executive'
  | 'creative_design'
  | 'production'
  | 'technology'
  | 'marketing'
  | 'finance'
  | 'hr'
  | 'sales_retail'
  | 'supply_chain'
  | 'legal_compliance'
  | 'research_product'
  | 'general';

export interface HierarchyLevel {
  rank: number;
  key: string;
  label: string;
  description: string;
}

export interface RoleCatalogItem {
  key: Role;
  label: string;
  group: RoleGroupKey;
  groupLabel: string;
  rank: number;
  rankLabel: string;
  description: string;
}

export interface RoleGroup {
  key: RoleGroupKey;
  label: string;
  description: string;
  roles: Role[];
}

export interface RoleCatalogResponse {
  success: true;
  hierarchy: HierarchyLevel[];
  groups: RoleGroup[];
  roles: RoleCatalogItem[];
}

export interface Employee {
  id: string;
  employeeId: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: Role;
  roleLabel: string;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoginResponse {
  success: true;
  token: string;
  expiresAt: string;
  employee: Employee;
  permissions: string[];
  unreadNotifications: number;
}

export interface MeResponse {
  success: true;
  employee: Employee;
  permissions: string[];
  unreadNotifications: number;
  serverTime: string;
  sessionExpiresAt: string;
}

export interface ChangePasswordResponse {
  success: true;
  message: string;
  employee: Employee;
}

/* ------------------------------- attendance ------------------------------ */
export type AttendanceStatus = 'working' | 'present' | 'late' | 'incomplete';

export interface AttendanceRecord {
  id: string;
  date: string;
  clockInAt: string;
  clockOutAt: string | null;
  isLate: boolean;
  lateMinutes: number;
  status: AttendanceStatus;
  isWorking: boolean;
  workedMinutes: number;
}

export interface TodayAttendanceResponse {
  success: true;
  date: string;
  serverTime: string;
  shiftStart: string;
  lateGraceMinutes: number;
  attendance: AttendanceRecord | null;
}

export interface ClockResponse {
  success: true;
  message: string;
  attendance: AttendanceRecord;
}

export interface AttendanceSummaryResponse {
  success: true;
  shiftStart: string;
  lateGraceMinutes: number;
  month: string;
  start: string;
  end: string;
  presentDays: number;
  lateDays: number;
  completedDays: number;
  totalMinutes: number;
  averageMinutes: number;
  leaveDays: number;
  workingDaysElapsed: number;
  records: AttendanceRecord[];
}

export interface TeamAttendanceRow {
  employee: { id: string; employeeId: string; name: string; role: Role; roleLabel: string };
  status: AttendanceStatus | 'leave' | 'absent';
  onLeave: boolean;
  attendance: AttendanceRecord | null;
}

export interface TeamAttendanceResponse {
  success: true;
  date: string;
  today: string;
  shiftStart: string;
  employees: TeamAttendanceRow[];
  summary: { totalEmployees: number; present: number; late: number; working: number; onLeave: number; absent: number };
}

/* --------------------------------- leave --------------------------------- */
export type LeaveType = 'casual' | 'sick' | 'earned' | 'unpaid';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface LeaveRequest {
  id: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  reviewerName?: string;
  employee?: { id: string; employeeId: string; name: string; role: Role; roleLabel: string };
}

export interface LeaveListResponse {
  success: true;
  requests: LeaveRequest[];
}

export interface TeamLeaveResponse {
  success: true;
  summary: { pending: number; approved: number; rejected: number; cancelled: number; total: number };
  requests: LeaveRequest[];
}

/* ------------------------------- inventory ------------------------------- */
export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface Variant {
  id: string;
  size: string;
  color: string;
  colorHex: string | null;
  stock: number;
  isLow: boolean;
  isOut: boolean;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string;
  price: number;
  imageUrl: string | null;
  isActive: boolean;
  lowStockThreshold: number;
  totalStock: number;
  stockStatus: StockStatus;
  variants: Variant[];
  sizes: string[];
  colors: { name: string; hex: string | null }[];
  createdAt: string;
  updatedAt: string;
}

export interface InventorySummary {
  totalProducts: number;
  totalUnits: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  pendingStockRequests?: number;
  pendingDamageRequests?: number;
  myPendingRequests?: number;
}

export interface ProductsResponse {
  success: true;
  products: Product[];
  categories: string[];
  summary: InventorySummary;
}

interface ReviewBase {
  id: string;
  productId: string;
  variantId: string;
  productName: string;
  productSku: string;
  productImage: string | null;
  size: string;
  color: string;
  status: ReviewStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  canReview: boolean;
}

export interface StockRequest extends ReviewBase {
  kind: 'stock_request';
  currentStock: number;
  requestedStock: number;
  currentVariantStock: number | null;
  reason: string;
  requestedBy: { id: string; name: string; employeeId: string };
}

export interface DamageReport extends ReviewBase {
  kind: 'damage_report';
  quantity: number;
  reason: string;
  notes: string | null;
  stockBefore: number | null;
  currentVariantStock: number | null;
  reportedBy: { id: string; name: string; employeeId: string };
}

export interface ProductDetailResponse {
  success: true;
  product: Product;
  stockRequests: StockRequest[];
  damageReports: DamageReport[];
}

export interface ReviewSummary {
  pending: number;
  approved: number;
  rejected: number;
}

export interface StockRequestsResponse {
  success: true;
  scope: string;
  requests: StockRequest[];
  summary: ReviewSummary;
}

export interface DamageReportsResponse {
  success: true;
  scope: string;
  reports: DamageReport[];
  summary: ReviewSummary;
}

/* --------------------------------- orders -------------------------------- */
export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned';
export type PaymentMethod = 'prepaid' | 'cod' | 'other';
export type PaymentStatus = 'pending' | 'paid' | 'refunded';
export type OrderSource = 'website' | 'instagram' | 'whatsapp' | 'store' | 'phone' | 'other';

export interface OrderListItem {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  city: string | null;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  source: OrderSource;
  totalAmount: number;
  itemCount: number;
  unitCount: number;
  firstItem: string | null;
  placedAt: string;
  updatedAt: string;
}

export interface OrderItem {
  id: string;
  variantId: string | null;
  productName: string;
  sku: string | null;
  size: string | null;
  color: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderCustomer {
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  masked: boolean;
}

export interface OrderDetail {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  source: OrderSource;
  totalAmount: number;
  notes: string | null;
  customer: OrderCustomer;
  piiMasked: boolean;
  items: OrderItem[];
  placedAt: string;
  updatedAt: string;
  createdByName: string | null;
  statusUpdatedByName: string | null;
  allowedNextStatuses: OrderStatus[];
}

export interface OrdersResponse {
  success: true;
  orders: OrderListItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface OrderDetailResponse {
  success: true;
  order: OrderDetail;
  message?: string;
}

export interface OrderStats {
  totalOrders: number;
  openOrders: number;
  pendingOrders: number;
  deliveredOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalValue: number;
  openValue: number;
  deliveredValue: number;
  todayOrders: number;
  todayValue: number;
  last30Orders: number;
  last30Value: number;
  byStatus: { status: OrderStatus; count: number; value: number }[];
}

export interface OrderStatsResponse {
  success: true;
  stats: OrderStats;
}

export interface CatalogProduct {
  id: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  imageUrl: string | null;
  variants: { id: string; size: string; color: string; stock: number }[];
}

export interface CatalogResponse {
  success: true;
  products: CatalogProduct[];
}

/* ---------------------------------- tasks -------------------------------- */
export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export interface Task {
  id: string;
  title: string;
  description: string;
  priority: Priority;
  dueDate: string | null;
  status: TaskStatus;
  overdue: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assignedTo: { id: string; name: string; employeeId: string; role: Role };
  assignedBy: { id: string; name: string; employeeId: string };
}

export interface TaskBrief {
  id: string;
  title: string;
  priority: Priority;
  status: TaskStatus;
  dueDate: string | null;
  overdue: boolean;
}

export interface TasksResponse {
  success: true;
  scope: 'mine' | 'all';
  tasks: Task[];
  summary: { total: number; pending: number; inProgress: number; completed: number; cancelled: number; overdue: number };
}

/* ------------------------- notifications & content ----------------------- */
export type NotificationType = 'task' | 'attendance' | 'leave' | 'order' | 'inventory' | 'announcement' | 'system';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: { screen?: string; taskId?: string; orderId?: string; productId?: string; requestId?: string; reportId?: string; leaveId?: string; announcementId?: string } & Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationsResponse {
  success: true;
  notifications: NotificationItem[];
  unreadCount: number;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  priority: 'normal' | 'important' | 'urgent';
  authorName: string;
  isActive: boolean;
  createdAt: string;
  expiresAt: string | null;
}

export interface AnnouncementsResponse {
  success: true;
  announcements: Announcement[];
}

export interface AnnouncementResponse {
  success: true;
  announcement: Announcement;
}

export interface ReleaseInfo {
  appName: string;
  version: string;
  platform: string;
  filename: string;
  downloadUrl: string;
  pageUrl: string;
  qrUrl: string;
  qrSvgUrl: string;
  sizeBytes: number | null;
  sizeLabel: string | null;
  sha256: string | null;
  updatedAt: string | null;
  updatedLabel: string | null;
  minimumAndroid: string;
  installSteps: string[];
}

export interface ReleaseResponse {
  success: true;
  release: ReleaseInfo;
}

/* --------------------------------- dashboard ------------------------------ */
export interface LeaveBrief {
  id: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
}

export interface WorkSummary {
  presentDaysThisMonth: number;
  lateDaysThisMonth: number;
  totalMinutesThisMonth: number;
  leaveDaysThisMonth: number;
  pendingLeaveRequests: number;
  upcomingLeave: LeaveBrief | null;
  pendingTasks: number;
  inProgressTasks: number;
  overdueTasks: number;
  completedTasksThisMonth: number;
  totalProducts?: number;
  totalUnits?: number;
  lowStockProducts?: number;
  outOfStockProducts?: number;
  pendingStockApprovals?: number;
  pendingDamageApprovals?: number;
  myPendingInventoryRequests?: number;
  openOrders?: number;
  pendingOrders?: number;
  completedOrders?: number;
  todayOrders?: number;
  todayOrderValue?: number;
  activeEmployees?: number;
  onLeaveToday?: number;
  pendingLeaveApprovals?: number;
}

export interface DashboardResponse {
  success: true;
  serverTime: string;
  today: string;
  shiftStart: string;
  lateGraceMinutes: number;
  employee: Employee;
  attendance: AttendanceRecord | null;
  attendanceSummary: { presentDays: number; lateDays: number; totalMinutes: number; leaveDays: number };
  tasks: { upcoming: TaskBrief[]; openCount: number; overdueCount: number; completedThisMonth: number };
  leaves: { pending: number; upcoming: LeaveBrief | null };
  notifications: { unreadCount: number; recent: NotificationItem[] };
  announcement: Announcement | null;
  workSummary: WorkSummary;
}

/* ---------------------------------- admin -------------------------------- */
export interface ActivityItem {
  id: string;
  actorName: string;
  actorEmployeeId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface ActivityResponse {
  success: true;
  activities: ActivityItem[];
}

export interface AdminOverview {
  employees: {
    total: number;
    active: number;
    inactive: number;
    byRole: Partial<Record<Role, number>>;
    byGroup: Partial<Record<RoleGroupKey, number>>;
    roleGroups: { key: RoleGroupKey; label: string; count: number }[];
  };
  attendanceToday: { totalActive: number; present: number; late: number; onLeave: number; absent: number };
  leaves: { pending: number; approved: number; rejected: number };
  inventory: InventorySummary & { pendingStockRequests: number; pendingDamageReports: number };
  orders: OrderStats;
  tasks: { total: number; open: number; pending: number; inProgress: number; overdue: number; completedThisMonth: number };
  passwordResets: { pending: number };
  recentActivity: ActivityItem[];
  announcements: Announcement[];
}

export interface AdminOverviewResponse {
  success: true;
  generatedAt: string;
  today: string;
  overview: AdminOverview;
}

export interface PasswordResetItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeRole: Role;
  employeeActive: boolean;
  status: 'pending' | 'code_issued' | 'completed' | 'cancelled';
  requestedAt: string;
  resolvedAt: string | null;
  codeExpiresAt: string | null;
  attempts: number;
}

export interface PasswordResetsResponse {
  success: true;
  requests: PasswordResetItem[];
}

export interface EmployeesResponse {
  success: true;
  employees: Employee[];
  summary: { total: number; active: number; inactive: number; byRole: Partial<Record<Role, number>> };
}

export interface EmployeeMutationResponse {
  success: true;
  employee: Employee;
  temporaryPassword: string | null;
  changed?: boolean;
}

export interface ResetPasswordResponse {
  success: true;
  employeeId: string;
  temporaryPassword: string;
}

export interface ResetCodeResponse {
  success: true;
  requestId: string;
  employeeId: string;
  employeeName: string;
  code: string;
  expiresAt: string;
  message: string;
}

export interface BasicResponse {
  success: true;
  message?: string;
  [key: string]: unknown;
}
