import React, { useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import {
  AppText,
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingView,
  Notice,
  PageHeader,
  Segmented,
  Sheet,
  TextField,
  TonePill,
  colors,
  spacing
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { errorMessage, leaveApi } from '../../api/api';
import type { LeaveRequest, LeaveStatus } from '../../types';
import { formatDateKey, formatDateTime, formatRelative } from '../../utils/format';
import { leaveStatusTone, leaveTypeLabel, statusLabel } from '../../utils/status';

type Filter = 'all' | LeaveStatus;

export function LeaveApprovalsScreen() {
  const nav = useAppNav();
  const { employee } = useAuth();
  const res = useResource(() => leaveApi.team('all'), []);
  const [filter, setFilter] = useState<Filter>('pending');
  const [review, setReview] = useState<{ request: LeaveRequest; decision: 'approved' | 'rejected' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const summary = res.data?.summary;
  const all = res.data?.requests || [];
  const filtered = useMemo(() => (filter === 'all' ? all : all.filter((r) => r.status === filter)), [all, filter]);

  const openReview = (request: LeaveRequest, decision: 'approved' | 'rejected') => {
    setNote('');
    setSheetError(null);
    setReview({ request, decision });
  };

  const submitDecision = async () => {
    if (!review || busy) return;
    setBusy(true);
    setSheetError(null);
    try {
      const resDecide = await leaveApi.decide(review.request.id, review.decision, note.trim() || undefined);
      const employeeName = review.request.employee?.name || 'Employee';
      setReview(null);
      Alert.alert(
        review.decision === 'approved' ? 'Leave approved' : 'Leave rejected',
        `${employeeName} has been notified. ${resDecide.request.days} day${resDecide.request.days === 1 ? '' : 's'} · ${leaveTypeLabel(resDecide.request.leaveType)}.`
      );
      await res.reload();
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const options = [
    { label: 'Pending', value: 'pending', count: summary?.pending ?? 0 },
    { label: 'Approved', value: 'approved', count: summary?.approved ?? 0 },
    { label: 'Rejected', value: 'rejected', count: summary?.rejected ?? 0 },
    { label: 'Cancelled', value: 'cancelled', count: summary?.cancelled ?? 0 },
    { label: 'All', value: 'all', count: summary?.total ?? 0 }
  ];

  return (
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
        eyebrow="Team leave"
        title="Leave approvals"
        subtitle="Review requests from the team. You cannot approve your own leave — another manager or the Owner will."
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
        <Segmented
          options={options}
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
          style={{ marginBottom: spacing.lg }}
        />

        {res.loading && !res.data ? (
          <Card>
            <LoadingView label="Loading leave requests…" />
          </Card>
        ) : res.error && !res.data ? (
          <ErrorBanner message={res.error} onRetry={res.reload} />
        ) : (
          <>
            {res.error ? (
              <View style={{ marginBottom: spacing.md }}>
                <ErrorBanner message={res.error} onRetry={res.reload} />
              </View>
            ) : null}

            {filter === 'pending' && filtered.length > 0 ? (
              <Notice
                tone="warning"
                icon="hourglass-outline"
                message={`${filtered.length} request${filtered.length === 1 ? '' : 's'} waiting for a decision.`}
                style={{ marginBottom: spacing.md }}
              />
            ) : null}

            {filtered.length === 0 ? (
              <Card>
                <EmptyState
                  icon="leaf-outline"
                  title={filter === 'pending' ? 'No pending requests' : 'Nothing here yet'}
                  message={
                    filter === 'pending'
                      ? 'Every leave request has been reviewed. New requests will appear here.'
                      : 'No leave requests match this filter.'
                  }
                />
              </Card>
            ) : (
              filtered.map((req) => {
                const emp = req.employee;
                const own = Boolean(emp && emp.id === employee?.id);
                const canDecide = req.status === 'pending' && !own;
                return (
                  <Card key={req.id} style={{ marginBottom: spacing.md }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                      <Avatar name={emp?.name || 'Employee'} size={40} tone="soft" />
                      <View style={{ flex: 1, marginLeft: 10, paddingRight: 8 }}>
                        <AppText variant="bodySemi" numberOfLines={1}>
                          {emp?.name || 'Employee'}
                          {own ? ' (You)' : ''}
                        </AppText>
                        <AppText variant="small" color={colors.muted} numberOfLines={1}>
                          {emp ? `${emp.employeeId} · ${emp.roleLabel}` : 'ÉCHO staff'}
                        </AppText>
                      </View>
                      <TonePill label={statusLabel(req.status)} tone={leaveStatusTone(req.status)} />
                    </View>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                      <TonePill label={leaveTypeLabel(req.leaveType)} tone="gold" icon="leaf-outline" />
                      <TonePill
                        label={`${formatDateKey(req.startDate, { weekday: false })} → ${formatDateKey(req.endDate, { weekday: false })} · ${req.days}d`}
                        tone="neutral"
                      />
                    </View>

                    <AppText variant="body">{req.reason}</AppText>

                    <AppText variant="tiny" color={colors.mutedLight} style={{ marginTop: 10 }}>
                      Applied {formatRelative(req.createdAt)}
                      {req.reviewedAt
                        ? ` · Reviewed ${formatDateTime(req.reviewedAt)}${req.reviewerName ? ` by ${req.reviewerName}` : ''}`
                        : ''}
                    </AppText>
                    {req.reviewNote ? (
                      <View style={{ marginTop: 8, backgroundColor: colors.paperTint, borderRadius: 10, padding: 10 }}>
                        <AppText variant="small" color={colors.textSoft}>
                          {req.reviewerName ? `${req.reviewerName}: ` : 'Reviewer note: '}
                          {req.reviewNote}
                        </AppText>
                      </View>
                    ) : null}

                    {canDecide ? (
                      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                        <Button
                          label="Reject"
                          onPress={() => openReview(req, 'rejected')}
                          variant="ghost"
                          size="sm"
                          icon="close-circle-outline"
                          style={{ flex: 1 }}
                        />
                        <Button
                          label="Approve"
                          onPress={() => openReview(req, 'approved')}
                          variant="success"
                          size="sm"
                          icon="checkmark-circle-outline"
                          style={{ flex: 1 }}
                        />
                      </View>
                    ) : req.status === 'pending' && own ? (
                      <AppText variant="tiny" color={colors.muted} style={{ marginTop: 12 }}>
                        Your own request — another manager or the Owner must review it.
                      </AppText>
                    ) : null}
                  </Card>
                );
              })
            )}
          </>
        )}
      </View>

      <Sheet
        visible={review !== null}
        title={review?.decision === 'approved' ? 'Approve leave request' : 'Reject leave request'}
        subtitle={
          review
            ? `${review.request.employee?.name || 'Employee'} · ${leaveTypeLabel(review.request.leaveType)} · ${review.request.days} day${review.request.days === 1 ? '' : 's'}`
            : undefined
        }
        onClose={() => {
          if (!busy) setReview(null);
        }}
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              label="Cancel"
              onPress={() => setReview(null)}
              variant="ghost"
              disabled={busy}
              style={{ flex: 1 }}
            />
            <Button
              label={review?.decision === 'approved' ? 'Confirm approval' : 'Confirm rejection'}
              onPress={submitDecision}
              variant={review?.decision === 'approved' ? 'success' : 'danger'}
              loading={busy}
              style={{ flex: 1.3 }}
            />
          </View>
        }
      >
        {review ? (
          <View>
            <View style={{ backgroundColor: colors.paperTint, borderRadius: 14, padding: 12, marginBottom: spacing.md }}>
              <AppText variant="smallSemi">
                {formatDateKey(review.request.startDate)} → {formatDateKey(review.request.endDate)}
              </AppText>
              <AppText variant="small" color={colors.muted} style={{ marginTop: 4 }}>
                {review.request.reason}
              </AppText>
            </View>
            {sheetError ? (
              <Notice tone="danger" icon="alert-circle-outline" message={sheetError} style={{ marginBottom: spacing.md }} />
            ) : null}
            <TextField
              label="Note for the employee (optional)"
              value={note}
              onChangeText={setNote}
              placeholder={review.decision === 'approved' ? 'e.g. Approved — please hand over urgent orders.' : 'e.g. Peak season — please pick another week.'}
              multiline
              maxLength={300}
            />
            <AppText variant="tiny" color={colors.muted}>
              The employee is notified in the app as soon as you decide.
            </AppText>
          </View>
        ) : null}
      </Sheet>
    </ScrollView>
  );
}
