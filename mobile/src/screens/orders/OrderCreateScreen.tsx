import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppText,
  Body,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingView,
  Notice,
  PageHeader,
  SectionTitle,
  SelectField,
  Sheet,
  TextField,
  TonePill,
  colors,
  radii,
  spacing
} from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { errorMessage, ordersApi, type OrderCreatePayload, type OrderItemInput } from '../../api/api';
import type { AppStackParamList } from '../../navigation/types';
import type { CatalogProduct, OrderSource, PaymentMethod, PaymentStatus } from '../../types';
import { ProductThumb } from '../inventory/ProductThumb';
import { formatCurrency } from '../../utils/format';

type Props = NativeStackScreenProps<AppStackParamList, 'OrderCreate'>;

interface CartLine {
  key: string;
  kind: 'catalog' | 'custom';
  variantId?: string;
  productName: string;
  variantLabel?: string;
  sku?: string;
  size?: string;
  color?: string;
  unitPrice: number;
  quantity: number;
  maxStock?: number;
}

const SOURCE_OPTIONS = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'website', label: 'Website' },
  { value: 'store', label: 'Walk-in store' },
  { value: 'phone', label: 'Phone call' },
  { value: 'other', label: 'Other' }
];

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cod', label: 'Cash on delivery', sublabel: 'Paid when the order is delivered' },
  { value: 'prepaid', label: 'Prepaid', sublabel: 'UPI / bank transfer / card before delivery' },
  { value: 'other', label: 'Other', sublabel: 'Any other arrangement' }
];

const PAYMENT_STATUS_OPTIONS = [
  { value: 'pending', label: 'Payment pending', sublabel: 'Not collected yet' },
  { value: 'paid', label: 'Paid', sublabel: 'Payment received in full' },
  { value: 'refunded', label: 'Refunded', sublabel: 'Amount returned to customer' }
];

const PHONE_RE = /^\+?[0-9][0-9\s-]{6,18}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PRICE_RE = /^\d{1,8}(\.\d{1,2})?$/;

function isWholeNumber(text: string): boolean {
  return /^\d{1,3}$/.test(text.trim());
}

