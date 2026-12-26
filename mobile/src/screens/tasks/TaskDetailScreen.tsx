import React, { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppText,
  Button,
  Card,
  Divider,
  ErrorBanner,
  InfoRow,
  LoadingView,
  Notice,
  PageHeader,
  SectionTitle,
  TonePill,
  colors,
  spacing
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useResource } from '../../hooks/useResource';
import { errorMessage, tasksApi } from '../../api/api';
import type { AppStackParamList } from '../../navigation/types';
import type { TaskStatus } from '../../types';
import { formatDateKey, formatDateTime, formatRelative } from '../../utils/format';
import { priorityTone, statusLabel, taskStatusTone } from '../../utils/status';

type Props = NativeStackScreenProps<AppStackParamList, 'TaskDetail'>;

export function TaskDetailScreen({ navigation, route }: Props) {
  const { taskId } = route.params;
  const { employee, hasPerm } = useAuth();
  const res = useResource(() => tasksApi.detail(taskId), [taskId]);
  const [busy, setBusy] = useState<TaskStatus | null>(null);

  const task = res.data?.task || null;
  const isAssignee = Boolean(task && employee && task.assignedTo.id === employee.id);
  const canManage = hasPerm('tasks.cancel') || hasPerm('tasks.view_all');
  const canUpdate = Boolean(task && (isAssignee || canManage));
  const canCancel = hasPerm('tasks.cancel');

  const changeStatus = async (next: TaskStatus) => {
    if (!task || busy) return;
    setBusy(next);
    try {
      const result = await tasksApi.setStatus(task.id, next);
      res.mutate((prev) => (prev ? { ...prev, task: result.task } : prev));
      if (result.changed !== false) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        Alert.alert('Task updated', `“${result.task.title}” is now ${statusLabel(result.task.status).toLowerCase()}.`);
      }
    } catch (err) {
      Alert.alert('Task', errorMessage(err));
      await res.reload();
    } finally {
      setBusy(null);
    }
  };

  const confirmCancel = () => {
    if (!task) return;
    Alert.alert('Cancel this task?', `“${task.title}” will be cancelled and the assignee will be notified. This cannot be undone.`, [
      { text: 'Keep task', style: 'cancel' },
      { text: 'Cancel task', style: 'destructive', onPress: () => void changeStatus('cancelled') }
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow="Task detail"
        title="Assignment"
        subtitle={task ? `Assigned by ${task.assignedBy.name}` : 'View details and update progress.'}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={res.refresh}
            tintColor={colors.goldDeep}
            colors={[colors.goldDeep]}
            progressBackgroundColor={colors.paper}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {res.loading && !task ? (
          <Card>
            <LoadingView label="Loading task…" />
          </Card>
        ) : res.error && !task ? (
          <ErrorBanner message={res.error} onRetry={res.reload} />
        ) : task ? (
          <>
            {res.error ? (
              <View style={{ marginBottom: spacing.md }}>
                <ErrorBanner message={res.error} onRetry={res.reload} />
              </View>
            ) : null}

            {task.status === 'completed' ? (
              <Notice
                tone="success"
                icon="checkmark-done-circle-outline"
                title="Completed"
                message={task.completedAt ? `Marked done ${formatDateTime(task.completedAt)}.` : 'This task is complete.'}
                style={{ marginBottom: spacing.md }}
              />
            ) : task.status === 'cancelled' ? (
              <Notice tone="neutral" icon="close-circle-outline" title="Cancelled" message="This task was cancelled and can no longer be updated." style={{ marginBottom: spacing.md }} />
            ) : task.overdue ? (
              <Notice
                tone="danger"
                icon="alert-circle-outline"
                title="Overdue"
                message={`This task was due ${formatDateKey(task.dueDate)}. Please complete it or update your manager.`}
                style={{ marginBottom: spacing.md }}
              />
            ) : null}

            <Card style={{ marginBottom: spacing.lg }}>
              <AppText variant="h2">{task.title}</AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                <TonePill label={statusLabel(task.status)} tone={taskStatusTone(task.status)} />
                <TonePill label={`${statusLabel(task.priority)} priority`} tone={priorityTone(task.priority)} />
                {task.overdue ? <TonePill label="Overdue" tone="danger" icon="alert-circle-outline" /> : null}
              </View>
              <Divider />
              <AppText variant="caption" color={colors.muted} style={{ marginBottom: 6 }}>
                Description
              </AppText>
              <AppText variant="body" color={task.description ? colors.text : colors.muted}>
                {task.description || 'No description was added for this task.'}
              </AppText>
            </Card>

            <SectionTitle eyebrow="Accountability" title="Details" />
            <Card style={{ marginBottom: spacing.lg }}>
              <InfoRow icon="person-outline" label="Assigned to" value={`${task.assignedTo.name}${isAssignee ? ' (You)' : ''}`} />
              <InfoRow icon="person-add-outline" label="Assigned by" value={task.assignedBy.name} />
              <InfoRow
                icon="calendar-outline"
                label="Due date"
                value={task.dueDate ? formatDateKey(task.dueDate) : 'No due date'}
                valueColor={task.overdue ? colors.danger : undefined}
              />
              <InfoRow icon="time-outline" label="Created" value={formatDateTime(task.createdAt)} />
              {task.completedAt ? <InfoRow icon="checkmark-circle-outline" label="Completed" value={formatDateTime(task.completedAt)} /> : null}
              <InfoRow icon="pulse-outline" label="Last update" value={formatRelative(task.updatedAt)} />
            </Card>

            {task.status !== 'cancelled' ? (
              <>
                <SectionTitle eyebrow="Progress" title="Update status" />
                {!canUpdate ? (
                  <Notice
                    tone="info"
                    icon="information-circle-outline"
                    message="Only the assignee, a manager or the Owner can update this task."
                  />
                ) : (
                  <Card>
                    {task.status === 'pending' ? (
                      <>
                        <Button
                          label="Start working on this task"
                          onPress={() => changeStatus('in_progress')}
                          icon="play-circle-outline"
                          loading={busy === 'in_progress'}
                          disabled={busy !== null && busy !== 'in_progress'}
                        />
                        <AppText variant="tiny" color={colors.muted} align="center" style={{ marginTop: 8 }}>
                          Mark it in progress so your manager knows it has been picked up.
                        </AppText>
                      </>
                    ) : null}

                    {task.status === 'in_progress' ? (
                      <>
                        <Button
                          label="Mark as completed"
                          onPress={() => changeStatus('completed')}
                          variant="success"
                          icon="checkmark-done-outline"
                          loading={busy === 'completed'}
                          disabled={busy !== null && busy !== 'completed'}
                        />
                        <Button
                          label="Move back to pending"
                          onPress={() => changeStatus('pending')}
                          variant="ghost"
                          size="sm"
                          icon="arrow-undo-outline"
                          loading={busy === 'pending'}
                          disabled={busy !== null && busy !== 'pending'}
                          style={{ marginTop: 10 }}
                        />
                      </>
                    ) : null}

                    {task.status === 'completed' ? (
                      <>
                        <Notice tone="success" icon="checkmark-circle-outline" message="Nice work — this task is done." style={{ marginBottom: 12 }} />
                        <Button
                          label="Reopen task"
                          onPress={() => changeStatus('in_progress')}
                          variant="ghost"
                          icon="refresh-outline"
                          loading={busy === 'in_progress'}
                          disabled={busy !== null && busy !== 'in_progress'}
                        />
                      </>
                    ) : null}

                    {canCancel ? (
                      <Button
                        label="Cancel task"
                        onPress={confirmCancel}
                        variant="ghost"
                        size="sm"
                        icon="close-circle-outline"
                        loading={busy === 'cancelled'}
                        disabled={busy !== null && busy !== 'cancelled'}
                        style={{ marginTop: 10 }}
                      />
                    ) : null}
                  </Card>
                )}
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
