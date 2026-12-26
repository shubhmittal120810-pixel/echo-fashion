import React, { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  IconButton,
  InfoRow,
  LoadingView,
  Notice,
  PageHeader,
  SectionTitle,
  SelectField,
  Sheet,
  TextField,
  TonePill,
  colors,
  fonts,
  radii,
  spacing,
  type IoniconName
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useResource } from '../../hooks/useResource';
import { errorMessage, inventoryApi } from '../../api/api';
import type { AppStackParamList } from '../../navigation/types';
import type { DamageReport, StockRequest, Variant } from '../../types';
import { ProductThumb } from './ProductThumb';
import { formatCurrency, formatDateTime, formatRelative } from '../../utils/format';
import { reviewStatusTone, statusLabel, stockTone } from '../../utils/status';

type Props = NativeStackScreenProps<AppStackParamList, 'ProductDetail'>;

type ActiveSheet =
  | { type: 'adjust'; variant: Variant }
  | { type: 'request'; variant: Variant }
  | { type: 'damage'; variant: Variant }
  | { type: 'addVariant' }
  | { type: 'review'; kind: 'stock' | 'damage'; id: string; decision: 'approved' | 'rejected'; label: string };

const DAMAGE_REASONS = [
  { value: 'Damaged in transit', label: 'Damaged in transit' },
  { value: 'Damaged in storage', label: 'Damaged in storage' },
  { value: 'Manufacturing defect', label: 'Manufacturing defect' },
  { value: 'Stained or soiled', label: 'Stained or soiled' },
  { value: 'Other', label: 'Other' }
];

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

