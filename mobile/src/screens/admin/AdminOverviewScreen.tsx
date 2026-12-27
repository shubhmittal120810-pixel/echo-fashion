import React from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Body,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingView,
  Notice,
  PageHeader,
  SectionTitle,
  StatCard,
  TonePill,
  colors,
  fonts,
  radii,
  spacing,
  type IoniconName
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { adminApi } from '../../api/api';
import type { ActivityItem } from '../../types';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDateTime,
  formatRelative,
  humanizeAction,
  titleCase
} from '../../utils/format';
import { orderStatusTone, statusLabel, type Tone } from '../../utils/status';
import type { Announcement } from '../../types';

function announcementTone(priority: Announcement['priority']): Tone {
  if (priority === 'urgent') return 'danger';
  if (priority === 'important') return 'gold';
  return 'neutral';
}

export function summarizeDetails(details: Record<string, unknown> | null | undefined): string {
  if (!details) return '';
  return Object.entries(details)
    .filter(([, value]) => value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0))
    .slice(0, 3)
    .map(([key, value]) => {
      const text = Array.isArray(value)
        ? value.join(', ')
        : typeof value === 'object' && value !== null
          ? JSON.stringify(value)
          : String(value);
      return `${titleCase(key)}: ${text.length > 48 ? `${text.slice(0, 45)}…` : text}`;
    })
    .join(' · ');
}