export function OrderCreateScreen({ navigation }: Props) {
  const catalogRes = useResource(() => ordersApi.catalog(), []);
  const catalog = catalogRes.data?.products || [];

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [notes, setNotes] = useState('');
  const [source, setSource] = useState<string>('instagram');
  const [paymentMethod, setPaymentMethod] = useState<string>('cod');
  const [paymentStatus, setPaymentStatus] = useState<string>('pending');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [pickerProduct, setPickerProduct] = useState<CatalogProduct | null>(null);

  const [customOpen, setCustomOpen] = useState(false);
  const [cName, setCName] = useState('');
  const [cSku, setCSku] = useState('');
  const [cSize, setCSize] = useState('');
  const [cColor, setCColor] = useState('');
  const [cPrice, setCPrice] = useState('');
  const [cQty, setCQty] = useState('1');
  const [customError, setCustomError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cartTotal = useMemo(() => cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0), [cart]);
  const cartUnits = useMemo(() => cart.reduce((sum, l) => sum + l.quantity, 0), [cart]);

  const filteredCatalog = useMemo(() => {
    const term = catalogSearch.trim().toLowerCase();
    if (!term) return catalog;
    return catalog.filter((p) => `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(term));
  }, [catalog, catalogSearch]);
  const visibleCatalog = showAll || catalogSearch.trim() ? filteredCatalog : filteredCatalog.slice(0, 6);

  const qtyInCart = (variantId: string): number => cart.find((l) => l.key === `v:${variantId}`)?.quantity || 0;

  const addCatalogVariant = (product: CatalogProduct, variant: { id: string; size: string; color: string; stock: number }) => {
    if (variant.stock <= 0) return;
    const key = `v:${variant.id}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        const cap = Math.min(existing.maxStock ?? variant.stock, 100);
        return prev.map((l) => (l.key === key ? { ...l, quantity: Math.min(l.quantity + 1, cap) } : l));
      }
      return [
        ...prev,
        {
          key,
          kind: 'catalog' as const,
          variantId: variant.id,
          productName: product.name,
          variantLabel: `${variant.size} / ${variant.color}`,
          sku: product.sku,
          size: variant.size,
          color: variant.color,
          unitPrice: product.price,
          quantity: 1,
          maxStock: variant.stock
        }
      ];
    });
    setPickerProduct(null);
  };

  const changeQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const cap = l.kind === 'catalog' ? Math.min(l.maxStock ?? 100, 100) : 100;
        return { ...l, quantity: Math.max(1, Math.min(cap, l.quantity + delta)) };
      })
    );
  };

  const removeLine = (key: string) => setCart((prev) => prev.filter((l) => l.key !== key));

  const openCustom = () => {
    setCName('');
    setCSku('');
    setCSize('');
    setCColor('');
    setCPrice('');
    setCQty('1');
    setCustomError(null);
    setCustomOpen(true);
  };

  const addCustomLine = () => {
    setCustomError(null);
    if (cName.trim().length < 2) return setCustomError('Enter the item name (at least 2 characters).');
    if (!PRICE_RE.test(cPrice.trim())) return setCustomError('Enter the unit price as a number, for example 1499 or 1499.50.');
    const price = Number(cPrice.trim());
    if (!Number.isFinite(price) || price < 0 || price > 10000000) return setCustomError('Unit price must be between 0 and 1,00,00,000.');
    if (!isWholeNumber(cQty) || Number(cQty) < 1 || Number(cQty) > 100) return setCustomError('Quantity must be a whole number between 1 and 100.');
    if (cart.length >= 50) return setCustomError('An order can have at most 50 line items.');
    const line: CartLine = {
      key: `c:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
      kind: 'custom',
      productName: cName.trim(),
      sku: cSku.trim().toUpperCase() || undefined,
      size: cSize.trim() || undefined,
      color: cColor.trim() || undefined,
      unitPrice: Math.round(price * 100) / 100,
      quantity: Number(cQty)
    };
    setCart((prev) => [...prev, line]);
    setCustomOpen(false);
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (customerName.trim().length < 2) return setError('Enter the customer’s full name.');
    const phone = customerPhone.trim();
    if (!PHONE_RE.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) {
      return setError('Enter a valid customer phone number (7–15 digits, e.g. 9876543210).');
    }
    const email = customerEmail.trim();
    if (email && !EMAIL_RE.test(email)) return setError('Enter a valid email address or leave it blank.');
    const pin = pincode.trim();
    if (pin && !/^[0-9]{6}$/.test(pin)) return setError('PIN code must be exactly 6 digits (or leave it blank).');
    if (cart.length === 0) return setError('Add at least one item from the catalogue or as a custom item.');

    const items: OrderItemInput[] = cart.map((l) =>
      l.kind === 'catalog'
        ? { variantId: l.variantId, quantity: l.quantity }
        : {
            name: l.productName,
            sku: l.sku || undefined,
            size: l.size || undefined,
            color: l.color || undefined,
            unitPrice: l.unitPrice,
            quantity: l.quantity
          }
    );
    const payload: OrderCreatePayload = {
      customerName: customerName.trim(),
      customerPhone: phone,
      customerEmail: email || undefined,
      shippingAddress: shippingAddress.trim() || undefined,
      city: city.trim() || undefined,
      state: stateName.trim() || undefined,
      pincode: pin || undefined,
      notes: notes.trim() || undefined,
      source: source as OrderSource,
      paymentMethod: paymentMethod as PaymentMethod,
      paymentStatus: paymentStatus as PaymentStatus,
      items
    };

    setBusy(true);
    try {
      const result = await ordersApi.create(payload);
      navigation.replace('OrderDetail', { orderId: result.order.id, justCreated: true });
    } catch (err) {
      setError(errorMessage(err));
      if (catalogRes.data) void catalogRes.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow="Sales"
        title="Create order"
        subtitle="Take an order for a customer. Catalog items reduce stock as soon as the order is created."
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Body>
          {/* Customer */}
          <SectionTitle eyebrow="Step 1" title="Customer details" />
          <Card style={{ marginBottom: spacing.lg }}>
            <TextField
              label="Customer name *"
              value={customerName}
              onChangeText={setCustomerName}
              placeholder="Full name"
              autoCapitalize="words"
              maxLength={80}
            />
            <TextField
              label="Phone number *"
              value={customerPhone}
              onChangeText={setCustomerPhone}
              placeholder="e.g. 9876543210"
              keyboardType="phone-pad"
              maxLength={20}
              hint="7–15 digits. Used for delivery updates."
            />
            <TextField
              label="Email (optional)"
              value={customerEmail}
              onChangeText={setCustomerEmail}
              placeholder="name@example.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              maxLength={254}
            />
            <TextField
              label="Shipping address (optional)"
              value={shippingAddress}
              onChangeText={setShippingAddress}
              placeholder="House / flat, street, landmark"
              multiline
              maxLength={300}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <TextField label="City" value={city} onChangeText={setCity} placeholder="City" maxLength={80} />
              </View>
              <View style={{ flex: 1 }}>
                <TextField label="State" value={stateName} onChangeText={setStateName} placeholder="State" maxLength={80} />
              </View>
            </View>
            <TextField
              label="PIN code (optional)"
              value={pincode}
              onChangeText={(v) => setPincode(v.replace(/[^0-9]/g, '').slice(0, 6))}
              placeholder="6 digits"
              keyboardType="number-pad"
              maxLength={6}
              containerStyle={{ marginBottom: 0 }}
            />
          </Card>

          {/* Source & payment */}
          <SectionTitle eyebrow="Step 2" title="Source & payment" />
          <Card style={{ marginBottom: spacing.lg }}>
            <SelectField label="Order source" value={source} options={SOURCE_OPTIONS} onChange={setSource} sheetTitle="Where did this order come from?" />
            <SelectField
              label="Payment method"
              value={paymentMethod}
              options={PAYMENT_METHOD_OPTIONS}
              onChange={(v) => {
                setPaymentMethod(v);
                if (v === 'prepaid' && paymentStatus === 'pending') setPaymentStatus('pending');
              }}
              sheetTitle="Payment method"
            />
            <SelectField
              label="Payment status"
              value={paymentStatus}
              options={PAYMENT_STATUS_OPTIONS}
              onChange={setPaymentStatus}
              sheetTitle="Payment status"
            />
            <TextField
              label="Order notes (optional)"
              value={notes}
              onChangeText={setNotes}
              placeholder="Gift wrap, delivery instructions, alterations…"
              multiline
              maxLength={500}
            />
            <Notice
              tone="info"
              icon="information-circle-outline"
              message="Cash-on-delivery orders are marked paid automatically when you mark them delivered."
              style={{ marginBottom: 0 }}
            />
          </Card>

          {/* Items */}
          <SectionTitle eyebrow={`Step 3 · ${cart.length} line${cart.length === 1 ? '' : 's'}, ${cartUnits} unit${cartUnits === 1 ? '' : 's'}`} title="Items" />
          {cart.length === 0 ? (
            <View
              style={{
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: colors.lineStrong,
                borderRadius: radii.lg,
                paddingVertical: 24,
                paddingHorizontal: 18,
                alignItems: 'center',
                marginBottom: spacing.lg,
                backgroundColor: 'rgba(255,253,249,0.6)'
              }}
            >
              <Ionicons name="bag-handle-outline" size={26} color={colors.goldDeep} style={{ marginBottom: 8 }} />
              <AppText variant="bodySemi">No items added yet</AppText>
              <AppText variant="small" color={colors.muted} align="center" style={{ marginTop: 4, maxWidth: 260 }}>
                Pick a product from the catalogue below, or add a custom item that is not in the catalogue.
              </AppText>
            </View>
          ) : (
            <Card padded={false} style={{ marginBottom: spacing.lg }}>
              {cart.map((line, index) => (
                <View
                  key={line.key}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: colors.line
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <AppText variant="bodySemi">{line.productName}</AppText>
                      <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                        {line.kind === 'catalog' ? `${line.variantLabel} · ${formatCurrency(line.unitPrice)} each` : `Custom item${line.size || line.color ? ` · ${[line.size, line.color].filter(Boolean).join(' / ')}` : ''} · ${formatCurrency(line.unitPrice)} each`}
                      </AppText>
                    </View>
                    <IconButton
                      name="trash-outline"
                      onPress={() => removeLine(line.key)}
                      tone="soft"
                      size={30}
                      iconSize={15}
                      accessibilityLabel={`Remove ${line.productName}`}
                    />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Pressable
                        onPress={() => changeQty(line.key, -1)}
                        disabled={line.quantity <= 1}
                        accessibilityLabel="Decrease quantity"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 16,
                          backgroundColor: colors.paperTint,
                          alignItems: 'center',
                          justifyContent: 'center',
                          opacity: line.quantity <= 1 ? 0.4 : 1
                        }}
                      >
                        <Ionicons name="remove" size={17} color={colors.text} />
                      </Pressable>
                      <AppText variant="bodySemi" style={{ width: 38, textAlign: 'center' }}>
                        {line.quantity}
                      </AppText>
                      <Pressable
                        onPress={() => changeQty(line.key, 1)}
                        disabled={line.kind === 'catalog' && line.quantity >= Math.min(line.maxStock ?? 100, 100)}
                        accessibilityLabel="Increase quantity"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 16,
                          backgroundColor: colors.paperTint,
                          alignItems: 'center',
                          justifyContent: 'center',
                          opacity: line.kind === 'catalog' && line.quantity >= Math.min(line.maxStock ?? 100, 100) ? 0.4 : 1
                        }}
                      >
                        <Ionicons name="add" size={17} color={colors.text} />
                      </Pressable>
                      {line.kind === 'catalog' && line.maxStock !== undefined ? (
                        <AppText variant="tiny" color={colors.muted} style={{ marginLeft: 8 }}>
                          {line.maxStock} in stock
                        </AppText>
                      ) : null}
                    </View>
                    <AppText variant="bodySemi">{formatCurrency(line.unitPrice * line.quantity)}</AppText>
                  </View>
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
                <AppText variant="h3">{formatCurrency(cartTotal)}</AppText>
              </View>
            </Card>
          )}
          <Button label="Add a custom item" onPress={openCustom} variant="ghost" size="sm" icon="add-circle-outline" style={{ marginBottom: spacing.xl }} />

          {/* Catalogue picker */}
          <SectionTitle eyebrow="Step 4 · Catalogue" title="Add from catalogue" />
          {catalogRes.loading && !catalogRes.data ? (
            <Card style={{ marginBottom: spacing.lg }}>
              <LoadingView label="Loading catalogue…" />
            </Card>
          ) : catalogRes.error && !catalogRes.data ? (
            <View style={{ marginBottom: spacing.lg }}>
              <ErrorBanner message={catalogRes.error} onRetry={catalogRes.reload} />
            </View>
          ) : catalog.length === 0 ? (
            <Card style={{ marginBottom: spacing.lg }}>
              <EmptyState
                icon="cube-outline"
                title="Catalogue is empty"
                message="No active products are available right now. You can still create the order with custom items."
              />
            </Card>
          ) : (
            <>
              {catalogRes.error ? (
                <View style={{ marginBottom: spacing.md }}>
                  <ErrorBanner message={catalogRes.error} onRetry={catalogRes.reload} />
                </View>
              ) : null}
              <TextField
                value={catalogSearch}
                onChangeText={setCatalogSearch}
                placeholder="Search catalogue by name, SKU or category…"
                autoCorrect={false}
                autoCapitalize="none"
                containerStyle={{ marginBottom: spacing.md }}
              />
              {visibleCatalog.length === 0 ? (
                <Card style={{ marginBottom: spacing.lg }}>
                  <AppText variant="small" color={colors.muted} align="center" style={{ paddingVertical: 8 }}>
                    No catalogue products match “{catalogSearch.trim()}”.
                  </AppText>
                </Card>
              ) : (
                visibleCatalog.map((p) => {
                  const totalStock = p.variants.reduce((sum, v) => sum + v.stock, 0);
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setPickerProduct(p)}
                      accessibilityRole="button"
                      accessibilityLabel={`Choose variant of ${p.name}`}
                      style={({ pressed }) => ({
                        backgroundColor: colors.paper,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: colors.line,
                        padding: 11,
                        marginBottom: 9,
                        flexDirection: 'row',
                        alignItems: 'center',
                        opacity: pressed ? 0.85 : 1
                      })}
                    >
                      <ProductThumb uri={p.imageUrl} size={48} radius={12} />
                      <View style={{ flex: 1, marginLeft: 11, paddingRight: 8 }}>
                        <AppText variant="bodySemi" numberOfLines={1}>
                          {p.name}
                        </AppText>
                        <AppText variant="tiny" color={colors.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                          {p.sku} · {p.category}
                        </AppText>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 }}>
                          <AppText variant="smallSemi">{formatCurrency(p.price)}</AppText>
                          {totalStock > 0 ? (
                            <AppText variant="tiny" color={colors.success}>
                              {totalStock} in stock
                            </AppText>
                          ) : (
                            <TonePill label="Out of stock" tone="danger" />
                          )}
                        </View>
                      </View>
                      <Ionicons name="add-circle" size={24} color={colors.goldDeep} />
                    </Pressable>
                  );
                })
              )}
              {!catalogSearch.trim() && filteredCatalog.length > 6 ? (
                <Button
                  label={showAll ? 'Show fewer products' : `Show all ${filteredCatalog.length} products`}
                  onPress={() => setShowAll((s) => !s)}
                  variant="ghost"
                  size="sm"
                  icon={showAll ? 'chevron-up-outline' : 'chevron-down-outline'}
                  style={{ marginBottom: spacing.lg }}
                />
              ) : (
                <View style={{ height: spacing.lg }} />
              )}
            </>
          )}

          {/* Submit */}
          {error ? <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: spacing.md }} /> : null}
          <Button
            label={cart.length > 0 ? `Create order · ${formatCurrency(cartTotal)}` : 'Create order'}
            onPress={submit}
            loading={busy}
            icon="checkmark-circle-outline"
            size="lg"
          />
          <AppText variant="tiny" color={colors.muted} align="center" style={{ marginTop: 12 }}>
            The new order starts as Pending. Catalog stock is reduced immediately and the management team is notified.
          </AppText>
        </Body>
      </ScrollView>

      {/* Variant picker */}
      <Sheet
        visible={pickerProduct !== null}
        title={pickerProduct ? pickerProduct.name : 'Choose variant'}
        subtitle={pickerProduct ? `${pickerProduct.sku} · ${formatCurrency(pickerProduct.price)} · choose size & colour` : undefined}
        onClose={() => setPickerProduct(null)}
      >
        {pickerProduct ? (
          pickerProduct.variants.length === 0 ? (
            <AppText variant="small" color={colors.muted} align="center" style={{ paddingVertical: 18 }}>
              This product has no variants yet. Add it as a custom item instead.
            </AppText>
          ) : (
            pickerProduct.variants.map((v) => {
              const inCart = qtyInCart(v.id);
              const capped = inCart >= Math.min(v.stock, 100);
              const disabled = v.stock <= 0 || capped;
              let hint = `${v.stock} in stock`;
              if (v.stock <= 0) hint = 'Out of stock — unavailable';
              else if (capped) hint = `Maximum available already in cart (${inCart})`;
              else if (inCart > 0) hint = `${v.stock} in stock · ${inCart} already in cart`;
              return (
                <Pressable
                  key={v.id}
                  disabled={disabled}
                  onPress={() => addCatalogVariant(pickerProduct, v)}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${v.size} ${v.color}`}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: inCart > 0 ? '#F3EADB' : colors.paperTint,
                    borderRadius: radii.md,
                    paddingHorizontal: 13,
                    paddingVertical: 12,
                    marginBottom: 8,
                    opacity: disabled ? 0.45 : pressed ? 0.8 : 1
                  })}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <AppText variant="bodySemi">
                      {v.size} · {v.color}
                    </AppText>
                    <AppText variant="tiny" color={v.stock <= 0 ? colors.danger : colors.muted} style={{ marginTop: 2 }}>
                      {hint}
                    </AppText>
                  </View>
                  <Ionicons name={disabled ? 'close-circle-outline' : 'add-circle'} size={22} color={disabled ? colors.mutedLight : colors.goldDeep} />
                </Pressable>
              );
            })
          )
        ) : null}
        <Button label="Done" onPress={() => setPickerProduct(null)} variant="primary" size="sm" style={{ marginTop: 6 }} />
      </Sheet>

      {/* Custom item */}
      <Sheet
        visible={customOpen}
        title="Add a custom item"
        subtitle="For items that are not in the catalogue — no stock is tracked for these."
        onClose={() => setCustomOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Cancel" onPress={() => setCustomOpen(false)} variant="ghost" style={{ flex: 1 }} />
            <Button label="Add item" onPress={addCustomLine} variant="primary" style={{ flex: 1.3 }} />
          </View>
        }
      >
        {customError ? <Notice tone="danger" icon="alert-circle-outline" message={customError} style={{ marginBottom: spacing.md }} /> : null}
        <TextField label="Item name *" value={cName} onChangeText={setCName} placeholder="e.g. Gift voucher or Alteration service" maxLength={120} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <TextField label="SKU (optional)" value={cSku} onChangeText={(v) => setCSku(v.toUpperCase())} placeholder="SKU" autoCapitalize="characters" maxLength={40} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Size (optional)" value={cSize} onChangeText={setCSize} placeholder="Free" maxLength={20} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Colour (optional)" value={cColor} onChangeText={setCColor} placeholder="—" maxLength={30} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1.4 }}>
            <TextField
              label="Unit price (₹) *"
              value={cPrice}
              onChangeText={(v) => setCPrice(v.replace(/[^0-9.]/g, ''))}
              placeholder="999"
              keyboardType="decimal-pad"
              maxLength={12}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="Quantity *"
              value={cQty}
              onChangeText={(v) => setCQty(v.replace(/[^0-9]/g, '').slice(0, 3))}
              placeholder="1"
              keyboardType="number-pad"
              maxLength={3}
            />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
