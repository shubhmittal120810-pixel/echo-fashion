import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingView,
  PageHeader,
  Segmented,
  colors,
  spacing,
  type IoniconName
} from '../components/ui';
import { useAuth } from '../auth/AuthContext';
import { useAppNav } from '../navigation/useAppNav';
import { useResource } from '../hooks/useResource';
import { errorMessage, notificationsApi } from '../api/api';
import type { NotificationItem, NotificationType } from '../types';
import { formatRelative } from '../utils/format';
import { TONE_STYLES, type Tone } from '../utils/status';

const TYPE_META: Record<NotificationType, { icon: IoniconName; tone: Tone; label: string }> = {
  task: { icon: 'checkbox-outline', tone: 'info', label: 'Task' },
  attendance: { icon: 'time-outline', tone: 'info', label: 'Attendance' },
  leave: { icon: 'leaf-outline', tone: 'purple', label: 'Leave' },
  order: { icon: 'receipt-outline', tone: 'warning', label: 'Order' },
  inventory: { icon: 'cube-outline', tone: 'gold', label: 'Inventory' },
  announcement: { icon: 'megaphone-outline', tone: 'danger', label: 'Announcement' },
  system: { icon: 'shield-checkmark-outline', tone: 'neutral', label: 'Account' }
};