export function AdminOverviewScreen() {
  const nav = useAppNav();
  const { hasPerm } = useAuth();
  const res = useResource(() => adminApi.overview(), []);
  const catalogRes = useResource(() => adminApi.roleCatalog(), []);
  const data = res.data;
  const ov = data?.overview || null;
  const roleGroups = ov?.employees.roleGroups || [];
  const staffedRoles = ov
    ? (catalogRes.data?.roles || []).filter((role) => (ov.employees.byRole[role.key] ?? 0) > 0)
    : [];

  const tiles: { icon: IoniconName; label: string; sub?: string; onPress: () => void; bg: string; fg: string }[] = [];
  if (hasPerm('employees.view')) {
    tiles.push({
      icon: 'people-circle-outline',
      label: 'Employees',
      sub: ov ? `${ov.employees.active} active of ${ov.employees.total}` : undefined,
      onPress: () => nav.navigate('Employees'),
      bg: colors.infoBg,
      fg: colors.info
    });
  }
  if (hasPerm('employees.manage')) {
    tiles.push({
      icon: 'key-outline',
      label: 'Password resets',
      sub: ov ? `${ov.passwordResets.pending} open` : undefined,
      onPress: () => nav.navigate('PasswordResets'),
      bg: '#F3EADB',
      fg: colors.goldDeep
    });
  }
  if (hasPerm('leave.approve')) {
    tiles.push({
      icon: 'checkmark-done-outline',
      label: 'Leave approvals',
      sub: ov ? `${ov.leaves.pending} pending` : undefined,
      onPress: () => nav.navigate('LeaveApprovals'),
      bg: colors.warningBg,
      fg: colors.warning
    });
  }
  if (hasPerm('attendance.view_all')) {
    tiles.push({
      icon: 'people-outline',
      label: 'Team attendance',
      sub: 'Daily roster',
      onPress: () => nav.navigate('AttendanceTeam'),
      bg: colors.infoBg,
      fg: colors.info
    });
  }
  if (hasPerm('inventory.approve')) {
    tiles.push({
      icon: 'file-tray-full-outline',
      label: 'Stock & damage',
      sub: ov ? `${ov.inventory.pendingStockRequests + ov.inventory.pendingDamageReports} pending` : undefined,
      onPress: () => nav.navigate('InventoryRequests'),
      bg: colors.purpleBg,
      fg: colors.purple
    });
  }
  if (hasPerm('inventory.view')) {
    tiles.push({
      icon: 'cube-outline',
      label: 'Inventory',
      sub: ov ? `${ov.inventory.totalProducts} products` : undefined,
      onPress: () => {
        if (hasPerm('orders.view')) nav.navigate('InventoryHub');
        else nav.navigate('Tabs', { screen: 'Inventory' });
      },
      bg: '#F3EADB',
      fg: colors.goldDeep
    });
  }
  if (hasPerm('activity.view')) {
    tiles.push({
      icon: 'pulse-outline',
      label: 'Activity log',
      sub: 'Audit trail',
      onPress: () => nav.navigate('Activity'),
      bg: colors.purpleBg,
      fg: colors.purple
    });
  }
  tiles.push({
    icon: 'megaphone-outline',
    label: hasPerm('announcements.publish') ? 'Announcements' : 'Announcement board',
    sub: ov ? `${ov.announcements.length} live` : undefined,
    onPress: () => nav.navigate('Announcements'),
    bg: colors.dangerBg,
    fg: colors.danger
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <PageHeader
        eyebrow="Oversight"
        title="Admin overview"
        subtitle={data ? `Snapshot for ${data.today} · updated ${formatDateTime(data.generatedAt)} IST` : 'Company-wide operations at a glance.'}
        onBack={() => nav.goBack()}
        right={<IconButton name="refresh-outline" onPress={() => void res.refresh()} tone="ghostLight" size={40} accessibilityLabel="Refresh overview" />}
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ivory }}
        contentContainerStyle={{ paddingBottom: 40 }}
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
        <Body>
          {res.loading && !ov ? (
            <Card>
              <LoadingView label="Compiling the overview…" />
            </Card>
          ) : res.error && !ov ? (
            <ErrorBanner message={res.error} onRetry={res.reload} />
          ) : ov ? (
            <>
              {res.error ? (
                <View style={{ marginBottom: spacing.md }}>
                  <ErrorBanner message={res.error} onRetry={res.reload} />
                </View>
              ) : null}

              {/* Quick actions */}
              <SectionTitle eyebrow="Jump to" title="Administration" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: spacing.xl }}>
                {tiles.map((tile) => (
                  <Pressable
                    key={tile.label}
                    onPress={tile.onPress}
                    accessibilityRole="button"
                    accessibilityLabel={tile.label}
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
                        backgroundColor: tile.bg,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: 10
                      }}
                    >
                      <Ionicons name={tile.icon} size={17} color={tile.fg} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText variant="smallSemi" numberOfLines={1}>
                        {tile.label}
                      </AppText>
                      {tile.sub ? (
                        <AppText variant="tiny" color={colors.muted} numberOfLines={1} style={{ marginTop: 1 }}>
                          {tile.sub}
                        </AppText>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </View>

              {/* Today */}
              <SectionTitle eyebrow={`Today · ${data?.today || ''}`} title="Attendance today" />
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                <StatCard label="Clocked in" value={ov.attendanceToday.present} hint={`${ov.attendanceToday.late} late arrivals`} icon="log-in-outline" tone="success" />
                <StatCard label="On leave" value={ov.attendanceToday.onLeave} hint="Approved leave" icon="leaf-outline" tone="purple" />
              </View>
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: spacing.xl }}>
                <StatCard label="Not clocked in" value={ov.attendanceToday.absent} hint="No attendance yet" icon="alert-circle-outline" tone="warning" />
                <StatCard
                  label="Active staff"
                  value={ov.employees.active}
                  hint={`${ov.employees.inactive} deactivated`}
                  icon="people-outline"
                  tone="info"
                />
              </View>

              {/* Team composition */}
              <SectionTitle eyebrow="People" title="Team by department" />
              <Card style={{ marginBottom: spacing.xl }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {roleGroups.map((group) => (
                    <View key={group.key} style={{ width: '50%', paddingRight: 10, marginBottom: 16 }}>
                      <AppText style={{ fontFamily: fonts.serif, fontSize: 24, lineHeight: 28, color: colors.text }}>
                        {group.count}
                      </AppText>
                      <AppText variant="tiny" color={colors.muted} style={{ marginTop: 2 }}>
                        {group.label}
                      </AppText>
                    </View>
                  ))}
                </View>
                {staffedRoles.length > 0 ? (
                  <>
                    <View style={{ height: 1, backgroundColor: colors.line, marginBottom: 12 }} />
                    <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 8 }}>
                      By role
                    </AppText>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {staffedRoles.map((role) => (
                        <TonePill
                          key={role.key}
                          label={`${role.label} · ${ov.employees.byRole[role.key] ?? 0}`}
                          tone="neutral"
                        />
                      ))}
                    </View>
                  </>
                ) : null}
              </Card>

              {/* Orders */}
              {hasPerm('orders.view') ? (
                <>
                  <SectionTitle eyebrow="Revenue & fulfilment" title="Orders" />
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                    <StatCard label="Open orders" value={ov.orders.openOrders} hint={`${ov.orders.pendingOrders} awaiting confirmation`} icon="receipt-outline" tone="warning" />
                    <StatCard label="Delivered" value={ov.orders.deliveredOrders} hint="Completed orders" icon="checkmark-done-outline" tone="success" />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                    <StatCard
                      label="Open value"
                      value={formatCompactCurrency(ov.orders.openValue)}
                      hint="In progress pipeline"
                      icon="trending-up-outline"
                      tone="info"
                    />
                    <StatCard
                      label="Delivered value"
                      value={formatCompactCurrency(ov.orders.deliveredValue)}
                      hint="Completed revenue"
                      icon="cash-outline"
                      tone="gold"
                    />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: spacing.md }}>
                    <StatCard
                      label="Today"
                      value={ov.orders.todayOrders}
                      hint={formatCurrency(ov.orders.todayValue)}
                      icon="today-outline"
                      tone="purple"
                    />
                    <StatCard
                      label="Last 30 days"
                      value={ov.orders.last30Orders}
                      hint={formatCurrency(ov.orders.last30Value)}
                      icon="calendar-outline"
                      tone="success"
                    />
                  </View>
                  {ov.orders.byStatus.length > 0 ? (
                    <Card style={{ marginBottom: spacing.xl }}>
                      <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 8 }}>
                        By status
                      </AppText>
                      {ov.orders.byStatus.map((row) => (
                        <View
                          key={row.status}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingVertical: 7,
                            borderTopWidth: row.status === ov.orders.byStatus[0].status ? 0 : 1,
                            borderTopColor: colors.line
                          }}
                        >
                          <TonePill label={statusLabel(row.status)} tone={orderStatusTone(row.status)} />
                          <View style={{ flex: 1 }} />
                          <AppText variant="smallSemi">{row.count}</AppText>
                          <AppText variant="small" color={colors.muted} style={{ width: 96, textAlign: 'right' }}>
                            {formatCurrency(row.value)}
                          </AppText>
                        </View>
                      ))}
                    </Card>
                  ) : (
                    <View style={{ height: spacing.lg }} />
                  )}
                </>
              ) : null}

              {/* Inventory */}
              {hasPerm('inventory.view') ? (
                <>
                  <SectionTitle eyebrow="Stock health" title="Inventory" />
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                    <StatCard label="Products" value={ov.inventory.totalProducts} hint={`${ov.inventory.totalUnits} units in stock`} icon="cube-outline" tone="gold" />
                    <StatCard
                      label="Out of stock"
                      value={ov.inventory.outOfStockProducts}
                      hint={`${ov.inventory.lowStockProducts} low stock`}
                      icon="warning-outline"
                      tone={ov.inventory.outOfStockProducts > 0 ? 'danger' : 'warning'}
                    />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: spacing.xl }}>
                    <StatCard
                      label="Stock requests"
                      value={ov.inventory.pendingStockRequests}
                      hint="Pending approval"
                      icon="file-tray-full-outline"
                      tone="info"
                      onPress={hasPerm('inventory.approve') ? () => nav.navigate('InventoryRequests', { initialTab: 'stock' }) : undefined}
                    />
                    <StatCard
                      label="Damage reports"
                      value={ov.inventory.pendingDamageReports}
                      hint="Pending approval"
                      icon="bandage-outline"
                      tone="warning"
                      onPress={hasPerm('inventory.approve') ? () => nav.navigate('InventoryRequests', { initialTab: 'damage' }) : undefined}
                    />
                  </View>
                </>
              ) : null}

              {/* Tasks & leave */}
              <SectionTitle eyebrow="Workflow" title="Tasks & leave" />
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                <StatCard label="Open tasks" value={ov.tasks.open} hint={`${ov.tasks.overdue} overdue`} icon="clipboard-outline" tone="warning" />
                <StatCard label="Done this month" value={ov.tasks.completedThisMonth} hint={`${ov.tasks.total} tasks in total`} icon="checkmark-circle-outline" tone="success" />
              </View>
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: spacing.xl }}>
                <StatCard
                  label="Pending leave"
                  value={ov.leaves.pending}
                  hint={`${ov.leaves.approved} approved · ${ov.leaves.rejected} rejected`}
                  icon="leaf-outline"
                  tone="purple"
                  onPress={hasPerm('leave.approve') ? () => nav.navigate('LeaveApprovals') : undefined}
                />
                <StatCard
                  label="Open resets"
                  value={ov.passwordResets.pending}
                  hint="Password requests"
                  icon="key-outline"
                  tone={ov.passwordResets.pending > 0 ? 'danger' : 'neutral'}
                  onPress={hasPerm('employees.manage') ? () => nav.navigate('PasswordResets') : undefined}
                />
              </View>

              {/* Announcements */}
              <SectionTitle
                eyebrow="Broadcast"
                title="Live announcements"
                actionLabel="Open board"
                onAction={() => nav.navigate('Announcements')}
              />
              <Card style={{ marginBottom: spacing.xl }} padded={ov.announcements.length > 0}>
                {ov.announcements.length === 0 ? (
                  <EmptyState
                    icon="megaphone-outline"
                    title="No live announcements"
                    message={
                      hasPerm('announcements.publish')
                        ? 'Post an update so every active employee is notified.'
                        : 'Only authorised roles can publish announcements.'
                    }
                    actionLabel={hasPerm('announcements.publish') ? 'Post an announcement' : undefined}
                    onAction={hasPerm('announcements.publish') ? () => nav.navigate('AnnouncementCreate') : undefined}
                  />
                ) : (
                  ov.announcements.map((a, index) => (
                    <View
                      key={a.id}
                      style={{
                        paddingVertical: index === 0 ? 0 : 12,
                        borderTopWidth: index === 0 ? 0 : 1,
                        borderTopColor: colors.line
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                        <TonePill label={statusLabel(a.priority)} tone={announcementTone(a.priority)} />
                        <View style={{ flex: 1 }} />
                        <AppText variant="tiny" color={colors.mutedLight}>
                          {formatRelative(a.createdAt)}
                        </AppText>
                      </View>
                      <AppText variant="bodySemi">{a.title}</AppText>
                      <AppText variant="small" color={colors.muted} numberOfLines={2} style={{ marginTop: 2 }}>
                        {a.body}
                      </AppText>
                    </View>
                  ))
                )}
              </Card>

              {/* Recent activity */}
              <SectionTitle
                eyebrow="Audit trail"
                title="Recent activity"
                actionLabel={hasPerm('activity.view') ? 'View all' : undefined}
                onAction={hasPerm('activity.view') ? () => nav.navigate('Activity') : undefined}
              />
              <Card padded={false}>
                {ov.recentActivity.length === 0 ? (
                  <EmptyState icon="pulse-outline" title="No activity yet" message="Actions taken in the app will be recorded here." />
                ) : (
                  ov.recentActivity.map((item, index) => <ActivityRow key={item.id} item={item} first={index === 0} />)
                )}
              </Card>

              {ov.tasks.overdue > 0 ? (
                <Notice
                  tone="warning"
                  icon="time-outline"
                  message={`${ov.tasks.overdue} task${ov.tasks.overdue === 1 ? ' is' : 's are'} overdue across the team.`}
                  style={{ marginTop: spacing.lg }}
                />
              ) : null}
            </>
          ) : null}
        </Body>
      </ScrollView>
    </View>
  );
}

export function ActivityRow({ item, first = false }: { item: ActivityItem; first?: boolean }) {
  const summary = summarizeDetails(item.details);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.line
      }}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: colors.paperTint,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 11
        }}
      >
        <Ionicons name="pulse-outline" size={15} color={colors.goldDeep} />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="bodySemi" style={{ fontSize: 13.5 }} numberOfLines={1}>
          {humanizeAction(item.action)}
        </AppText>
        <AppText variant="small" color={colors.muted} style={{ marginTop: 1 }} numberOfLines={2}>
          {item.actorName}
          {item.actorEmployeeId ? ` (${item.actorEmployeeId})` : ''}
          {summary ? ` · ${summary}` : ''}
        </AppText>
      </View>
      <AppText variant="tiny" color={colors.mutedLight} style={{ marginLeft: 8, marginTop: 2 }}>
        {formatRelative(item.createdAt)}
      </AppText>
    </View>
  );
}
