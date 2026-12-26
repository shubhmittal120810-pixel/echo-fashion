import { colors } from '../theme';
import type {
  AttendanceStatus,
  LeaveStatus,
  LeaveType,
  OrderStatus,
  PaymentStatus,
  Priority,
  ReviewStatus,
  StockStatus,
  TaskStatus
} from '../types';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'gold' | 'purple' | 'dark' | 'solidDark';

export const TONE_STYLES: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: '#EFEAE1', fg: '#5F574B' },
  success: { bg: colors.successBg, fg: colors.success },
  warning: { bg: colors.warningBg, fg: colors.warning },
  danger: { bg: colors.dangerBg, fg: colors.danger },
  info: { bg: colors.infoBg, fg: colors.info },
  gold: { bg: '#F3EADB', fg: colors.goldDeep },
  purple: { bg: colors.purpleBg, fg: colors.purple },
  dark: { bg: 'rgba(244, 239, 230, 0.12)', fg: colors.onDark },
  solidDark: { bg: colors.ink, fg: colors.ivory }
};

export function orderStatusTone(status: OrderStatus): Tone {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'confirmed':
      return 'info';
    case 'processing':
      return 'purple';
    case 'packed':
      return 'gold';
    case 'shipped':
      return 'info';
    case 'delivered':
      return 'success';
    case 'cancelled':
      return 'danger';
    case 'returned':
      return 'neutral';
    default:
      return 'neutral';
  }
}

export function paymentStatusTone(status: PaymentStatus): Tone {
  if (status === 'paid') return 'success';
  if (status === 'refunded') return 'info';
  return 'warning';
}

export function leaveStatusTone(status: LeaveStatus): Tone {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'approved':
      return 'success';
    case 'rejected':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function reviewStatusTone(status: ReviewStatus): Tone {
  if (status === 'approved') return 'success';
  if (status === 'rejected') return 'danger';
  return 'warning';
}

export function taskStatusTone(status: TaskStatus): Tone {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'in_progress':
      return 'info';
    case 'completed':
      return 'success';
    default:
      return 'neutral';
  }
}

export function priorityTone(priority: Priority): Tone {
  switch (priority) {
    case 'urgent':
      return 'danger';
    case 'high':
      return 'warning';
    case 'medium':
      return 'gold';
    default:
      return 'neutral';
  }
}

export function stockTone(status: StockStatus): Tone {
  if (status === 'in_stock') return 'success';
  if (status === 'low_stock') return 'warning';
  return 'danger';
}

export function attendanceTone(status: AttendanceStatus | 'leave' | 'absent'): Tone {
  switch (status) {
    case 'present':
      return 'success';
    case 'late':
      return 'warning';
    case 'working':
      return 'info';
    case 'leave':
      return 'purple';
    case 'absent':
      return 'danger';
    default:
      return 'neutral';
  }
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  confirmed: 'Confirmed',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  returned: 'Returned',
  approved: 'Approved',
  rejected: 'Rejected',
  working: 'Working now',
  present: 'Present',
  late: 'Late',
  incomplete: 'Incomplete',
  leave: 'On leave',
  absent: 'Absent',
  in_stock: 'In stock',
  low_stock: 'Low stock',
  out_of_stock: 'Out of stock',
  paid: 'Paid',
  refunded: 'Refunded',
  code_issued: 'Code issued',
  open: 'Open',
  normal: 'Normal',
  important: 'Important',
  urgent: 'Urgent',
  low: 'Low',
  medium: 'Medium',
  high: 'High'
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] || status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function leaveTypeLabel(type: LeaveType | string): string {
  switch (type) {
    case 'casual':
      return 'Casual leave';
    case 'sick':
      return 'Sick leave';
    case 'earned':
      return 'Earned leave';
    case 'unpaid':
      return 'Unpaid leave';
    default:
      return String(type);
  }
}

export function orderStatusLabel(status: OrderStatus): string {
  return statusLabel(status);
}
