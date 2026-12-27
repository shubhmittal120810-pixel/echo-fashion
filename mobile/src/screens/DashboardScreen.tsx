import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingView,
  SectionTitle,
  StatCard,
  TonePill,
  colors,
  fonts,
  radii,
  spacing,
  type IoniconName
} from '../components/ui';
import { useAuth } from '../auth/AuthContext';
import { useAppNav } from '../navigation/useAppNav';
import { useResource } from '../hooks/useResource';
import { attendanceApi, dashboardApi, errorMessage } from '../api/api';
import {
  formatDateKey,
  formatDateLong,
  formatMinutes,
  formatRelative,
  formatTime,
  istDateStr,
  istGreeting
} from '../utils/format';
import { leaveTypeLabel, priorityTone, statusLabel, TONE_STYLES, type Tone } from '../utils/status';

export function DashboardScreen() {
  const { employee, unreadCount, setUnreadCount, hasPerm } = useAuth();
  const nav = useAppNav();
  const insets = useSafeAreaInsets();
  const res = useResource(() => dashboardApi.get(), []);
  const [clockBusy, setClockBusy] = useState(false);

  const d = res.data;
  const serverUnread = d?.notifications.unreadCount;
  useEffect(() => {
    if (typeof serverUnread === 'number' && serverUnread !== unreadCount) setUnreadCount(serverUnread);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverUnread]);

  const onClock = useCallback(async () => {
    if (clockBusy || !d) return;
    const current = d.attendance;
    setClockBusy(true);
    try {
      const result = current ? await attendanceApi.clockOut() : await attendanceApi.clockIn();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(current ? 'Clocked out' : 'Clocked in', result.message);
      await res.reload();
    } catch (err) {
      Alert.alert('Attendance', errorMessage(err));
    } finally {
      setClockBusy(false);
    }
  }, [clockBusy, d, res]);

  const todayIst = d?.today || istDateStr();
  const attendance = d?.attendance || null;
  const ws = d?.workSummary;

  let attendanceTitle = 'Not clocked in yet';
  let attendanceSub = d ? `Shift starts at ${d.shiftStart} IST · ${d.lateGraceMinutes} min grace` : '';
  let attendanceTone: Tone = 'dark';
  if (attendance) {
    if (attendance.isWorking) {
      attendanceTitle = `Working since ${formatTime(attendance.clockInAt)}`;
      attendanceSub = `${formatMinutes(attendance.workedMinutes)} completed${attendance.isLate ? ` · ${attendance.lateMinutes} min late` : ''}`;
      attendanceTone = 'info';
    } else if (attendance.clockOutAt) {
      attendanceTitle = `Clocked out at ${formatTime(attendance.clockOutAt)}`;
      attendanceSub = `${formatMinutes(attendance.workedMinutes)} worked today${attendance.isLate ? ` · marked late (${attendance.lateMinutes} min)` : ''}`;
      attendanceTone = attendance.isLate ? 'warning' : 'success';
    } else {
      attendanceTitle = `Marked ${statusLabel(attendance.status).toLowerCase()}`;
      attendanceSub = `Clock in recorded at ${formatTime(attendance.clockInAt)}`;
    }
  }

  const stats: { label: string; value: string | number; hint?: string; icon: IoniconName; tone?: Tone }[] = [];
  if (ws) {
    stats.push(
      { label: 'Present days', value: ws.presentDaysThisMonth, hint: 'This month', icon: 'calendar-outline', tone: 'success' },
      { label: 'Leave days', value: ws.leaveDaysThisMonth, hint: 'Approved this month', icon: 'leaf-outline', tone: 'purple' }
    );
    if (hasPerm('orders.view')) {
      stats.push(
        { label: 'Open orders', value: ws.openOrders ?? 0, hint: `${ws.pendingOrders ?? 0} awaiting confirmation`, icon: 'receipt-outline', tone: 'warning' },
        { label: 'Delivered', value: ws.completedOrders ?? 0, hint: 'Completed orders', icon: 'checkmark-done-outline', tone: 'success' }
      );
    }
    if (hasPerm('inventory.view')) {
      stats.push(
        { label: 'Products', value: ws.totalProducts ?? 0, hint: `${ws.totalUnits ?? 0} units in stock`, icon: 'cube-outline', tone: 'gold' },
        {
          label: 'Low / out of stock',
          value: `${ws.lowStockProducts ?? 0} / ${ws.outOfStockProducts ?? 0}`,
          hint: 'Needs attention',
          icon: 'warning-outline',
          tone: (ws.outOfStockProducts ?? 0) > 0 ? 'danger' : 'warning'
        }
      );
    }
    if (hasPerm('stats.view')) {
      stats.push(
        { label: 'Pending leave', value: ws.pendingLeaveApprovals ?? 0, hint: 'Awaiting approval', icon: 'hourglass-outline', tone: 'warning' },
        {
          label: 'Pending stock',
          value: (ws.pendingStockApprovals ?? 0) + (ws.pendingDamageApprovals ?? 0),
          hint: 'Stock & damage requests',
          icon: 'file-tray-full-outline',
          tone: 'info'
        }
      );
    }
  }
  const statRows: (typeof stats)[] = [];
  for (let i = 0; i < stats.length; i += 2) statRows.push(stats.slice(i, i + 2));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.ink }}
      contentContainerStyle={{ flexGrow: 1, backgroundColor: colors.ink }}
      refreshControl={<RefreshControl refreshing={res.refreshing} onRefresh={res.refresh} tintColor={colors.gold} colors={[colors.gold]} progressBackgroundColor={colors.inkSoft} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Dark hero */}
      <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <AppText style={{ fontFamily: fonts.serif, fontSize: 26, letterSpacing: 4, color: colors.onDark }}>ÉCHO</AppText>
            <AppText variant="caption" color={colors.gold} style={{ marginLeft: 10 }}>
              Employee
            </AppText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {hasPerm('app.download') ? (
              <IconButton name="download-outline" onPress={() => nav.navigate('DownloadApp')} accessibilityLabel="Download app" />
            ) : null}
            <IconButton name="notifications-outline" onPress={() => nav.navigate('Notifications')} badge={unreadCount} accessibilityLabel="Notifications" />
          </View>
        </View>

        <View style={{ marginTop: 22 }}>
          <AppText variant="small" color={colors.goldLight} style={{ marginBottom: 2 }}>
            {istGreeting()}
          </AppText>
          <AppText style={{ fontFamily: fonts.serif, fontSize: 34, lineHeight: 40, color: colors.onDark }}>
            {employee?.name || d?.employee.name || ''}
          </AppText>
          <AppText variant="small" color={colors.onDarkMuted} style={{ marginTop: 6 }}>
            {formatDateLong(todayIst)}
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <View style={styles.heroChip}>
              <Ionicons name="id-card-outline" size={12} color={colors.goldLight} style={{ marginRight: 5 }} />
              <AppText variant="tiny" color={colors.onDark} style={{ fontFamily: fonts.sansSemi, letterSpacing: 0.8 }}>
                {employee?.employeeId}
              </AppText>
            </View>
            <View style={styles.heroChip}>
              <Ionicons name="shield-checkmark-outline" size={12} color={colors.goldLight} style={{ marginRight: 5 }} />
              <AppText variant="tiny" color={colors.onDark} style={{ fontFamily: fonts.sansSemi }}>
                {employee?.roleLabel}
              </AppText>
            </View>
          </View>
        </View>

        {/* Attendance card */}
        <View style={styles.heroAttendance}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <TonePill label={attendance ? (attendance.isWorking ? 'On the clock' : statusLabel(attendance.status)) : 'Not clocked in'} tone={attendanceTone} />
            <AppText variant="bodySemi" color={colors.onDark} style={{ marginTop: 10 }}>
              {attendanceTitle}
            </AppText>
            <AppText variant="small" color={colors.onDarkMuted} style={{ marginTop: 2 }}>
              {attendanceSub}
            </AppText>
          </View>
          {!attendance || attendance.isWorking ? (
            <Button
              label={attendance ? 'Clock out' : 'Clock in'}
              onPress={onClock}
              variant={attendance ? 'ghostLight' : 'gold'}
              size="sm"
              icon={attendance ? 'log-out-outline' : 'log-in-outline'}
              loading={clockBusy}
              fullWidth={false}
            />
          ) : (
            <View style={{ alignItems: 'center' }}>
              <Ionicons name="checkmark-circle" size={28} color={colors.gold} />
            </View>
          )}
        </View>
      </View>

      {/* Ivory body */}
      <View
        style={{
          flexGrow: 1,
          backgroundColor: colors.ivory,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          marginTop: -20,
          paddingTop: 22,
          paddingHorizontal: 18,
          paddingBottom: 36
        }}
      >
        {res.loading && !d ? (
          <LoadingView label="Preparing your day…" />
        ) : res.error && !d ? (
          <View>
            <ErrorBanner message={res.error} onRetry={res.reload} />
          </View>
        ) : d && ws ? (
          <>
            {res.error ? (
              <View style={{ marginBottom: spacing.md }}>
                <ErrorBanner message={res.error} onRetry={res.reload} />
              </View>
            ) : null}

            {d.announcement ? (
              <Pressable
                onPress={() => nav.navigate('Announcements')}
                style={({ pressed }) => [styles.announcement, pressed ? { opacity: 0.85 } : null]}
              >
                <View style={styles.announcementIcon}>
                  <Ionicons name="megaphone-outline" size={18} color={colors.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 3 }}>
                    Announcement · {d.announcement.authorName}
                  </AppText>
                  <AppText variant="bodySemi" numberOfLines={1}>
                    {d.announcement.title}
                  </AppText>
                  <AppText variant="small" color={colors.muted} numberOfLines={2} style={{ marginTop: 2 }}>
                    {d.announcement.body}
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.goldDeep} />
              </Pressable>
            ) : null}

            {/* Stats */}
            <View style={{ marginBottom: 4 }}>
              {statRows.map((row, idx) => (
                <View key={idx} style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                  {row.map((s) => (
                    <StatCard key={s.label} label={s.label} value={s.value} hint={s.hint} icon={s.icon} tone={s.tone} />
                  ))}
                  {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
                </View>
              ))}
            </View>

            {/* Tasks */}
            <SectionTitle
              eyebrow="Assigned to you"
              title="Upcoming tasks"
              actionLabel={d.tasks.upcoming.length > 0 || d.tasks.openCount > 0 ? 'View all' : undefined}
              onAction={() => nav.navigate('Tabs', { screen: 'Tasks' })}
              style={{ marginTop: 14 }}
            />
            <Card padded={false} style={{ marginBottom: 14 }}>
              {d.tasks.upcoming.length === 0 ? (
                <View style={{ padding: 18, flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="checkmark-done-circle-outline" size={22} color={colors.success} style={{ marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodySemi">You're all caught up</AppText>
                    <AppText variant="small" color={colors.muted}>
                      No open tasks are assigned to you right now.
                    </AppText>
                  </View>
                </View>
              ) : (
                d.tasks.upcoming.map((task, index) => {
                  const tone = priorityTone(task.priority);
                  return (
                    <Pressable
                      key={task.id}
                      onPress={() => nav.navigate('TaskDetail', { taskId: task.id })}
                      style={({ pressed }) => [
                        styles.taskRow,
                        index > 0 ? { borderTopWidth: 1, borderTopColor: colors.line } : null,
                        pressed ? { backgroundColor: colors.paperTint } : null
                      ]}
                    >
                      <View style={[styles.priorityDot, { backgroundColor: TONE_STYLES[tone].fg }]} />
                      <View style={{ flex: 1 }}>
                        <AppText variant="bodySemi" numberOfLines={1}>
                          {task.title}
                        </AppText>
                        <AppText variant="small" color={task.overdue ? colors.danger : colors.muted} style={{ marginTop: 2 }}>
                          {task.dueDate ? `Due ${formatDateKey(task.dueDate)}` : 'No due date'} · {statusLabel(task.status)}
                          {task.overdue ? ' · Overdue' : ''}
                        </AppText>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} />
                    </Pressable>
                  );
                })
              )}
            </Card>
            {hasPerm('tasks.assign') ? (
              <Button
                label="Assign a task"
                onPress={() => nav.navigate('TaskCreate')}
                variant="ghost"
                size="sm"
                icon="add-circle-outline"
                style={{ marginBottom: 18 }}
              />
            ) : null}

            {/* Attendance & leave summary */}
            <SectionTitle
              eyebrow="Work summary"
              title="This month at a glance"
              actionLabel="Attendance"
              onAction={() => nav.navigate('Tabs', { screen: 'Attendance' })}
              style={{ marginTop: 6 }}
            />
            <Card style={{ marginBottom: 18 }}>
              <View style={{ flexDirection: 'row' }}>
                <SummaryCell label="Present" value={String(ws.presentDaysThisMonth)} />
                <SummaryCell label="Late" value={String(ws.lateDaysThisMonth)} />
                <SummaryCell label="Hours" value={formatMinutes(ws.totalMinutesThisMonth)} last />
              </View>
              <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 14 }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <AppText variant="small" color={colors.muted}>
                    Leave
                  </AppText>
                  <AppText variant="bodySemi" style={{ marginTop: 2 }}>
                    {d.leaves.upcoming
                      ? `${leaveTypeLabel(d.leaves.upcoming.leaveType)} · ${formatDateKey(d.leaves.upcoming.startDate, { weekday: false, year: false })}${d.leaves.upcoming.days > 1 ? ` – ${formatDateKey(d.leaves.upcoming.endDate, { weekday: false, year: false })}` : ''} (${d.leaves.upcoming.days} day${d.leaves.upcoming.days === 1 ? '' : 's'})`
                      : 'No upcoming approved leave'}
                  </AppText>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <AppText variant="small" color={colors.muted}>
                    Pending requests
                  </AppText>
                  <AppText variant="bodySemi">{ws.pendingLeaveRequests}</AppText>
                </View>
              </View>
              {hasPerm('leave.approve') && (ws.pendingLeaveApprovals ?? 0) > 0 ? (
                <Pressable onPress={() => nav.navigate('LeaveApprovals')} style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="time-outline" size={15} color={colors.goldDeep} style={{ marginRight: 6 }} />
                  <AppText variant="smallSemi" color={colors.goldDeep}>
                    {ws.pendingLeaveApprovals} leave request{(ws.pendingLeaveApprovals ?? 0) === 1 ? '' : 's'} waiting for your review
                  </AppText>
                </Pressable>
              ) : null}
            </Card>

            {/* Shortcuts */}
            <SectionTitle eyebrow="One tap away" title="Shortcuts" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
              <QuickTile icon="leaf-outline" label="Apply for leave" onPress={() => nav.navigate('LeaveRequest')} tone="success" />
              {hasPerm('attendance.view_all') ? (
                <QuickTile icon="people-outline" label="Team attendance" onPress={() => nav.navigate('AttendanceTeam')} tone="info" />
              ) : null}
              {hasPerm('leave.approve') ? (
                <QuickTile
                  icon="checkmark-done-outline"
                  label="Leave approvals"
                  sub={ws.pendingLeaveApprovals ? `${ws.pendingLeaveApprovals} pending` : 'Up to date'}
                  onPress={() => nav.navigate('LeaveApprovals')}
                  tone="warning"
                />
              ) : null}
              {hasPerm('inventory.view') ? (
                <QuickTile
                  icon="cube-outline"
                  label="Inventory"
                  onPress={() => (hasPerm('orders.view') ? nav.navigate('InventoryHub') : nav.navigate('Tabs', { screen: 'Inventory' }))}
                  tone="gold"
                />
              ) : null}
              {hasPerm('inventory.view') ? (
                <QuickTile
                  icon="file-tray-full-outline"
                  label={
                    hasPerm('inventory.approve')
                      ? 'Stock approvals'
                      : hasPerm('inventory.update')
                        ? 'My stock requests'
                        : 'Stock requests'
                  }
                  sub={
                    hasPerm('inventory.approve')
                      ? `${(ws.pendingStockApprovals ?? 0) + (ws.pendingDamageApprovals ?? 0)} pending`
                      : `${ws.myPendingInventoryRequests ?? 0} pending`
                  }
                  onPress={() => nav.navigate('InventoryRequests')}
                  tone="info"
                />
              ) : null}
              {hasPerm('orders.create') ? (
                <QuickTile icon="add-circle-outline" label="New order" onPress={() => nav.navigate('OrderCreate')} tone="purple" />
              ) : null}
              {hasPerm('employees.view') ? (
                <QuickTile icon="people-circle-outline" label="Employees" onPress={() => nav.navigate('Employees')} tone="info" />
              ) : null}
              {hasPerm('stats.view') ? (
                <QuickTile icon="stats-chart-outline" label="Admin overview" onPress={() => nav.navigate('AdminOverview')} tone="warning" />
              ) : null}
              <QuickTile icon="megaphone-outline" label="Announcements" onPress={() => nav.navigate('Announcements')} tone="danger" />
            </View>

            {/* Recent notifications */}
            <SectionTitle eyebrow="Latest" title="Notifications" actionLabel="See all" onAction={() => nav.navigate('Notifications')} />
            <Card padded={false}>
              {d.notifications.recent.length === 0 ? (
                <View style={{ padding: 18 }}>
                  <EmptyState icon="notifications-off-outline" title="Nothing new" message="Updates about tasks, leave, orders and inventory will appear here." />
                </View>
              ) : (
                d.notifications.recent.map((n, index) => (
                  <Pressable
                    key={n.id}
                    onPress={() => nav.navigate('Notifications')}
                    style={({ pressed }) => [
                      styles.taskRow,
                      index > 0 ? { borderTopWidth: 1, borderTopColor: colors.line } : null,
                      pressed ? { backgroundColor: colors.paperTint } : null
                    ]}
                  >
                    <View style={[styles.notifDot, { backgroundColor: n.isRead ? 'transparent' : colors.gold, borderColor: n.isRead ? colors.lineStrong : colors.gold }]} />
                    <View style={{ flex: 1 }}>
                      <AppText variant={n.isRead ? 'bodyMedium' : 'bodySemi'} numberOfLines={1}>
                        {n.title}
                      </AppText>
                      <AppText variant="small" color={colors.muted} numberOfLines={1} style={{ marginTop: 1 }}>
                        {n.body}
                      </AppText>
                    </View>
                    <AppText variant="tiny" color={colors.mutedLight} style={{ marginLeft: 8 }}>
                      {formatRelative(n.createdAt)}
                    </AppText>
                  </Pressable>
                ))
              )}
            </Card>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

function SummaryCell({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: last ? 'flex-end' : 'flex-start' }}>
      <AppText style={{ fontFamily: fonts.serif, fontSize: 22, lineHeight: 26, color: colors.text }}>{value}</AppText>
      <AppText variant="tiny" color={colors.muted} style={{ marginTop: 2 }}>
        {label}
      </AppText>
    </View>
  );
}

function QuickTile({
  icon,
  label,
  sub,
  onPress,
  tone = 'gold'
}: {
  icon: IoniconName;
  label: string;
  sub?: string;
  onPress: () => void;
  tone?: Tone;
}) {
  const palette = TONE_STYLES[tone];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        {
          flexBasis: '47%',
          flexGrow: 1,
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.paper,
          borderWidth: 1,
          borderColor: colors.line,
          borderRadius: radii.lg,
          paddingVertical: 13,
          paddingHorizontal: 12,
          opacity: pressed ? 0.82 : 1
        }
      ]}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: palette.bg,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 10
        }}
      >
        <Ionicons name={icon} size={17} color={palette.fg} />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="smallSemi" numberOfLines={2}>
          {label}
        </AppText>
        {sub ? (
          <AppText variant="tiny" color={colors.muted} numberOfLines={1} style={{ marginTop: 1 }}>
            {sub}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = {
  heroChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(244, 239, 230, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(244, 239, 230, 0.12)'
  },
  heroAttendance: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    marginTop: 20,
    padding: 16,
    borderRadius: radii.lg,
    backgroundColor: 'rgba(244, 239, 230, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(244, 239, 230, 0.12)'
  },
  announcement: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: 'rgba(183, 156, 114, 0.45)',
    borderRadius: radii.lg,
    padding: 14,
    marginBottom: 14
  },
  announcementIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.gold,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: 12
  },
  taskRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: 13,
    paddingHorizontal: 15
  },
  priorityDot: { width: 8, height: 8, borderRadius: 4, marginRight: 11 },
  notifDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, marginRight: 11 }
};
