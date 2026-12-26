import type { NavigatorScreenParams } from '@react-navigation/native';

export type AuthStackParamList = {
  Login: undefined;
  ForgotPassword: undefined;
  ResetPassword: { employeeId?: string } | undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Attendance: undefined;
  Orders: undefined;
  Inventory: undefined;
  Tasks: undefined;
  More: undefined;
};

export type AppStackParamList = {
  Tabs: NavigatorScreenParams<MainTabParamList> | undefined;
  ChangePassword: undefined;
  Notifications: undefined;
  Announcements: undefined;
  AnnouncementCreate: undefined;
  Profile: undefined;
  DownloadApp: undefined;
  LeaveRequest: undefined;
  LeaveApprovals: undefined;
  AttendanceTeam: undefined;
  TaskDetail: { taskId: string };
  TaskCreate: undefined;
  ProductDetail: { productId: string };
  ProductForm: { productId?: string } | undefined;
  InventoryRequests: { initialTab?: 'stock' | 'damage' } | undefined;
  InventoryHub: undefined;
  OrderDetail: { orderId: string; justCreated?: boolean };
  OrderCreate: undefined;
  AdminOverview: undefined;
  Employees: undefined;
  PasswordResets: undefined;
  Activity: undefined;
};
