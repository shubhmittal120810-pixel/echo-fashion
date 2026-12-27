import React, { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  IconButton,
  LoadingView,
  Notice,
  PageHeader,
  SectionTitle,
  TonePill,
  colors,
  fonts,
  radii,
  spacing
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { attendanceApi, errorMessage, leaveApi } from '../../api/api';
import {
  addMonthsKey,
  formatDateKey,
  formatMinutes,
  formatMonthLabel,
  formatTime,
  istMonthStr,
  istDateStr
} from '../../utils/format';
import { attendanceTone, leaveStatusTone, leaveTypeLabel, statusLabel } from '../../utils/status';

export function AttendanceScreen() {
  const { hasPerm, employee } = useAuth();
  const nav = useAppNav();
  const [month, setMonth] = useState(istMonthStr());
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const todayRes = useResource(() => attendanceApi.today(), []);
  const summaryRes = useResource(() => attendanceApi.summary(month), [month]);
  const leaveRes = useResource(() => leaveApi.mine(), []);

  const currentMonth = istMonthStr();
  const summary = summaryRes.data && summaryRes.data.month === month ? summaryRes.data : null;
  const today = todayRes.data;
  const record = today?.attendance || null;

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([todayRes.reload(), summaryRes.reload(), leaveRes.reload()]);
    setRefreshing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onClock = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = record ? await attendanceApi.clockOut() : await attendanceApi.clockIn();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(record ? 'Clocked out' : 'Clocked in', result.message);
      await Promise.all([todayRes.reload(), summaryRes.reload()]);
    } catch (err) {
      Alert.alert('Attendance', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const cancelLeave = (id: string, label: string) => {
    Alert.alert('Cancel leave request?', `Your ${label} request will be withdrawn.`, [
      { text: 'Keep request', style: 'cancel' },
      {
        text: 'Cancel request',
        style: 'destructive',
        onPress: async () => {
          setCancellingId(id);
          try {
            await leaveApi.cancel(id);
            await leaveRes.reload();
          } catch (err) {
            Alert.alert('Leave request', errorMessage(err));
          } finally {
            setCancellingId(null);
          }
        }
      }
    ]);
  };

  const goMonth = (delta: number) => {
    const next = addMonthsKey(month, delta);
    if (next > currentMonth) return;
    setMonth(next);
  };

  let todayStatus = 'Not clocked in';
  let todayTone = attendanceTone('absent');
  let todaySub = today ? `Shift starts at ${today.shiftStart} IST · ${today.lateGraceMinutes} min grace` : '';
  if (record) {
    todayStatus = record.isWorking ? 'Working now' : statusLabel(record.status);
    todayTone = attendanceTone(record.status);
    todaySub = record.isLate ? `Marked late by ${record.lateMinutes} minutes` : 'On time';
  }

  const requests = leaveRes.data?.requests || [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.ink }}
      contentContainerStyle={{ flexGrow: 1, backgroundColor: colors.ink }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refreshAll}
          tintColor={colors.gold}
          colors={[colors.gold]}
          progressBackgroundColor={colors.inkSoft}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <PageHeader
        eyebrow="Time & leave"
        title="Attendance"
        subtitle={
          today
            ? `${formatDateKey(today.date)} · Shift ${today.shiftStart} IST · ${today.lateGraceMinutes} min grace`
            : 'Track your shifts and leave in one place.'
        }
      />
      <View
        style={{
          flexGrow: 1,
          backgroundColor: colors.ivory,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          paddingTop: 20,
          paddingHorizontal: 18,
          paddingBottom: 36
        }}
      >
        {/* Today */}
        {todayRes.loading && !today ? (
          <LoadingView label="Checking today's shift…" />
        ) : todayRes.error && !today ? (
          <ErrorBanner message={todayRes.error} onRetry={todayRes.reload} />
        ) : today ? (
          <Card style={{ marginBottom: spacing.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <View>
                <AppText variant="caption" color={colors.goldDeep}>
                  Today
                </AppText>
                <AppText variant="h3" style={{ marginTop: 2 }}>
                  {formatDateKey(today.date)}
                </AppText>
              </View>
              <TonePill label={todayStatus} tone={todayTone} />
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: 14 }}>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontFamily: fonts.serif, fontSize: 34, lineHeight: 38, color: colors.text }}>
                  {record ? formatMinutes(record.workedMinutes) : '0h 00m'}
                </AppText>
                <AppText variant="small" color={colors.muted} style={{ marginTop: 3 }}>
                  {todaySub}
                </AppText>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
              <TimeBox label="Clock in" value={record ? formatTime(record.clockInAt) : '—'} icon="log-in-outline" />
              <TimeBox label="Clock out" value={record?.clockOutAt ? formatTime(record.clockOutAt) : '—'} icon="log-out-outline" />
            </View>

            {!record || record.isWorking ? (
              <Button
                label={record ? 'Clock out' : 'Clock in now'}
                onPress={onClock}
                variant={record ? 'primary' : 'gold'}
                icon={record ? 'log-out-outline' : 'log-in-outline'}
                loading={busy}
              />
            ) : (
              <Notice tone="success" icon="checkmark-circle-outline" message="Your shift is complete for today. See you next time." />
            )}
          </Card>
        ) : null}

        {/* Manager shortcuts */}
        {hasPerm('attendance.view_all') || hasPerm('leave.approve') ? (
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: spacing.lg }}>
            {hasPerm('attendance.view_all') ? (
              <Button
                label="Team attendance"
                onPress={() => nav.navigate('AttendanceTeam')}
                variant="ghost"
                size="sm"
                icon="people-outline"
                style={{ flex: 1 }}
              />
            ) : null}
            {hasPerm('leave.approve') ? (
              <Button
                label="Leave approvals"
                onPress={() => nav.navigate('LeaveApprovals')}
                variant="ghost"
                size="sm"
                icon="checkmark-done-outline"
                style={{ flex: 1 }}
              />
            ) : null}
          </View>
        ) : null}

        {/* Monthly summary */}
        <SectionTitle eyebrow="Your record" title="Monthly summary" />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <IconButton name="chevron-back" onPress={() => goMonth(-1)} tone="light" size={36} iconSize={18} accessibilityLabel="Previous month" />
          <AppText variant="bodySemi">{formatMonthLabel(month)}</AppText>
          <IconButton
            name="chevron-forward"
            onPress={() => goMonth(1)}
            tone="light"
            size={36}
            iconSize={18}
            accessibilityLabel="Next month"
          />
        </View>

        {summaryRes.error && !summary ? (
          <ErrorBanner message={summaryRes.error} onRetry={summaryRes.reload} />
        ) : !summary ? (
          <Card>
            <LoadingView label="Loading month…" />
          </Card>
        ) : (
          <>
            <Card style={{ marginBottom: spacing.md }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
                <MiniStat label="Present days" value={String(summary.presentDays)} />
                <MiniStat label="Late days" value={String(summary.lateDays)} />
                <MiniStat label="Hours worked" value={formatMinutes(summary.totalMinutes)} />
                <MiniStat label="Leave days" value={String(summary.leaveDays)} />
              </View>
              <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 13 }} />
              <AppText variant="small" color={colors.muted}>
                {summary.workingDaysElapsed} working day{summary.workingDaysElapsed === 1 ? '' : 's'} elapsed (Mon–Sat)
                {summary.completedDays > 0 ? ` · Average ${formatMinutes(summary.averageMinutes)} per completed day` : ''}
              </AppText>
            </Card>

            <Card padded={false} style={{ marginBottom: spacing.xl }}>
              {summary.records.length === 0 ? (
                <View style={{ padding: 18 }}>
                  <AppText variant="small" color={colors.muted} align="center">
                    No attendance recorded in {formatMonthLabel(month)} yet.
                  </AppText>
                </View>
              ) : (
                summary.records.map((r, index) => (
                  <View
                    key={r.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingVertical: 12,
                      paddingHorizontal: 15,
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: colors.line
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodySemi">{formatDateKey(r.date, { year: false })}</AppText>
                      <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                        In {formatTime(r.clockInAt)} · Out {r.clockOutAt ? formatTime(r.clockOutAt) : '—'} · {formatMinutes(r.workedMinutes)}
                      </AppText>
                    </View>
                    <TonePill label={statusLabel(r.status)} tone={attendanceTone(r.status)} />
                  </View>
                ))
              )}
            </Card>
          </>
        )}

        {/* Leave */}
        <SectionTitle eyebrow="Time off" title="My leave requests" actionLabel="Apply" onAction={() => nav.navigate('LeaveRequest')} />
        {leaveRes.error && !leaveRes.data ? (
          <ErrorBanner message={leaveRes.error} onRetry={leaveRes.reload} />
        ) : leaveRes.loading && !leaveRes.data ? (
          <Card>
            <LoadingView label="Loading leave requests…" />
          </Card>
        ) : requests.length === 0 ? (
          <Card style={{ alignItems: 'center', paddingVertical: 22 }}>
            <Ionicons name="leaf-outline" size={24} color={colors.goldDeep} style={{ marginBottom: 8 }} />
            <AppText variant="bodySemi">No leave requests yet</AppText>
            <AppText variant="small" color={colors.muted} align="center" style={{ marginTop: 4, marginBottom: 14 }}>
              Need a day off? Apply at least a day ahead so your manager can review it.
            </AppText>
            <Button label="Apply for leave" onPress={() => nav.navigate('LeaveRequest')} variant="primary" size="sm" icon="add-outline" fullWidth={false} />
          </Card>
        ) : (
          requests.map((req) => {
            const own = req.employee?.id === employee?.id || !req.employee;
            return (
              <Card key={req.id} style={{ marginBottom: spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <AppText variant="bodySemi">{leaveTypeLabel(req.leaveType)}</AppText>
                  <TonePill label={statusLabel(req.status)} tone={leaveStatusTone(req.status)} />
                </View>
                <AppText variant="small" color={colors.muted}>
                  {formatDateKey(req.startDate)} → {formatDateKey(req.endDate)} · {req.days} day{req.days === 1 ? '' : 's'}
                </AppText>
                <AppText variant="body" style={{ marginTop: 8 }}>
                  {req.reason}
                </AppText>
                {req.reviewNote ? (
                  <AppText variant="small" color={colors.muted} style={{ marginTop: 8 }}>
                    {req.reviewerName ? `${req.reviewerName}: ` : 'Reviewer note: '}
                    {req.reviewNote}
                  </AppText>
                ) : null}
                {req.status === 'pending' && own ? (
                  <Button
                    label="Cancel request"
                    onPress={() => cancelLeave(req.id, leaveTypeLabel(req.leaveType).toLowerCase())}
                    variant="ghost"
                    size="sm"
                    loading={cancellingId === req.id}
                    style={{ marginTop: 12, alignSelf: 'flex-start' }}
                    fullWidth={false}
                  />
                ) : null}
              </Card>
            );
          })
        )}
        <AppText variant="tiny" color={colors.mutedLight} align="center" style={{ marginTop: 6 }}>
          Business days and shift timings follow Indian Standard Time (IST).
        </AppText>
      </View>
    </ScrollView>
  );
}

