import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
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
  StatCard,
  TextField,
  TonePill,
  colors,
  spacing
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { inventoryApi } from '../../api/api';
import { ProductThumb } from './ProductThumb';
import { formatCurrency } from '../../utils/format';
import { stockTone } from '../../utils/status';

const STATUS_OPTIONS = [
  { label: 'All stock', value: 'all' },
  { label: 'In stock', value: 'in_stock' },
  { label: 'Low stock', value: 'low_stock' },
  { label: 'Out of stock', value: 'out_of_stock' }
];

export function InventoryScreen({ mode = 'tab' }: { mode?: 'tab' | 'hub' }) {
  const { hasPerm } = useAuth();
  const nav = useAppNav();
  const canManage = hasPerm('inventory.manage');
  const canApprove = hasPerm('inventory.approve');
  const canRequest = hasPerm('inventory.update');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');

  const res = useResource(() => inventoryApi.products({ includeInactive: canManage }), [canManage]);
  const data = res.data;
  const summary = data?.summary;
  const products = data?.products || [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (status !== 'all' && p.stockStatus !== status) return false;
      if (!term) return true;
      const haystack = [p.name, p.sku, p.category, p.description, ...p.colors.map((c) => c.name), ...p.sizes].join(' ').toLowerCase();
      return haystack.includes(term);
    });
  }, [products, search, category, status]);

  const pendingTotal = (summary?.pendingStockRequests ?? 0) + (summary?.pendingDamageRequests ?? 0);
  const myPending = summary?.myPendingRequests ?? 0;
  const categoryOptions = [{ label: 'All categories', value: 'all' }, ...(data?.categories || []).map((c) => ({ label: c, value: c }))];
  const filtersActive = search.trim() !== '' || category !== 'all' || status !== 'all';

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
        eyebrow="Catalogue & stock"
        title="Inventory"
        subtitle={
          canApprove
            ? 'Monitor stock, approve change requests and keep the catalogue accurate.'
            : canRequest
              ? 'Check stock levels and request updates for manager approval.'
              : 'Browse the product catalogue and current stock levels.'
        }
        onBack={mode === 'hub' ? () => nav.goBack() : undefined}
        right={
          canManage ? (
            <IconButton
              name="add"
              onPress={() => nav.navigate('ProductForm', {})}
              tone="gold"
              size={40}
              iconSize={22}
              accessibilityLabel="Add product"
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
        {res.loading && !data ? (
          <Card>
            <LoadingView label="Loading inventory…" />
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

            {/* Summary */}
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
              <StatCard label="Products" value={summary.totalProducts} hint="Active in catalogue" icon="shirt-outline" tone="gold" />
              <StatCard label="Units in stock" value={summary.totalUnits} hint="Across all variants" icon="layers-outline" tone="info" />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: spacing.lg }}>
              <StatCard label="Low stock" value={summary.lowStockProducts} hint="At or below threshold" icon="warning-outline" tone="warning" />
              <StatCard label="Out of stock" value={summary.outOfStockProducts} hint="No units left" icon="close-circle-outline" tone="danger" />
            </View>

            {/* Requests shortcut */}
            <Card style={{ marginBottom: spacing.lg }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    backgroundColor: pendingTotal > 0 || myPending > 0 ? '#FBEFD9' : colors.paperTint,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 12
                  }}
                >
                  <Ionicons
                    name="file-tray-full-outline"
                    size={20}
                    color={pendingTotal > 0 || myPending > 0 ? colors.warning : colors.goldDeep}
                  />
                </View>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <AppText variant="bodySemi">
                    {canApprove ? 'Stock & damage approvals' : canRequest ? 'My stock requests' : 'Stock & damage requests'}
                  </AppText>
                  <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                    {canApprove
                      ? pendingTotal > 0
                        ? `${summary.pendingStockRequests ?? 0} stock · ${summary.pendingDamageRequests ?? 0} damage waiting for review`
                        : 'Nothing pending — you are all caught up.'
                      : canRequest
                        ? myPending > 0
                          ? `${myPending} request${myPending === 1 ? '' : 's'} awaiting manager review`
                          : 'Requests you submit appear here with their status.'
                        : 'View stock update requests and damage reports.'}
                  </AppText>
                </View>
                <Button
                  label="Open"
                  onPress={() => nav.navigate('InventoryRequests')}
                  variant="primary"
                  size="sm"
                  fullWidth={false}
                />
              </View>
            </Card>

            {/* Filters */}
            <TextField
              value={search}
              onChangeText={setSearch}
              placeholder="Search by name, SKU, colour or size…"
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              containerStyle={{ marginBottom: spacing.sm }}
            />
            {categoryOptions.length > 2 ? (
              <Segmented
                options={categoryOptions}
                value={category}
                onChange={setCategory}
                style={{ marginBottom: spacing.sm }}
              />
            ) : null}
            <Segmented options={STATUS_OPTIONS} value={status} onChange={setStatus} style={{ marginBottom: spacing.lg }} />

            {/* List */}
            {filtered.length === 0 ? (
              <Card>
                <EmptyState
                  icon="cube-outline"
                  title={products.length === 0 ? 'No products yet' : 'No products match'}
                  message={
                    products.length === 0
                      ? canManage
                        ? 'Add your first product with sizes, colours and opening stock.'
                        : 'Products added by the manager will appear here.'
                      : 'Try a different search term, category or stock filter.'
                  }
                  actionLabel={products.length === 0 ? (canManage ? 'Add product' : undefined) : filtersActive ? 'Clear filters' : undefined}
                  onAction={
                    products.length === 0
                      ? canManage
                        ? () => nav.navigate('ProductForm', {})
                        : undefined
                      : () => {
                          setSearch('');
                          setCategory('all');
                          setStatus('all');
                        }
                  }
                />
              </Card>
            ) : (
              <>
                <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 8 }}>
                  {filtered.length} product{filtered.length === 1 ? '' : 's'}
                </AppText>
                {filtered.map((p) => {
                  const lowVariants = p.variants.filter((v) => v.isLow && !v.isOut).length;
                  const outVariants = p.variants.filter((v) => v.isOut).length;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => nav.navigate('ProductDetail', { productId: p.id })}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        {
                          backgroundColor: colors.paper,
                          borderRadius: 18,
                          borderWidth: 1,
                          borderColor: colors.line,
                          padding: 12,
                          marginBottom: 10,
                          flexDirection: 'row',
                          alignItems: 'center',
                          opacity: pressed ? 0.85 : 1
                        }
                      ]}
                    >
                      <ProductThumb uri={p.imageUrl} size={58} />
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <AppText variant="bodySemi" numberOfLines={1} style={{ flex: 1, paddingRight: 6 }}>
                            {p.name}
                          </AppText>
                          {!p.isActive ? <TonePill label="Inactive" tone="neutral" /> : null}
                        </View>
                        <AppText variant="tiny" color={colors.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                          {p.sku} · {p.category}
                        </AppText>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                          <TonePill label={`${p.totalStock} in stock`} tone={stockTone(p.stockStatus)} />
                          {lowVariants > 0 ? <AppText variant="tiny" color={colors.warning}>{lowVariants} low</AppText> : null}
                          {outVariants > 0 ? <AppText variant="tiny" color={colors.danger}>{outVariants} out</AppText> : null}
                        </View>
                      </View>
                      <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
                        <AppText variant="bodySemi">{formatCurrency(p.price)}</AppText>
                        <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} style={{ marginTop: 8 }} />
                      </View>
                    </Pressable>
                  );
                })}
              </>
            )}
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

export function InventoryHubScreen() {
  return <InventoryScreen mode="hub" />;
}
