import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingView,
  PageHeader,
  Segmented,
  TextField,
  TonePill,
  colors,
  fonts,
  spacing
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { errorMessage, ordersApi } from '../../api/api';
import type { OrderListItem, OrderStats } from '../../types';
import { formatCompactCurrency, formatCurrency, formatRelative, titleCase } from '../../utils/format';
import { orderStatusTone, paymentStatusTone, statusLabel } from '../../utils/status';

type Group = 'open' | 'completed' | 'cancelled' | 'all';

const GROUPS = [
  { label: 'Open', value: 'open' },
  { label: 'Delivered', value: 'completed' },
  { label: 'Cancelled / returned', value: 'cancelled' },
  { label: 'All', value: 'all' }
];

const PAGE_LIMIT = 15;

export function OrdersScreen() {
  const { hasPerm } = useAuth();
  const nav = useAppNav();
  const canView = hasPerm('orders.view');
  const canCreate = hasPerm('orders.create');
  const canSeeStats = hasPerm('stats.view');

  const [group, setGroup] = useState<Group>('open');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [pagination, setPagination] = useState<{ page: number; limit: number; total: number; totalPages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const loadedKey = useRef<string | null>(null);

  const statsRes = useResource<OrderStats | null>(
    () => (canSeeStats ? ordersApi.stats().then((r) => r.stats) : Promise.resolve(null)),
    [canSeeStats]
  );
  const stats = canSeeStats ? statsRes.data : null;

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(
    async (page: number, mode: 'load' | 'silent' | 'refresh' | 'more') => {
      if (!canView) {
        setLoading(false);
        setError('You do not have permission to view orders.');
        return;
      }
      const key = `${group}|${search.toLowerCase()}`;
      const id = ++seq.current;
      if (mode === 'load') {
        setLoading(true);
        setOrders([]);
        setPagination(null);
        setError(null);
      } else if (mode === 'refresh') {
        setRefreshing(true);
      } else if (mode === 'more') {
        setLoadingMore(true);
      }
      try {
        const res = await ordersApi.list({ group, search: search || undefined, page, limit: PAGE_LIMIT });
        if (id !== seq.current) return;
        loadedKey.current = key;
        setOrders((prev) => (mode === 'more' ? [...prev, ...res.orders] : res.orders));
        setPagination(res.pagination);
        setError(null);
      } catch (err) {
        if (id !== seq.current) return;
        setError(errorMessage(err));
      } finally {
        if (id === seq.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [canView, group, search]
  );

  // Initial load, filter changes, and silent refresh whenever the tab regains focus.
  useFocusEffect(
    useCallback(() => {
      const key = `${group}|${search.toLowerCase()}`;
      const isNewQuery = loadedKey.current !== key;
      void load(1, isNewQuery ? 'load' : 'silent');
      if (canSeeStats) void statsRes.reload();
    }, [group, search, load, canSeeStats]) // eslint-disable-line react-hooks/exhaustive-deps
  );

  const onRefresh = () => {
    void load(1, 'refresh');
    if (canSeeStats) void statsRes.reload();
  };

  const hasMore = Boolean(pagination && pagination.page < pagination.totalPages);
  const filtersActive = search !== '' || group !== 'open';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.ink }}
      contentContainerStyle={{ flexGrow: 1, backgroundColor: colors.ink }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.gold}
          colors={[colors.gold]}
          progressBackgroundColor={colors.inkSoft}
        />
      }
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <PageHeader
        eyebrow="Sales & fulfilment"
        title="Orders"
        subtitle={
          pagination
            ? `${pagination.total} order${pagination.total === 1 ? '' : 's'} in this view · customer details follow your role's privacy level.`
            : 'Create, track and move orders through fulfilment.'
        }
        right={
          canCreate ? (
            <IconButton
              name="add"
              onPress={() => nav.navigate('OrderCreate')}
              tone="gold"
              size={40}
              iconSize={22}
              accessibilityLabel="Create order"
            />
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
        {/* Stats strip (roles with stats.view only) */}
        {stats ? (
          <Card style={{ marginBottom: spacing.lg }}>
            <View style={{ flexDirection: 'row' }}>
              <StatCell label="Open orders" value={String(stats.openOrders)} sub={`${stats.pendingOrders} pending`} />
              <StatCell label="Delivered" value={String(stats.deliveredOrders)} sub={formatCompactCurrency(stats.deliveredValue)} />
              <StatCell label="Today" value={String(stats.todayOrders)} sub={formatCompactCurrency(stats.todayValue)} last />
            </View>
            <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 12 }} />
            <AppText variant="tiny" color={colors.muted}>
              {stats.last30Orders} orders worth {formatCurrency(stats.last30Value)} in the last 30 days.
            </AppText>
          </Card>
        ) : null}

        <Segmented options={GROUPS} value={group} onChange={(v) => setGroup(v as Group)} style={{ marginBottom: spacing.md }} />

        <TextField
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder="Search order no., customer, phone, city or item…"
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          right={
            searchInput ? (
              <Pressable onPress={() => setSearchInput('')} hitSlop={10} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={19} color={colors.mutedLight} />
              </Pressable>
            ) : null
          }
          containerStyle={{ marginBottom: spacing.md }}
        />

        {!canView ? (
          <Card>
            <EmptyState icon="lock-closed-outline" title="No order access" message="Your role does not include viewing orders." />
          </Card>
        ) : loading ? (
          <Card>
            <LoadingView label="Loading orders…" />
          </Card>
        ) : error && orders.length === 0 ? (
          <ErrorBanner message={error} onRetry={() => void load(1, 'load')} />
        ) : (
          <>
            {error ? (
              <View style={{ marginBottom: spacing.md }}>
                <ErrorBanner message={error} onRetry={() => void load(1, 'refresh')} />
              </View>
            ) : null}

            {orders.length === 0 ? (
              <Card>
                <EmptyState
                  icon="receipt-outline"
                  title={filtersActive ? 'No orders match' : 'No orders yet'}
                  message={
                    filtersActive
                      ? 'Try a different group or clear the search.'
                      : canCreate
                        ? 'Create the first order to start tracking sales and fulfilment.'
                        : 'New orders will appear here as soon as they are placed.'
                  }
                  actionLabel={
                    filtersActive ? 'Clear filters' : canCreate ? 'Create order' : undefined
                  }
                  onAction={
                    filtersActive
                      ? () => {
                          setSearchInput('');
                          setSearch('');
                          setGroup('open');
                        }
                      : canCreate
                        ? () => nav.navigate('OrderCreate')
                        : undefined
                  }
                />
              </Card>
            ) : (
              <>
                {orders.map((order) => (
                  <OrderCard key={order.id} order={order} onPress={() => nav.navigate('OrderDetail', { orderId: order.id })} />
                ))}
                {hasMore && pagination ? (
                  <Button
                    label={`Load more (${orders.length} of ${pagination.total})`}
                    onPress={() => void load(pagination.page + 1, 'more')}
                    variant="ghost"
                    icon="chevron-down-outline"
                    loading={loadingMore}
                    style={{ marginTop: 4 }}
                  />
                ) : pagination && pagination.total > 0 ? (
                  <AppText variant="tiny" color={colors.mutedLight} align="center" style={{ marginTop: 4 }}>
                    Showing all {orders.length} order{orders.length === 1 ? '' : 's'}.
                  </AppText>
                ) : null}
              </>
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}

function StatCell({ label, value, sub, last = false }: { label: string; value: string; sub?: string; last?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: last ? 'flex-end' : 'flex-start' }}>
      <AppText variant="caption" color={colors.muted} numberOfLines={1}>
        {label}
      </AppText>
      <AppText style={{ fontFamily: fonts.serif, fontSize: 24, lineHeight: 30, color: colors.text, marginTop: 2 }}>{value}</AppText>
      {sub ? (
        <AppText variant="tiny" color={colors.muted} numberOfLines={1} style={{ marginTop: 1 }}>
          {sub}
        </AppText>
      ) : null}
    </View>
  );
}

function OrderCard({ order, onPress }: { order: OrderListItem; onPress: () => void }) {
  return (
    <Card onPress={onPress} style={{ marginBottom: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <AppText variant="mono" color={colors.goldDeep}>
          {order.orderNumber}
        </AppText>
        <TonePill label={statusLabel(order.status)} tone={orderStatusTone(order.status)} />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: colors.paperTint,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 10
          }}
        >
          <Ionicons name="person-outline" size={16} color={colors.goldDeep} />
        </View>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <AppText variant="bodySemi" numberOfLines={1}>
            {order.customerName}
          </AppText>
          <AppText variant="small" color={colors.muted} numberOfLines={1} style={{ marginTop: 1 }}>
            {order.customerPhone}
            {order.city ? ` · ${order.city}` : ''}
          </AppText>
        </View>
        <AppText variant="bodySemi">{formatCurrency(order.totalAmount)}</AppText>
      </View>

      {order.firstItem ? (
        <AppText variant="small" color={colors.textSoft} numberOfLines={1} style={{ marginTop: 10 }}>
          {order.firstItem}
          {order.itemCount > 1 ? ` + ${order.itemCount - 1} more item${order.itemCount - 1 === 1 ? '' : 's'}` : ''} · {order.unitCount} unit{order.unitCount === 1 ? '' : 's'}
        </AppText>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        <TonePill
          label={`${titleCase(order.paymentMethod)} · ${statusLabel(order.paymentStatus)}`}
          tone={paymentStatusTone(order.paymentStatus)}
        />
        <TonePill label={titleCase(order.source)} tone="neutral" />
        <View style={{ flex: 1 }} />
        <AppText variant="tiny" color={colors.mutedLight}>
          {formatRelative(order.placedAt)}
        </AppText>
      </View>
    </Card>
  );
}
