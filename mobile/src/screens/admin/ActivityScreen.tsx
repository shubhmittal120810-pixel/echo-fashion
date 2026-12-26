import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import {
  AppText,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingView,
  Notice,
  PageHeader,
  SelectField,
  colors,
  spacing,
  type SelectOption
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { adminApi } from '../../api/api';
import type { ActivityItem } from '../../types';
import { formatDateLong, istDateStr } from '../../utils/format';
import { ActivityRow } from './AdminOverviewScreen';

export function ActivityScreen() {
  const nav = useAppNav();
  const { hasPerm } = useAuth();
  const canView = hasPerm('activity.view');
  const canPickEmployee = hasPerm('employees.view');
  const [employeeId, setEmployeeId] = useState('all');

  const res = useResource(
    () => (canView ? adminApi.activity({ employeeId: employeeId !== 'all' ? employeeId : undefined, limit: 100 }) : Promise.resolve({ success: true as const, activities: [] })),
    [employeeId, canView]
  );
  const empRes = useResource(
    () => (canPickEmployee ? adminApi.employees({ status: 'active' }) : Promise.resolve({ success: true as const, employees: [], summary: { total: 0, active: 0, inactive: 0, byRole: { owner: 0, manager: 0, sales: 0, inventory: 0 } } })),
    [canPickEmployee]
  );

  const options: SelectOption[] = useMemo(
    () => [
      { value: 'all', label: 'All employees', sublabel: 'Everyone’s activity' },
      ...(empRes.data?.employees || []).map((e) => ({
        value: e.id,
        label: e.name,
        sublabel: `${e.employeeId} · ${e.roleLabel}`
      }))
    ],
    [empRes.data]
  );

  const activities = res.data?.activities || [];
  const groups = useMemo(() => {
    const map = new Map<string, ActivityItem[]>();
    activities.forEach((item) => {
      const key = istDateStr(0, new Date(item.createdAt));
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    });
    return Array.from(map.entries()).map(([day, items]) => ({ day, items }));
  }, [activities]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <PageHeader
        eyebrow="Audit trail"
        title="Activity log"
        subtitle="A chronological record of actions taken across ÉCHO Employee."
        onBack={() => nav.goBack()}
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ivory }}
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={res.refresh}
            tintColor={colors.goldDeep}
            colors={[colors.goldDeep]}
            progressBackgroundColor={colors.paper}
          />
        }
      >
        {!canView ? (
          <Notice
            tone="warning"
            icon="lock-closed-outline"
            title="Restricted"
            message="Your role does not have access to the activity log. Ask the Owner if you need this report."
          />
        ) : (
          <>
            {canPickEmployee && options.length > 1 ? (
              <SelectField
                label="Filter by employee"
                value={employeeId}
                options={options}
                onChange={setEmployeeId}
                sheetTitle="Filter activity by employee"
              />
            ) : null}

            {res.loading && !res.data ? (
              <Card>
                <LoadingView label="Loading activity…" />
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

                {groups.length === 0 ? (
                  <Card>
                    <EmptyState
                      icon="pulse-outline"
                      title="No activity found"
                      message={
                        employeeId !== 'all'
                          ? 'This employee has no recorded actions yet. Try selecting All employees.'
                          : 'Actions like sign-ins, task updates, approvals, order changes and employee edits will be recorded here.'
                      }
                    />
                  </Card>
                ) : (
                  groups.map((group) => (
                    <View key={group.day} style={{ marginBottom: spacing.lg }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                        <AppText variant="caption" color={colors.goldDeep}>
                          {formatDateLong(group.day)}
                        </AppText>
                        <View style={{ flex: 1 }} />
                        <AppText variant="tiny" color={colors.mutedLight}>
                          {group.items.length} event{group.items.length === 1 ? '' : 's'}
                        </AppText>
                      </View>
                      <Card padded={false}>
                        {group.items.map((item, index) => (
                          <ActivityRow key={item.id} item={item} first={index === 0} />
                        ))}
                      </Card>
                    </View>
                  ))
                )}

                {activities.length > 0 ? (
                  <AppText variant="tiny" color={colors.mutedLight} align="center">
                    Showing the latest {activities.length} recorded event{activities.length === 1 ? '' : 's'}.
                  </AppText>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