function parseWhole(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function ProductDetailScreen({ navigation, route }: Props) {
  const { productId } = route.params;
  const { hasPerm } = useAuth();
  const canManage = hasPerm('inventory.manage');
  const canUpdate = hasPerm('inventory.update');
  const res = useResource(() => inventoryApi.product(productId), [productId]);
  const data = res.data;
  const product = data?.product || null;

  const [sheet, setSheet] = useState<ActiveSheet | null>(null);
  const [stockText, setStockText] = useState('');
  const [reason, setReason] = useState('');
  const [quantityText, setQuantityText] = useState('1');
  const [damageReason, setDamageReason] = useState('Damaged in transit');
  const [notes, setNotes] = useState('');
  const [noteText, setNoteText] = useState('');
  const [size, setSize] = useState('');
  const [color, setColor] = useState('');
  const [colorHex, setColorHex] = useState('');
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const closeSheet = () => {
    if (!sheetBusy) setSheet(null);
  };

  const openAdjust = (variant: Variant) => {
    setStockText(String(variant.stock));
    setReason('');
    setSheetError(null);
    setSheet({ type: 'adjust', variant });
  };
  const openRequest = (variant: Variant) => {
    setStockText(String(variant.stock));
    setReason('');
    setSheetError(null);
    setSheet({ type: 'request', variant });
  };
  const openDamage = (variant: Variant) => {
    setQuantityText('1');
    setDamageReason('Damaged in transit');
    setNotes('');
    setSheetError(null);
    setSheet({ type: 'damage', variant });
  };
  const openAddVariant = () => {
    setSize('');
    setColor('');
    setColorHex('');
    setStockText('0');
    setSheetError(null);
    setSheet({ type: 'addVariant' });
  };
  const openReview = (kind: 'stock' | 'damage', id: string, decision: 'approved' | 'rejected', label: string) => {
    setNoteText('');
    setSheetError(null);
    setSheet({ type: 'review', kind, id, decision, label });
  };

  const submitSheet = async () => {
    if (!sheet || sheetBusy || !product) return;
    setSheetError(null);

    if (sheet.type === 'adjust') {
      const stock = parseWhole(stockText);
      if (stock === null || stock > 100000) return setSheetError('Enter the new stock as a whole number between 0 and 100,000.');
      setSheetBusy(true);
      try {
        await inventoryApi.adjustVariant(sheet.variant.id, stock, reason.trim() || 'Manual stock adjustment');
        setSheet(null);
        Alert.alert('Stock updated', `${product.name} (${sheet.variant.size} / ${sheet.variant.color}) stock changed from ${sheet.variant.stock} to ${stock}.`);
        await res.reload();
      } catch (err) {
        setSheetError(errorMessage(err));
      } finally {
        setSheetBusy(false);
      }
      return;
    }

    if (sheet.type === 'request') {
      const requested = parseWhole(stockText);
      if (requested === null || requested > 100000) return setSheetError('Enter the requested stock as a whole number between 0 and 100,000.');
      if (requested === sheet.variant.stock) return setSheetError(`Requested stock matches the current stock (${sheet.variant.stock}). Enter a different number.`);
      if (reason.trim().length < 3) return setSheetError('Add a short reason for this stock change.');
      setSheetBusy(true);
      try {
        await inventoryApi.createStockRequest({ variantId: sheet.variant.id, requestedStock: requested, reason: reason.trim() });
        setSheet(null);
        Alert.alert('Request submitted', `Your request to change stock from ${sheet.variant.stock} to ${requested} was sent to a manager or the Owner for approval.`);
        await res.reload();
      } catch (err) {
        setSheetError(errorMessage(err));
      } finally {
        setSheetBusy(false);
      }
      return;
    }

    if (sheet.type === 'damage') {
      const quantity = parseWhole(quantityText);
      if (quantity === null || quantity < 1) return setSheetError('Enter the damaged quantity as a whole number (at least 1).');
      if (quantity > sheet.variant.stock) return setSheetError(`Only ${sheet.variant.stock} unit(s) are in stock for this variant.`);
      setSheetBusy(true);
      try {
        await inventoryApi.createDamageReport({
          variantId: sheet.variant.id,
          quantity,
          reason: damageReason,
          notes: notes.trim() || undefined
        });
        setSheet(null);
        Alert.alert('Damage reported', `${quantity} unit(s) reported. A manager or the Owner will review it before stock is written off.`);
        await res.reload();
      } catch (err) {
        setSheetError(errorMessage(err));
      } finally {
        setSheetBusy(false);
      }
      return;
    }

    if (sheet.type === 'addVariant') {
      if (!size.trim()) return setSheetError('Enter a size (for example S, M, L, 32 or Free Size).');
      if (!color.trim()) return setSheetError('Enter a colour name (for example Black or Ivory).');
      if (colorHex.trim() && !HEX_RE.test(colorHex.trim())) return setSheetError('Colour hex must look like #1A1A1A.');
      const stock = parseWhole(stockText);
      if (stock === null || stock > 100000) return setSheetError('Enter the opening stock as a whole number between 0 and 100,000.');
      setSheetBusy(true);
      try {
        await inventoryApi.addVariant(product.id, {
          size: size.trim(),
          color: color.trim(),
          colorHex: colorHex.trim() || null,
          stock
        });
        setSheet(null);
        Alert.alert('Variant added', `${product.name} now has ${size.trim()} / ${color.trim()} with ${stock} unit(s) in stock.`);
        await res.reload();
      } catch (err) {
        setSheetError(errorMessage(err));
      } finally {
        setSheetBusy(false);
      }
      return;
    }

    if (sheet.type === 'review') {
      setSheetBusy(true);
      try {
        if (sheet.kind === 'stock') {
          await inventoryApi.decideStockRequest(sheet.id, sheet.decision, noteText.trim() || undefined);
        } else {
          await inventoryApi.decideDamageReport(sheet.id, sheet.decision, noteText.trim() || undefined);
        }
        const wasApproved = sheet.decision === 'approved';
        setSheet(null);
        Alert.alert(
          wasApproved ? 'Approved' : 'Rejected',
          sheet.kind === 'stock'
            ? wasApproved
              ? 'Stock has been updated and the requester notified.'
              : 'The request was rejected and the requester notified.'
            : wasApproved
              ? 'Damaged units were written off and stock reduced.'
              : 'The damage report was rejected and the reporter notified.'
        );
        await res.reload();
      } catch (err) {
        setSheetError(errorMessage(err));
      } finally {
        setSheetBusy(false);
      }
    }
  };

  const sheetTitle = !sheet
    ? ''
    : sheet.type === 'adjust'
      ? 'Adjust stock'
      : sheet.type === 'request'
        ? 'Request stock update'
        : sheet.type === 'damage'
          ? 'Report damaged stock'
          : sheet.type === 'addVariant'
            ? 'Add a variant'
            : sheet.decision === 'approved'
              ? sheet.kind === 'stock'
                ? 'Approve stock update'
                : 'Approve damage write-off'
              : sheet.kind === 'stock'
                ? 'Reject stock update'
                : 'Reject damage report';

  const sheetSubtitle = !sheet
    ? undefined
    : sheet.type === 'review'
      ? sheet.label
      : sheet.type === 'addVariant'
        ? product?.name ?? ''
        : `${product?.name ?? ''} · ${sheet.variant.size} / ${sheet.variant.color}`;

  const submitLabel = !sheet
    ? ''
    : sheet.type === 'adjust'
      ? 'Save stock'
      : sheet.type === 'request'
        ? 'Submit request'
        : sheet.type === 'damage'
          ? 'Submit report'
          : sheet.type === 'addVariant'
            ? 'Add variant'
            : sheet.decision === 'approved'
              ? 'Confirm approval'
              : 'Confirm rejection';

  const submitVariant: 'primary' | 'gold' | 'danger' | 'success' = !sheet
    ? 'primary'
    : sheet.type === 'damage' || (sheet.type === 'review' && sheet.decision === 'rejected')
      ? 'danger'
      : sheet.type === 'review' && sheet.decision === 'approved'
        ? 'success'
        : sheet.type === 'adjust'
          ? 'gold'
          : 'primary';

  const totalVariants = product?.variants.length || 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow={product ? product.category : 'Inventory'}
        title={product ? product.name : 'Product'}
        subtitle={product ? `${product.sku} · ${formatCurrency(product.price)}` : 'Stock, variants and requests.'}
        onBack={() => navigation.goBack()}
        right={
          product && canManage ? (
            <IconButton
              name="create-outline"
              onPress={() => navigation.navigate('ProductForm', { productId: product.id })}
              tone="ghostLight"
              size={40}
              iconSize={19}
              accessibilityLabel="Edit product"
            />
          ) : undefined
        }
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
        {res.loading && !product ? (
          <Card>
            <LoadingView label="Loading product…" />
          </Card>
        ) : res.error && !product ? (
          <ErrorBanner message={res.error} onRetry={res.reload} />
        ) : product && data ? (
          <>
            {res.error ? (
              <View style={{ marginBottom: spacing.md }}>
                <ErrorBanner message={res.error} onRetry={res.reload} />
              </View>
            ) : null}

            {!product.isActive ? (
              <Notice
                tone="warning"
                icon="eye-off-outline"
                title="Inactive product"
                message="This product is hidden from the active catalogue and cannot be sold or have stock requested until it is reactivated."
                style={{ marginBottom: spacing.md }}
              />
            ) : null}

            {/* Overview */}
            <Card style={{ marginBottom: spacing.lg }}>
              <View style={{ flexDirection: 'row' }}>
                <ProductThumb uri={product.imageUrl} size={96} radius={16} />
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <AppText variant="h3">{product.name}</AppText>
                  <AppText variant="small" color={colors.muted} style={{ marginTop: 3 }}>
                    {product.sku} · {product.category}
                  </AppText>
                  <AppText style={{ fontFamily: fonts.serif, fontSize: 24, lineHeight: 30, color: colors.text, marginTop: 8 }}>
                    {formatCurrency(product.price)}
                  </AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    <TonePill label={statusLabel(product.stockStatus)} tone={stockTone(product.stockStatus)} />
                    <TonePill label={product.isActive ? 'Active' : 'Inactive'} tone={product.isActive ? 'success' : 'neutral'} />
                  </View>
                </View>
              </View>

              {product.description ? (
                <>
                  <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 14 }} />
                  <AppText variant="body" color={colors.textSoft}>
                    {product.description}
                  </AppText>
                </>
              ) : null}

              <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 12 }} />
              <InfoRow icon="layers-outline" label="Total stock" value={`${product.totalStock} unit${product.totalStock === 1 ? '' : 's'} · ${totalVariants} variant${totalVariants === 1 ? '' : 's'}`} />
              <InfoRow icon="notifications-outline" label="Low-stock alert" value={`At or below ${product.lowStockThreshold} units`} />
              <InfoRow icon="pricetag-outline" label="Colours" value={product.colors.length ? product.colors.map((c) => c.name).join(', ') : '—'} />
              <InfoRow icon="resize-outline" label="Sizes" value={product.sizes.length ? product.sizes.join(', ') : '—'} />
              <InfoRow icon="time-outline" label="Updated" value={formatRelative(product.updatedAt)} />
            </Card>

            {/* Variants */}
            <SectionTitle
              eyebrow="Size · Colour · Stock"
              title="Variants"
              actionLabel={canManage ? 'Add variant' : undefined}
              onAction={canManage ? openAddVariant : undefined}
            />
            {product.variants.length === 0 ? (
              <Card style={{ marginBottom: spacing.lg }}>
                <AppText variant="small" color={colors.muted} align="center">
                  No variants yet. {canManage ? 'Add a size and colour to start tracking stock.' : 'Ask a manager to add variants.'}
                </AppText>
              </Card>
            ) : (
              product.variants.map((v) => {
                const tone = stockTone(v.isOut ? 'out_of_stock' : v.isLow ? 'low_stock' : 'in_stock');
                return (
                  <Card key={v.id} style={{ marginBottom: spacing.md }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <View
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 17,
                          backgroundColor: v.colorHex && HEX_RE.test(v.colorHex) ? v.colorHex : colors.paperTint,
                          borderWidth: 1,
                          borderColor: colors.line,
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginRight: 11
                        }}
                      >
                        {!(v.colorHex && HEX_RE.test(v.colorHex)) ? (
                          <Ionicons name="color-palette-outline" size={16} color={colors.goldDeep} />
                        ) : null}
                      </View>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <AppText variant="bodySemi">
                          {v.size} · {v.color}
                        </AppText>
                        <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                          {v.stock} unit{v.stock === 1 ? '' : 's'} in stock
                        </AppText>
                      </View>
                      <TonePill label={v.isOut ? 'Out of stock' : v.isLow ? 'Low stock' : 'In stock'} tone={tone} />
                    </View>

                    {canManage || canUpdate ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                        {canManage ? (
                          <ActionChip icon="options-outline" label="Adjust stock" tone="gold" onPress={() => openAdjust(v)} />
                        ) : null}
                        {canUpdate ? (
                          <ActionChip icon="swap-vertical-outline" label="Request update" onPress={() => openRequest(v)} />
                        ) : null}
                        {canUpdate ? (
                          <ActionChip
                            icon="warning-outline"
                            label="Report damage"
                            tone="danger"
                            disabled={v.stock === 0}
                            onPress={() => openDamage(v)}
                          />
                        ) : null}
                      </View>
                    ) : null}
                  </Card>
                );
              })
            )}

            {/* Requests & reports for this product */}
            {data.stockRequests.length > 0 || data.damageReports.length > 0 ? (
              <>
                <SectionTitle
                  eyebrow="History"
                  title="Stock requests & damage reports"
                  style={{ marginTop: spacing.md }}
                />
                {data.stockRequests.map((r) => (
                  <ReviewCard
                    key={r.id}
                    item={r}
                    onReview={(decision) => openReview('stock', r.id, decision, `${r.productName} (${r.size} / ${r.color})`)}
                  />
                ))}
                {data.damageReports.map((r) => (
                  <ReviewCard
                    key={r.id}
                    item={r}
                    onReview={(decision) => openReview('damage', r.id, decision, `${r.productName} (${r.size} / ${r.color})`)}
                  />
                ))}
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <Sheet
        visible={sheet !== null}
        title={sheetTitle}
        subtitle={sheetSubtitle}
        onClose={closeSheet}
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Cancel" onPress={closeSheet} variant="ghost" disabled={sheetBusy} style={{ flex: 1 }} />
            <Button label={submitLabel} onPress={submitSheet} variant={submitVariant} loading={sheetBusy} style={{ flex: 1.3 }} />
          </View>
        }
      >
        {sheet ? (
          <View>
            {sheet.type !== 'addVariant' && sheet.type !== 'review' ? (
              <View style={{ backgroundColor: colors.paperTint, borderRadius: radii.md, padding: 12, marginBottom: spacing.md }}>
                <AppText variant="small" color={colors.muted}>
                  Current stock
                </AppText>
                <AppText variant="bodySemi" style={{ marginTop: 2 }}>
                  {sheet.variant.stock} unit{sheet.variant.stock === 1 ? '' : 's'} · {sheet.variant.size} / {sheet.variant.color}
                </AppText>
              </View>
            ) : null}

            {sheet.type === 'adjust' ? (
              <>
                <TextField
                  label="New stock quantity"
                  value={stockText}
                  onChangeText={(v) => setStockText(v.replace(/[^0-9]/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  placeholder="0"
                />
                <TextField
                  label="Reason (optional)"
                  value={reason}
                  onChangeText={setReason}
                  placeholder="e.g. New shipment received, stock count correction"
                  maxLength={200}
                />
                <AppText variant="tiny" color={colors.muted}>
                  Use this for corrections or new stock received. Damage should be reported separately so it is reviewed.
                </AppText>
              </>
            ) : null}

            {sheet.type === 'request' ? (
              <>
                <TextField
                  label="Requested stock quantity"
                  value={stockText}
                  onChangeText={(v) => setStockText(v.replace(/[^0-9]/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  placeholder="0"
                />
                <TextField
                  label="Reason"
                  value={reason}
                  onChangeText={setReason}
                  placeholder="e.g. Physical count shows 14 units after new delivery"
                  multiline
                  maxLength={300}
                  hint="A manager or the Owner reviews the request before stock changes."
                />
              </>
            ) : null}

            {sheet.type === 'damage' ? (
              <>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ width: 130 }}>
                    <TextField
                      label="Quantity"
                      value={quantityText}
                      onChangeText={(v) => setQuantityText(v.replace(/[^0-9]/g, '').slice(0, 6))}
                      keyboardType="number-pad"
                      placeholder="1"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <SelectField label="Reason" value={damageReason} options={DAMAGE_REASONS} onChange={setDamageReason} sheetTitle="Damage reason" />
                  </View>
                </View>
                <TextField
                  label="Notes (optional)"
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="e.g. Found torn during packing for order #1042"
                  multiline
                  maxLength={500}
                />
                <AppText variant="tiny" color={colors.muted}>
                  Stock is only reduced after a manager or the Owner approves this report.
                </AppText>
              </>
            ) : null}

            {sheet.type === 'addVariant' ? (
              <>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <TextField label="Size" value={size} onChangeText={setSize} placeholder="e.g. M" maxLength={20} autoCapitalize="characters" />
                  </View>
                  <View style={{ flex: 1.3 }}>
                    <TextField label="Colour" value={color} onChangeText={setColor} placeholder="e.g. Black" maxLength={30} autoCapitalize="words" />
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <TextField
                      label="Colour hex (optional)"
                      value={colorHex}
                      onChangeText={setColorHex}
                      placeholder="#1A1A1A"
                      autoCapitalize="characters"
                      autoCorrect={false}
                      maxLength={7}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TextField
                      label="Opening stock"
                      value={stockText}
                      onChangeText={(v) => setStockText(v.replace(/[^0-9]/g, '').slice(0, 6))}
                      keyboardType="number-pad"
                      placeholder="0"
                    />
                  </View>
                </View>
                <AppText variant="tiny" color={colors.muted}>
                  Each size and colour combination can only exist once per product.
                </AppText>
              </>
            ) : null}

            {sheet.type === 'review' ? (
              <>
                <View
                  style={{
                    backgroundColor: sheet.decision === 'approved' ? colors.successBg : colors.dangerBg,
                    borderRadius: radii.md,
                    padding: 12,
                    marginBottom: spacing.md
                  }}
                >
                  <AppText variant="small" style={{ color: sheet.decision === 'approved' ? colors.success : colors.danger }}>
                    {sheet.kind === 'stock'
                      ? sheet.decision === 'approved'
                        ? 'Approving immediately sets the variant stock to the requested quantity.'
                        : 'Rejecting leaves stock unchanged. The requester can submit a new request later.'
                      : sheet.decision === 'approved'
                        ? 'Approving writes off these units and reduces stock immediately.'
                        : 'Rejecting leaves stock unchanged.'}
                  </AppText>
                </View>
                <TextField
                  label="Note (optional)"
                  value={noteText}
                  onChangeText={setNoteText}
                  placeholder="Shared with the employee in their notification"
                  multiline
                  maxLength={300}
                />
              </>
            ) : null}

            {sheetError ? (
              <Notice tone="danger" icon="alert-circle-outline" message={sheetError} style={{ marginTop: spacing.xs }} />
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

export function ActionChip({
  icon,
  label,
  onPress,
  tone = 'default',
  disabled = false
}: {
  icon: IoniconName;
  label: string;
  onPress: () => void;
  tone?: 'default' | 'gold' | 'success' | 'danger';
  disabled?: boolean;
}) {
  const palette =
    tone === 'gold'
      ? { bg: '#F3EADB', fg: colors.goldDeep }
      : tone === 'success'
        ? { bg: colors.successBg, fg: colors.success }
        : tone === 'danger'
          ? { bg: colors.dangerBg, fg: colors.danger }
          : { bg: colors.paperTint, fg: colors.textSoft };
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: radii.pill,
        backgroundColor: palette.bg,
        opacity: disabled ? 0.4 : pressed ? 0.75 : 1
      })}
    >
      <Ionicons name={icon} size={13} color={palette.fg} style={{ marginRight: 5 }} />
      <AppText variant="tiny" color={palette.fg} style={{ fontFamily: 'Manrope_700Bold', letterSpacing: 0.1 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function ReviewCard({
  item,
  onReview,
  onOpenProduct
}: {
  item: StockRequest | DamageReport;
  onReview: (decision: 'approved' | 'rejected') => void;
  onOpenProduct?: () => void;
}) {
  const isStock = item.kind === 'stock_request';
  const who = isStock ? item.requestedBy : item.reportedBy;
  const details = isStock
    ? `Stock ${item.currentStock} → ${item.requestedStock}${item.currentVariantStock !== null && item.currentVariantStock !== item.currentStock ? ` (now ${item.currentVariantStock})` : ''}`
    : `${item.quantity} unit${item.quantity === 1 ? '' : 's'} damaged${item.stockBefore !== null ? ` · stock was ${item.stockBefore}` : ''}${item.currentVariantStock !== null ? ` · now ${item.currentVariantStock}` : ''}`;
  return (
    <Card style={{ marginBottom: spacing.md }} onPress={onOpenProduct}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <AppText variant="caption" color={colors.goldDeep}>
            {isStock ? 'Stock update request' : 'Damage report'} · {item.size} / {item.color}
          </AppText>
          <AppText variant="bodySemi" style={{ marginTop: 2 }}>
            {item.productName}
          </AppText>
          <AppText variant="small" color={colors.textSoft} style={{ marginTop: 2 }}>
            {details}
          </AppText>
        </View>
        <TonePill label={statusLabel(item.status)} tone={reviewStatusTone(item.status)} />
      </View>
      <AppText variant="small" color={colors.textSoft}>
        {item.reason}
        {!isStock && item.notes ? ` — ${item.notes}` : ''}
      </AppText>
      <AppText variant="tiny" color={colors.mutedLight} style={{ marginTop: 6 }}>
        {isStock ? 'Requested' : 'Reported'} by {who.name} ({who.employeeId}) · {formatRelative(item.createdAt)}
        {item.reviewedAt ? ` · Reviewed ${formatDateTime(item.reviewedAt)}` : ''}
      </AppText>
      {item.reviewNote ? (
        <AppText variant="small" color={colors.muted} style={{ marginTop: 6 }}>
          Note: {item.reviewNote}
        </AppText>
      ) : null}
      {item.status === 'pending' && item.canReview ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <ActionChip icon="close-circle-outline" label="Reject" tone="danger" onPress={() => onReview('rejected')} />
          <ActionChip icon="checkmark-circle-outline" label="Approve" tone="success" onPress={() => onReview('approved')} />
        </View>
      ) : null}
      {item.status === 'pending' && !item.canReview ? (
        <AppText variant="tiny" color={colors.muted} style={{ marginTop: 8 }}>
          Waiting for another manager or the Owner to review.
        </AppText>
      ) : null}
    </Card>
  );
}
