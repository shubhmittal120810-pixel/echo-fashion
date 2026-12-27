import React, { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
  Sheet,
  TextField,
  TonePill,
  colors,
  fonts,
  radii,
  spacing,
  type IoniconName
} from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { errorMessage, ordersApi } from '../../api/api';
import type { AppStackParamList } from '../../navigation/types';
import type { OrderStatus } from '../../types';
import { formatCurrency, formatDateTime, titleCase } from '../../utils/format';
import { orderStatusTone, paymentStatusTone, statusLabel } from '../../utils/status';

type Props = NativeStackScreenProps<AppStackParamList, 'OrderDetail'>;

function nextStatusMeta(next: OrderStatus): { label: string; icon: IoniconName; variant: 'primary' | 'gold' | 'ghost' | 'success' | 'danger' } {
  switch (next) {
    case 'confirmed':
      return { label: 'Confirm order', icon: 'checkmark-circle-outline', variant: 'primary' };
    case 'processing':
      return { label: 'Start processing', icon: 'cube-outline', variant: 'primary' };
    case 'packed':
      return { label: 'Mark as packed', icon: 'archive-outline', variant: 'primary' };
    case 'shipped':
      return { label: 'Mark as shipped', icon: 'car-outline', variant: 'primary' };
    case 'delivered':
      return { label: 'Mark as delivered', icon: 'checkmark-done-outline', variant: 'success' };
    case 'cancelled':
      return { label: 'Cancel order', icon: 'close-circle-outline', variant: 'danger' };
    case 'returned':
      return { label: 'Mark as returned', icon: 'return-down-back-outline', variant: 'ghost' };
    default:
      return { label: statusLabel(next), icon: 'arrow-forward-circle-outline', variant: 'ghost' };
  }
}