function TimeBox({ label, value, icon }: { label: string; value: string; icon: 'log-in-outline' | 'log-out-outline' }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.paperTint, borderRadius: radii.md, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
        <Ionicons name={icon} size={13} color={colors.goldDeep} style={{ marginRight: 5 }} />
        <AppText variant="tiny" color={colors.muted} style={{ fontFamily: fonts.sansBold, letterSpacing: 0.6 }}>
          {label.toUpperCase()}
        </AppText>
      </View>
      <AppText style={{ fontFamily: fonts.serif, fontSize: 20, lineHeight: 24, color: colors.text }}>{value}</AppText>
    </View>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ width: '50%', paddingRight: 8 }}>
      <AppText style={{ fontFamily: fonts.serif, fontSize: 24, lineHeight: 28, color: colors.text }}>{value}</AppText>
      <AppText variant="tiny" color={colors.muted} style={{ marginTop: 2 }}>
        {label}
      </AppText>
    </View>
  );
}

export function LeaveRequestScreen() {
  const nav = useAppNav();
  const [leaveType, setLeaveType] = useState('casual');
  const [startDate, setStartDate] = useState(istDateStr(0));
  const [endDate, setEndDate] = useState(istDateStr(1));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const types = [
    { value: 'casual', label: 'Casual' },
    { value: 'sick', label: 'Sick' },
    { value: 'earned', label: 'Earned' },
    { value: 'unpaid', label: 'Unpaid' }
  ];

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate.trim())) {
      return setError('Enter dates as YYYY-MM-DD (for example ' + istDateStr(0) + ').');
    }
    if (endDate.trim() < startDate.trim()) return setError('End date must be on or after the start date.');
    if (startDate.trim() < istDateStr(0)) return setError('Leave can only be requested from today onwards.');
    if (reason.trim().length < 3) return setError('Add a short reason for your leave request.');
    setBusy(true);
    try {
      await leaveApi.apply({
        leaveType: leaveType as 'casual' | 'sick' | 'earned' | 'unpaid',
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        reason: reason.trim()
      });
      Alert.alert('Leave requested', 'Your manager has been notified and will review your request.', [
        { text: 'Done', onPress: () => nav.goBack() }
      ]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const days =
    /^\d{4}-\d{2}-\d{2}$/.test(startDate.trim()) && /^\d{4}-\d{2}-\d{2}$/.test(endDate.trim()) && endDate.trim() >= startDate.trim()
      ? Math.round((Date.parse(endDate.trim() + 'T00:00:00Z') - Date.parse(startDate.trim() + 'T00:00:00Z')) / 86400000) + 1
      : null;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.ivory }} contentContainerStyle={{ paddingBottom: 36 }} keyboardShouldPersistTaps="handled">
      <PageHeader
        eyebrow="Time off"
        title="Apply for leave"
        subtitle="Requests go to a manager, HR or the Owner for approval."
        onBack={() => nav.goBack()}
      />
      <View style={{ paddingHorizontal: 18, paddingTop: 18 }}>
        {error ? <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: spacing.lg }} /> : null}
        <Card>
          <AppText variant="caption" color={colors.muted} style={{ marginBottom: 8 }}>
            Leave type
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.lg }}>
            {types.map((t) => {
              const active = leaveType === t.value;
              return (
                <Pressable
                  key={t.value}
                  onPress={() => setLeaveType(t.value)}
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 9,
                    borderRadius: radii.pill,
                    backgroundColor: active ? colors.ink : colors.paperTint,
                    borderWidth: 1,
                    borderColor: active ? colors.ink : colors.line
                  }}
                >
                  <AppText variant="smallSemi" color={active ? colors.onDark : colors.textSoft}>
                    {t.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <TextFieldLight label="Start date" value={startDate} onChangeText={setStartDate} placeholder="YYYY-MM-DD" maxLength={10} />
            </View>
            <View style={{ flex: 1 }}>
              <TextFieldLight label="End date" value={endDate} onChangeText={setEndDate} placeholder="YYYY-MM-DD" maxLength={10} />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginBottom: spacing.lg }}>
            <QuickDate label="Today" onPress={() => setStartDate(istDateStr(0))} />
            <QuickDate label="Tomorrow" onPress={() => setStartDate(istDateStr(1))} />
            <QuickDate label="+1 day" onPress={() => setEndDate(addDaysSafe(startDate, 1))} />
            <QuickDate label="+2 days" onPress={() => setEndDate(addDaysSafe(startDate, 2))} />
          </View>

          <TextFieldLight
            label="Reason"
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. Family function out of town"
            multiline
            maxLength={300}
            hint="Up to 300 characters. Be specific so your manager can decide quickly."
          />

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, padding: 12, borderRadius: radii.md, backgroundColor: colors.paperTint }}>
            <AppText variant="small" color={colors.muted}>
              Duration
            </AppText>
            <AppText variant="bodySemi">{days ? `${days} day${days === 1 ? '' : 's'}` : '—'}</AppText>
          </View>
        </Card>
        <Button label="Submit leave request" onPress={submit} loading={busy} icon="paper-plane-outline" style={{ marginTop: spacing.lg }} />
        <AppText variant="tiny" color={colors.muted} align="center" style={{ marginTop: 12 }}>
          Leave can be requested from today onwards and cannot overlap pending or approved requests.
        </AppText>
      </View>
    </ScrollView>
  );
}

function addDaysSafe(startKey: string, days: number): string {
  const t = Date.parse(startKey.trim() + 'T00:00:00Z');
  if (Number.isNaN(t)) return startKey;
  return new Date(t + days * 86400000).toISOString().slice(0, 10);
}

function QuickDate({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: radii.pill,
        backgroundColor: colors.paperTint,
        opacity: pressed ? 0.7 : 1
      })}
    >
      <AppText variant="tiny" color={colors.textSoft} style={{ fontFamily: fonts.sansSemi, letterSpacing: 0.2 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

// Local wrapper to keep imports tidy for the leave form.
import { TextField as TextFieldLight } from '../../components/ui';