export function NotificationsScreen() {
  const nav = useAppNav();
  const { hasPerm, unreadCount, setUnreadCount } = useAuth();
  const res = useResource(() => notificationsApi.list({ limit: 80 }), []);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [markingAll, setMarkingAll] = useState(false);

  const notifications = res.data?.notifications || [];
  const serverUnread = res.data?.unreadCount;

  useEffect(() => {
    if (typeof serverUnread === 'number' && serverUnread !== unreadCount) setUnreadCount(serverUnread);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverUnread]);

  const unread = serverUnread ?? unreadCount;
  const visible = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications),
    [notifications, filter]
  );

  const markAll = async () => {
    if (markingAll || unread === 0) return;
    setMarkingAll(true);
    try {
      await notificationsApi.markAllRead();
      res.mutate((prev) =>
        prev
          ? { ...prev, unreadCount: 0, notifications: prev.notifications.map((n) => ({ ...n, isRead: true })) }
          : prev
      );
      setUnreadCount(0);
    } catch (err) {
      Alert.alert('Notifications', errorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  };

  const openTarget = (n: NotificationItem) => {
    const d = n.data || {};
    switch (d.screen) {
      case 'TaskDetail':
        if (d.taskId) nav.navigate('TaskDetail', { taskId: d.taskId });
        return;
      case 'OrderDetail':
        if (d.orderId && hasPerm('orders.view')) nav.navigate('OrderDetail', { orderId: d.orderId });
        return;
      case 'LeaveApprovals':
        if (hasPerm('leave.approve')) nav.navigate('LeaveApprovals');
        return;
      case 'Announcements':
        nav.navigate('Announcements');
        return;
      case 'Attendance':
        nav.navigate('Tabs', { screen: 'Attendance' });
        return;
      case 'AdminPasswordResets':
        if (hasPerm('employees.manage')) nav.navigate('PasswordResets');
        return;
      case 'Inventory':
        if (!hasPerm('inventory.view')) return;
        if (d.productId) nav.navigate('ProductDetail', { productId: d.productId });
        else if (d.requestId) nav.navigate('InventoryRequests', { initialTab: 'stock' });
        else if (d.reportId) nav.navigate('InventoryRequests', { initialTab: 'damage' });
        return;
      default:
        return;
    }
  };

  const onPressItem = (n: NotificationItem) => {
    if (!n.isRead) {
      res.mutate((prev) =>
        prev
          ? {
              ...prev,
              unreadCount: Math.max(0, prev.unreadCount - 1),
              notifications: prev.notifications.map((x) => (x.id === n.id ? { ...x, isRead: true } : x))
            }
          : prev
      );
      setUnreadCount(Math.max(0, unread - 1));
      notificationsApi
        .markRead(n.id)
        .then((r) => {
          if (typeof r.unreadCount === 'number') setUnreadCount(r.unreadCount);
        })
        .catch(() => {
          // The read receipt is best-effort; the target still opens.
        });
    }
    openTarget(n);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        subtitle={unread > 0 ? `${unread} unread update${unread === 1 ? '' : 's'}` : 'You are all caught up.'}
        onBack={() => nav.goBack()}
        right={
          unread > 0 ? (
            <IconButton
              name="checkmark-done-outline"
              onPress={markAll}
              tone="ghostLight"
              size={40}
              iconSize={20}
              accessibilityLabel="Mark all as read"
            />
          ) : undefined
        }
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ivory }}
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
        <Segmented
          options={[
            { label: 'All', value: 'all', count: notifications.length },
            { label: 'Unread', value: 'unread', count: unread }
          ]}
          value={filter}
          onChange={(v) => setFilter(v as 'all' | 'unread')}
          style={{ marginBottom: spacing.lg }}
        />

        {res.loading && !res.data ? (
          <Card>
            <LoadingView label="Loading notifications…" />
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

            {visible.length === 0 ? (
              <Card>
                <EmptyState
                  icon={filter === 'unread' ? 'checkmark-done-outline' : 'notifications-off-outline'}
                  title={filter === 'unread' ? 'No unread notifications' : 'Nothing here yet'}
                  message={
                    filter === 'unread'
                      ? 'You have read every update. New alerts about tasks, orders, leave and inventory will appear here.'
                      : 'Updates about tasks, attendance, leave, orders, inventory and announcements will appear here.'
                  }
                  actionLabel={filter === 'unread' ? 'View all notifications' : undefined}
                  onAction={filter === 'unread' ? () => setFilter('all') : undefined}
                />
              </Card>
            ) : (
              <Card padded={false}>
                {visible.map((n, index) => {
                  const meta = TYPE_META[n.type] || TYPE_META.system;
                  const palette = TONE_STYLES[meta.tone];
                  const tappable = Boolean(n.data && n.data.screen);
                  return (
                    <Pressable
                      key={n.id}
                      onPress={() => onPressItem(n)}
                      style={({ pressed }) => [
                        {
                          flexDirection: 'row',
                          alignItems: 'flex-start',
                          paddingHorizontal: 14,
                          paddingVertical: 13,
                          borderTopWidth: index === 0 ? 0 : 1,
                          borderTopColor: colors.line
                        },
                        pressed ? { backgroundColor: colors.paperTint } : null
                      ]}
                    >
                      <View
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          backgroundColor: palette.bg,
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginRight: 11
                        }}
                      >
                        <Ionicons name={meta.icon} size={17} color={palette.fg} />
                      </View>
                      <View style={{ flex: 1, paddingRight: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <AppText variant={n.isRead ? 'bodyMedium' : 'bodySemi'} style={{ flex: 1, paddingRight: 6 }}>
                            {n.title}
                          </AppText>
                          {!n.isRead ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold }} /> : null}
                        </View>
                        <AppText variant="small" color={colors.textSoft} style={{ marginTop: 2 }}>
                          {n.body}
                        </AppText>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                          <AppText variant="tiny" color={colors.mutedLight} style={{ letterSpacing: 0.6 }}>
                            {meta.label.toUpperCase()} · {formatRelative(n.createdAt)}
                          </AppText>
                          <View style={{ flex: 1 }} />
                          {tappable ? <Ionicons name="chevron-forward" size={14} color={colors.mutedLight} /> : null}
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </Card>
            )}

            <AppText variant="tiny" color={colors.mutedLight} align="center" style={{ marginTop: 14 }}>
              Pull down to refresh. Tap a notification to open the related item.
            </AppText>
          </>
        )}
      </ScrollView>
    </View>
  );
}