export function OrderDetailScreen({ navigation, route }: Props) {
  const { orderId, justCreated } = route.params;
  const res = useResource(() => ordersApi.detail(orderId), [orderId]);
  const order = res.data?.order || null;

  const [statusSheet, setStatusSheet] = useState<OrderStatus | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const openStatusSheet = (next: OrderStatus) => {
    setNote('');
    setSheetError(null);
    setStatusSheet(next);
  };

  const confirmStatus = async () => {
    if (!order || !statusSheet || busy) return;
    setBusy(true);
    setSheetError(null);
    try {
      const next = statusSheet;
      const result = await ordersApi.updateStatus(order.id, next, note.trim() || undefined);
      res.mutate((prev) => (prev ? { ...prev, order: result.order, message: result.message } : prev));
      setStatusSheet(null);
      Alert.alert(
        'Status updated',
        `Order ${result.order.orderNumber} is now ${statusLabel(result.order.status).toLowerCase()}.${result.order.paymentStatus === 'paid' && order.paymentStatus !== 'paid' ? ' Payment is marked as paid.' : ''}`
      );
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const sheetMeta = statusSheet ? nextStatusMeta(statusSheet) : null;
  const isStockReturn = statusSheet === 'cancelled' || statusSheet === 'returned';

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow="Order details"
        title={order ? order.orderNumber : 'Order'}
        subtitle={order ? `${formatDateTime(order.placedAt)} · ${titleCase(order.source)}` : 'Items, customer and fulfilment.'}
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
        {res.loading && !order ? (
          <Card>
            <LoadingView label="Loading order…" />
          </Card>
        ) : res.error && !order ? (
          <ErrorBanner message={res.error} onRetry={res.reload} />
        ) : order ? (
          <>
            {res.error ? (
              <View style={{ marginBottom: spacing.md }}>
                <ErrorBanner message={res.error} onRetry={res.reload} />
              </View>
            ) : null}

            {justCreated ? (
              <Notice
                tone="success"
                icon="checkmark-circle-outline"
                title="Order created"
                message={`${order.orderNumber} was created for ${formatCurrency(order.totalAmount)}. Move it through confirmation and fulfilment below.`}
                style={{ marginBottom: spacing.md }}
              />
            ) : null}

            {/* Summary */}
            <Card style={{ marginBottom: spacing.lg }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1, paddingRight: 10 }}>
                  <TonePill label={statusLabel(order.status)} tone={orderStatusTone(order.status)} />
                  <TonePill label={`Payment: ${statusLabel(order.paymentStatus)}`} tone={paymentStatusTone(order.paymentStatus)} />
                </View>
                <Ionicons name="receipt-outline" size={20} color={colors.goldDeep} />
              </View>
              <AppText style={{ fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, color: colors.text, marginTop: 12 }}>
                {formatCurrency(order.totalAmount)}
              </AppText>
              <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                {order.items.reduce((sum, it) => sum + it.quantity, 0)} unit{order.items.reduce((sum, it) => sum + it.quantity, 0) === 1 ? '' : 's'} ·{' '}
                {order.items.length} line item{order.items.length === 1 ? '' : 's'} · {titleCase(order.paymentMethod)} · {titleCase(order.source)}
              </AppText>
              <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 12 }} />
              <InfoRow icon="person-outline" label="Created by" value={order.createdByName || 'Website / System'} />
              <InfoRow icon="time-outline" label="Placed" value={formatDateTime(order.placedAt)} />
              <InfoRow icon="refresh-outline" label="Last updated" value={formatDateTime(order.updatedAt)} />
              {order.statusUpdatedByName ? (
                <InfoRow icon="person-add-outline" label="Status updated by" value={order.statusUpdatedByName} />
              ) : null}
            </Card>

            {/* Fulfilment actions */}
            <SectionTitle eyebrow="Fulfilment workflow" title="Update status" />
            {order.allowedNextStatuses.length === 0 ? (
              <Notice
                tone={order.status === 'delivered' ? 'success' : order.status === 'cancelled' ? 'danger' : 'neutral'}
                icon={order.status === 'delivered' ? 'checkmark-done-circle-outline' : 'lock-closed-outline'}
                title={`Order is ${statusLabel(order.status).toLowerCase()}`}
                message={
                  order.status === 'delivered'
                    ? 'The order has been delivered. It can still be marked as returned if the customer sends it back.'
                    : order.status === 'cancelled'
                      ? 'This order was cancelled and its catalog stock was returned to inventory.'
                      : order.status === 'returned'
                        ? 'This order was returned and its catalog stock was returned to inventory.'
                        : 'No further status changes are available for this order.'
                }
                style={{ marginBottom: spacing.lg }}
              />
            ) : (
              <Card style={{ marginBottom: spacing.lg }}>
                {order.allowedNextStatuses.map((next, index) => {
                  const meta = nextStatusMeta(next);
                  return (
                    <Button
                      key={next}
                      label={meta.label}
                      onPress={() => openStatusSheet(next)}
                      variant={meta.variant}
                      icon={meta.icon}
                      style={index > 0 ? { marginTop: 10 } : undefined}
                    />
                  );
                })}
                {order.allowedNextStatuses.some((s) => s === 'cancelled' || s === 'returned') ? (
                  <AppText variant="tiny" color={colors.muted} style={{ marginTop: 10 }}>
                    Cancelling or returning an order puts catalog items back into stock.
                  </AppText>
                ) : null}
              </Card>
            )}

            {/* Customer */}
            <SectionTitle eyebrow="Contact & delivery" title="Customer" />
            <Card style={{ marginBottom: spacing.lg }}>
              {order.customer.masked || order.piiMasked ? (
                <Notice
                  tone="info"
                  icon="lock-closed-outline"
                  message="Personal details are masked for your role. Only roles with customer-data access can view full contact information."
                  style={{ marginBottom: spacing.md }}
                />
              ) : null}
              <InfoRow icon="person-outline" label="Name" value={order.customer.name} />
              <InfoRow icon="call-outline" label="Phone" value={order.customer.phone} />
              <InfoRow icon="mail-outline" label="Email" value={order.customer.email || '—'} />
              <InfoRow icon="location-outline" label="Address" value={order.customer.address || '—'} />
              <InfoRow icon="business-outline" label="City / State" value={[order.customer.city, order.customer.state].filter(Boolean).join(', ') || '—'} />
              <InfoRow icon="navigate-outline" label="PIN code" value={order.customer.pincode || '—'} />
            </Card>

            {/* Items */}
            <SectionTitle eyebrow={`${order.items.length} line item${order.items.length === 1 ? '' : 's'}`} title="Items" />
            <Card padded={false} style={{ marginBottom: spacing.lg }}>
              {order.items.map((item, index) => (
                <View
                  key={item.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    paddingHorizontal: 15,
                    paddingVertical: 13,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: colors.line
                  }}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <AppText variant="bodySemi">{item.productName}</AppText>
                    <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                      {[item.size, item.color].filter(Boolean).join(' / ') || 'Custom item'}
                      {item.sku ? ` · ${item.sku}` : ''}
                    </AppText>
                    <AppText variant="small" color={colors.textSoft} style={{ marginTop: 4 }}>
                      {item.quantity} × {formatCurrency(item.unitPrice)}
                    </AppText>
                  </View>
                  <AppText variant="bodySemi">{formatCurrency(item.lineTotal)}</AppText>
                </View>
              ))}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 15,
                  paddingVertical: 14,
                  borderTopWidth: 1,
                  borderTopColor: colors.line,
                  backgroundColor: colors.paperTint,
                  borderBottomLeftRadius: radii.lg,
                  borderBottomRightRadius: radii.lg
                }}
              >
                <AppText variant="bodySemi">Order total</AppText>
                <AppText variant="h3">{formatCurrency(order.totalAmount)}</AppText>
              </View>
            </Card>

            {order.notes ? (
              <>
                <SectionTitle eyebrow="From the order" title="Notes" />
                <Card style={{ marginBottom: spacing.lg }}>
                  <AppText variant="body" color={colors.textSoft}>
                    {order.notes}
                  </AppText>
                </Card>
              </>
            ) : null}

            <Divider />
            <AppText variant="tiny" color={colors.mutedLight} align="center">
              Status changes notify the person who created the order and the management team.
            </AppText>
          </>
        ) : null}
      </ScrollView>

      <Sheet
        visible={statusSheet !== null}
        title={sheetMeta ? sheetMeta.label : 'Update status'}
        subtitle={order ? `${order.orderNumber} · ${formatCurrency(order.totalAmount)}` : undefined}
        onClose={() => {
          if (!busy) setStatusSheet(null);
        }}
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Cancel" onPress={() => setStatusSheet(null)} variant="ghost" disabled={busy} style={{ flex: 1 }} />
            <Button
              label={sheetMeta ? sheetMeta.label : 'Confirm'}
              onPress={confirmStatus}
              variant={sheetMeta?.variant || 'primary'}
              loading={busy}
              style={{ flex: 1.3 }}
            />
          </View>
        }
      >
        {statusSheet && sheetMeta ? (
          <View>
            <View style={{ backgroundColor: colors.paperTint, borderRadius: radii.md, padding: 12, marginBottom: spacing.md }}>
              <AppText variant="small" color={colors.textSoft}>
                {statusSheet === 'cancelled'
                  ? 'Cancelling is final. Any catalog items in this order go back into inventory and the team is notified.'
                  : statusSheet === 'returned'
                    ? 'Marking as returned is final. Any catalog items in this order go back into inventory.'
                    : statusSheet === 'delivered'
                      ? order?.paymentMethod === 'cod' && order.paymentStatus === 'pending'
                        ? 'Delivering a cash-on-delivery order will automatically mark the payment as paid.'
                        : 'Delivered is the final fulfilment step. The order can only be marked as returned afterwards.'
                      : 'The customer and management team will see the new status in the app.'}
              </AppText>
            </View>
            {sheetError ? (
              <Notice tone="danger" icon="alert-circle-outline" message={sheetError} style={{ marginBottom: spacing.md }} />
            ) : null}
            <TextField
              label="Note (optional)"
              value={note}
              onChangeText={setNote}
              placeholder="e.g. Courier picked up — tracking shared on WhatsApp"
              multiline
              maxLength={300}
            />
            <AppText variant="tiny" color={colors.muted}>
              {isStockReturn ? 'Stock is restored immediately when you confirm.' : 'This note is included in the notification to the team.'}
            </AppText>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
