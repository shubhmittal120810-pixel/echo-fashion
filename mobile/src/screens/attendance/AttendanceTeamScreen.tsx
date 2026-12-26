import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Avatar,
  Card,
  ErrorBanner,
  IconButton,
  LoadingView,
  PageHeader,
  Sheet,
  StatCard,
  TonePill,
  colors,
  fonts,
  spacing
} from '../../components/ui';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { attendanceApi } from '../../api/api';
import type { AttendanceSummaryResponse, Employee, TeamAttendanceRow } from '../../types';
import {
  addDaysKey,
  addMonthsKey,
  formatDateKey,
  formatMinutes,
  formatMonthLabel,
  formatTime,
  istDateStr,
  istMonthStr
} from '../../utils/format';
import { attendanceTone, statusLabel } from '../../utils/status';

export function AttendanceTeamScreen() {
  const nav = useAppNav();
  const today = istDateStr();
  const [date, setDate] = useState(today);
  const [selected, setSelected] = useState<TeamAttendanceRow | null>(null);
  const res = useResource(() => attendanceApi.team(date), [date]);
  const data = res.data && res.data.date === date ? res.data : null;

  const go = (delta: number) => {
    const next = addDaysKey(date, delta);
    if (next > today) return;
    setDate(next);
  };

  const summary = data?.summary;

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ink }}
        contentContainerStyle={{ flexGrow: 1, backgroundColor: colors.ink }}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={res.refresh}
            tintColor={colors.gold}
            colors={[colors.gold]}
            progressBackgroundColor={colors.inkSoft}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <PageHeader
          eyebrow="Team attendance"
          title="Who's in today"
          subtitle={data ? `Shift starts at ${data.shiftStart} IST · Tap a teammate for their monthly record.` : 'Tap a teammate for their monthly record.'}
          onBack={() => nav.goBack()}
        />
        <View
          style={{
            flexGrow: 1,
            backgroundColor: colors.ivory,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            paddingTop: 18,
            paddingHorizontal: 18,
            paddingBottom: 36
          }}
        >
          {/* Date switcher */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: colors.paper,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.line,
              paddingHorizontal: 10,
              paddingVertical: 8,
              marginBottom: spacing.lg
            }}
          >
            <IconButton name="chevron-back" onPress={() => go(-1)} tone="soft" size={36} iconSize={18} accessibilityLabel="Previous day" />
            <Pressable onPress={() => setDate(today)} hitSlop={8} style={{ alignItems: 'center', flex: 1 }}>
              <AppText variant="bodySemi">{date === today ? `Today · ${formatDateKey(date)}` : formatDateKey(date)}</AppText>
              <AppText variant="tiny" color={colors.muted} style={{ marginTop: 1 }}>
                {date === today ? 'Tap to stay on today' : 'Tap to return to today'}
              </AppText>
            </Pressable>
            <IconButton
              name="chevron-forward"
              onPress={() => go(1)}
              tone="soft"
              size={36}
              iconSize={18}
              accessibilityLabel="Next day"
              style={date >= today ? { opacity: 0.35 } : undefined}
            />
          </View>

          {res.loading && !data ? (
            <Card>
              <LoadingView label="Loading team attendance…" />
            </Card>
          ) : res.error && !data ? (
            <ErrorBanner message={res.error} onRetry={res.reload} />
          ) : data && summary ? (
            <>
              {res.error ? (
                <View style={{ marginBottom: spacing.md }}>
                  <ErrorBanner message={res.error} onRetry={res.reload} />
                </View>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                <StatCard label="Present" value={summary.present} hint={`of ${summary.totalEmployees} active`} icon="people-outline" tone="success" />
                <StatCard label="Working now" value={summary.working} hint="Currently on the clock" icon="time-outline" tone="info" />
              </View>
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: spacing.lg }}>
                <StatCard label="Late" value={summary.late} hint="Clocked in after grace" icon="alert-circle-outline" tone="warning" />
                <StatCard label="On leave" value={summary.onLeave} hint={`${summary.absent} absent`} icon="leaf-outline" tone="purple" />
              </View>

              <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 8 }}>
                Team · {data.employees.length}
              </AppText>
              {data.employees.length === 0 ? (
                <Card>
                  <AppText variant="small" color={colors.muted} align="center">
                    No active employees to show.
                  </AppText>
                </Card>
              ) : (
                <Card padded={false} style={{ marginBottom: spacing.lg }}>
                  {data.employees.map((row, index) => {
                    const att = row.attendance;
                    let detail = 'No attendance recorded';
                    if (att) {
                      detail = `In ${formatTime(att.clockInAt)} · Out ${att.clockOutAt ? formatTime(att.clockOutAt) : '—'} · ${formatMinutes(att.workedMinutes)}`;
                    } else if (row.onLeave) {
                      detail = 'Approved leave';
                    }
                    return (
                      <Pressable
                        key={row.employee.id}
                        onPress={() => setSelected(row)}
                        style={({ pressed }) => [
                          {
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingVertical: 12,
                            paddingHorizontal: 14,
                            borderTopWidth: index === 0 ? 0 : 1,
                            borderTopColor: colors.line
                          },
                          pressed ? { backgroundColor: colors.paperTint } : null
                        ]}
                      >
                        <Avatar name={row.employee.name} size={40} tone="soft" />
                        <View style={{ flex: 1, marginLeft: 10, paddingRight: 8 }}>
                          <AppText variant="bodySemi" numberOfLines={1}>
                            {row.employee.name}
                          </AppText>
                          <AppText variant="tiny" color={colors.muted} numberOfLines={1} style={{ marginTop: 1 }}>
                            {row.employee.roleLabel}
                          </AppText>
                          <AppText variant="small" color={colors.muted} numberOfLines={1} style={{ marginTop: 3 }}>
                            {detail}
                          </AppText>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <TonePill label={statusLabel(row.status)} tone={attendanceTone(row.status)} />
                          <Ionicons name="chevron-forward" size={15} color={colors.mutedLight} style={{ marginTop: 8 }} />
                        </View>
                      </Pressable>
                    );
                  })}
                </Card>
              )}
              <AppText variant="tiny" color={colors.mutedLight} align="center">
                Attendance follows Indian Standard Time (IST). Absent = no clock-in and no approved leave.
              </AppText>
            </>
          ) : null}
        </View>
      </ScrollView>

      {selected ? (
        <EmployeeMonthSheet
          key={`${selected.employee.id}-${date}`}
          row={selected}
          initialMonth={date.slice(0, 7)}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}

function EmployeeMonthSheet({
  row,
  initialMonth,
  onClose
}: {
  row: TeamAttendanceRow;
  initialMonth: string;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const currentMonth = istMonthStr();
  const res = useResource(() => attendanceApi.employeeRecords(row.employee.id, month), [row.employee.id, month]);
  const data: (AttendanceSummaryResponse & { employee: Employee }) | null = res.data && res.data.month === month ? res.data : null;

  const goMonth = (delta: number) => {
    const next = addMonthsKey(month, delta);
    if (next > currentMonth) return;
    setMonth(next);
  };

  return (
    <Sheet
      visible
      title={row.employee.name}
      subtitle={`${row.employee.employeeId} · ${row.employee.roleLabel}`}
      onClose={onClose}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md }}>
        <IconButton name="chevron-back" onPress={() => goMonth(-1)} tone="soft" size={34} iconSize={17} accessibilityLabel="Previous month" />
        <AppText variant="bodySemi">{formatMonthLabel(month)}</AppText>
        <IconButton
          name="chevron-forward"
          onPress={() => goMonth(1)}
          tone="soft"
          size={34}
          iconSize={17}
          accessibilityLabel="Next month"
          style={month >= currentMonth ? { opacity: 0.35 } : undefined}
        />
      </View>

      {res.error && !data ? (
        <ErrorBanner message={res.error} onRetry={res.reload} />
      ) : !data ? (
        <LoadingView label="Loading monthly record…" />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, marginBottom: spacing.md }}>
            <SheetStat label="Present" value={String(data.presentDays)} />
            <SheetStat label="Late" value={String(data.lateDays)} />
            <SheetStat label="Hours" value={formatMinutes(data.totalMinutes)} />
            <SheetStat label="Leave" value={`${data.leaveDays} day${data.leaveDays === 1 ? '' : 's'}`} />
          </View>
          {data.records.length === 0 ? (
            <AppText variant="small" color={colors.muted} align="center" style={{ paddingVertical: 14 }}>
              No attendance recorded in {formatMonthLabel(month)}.
            </AppText>
          ) : (
            data.records
              .slice()
              .reverse()
              .map((r, index) => (
                <View
                  key={r.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingVertical: 10,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: colors.line
                  }}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <AppText variant="bodySemi">{formatDateKey(r.date, { year: false })}</AppText>
                    <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                      In {formatTime(r.clockInAt)} · Out {r.clockOutAt ? formatTime(r.clockOutAt) : '—'} · {formatMinutes(r.workedMinutes)}
                    </AppText>
                  </View>
                  <TonePill label={statusLabel(r.status)} tone={attendanceTone(r.status)} />
                </View>
              ))
          )}
        </>
      )}
    </Sheet>
  );
}

function SheetStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ width: '50%' }}>
      <AppText style={{ fontFamily: fonts.serif, fontSize: 22, lineHeight: 26, color: colors.text }}>{value}</AppText>
      <AppText variant="tiny" color={colors.muted} style={{ marginTop: 2 }}>
        {label}
      </AppText>
    </View>
  );
}
