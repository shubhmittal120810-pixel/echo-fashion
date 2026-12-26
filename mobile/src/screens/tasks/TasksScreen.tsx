import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Avatar,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingView,
  PageHeader,
  Segmented,
  TonePill,
  colors,
  spacing
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { tasksApi } from '../../api/api';
import type { Task } from '../../types';
import { formatDateKey } from '../../utils/format';
import { priorityTone, statusLabel, taskStatusTone, TONE_STYLES } from '../../utils/status';

type Scope = 'mine' | 'all';
type StatusFilter = 'open' | 'pending' | 'in_progress' | 'completed' | 'all';

export function TasksScreen() {
  const { hasPerm } = useAuth();
  const nav = useAppNav();
  const canViewAll = hasPerm('tasks.view_all');
  const canAssign = hasPerm('tasks.assign');
  const [scope, setScope] = useState<Scope>('mine');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  const activeScope: Scope = canViewAll ? scope : 'mine';
  const res = useResource(() => tasksApi.list({ scope: activeScope }), [activeScope]);
  const data = res.data && res.data.scope === activeScope ? res.data : null;
  const summary = data?.summary;

  const tasks = useMemo(() => {
    const all = data?.tasks || [];
    return all.filter((t) => {
      const statusOk =
        statusFilter === 'all'
          ? true
          : statusFilter === 'open'
            ? t.status === 'pending' || t.status === 'in_progress'
            : t.status === statusFilter;
      const priorityOk = priorityFilter === 'all' || t.priority === priorityFilter;
      return statusOk && priorityOk;
    });
  }, [data, statusFilter, priorityFilter]);

  const statusOptions = [
    { label: 'Open', value: 'open', count: summary ? summary.pending + summary.inProgress : 0 },
    { label: 'Pending', value: 'pending', count: summary?.pending ?? 0 },
    { label: 'In progress', value: 'in_progress', count: summary?.inProgress ?? 0 },
    { label: 'Completed', value: 'completed', count: summary?.completed ?? 0 },
    { label: 'All', value: 'all', count: summary?.total ?? 0 }
  ];

  const priorityOptions = [
    { label: 'Any priority', value: 'all' },
    { label: 'Urgent', value: 'urgent' },
    { label: 'High', value: 'high' },
    { label: 'Medium', value: 'medium' },
    { label: 'Low', value: 'low' }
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
        eyebrow="Tasks & follow-ups"
        title="Tasks"
        subtitle={summary ? `${summary.pending + summary.inProgress} open · ${summary.overdue} overdue · ${summary.completed} completed` : 'Stay on top of everything assigned to you.'}
        right={
          canAssign ? (
            <IconButton name="add" onPress={() => nav.navigate('TaskCreate')} tone="gold" size={40} iconSize={22} accessibilityLabel="Assign a task" />
          ) : undefined
        }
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
        {canViewAll ? (
          <Segmented
            options={[
              { label: 'My tasks', value: 'mine' },
              { label: 'All team tasks', value: 'all' }
            ]}
            value={activeScope}
            onChange={(v) => {
              setScope(v as Scope);
              setStatusFilter('open');
            }}
            style={{ marginBottom: spacing.md }}
          />
        ) : null}

        <Segmented
          options={statusOptions}
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as StatusFilter)}
          style={{ marginBottom: spacing.sm }}
        />
        <Segmented
          options={priorityOptions}
          value={priorityFilter}
          onChange={setPriorityFilter}
          style={{ marginBottom: spacing.lg }}
        />

        {summary && summary.overdue > 0 && (statusFilter === 'open' || statusFilter === 'all') ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.dangerBg,
              borderRadius: 14,
              paddingHorizontal: 13,
              paddingVertical: 10,
              marginBottom: spacing.md
            }}
          >
            <Ionicons name="alert-circle-outline" size={17} color={colors.danger} style={{ marginRight: 8 }} />
            <AppText variant="small" color={colors.danger} style={{ flex: 1 }}>
              {summary.overdue} task{summary.overdue === 1 ? ' is' : 's are'} past the due date. Please prioritise{' '}
              {summary.overdue === 1 ? 'it' : 'them'}.
            </AppText>
          </View>
        ) : null}

        {res.loading && !data ? (
          <Card>
            <LoadingView label="Loading tasks…" />
          </Card>
        ) : res.error && !data ? (
          <ErrorBanner message={res.error} onRetry={res.reload} />
        ) : (
          <>
            {res.error ? (
              <View style={{ marginBottom: spacing.md }}>
                <ErrorBanner message={res.error} onRetry={res.reload} />
              </View>
            ) : null}

            {tasks.length === 0 ? (
              <Card>
                <EmptyState
                  icon={statusFilter === 'completed' ? 'checkmark-done-outline' : 'clipboard-outline'}
                  title={
                    (data?.tasks.length || 0) === 0
                      ? activeScope === 'mine'
                        ? 'No tasks assigned to you'
                        : 'No tasks on the team yet'
                      : 'No tasks match these filters'
                  }
                  message={
                    (data?.tasks.length || 0) === 0
                      ? activeScope === 'mine'
                        ? canAssign
                          ? 'Assign work to yourself or a teammate to get started.'
                          : 'When a manager assigns you work it will show up here.'
                        : canAssign
                          ? 'Assign the first task to a teammate.'
                          : undefined
                      : 'Try a different status or priority.'
                  }
                  actionLabel={canAssign && (data?.tasks.length || 0) === 0 ? 'Assign a task' : undefined}
                  onAction={canAssign ? () => nav.navigate('TaskCreate') : undefined}
                />
              </Card>
            ) : (
              tasks.map((task) => <TaskCard key={task.id} task={task} onPress={() => nav.navigate('TaskDetail', { taskId: task.id })} />)
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}

function TaskCard({ task, onPress }: { task: Task; onPress: () => void }) {
  const tone = priorityTone(task.priority);
  return (
    <Card onPress={onPress} style={{ marginBottom: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            backgroundColor: TONE_STYLES[tone].bg,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 11
          }}
        >
          <Ionicons
            name={task.priority === 'urgent' ? 'flame-outline' : task.priority === 'high' ? 'flag-outline' : 'checkmark-outline'}
            size={16}
            color={TONE_STYLES[tone].fg}
          />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodySemi" style={task.status === 'completed' ? { textDecorationLine: 'line-through', color: colors.muted } : undefined}>
            {task.title}
          </AppText>
          {task.description ? (
            <AppText variant="small" color={colors.muted} numberOfLines={2} style={{ marginTop: 3 }}>
              {task.description}
            </AppText>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} style={{ marginTop: 4, marginLeft: 6 }} />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 11 }}>
        <TonePill label={statusLabel(task.status)} tone={taskStatusTone(task.status)} />
        <TonePill label={`${statusLabel(task.priority)} priority`} tone={tone} />
        {task.overdue ? <TonePill label="Overdue" tone="danger" icon="alert-circle-outline" /> : null}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 11 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Ionicons name="calendar-outline" size={13} color={task.overdue ? colors.danger : colors.muted} style={{ marginRight: 5 }} />
          <AppText variant="small" color={task.overdue ? colors.danger : colors.muted}>
            {task.dueDate ? `Due ${formatDateKey(task.dueDate)}` : 'No due date'}
          </AppText>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Avatar name={task.assignedTo.name} size={22} tone="soft" />
          <AppText variant="tiny" color={colors.muted} style={{ marginLeft: 6 }} numberOfLines={1}>
            {task.assignedTo.name.split(' ')[0]}
          </AppText>
        </View>
      </View>
    </Card>
  );
}
